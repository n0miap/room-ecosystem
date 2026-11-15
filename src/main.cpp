#include "Config.h"
#include "DisplayDriver.h"
#include "Device.h"
#include <esp_task_wdt.h>

bool curfewExecuted = false;
unsigned long lastTouchProcessed = 0;
unsigned long lastIrProcessed = 0;

// Task FreeRTOS chạy ngầm trên Core 0 cập nhật thời tiết định kỳ (không chặn UI)
void weatherBackgroundWorker(void* pvParameters) {
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(WEATHER_INTERVAL_MS));
    if (WiFi.status() == WL_CONNECTED) {
      fetchWeather();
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
  Serial.println("  HE THONG DEN & QUAT THONG MINH - ESP32-S3 2.8\" DISPLAY");
  Serial.println("=======================================================");

  // Tạo Mutex bảo vệ dữ liệu thời tiết trước khi khởi chạy task đa nhân
  weatherMutex = xSemaphoreCreateMutex();

  // 1. Khởi tạo đèn LED RGB Onboard (WS2812 - IO42)
  rgbLed.begin();
  setRgb(20, 10, 0);
  rgbLed.show();
  esp_task_wdt_reset();

  // 2. Khởi tạo màn hình 2.8" LCD và Cảm ứng FT6336G (đã cấu hình Wire I2C bên trong)
  initDisplayAndTouch();
  esp_task_wdt_reset();

  lcd.fillScreen(TFT_BLACK);
  lcd.setTextColor(TFT_CYAN, TFT_BLACK);
  lcd.setTextSize(2);
  lcd.drawCenterString("SMART BEDLIGHT & FAN", 160, 50);
  lcd.setTextSize(1);
  lcd.setTextColor(TFT_WHITE, TFT_BLACK);
  lcd.drawCenterString("ESP32-S3 2.8 inch Touch Display", 160, 85);
  lcd.setTextColor(TFT_YELLOW, TFT_BLACK);
  lcd.drawCenterString("Khoi dong module & ket noi WiFi...", 160, 130);
  esp_task_wdt_reset();

  // 3. Cấu hình chân MOSFET PWM điều khiển đèn ngủ (IO2)
  ledcSetup(PWM_CHANNEL, PWM_FREQ, PWM_RESOLUTION);
  ledcAttachPin(MOSFET_PIN, PWM_CHANNEL);
  ledcWrite(PWM_CHANNEL, 0);
  Serial.println("MOSFET PWM Den (IO2): San sang");

  // 4. Cấu hình chân Rơ-le điều khiển Quạt (IO21)
  pinMode(FAN_PIN, OUTPUT);
  digitalWrite(FAN_PIN, RELAY_OFF);
  Serial.println("Relay Quat (IO21): San sang");

  // 5. Cấu hình chân Radar HLK-LD2410C (IO14)
  pinMode(HLK_OUT_PIN, INPUT);
  lastHlkState = digitalRead(HLK_OUT_PIN);
  Serial.println("Radar HLK-LD2410C (IO14): San sang");

  // 6. Khởi tạo mắt nhận Remote hồng ngoại (IO3)
  IrReceiver.begin(IR_RECEIVE_PIN, DISABLE_LED_FEEDBACK);
  Serial.println("IR Remote (IO3): San sang");
  esp_task_wdt_reset();

  // 7. Khởi tạo Module nhận dạng giọng nói DFRobot DF2301Q (dùng chung bus Wire đã init)
#if USE_VOICE_I2C
  Wire.beginTransmission(VOICE_I2C_ADDR);
  if (Wire.endTransmission() == 0) {
    if (asr.begin()) {
      Serial.println("Voice DF2301Q (I2C 0x64): San sang");
      voiceReady = true;
    }
  } else {
    Serial.println("Voice DF2301Q (I2C 0x64): Chua ket noi (bo qua an toan).");
    voiceReady = false;
  }
#else
  voiceSerial.begin(9600, SERIAL_8N1, VOICE_RX_PIN, VOICE_TX_PIN);
  if (asr.begin()) {
    Serial.println("Voice DF2301Q (UART): San sang");
    voiceReady = true;
  } else {
    Serial.println("Voice DF2301Q (UART): Loi hoac chua ket noi!");
    voiceReady = false;
  }
#endif
  esp_task_wdt_reset();

  // 8. Kết nối WiFi lấy giờ NTP và Dự báo thời tiết
  lcd.drawCenterString("Ket noi WiFi lay gio & Thoi tiet...", 160, 155);
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, pass);
  Serial.print("WiFi: Dang ket noi");
  unsigned long startWifi = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startWifi < 5000) {
    delay(200);
    Serial.print(".");
    esp_task_wdt_reset();
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("WiFi: Ket noi thanh cong!");
    wifiConnected = true;
    syncNTPTime();
    fetchWeather();

    xTaskCreatePinnedToCore(
      weatherBackgroundWorker,
      "WeatherWorker",
      6144, // Tăng stack lên 6KB để HTTPClient + ArduinoJson chạy an toàn trên Core 0
      NULL,
      1,
      NULL,
      0
    );
  } else {
    Serial.println("WiFi: Khong ket noi duoc, hoat dong Offline.");
    wifiConnected = false;
  }
  esp_task_wdt_reset();

  updateRgbIndicator();
  delay(500);
  lcd.fillScreen(TFT_BLACK);
  resetDashboardCache();
  Serial.println("--- HE THONG DA SAN SANG HOAT DONG ---\n");
}

