#ifndef DEVICE_H
#define DEVICE_H

#include "Config.h"
#include "DisplayDriver.h"

// =============================================================================
// --- 1. KHỞI TẠO ĐỐI TƯỢNG PHẦN CỨNG ---
// =============================================================================
inline LGFX lcd;
inline Adafruit_NeoPixel rgbLed(NUM_LEDS, RGB_LED_PIN, NEO_GRB + NEO_KHZ800);

#if USE_VOICE_I2C
  inline DFRobot_DF2301Q_I2C asr;
#else
  inline HardwareSerial voiceSerial(0);
  inline DFRobot_DF2301Q_UART asr(&voiceSerial);
#endif

// =============================================================================
// --- 2. BIẾN TRẠNG THÁI HỆ THỐNG ---
// =============================================================================
// Đèn
inline int currentBrightness = 0;
inline int targetBrightness = 0;
inline unsigned long lastFadeTime = 0;

// Quạt (1 nấc: Bật / Tắt)
inline bool fanState = false;
inline bool manualFanOverride = false;

// Trạng thái tổng thể
inline bool systemActive = false;     // Đèn hoặc quạt đang bật
inline bool manualSleep = false;      // Đã tắt thủ công khi radar vẫn còn HIGH (chống tự bật lại)
inline bool manualOverride = false;   // Bật bằng tay (Remote IR / Voice / Touch)
inline bool voiceReady = false;
inline bool lastHlkState = false;
inline bool wifiConnected = false;

// Dữ liệu thời tiết thời gian thực + Mutex bảo vệ đa nhân (Core 0 <-> Core 1)
inline WeatherInfo weather;
inline SemaphoreHandle_t weatherMutex = nullptr;

// Quản lý màn hình LCD & cảm ứng
inline unsigned long lastTouchOrActivity = 0;
inline bool screenDimmed = false;
inline bool touchAvailable = false;
inline unsigned long lastUIDrawTime = 0;

// =============================================================================
// --- 3. ĐIỀU KHIỂN ĐÈN LED RGB ONBOARD (WS2812 - IO42) ---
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
  } else if (currentBrightness <= NIGHT_MODE) {
    setRgb(20, 6, 0);
  } else {
    setRgb(60, 45, 10);
  }
}

// =============================================================================
// --- 4. ĐIỀU KHIỂN QUẠT (ON / OFF) ---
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
// --- 5. LẤY THÔNG TIN THỜI TIẾT THỜI GIAN THỰC (THREAD-SAFE OPEN-METEO) ---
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
    DeserializationError error = deserializeJson(doc, payload);
    if (!error) {
      WeatherInfo tempWeather;
      tempWeather.temp = doc["current"]["temperature_2m"] | 0.0f;
      tempWeather.humidity = doc["current"]["relative_humidity_2m"] | 0;
      tempWeather.rainMm = doc["current"]["rain"] | 0.0f;
      tempWeather.weatherCode = doc["current"]["weather_code"] | 0;
      tempWeather.rainProb = doc["hourly"]["precipitation_probability"][0] | 0;
      tempWeather.valid = true;
      tempWeather.lastUpdate = millis();

      if (weatherMutex != nullptr && xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
        weather = tempWeather;
        xSemaphoreGive(weatherMutex);
      } else {
        weather = tempWeather;
      }

      Serial.printf("[WEATHER] Cap nhat: %.1f C, Do am: %d %%, X/s Mua: %d %%\n", 
                    tempWeather.temp, tempWeather.humidity, tempWeather.rainProb);
    } else {
      Serial.println("[WEATHER] Parse JSON loi!");
    }
  } else {
    Serial.printf("[WEATHER] HTTP code: %d\n", httpCode);
  }
  http.end();
}

inline WeatherInfo getWeatherSnapshot() {
  WeatherInfo snapshot;
  if (weatherMutex != nullptr && xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    snapshot = weather;
    xSemaphoreGive(weatherMutex);
  } else {
    snapshot = weather;
  }
  return snapshot;
}

// =============================================================================
// --- 6. ĐỒNG BỘ THỜI GIAN NTP & PHÂN LOẠI KHUNG GIỜ (NON-BLOCKING) ---
// =============================================================================
inline void syncNTPTime() {
  configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
  Serial.println("NTP: Dang dong bo gio GMT+7...");
}

// Timeout 0ms: Tuyệt đối không block vòng lặp loop() khi mất WiFi/NTP
inline bool fetchCurrentTime(struct tm* outTime) {
  return getLocalTime(outTime, 0);
}

inline int getHour() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour;
}

inline bool isEveningTime(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return false;
  return (h >= GIO_BAT_DEN_TOI && h < GIO_BAT_DEN_NGU);
}

inline bool isNightTime(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return false;
  return (h >= GIO_BAT_DEN_NGU && h <= 23);
}

inline bool isDeepSleepTime(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return false;
  return (h >= GIO_TAT_HET && h < GIO_THUC_DAY);
}

