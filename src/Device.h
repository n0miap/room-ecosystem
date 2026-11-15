#ifndef DEVICE_H
#define DEVICE_H

#include "Config.h"
#include "DisplayDriver.h"

// =============================================================================
// --- 1. KHỞI TẠO ĐỐI TƯỢNG PHẦN CỨNG & LƯU TRỮ NVS ---
// =============================================================================
inline LGFX lcd;
inline Adafruit_NeoPixel rgbLed(NUM_LEDS, RGB_LED_PIN, NEO_GRB + NEO_KHZ800);

// SEN0539-EN (DFRobot_DF2301Q) chạy cố định trên I2C (0x64)
inline DFRobot_DF2301Q_I2C asr(&Wire, VOICE_I2C_ADDR);

// Radar HLK-LD2410C chạy trên UART1 (IO44 RX, IO43 TX)
inline HardwareSerial radarSerial(1);

// Bộ nhớ Flash NVS lưu cấu hình
inline Preferences prefs;
inline SystemSettings settings;

// =============================================================================
// --- 2. BIẾN TRẠNG THÁI HỆ THỐNG ---
// =============================================================================
// Đèn (8-bit logic 0..255 + 11-bit Gamma PWM 0..2047)
inline int currentBrightness = 0;
inline int targetBrightness = 0;
inline int currentPwmDuty = 0;
inline int targetPwmDuty = 0;
inline unsigned long lastFadeTime = 0;

// Quạt (Bật / Tắt)
inline bool fanState = false;
inline bool manualFanOverride = false;

// Trạng thái tổng thể
inline bool systemActive = false;
inline bool manualSleep = false;
inline bool manualOverride = false;
inline bool voiceReady = false;
inline bool wifiConnected = false;
inline bool ntpSynced = false;

// Trạng thái Radar UART & Đếm ngược tắt đèn (Grace Period)
inline uint16_t radarLiveDistCm = 0;       // Khoảng cách thực tế đo từ UART (cm)
inline uint8_t  radarTargetType = 0;       // 0: Không có, 1: Động, 2: Tĩnh, 3: Cả hai
inline unsigned long lastRadarFrameMs = 0; // Thời điểm nhận gói UART gần nhất
inline bool radarOccupied = false;         // Có người nằm trong phạm vi <= radarMaxDistCm hay không
inline bool lastRadarOccupied = false;
inline unsigned long radarAbsentStartMs = 0; // Mốc bắt đầu không thấy người để đếm ngược
inline int radarCountdownSec = -1;           // Số giây còn lại trước khi tắt (-1: không đếm)

// Thời tiết + Mutex đa nhân
inline WeatherInfo weather;
inline SemaphoreHandle_t weatherMutex = nullptr;

// Màn hình & Cảm ứng
inline unsigned long lastTouchOrActivity = 0;
inline bool screenDimmed = false;
inline bool touchAvailable = false;
inline unsigned long lastUIDrawTime = 0;

// =============================================================================
// --- 3. QUẢN LÝ LƯU / ĐỌC CẤU HÌNH TRONG BỘ NHỚ FLASH (NVS) ---
// =============================================================================
inline void loadSettingsFromNVS() {
  prefs.begin("bedlight_cfg", true); // Read-only
  settings.radarMaxDistCm   = prefs.getUShort("maxDist", DEFAULT_RADAR_MAX_DIST_CM);
  settings.radarOffDelaySec = prefs.getUShort("offDelay", DEFAULT_RADAR_OFF_DELAY_SEC);
  settings.nightModeBr      = prefs.getUChar("nightBr", DEFAULT_NIGHT_MODE_BR);
  settings.eveningHour      = prefs.getUChar("eveHour", DEFAULT_GIO_BAT_DEN_TOI);
  settings.nightHour        = prefs.getUChar("nigHour", DEFAULT_GIO_BAT_DEN_NGU);
  settings.curfewHour       = prefs.getUChar("curHour", DEFAULT_GIO_TAT_HET);
  settings.wakeHour         = prefs.getUChar("wakHour", DEFAULT_GIO_THUC_DAY);
  prefs.end();

  Serial.printf("[NVS] Da tai cau hinh: MaxDist=%ucm, OffDelay=%us, NightBr=%u, Toi=%uh, Dem=%uh, Tat=%uh, Day=%uh\n",
                settings.radarMaxDistCm, settings.radarOffDelaySec, settings.nightModeBr,
                settings.eveningHour, settings.nightHour, settings.curfewHour, settings.wakeHour);
}

