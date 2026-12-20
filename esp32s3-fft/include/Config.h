#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <atomic>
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
#ifndef OTA_PASSWORD
#define OTA_PASSWORD ""
#endif
#ifndef DEVICE_API_TOKEN
#define DEVICE_API_TOKEN ""
#endif
#ifndef HOME_LAT
#define HOME_LAT "10.7769"
#endif
#ifndef HOME_LON
#define HOME_LON "106.7009"
#endif
#ifndef FFT_LAN_IP
#define FFT_LAN_IP ""
#endif
inline const char* ssid     = WIFI_DEFAULT_SSID;
inline const char* password = WIFI_DEFAULT_PASS;
inline const char* ntpServer = "pool.ntp.org";
inline const long  gmtOffset_sec = 7 * 3600; 
inline const int   daylightOffset_sec = 0;

// --- CẤU HÌNH IP TĨNH (STATIC IP - ĐƯỢC NẠP TỪ Secrets.h) ---
inline IPAddress local_IP(192, 168, 4, 2);       // Fallback trung tính; setup() nạp FFT_LAN_IP từ Secrets.h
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
inline std::atomic<uint16_t> fftWifiDrops{0};
inline std::atomic<uint16_t> fftEspNowTotalFails{0};
inline std::atomic<uint8_t> fftEspNowConsecFails{0};
inline uint8_t fftSavedWifiChannel = 0;
inline std::atomic<uint16_t> fftI2cRecoveries{0};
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
extern Adafruit_NeoMatrix matrix;
extern WiFiUDP udp;
inline const unsigned int localPort = 12345;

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
// Độ sáng PHẦN CỨNG THẬT (0..255) theo khung giờ: đây chính là trần hwBr đưa vào đường cong CIE (không đụng bù Gamma 2.2)
inline volatile uint8_t bedlightFftDayBr = FFT_MAX_HW_BRIGHTNESS_DAY;
inline volatile uint8_t bedlightFftEveBr = FFT_MAX_HW_BRIGHTNESS_DAY;
inline volatile uint8_t bedlightFftNightBr = 8;
// Trần dòng (mA) & mức mở khóa: 0 = khóa (<=1800mA, độ sáng<=80), 1 = mở (<=4000mA, <=255), 2 = xác nhận lần 2 (<=8000mA)
inline volatile uint16_t fftMaxLedMa = FFT_MAX_LED_MA;
inline volatile uint8_t fftUnlockLvl = 0;

// Đường cong VEML7700 đồng bộ từ Bedlight cho chế độ standalone fallback
inline bool     fftLuxAutoEn = true;
inline uint16_t fftLuxK10 = 0;
inline uint8_t  fftLuxCurveCnt = LUX_CURVE_POINTS;
inline uint16_t fftLuxCurveLux[LUX_CURVE_MAX_POINTS] = {0, 5, 30, 150, 600, 0, 0, 0};
inline uint8_t  fftLuxCurvePct[LUX_CURVE_MAX_POINTS] = {12, 28, 55, 82, 100, 0, 0, 0};
inline uint8_t  fftLuxNightCurveCnt = LUX_CURVE_POINTS;
inline uint16_t fftLuxNightCurveLux[LUX_CURVE_MAX_POINTS] = {0, 5, 30, 150, 600, 0, 0, 0};
inline uint8_t  fftLuxNightCurvePct[LUX_CURVE_MAX_POINTS] = {10, 20, 34, 50, 65, 0, 0, 0};
inline float    fftLocalViewLux = 0.0f;
inline bool     fftLocalLuxInit = false;

inline uint8_t fftClampHw(int v, uint8_t lvl) {
  return (uint8_t)constrain(v, 0, lvl ? 255 : (int)FFT_MAX_HW_BRIGHTNESS_DAY);
}
inline uint16_t fftClampMa(int v, uint8_t lvl) {
  int hi = (lvl >= 2) ? 8000 : (lvl == 1 ? 4000 : (int)FFT_MAX_LED_MA);
  return (uint16_t)constrain(v, 500, hi);
}
inline void fftApplyPowerLimits() {
  uint8_t l = fftUnlockLvl > 2 ? 2 : fftUnlockLvl;
  fftUnlockLvl = l;
  bedlightFftDayBr = fftClampHw(bedlightFftDayBr, l);
  bedlightFftEveBr = fftClampHw(bedlightFftEveBr, l);
  bedlightFftNightBr = fftClampHw(bedlightFftNightBr, l);
  fftMaxLedMa = fftClampMa(fftMaxLedMa, l);
}

// --- BIẾN TRẠNG THÁI DÙNG CHUNG ---
inline volatile bool isScreenOffByGesture = false; 
inline volatile int standbyTheme = 0; // 0: F1, 1: Fire, 2: Rain, 3: Ocean Waves, 4: Nyan Cat, 5: Cake, 6: Meteor/Snow, 7: Bedroom Env
inline volatile bool isPajOK = false;

