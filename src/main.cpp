#include "Config.h"
#include "DisplayDriver.h"
#include "Device.h"
#include <esp_task_wdt.h>

bool curfewExecuted = false;
unsigned long lastTouchProcessed = 0;
unsigned long lastIrProcessed = 0;
bool otaInitialized = false;

// Cấu hình ArduinoOTA để nạp code không dây qua WiFi
void setupOTA() {
  if (otaInitialized) return;
  ArduinoOTA.setHostname(OTA_HOSTNAME);

  ArduinoOTA.onStart([]() {
    wakeScreen();
    lcd.fillScreen(TFT_BLACK);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_CYAN, TFT_BLACK);
    lcd.drawCenterString("DANG CAP NHAT OTA...", 160, 80);
  });

  ArduinoOTA.onProgress([](unsigned int progress, unsigned int total) {
    esp_task_wdt_reset();
    int pct = (progress * 100) / total;
    lcd.fillRect(40, 120, 240, 24, lcd.color565(20, 25, 35));
    lcd.fillRect(42, 122, map(pct, 0, 100, 0, 236), 20, TFT_GREEN);
  });

  ArduinoOTA.onEnd([]() {
    lcd.fillScreen(TFT_BLACK);
    lcd.setTextColor(TFT_GREEN, TFT_BLACK);
    lcd.drawCenterString("OTA HOAN TAT! KHOI DONG LAI", 160, 110);
  });

  ArduinoOTA.begin();
  otaInitialized = true;
  Serial.printf("[OTA] San sang tai hostname: %s.local\n", OTA_HOSTNAME);
}

// Task chạy ngầm trên Core 0: Tự kết nối lại WiFi, đồng bộ NTP và cập nhật Thời tiết
void networkBackgroundWorker(void* pvParameters) {
  unsigned long lastWeatherCheck = millis();
  unsigned long lastWifiCheck = millis();

  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(2000));
    unsigned long now = millis();

    if (WiFi.status() == WL_CONNECTED) {
      if (!ntpSynced) {
        syncNTPTime();
      }
      if (!weather.valid || (now - lastWeatherCheck >= WEATHER_INTERVAL_MS)) {
        lastWeatherCheck = now;
        fetchWeather();
      }
    } else if (now - lastWifiCheck >= WIFI_RETRY_MS) {
      lastWifiCheck = now;
      Serial.println("[WIFI] Mat ket noi -> Dang thu ket noi lai ngam...");
      WiFi.disconnect();
      WiFi.reconnect();
    }
  }
}

