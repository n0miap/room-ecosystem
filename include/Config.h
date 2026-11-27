#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <Adafruit_GFX.h>
#include <Adafruit_NeoMatrix.h>
#include <Adafruit_NeoPixel.h>
#include <arduinoFFT.h>
#include <ArduinoOTA.h>
#include <time.h>
#include <Wire.h>
#include <Gesture.h>
#include <math.h>
#include <Preferences.h>
#include "EspNowLink.h"

// --- WI-FI & NTP ---
inline const char* ssid     = "Vinh Phu";
inline const char* password = "apua2007";
inline const char* ntpServer = "pool.ntp.org";
inline const long  gmtOffset_sec = 7 * 3600; 
inline const int   daylightOffset_sec = 0;

// --- CẤU HÌNH IP TĨNH (STATIC IP) ---
inline IPAddress local_IP(192, 168, 100, 145);   // IP cố định muốn gán cho ESP32
inline IPAddress gateway(192, 168, 100, 1);     // Địa chỉ IP của Router / Modem
inline IPAddress subnet(255, 255, 255, 0);   // Subnet Mask chuẩn
inline IPAddress primaryDNS(8, 8, 8, 8);     // DNS Google
inline IPAddress secondaryDNS(1, 1, 1, 1);   // DNS Cloudflare

// --- I2C & PINOUT ---
#define USE_GESTURE_SENSOR true // Đặt thành false nếu không cắm hoặc muốn tắt hoàn toàn cảm biến cử chỉ
#define SDA_PIN 8
#define SCL_PIN 9
#define LED_PIN 10   
#define GES_REACTION_TIME 60 

// --- ĐỘ SÁNG MA TRẬN & BÙ GAMMA 1.85 (512 LED WS2812B) ---
#define FFT_MAX_HW_BRIGHTNESS_DAY   80   // Giới hạn an toàn dòng điện ban ngày (~15-30% LED duty)
#define FFT_MAX_HW_BRIGHTNESS_NIGHT 18   // Sáng dịu ban đêm tránh chói mắt và tiết kiệm điện
#define FFT_GAMMA_VALUE             1.85f

// Quản lý nguồn & chế độ
inline volatile uint8_t currentPowerMode = PWR_AUTO_SYNC; // 0: OFF, 1: FORCE_ON, 2: AUTO_SYNC
inline volatile uint8_t currentLogicBrightness = 180;     // Độ sáng logic (0..255)
inline volatile uint8_t currentSpeedPercent = 100;        // Tốc độ hiệu ứng (10..200%, mặc định 100)
inline volatile float speedFactor = 1.0f;                 // currentSpeedPercent / 100.0f

