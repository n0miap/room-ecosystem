#ifndef ESP_NOW_LINK_H
#define ESP_NOW_LINK_H

#include <Arduino.h>
#include <esp_now.h>

// =============================================================================
// --- CẤU HÌNH GIAO THỨC ESP-NOW HAI CHIỀU GIỮA BEDLIGHT VÀ ESP32-S3 FFT ---
// =============================================================================

#define ESPNOW_CMD_MAGIC    0xB3D1
#define ESPNOW_TELEM_MAGIC  0xF770
#define ESPNOW_CFG_MAGIC    0xCF60
#define ESPNOW_HEALTH_MAGIC 0x48E10001UL
#define ESPNOW_ENV_MAGIC    0xE1700001UL

#define ESPNOW_TELEM_TIMEOUT_MS   8000UL
#define ESPNOW_HEALTH_TIMEOUT_MS  12000UL
#define ESPNOW_ENV_TIMEOUT_MS     15000UL
#define ESPNOW_FALLBACK_FAIL_TH   4

#define FFT_THEME_COUNT           8

#define ENV_FLAG_SHT45_OK         (1 << 0)
#define ENV_FLAG_SCD40_OK         (1 << 1)
#define ENV_FLAG_DS3231_OK        (1 << 2)
#define ENV_FLAG_RTC_VALID        (1 << 3)
#define ENV_FLAG_PAJ_OK           (1 << 4)

// Loại lệnh điều khiển
enum EspNowCmdType : uint8_t {
  CMD_SYNC_HEARTBEAT  = 0, // Đồng bộ nhịp tim định kỳ & trạng thái tự động
  CMD_SET_POWER_MODE  = 1, // Đặt chế độ nguồn: 0=OFF, 1=FORCE_ON, 2=AUTO_SYNC
  CMD_SET_BRIGHTNESS  = 2, // Đặt độ sáng logic (0..255)
  CMD_SET_SPEED       = 3, // Đặt tốc độ hiệu ứng (10..200%)
  CMD_SET_THEME       = 4, // Chọn trực tiếp Theme (0..7)
  CMD_STEP_THEME      = 5, // Nhảy theme (-1: trước, +1: sau)
  CMD_SCD40_FRC       = 6  // Hiệu chuẩn cưỡng bức SCD40 ở 400 ppm
};

// Chế độ nguồn
enum EspNowPowerMode : uint8_t {
  PWR_OFF        = 0, // Ép tắt màn hình
  PWR_FORCE_ON   = 1, // Ép bật sáng (thủ công / cử chỉ)
  PWR_AUTO_SYNC  = 2  // Tự động đồng bộ theo Bedlight (Radar & Giờ giấc)
};

#pragma pack(push, 1)

// 1. Gói Lệnh gửi từ Bedlight -> ESP32-S3 FFT (Kích thước ~ 12 bytes)
struct EspNowCommandPacket {
  uint32_t magic;               // 0xB3D1
  uint8_t  cmdType;             // EspNowCmdType
  uint8_t  powerMode;           // EspNowPowerMode (0: OFF, 1: FORCE_ON, 2: AUTO_SYNC)
  uint8_t  autoTargetOn;        // 1 = Bedlight đang bật (có người), 0 = Đang tắt/hết giờ
  uint8_t  autoBrightness255;   // Độ sáng Bedlight gợi ý cho Auto
  uint8_t  manualBrightness255; // Độ sáng do người dùng chỉnh trên Slider (0..255)
  uint8_t  speedPercent;        // Tốc độ hiệu ứng (10..200, mặc định 100)
  int8_t   themeIndex;          // Theme chỉ định (0..7) hoặc bước nhảy (-1 / +1)
};

// 2. Gói Phản hồi Telemetry từ ESP32-S3 FFT -> Bedlight (Kích thước ~ 140 bytes)
struct EspNowTelemetryPacket {
  uint32_t magic;               // 0xF770
  bool     isMatrixOn;          // Bảng LED thực tế đang sáng hay tắt
  uint8_t  powerMode;           // 0: OFF, 1: FORCE_ON, 2: AUTO_SYNC
  uint8_t  brightness255;       // Độ sáng logic hiện tại (0..255)
  uint8_t  speedPercent;        // Tốc độ hiện tại (10..200%)
  uint8_t  activeTheme;         // Theme đang chạy (0..7)
  bool     isVisualizerActive;  // true: Đang nhảy nhạc UDP, false: Standby Theme
  uint8_t  f1Page;              // Trang thông tin của Theme 0 (0..4)
  char     infoLine1[64];       // Dòng thông tin 1 (Bài hát hoặc F1/Thời tiết)
  char     infoLine2[64];       // Dòng thông tin 2 (F1 chi tiết / Phụ đề)
};