void setup() {
  Serial.begin(115200);
  uint32_t startSerial = millis();
  while (!Serial && (millis() - startSerial < 1200)) {
    delay(10);
  }
  esp_task_wdt_reset();

  Serial.println("\n=======================================================");
  Serial.println("  SMART BEDLIGHT & FAN PRO - ESP32-S3 2.8\" DISPLAY");
  Serial.println("=======================================================");

  weatherMutex = xSemaphoreCreateMutex();

  // 1. Tải cấu hình đã lưu từ bộ nhớ Flash NVS
  loadSettingsFromNVS();

  // 2. Khởi tạo đèn LED RGB Onboard (WS2812 - IO42)
  rgbLed.begin();
  setRgb(20, 10, 0);
  rgbLed.show();
  esp_task_wdt_reset();

  // 3. Khởi tạo màn hình 2.8" LCD và Cảm ứng FT6336G (I2C IO16/IO15)
  initDisplayAndTouch();
  esp_task_wdt_reset();

  lcd.fillScreen(TFT_BLACK);
  lcd.setTextColor(TFT_CYAN, TFT_BLACK);
  lcd.setTextSize(2);
  lcd.drawCenterString("SMART BEDLIGHT PRO", 160, 50);
  lcd.setTextSize(1);
  lcd.setTextColor(TFT_WHITE, TFT_BLACK);
  lcd.drawCenterString("11-Bit Gamma PWM | Radar UART | NVS UI", 160, 85);
  lcd.setTextColor(TFT_YELLOW, TFT_BLACK);
  lcd.drawCenterString("Khoi dong module & ket noi WiFi...", 160, 130);

  // 4. Cấu hình MOSFET PWM 11-bit (0..2047) điều khiển đèn ngủ (IO2)
  ledcSetup(PWM_CHANNEL, PWM_FREQ, PWM_RESOLUTION);
  ledcAttachPin(MOSFET_PIN, PWM_CHANNEL);
  ledcWrite(PWM_CHANNEL, 0);
  Serial.println("[PWM] MOSFET 11-bit Gamma (IO2): San sang");

  // 5. Cấu hình Rơ-le điều khiển Quạt (IO21)
  pinMode(FAN_PIN, OUTPUT);
  digitalWrite(FAN_PIN, RELAY_OFF);

  // 6. Khởi tạo Radar HLK-LD2410C qua 2 chân UART (IO44 RX, IO43 TX) + chân OUT dự phòng
  pinMode(HLK_OUT_PIN, INPUT);
  radarSerial.setRxBufferSize(512);
  radarSerial.begin(RADAR_BAUD, SERIAL_8N1, RADAR_RX_PIN, RADAR_TX_PIN);
  Serial.printf("[RADAR] UART HLK-LD2410C (RX=IO%d, TX=IO%d, %d baud): San sang\n",
                RADAR_RX_PIN, RADAR_TX_PIN, RADAR_BAUD);

  // 7. Khởi tạo mắt nhận Remote hồng ngoại (IO3)
  IrReceiver.begin(IR_RECEIVE_PIN, DISABLE_LED_FEEDBACK);
  esp_task_wdt_reset();

  // 8. Khởi tạo Module giọng nói SEN0539-EN (DF2301Q) qua I2C (0x64)
  Wire.beginTransmission(VOICE_I2C_ADDR);
  if (Wire.endTransmission() == 0) {
    if (asr.begin()) {
      Serial.println("[VOICE] SEN0539-EN / DF2301Q (I2C 0x64): San sang");
      voiceReady = true;
    }
  } else {
    Serial.println("[VOICE] SEN0539-EN (I2C 0x64): Chua ket noi (bo qua an toan).");
    voiceReady = false;
  }
  esp_task_wdt_reset();

  // 9. Kết nối WiFi với chế độ Auto-Reconnect
  lcd.drawCenterString("Ket noi WiFi, NTP & ArduinoOTA...", 160, 155);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  WiFi.begin(ssid, pass);

  unsigned long startWifi = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startWifi < 5000) {
    delay(200);
    esp_task_wdt_reset();
  }

  if (WiFi.status() == WL_CONNECTED) {
    wifiConnected = true;
    syncNTPTime();
    setupOTA();
    fetchWeather();
  } else {
    Serial.println("[WIFI] Chua ket noi ngay -> Task Core 0 se tu ket noi ngam.");
    wifiConnected = false;
  }

  // Luôn khởi chạy Task quản lý mạng & thời tiết trên Core 0
  xTaskCreatePinnedToCore(
    networkBackgroundWorker,
    "NetWorker",
    6144,
    NULL,
    1,
    NULL,
    0
  );

  updateRgbIndicator();
  delay(400);
  resetDashboardCache();
  Serial.println("--- HE THONG DA SAN SANG HOAT DONG ---\n");
}

