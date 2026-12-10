#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include <WebServer.h>
#include <Update.h>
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
#include <esp_system.h>
#include <esp_wifi.h>
#include "EspNowLink.h"

// --- WI-FI & NTP ---
#if __has_include("Secrets.h")
#include "Secrets.h"
#endif
#ifndef WIFI_DEFAULT_SSID
#define WIFI_DEFAULT_SSID ""
#endif
#ifndef WIFI_DEFAULT_PASS
#define WIFI_DEFAULT_PASS ""
#endif
inline const char* ssid     = WIFI_DEFAULT_SSID;
inline const char* password = WIFI_DEFAULT_PASS;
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
#define PAJ7620_ROTATE_180 true // Lật 180 độ trục UP<->DOWN và LEFT<->RIGHT cho PAJ7620 gắn ngược
#define SDA_PIN 8
#define SCL_PIN 9
#define LED_PIN 10   
#define GES_REACTION_TIME 55 

// --- ĐỘ SÁNG MA TRẬN & BÙ GAMMA 1.85 (512 LED WS2812B) ---
#define FFT_MAX_HW_BRIGHTNESS_DAY   80   // Giới hạn an toàn dòng điện ban ngày (~15-30% LED duty)
#define FFT_MAX_HW_BRIGHTNESS_NIGHT 18   // Sáng dịu ban đêm tránh chói mắt và tiết kiệm điện
#define FFT_GAMMA_VALUE             1.85f
#define FFT_MAX_LED_MA              1800 // Ngân sách dòng tối đa (mA) chống sụt áp/nhiễu xung khi bật full 512 LED (Theme Lửa)

// Bộ đếm sức khỏe & giám sát nguồn FFT
inline uint32_t fftBootCount = 0;
inline uint8_t  fftResetReason = 0;
inline uint16_t fftWifiDrops = 0;
inline volatile uint16_t fftEspNowTotalFails = 0;
inline volatile uint8_t fftEspNowConsecFails = 0;
inline uint8_t fftSavedWifiChannel = 0;
inline volatile uint16_t fftI2cRecoveries = 0;
inline uint16_t fftMaxFrameMs = 0;
inline uint8_t  fftLastHwBr = 0;
inline float    fftFadePerceptualBr = 0.0f;
inline unsigned long fftLastFadeTimeMs = 0;
inline uint8_t  fftPowerScalePct = 100;
inline uint16_t fftEstCurrentMa = 100;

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

// --- ĐỒNG BỘ ĐA NHÂN & HÀNG ĐỢI ESP-NOW ---
inline SemaphoreHandle_t f1TextMutex = nullptr;
inline portMUX_TYPE fftRxMux = portMUX_INITIALIZER_UNLOCKED;
inline portMUX_TYPE fftStateMux = portMUX_INITIALIZER_UNLOCKED;
inline portMUX_TYPE fftEnvMux = portMUX_INITIALIZER_UNLOCKED;

#define FFT_CMD_Q_SIZE 8
struct FftQueuedCmd {
  uint8_t mac[6];
  EspNowCommandPacket pkt;
};
inline FftQueuedCmd fftCmdQueue[FFT_CMD_Q_SIZE];
inline volatile int fftCmdHead = 0;
inline volatile int fftCmdTail = 0;

inline EspNowConfigPacket pendingCfgPkt = {};
inline volatile bool pendingCfgReady = false;
inline volatile int pendingCfgLen = 0;
inline volatile bool fftTelemetryImmediate = false;
inline volatile bool isOtaUpdating = false;
inline volatile bool ntpConfigured = false;