// 3. Gói Đồng bộ Thời tiết, Lịch ngủ & Độ sáng FFT từ Bedlight -> ESP32-S3 FFT (20 bytes)
struct EspNowConfigPacket {
  uint32_t magic;               // 0xCF60
  int16_t  tempC;               // Nhiệt độ làm tròn (°C)
  uint8_t  rainProb;            // Xác suất mưa lớn nhất (%)
  uint8_t  wxValid;             // 1 nếu thời tiết trên Bedlight hợp lệ
  uint8_t  nightHour;           // Giờ bắt đầu chế độ đêm (mặc định 21)
  uint8_t  curfewHour;          // Giờ giới nghiêm (mặc định 0)
  uint8_t  wakeHour;            // Giờ thức dậy (mặc định 6)
  uint8_t  nightMin;            // Phút bắt đầu chế độ đêm (0..59)
  uint8_t  curfewMin;           // Phút giới nghiêm (0..59)
  uint8_t  wakeMin;             // Phút thức dậy (0..59)
  uint8_t  eveningHour;         // Giờ bắt đầu chiều tối (mặc định 17)
  uint8_t  eveningMin;          // Phút bắt đầu chiều tối (0..59)
  uint8_t  fftDayBr;            // Độ sáng FFT ban ngày (0..255)
  uint8_t  fftEveBr;            // Độ sáng FFT chiều tối (0..255)
  uint8_t  fftNightBr;          // Độ sáng FFT ban đêm (0..255, trong cap đêm)
  uint8_t  reserved;
  uint32_t ntpEpoch;            // Epoch UTC chuẩn NTP từ Bedlight (0 nếu chưa có NTP)
};

// 4. Gói Sức khỏe & Giám sát Nguồn từ ESP32-S3 FFT -> Bedlight (32 bytes)
struct EspNowHealthPacket {
  uint32_t magic;               // 0x48E10001
  uint32_t bootCount;           // Số lần khởi động (NVS)
  uint32_t uptimeSec;           // Thời gian chạy (giây)
  uint16_t freeHeapKb;          // RAM trống hiện tại (KB)
  uint16_t minFreeHeapKb;       // Đáy RAM thấp nhất từng chạm (KB)
  int16_t  chipTempX10;         // Nhiệt độ chip * 10 (°C)
  int8_t   rssi;                // Wi-Fi RSSI (dBm)
  uint8_t  resetReason;         // esp_reset_reason_t
  uint8_t  powerScalePct;       // Auto Power Limiter scale (25..100%)
  uint16_t estCurrentMa;        // Ước lượng dòng 512 LED hiện tại (mA)
  uint16_t wifiDrops;           // Số lần rớt Wi-Fi
  uint16_t espNowFails;         // Số lần gửi ESP-NOW lỗi
  uint16_t i2cRecoveries;       // Số lần PAJ7620 lỗi / phục hồi I2C
  uint16_t maxFrameMs;          // Thời gian render frame lâu nhất (ms)
  uint8_t  activeTheme;         // Theme hiện tại (0..7)
  uint8_t  hwBrightness;        // Độ sáng phần cứng (0..80)
  uint8_t  pajOk;               // 1 = PAJ7620 OK
  uint8_t  reserved;
};

// 5. Gói Cảm biến Phòng & RTC từ ESP32-S3 FFT -> Bedlight (18 bytes)
struct EspNowEnvPacket {
  uint32_t magic;               // ESPNOW_ENV_MAGIC (0xE1700001)
  int16_t  roomTempX10;         // SHT45 temp * 10 (hoặc SCD40), -32768 nếu không hợp lệ
  uint16_t roomHumX10;          // SHT45 hum * 10 (hoặc SCD40), 0xFFFF nếu không hợp lệ
  uint16_t co2Ppm;              // SCD40 CO2 ppm (0 nếu chưa sẵn sàng / lỗi)
  uint32_t rtcEpoch;            // DS3231 UTC epoch (0 nếu chưa hợp lệ)
  uint8_t  sensorFlags;         // Bitmask ENV_FLAG_*
  int8_t   tempSource;          // 0=none, 1=SHT45, 2=SCD40
  uint16_t seq;
};

#pragma pack(pop)

inline const uint8_t ESPNOW_BROADCAST_MAC[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

// Trạng thái Node FFT lưu trên bộ nhớ Bedlight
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
inline volatile uint8_t bedEspNowConsecFails = 0;
inline uint8_t bedSavedWifiChannel = 0;
inline EspNowEnvPacket lastFftEnv = {};
inline unsigned long lastFftEnvMs = 0;
inline bool fftEnvOnline = false;

#endif // ESP_NOW_LINK_H