inline void saveSettingsToNVS() {
  prefs.begin("bedlight_cfg", false); // Read-write
  prefs.putUShort("maxDist", settings.radarMaxDistCm);
  prefs.putUShort("offDelay", settings.radarOffDelaySec);
  prefs.putUChar("nightBr", settings.nightModeBr);
  prefs.putUChar("eveHour", settings.eveningHour);
  prefs.putUChar("nigHour", settings.nightHour);
  prefs.putUChar("curHour", settings.curfewHour);
  prefs.putUChar("wakHour", settings.wakeHour);
  prefs.end();
  Serial.println("[NVS] Da luu cau hinh moi vao Flash!");
}

inline void resetSettingsToDefault() {
  settings = SystemSettings();
}

// Chỉnh giá trị dòng đang chọn trên Tab Cài đặt (dir = -1 hoặc +1)
inline void adjustSettingRow(int row, int dir) {
  switch (row) {
    case 0: // Khoảng cách cắt Radar: 50 .. 600 cm (bước 25 cm)
      settings.radarMaxDistCm = constrain((int)settings.radarMaxDistCm + dir * 25, 50, 600);
      break;
    case 1: // Thời gian đếm ngược tắt: 5 .. 300 giây (bước 5 giây)
      settings.radarOffDelaySec = constrain((int)settings.radarOffDelaySec + dir * 5, 5, 300);
      break;
    case 2: // Độ sáng chế độ ngủ đêm: 5 .. 205 (bước ~5% = 12 đơn vị)
      settings.nightModeBr = constrain((int)settings.nightModeBr + dir * 12, 5, 205);
      break;
    case 3: // Giờ Bật Tối / Đêm (Nút - chỉnh Giờ Tối, Nút + chỉnh Giờ Đêm)
      if (dir < 0) {
        settings.eveningHour = (settings.eveningHour >= 20) ? 15 : (settings.eveningHour + 1);
      } else {
        settings.nightHour = (settings.nightHour >= 23) ? 20 : (settings.nightHour + 1);
      }
      break;
    case 4: // Giờ Giới nghiêm / Thức dậy (Nút - chỉnh Giờ Tắt, Nút + chỉnh Giờ Dậy)
      if (dir < 0) {
        settings.curfewHour = (settings.curfewHour + 1) % 5; // 0h .. 4h
      } else {
        settings.wakeHour = (settings.wakeHour >= 9) ? 5 : (settings.wakeHour + 1); // 5h .. 9h
      }
      break;
  }
  settingsDirtyRedraw = true;
}

// =============================================================================
// --- 4. HÀM TÍNH BÙ GAMMA 2.2 (8-BIT 0..255 -> 11-BIT 0..2047) ---
// =============================================================================
inline int logicalToGammaDuty(int br255) {
  if (br255 <= 0) return 0;
  if (br255 >= MAX_BRIGHTNESS) return PWM_MAX_DUTY;
  float norm = (float)br255 / (float)MAX_BRIGHTNESS;
  int duty = (int)roundf(powf(norm, GAMMA_VALUE) * (float)PWM_MAX_DUTY);
  return (duty < 1) ? 1 : duty; // Đảm bảo mức sáng > 0 luôn có ít nhất 1/2047 duty
}

inline int gammaDutyToLogical(int duty11) {
  if (duty11 <= 0) return 0;
  if (duty11 >= PWM_MAX_DUTY) return MAX_BRIGHTNESS;
  float norm = (float)duty11 / (float)PWM_MAX_DUTY;
  return constrain((int)roundf(powf(norm, 1.0f / GAMMA_VALUE) * (float)MAX_BRIGHTNESS), 1, MAX_BRIGHTNESS);
}

// =============================================================================
// --- 5. ĐIỀU KHIỂN ĐÈN LED RGB ONBOARD (WS2812 - IO42) ---
// =============================================================================
inline void setRgb(uint8_t r, uint8_t g, uint8_t b) {
  rgbLed.setPixelColor(0, rgbLed.Color(r, g, b));
  rgbLed.show();
}

inline void updateRgbIndicator() {
  if (currentBrightness == 0 && !fanState) {
    if (wifiConnected) setRgb(0, 0, 2);
    else setRgb(0, 0, 0);
  } else if (fanState && currentBrightness == 0) {
    setRgb(0, 10, 25);
  } else if (currentBrightness <= settings.nightModeBr) {
    setRgb(20, 6, 0);
  } else {
    setRgb(60, 45, 10);
  }
}