// Lịch & thời tiết đồng bộ từ Bedlight
inline volatile bool bedlightWxValid = false;
inline volatile unsigned long bedlightWxLastMs = 0;
inline volatile uint8_t bedlightNightHour = 21;
inline volatile uint8_t bedlightCurfewHour = 0;
inline volatile uint8_t bedlightWakeHour = 6;
inline volatile uint8_t bedlightNightMin = 0;
inline volatile uint8_t bedlightCurfewMin = 0;
inline volatile uint8_t bedlightWakeMin = 0;
inline volatile uint8_t bedlightEveningHour = 17;
inline volatile uint8_t bedlightEveningMin = 0;
inline volatile uint8_t bedlightFftDayBr = 150;
inline volatile uint8_t bedlightFftEveBr = 255;
inline volatile uint8_t bedlightFftNightBr = 160;

// --- BIẾN TRẠNG THÁI DÙNG CHUNG ---
inline volatile bool isScreenOffByGesture = false; 
inline volatile int standbyTheme = 0; // 0: F1, 1: Fire, 2: Rain, 3: Ocean Waves, 4: Nyan Cat, 5: Cake, 6: Clock+Weather, 7: Meteor/Snow, 8: Bedroom Env
inline volatile bool isPajOK = false;

// Dữ liệu cụm cảm biến môi trường & RTC I2C (SHT45 + SCD40 + DS3231)
inline int16_t roomTempX10 = -32768;
inline uint16_t roomHumX10 = 0xFFFF;
inline uint16_t roomCo2Ppm = 0;
inline int16_t scdTempX10 = -32768;
inline uint16_t scdHumX10 = 0xFFFF;
inline uint32_t ds3231Epoch = 0;
inline uint8_t envSensorFlags = 0;
inline int8_t envTempSource = 0;
inline uint16_t envPacketSeq = 0;
inline char fftI2cScanStr[64] = "";
inline volatile uint32_t pendingRtcSyncEpoch = 0;

inline String currentTrack    = "";
inline String f1LastWinText   = "LAST: FETCHING...";
inline String f1CountdownText = "NEXT: FETCHING...";
inline String f1WdcText       = "WDC: FETCHING...";
inline String f1WccText       = "WCC: FETCHING...";

inline volatile int currentTemp = 28;
inline volatile int rainChance  = 0;

// --- VỊ TRÍ ƯA THÍCH TỪ FIREBASE HIỂN THỊ TRÊN LED MATRIX FFT ---
#define FFT_FIREBASE_RTDB_BASE "https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/bedlight"
#define FFT_MAX_FAV_LOCS 8

struct FftFavLocation {
  char id[36];
  char tag[18];      // Nhãn ASCII in hoa trên LED, vd: "DA LAT", "CTY"
  char lat[16];
  char lon[16];
  int16_t tempC;
  uint8_t rainProb;
  bool showOnFft;
  bool weatherValid;
};

inline SemaphoreHandle_t fftWxMutex = nullptr;
inline FftFavLocation fftFavLocs[FFT_MAX_FAV_LOCS] = {};
inline int fftFavLocCount = 0;
inline char fftWxMode[40] = "cycle"; // "home" | "cycle" | "<favId>"
inline uint8_t fftWxCycleSec = 6;    // 3..30 giây mỗi vị trí
inline volatile bool fftFavForceRefresh = false;
inline char fftWxActiveTag[18] = "NHA";
inline volatile int fftWxActiveTemp = 28;
inline volatile int fftWxActiveRain = 0;

