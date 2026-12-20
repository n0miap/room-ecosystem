#ifndef DISPLAY_TABS_H
#define DISPLAY_TABS_H

#include "DisplayDriver.h"

// -----------------------------------------------------------------------------
// VẼ TAB 0: MÀN HÌNH CHÍNH (DASHBOARD + ICON BUỔI/THỜI TIẾT + 5 NÚT NHANH)
// -----------------------------------------------------------------------------
void drawDashboard(
    int hour, int min, int sec,
    bool wifiOk, bool radarPresent, uint16_t radarDistCm, int countdownSec,
    int currentBr, int targetBr,
    bool fanOn,
    const WeatherInfo& w,
    const char* modeName, bool isManual, bool autoEnabled,
    const SystemSettings& cfg, bool fftAutoEn = true, bool isSleeping = false);

// -----------------------------------------------------------------------------
// VẼ TAB 1: CÀI ĐẶT THÔNG SỐ TRỰC TIẾP TRÊN MÀN HÌNH & LƯU FLASH NVS
// -----------------------------------------------------------------------------
void drawSettingsTab(const SystemSettings& cfg, uint16_t liveRadarDistCm, bool radarPresent, bool fftAutoEn = true, bool fanOn = false, const char* fanReason = "--");

// -----------------------------------------------------------------------------
// VẼ TAB 3: MÀN HÌNH ĐIỀU KHIỂN & INFO BẢNG LED MATRIX FFT 32x16 (CHỐNG NHẤP NHÁY)
// -----------------------------------------------------------------------------
void drawFftControlTab(bool fftAutoEn);

// -----------------------------------------------------------------------------
// VẼ TAB 4: CÀI ĐẶT & HỌC MÃ PHÍM REMOTE IR (2 SUB-TAB: 1. BEDLIGHT & 2. LED FFT)
// -----------------------------------------------------------------------------
void drawRemoteSetupTab();

void drawButtonEditorTab();

// -----------------------------------------------------------------------------
// VẼ TAB 5: DỰ BÁO THỜI TIẾT TRONG NGÀY & TRONG TUẦN (BÊN TRÁI MÀN HÌNH CHÍNH)
// -----------------------------------------------------------------------------
void drawMiniWeatherIcon(int x, int y, uint8_t wmoCode, uint16_t bgCol, int size = 14);

const char* getShortWeatherText(uint8_t wmoCode);

void drawWeatherForecastTab(const WeatherInfo& w, const String& locName, bool isHome, int viewIdx, int totalLocs);

// -----------------------------------------------------------------------------
// VẼ TAB 6: GIÁM SÁT SỨC KHỎE, NGUỒN & NHẬT KÝ SỰ CỐ 2 ESP32 (ZERO-FLICKER)
// -----------------------------------------------------------------------------
void drawHealthMonitorTab();

// =============================================================================
// --- 6. NHẬN DIỆN VÙNG CHẠM CHO CÁC TAB GIAO DIỆN ---
// =============================================================================
enum TouchAction {
  ACT_NONE = 0,
  ACT_BTN_LAMP = 1,
  ACT_BTN_FAN = 2,
  ACT_BTN_NIGHT = 3,
  ACT_BTN_MINUS = 4,
  ACT_BTN_PLUS = 5,
  ACT_SLIDER_BRIGHTNESS = 6,
  ACT_OPEN_SETTINGS = 7,
  ACT_CFG_SELECT_ROW = 8,
  ACT_CFG_MINUS = 9,
  ACT_CFG_PLUS = 10,
  ACT_CFG_SAVE = 11,
  ACT_CFG_DEFAULTS = 12,
  ACT_CFG_BACK = 13,
  ACT_HARD_RESET = 14,
  ACT_GIF_NEXT = 15,
  ACT_GIF_TOGGLE_PIN = 16,
  ACT_GIF_TOGGLE_HUD = 17,
  ACT_TOGGLE_SD_EJECT = 18,