// =============================================================================
// --- 6. ĐIỀU KHIỂN QUẠT (ON / OFF) ---
// =============================================================================
inline void setFan(bool on, bool isManual = false) {
  fanState = on;
  digitalWrite(FAN_PIN, on ? RELAY_ON : RELAY_OFF);
  wakeScreen();
  updateRgbIndicator();
  if (on) {
    systemActive = true;
  } else if (targetBrightness == 0 && currentBrightness == 0) {
    systemActive = false;
  }

  if (isManual) {
    manualFanOverride = on;
    Serial.printf("[MANUAL] Quat: %s\n", on ? "BAT" : "TAT");
  } else {
    Serial.printf("[AUTO] Quat: %s\n", on ? "BAT" : "TAT");
  }
}

inline void toggleFan(bool isManual = true) {
  setFan(!fanState, isManual);
}

// =============================================================================
// --- 7. LẤY THÔNG TIN THỜI TIẾT THỜI GIAN THỰC (THREAD-SAFE) ---
// =============================================================================
inline void fetchWeather() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  String url = String("http://api.open-meteo.com/v1/forecast?latitude=") + WEATHER_LAT + 
               "&longitude=" + WEATHER_LON + 
               "&current=temperature_2m,relative_humidity_2m,rain,weather_code&hourly=precipitation_probability&forecast_hours=1&timezone=" + WEATHER_TIMEZONE;
  http.begin(url);
  http.setTimeout(4000);
  int httpCode = http.GET();

  if (httpCode == HTTP_CODE_OK) {
    String payload = http.getString();
    JsonDocument doc;
    if (!deserializeJson(doc, payload)) {
      WeatherInfo tempW;
      tempW.temp = doc["current"]["temperature_2m"] | 0.0f;
      tempW.humidity = doc["current"]["relative_humidity_2m"] | 0;
      tempW.rainMm = doc["current"]["rain"] | 0.0f;
      tempW.weatherCode = doc["current"]["weather_code"] | 0;
      tempW.rainProb = doc["hourly"]["precipitation_probability"][0] | 0;
      tempW.valid = true;
      tempW.lastUpdate = millis();

      if (weatherMutex != nullptr && xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
        weather = tempW;
        xSemaphoreGive(weatherMutex);
      } else {
        weather = tempW;
      }
    }
  }
  http.end();
}

inline WeatherInfo getWeatherSnapshot() {
  WeatherInfo snap;
  if (weatherMutex != nullptr && xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    snap = weather;
    xSemaphoreGive(weatherMutex);
  } else {
    snap = weather;
  }
  return snap;
}

// =============================================================================
// --- 8. ĐỒNG BỘ THỜI GIAN NTP & PHÂN LOẠI KHUNG GIỜ ---
// =============================================================================
inline void syncNTPTime() {
  configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
  Serial.println("[NTP] Dang dong bo gio GMT+7...");
}

inline bool fetchCurrentTime(struct tm* outTime) {
  bool ok = getLocalTime(outTime, 0); // Timeout 0ms: Không bao giờ gây treo loop()
  if (ok) ntpSynced = true;
  return ok;
}

inline int getHour() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour;
}

inline bool isEveningTime(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return false;
  return (h >= settings.eveningHour && h < settings.nightHour);
}

inline bool isNightTime(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return false;
  return (h >= settings.nightHour && h <= 23);
}

inline bool isDeepSleepTime(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return false;
  return (h >= settings.curfewHour && h < settings.wakeHour);
}

inline const char* getActiveModeName(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return "Chua co gio NTP";
  if (isEveningTime(h)) return "Chieu toi: Sang MAX";
  if (isNightTime(h))   return "Ban dem: Sang diu";
  if (isDeepSleepTime(h)) return "Ngu sau: Khoa Radar";
  return "Ban ngay: Tat";
}

