#ifndef ESP_NOW_LINK_H
#define ESP_NOW_LINK_H

#include <Arduino.h>
#include <esp_now.h>

// =============================================================================
// --- CẤU HÌNH GIAO THỨC ESP-NOW HAI CHIỀU GIỮA BEDLIGHT VÀ ESP32-S3 FFT ---
// =============================================================================

#define ESPNOW_CMD_MAGIC    0xB3D1
#define ESPNOW_TELEM_MAGIC  0xF770

// Loại lệnh điều khiển
enum EspNowCmdType : uint8_t {
  CMD_SYNC_HEARTBEAT  = 0, // Đồng bộ nhịp tim định kỳ & trạng thái tự động
  CMD_SET_POWER_MODE  = 1, // Đặt chế độ nguồn: 0=OFF, 1=FORCE_ON, 2=AUTO_SYNC
  CMD_SET_BRIGHTNESS  = 2, // Đặt độ sáng logic (0..255)
  CMD_SET_SPEED       = 3, // Đặt tốc độ hiệu ứng (10..200%)
  CMD_SET_THEME       = 4, // Chọn trực tiếp Theme (0..5)
  CMD_STEP_THEME      = 5  // Nhảy theme (-1: trước, +1: sau)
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
  int8_t   themeIndex;          // Theme chỉ định (0..5) hoặc bước nhảy (-1 / +1)
};

// 2. Gói Phản hồi Telemetry từ ESP32-S3 FFT -> Bedlight (Kích thước ~ 140 bytes)
struct EspNowTelemetryPacket {
  uint32_t magic;               // 0xF770
  bool     isMatrixOn;          // Bảng LED thực tế đang sáng hay tắt
  uint8_t  powerMode;           // 0: OFF, 1: FORCE_ON, 2: AUTO_SYNC
  uint8_t  brightness255;       // Độ sáng logic hiện tại (0..255)
  uint8_t  speedPercent;        // Tốc độ hiện tại (10..200%)
  uint8_t  activeTheme;         // Theme đang chạy (0..5)
  bool     isVisualizerActive;  // true: Đang nhảy nhạc UDP, false: Standby Theme
  uint8_t  f1Page;              // Trang thông tin của Theme 0 (0..4)
  char     infoLine1[64];       // Dòng thông tin 1 (Bài hát hoặc F1/Thời tiết)
  char     infoLine2[64];       // Dòng thông tin 2 (F1 chi tiết / Phụ đề)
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

#endif // ESP_NOW_LINK_H
