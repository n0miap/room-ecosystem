#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <atomic>
#include <FS.h>
#include <SD_MMC.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <ArduinoOTA.h>
#include <Update.h>
#include <time.h>
#include <math.h>
#include <esp_system.h>
#include <esp_wifi.h>
#include <IRremote.hpp>
#include <DFRobot_DF2301Q.h>
#pragma pack() // BẮT BUỘC: Vá lỗi thư viện DFRobot_DF2301Q để sót #pragma pack(1)
#include <Adafruit_NeoPixel.h>
#include "EspNowLink.h"

// Trạng thái Node FFT lưu trên bộ nhớ Bedlight (tách khỏi header giao thức chung EspNowLink.h)
inline uint8_t fftMac[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
inline bool fftPeerAdded = false;
inline bool fftNodeOnline = false;
inline unsigned long lastFftTelemetryMs = 0;
inline EspNowTelemetryPacket lastFftTelemetry = {};
inline uint8_t fftPowerMode = PWR_AUTO_SYNC;
inline uint8_t fftManualBrightness = 180;
inline uint8_t fftSpeedPercent = 100;
inline int8_t fftThemeIndex = 0;
inline unsigned long lastFftHeartbeatMs = 0;
inline EspNowHealthPacket lastFftHealth = {};
inline unsigned long lastFftHealthMs = 0;
inline bool fftHealthOnline = false;
inline std::atomic<uint8_t> bedEspNowConsecFails{0};
inline uint8_t bedSavedWifiChannel = 0;
inline EspNowEnvPacket lastFftEnv = {};
inline unsigned long lastFftEnvMs = 0;
inline bool fftEnvOnline = false;

// =============================================================================
// --- 1. THÔNG TIN WIFI, OTA & ĐỒNG BỘ GIỜ NTP (CÓ THỂ GHI ĐÈ TỪ /config.txt) ---
// =============================================================================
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
#ifndef HOME_LOC_NAME
#define HOME_LOC_NAME "TP.HCM"
#endif
inline const char* ssid = WIFI_DEFAULT_SSID;
inline const char* pass = WIFI_DEFAULT_PASS;
#define OTA_HOSTNAME        "esp32-s3-bedlight"
#define WIFI_RETRY_MS       60000  // Kiểm tra kết nối lại WiFi mỗi 60 giây

// =============================================================================
// --- 2. SƠ ĐỒ CHÂN (PINOUT) BO MẠCH 2.8" ESP32-S3 DISPLAY (LCDWiki ES3C28P) ---
// =============================================================================
// Giắc cắm mở rộng GPIO (Expand Socket 1.25mm 4-Pin: IO2, IO3, IO14, IO21):
#define MOSFET_PIN          2    // IO2: Điều khiển MOSFET độ sáng đèn ngủ (PWM 10-bit 24kHz)
#define IR_RECEIVE_PIN      3    // IO3: Mắt nhận tín hiệu hồng ngoại (IR Remote)
#define HLK_OUT_PIN         14   // IO14: Chân OUT dự phòng của Radar (nếu có nối kèm)
#define FAN_PIN             21   // IO21: Điều khiển Rơ-le / MOSFET Bật-Tắt Quạt
#define RELAY_ON            HIGH // Mức kích hoạt bật quạt (HIGH hoặc LOW tùy module relay)
#define RELAY_OFF           LOW

// Cảm biến Giọng nói DFRobot SEN0539-EN (DF2301Q) cố định dùng I2C:
// Cắm chung vào cổng I2C (SDA = IO16, SCL = IO15) ở địa chỉ 0x64
#define VOICE_I2C_ADDR      0x64

// Cảm biến Radar HLK-LD2410C dùng 2 chân UART (cắm cổng UART 4P trên bo):
// - Nối chân TX của Radar -> IO44 (RADAR_RX_PIN)
// - Nối chân RX của Radar -> IO43 (RADAR_TX_PIN)
#define RADAR_RX_PIN        44
#define RADAR_TX_PIN        43
#define RADAR_BAUD          256000 // Baudrate mặc định của HLK-LD2410C

// Khe thẻ nhớ microSD trên bo ES3C28P (Chuẩn SDIO):
#define SD_MMC_CLK_PIN      38
#define SD_MMC_CMD_PIN      40
#define SD_MMC_D0_PIN       39
#define SD_MMC_D1_PIN       41
#define SD_MMC_D2_PIN       48
#define SD_MMC_D3_PIN       47

// Đèn LED RGB WS2812 onboard (IO42) & Đèn nền LCD (IO45)
#define RGB_LED_PIN         42
#define NUM_LEDS            1
#define LCD_BL_PIN          45

// =============================================================================
// --- 3. CẤU HÌNH PWM 10-BIT SIÊU ÂM (24kHz, 0..1023) + BÙ GAMMA ---
// =============================================================================
#define PWM_FREQ            24000  // 24kHz: Vượt ngưỡng nghe 20kHz (hết hẳn tiếng rít)
#define PWM_CHANNEL         2      // Tránh kênh 0 mặc định của thư viện IRremote
#define PWM_RESOLUTION      10     // 10-bit (0..1023): Hợp lệ ở 24kHz trên ESP32-S3
#define PWM_MAX_DUTY        1023
#define PWM_MIN_DUTY        18     // Mức sàn (~730ns) đủ nạp tụ Gate IRLB3034 ở 24kHz
#define GAMMA_VALUE         1.85f  // Tham chiếu; chuyển đổi thực tế dùng đường cong chuẩn CIE 1931 L* LUT 10-bit

// Mức độ sáng logic hiển thị & điều khiển (0..255)
#define MAX_BRIGHTNESS      255
#define STEP_VOICE          40
#define STEP_IR             25
#define FADE_INTERVAL_MS    8      // Nhịp fade 8ms -> Sáng/tắt êm trong ~0.9 giây

// Quản lý đèn nền màn hình LCD & Screensaver GIF
#define LCD_BRIGHT_ACTIVE   220
#define LCD_BRIGHT_DIMMED   15
#define LCD_DIM_TIMEOUT_MS  25000  // Sau 25s không thao tác: Ban ngày bật GIF, Ban đêm giảm sáng
#define GIF_MIN_PLAY_MS     5000   // Mỗi GIF chạy ít nhất 5 giây (và hết vòng lặp) mới đổi bài
#define GIF_MAX_PLAY_MS     30000  // Giới hạn tối đa 30s nếu gặp GIF dài vô tận
#define SLEEP_LOG_INTERVAL_MS (60 * 1000UL) // Ghi log giấc ngủ CSV vào thẻ SD mỗi 1 phút
#define DEFAULT_SLEEP_MIN_DIST_CM   0       // Khoảng cách tối thiểu vùng giường (cm, 0 = không giới hạn dưới)
#define DEFAULT_SLEEP_MAX_DIST_CM   0       // Khoảng cách tối đa vùng giường (cm, 0 = theo radarMaxDistCm)
#define DEFAULT_SLEEP_MOVE_ENG_MAX  20      // Ngưỡng MoveEnergy TB tối đa để tính là nằm yên (1..100)
#define DEFAULT_SLEEP_MAX_LAMP_BR   12      // Độ sáng đèn tối đa ban đêm vẫn tính ngủ (0..100, ~5%)
#define DEFAULT_SLEEP_MIN_DUR_MIN   30      // Thời lượng tối thiểu để lưu phiên ngủ (phút)
#define DEFAULT_SLEEP_ALLOW_DAY_NAP true    // Cho phép nhận diện ngủ trưa/ngủ ngắn ban ngày (chặt)

enum SleepDetectState : uint8_t {
  SLEEP_ST_AWAKE      = 0,
  SLEEP_ST_CANDIDATE  = 1,
  SLEEP_ST_SLEEPING   = 2,
  SLEEP_ST_WAKE_GRACE = 3
};

inline std::atomic<uint32_t> fbFastWindowUntilMs{0};
inline void fbNoteActiveWindow(uint32_t durationMs = 60000UL) {
  uint32_t until = (uint32_t)millis() + durationMs;
  fbFastWindowUntilMs.store(until == 0 ? 1UL : until, std::memory_order_relaxed);
}

inline unsigned long lastUserAwakeInteractMs = 0;
inline void noteUserAwakeInteraction() {
  unsigned long n = millis();
  lastUserAwakeInteractMs = n ? n : 1;
  fbNoteActiveWindow();
}

// =============================================================================
// --- 4. GIÁ TRỊ MẶC ĐỊNH CHO RADAR & KỊCH BẢN (SỬA Ở ĐÂY HOẶC TRÊN MÀN HÌNH) ---
// =============================================================================
#define DEFAULT_RADAR_MAX_DIST_CM   250 // Khoảng cách tối đa tính là có người (cm)
#define DEFAULT_RADAR_OFF_DELAY_SEC 30  // Thời gian countdown không thấy người liên tục trước khi tắt (giây)
#define RADAR_HYSTERESIS_CM         40     // Vùng trễ khoảng cách chống chập chờn ở mép ngưỡng
#define RADAR_GLITCH_DROP_MS        3500UL // Mất tín hiệu liên tục 3.5s mới tính là rời vùng
#define RADAR_UART_TIMEOUT_MS       5000UL // Timeout frame UART 5s trước khi fallback sang HLK_OUT_PIN
#define AUTO_REENABLE_AWAY_MS       (60UL * 60UL * 1000UL) // Rời vùng radar liên tục 1 giờ -> Tự bật lại Auto (Bedlight & FFT)
#define FALLBACK_NO_NTP_BR          80     // Độ sáng dự phòng khi chưa đồng bộ giờ NTP (~31%)
#define DEFAULT_NIGHT_MODE_BR       25  // Độ sáng đèn ngủ dịu ban đêm (thang 0..255, ~10%)
#define DEFAULT_FFT_DAY_BR          80  // Độ sáng PHẦN CỨNG thật FFT ban ngày (0..255, mở khóa mới >80)
#define DEFAULT_FFT_EVE_BR          80  // Độ sáng PHẦN CỨNG thật FFT chiều tối (0 = Tắt)
#define DEFAULT_FFT_NIGHT_BR        8   // Độ sáng PHẦN CỨNG thật FFT ban đêm (0 = Tắt)
#define DEFAULT_FFT_MAX_MA          1800 // Trần dòng LED FFT mặc định (mA)
#define FFT_LOCKED_MAX_HW           80  // Trần độ sáng khi chưa mở khóa
#define DEFAULT_GIO_BAT_DEN_TOI     17  // 17h: Chiều tối (bật sáng MAX)
#define DEFAULT_GIO_BAT_DEN_NGU     21  // 21h: Ban đêm (bật sáng dịu)
#define DEFAULT_GIO_TAT_HET         0   // 00h: Giới nghiêm tự tắt đèn & quạt, khóa radar
#define DEFAULT_GIO_THUC_DAY        6   // 06h: Sáng thức dậy, mở khóa radar

// Tự động bật/tắt Quạt theo Nhiệt độ (SHT45) & CO2 (SCD40) qua Fotek SSR (IO21)
#define DEFAULT_FAN_CLIMATE_AUTO     true
#define DEFAULT_FAN_TEMP_ON_X10      285     // 28.5°C -> Bật quạt (tắt khi <= 27.5°C)
#define DEFAULT_FAN_CO2_ON_PPM       1000    // 1000 ppm -> Bật quạt (tắt khi <= 850 ppm)
#define DEFAULT_FAN_ALLOW_DEEP_SLEEP false   // Mặc định tôn trọng giờ Ngủ sâu (00h..06h)
#define FAN_TEMP_HYST_X10            10      // Hysteresis nhiệt độ: 1.0°C
#define FAN_CO2_HYST_PPM             150     // Hysteresis CO2: 150 ppm
#define FAN_CLIMATE_MIN_HOLD_MS      180000UL // Chống đảo relay liên tục: giữ tối thiểu 3 phút

struct SystemSettings {
  uint16_t radarMaxDistCm   = DEFAULT_RADAR_MAX_DIST_CM;   // 0 .. 1000 cm
  uint16_t radarOffDelaySec = DEFAULT_RADAR_OFF_DELAY_SEC; // 0 .. 3600 giây
  uint8_t  nightModeBr      = DEFAULT_NIGHT_MODE_BR;       // 0 .. 255
  uint8_t  fftDayBr         = DEFAULT_FFT_DAY_BR;          // Độ sáng phần cứng thật 0 .. 255
  uint8_t  fftEveBr         = DEFAULT_FFT_EVE_BR;          // 0 .. 255 (0 = Tắt)
  uint8_t  fftNightBr       = DEFAULT_FFT_NIGHT_BR;        // 0 .. 255 (0 = Tắt)
  uint8_t  fftUnlockLvl     = 0;                           // 0 khóa, 1 mở (<=4000mA), 2 xác nhận lần 2 (<=8000mA)
  uint16_t fftMaxMa         = DEFAULT_FFT_MAX_MA;          // 500 .. 8000 mA
  uint8_t  eveningHour      = DEFAULT_GIO_BAT_DEN_TOI;     // 0 .. 23h
  uint8_t  nightHour        = DEFAULT_GIO_BAT_DEN_NGU;     // 0 .. 23h
  uint8_t  curfewHour       = DEFAULT_GIO_TAT_HET;         // 0 .. 23h
  uint8_t  wakeHour         = DEFAULT_GIO_THUC_DAY;        // 0 .. 23h
  uint8_t  eveningMin       = 0;                           // 0 .. 59 phút
  uint8_t  nightMin         = 0;                           // 0 .. 59 phút
  uint8_t  curfewMin        = 0;                           // 0 .. 59 phút
  uint8_t  wakeMin          = 0;                           // 0 .. 59 phút
  uint8_t  lcdBrightActive  = LCD_BRIGHT_ACTIVE;           // 0 .. 255
  uint8_t  lcdBrightDimmed  = LCD_BRIGHT_DIMMED;           // 0 .. 255
  uint16_t lcdDimTimeoutSec = (LCD_DIM_TIMEOUT_MS / 1000UL); // 0 .. 3600 giây (0 = tắt tự mờ)
  bool     fanClimateAuto    = DEFAULT_FAN_CLIMATE_AUTO;
  uint16_t fanTempOnX10      = DEFAULT_FAN_TEMP_ON_X10;   // 200 .. 380 (20.0..38.0°C)
  uint16_t fanCo2OnPpm       = DEFAULT_FAN_CO2_ON_PPM;    // 600 .. 2500 ppm
  bool     fanAllowDeepSleep = DEFAULT_FAN_ALLOW_DEEP_SLEEP;
  uint16_t sleepMinDistCm    = DEFAULT_SLEEP_MIN_DIST_CM; // 0 .. 600 cm
  uint16_t sleepMaxDistCm    = DEFAULT_SLEEP_MAX_DIST_CM; // 0 .. 600 cm (0 = theo radarMaxDistCm)
  uint8_t  sleepMoveEngMax   = DEFAULT_SLEEP_MOVE_ENG_MAX;// 1 .. 100
  uint8_t  sleepMaxLampBr    = DEFAULT_SLEEP_MAX_LAMP_BR; // 0 .. 100 (thang 0..255)
  uint16_t sleepMinDurMin    = DEFAULT_SLEEP_MIN_DUR_MIN; // 15 .. 180 phút
  bool     sleepAllowDayNap  = DEFAULT_SLEEP_ALLOW_DAY_NAP;
};

inline uint8_t clampFftHw(int v, uint8_t lvl) {
  return (uint8_t)constrain(v, 0, lvl ? 255 : FFT_LOCKED_MAX_HW);
}
inline uint16_t clampFftMa(int v, uint8_t lvl) {
  int hi = (lvl >= 2) ? 8000 : (lvl == 1 ? 4000 : DEFAULT_FFT_MAX_MA);
  return (uint16_t)constrain(v, 500, hi);
}
// Ép toàn bộ trần độ sáng/mA về đúng mức mở khóa hiện tại
inline void sanitizeFftPower(SystemSettings& s) {
  if (s.fftUnlockLvl > 2) s.fftUnlockLvl = 2;
  s.fftDayBr   = clampFftHw(s.fftDayBr, s.fftUnlockLvl);
  s.fftEveBr   = clampFftHw(s.fftEveBr, s.fftUnlockLvl);
  s.fftNightBr = clampFftHw(s.fftNightBr, s.fftUnlockLvl);
  s.fftMaxMa   = clampFftMa(s.fftMaxMa, s.fftUnlockLvl);
}

// =============================================================================
// --- 5. MÃ REMOTE HỒNG NGOẠI (IR) GỐC ---
// =============================================================================
inline const unsigned long CODE_POWER_BTN = 0xFD020707; // Toggle Bật / Tắt Đèn
inline const unsigned long CODE_TANG      = 0xF8070707; // Tăng sáng
inline const unsigned long CODE_GIAM      = 0xF40B0707; // Giảm sáng
inline const unsigned long CODE_NGU       = 0xF00F0707; // Chế độ ngủ dịu
inline const unsigned long CODE_QUAT_0    = 0x47B80707; // Phím Quạt 0: Toggle Bật / Tắt Quạt
inline const unsigned long CODE_QUAT_1    = 0xFB040707; // Phím Quạt 1: Bật Quạt
inline const unsigned long CODE_EXIT      = 0xFE010707; // Tắt tất cả (Đèn + Quạt)

// =============================================================================
// --- 6. CẤU HÌNH API THỜI TIẾT OPEN-METEO & TRẠNG THÁI THẺ SD ---
// =============================================================================
#define WEATHER_LAT         HOME_LAT
#define WEATHER_LON         HOME_LON
#define WEATHER_LOC_NAME    HOME_LOC_NAME
#define WEATHER_TIMEZONE    "Asia%2FBangkok"
#define WEATHER_INTERVAL_MS (15 * 60 * 1000)

struct HourlyForecastItem {
  uint8_t hour = 0;        // 0..23
  int8_t  tempC = 0;       // Làm tròn độ C
  uint8_t rainProb = 0;    // 0..100 (%)
  uint8_t weatherCode = 0; // Mã WMO
};

struct DailyForecastItem {
  uint8_t month = 0;       // 1..12
  uint8_t day = 0;         // 1..31
  uint8_t dow = 0;         // 0=CN, 1=T2 .. 6=T7
  int8_t  tempMin = 0;     // Làm tròn độ C
  int8_t  tempMax = 0;     // Làm tròn độ C
  uint8_t rainProb = 0;    // 0..100 (%)
  uint8_t weatherCode = 0; // Mã WMO
};

struct WeatherInfo {
  float temp = 0.0f;
  int humidity = 0;
  int rainProb = 0;
  float rainMm = 0.0f;
  int weatherCode = 0;
  bool valid = false;
  unsigned long lastUpdate = 0;
  HourlyForecastItem hourly[6];
  uint8_t hourlyCount = 0;
  DailyForecastItem daily[7];
  uint8_t dailyCount = 0;
};

// Trả về xác suất mưa lớn nhất (%) trong hiện tại / 3h tới nếu >= 70%, ngược lại 0
inline uint8_t getUpcomingRainAlertPct(const WeatherInfo& w) {
  if (!w.valid) return 0;
  int maxProb = constrain(w.rainProb, 0, 100);
  int hCheck = (w.hourlyCount < 2) ? (int)w.hourlyCount : 2;
  for (int i = 0; i < hCheck; i++) {
    if ((int)w.hourly[i].rainProb > maxProb) maxProb = w.hourly[i].rainProb;
  }
  return (maxProb >= 70) ? (uint8_t)maxProb : 0;
}

// Cấu hình mạng & vị trí có thể nạp động từ file /config.txt trên thẻ nhớ
struct RuntimeNetConfig {
  String wifiSsid = ssid;
  String wifiPass = pass;
  String weatherLat = WEATHER_LAT;
  String weatherLon = WEATHER_LON;
  String weatherName = WEATHER_LOC_NAME;
  bool hasNvsWeatherLoc = false;
};

inline RuntimeNetConfig netCfg;
inline SemaphoreHandle_t netCfgMutex = nullptr;

inline String sanitizeWeatherLocName(String raw) {
  raw.replace("\r", " ");
  raw.replace("\n", " ");
  raw.replace("=", "-");
  raw.trim();
  if (raw.length() > 48) {
    int cut = 48;
    while (cut > 0 && (((uint8_t)raw[cut] & 0xC0) == 0x80)) cut--;
    raw = raw.substring(0, cut);
    raw.trim();
  }
  return raw;
}

inline bool parseValidLatLon(const String& latStr, const String& lonStr) {
  if (latStr.length() == 0 || lonStr.length() == 0) return false;
  char* endLat = nullptr;
  char* endLon = nullptr;
  double latVal = strtod(latStr.c_str(), &endLat);
  double lonVal = strtod(lonStr.c_str(), &endLon);
  if (!endLat || *endLat != '\0' || !endLon || *endLon != '\0') return false;
  if (!isfinite(latVal) || !isfinite(lonVal)) return false;
  if (latVal < -90.0 || latVal > 90.0 || lonVal < -180.0 || lonVal > 180.0) return false;
  return true;
}

inline String sanitizeFavId(String raw) {
  raw.trim();
  String out = "";
  for (size_t i = 0; i < raw.length() && out.length() < 32; i++) {
    char c = raw[i];
    if (isalnum((unsigned char)c) || c == '_' || c == '-') out += c;
  }
  return out;
}

#define MAX_FAV_LOCATIONS 8
struct FavLocationItem {
  String id;
  String name;
  String lat;
  String lon;
};

inline FavLocationItem favLocs[MAX_FAV_LOCATIONS];
inline int favLocCount = 0;
inline uint32_t favLocUpdatedAt = 0;
inline WeatherInfo favWeather[MAX_FAV_LOCATIONS];
inline volatile int weatherViewIndex = 0;
inline std::atomic<int> favWeatherForceIdx{-1};
inline volatile bool firebaseFavoritesDirtyFlag = false;
inline std::atomic<bool> firebaseFavoritesPullNow{true};
inline bool webStatusDirty = false;
inline std::atomic<bool> fbStatusDirty{true};
inline std::atomic<bool> fbIdleSleepMode{false};
inline std::atomic<bool> sdCardMounted{false};
inline volatile bool isOtaUpdating = false;
inline volatile bool sdBusyTransfer = false;
inline volatile bool cloudBackupInProgress = false;
inline volatile bool firebaseIrDirtyFlag = false;
inline volatile bool firebaseLogsDirtyFlag = false;

// --- GIÁM SÁT SỨC KHỎE & NHẬT KÝ SỰ CỐ 2 ESP32 ---
inline uint32_t bedBootCount = 0;
inline uint8_t  bedResetReason = 0;
inline std::atomic<uint16_t> bedWifiDrops{0};
inline std::atomic<uint16_t> bedFbFails{0};
inline std::atomic<uint16_t> bedEspNowFails{0};
inline volatile uint16_t bedVoiceErrors = 0;

#define HEALTH_LOG_CAP 24
#define HEALTH_SD_Q_CAP 8
struct HealthLogEntry {
  char ts[20];
  char dev[5];
  char lvl[5];
  char msg[64];
};
inline HealthLogEntry healthLogBuf[HEALTH_LOG_CAP] = {};
inline int healthLogCount = 0;
inline int healthLogHead = 0;
inline HealthLogEntry healthSdQueue[HEALTH_SD_Q_CAP] = {};
inline int healthSdHead = 0;
inline int healthSdTail = 0;
inline SemaphoreHandle_t healthMutex = nullptr;
inline volatile bool firebaseHealthDirtyFlag = false;
inline volatile bool healthTabDirtyRedraw = true;
inline volatile bool healthTabDataDirty = true;

inline const char* getResetReasonName(uint8_t r) {
  switch (r) {
    case 1:  return "POWERON";
    case 3:  return "SW";
    case 4:  return "PANIC";
    case 5:  return "INT_WDT";
    case 6:  return "TASK_WDT";
    case 7:  return "WDT";
    case 8:  return "DEEPSLEEP";
    case 9:  return "BROWNOUT";
    case 10: return "SDIO";
    default: return "OTHER";
  }
}

inline bool isCrashResetCode(uint8_t r) {
  return (r == 4 || r == 5 || r == 6 || r == 7 || r == 9);
}

inline void appendHealthEvent(const char* dev, const char* lvl, const char* msg) {
  if (!dev || !lvl || !msg) return;
  HealthLogEntry e = {};
  struct tm ti;
  time_t nowT = time(nullptr);
  localtime_r(&nowT, &ti);
  if (ti.tm_year + 1900 >= 2020) {
    snprintf(e.ts, sizeof(e.ts), "%02d/%02d %02d:%02d:%02d",
             ti.tm_mday, ti.tm_mon + 1, ti.tm_hour, ti.tm_min, ti.tm_sec);
  } else {
    snprintf(e.ts, sizeof(e.ts), "+%lus", millis() / 1000UL);
  }
  strlcpy(e.dev, dev, sizeof(e.dev));
  strlcpy(e.lvl, lvl, sizeof(e.lvl));
  strlcpy(e.msg, msg, sizeof(e.msg));

  auto pushIntoBuffers = [&]() {
    int idx = healthLogHead;
    healthLogBuf[idx] = e;
    healthLogHead = (healthLogHead + 1) % HEALTH_LOG_CAP;
    if (healthLogCount < HEALTH_LOG_CAP) healthLogCount++;

    int nextSd = (healthSdHead + 1) % HEALTH_SD_Q_CAP;
    if (nextSd != healthSdTail) {
      healthSdQueue[healthSdHead] = e;
      healthSdHead = nextSd;
    }
  };

  bool appended = false;
  if (!healthMutex) {
    pushIntoBuffers();
    appended = true;
  } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    pushIntoBuffers();
    xSemaphoreGive(healthMutex);
    appended = true;
  }
  if (!appended) {
    Serial.printf("[HEALTH][%s][%s] (mutex busy) %s\n", e.dev, e.lvl, e.msg);
    return;
  }
  firebaseHealthDirtyFlag = true;
  healthTabDataDirty = true;
  Serial.printf("[HEALTH][%s][%s] %s\n", e.dev, e.lvl, e.msg);
}