// =============================================================================
// --- 9. ĐIỀU KHIỂN ĐÈN 11-BIT GAMMA FADE NON-BLOCKING ---
// =============================================================================
inline void setTargetBrightness(int target, bool isManual = false) {
  target = constrain(target, 0, MAX_BRIGHTNESS);
  targetBrightness = target;
  targetPwmDuty = logicalToGammaDuty(target);

  wakeScreen();

  if (isManual) {
    if (target > 0) {
      systemActive = true;
      manualOverride = true;
      manualSleep = false;
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
      Serial.printf("[MANUAL] Bat den: %d/255 (PWM11: %d/2047)\n", target, targetPwmDuty);
    } else {
      manualOverride = false;
      if (!fanState) systemActive = false;
      if (radarOccupied) {
        manualSleep = true;
        Serial.println("[MANUAL] Tat den khi con nguoi (ManualSleep = TRUE)");
      }
    }
  } else {
    if (target > 0) {
      systemActive = true;
      Serial.printf("[AUTO] Radar bat den: %d/255\n", target);
    } else {
      if (!fanState) systemActive = false;
      Serial.println("[AUTO] Radar tat den (het countdown)");
    }
  }
}

inline void changeBrightness(int amount) {
  int newBr = constrain(targetBrightness + amount, 5, MAX_BRIGHTNESS);
  setTargetBrightness(newBr, true);
}

inline void updateLightFade() {
  if (currentPwmDuty != targetPwmDuty) {
    unsigned long now = millis();
    if (now - lastFadeTime >= FADE_INTERVAL_MS) {
      lastFadeTime = now;
      int diff = abs(targetPwmDuty - currentPwmDuty);
      // Bước nhảy thích ứng: vùng sáng thấp đi từng nấc 1/2047 cực mịn, vùng cao lướt nhanh
      int step = (diff > 120) ? (diff / 35) : 1;
      if (targetPwmDuty > currentPwmDuty) {
        currentPwmDuty = min(currentPwmDuty + step, targetPwmDuty);
      } else {
        currentPwmDuty = max(currentPwmDuty - step, targetPwmDuty);
      }
      ledcWrite(PWM_CHANNEL, currentPwmDuty);
      currentBrightness = (currentPwmDuty == targetPwmDuty)
                          ? targetBrightness
                          : gammaDutyToLogical(currentPwmDuty);
      updateRgbIndicator();
    }
  }
}

// =============================================================================
// --- 10. LOGIC BẬT / TẮT THEO KỊCH BẢN ---
// =============================================================================
inline void turnOnLightOnly(bool isManual = false) {
  int h = getHour();
  int targetLight = 0;

  if (isNightTime(h)) {
    targetLight = settings.nightModeBr;
  } else if (isEveningTime(h)) {
    targetLight = MAX_BRIGHTNESS;
  } else if (isDeepSleepTime(h)) {
    if (isManual) targetLight = settings.nightModeBr;
    else return;
  } else {
    if (isManual) targetLight = MAX_BRIGHTNESS;
  }

  if (targetLight > 0) {
    setTargetBrightness(targetLight, isManual);
  }
}

inline void systemTurnON(bool isManual = false) {
  int h = getHour();
  if (!isManual && isDeepSleepTime(h)) return;

  turnOnLightOnly(isManual);
  setFan(true, isManual);
  systemActive = true;
}

inline void systemTurnOFF(bool isManual = false) {
  setTargetBrightness(0, isManual);
  setFan(false, isManual);

  systemActive = false;
  radarAbsentStartMs = 0;
  radarCountdownSec = -1;

  if (isManual) {
    manualOverride = false;
    manualFanOverride = false;
    if (radarOccupied) {
      manualSleep = true;
      Serial.println("[MANUAL] Tat he thong khi con nguoi (ManualSleep = TRUE)");
    }
  }
}

