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

// --- WI-FI & NTP ---
const char* ssid     = "Vinh Phu";
const char* password = "apua2007";
const char* ntpServer = "pool.ntp.org";
const long  gmtOffset_sec = 7 * 3600; 
const int   daylightOffset_sec = 0;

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

// --- ĐỘ SÁNG MA TRẬN ---
const uint8_t DAY_BRIGHTNESS = 30;   
uint8_t nightBrightness      = 10; // Đêm vẫn sáng dịu mắt (khi bật)

// --- QUẢN LÝ NGUỒN MÀN HÌNH (GESTURE ƯU TIÊN CAO HƠN AUTOSLEEP) ---
enum ScreenPowerState {
  SCREEN_AUTO,      // Tự động theo giờ (0h - 6h tự động ngủ)
  SCREEN_FORCE_ON,  // Cử chỉ ép BẬT -> Ưu tiên cao nhất, ghi đè AutoSleep (nửa đêm vẫn bật sáng)!
  SCREEN_FORCE_OFF  // Cử chỉ ép TẮT -> Tắt màn hình
};
inline volatile ScreenPowerState screenPowerMode = SCREEN_AUTO;

// --- OBJECTS TOÀN CỤC ---
Adafruit_NeoMatrix matrix = Adafruit_NeoMatrix(
  32, 8, 1, 2,
  LED_PIN,
  NEO_TILE_BOTTOM + NEO_TILE_LEFT + NEO_TILE_ROWS + NEO_TILE_ZIGZAG +
  NEO_MATRIX_TOP + NEO_MATRIX_LEFT + NEO_MATRIX_COLUMNS + NEO_MATRIX_ZIGZAG,
  NEO_GRB + NEO_KHZ800
);

WiFiUDP udp;
const unsigned int localPort = 12345;
paj7620 gestureSensor;

// --- BIẾN TRẠNG THÁI DÙNG CHUNG ---
volatile bool isScreenOffByGesture = false; 
volatile int standbyTheme = 0; // 0: Dashboard, 1: Fire, 2: Matrix Rain, 3: Ocean Waves, 4: Nyan Cat, 5: Birthday Cake 19
bool isPajOK = false;

String currentTrack    = "";
String f1LastWinText   = "LAST: FETCHING...";
String f1CountdownText = "NEXT: FETCHING...";
String f1WdcText       = "WDC: FETCHING...";
String f1WccText       = "WCC: FETCHING...";

int currentTemp = 28;
int rainChance  = 0;

enum AppState { STATE_VISUALIZER, STATE_STANDBY };
AppState currentState = STATE_STANDBY;

unsigned long lastAudioTime = 0;
const unsigned long IDLE_TIMEOUT_MS = 2500; 
const int TARGET_FPS = 45; 
const unsigned long FRAME_INTERVAL = 1000 / TARGET_FPS;
unsigned long lastRenderTime = 0;

// --- HÀM THỜI GIAN NHANH ---
inline bool getFastLocalTime(struct tm * timeinfo) {
  time_t now; time(&now);
  struct tm *timeData = localtime(&now);
  if (timeData->tm_year > 120) {
    *timeinfo = *timeData;
    return true;
  }
  return false;
}

inline void checkAutoBrightness() {
  if (screenPowerMode == SCREEN_FORCE_OFF) {
    matrix.setBrightness(0);
    return;
  }

  struct tm timeinfo;
  if (!getFastLocalTime(&timeinfo)) {
    matrix.setBrightness(DAY_BRIGHTNESS);
    return;
  }

  int hour = timeinfo.tm_hour;

  static int lastHour = -1;
  if (hour != lastHour) {
    // Chuyển sang ngày mới (6h sáng) hoặc bắt đầu giờ ngủ đêm (0h) -> Reset về SCREEN_AUTO
    if (hour == 6 || hour == 0) {
      screenPowerMode = SCREEN_AUTO;
    }
    lastHour = hour;
  }

  // Nếu ở chế độ AUTO và đang trong giờ ngủ (0h - 6h) -> Tắt độ sáng
  if (screenPowerMode == SCREEN_AUTO && (hour >= 0 && hour < 6)) {
    matrix.setBrightness(0);
    return;
  }

  // Khi màn hình thức (kể cả ban đêm do Gesture ép BẬT):
  // Ban đêm (từ 21h đến 6h sáng) dùng nightBrightness (10), ban ngày dùng DAY_BRIGHTNESS (30)
  if (hour >= 21 || hour < 6) {
    matrix.setBrightness(nightBrightness);
  } else {
    matrix.setBrightness(DAY_BRIGHTNESS);
  }
}

#endif