#define FIREBASE_RTDB_BASE "https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/bedlight"
#define FIREBASE_INVENTORY_ROOT "https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2"

// =============================================================================
// --- 7. DANH SÁCH HÀNH ĐỘNG GÁN CHO 5 Ô NÚT BẤM (BUTTON EDITOR) ---
// =============================================================================
enum ButtonActionId : uint8_t {
  ACT_ID_NONE           = 0,
  // NHÓM 1: CHỨC NĂNG CỦA BEDLIGHT (1..9)
  ACT_ID_LAMP_TOGGLE    = 1,  // Bật / Tắt Đèn
  ACT_ID_FAN_TOGGLE     = 2,  // Bật / Tắt Quạt
  ACT_ID_NIGHT_MODE     = 3,  // Chế độ Ngủ đêm / Toggle Max (tương thích)
  ACT_ID_LAMP_NIGHT_MAX = 3,  // Toggle Đèn: Ngủ đêm <-> Max 100%
  ACT_ID_LAMP_MINUS     = 4,  // Giảm sáng Đèn (-)
  ACT_ID_LAMP_PLUS      = 5,  // Tăng sáng Đèn (+)
  ACT_ID_LAMP_MAX       = 6,  // Bật Đèn Max 100%
  ACT_ID_OFF_ALL        = 7,  // Tắt tất cả (Đèn + Quạt)
  ACT_ID_OPEN_GIF       = 8,  // Mở màn hình chờ GIF
  ACT_ID_SD_TOGGLE      = 9,  // Eject / Đọc lại thẻ SD