// =============================================================================
// --- 11. BỘ GIẢI MÃ FRAME UART HLK-LD2410C + COUNTDOWN TẮT ĐÈN ---
// =============================================================================
// Frame báo cáo chuẩn của HLK-LD2410C:
// Header: F4 F3 F2 F1 | Len(2B) | Type(02/01) | AA | State(1B) | MoveDist(2B) | MoveEn(1B) | StatDist(2B) | StatEn(1B) | DetectDist(2B) ...
inline void pollRadarUART() {
  static uint8_t rxBuf[64];
  static uint8_t idx = 0;

  while (radarSerial.available()) {
    uint8_t b = radarSerial.read();

    // Đồng bộ 4 byte Header: 0xF4, 0xF3, 0xF2, 0xF1
    if (idx == 0) {
      if (b == 0xF4) rxBuf[idx++] = b;
    } else if (idx == 1) {
      if (b == 0xF3) rxBuf[idx++] = b;
      else idx = (b == 0xF4) ? 1 : 0;
    } else if (idx == 2) {
      if (b == 0xF2) rxBuf[idx++] = b;
      else idx = (b == 0xF4) ? 1 : 0;
    } else if (idx == 3) {
      if (b == 0xF1) rxBuf[idx++] = b;
      else idx = (b == 0xF4) ? 1 : 0;
    } else {
      rxBuf[idx++] = b;
      if (idx >= 23) {
        // Kiểm tra marker dữ liệu hợp lệ (rxBuf[7] == 0xAA)
        if (rxBuf[7] == 0xAA) {
          uint8_t state = rxBuf[8] & 0x03;
          uint16_t moveDist   = rxBuf[9]  | (rxBuf[10] << 8);
          uint16_t statDist   = rxBuf[12] | (rxBuf[13] << 8);
          uint16_t detectDist = rxBuf[15] | (rxBuf[16] << 8);

          uint16_t bestDist = detectDist;
          if (bestDist == 0 && state != 0) {
            if (moveDist > 0 && statDist > 0) bestDist = min(moveDist, statDist);
            else bestDist = max(moveDist, statDist);
          }

          radarTargetType = state;
          radarLiveDistCm = (state != 0) ? bestDist : 0;
          lastRadarFrameMs = millis();
        }
        idx = 0;
      }
    }
  }

  // Xác định có người trong vùng cài đặt (<= radarMaxDistCm) hay không
  unsigned long now = millis();
  if (now - lastRadarFrameMs < 3000) {
    // Đang nhận UART từ HLK-LD2410C
    radarOccupied = (radarTargetType != 0) &&
                    (radarLiveDistCm > 0) &&
                    (radarLiveDistCm <= settings.radarMaxDistCm);
  } else {
    // Dự phòng nếu tuột dây UART: đọc chân OUT (IO14)
    radarOccupied = (digitalRead(HLK_OUT_PIN) == HIGH);
    radarLiveDistCm = radarOccupied ? settings.radarMaxDistCm : 0;
  }
}

inline void processRadarPresenceAndCountdown(int currentHour) {
  pollRadarUART();
  unsigned long now = millis();

  if (radarOccupied) {
    // Có người nằm trong phạm vi <= radarMaxDistCm -> Hủy ngay countdown tắt
    radarAbsentStartMs = 0;
    radarCountdownSec = -1;

    if (!lastRadarOccupied) {
      Serial.printf("[RADAR] Phat hien nguoi trong vung: %u cm (<= %u cm)\n",
                    radarLiveDistCm, settings.radarMaxDistCm);
      wakeScreen();
      if (!systemActive && !manualSleep) {
        if (!isDeepSleepTime(currentHour)) {
          systemTurnON(false);
        } else {
          Serial.println("[RADAR] Trong gio ngu sau, khoa radar khong tu bat.");
        }
      }
    }
  } else {
    // Không thấy người trong vùng (hoặc đứng xa hơn radarMaxDistCm)
    if (systemActive || manualSleep) {
      if (radarAbsentStartMs == 0) {
        radarAbsentStartMs = now;
        Serial.printf("[RADAR] Ngoai vung (%u cm) -> Bat dau dem nguoc %u giay...\n",
                      radarLiveDistCm, settings.radarOffDelaySec);
      }

      unsigned long elapsedSec = (now - radarAbsentStartMs) / 1000UL;
      if (elapsedSec >= settings.radarOffDelaySec) {
        Serial.println("[RADAR] Het thoi gian countdown -> Tu dong TAT den & quat!");
        systemTurnOFF(false);
        manualSleep = false;
        manualOverride = false;
        manualFanOverride = false;
        radarAbsentStartMs = 0;
        radarCountdownSec = -1;
      } else {
        radarCountdownSec = (int)settings.radarOffDelaySec - (int)elapsedSec;
      }
    } else {
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
    }
  }

  lastRadarOccupied = radarOccupied;
}

inline void updateScreenBrightness(int currentHour = -2) {
  unsigned long now = millis();
  if (!screenDimmed && (now - lastTouchOrActivity > LCD_DIM_TIMEOUT_MS)) {
    // Nếu đang ở Tab Cài đặt thì tự quay về Dashboard trước khi giảm sáng
    if (currentTab != 0) {
      currentTab = 0;
      resetDashboardCache();
    }
    if (isNightTime(currentHour) || isDeepSleepTime(currentHour) || (currentBrightness == 0 && !fanState)) {
      setBacklight(LCD_BRIGHT_DIMMED);
      screenDimmed = true;
    }
  }
}

#endif