// Dữ liệu cụm cảm biến môi trường & RTC I2C (SHT45 + SCD40 + DS3231)
inline int16_t roomTempX10 = -32768;
inline uint16_t roomHumX10 = 0xFFFF;
inline uint16_t roomCo2Ppm = 0;
inline uint32_t roomLuxX10 = ROOM_LUX_INVALID;
inline int16_t scdTempX10 = -32768;
inline uint16_t scdHumX10 = 0xFFFF;
inline uint32_t ds3231Epoch = 0;
inline uint8_t envSensorFlags = 0;
inline uint8_t envSensorFlags2 = 0;
inline int8_t envTempSource = 0;
inline uint16_t envPacketSeq = 0;
inline char fftI2cScanStr[64] = "";
inline volatile uint32_t pendingRtcSyncEpoch = 0;
inline volatile unsigned long pendingRtcSyncAtMs = 0;
inline volatile bool pendingScd40Frc = false;
inline volatile int8_t lastScd40FrcStatus = 0; // 0=idle, 1=running, 2=ok, -1=fail
inline volatile int16_t lastScd40FrcCorr = 0;
inline volatile bool pendingScd40Reinit = false;
inline volatile bool pendingScd40SelfTest = false;
inline volatile int8_t lastScd40SelfTestStatus = 0; // 0=idle, 1=running, 2=pass, -1=fail
inline volatile uint16_t lastScd40SelfTestCode = 0;
inline volatile bool fftEnvImmediate = false;
inline uint32_t scdLastSampleAgeSec = 0;
inline uint32_t scdReinitCount = 0;
inline uint16_t scdReadyFalseStreak = 0;
inline uint16_t scdZeroStreak = 0;
inline uint16_t scdLastReadyWord = 0;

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
inline std::atomic<bool> fftFavForceRefresh{false};
inline char fftWxActiveTag[18] = "NHA";
inline volatile int fftWxActiveTemp = 28;
inline volatile int fftWxActiveRain = 0;

String buildFftFavoritesTickerLine();

enum AppState { STATE_VISUALIZER, STATE_STANDBY };
inline AppState currentState = STATE_STANDBY;

inline unsigned long lastAudioTime = 0;
inline bool hasAudioSignal = false;
inline const unsigned long IDLE_TIMEOUT_MS = 2500; 
inline const int TARGET_FPS = 30; 
inline const unsigned long FRAME_INTERVAL = 1000 / TARGET_FPS;
inline unsigned long lastRenderTime = 0;

void setF1Texts(const String* lastWin, const String* countdown, const String* wdc, const String* wcc);

String getF1Line(int page);

inline void markFftNvsDirty();

// --- HÀM THỜI GIAN NHANH ---
inline bool getFastLocalTime(struct tm * timeinfo) {
  if (!timeinfo) return false;
  time_t now; time(&now);
  struct tm tmBuf = {};
  if (localtime_r(&now, &tmBuf) != nullptr && tmBuf.tm_year > 120) {
    *timeinfo = tmBuf;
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
inline float fftCieLstarToLuminance(float p255) {
  float c = constrain(p255, 0.0f, 255.0f);
  float L = (c * 100.0f) / 255.0f;
  if (L <= 8.0f) return L / 903.3f;
  float f = (L + 16.0f) / 116.0f;
  return f * f * f;
}

inline void sanitizeFftLuxCurve(uint16_t luxArr[LUX_CURVE_MAX_POINTS], uint8_t pctArr[LUX_CURVE_MAX_POINTS], uint8_t& count, uint16_t maxLux = 5000) {
  if (count < 2) count = 2;
  if (count > LUX_CURVE_MAX_POINTS) count = LUX_CURVE_MAX_POINTS;
  for (int i = 0; i < (int)count; i++) {
    if (luxArr[i] > maxLux) luxArr[i] = maxLux;
    if (pctArr[i] > 100) pctArr[i] = 100;
  }
  for (int i = 1; i < (int)count; i++) {
    uint16_t kx = luxArr[i];
    uint8_t  ky = pctArr[i];
    int j = i - 1;
    while (j >= 0 && luxArr[j] > kx) {
      luxArr[j + 1] = luxArr[j];
      pctArr[j + 1] = pctArr[j];
      j--;
    }
    luxArr[j + 1] = kx;
    pctArr[j + 1] = ky;
  }
}

inline float evalFftLogLuxCurvePct(float lux, const uint16_t luxArr[], const uint8_t pctArr[], uint8_t count = LUX_CURVE_POINTS) {
  int cnt = (int)constrain((int)count, 2, LUX_CURVE_MAX_POINTS);
  if (!isfinite(lux) || lux < 0.0f) lux = 0.0f;
  if (lux <= (float)luxArr[0]) return (float)pctArr[0];
  if (lux >= (float)luxArr[cnt - 1]) return (float)pctArr[cnt - 1];
  float logL = log1pf(lux);
  for (int i = 0; i < cnt - 1; i++) {
    float x0 = (float)luxArr[i];
    float x1 = (float)luxArr[i + 1];
    if (lux <= x1) {
      float lx0 = log1pf(x0);
      float lx1 = log1pf(x1);
      float span = lx1 - lx0;
      if (span <= 1e-4f) return (float)pctArr[i + 1];
      float t = constrain((logL - lx0) / span, 0.0f, 1.0f);
      return (float)pctArr[i] + t * (float)((int)pctArr[i + 1] - (int)pctArr[i]);
    }
  }
  return (float)pctArr[cnt - 1];
}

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
uint8_t checkAutoBrightness(bool applyMatrix = true);

// Bù Gamma 2.2 từng kênh + Độ sáng CIE L* + Giới hạn dòng tuyến tính (bảo toàn tông màu) trước khi đẩy ra 512 LED
void showMatrixSafe();

// --- LƯU / ĐỌC CẤU HÌNH FFT TRONG FLASH NVS (DEBOUNCED) ---
inline portMUX_TYPE fftNvsMux = portMUX_INITIALIZER_UNLOCKED;
extern Preferences fftPrefs;
inline volatile bool fftNvsDirty = false;
inline volatile unsigned long fftNvsDirtyAtMs = 0;

inline void markFftNvsDirty() {
  portENTER_CRITICAL(&fftNvsMux);
  fftNvsDirty = true;
  fftNvsDirtyAtMs = millis();
  portEXIT_CRITICAL(&fftNvsMux);
}

void loadFftStateFromNVS();

void saveFftStateToNVS();

void saveFftWifiChannelIfChanged(uint8_t ch);

#endif