  // NHÓM 2: CHỨC NĂNG ĐIỀU KHIỂN BẢNG LED FFT (10..25)
  ACT_ID_FFT_POWER      = 10, // Bật / Tắt bảng LED FFT
  ACT_ID_FFT_AUTO       = 11, // Bật chế độ Auto Sync
  ACT_ID_FFT_BR_UP      = 12, // Tăng độ sáng bảng LED
  ACT_ID_FFT_BR_DOWN    = 13, // Giảm độ sáng bảng LED
  ACT_ID_FFT_SPD_UP     = 14, // Tăng tốc độ hiệu ứng
  ACT_ID_FFT_SPD_DOWN   = 15, // Giảm tốc độ hiệu ứng
  ACT_ID_FFT_THEME_PREV = 16, // Chuyển Theme sang trái (<)
  ACT_ID_FFT_THEME_NEXT = 17, // Chuyển Theme sang phải (>)
  ACT_ID_FFT_THEME_0    = 18, // Bật Theme 0: F1 Info
  ACT_ID_FFT_THEME_1    = 19, // Bật Theme 1: Fire (Lửa)
  ACT_ID_FFT_THEME_2    = 20, // Bật Theme 2: Rain (Mưa)
  ACT_ID_FFT_THEME_3    = 21, // Bật Theme 3: Ocean Waves (Sóng)
  ACT_ID_FFT_THEME_4    = 22, // Bật Theme 4: Nyan Cat
  ACT_ID_FFT_THEME_5    = 23, // Bật Theme 5: Birthday Cake 19
  ACT_ID_FAN_ON         = 24, // Bật Quạt ON
  ACT_ID_FFT_NIGHT      = 25, // Toggle Độ sáng ngủ <-> Max FFT
  ACT_ID_AUTO_TOGGLE    = 26, // Bật / Tắt Tự động (Đèn ngủ & Quạt)
  ACT_ID_SCREEN_LEFT    = 27, // Chuyển màn hình sang TRÁI
  ACT_ID_SCREEN_RIGHT   = 28, // Chuyển màn hình sang PHẢI
  ACT_ID_FFT_THEME_6    = 29, // Bật Theme 6: Sao băng
  ACT_ID_FFT_THEME_7    = 30, // Bật Theme 7: Trạm Phòng ngủ (SHT45 + SCD40)
  ACT_ID_TOGGLE_HEALTH  = 31  // Mở / Đóng Bảng Trạng thái (Giám sát 2 ESP32)
};