inline void getActiveFftWeatherDisplay(
    char* outTag, size_t tagSz,
    int* outTemp, int* outRain,
    bool* outShowTagPhase, int* outSlotIdx,
    int* outTotalSlots, unsigned long* outElapsedMs)
{
  struct WxSlot {
    char tag[18];
    int temp;
    int rain;
  };
  WxSlot slots[1 + FFT_MAX_FAV_LOCS];
  int total = 0;
  char modeCopy[40] = "cycle";
  uint8_t cycleSec = 6;
  bool onlyPinned = false;

  auto buildSlots = [&]() {
    strlcpy(modeCopy, fftWxMode, sizeof(modeCopy));
    cycleSec = (uint8_t)constrain((int)fftWxCycleSec, 3, 30);

    if (strcmp(modeCopy, "home") == 0) {
      strlcpy(slots[0].tag, "NHA", sizeof(slots[0].tag));
      slots[0].temp = currentTemp;
      slots[0].rain = rainChance;
      total = 1;
      return;
    }

    if (strcmp(modeCopy, "cycle") == 0) {
      strlcpy(slots[0].tag, "NHA", sizeof(slots[0].tag));
      slots[0].temp = currentTemp;
      slots[0].rain = rainChance;
      total = 1;
      for (int i = 0; i < fftFavLocCount && i < FFT_MAX_FAV_LOCS; i++) {
        if (fftFavLocs[i].showOnFft && fftFavLocs[i].weatherValid) {
          strlcpy(slots[total].tag, fftFavLocs[i].tag, sizeof(slots[total].tag));
          slots[total].temp = fftFavLocs[i].tempC;
          slots[total].rain = fftFavLocs[i].rainProb;
          total++;
        }
      }
      return;
    }

    // Ghim 1 vị trí cụ thể theo id
    for (int i = 0; i < fftFavLocCount && i < FFT_MAX_FAV_LOCS; i++) {
      if (strcmp(fftFavLocs[i].id, modeCopy) == 0 && fftFavLocs[i].weatherValid) {
        strlcpy(slots[0].tag, fftFavLocs[i].tag, sizeof(slots[0].tag));
        slots[0].temp = fftFavLocs[i].tempC;
        slots[0].rain = fftFavLocs[i].rainProb;
        total = 1;
        onlyPinned = true;
        return;
      }
    }

    // Fallback về Ở nhà nếu chưa tìm thấy hoặc chưa tải xong
    strlcpy(slots[0].tag, "NHA", sizeof(slots[0].tag));
    slots[0].temp = currentTemp;
    slots[0].rain = rainChance;
    total = 1;
  };

  if (fftWxMutex && xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    buildSlots();
    xSemaphoreGive(fftWxMutex);
  } else if (!fftWxMutex) {
    buildSlots();
  } else {
    strlcpy(slots[0].tag, "NHA", sizeof(slots[0].tag));
    slots[0].temp = currentTemp;
    slots[0].rain = rainChance;
    total = 1;
  }

  unsigned long slotMs = (unsigned long)cycleSec * 1000UL;
  unsigned long nowMs = millis();
  int idx = (total > 1) ? (int)((nowMs / slotMs) % (unsigned long)total) : 0;
  unsigned long elapsed = nowMs % slotMs;
  bool showTag = (total > 1) || onlyPinned;

  strlcpy(outTag, slots[idx].tag, tagSz);
  *outTemp = slots[idx].temp;
  *outRain = slots[idx].rain;
  *outShowTagPhase = showTag;
  *outSlotIdx = idx;
  *outTotalSlots = total;
  *outElapsedMs = elapsed;

  if (fftWxMutex && xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(5)) == pdTRUE) {
    strlcpy(fftWxActiveTag, slots[idx].tag, sizeof(fftWxActiveTag));
    fftWxActiveTemp = slots[idx].temp;
    fftWxActiveRain = slots[idx].rain;
    xSemaphoreGive(fftWxMutex);
  }
}

inline String buildFftFavoritesTickerLine() {
  String out = "";
  auto collect = [&]() {
    int validCnt = 0;
    for (int i = 0; i < fftFavLocCount && i < FFT_MAX_FAV_LOCS; i++) {
      if (fftFavLocs[i].showOnFft && fftFavLocs[i].weatherValid) validCnt++;
    }
    if (validCnt == 0) return;

    char buf[48];
    snprintf(buf, sizeof(buf), "NHA %dC(%d%%)", (int)currentTemp, (int)rainChance);
    out = String(buf);
    for (int i = 0; i < fftFavLocCount && i < FFT_MAX_FAV_LOCS; i++) {
      if (fftFavLocs[i].showOnFft && fftFavLocs[i].weatherValid) {
        snprintf(buf, sizeof(buf), " | %s %dC(%d%%)", fftFavLocs[i].tag, (int)fftFavLocs[i].tempC, (int)fftFavLocs[i].rainProb);
        out += buf;
      }
    }
  };
  if (fftWxMutex && xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    collect();
    xSemaphoreGive(fftWxMutex);
  } else if (!fftWxMutex) {
    collect();
  }
  return out;
}

