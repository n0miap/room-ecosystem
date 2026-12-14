#ifndef DISPLAY_DRIVER_H
#define DISPLAY_DRIVER_H

#include <FS.h>
#include <SD_MMC.h>
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include <Wire.h>
#include <cstring>
#include "Config.h"

constexpr uint16_t uiRgb(uint8_t r, uint8_t g, uint8_t b) {
  return (uint16_t)(((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3));
}

namespace UiCol {
  constexpr uint16_t BG        = uiRgb(9, 13, 22);
  constexpr uint16_t TOP       = uiRgb(14, 20, 32);
  constexpr uint16_t CARD      = uiRgb(17, 24, 38);
  constexpr uint16_t INSET     = uiRgb(11, 17, 28);
  constexpr uint16_t TILE_OFF  = uiRgb(24, 33, 49);
  constexpr uint16_t BORDER    = uiRgb(38, 51, 74);
  constexpr uint16_t DIVIDER   = uiRgb(28, 39, 58);
  constexpr uint16_t TEXT_PRI  = uiRgb(241, 245, 249);
  constexpr uint16_t TEXT_SEC  = uiRgb(148, 163, 184);
  constexpr uint16_t TEXT_MUTE = uiRgb(96, 114, 140);
  // Semantic fills & borders (only illuminate when active/ON)
  constexpr uint16_t AMBER_BG  = uiRgb(62, 40, 10);
  constexpr uint16_t AMBER_AC  = uiRgb(251, 191, 36);
  constexpr uint16_t AMBER_BAR = uiRgb(245, 158, 11);
  constexpr uint16_t NIGHT_BAR = uiRgb(217, 119, 6);
  constexpr uint16_t SKY_BG    = uiRgb(12, 52, 82);
  constexpr uint16_t SKY_AC    = uiRgb(56, 189, 248);
  constexpr uint16_t CYAN_BG   = uiRgb(12, 58, 76);
  constexpr uint16_t CYAN_AC   = uiRgb(34, 211, 238);
  constexpr uint16_t VIOLET_BG = uiRgb(46, 26, 78);
  constexpr uint16_t VIOLET_AC = uiRgb(168, 85, 247);
  constexpr uint16_t EMER_BG   = uiRgb(14, 60, 38);
  constexpr uint16_t EMER_AC   = uiRgb(52, 211, 153);
  constexpr uint16_t ROSE_BG   = uiRgb(74, 20, 28);
  constexpr uint16_t ROSE_AC   = uiRgb(248, 113, 113);
  constexpr uint16_t WARN_BG   = uiRgb(74, 38, 12);
  constexpr uint16_t WARN_AC   = uiRgb(251, 146, 60);
  constexpr uint16_t SEL_BG    = uiRgb(22, 54, 88);
}

// =============================================================================
// --- 1. CẤU HÌNH LOVYANGFX CHO MÀN HÌNH 2.8" ILI9341V (LCDWiki ES3C28P) ---
// =============================================================================
class LGFX : public lgfx::LGFX_Device {
  lgfx::Panel_ILI9341 _panel;
  lgfx::Bus_SPI       _bus;

public:
  LGFX() {
    {
      auto c = _bus.config();
      c.spi_host   = SPI2_HOST;
      c.spi_mode   = 0;
      c.freq_write = 40000000;
      c.freq_read  = 16000000;
      c.pin_sclk   = 12;
      c.pin_mosi   = 11;
      c.pin_miso   = 13;
      c.pin_dc     = 46;
      _bus.config(c);
      _panel.setBus(&_bus);
    }
    {
      auto c = _panel.config();
      c.pin_cs       = 10;
      c.pin_rst      = -1;
      c.pin_busy     = -1;
      c.panel_width  = 240;
      c.panel_height = 320;
      c.offset_x     = 0;
      c.offset_y     = 0;
      c.invert       = true;
      c.readable     = true;
      c.bus_shared   = false;
      _panel.config(c);
    }
    setPanel(&_panel);
  }
};

extern LGFX lcd;

// =============================================================================
// --- 2. QUẢN LÝ ĐÈN NỀN BẰNG LEDC KÊNH 6 ĐỘC LẬP (1 kHz / 10-BIT CHỐNG CHỚP) ---
// =============================================================================
#define LCD_BL_CHANNEL           6
#define LCD_BL_FREQ_HZ           1000
#define LCD_BL_RES_BITS          10
#define LCD_BL_MAX_DUTY          1023
#define LCD_BL_MIN_NONZERO_DUTY  24   // ~23.5 us tối thiểu để BSS138 mở ổn định khi dim thấp

inline int16_t lastAppliedBacklight = -1;

void initBacklight();

void setBacklight(uint8_t brightness);

// =============================================================================
// --- 3. CẤU HÌNH CẢM ỨNG ĐIỆN DUNG FT6336G (I2C) ---
// =============================================================================
#define FT6336_ADDR   0x38
#define CTP_SDA       16
#define CTP_SCL       15
#define CTP_RST       18
#define CTP_INT       17

extern SystemSettings settings;
extern unsigned long lastTouchOrActivity;
extern bool screenDimmed;
extern bool screenBlanked;
extern bool touchAvailable;

void wakeScreen();

inline lgfx::PointerWrapper vnFontWrapper;
inline lgfx::VLWfont vnFont;
inline bool vnFontReady = false;

void useVnFont();

void useMonoFont(uint8_t size = 1);

void initDisplayAndTouch();

bool getTouch(uint16_t *x, uint16_t *y);

const char* getWeatherDesc(int code);

// =============================================================================
// --- 4. VẼ ICON KHUNG GIỜ (SÁNG/TRƯA/CHIỀU/ĐÊM) & THỜI TIẾT (SD PNG + VECTOR) ---
// =============================================================================
// Phân loại 4 buổi trong ngày: 0=Sáng(5..10h), 1=Trưa(11..15h), 2=Chiều(16..18h), 3=Đêm(19..4h)
int getDayPeriod(int hour);

// Vẽ Icon Mặt trời / Mặt trăng theo buổi tại (x, y) kích thước 28x28
void drawDayPeriodIcon(int x, int y, int hour, uint16_t bgCol);

// Vẽ Icon Thời tiết theo mã WMO tại (x, y) kích thước 28x28
void drawWeatherConditionIcon(int x, int y, int wmoCode, uint16_t bgCol);

// =============================================================================
// --- 5. QUẢN LÝ 5 TAB GIAO DIỆN & CẤU HÌNH NÚT BẤM LINH HOẠT ---
// =============================================================================
struct DashboardCache {
  bool initialized = false;
  bool wifiOk = false;
  bool anyCrash = false;
  bool radarPresent = false;
  bool isSleeping = false;
  uint16_t radarDistCm = 0xFFFF;
  int countdownSec = -99;
  int hour = -99;
  int min = -99;
  int sec = -99;
  int currentBr = -1;
  bool isLampOn = false;
  bool fanOn = false;
  bool isFftOn = false;
  uint8_t cachedSlots[5] = {0, 0, 0, 0, 0};
  bool isManual = false;
  bool autoModeEnabled = true;
  bool bedTempManual = false;
  bool fftAutoEnabled = true;
  bool isNightMode = false;
  const char* modeName = nullptr;
  bool weatherValid = false;
  int weatherCode = -999;
  unsigned long weatherLastUpdate = 0;
  uint8_t rainAlertPct = 0;
  int dayPeriod = -1;
  bool sdMounted = false;
  bool musicActive = false;
  char trackName[48] = "";
  bool roomValid = false;
  int16_t roomTempX10 = -32768;
  uint16_t roomHumX10 = 0xFFFF;
  int roomHumInt = -1;
  uint16_t roomCo2 = 0;
  int32_t roomLuxInt = -1;
};

inline DashboardCache uiCache;
inline int currentTab = 0;          // 0: Dashboard, 1: Cài đặt NVS & Hệ thống, 2: GIF Screensaver, 3: FFT Control, 4: Cài đặt Phím Remote, 5: Dự báo Thời tiết, 6: Giám sát 2 ESP32
inline int settingsSubTab = 0;      // 0: ĐÈN, 1: FFT, 2: TỰ ĐỘNG, 3: HỆ THỐNG
inline int selectedSettingRow = 0;  // Dòng đang chọn trên Tab Cài đặt (0..4)
inline bool settingsDirtyRedraw = true;
inline bool fftTabDirtyRedraw = true;
inline bool editorTabDirtyRedraw = true;
inline std::atomic<bool> weatherTabDirtyRedraw{true};
inline unsigned long lastWeatherTabDrawUpdateMs = 0;
inline int lastWeatherTabViewIndex = -1;
inline int lastWeatherTabTotal = -1;
inline String lastWeatherTabTitle = "";
inline std::atomic<bool> weatherRefreshingBadge{false};
inline unsigned long saveBannerUntilMs = 0;
inline unsigned long editorSaveBannerUntilMs = 0;

inline int selectedIrKeyIndex = 0;       // 0..28 (Phím Remote đang chọn để học mã HEX)
inline uint32_t lastLearnedCode = 0;     // Mã vừa học được
inline int lastLearnedKeyIndex = -1;     // Vị trí vừa học
inline unsigned long lastLearnFeedbackMs = 0;
inline bool irHasUnsavedChanges = false; // Cờ kiểm tra có thay đổi mã IR chưa lưu Flash

inline int irSubTab = 0;            // 0: 1. BEDLIGHT (0..12), 1: 2. LED FFT (13..29)
inline int editorSubTab = 0;        // alias tương thích
inline int selectedEditorSlot = 0;  // 0..4 (dự phòng)

// Cấu trúc mô tả hành động nút bấm
struct ActionDesc {
  const char* l1;
  const char* l2;
  const char* shortName;
  uint16_t color;
};

ActionDesc getActionDesc(uint8_t id);

struct SettingsLiveCache {
  bool initialized = false;
  uint16_t distCm = 0xFFFF;
  bool present = false;
  bool bannerActive = false;
};
inline SettingsLiveCache settingsCache;

struct FftTabCache {
  bool initialized = false;
  bool online = false;
  bool healthOnline = false;
  bool isVis = false;
  uint8_t activeTheme = 255;
  uint8_t powerMode = 255;
  bool isMatrixOn = false;
  bool fftAuto = false;
  bool fftTempManual = false;
  uint8_t br = 255;
  uint8_t spd = 255;
  uint16_t estMa = 0;
  uint8_t hwBr = 0;
  uint8_t scalePct = 100;
  char l1[40] = "";
  char l2[40] = "";
};
inline FftTabCache fftCache;

extern unsigned long fftRstHoldStartMs;

void resetDashboardCache();

void drawRstButton(uint8_t holdPct = 0);

void drawFftRstButton(uint8_t holdPct = 0);

void getDashboardSlotRect(int slot, int& bx, int& bw);

// Vẽ 1 trong 5 ô nút bấm nhanh ở hàng đáy của Dashboard
void drawDashboardSlot(int slot, uint8_t actId, bool isLampOn, bool isFanOn, bool isFftOn, bool autoEnabled = true, bool fftAutoEn = true, bool isNightLamp = false);

#endif // DISPLAY_DRIVER_H