void loop() {
  unsigned long now = millis();

  // Xử lý nạp code không dây OTA nếu đã có WiFi
  if (WiFi.status() == WL_CONNECTED) {
    if (!otaInitialized) setupOTA();
    ArduinoOTA.handle();
  }

  // Đọc thời gian thực 1 lần duy nhất mỗi chu kỳ loop (non-blocking)
  struct tm timeinfo;
  bool hasTime = fetchCurrentTime(&timeinfo);
  int currentHour = hasTime ? timeinfo.tm_hour : -1;
  int currentMin  = hasTime ? timeinfo.tm_min  : -1;
  int currentSec  = hasTime ? timeinfo.tm_sec  : -1;

  // 1. Cập nhật hiệu ứng fade đèn 11-bit Gamma
  updateLightFade();

  // 2. Xử lý Cảm ứng trên màn hình (Hỗ trợ cả Tab Dashboard, Touch Slider & Tab Cài đặt)
  uint16_t touchX, touchY;
  if (getTouch(&touchX, &touchY)) {
    int param = 0;
    TouchAction act = checkTouchAction(touchX, touchY, &param);

    // Thanh trượt độ sáng (Slider) cho phép vuốt liên tục mỗi 45ms
    if (act == ACT_SLIDER_BRIGHTNESS) {
      if (now - lastTouchProcessed > 45) {
        lastTouchProcessed = now;
        setTargetBrightness(param, true);
      }
    }
    // Các nút bấm thông thường chống dội 220ms
    else if (act != ACT_NONE && (now - lastTouchProcessed > 220)) {
      lastTouchProcessed = now;
      setRgb(0, 40, 0);

      switch (act) {
        case ACT_BTN_LAMP:
          if (targetBrightness > 0) setTargetBrightness(0, true);
          else turnOnLightOnly(true);
          break;

        case ACT_BTN_FAN:
          toggleFan(true);
          break;

        case ACT_BTN_NIGHT:
          setTargetBrightness(settings.nightModeBr, true);
          break;

        case ACT_BTN_MINUS:
          changeBrightness(-STEP_IR);
          break;

        case ACT_BTN_PLUS:
          changeBrightness(STEP_IR);
          break;

        case ACT_OPEN_SETTINGS:
          currentTab = 1;
          settingsDirtyRedraw = true;
          break;

        case ACT_CFG_SELECT_ROW:
          selectedSettingRow = param;
          settingsDirtyRedraw = true;
          break;

        case ACT_CFG_MINUS:
          adjustSettingRow(selectedSettingRow, -1);
          break;

        case ACT_CFG_PLUS:
          adjustSettingRow(selectedSettingRow, +1);
          break;

        case ACT_CFG_SAVE:
          saveSettingsToNVS();
          saveBannerUntilMs = now + 2500;
          settingsDirtyRedraw = true;
          break;

        case ACT_CFG_DEFAULTS:
          resetSettingsToDefault();
          settingsDirtyRedraw = true;
          break;

        case ACT_CFG_BACK:
          currentTab = 0;
          resetDashboardCache();
          break;

        default:
          break;
      }
    }
  }

  // 3. Xử lý Remote IR
  if (IrReceiver.decode()) {
    unsigned long irCode = IrReceiver.decodedIRData.decodedRawData;
    if (irCode > 0 && (now - lastIrProcessed > 150)) {
      lastIrProcessed = now;
      wakeScreen();
      setRgb(0, 40, 0);

      if (irCode == CODE_POWER_BTN) {
        if (targetBrightness > 0) setTargetBrightness(0, true);
        else turnOnLightOnly(true);
      } else if (irCode == CODE_QUAT_0) {
        toggleFan(true);
      } else if (irCode == CODE_QUAT_1) {
        setFan(true, true);
      } else if (irCode == CODE_NGU) {
        setTargetBrightness(settings.nightModeBr, true);
      } else if (irCode == CODE_TANG) {
        changeBrightness(STEP_IR);
      } else if (irCode == CODE_GIAM) {
        changeBrightness(-STEP_IR);
      } else if (irCode == CODE_EXIT) {
        systemTurnOFF(true);
      }
    }
    IrReceiver.resume();
  }

  // 4. Xử lý Cảm biến giọng nói SEN0539-EN (DF2301Q) qua I2C
  if (voiceReady) {
    uint8_t CMDID = asr.getCMDID();
    if (CMDID != 0) {
      wakeScreen();
      setRgb(0, 50, 20);

      switch (CMDID) {
        case 103:
        case 5:
          turnOnLightOnly(true);
          break;
        case 104:
        case 6:
          systemTurnOFF(true);
          break;
        case 7:
          setTargetBrightness(settings.nightModeBr, true);
          break;
        case 105:
        case 8:
          changeBrightness(STEP_VOICE);
          break;
        case 106:
        case 9:
          changeBrightness(-STEP_VOICE);
          break;
        case 77:
        case 10:
          setFan(true, true);
          break;
        case 76:
        case 13:
          setFan(false, true);
          break;
      }
    }
  }

  // 5. Đọc UART Radar HLK-LD2410C, kiểm tra ngưỡng khoảng cách và chạy Countdown tắt
  processRadarPresenceAndCountdown(currentHour);

  // 6. Kiểm tra Giờ giới nghiêm tự động tắt
  if (hasTime && currentHour == settings.curfewHour) {
    if (!curfewExecuted && currentMin == 0 && currentSec < 5) {
      if (systemActive && !manualOverride && !manualFanOverride) {
        systemTurnOFF(false);
      }
      curfewExecuted = true;
    }
  } else {
    curfewExecuted = false;
  }

  // 7. Cập nhật Màn hình LCD mỗi 250ms theo Tab hiện tại
  if (now - lastUIDrawTime >= 250) {
    lastUIDrawTime = now;
    wifiConnected = (WiFi.status() == WL_CONNECTED);

    if (currentTab == 0) {
      WeatherInfo weatherSnap = getWeatherSnapshot();
      drawDashboard(
        currentHour, currentMin, currentSec,
        wifiConnected,
        radarOccupied, radarLiveDistCm, radarCountdownSec,
        currentBrightness, targetBrightness,
        fanState,
        weatherSnap,
        getActiveModeName(currentHour), (manualOverride || manualFanOverride),
        settings
      );
    } else {
      drawSettingsTab(settings, radarLiveDistCm, radarOccupied);
    }
  }

  // 8. Tự động giảm sáng màn hình khi không thao tác
  updateScreenBrightness(currentHour);
}