// Trạng thái đồng bộ tự động từ Bedlight
inline volatile uint8_t bedlightAutoTargetOn = 0;         // Mặc định tắt chờ tín hiệu có người từ Bedlight
inline volatile uint8_t bedlightAutoBrightness255 = 255;  // Mức sáng gợi ý
inline volatile unsigned long lastBedlightPacketMs = 0;
inline uint8_t bedlightMac[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
inline bool bedlightPeerAdded = false;

// Tương thích ngược với enum cũ nếu có gọi
enum ScreenPowerState {
  SCREEN_AUTO      = PWR_AUTO_SYNC,
  SCREEN_FORCE_ON  = PWR_FORCE_ON,
  SCREEN_FORCE_OFF = PWR_OFF
};
#define screenPowerMode currentPowerMode

// --- OBJECTS TOÀN CỤC ---
inline Adafruit_NeoMatrix matrix = Adafruit_NeoMatrix(
  32, 8, 1, 2,
  LED_PIN,
  NEO_TILE_BOTTOM + NEO_TILE_LEFT + NEO_TILE_ROWS + NEO_TILE_ZIGZAG +
  NEO_MATRIX_TOP + NEO_MATRIX_LEFT + NEO_MATRIX_COLUMNS + NEO_MATRIX_ZIGZAG,
  NEO_GRB + NEO_KHZ800
);

inline WiFiUDP udp;
inline const unsigned int localPort = 12345;
inline paj7620 gestureSensor;

// --- BIẾN TRẠNG THÁI DÙNG CHUNG ---
inline volatile bool isScreenOffByGesture = false; 
inline volatile int standbyTheme = 0; // 0: F1, 1: Fire, 2: Rain, 3: Ocean Waves, 4: Nyan Cat, 5: Cake, 6: Clock+Weather, 7: Meteor/Snow
inline bool isPajOK = false;

inline String currentTrack    = "";
inline String f1LastWinText   = "LAST: FETCHING...";
inline String f1CountdownText = "NEXT: FETCHING...";
inline String f1WdcText       = "WDC: FETCHING...";
inline String f1WccText       = "WCC: FETCHING...";

inline int currentTemp = 28;
inline int rainChance  = 0;

enum AppState { STATE_VISUALIZER, STATE_STANDBY };
inline AppState currentState = STATE_STANDBY;

inline unsigned long lastAudioTime = 0;
inline const unsigned long IDLE_TIMEOUT_MS = 2500; 
inline const int TARGET_FPS = 45; 
inline const unsigned long FRAME_INTERVAL = 1000 / TARGET_FPS;
inline unsigned long lastRenderTime = 0;

// --- HÀM THỜI GIAN NHANH ---
inline bool getFastLocalTime(struct tm * timeinfo) {
  time_t now; time(&now);
  struct tm *timeData = localtime(&now);
  if (timeData != nullptr && timeData->tm_year > 120) {
    *timeinfo = *timeData;
    return true;
  }
  return false;
}

// Ánh xạ phi tuyến Gamma 1.85 từ thang logic 0..255 sang phần cứng an toàn (tránh mất màu ở mức thấp)
inline uint8_t calculateHwBrightness(uint8_t br255, uint8_t maxHwLimit) {
  if (br255 == 0 || maxHwLimit == 0) return 0;
  float norm = (float)br255 / 255.0f;
  uint8_t minHw = (maxHwLimit >= 3) ? 3 : 1;
  float gammaDuty = (float)minHw + powf(norm, FFT_GAMMA_VALUE) * (float)(maxHwLimit - minHw);
  return (uint8_t)constrain((int)roundf(gammaDuty), (int)minHw, (int)maxHwLimit);
}

// Cập nhật độ sáng ma trận LED theo chế độ nguồn & thời gian
inline uint8_t checkAutoBrightness() {
  struct tm timeinfo;
  bool hasTime = getFastLocalTime(&timeinfo);
  int hour = hasTime ? timeinfo.tm_hour : 12;
  bool isNight = (hour >= 21 || hour < 6);
  // Một đường cong Gamma duy nhất 0..255 -> 0..80 (không nhân giảm 2 lần làm tối đen chữ)
  uint8_t maxHw = FFT_MAX_HW_BRIGHTNESS_DAY;

  // Tự động trở về AUTO_SYNC vào lúc 6h sáng nếu trước đó bị force thủ công
  static int lastHour = -1;
  if (hour != lastHour) {
    if (hour == 6) {
      currentPowerMode = PWR_AUTO_SYNC;
      isScreenOffByGesture = false;
    }
    lastHour = hour;
  }

  uint8_t targetBr255 = 0;

  if (currentPowerMode == PWR_OFF) {
    targetBr255 = 0;
  } else if (currentPowerMode == PWR_FORCE_ON) {
    targetBr255 = currentLogicBrightness;
  } else { // PWR_AUTO_SYNC
    if (lastBedlightPacketMs > 0 && (millis() - lastBedlightPacketMs < 10000)) {
      // Có kết nối từ Bedlight trong 10s: Đi theo trạng thái của Bedlight
      if (bedlightAutoTargetOn == 0) {
        targetBr255 = 0;
      } else {
        targetBr255 = (bedlightAutoBrightness255 > 0) ? bedlightAutoBrightness255 : currentLogicBrightness;
      }
    } else {
      // Fallback khi Bedlight chưa bật hoặc mất kết nối
      if (hour >= 0 && hour < 6) {
        targetBr255 = 0;
      } else if (isNight) {
        targetBr255 = 60; // Sáng ngủ dịu mắt (~hwBr 8)
      } else {
        targetBr255 = currentLogicBrightness;
      }
    }
  }

  uint8_t hwBr = calculateHwBrightness(targetBr255, maxHw);
  matrix.setBrightness(hwBr);
  return hwBr;
}

// Kiểm tra xem bảng LED có đang ở chế độ Đồng hồ đêm tối giản hay không
inline bool isNightClockModeActive() {
  if (currentPowerMode != PWR_AUTO_SYNC) return false;
  if (lastBedlightPacketMs > 0 && (millis() - lastBedlightPacketMs < 10000)) {
    return (bedlightAutoTargetOn == 2);
  }
  struct tm timeinfo;
  if (getFastLocalTime(&timeinfo)) {
    return (timeinfo.tm_hour >= 21);
  }
  return false;
}

// --- LƯU / ĐỌC CẤU HÌNH FFT TRONG FLASH NVS (DEBOUNCED) ---
inline Preferences fftPrefs;
inline volatile bool fftNvsDirty = false;
inline volatile unsigned long fftNvsDirtyAtMs = 0;

inline void markFftNvsDirty() {
  fftNvsDirty = true;
  fftNvsDirtyAtMs = millis();
}

inline void loadFftStateFromNVS() {
  fftPrefs.begin("fftcfg", true);
  standbyTheme = constrain((int)fftPrefs.getUChar("theme", 0), 0, 7);
  currentLogicBrightness = constrain((int)fftPrefs.getUChar("br", 180), 10, 255);
  currentSpeedPercent = constrain((int)fftPrefs.getUChar("spd", 100), 10, 200);
  speedFactor = currentSpeedPercent / 100.0f;
  uint8_t savedPwr = fftPrefs.getUChar("pwr", PWR_AUTO_SYNC);
  currentPowerMode = (savedPwr <= PWR_AUTO_SYNC) ? savedPwr : PWR_AUTO_SYNC;
  isScreenOffByGesture = (currentPowerMode == PWR_OFF);
  fftPrefs.end();
  Serial.printf("[NVS] Loaded FFT: theme=%d, br=%u, spd=%u%%, pwr=%u\n",
                standbyTheme, currentLogicBrightness, currentSpeedPercent, currentPowerMode);
}

inline void saveFftStateToNVS() {
  fftPrefs.begin("fftcfg", false);
  fftPrefs.putUChar("theme", (uint8_t)standbyTheme);
  fftPrefs.putUChar("br", currentLogicBrightness);
  fftPrefs.putUChar("spd", currentSpeedPercent);
  fftPrefs.putUChar("pwr", currentPowerMode);
  fftPrefs.end();
  Serial.printf("[NVS] Saved FFT: theme=%d, br=%u, spd=%u%%, pwr=%u\n",
                standbyTheme, currentLogicBrightness, currentSpeedPercent, currentPowerMode);
}

#endif