enum AppState { STATE_VISUALIZER, STATE_STANDBY };
inline AppState currentState = STATE_STANDBY;

inline unsigned long lastAudioTime = 0;
inline bool hasAudioSignal = false;
inline const unsigned long IDLE_TIMEOUT_MS = 2500; 
inline const int TARGET_FPS = 30; 
inline const unsigned long FRAME_INTERVAL = 1000 / TARGET_FPS;
inline unsigned long lastRenderTime = 0;

inline void setF1Texts(const String* lastWin, const String* countdown, const String* wdc, const String* wcc) {
  if (!f1TextMutex) {
    if (lastWin)   f1LastWinText   = *lastWin;
    if (countdown) f1CountdownText = *countdown;
    if (wdc)       f1WdcText       = *wdc;
    if (wcc)       f1WccText       = *wcc;
  } else if (xSemaphoreTake(f1TextMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    if (lastWin)   f1LastWinText   = *lastWin;
    if (countdown) f1CountdownText = *countdown;
    if (wdc)       f1WdcText       = *wdc;
    if (wcc)       f1WccText       = *wcc;
    xSemaphoreGive(f1TextMutex);
  }
}

inline String getF1Line(int page) {
  String out = "";
  if (!f1TextMutex) {
    if (page == 1) out = f1LastWinText;
    else if (page == 2) out = f1CountdownText;
    else if (page == 3) out = f1WdcText;
    else if (page == 4) out = f1WccText;
  } else if (xSemaphoreTake(f1TextMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    if (page == 1) out = f1LastWinText;
    else if (page == 2) out = f1CountdownText;
    else if (page == 3) out = f1WdcText;
    else if (page == 4) out = f1WccText;
    xSemaphoreGive(f1TextMutex);
  }
  return out;
}

inline void markFftNvsDirty();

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

// Bảng tra cứu Gamma 2.2 cho từng kênh màu R/G/B của LED WS2812B (giữ chuẩn màu & chuyển sắc mượt)
inline const uint8_t* getWs2812GammaLut() {
  static uint8_t lut[256];
  static bool ready = false;
  if (!ready) {
    lut[0] = 0;
    for (int i = 1; i < 256; i++) {
      int v = (int)roundf(255.0f * powf((float)i / 255.0f, 2.2f));
      lut[i] = (uint8_t)constrain(v, 1, 255);
    }
    ready = true;
  }
  return lut;
}

// Ánh xạ phi tuyến chuẩn CIE 1931 L* từ thang logic 0..255 sang giới hạn dòng an toàn
inline uint8_t calculateHwBrightness(uint8_t br255, uint8_t maxHwLimit) {
  if (br255 == 0 || maxHwLimit == 0) return 0;
  float L = ((float)br255 * 100.0f) / 255.0f;
  float y = (L <= 8.0f) ? (L / 903.3f) : powf((L + 16.0f) / 116.0f, 3.0f);
  uint8_t minHw = (maxHwLimit >= 3) ? 3 : 1;
  float gammaDuty = (float)minHw + y * (float)(maxHwLimit - minHw);
  return (uint8_t)constrain((int)roundf(gammaDuty), (int)minHw, (int)maxHwLimit);
}

// Ánh xạ CIE 1931 L* mượt liên tục trong quá trình fade (kể cả vùng 0..10 để tắt/bật êm như đèn chính)
inline uint8_t calculateFadedHwBrightness(float br255f, uint8_t maxHwLimit) {
  if (br255f <= 0.4f || maxHwLimit == 0) return 0;
  float clamped = constrain(br255f, 0.0f, 255.0f);
  uint8_t minHw = (maxHwLimit >= 3) ? 3 : 1;
  if (clamped < 10.0f) {
    float subDuty = (clamped / 10.0f) * (float)minHw;
    int rounded = (int)roundf(subDuty);
    return (uint8_t)constrain(rounded, 0, (int)minHw);
  }
  float L = (clamped * 100.0f) / 255.0f;
  float y = (L <= 8.0f) ? (L / 903.3f) : powf((L + 16.0f) / 116.0f, 3.0f);
  float gammaDuty = (float)minHw + y * (float)(maxHwLimit - minHw);
  return (uint8_t)constrain((int)roundf(gammaDuty), (int)minHw, (int)maxHwLimit);
}

inline bool isFftMinuteInRange(int m, int startM, int endM) {
  if (m < 0 || m >= 1440) return false;
  if (startM == endM) return false;
  if (startM < endM) return (m >= startM && m < endM);
  return (m >= startM || m < endM);
}

// Cập nhật độ sáng ma trận LED theo chế độ nguồn & thời gian (chỉ gọi từ Core 1)
inline uint8_t checkAutoBrightness(bool applyMatrix = true) {
  struct tm timeinfo;
  bool hasTime = getFastLocalTime(&timeinfo);
  int curMinOfDay = hasTime ? (timeinfo.tm_hour * 60 + timeinfo.tm_min) : -1;
  int eveM = (int)bedlightEveningHour * 60 + (int)bedlightEveningMin;
  int nigM = (int)bedlightNightHour * 60 + (int)bedlightNightMin;
  int curM = (int)bedlightCurfewHour * 60 + (int)bedlightCurfewMin;
  int wakM = (int)bedlightWakeHour * 60 + (int)bedlightWakeMin;

  bool isCurfew  = hasTime && isFftMinuteInRange(curMinOfDay, curM, wakM);
  bool isNight   = hasTime && !isCurfew && isFftMinuteInRange(curMinOfDay, nigM, curM);
  bool isEvening = hasTime && !isCurfew && !isNight && isFftMinuteInRange(curMinOfDay, eveM, nigM);

  bool hasBedlightLink = (lastBedlightPacketMs > 0 && (millis() - lastBedlightPacketMs < 10000));

  // Tự động trở về AUTO_SYNC vào đúng giờ:phút thức dậy (khi chạy độc lập chưa có Bedlight sync)
  static int lastMinOfDay = -1;
  if (hasTime && curMinOfDay != lastMinOfDay) {
    if (!hasBedlightLink && lastMinOfDay >= 0 && curMinOfDay == wakM && currentPowerMode != PWR_AUTO_SYNC) {
      currentPowerMode = PWR_AUTO_SYNC;
      isScreenOffByGesture = false;
      markFftNvsDirty();
      fftTelemetryImmediate = true;
    }
    lastMinOfDay = curMinOfDay;
  }

  bool isNightAuto = (currentPowerMode == PWR_AUTO_SYNC) &&
                     ((hasBedlightLink && bedlightAutoTargetOn == 2) ||
                      (!hasBedlightLink && isNight));
  uint8_t maxHw = isNightAuto ? FFT_MAX_HW_BRIGHTNESS_NIGHT : FFT_MAX_HW_BRIGHTNESS_DAY;

  uint8_t targetBr255 = 0;

  if (currentPowerMode == PWR_OFF) {
    targetBr255 = 0;
  } else if (currentPowerMode == PWR_FORCE_ON) {
    targetBr255 = currentLogicBrightness;
  } else { // PWR_AUTO_SYNC
    if (hasBedlightLink) {
      if (bedlightAutoTargetOn == 0) {
        targetBr255 = 0;
      } else {
        targetBr255 = bedlightAutoBrightness255;
      }
    } else {
      // Fallback khi Bedlight chưa bật hoặc mất kết nối
      if (!hasTime) {
        targetBr255 = (bedlightFftDayBr > 0) ? bedlightFftDayBr : 150;
      } else if (isCurfew) {
        targetBr255 = 0;
      } else if (isNight) {
        targetBr255 = bedlightFftNightBr;
      } else if (isEvening) {
        targetBr255 = bedlightFftEveBr;
      } else {
        targetBr255 = bedlightFftDayBr;
      }
    }
  }

  if (!applyMatrix) {
    return calculateHwBrightness(targetBr255, maxHw);
  }

  // Fade mượt trực tiếp trong không gian cảm nhận CIE 1931 L* + fade mượt cap maxHw (80 <-> 18)
  unsigned long nowMs = millis();
  if (fftLastFadeTimeMs == 0) fftLastFadeTimeMs = nowMs;
  float dtSec = constrain((float)(nowMs - fftLastFadeTimeMs) / 1000.0f, 0.004f, 0.060f);
  fftLastFadeTimeMs = nowMs;
  float alpha = 1.0f - expf(-dtSec / 0.16f);

  float targetF = (float)targetBr255;
  float diff = targetF - fftFadePerceptualBr;
  if (fabsf(diff) <= 0.35f) {
    fftFadePerceptualBr = targetF;
  } else {
    float step = diff * alpha;
    float minStep = 35.0f * dtSec;
    if (fabsf(step) < minStep) step = copysignf(minStep, diff);
    if (fabsf(step) >= fabsf(diff) || fabsf(diff - step) <= 0.35f) {
      fftFadePerceptualBr = targetF;
    } else {
      fftFadePerceptualBr += step;
    }
  }

  static float fftFadeMaxHw = (float)FFT_MAX_HW_BRIGHTNESS_DAY;
  float targetMaxHwF = (float)maxHw;
  float diffHw = targetMaxHwF - fftFadeMaxHw;
  if (fabsf(diffHw) <= 0.15f) {
    fftFadeMaxHw = targetMaxHwF;
  } else {
    fftFadeMaxHw += diffHw * alpha;
  }
  uint8_t curMaxHw = (uint8_t)constrain((int)roundf(fftFadeMaxHw), 1, FFT_MAX_HW_BRIGHTNESS_DAY);

  uint8_t hwBr = calculateFadedHwBrightness(fftFadePerceptualBr, curMaxHw);
  fftLastHwBr = hwBr;
  // Giữ buffer của matrix ở mức full 8-bit; việc bù Gamma 2.2 + độ sáng CIE L* + Power Limiter được thực hiện đồng bộ trong showMatrixSafe()
  matrix.setBrightness(255);
  return hwBr;
}

// Bù Gamma 2.2 từng kênh + Độ sáng CIE L* + Giới hạn dòng tuyến tính (bảo toàn tông màu) trước khi đẩy ra 512 LED
inline void showMatrixSafe() {
  uint8_t* px = matrix.getPixels();
  uint16_t nBytes = matrix.numPixels() * 3;
  uint32_t sumRgb = 0;
  uint8_t hwBr = fftLastHwBr;
  const uint8_t* gLut = getWs2812GammaLut();

  if (px && nBytes > 0) {
    if (hwBr == 0) {
      memset(px, 0, nBytes);
    } else {
      for (uint16_t i = 0; i < nBytes; i++) {
        uint8_t orig = px[i];
        if (orig == 0) continue;
        uint32_t g = gLut[orig];
        uint32_t v = (g * (uint32_t)hwBr + 127UL) / 255UL;
        if (v == 0 && orig >= 12) v = 1;
        px[i] = (uint8_t)v;
        sumRgb += v;
      }
    }
  }

  uint32_t estMa = 100UL + (sumRgb * 20UL) / 255UL;
  if (estMa > FFT_MAX_LED_MA && sumRgb > 0) {
    uint32_t budgetMa = FFT_MAX_LED_MA - 100UL;
    uint32_t rawMa = estMa - 100UL;
    uint32_t scale256 = (budgetMa * 256UL) / rawMa;
    if (scale256 < 64UL) scale256 = 64UL;
    if (scale256 > 256UL) scale256 = 256UL;
    for (uint16_t i = 0; i < nBytes; i++) {
      px[i] = (uint8_t)(((uint32_t)px[i] * scale256) >> 8);
    }
    fftPowerScalePct = (uint8_t)constrain((int)((scale256 * 100UL) / 256UL), 25, 100);
    fftEstCurrentMa = (uint16_t)(100UL + ((rawMa * scale256) >> 8));
  } else {
    fftPowerScalePct = 100;
    fftEstCurrentMa = (uint16_t)min((uint32_t)65535UL, estMa);
  }
  matrix.show();
}

// Kiểm tra xem bảng LED có đang ở chế độ Đồng hồ đêm tối giản hay không
inline bool isNightClockModeActive() {
  if (currentPowerMode != PWR_AUTO_SYNC) return false;
  if (lastBedlightPacketMs > 0 && (millis() - lastBedlightPacketMs < 10000)) {
    return (bedlightAutoTargetOn == 2);
  }
  struct tm timeinfo;
  if (getFastLocalTime(&timeinfo)) {
    int m = timeinfo.tm_hour * 60 + timeinfo.tm_min;
    int nigM = (int)bedlightNightHour * 60 + (int)bedlightNightMin;
    int curM = (int)bedlightCurfewHour * 60 + (int)bedlightCurfewMin;
    int wakM = (int)bedlightWakeHour * 60 + (int)bedlightWakeMin;
    if (isFftMinuteInRange(m, curM, wakM)) return false;
    return isFftMinuteInRange(m, nigM, curM);
  }
  return false;
}

// --- LƯU / ĐỌC CẤU HÌNH FFT TRONG FLASH NVS (DEBOUNCED) ---
inline portMUX_TYPE fftNvsMux = portMUX_INITIALIZER_UNLOCKED;
inline Preferences fftPrefs;
inline volatile bool fftNvsDirty = false;
inline volatile unsigned long fftNvsDirtyAtMs = 0;

inline void markFftNvsDirty() {
  portENTER_CRITICAL(&fftNvsMux);
  fftNvsDirty = true;
  fftNvsDirtyAtMs = millis();
  portEXIT_CRITICAL(&fftNvsMux);
}

inline void loadFftStateFromNVS() {
  fftPrefs.begin("fftcfg", false);
  standbyTheme = constrain((int)fftPrefs.getUChar("theme", 0), 0, FFT_THEME_COUNT - 1);
  currentLogicBrightness = constrain((int)fftPrefs.getUChar("br", 180), 10, 255);
  currentSpeedPercent = constrain((int)fftPrefs.getUChar("spd", 100), 10, 200);
  speedFactor = currentSpeedPercent / 100.0f;
  uint8_t savedPwr = fftPrefs.getUChar("pwr", PWR_AUTO_SYNC);
  currentPowerMode = (savedPwr <= PWR_AUTO_SYNC) ? savedPwr : PWR_AUTO_SYNC;
  isScreenOffByGesture = (currentPowerMode == PWR_OFF);
  fftBootCount = fftPrefs.getULong("boots", 0) + 1;
  fftPrefs.putULong("boots", fftBootCount);
  fftSavedWifiChannel = fftPrefs.getUChar("wfCh", 0);
  fftPrefs.end();
  Serial.printf("[NVS] Loaded FFT (boot #%lu): theme=%d, br=%u, spd=%u%%, pwr=%u\n",
                (unsigned long)fftBootCount, standbyTheme, currentLogicBrightness, currentSpeedPercent, currentPowerMode);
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

inline void saveFftWifiChannelIfChanged(uint8_t ch) {
  if (ch < 1 || ch > 13 || ch == fftSavedWifiChannel) return;
  fftSavedWifiChannel = ch;
  fftPrefs.begin("fftcfg", false);
  fftPrefs.putUChar("wfCh", ch);
  fftPrefs.end();
}

#endif