inline const char* getActiveModeName(int h = -2) {
  if (h == -2) h = getHour();
  if (h < 0) return "Chua co gio NTP";
  if (h >= GIO_BAT_DEN_TOI && h < GIO_BAT_DEN_NGU) return "Chieu toi: Sang MAX";
  if (h >= GIO_BAT_DEN_NGU && h <= 23) return "Ban dem: Sang diu";
  if (h >= GIO_TAT_HET && h < GIO_THUC_DAY) return "Ngu sau: Khoa Radar";
  return "Ban ngay: Tat";
}

// =============================================================================
// --- 7. LOGIC ĐIỀU KHIỂN ĐÈN NON-BLOCKING FADE ---
// =============================================================================
inline void setTargetBrightness(int target, bool isManual = false) {
  if (target < 0) target = 0;
  if (target > MAX_BRIGHTNESS) target = MAX_BRIGHTNESS;
  targetBrightness = target;

  wakeScreen();

  if (isManual) {
    if (target > 0) {
      systemActive = true;
      manualOverride = true;
      manualSleep = false;
      Serial.printf("[MANUAL] Bat den: %d\n", target);
    } else {
      manualOverride = false;
      if (!fanState) systemActive = false;
      if (digitalRead(HLK_OUT_PIN) == HIGH) {
        manualSleep = true;
        Serial.println("[MANUAL] Tat den trong phong (ManualSleep = TRUE)");
      } else {
        Serial.println("[MANUAL] Tat den");
      }
    }
  } else {
    if (target > 0) {
      systemActive = true;
      Serial.printf("[AUTO] Radar bat den: %d\n", target);
    } else {
      if (!fanState) systemActive = false;
      Serial.println("[AUTO] Radar tat den (het nguoi)");
    }
  }
}

inline void changeBrightness(int amount) {
  int newBr = targetBrightness + amount;
  if (newBr > MAX_BRIGHTNESS) newBr = MAX_BRIGHTNESS;
  if (newBr < 5) newBr = 5;
  setTargetBrightness(newBr, true);
}

inline void updateLightFade() {
  if (currentBrightness != targetBrightness) {
    unsigned long now = millis();
    if (now - lastFadeTime >= FADE_INTERVAL_MS) {
      lastFadeTime = now;
      currentBrightness += (targetBrightness > currentBrightness) ? 1 : -1;
      ledcWrite(PWM_CHANNEL, currentBrightness);
      updateRgbIndicator();
    }
  }
}

// =============================================================================
// --- 8. LOGIC BẬT / TẮT THEO KỊCH BẢN (ĐÈN & QUẠT TÁCH BẠCH) ---
// =============================================================================
// Chỉ bật đèn theo khung giờ hiện tại (không bật kèm quạt)
inline void turnOnLightOnly(bool isManual = false) {
  int h = getHour();
  int targetLight = 0;

  if (isNightTime(h)) {
    targetLight = NIGHT_MODE;
  } else if (isEveningTime(h)) {
    targetLight = MAX_BRIGHTNESS;
  } else if (isDeepSleepTime(h)) {
    if (isManual) targetLight = NIGHT_MODE;
    else return;
  } else {
    // Ban ngày hoặc chưa có giờ NTP: bấm tay thì bật MAX
    if (isManual) targetLight = MAX_BRIGHTNESS;
  }

  if (targetLight > 0) {
    setTargetBrightness(targetLight, isManual);
  }
}

// Bật toàn bộ kịch bản phòng (Đèn + Quạt) - Dùng cho Radar khi có người vào phòng
inline void systemTurnON(bool isManual = false) {
  int h = getHour();
  if (!isManual && isDeepSleepTime(h)) {
    return;
  }

  turnOnLightOnly(isManual);
  setFan(true, isManual);
  systemActive = true;
}

// Tắt toàn bộ hệ thống (Đèn + Quạt)
inline void systemTurnOFF(bool isManual = false) {
  setTargetBrightness(0, isManual);
  setFan(false, isManual);

  systemActive = false;
  if (isManual) {
    manualOverride = false;
    manualFanOverride = false;
    if (digitalRead(HLK_OUT_PIN) == HIGH) {
      manualSleep = true;
      Serial.println("[MANUAL] Tat he thong khi con nguoi (ManualSleep = TRUE)");
    }
  }
}

// Quản lý tiết kiệm điện và làm dịu màn hình ban đêm
inline void updateScreenBrightness(int currentHour = -2) {
  unsigned long now = millis();
  if (!screenDimmed && (now - lastTouchOrActivity > LCD_DIM_TIMEOUT_MS)) {
    if (isNightTime(currentHour) || isDeepSleepTime(currentHour) || (currentBrightness == 0 && !fanState)) {
      setBacklight(LCD_BRIGHT_DIMMED);
      screenDimmed = true;
    }
  }
}

#endif