// 5 Ô Nút Bấm tùy biến ở đáy màn hình chính Dashboard (Mặc định: ĐÈN, QUẠT, ĐÊM, -, +)
inline uint8_t dashboardSlots[5] = {
  ACT_ID_LAMP_TOGGLE, // Slot 0: ĐÈN
  ACT_ID_FAN_TOGGLE,  // Slot 1: QUẠT
  ACT_ID_NIGHT_MODE,  // Slot 2: ĐÊM
  ACT_ID_LAMP_MINUS,  // Slot 3: -
  ACT_ID_LAMP_PLUS    // Slot 4: +
};

// =============================================================================
// --- 8. CẤU HÌNH BẢNG PHÍM REMOTE IR HỌC MÃ (30 PHÍM: 13 BEDLIGHT + 17 FFT) ---
// =============================================================================
#define TOTAL_IR_KEYS 30

struct IrKeyItem {
  char label[32];
  uint32_t defaultCode;
  uint32_t code;
  uint8_t actionId;
};

inline IrKeyItem irKeys[TOTAL_IR_KEYS] = {
  // --- NHÓM 1: CÁC PHÍM ĐIỀU KHIỂN BEDLIGHT & MÀN HÌNH (INDEX 0..12) ---
  {"1. Bật/Tắt Đèn",      CODE_POWER_BTN, CODE_POWER_BTN, ACT_ID_LAMP_TOGGLE},
  {"2. Tăng Sáng (+)",    CODE_TANG,      CODE_TANG,      ACT_ID_LAMP_PLUS},
  {"3. Giảm Sáng (-)",    CODE_GIAM,      CODE_GIAM,      ACT_ID_LAMP_MINUS},
  {"4. Ngủ/Max Toggle",   CODE_NGU,       CODE_NGU,       ACT_ID_LAMP_NIGHT_MAX},
  {"5. Bật/Tắt Quạt",     CODE_QUAT_0,    CODE_QUAT_0,    ACT_ID_FAN_TOGGLE},
  {"6. Bật Quạt ON",      CODE_QUAT_1,    CODE_QUAT_1,    ACT_ID_FAN_ON},
  {"7. Tắt Tất Cả",       CODE_EXIT,      CODE_EXIT,      ACT_ID_OFF_ALL},
  {"8. Màn Hình GIF",     0x00000000,     0x00000000,     ACT_ID_OPEN_GIF},
  {"9. Thẻ Nhớ SD",       0x00000000,     0x00000000,     ACT_ID_SD_TOGGLE},
  {"10. Tự Động Đèn",     0x00000000,     0x00000000,     ACT_ID_AUTO_TOGGLE},
  {"11. Màn Hình <",      0x00000000,     0x00000000,     ACT_ID_SCREEN_LEFT},
  {"12. Màn Hình >",      0x00000000,     0x00000000,     ACT_ID_SCREEN_RIGHT},
  {"13. Trạng Thái",      0x00000000,     0x00000000,     ACT_ID_TOGGLE_HEALTH},

  // --- NHÓM 2: CÁC PHÍM ĐIỀU KHIỂN BẢNG LED MATRIX FFT (INDEX 13..29) ---
  {"FFT Bật/Tắt",       0x00000000,     0x00000000,     ACT_ID_FFT_POWER},
  {"FFT Tự Động",       0x00000000,     0x00000000,     ACT_ID_FFT_AUTO},
  {"FFT Ngủ/Max Tog",   0x00000000,     0x00000000,     ACT_ID_FFT_NIGHT},
  {"FFT Tăng Sáng",     0x00000000,     0x00000000,     ACT_ID_FFT_BR_UP},
  {"FFT Giảm Sáng",     0x00000000,     0x00000000,     ACT_ID_FFT_BR_DOWN},
  {"FFT Theme Trước",   0x00000000,     0x00000000,     ACT_ID_FFT_THEME_PREV},
  {"FFT Tăng Tốc",      0x00000000,     0x00000000,     ACT_ID_FFT_SPD_UP},
  {"FFT Giảm Tốc",      0x00000000,     0x00000000,     ACT_ID_FFT_SPD_DOWN},
  {"FFT Theme Sau",     0x00000000,     0x00000000,     ACT_ID_FFT_THEME_NEXT},
  {"Theme 0: F1",       0x00000000,     0x00000000,     ACT_ID_FFT_THEME_0},
  {"Theme 1: Lửa",      0x00000000,     0x00000000,     ACT_ID_FFT_THEME_1},
  {"Theme 2: Mưa",      0x00000000,     0x00000000,     ACT_ID_FFT_THEME_2},
  {"Theme 3: Sóng",     0x00000000,     0x00000000,     ACT_ID_FFT_THEME_3},
  {"Theme 4: Nyan",     0x00000000,     0x00000000,     ACT_ID_FFT_THEME_4},
  {"Theme 5: Bánh Kem", 0x00000000,     0x00000000,     ACT_ID_FFT_THEME_5},
  {"Theme 6: Sao Băng",  0x00000000,     0x00000000,     ACT_ID_FFT_THEME_6},
  {"Theme 7: Phòng Ngủ", 0x00000000,     0x00000000,     ACT_ID_FFT_THEME_7}
};

#endif