void loop() {
  unsigned long now = millis();

  // Lấy snapshot thời gian 1 lần duy nhất trong mỗi chu kỳ loop (non-blocking)
  struct tm timeinfo;
  bool hasTime = fetchCurrentTime(&timeinfo);
  int currentHour = hasTime ? timeinfo.tm_hour : -1;
  int currentMin  = hasTime ? timeinfo.tm_min  : -1;
  int currentSec  = hasTime ? timeinfo.tm_sec  : -1;

  // 1. Luôn cập nhật hiệu ứng fade đèn (Non-blocking, phản hồi tức thì)
  updateLightFade();

  // 2. Xử lý Cảm ứng chạm trên màn hình LCD (5 Nút điều khiển)
  uint16_t touchX, touchY;
  if (getTouch(&touchX, &touchY)) {
    if (now - lastTouchProcessed > 250) {
      int action = checkTouchButton(touchX, touchY);
      if (action != 0) {
        lastTouchProcessed = now;
        setRgb(0, 40, 0);

        switch (action) {
          case 1: // Nút [ ĐÈN ] Toggle độc lập (không tự bật quạt)
            if (targetBrightness > 0) {
              setTargetBrightness(0, true);
            } else {
              turnOnLightOnly(true);
            }
            break;

          case 2: // Nút [ QUẠT ] Toggle độc lập
            toggleFan(true);
            break;

          case 3: // Nút [ CHẾ ĐỘ NGỦ ĐÊM ]
            setTargetBrightness(NIGHT_MODE, true);
            break;

          case 4: // Nút [ - ] Giảm sáng đèn
            changeBrightness(-STEP_IR);
            break;

          case 5: // Nút [ + ] Tăng sáng đèn
            changeBrightness(STEP_IR);
            break;
        }
      }
    }
  }

  // 3. Xử lý Remote IR (Non-blocking debounce thay cho delay(150))
  if (IrReceiver.decode()) {
    unsigned long irCode = IrReceiver.decodedIRData.decodedRawData;
    if (irCode > 0 && (now - lastIrProcessed > 150)) {
      lastIrProcessed = now;
      Serial.printf("[IR] Ma nhan duoc: 0x%08lX\n", irCode);
      wakeScreen();
      setRgb(0, 40, 0);

      if (irCode == CODE_POWER_BTN) {
        // Toggle Bật / Tắt Đèn độc lập
        if (targetBrightness > 0) {
          setTargetBrightness(0, true);
        } else {
          turnOnLightOnly(true);
        }
      }
      else if (irCode == CODE_QUAT_0) {
        toggleFan(true);
      }
      else if (irCode == CODE_QUAT_1) {
        setFan(true, true);
      }
      else if (irCode == CODE_NGU) {
        setTargetBrightness(NIGHT_MODE, true);
      }
      else if (irCode == CODE_TANG) {
        changeBrightness(STEP_IR);
      }
      else if (irCode == CODE_GIAM) {
        changeBrightness(-STEP_IR);
      }
      else if (irCode == CODE_EXIT) {
        systemTurnOFF(true);
      }
    }
    IrReceiver.resume();
  }

  // 4. Xử lý Lệnh giọng nói DF2301Q
  if (voiceReady) {
    uint8_t CMDID = asr.getCMDID();
    if (CMDID != 0) {
      Serial.printf("[VOICE] CMDID: %d\n", CMDID);
      wakeScreen();
      setRgb(0, 50, 20);

      switch (CMDID) {
        case 103:
        case 5:
          turnOnLightOnly(true); // Bật đèn độc lập
          break;

        case 104:
        case 6:
          systemTurnOFF(true); // Tắt sạch cả đèn và quạt
          break;

        case 7:
          setTargetBrightness(NIGHT_MODE, true);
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

  // 5. Xử lý Cảm biến hiện diện Radar HLK-LD2410C
  bool currentHlkState = digitalRead(HLK_OUT_PIN);
  if (currentHlkState != lastHlkState) {
    if (currentHlkState == HIGH) {
      Serial.println("[RADAR] Phat hien co nguoi trong phong (HIGH)");
      wakeScreen();
      if (!systemActive && !manualSleep) {
        if (!isDeepSleepTime(currentHour)) {
          systemTurnON(false);
        } else {
          Serial.println("[RADAR] Trong gio ngu sau (00h-06h), khoa radar khong tu dong bat.");
        }
      } else if (manualSleep) {
        Serial.println("[RADAR] Nguoi dung da tat tay truoc do, giu nguyen trang thai tat.");
      }
    } else {
      Serial.println("[RADAR] Khong con nguoi trong phong (LOW)");
      systemTurnOFF(false);
      manualSleep = false;
      manualOverride = false;
      manualFanOverride = false;
    }
    lastHlkState = currentHlkState;
  }

  // 6. Kiểm tra Giờ giới nghiêm tự động tắt (12h đêm - 00:00:00)
  if (hasTime && currentHour == GIO_TAT_HET) {
    if (!curfewExecuted && currentMin == 0 && currentSec < 5) {
      if (systemActive && !manualOverride && !manualFanOverride) {
        Serial.println("[CURFEW] 12h dem (00h00): Tu dong tat sach den va quat!");
        systemTurnOFF(false);
      }
      curfewExecuted = true;
    }
  } else {
    curfewExecuted = false;
  }

  // 7. Cập nhật Giao diện hiển thị trên Màn hình LCD 2.8" (mỗi 300ms, chỉ vẽ phần đổi)
  if (now - lastUIDrawTime >= 300) {
    lastUIDrawTime = now;
    wifiConnected = (WiFi.status() == WL_CONNECTED);
    WeatherInfo weatherSnap = getWeatherSnapshot();

    drawDashboard(
      currentHour, currentMin, currentSec,
      wifiConnected,
      (currentHlkState == HIGH),
      currentBrightness, targetBrightness,
      fanState,
      weatherSnap,
      getActiveModeName(currentHour), (manualOverride || manualFanOverride)
    );
  }

  // 8. Tự động giảm độ sáng đèn nền màn hình khi không có thao tác
  updateScreenBrightness(currentHour);
}