  // Các thao tác mở rộng mới
  ACT_OPEN_BUTTON_EDITOR = 19,
  ACT_EXECUTE_DASH_SLOT  = 20, // param: slot (0..4)
  ACT_TOGGLE_AUTO_MODE   = 21, // Nút bật/tắt Tự động Đèn ngủ + LED FFT trên màn hình chính
  ACT_CFG_SUBTAB_BEDLIGHT = 22, // Sub-tab Cài đặt Đèn & Radar
  ACT_CFG_SUBTAB_FFT      = 23, // Sub-tab Cài đặt LED FFT
  ACT_CFG_SUBTAB_AUTO     = 24, // Sub-tab Tự động Quạt & Lux
  ACT_CFG_SUBTAB_SYSTEM   = 25, // Sub-tab Hệ thống (IR, Health, SD, Reset)
  ACT_FFT_REBOOT          = 26, // Reset node ESP32-S3 LED FFT qua ESP-NOW
  ACT_TOGGLE_BED_TEMP_MANUAL = 27, // Bật/tắt Thủ công tạm Đèn & Quạt (khóa tự hủy sau 1h)
  ACT_TOGGLE_FFT_TEMP_MANUAL = 28, // Bật/tắt Thủ công tạm LED FFT (khóa tự hủy sau 1h)

  // Tab 3: FFT Control
  ACT_FFT_BACK           = 30,
  ACT_FFT_SLIDER_BRIGHTNESS = 31, // param: 0..255
  ACT_FFT_BTN_BR_MINUS   = 32,
  ACT_FFT_BTN_BR_PLUS    = 33,
  ACT_FFT_SLIDER_SPEED   = 34,    // param: 10..200
  ACT_FFT_BTN_SPD_MINUS  = 35,
  ACT_FFT_BTN_SPD_PLUS   = 36,
  ACT_FFT_POWER_TOGGLE   = 37,
  ACT_FFT_AUTO_SYNC      = 38,
  ACT_FFT_THEME_PREV     = 39,
  ACT_FFT_THEME_NEXT     = 40,
  ACT_FFT_SELECT_THEME   = 41,    // param: theme (0..5)

  // Tab 4: Cài đặt Phím Remote IR (2 Sub-tab: Bedlight & FFT)
  ACT_IR_BACK            = 50,
  ACT_IR_SUBTAB_BEDLIGHT = 51,
  ACT_IR_SUBTAB_FFT      = 52,
  ACT_IR_CLEAR_KEY       = 53, // Xóa mã phím đang chọn về 0x00000000
  ACT_IR_RESET           = 54, // Khôi phục mặc định
  ACT_IR_SAVE            = 55, // Lưu Flash
  ACT_IR_SELECT_KEY      = 56, // param: keyIndex (0..28)
  // Alias giữ tương thích mã nguồn cũ
  ACT_ED_SUBTAB_BEDLIGHT = 51,
  ACT_ED_SUBTAB_FFT      = 52,
  ACT_ED_SAVE            = 55,
  ACT_ED_BACK            = 50,
  ACT_ED_SELECT_SLOT     = 56,
  ACT_ED_ASSIGN_ACTION   = 56,

  // Tab 5: Dự báo Thời tiết (Trong ngày & Trong tuần)
  ACT_OPEN_WEATHER_TAB   = 60,
  ACT_WEATHER_BACK       = 61,
  ACT_WEATHER_REFRESH    = 62,

  // Tab 6: Giám sát Sức khỏe, Nguồn & Log 2 ESP32
  ACT_OPEN_HEALTH_TAB    = 63,
  ACT_HEALTH_BACK        = 64,
  ACT_HEALTH_CLEAR       = 65,
  ACT_WEATHER_LOC_PREV   = 66,
  ACT_WEATHER_LOC_NEXT   = 67
};

TouchAction checkTouchAction(uint16_t x, uint16_t y, int* outParam = nullptr);


void adjustSettingRow(int row, int dir);

#endif // DISPLAY_TABS_H
