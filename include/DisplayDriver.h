#ifndef DISPLAY_DRIVER_H
#define DISPLAY_DRIVER_H

#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include <Wire.h>
#include <cstring>
#include "Config.h"
#include "VietnameseFont.h"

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

inline void initBacklight() {
  ledcSetup(LCD_BL_CHANNEL, LCD_BL_FREQ_HZ, LCD_BL_RES_BITS);
  ledcAttachPin(LCD_BL_PIN, LCD_BL_CHANNEL);
  ledcWrite(LCD_BL_CHANNEL, 0);
  lastAppliedBacklight = 0;
}

inline void setBacklight(uint8_t brightness) {
  if ((int16_t)brightness == lastAppliedBacklight) return;
  lastAppliedBacklight = (int16_t)brightness;
  uint32_t duty = 0;
  if (brightness >= 255) {
    duty = LCD_BL_MAX_DUTY;
  } else if (brightness > 0) {
    duty = ((uint32_t)brightness * LCD_BL_MAX_DUTY + 127UL) / 255UL;
    if (duty < LCD_BL_MIN_NONZERO_DUTY) duty = LCD_BL_MIN_NONZERO_DUTY;
  }
  ledcWrite(LCD_BL_CHANNEL, duty);
}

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

inline void wakeScreen() {
  lastTouchOrActivity = millis();
  if (screenDimmed || screenBlanked) {
    setBacklight(settings.lcdBrightActive);
    screenDimmed = false;
    screenBlanked = false;
  }
}

inline lgfx::PointerWrapper vnFontWrapper;
inline lgfx::VLWfont vnFont;
inline bool vnFontReady = false;

inline void useVnFont() {
  if (vnFontReady) {
    lcd.setFont(&vnFont);
    lcd.setTextSize(1);
  } else {
    lcd.setFont(&lgfx::fonts::Font0);
    lcd.setTextSize(1);
  }
}

inline void useMonoFont(uint8_t size = 1) {
  lcd.setFont(&lgfx::fonts::Font0);
  lcd.setTextSize(size);
}

inline void initDisplayAndTouch() {
  initBacklight();

  lcd.init();
  lcd.setRotation(1); // Landscape (320 x 240)
  lcd.fillScreen(TFT_BLACK);
  vnFontWrapper.set(vnFont10_vlw, sizeof(vnFont10_vlw));
  vnFontReady = vnFont.loadFont(&vnFontWrapper);
  useVnFont();
  setBacklight(settings.lcdBrightActive);

  // Nâng bus I2C lên 400kHz Fast Mode (tương thích cả FT6336G và DF2301Q)
  Wire.setPins(CTP_SDA, CTP_SCL);
  Wire.begin(CTP_SDA, CTP_SCL, 400000U);
  Wire.setTimeOut(50);

  pinMode(CTP_RST, OUTPUT);
  digitalWrite(CTP_RST, LOW);
  delay(10);
  digitalWrite(CTP_RST, HIGH);
  delay(150);

  pinMode(CTP_INT, INPUT_PULLUP);

  Wire.beginTransmission(FT6336_ADDR);
  if (Wire.endTransmission() == 0) {
    Serial.println("[TOUCH] FT6336G (0x38) SAN SANG (Che do sieu nhay).");
    touchAvailable = true;

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x80);
    Wire.write(14);
    Wire.endTransmission();

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x86);
    Wire.write(0x00);
    Wire.endTransmission();

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x88);
    Wire.write(6);
    Wire.endTransmission();

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0xA4);
    Wire.write(0x00);
    Wire.endTransmission();
  } else {
    Serial.println("[TOUCH] Khong tim thay FT6336G (0x38).");
    touchAvailable = false;
  }

  lastTouchOrActivity = millis();
  screenDimmed = false;
}

inline bool getTouch(uint16_t *x, uint16_t *y) {
  static bool waitReleaseAfterWake = false;
  static unsigned long wakeTouchLastMs = 0;

  if (!touchAvailable) return false;
  if (digitalRead(CTP_INT) == HIGH) {
    if (waitReleaseAfterWake && (millis() - wakeTouchLastMs > 100UL)) {
      waitReleaseAfterWake = false;
    }
    return false;
  }

  uint8_t d[5];
  Wire.beginTransmission(FT6336_ADDR);
  Wire.write(0x02);
  if (Wire.endTransmission(false) != 0) return false;

  Wire.requestFrom((uint8_t)FT6336_ADDR, (uint8_t)5);
  for (int i = 0; i < 5; i++) {
    d[i] = Wire.available() ? Wire.read() : 0;
  }

  if ((d[0] & 0x0F) == 0) {
    if (waitReleaseAfterWake && (millis() - wakeTouchLastMs > 100UL)) {
      waitReleaseAfterWake = false;
    }
    return false;
  }

  uint16_t rx = ((uint16_t)(d[1] & 0x0F) << 8) | d[2];
  uint16_t ry = ((uint16_t)(d[3] & 0x0F) << 8) | d[4];
  if (rx >= 240 || ry >= 320) return false;

  *x = constrain(319 - ry, 0, 319);
  *y = constrain(rx, 0, 239);

  bool wasBlanked = screenBlanked;
  noteUserAwakeInteraction();
  wakeScreen();
  // Nếu màn hình đang tắt hẳn đèn nền trong giờ ngủ sâu, nuốt trọn cú chạm đánh thức cho tới khi nhả tay
  if (wasBlanked || waitReleaseAfterWake) {
    waitReleaseAfterWake = true;
    wakeTouchLastMs = millis();
    return false;
  }
  return true;
}

inline const char* getWeatherDesc(int code) {
  if (code == 0) return "Trời quang";
  if (code <= 3) return "Nhiều mây";
  if (code <= 48) return "Sương mù";
  if (code <= 55) return "Mưa phùn";
  if (code <= 65) return "Có mưa";
  if (code <= 82) return "Mưa rào";
  if (code >= 95) return "Giông sét";
  return "Có mưa";
}

// =============================================================================
// --- 4. VẼ ICON KHUNG GIỜ (SÁNG/TRƯA/CHIỀU/ĐÊM) & THỜI TIẾT (SD PNG + VECTOR) ---
// =============================================================================
// Phân loại 4 buổi trong ngày: 0=Sáng(5..10h), 1=Trưa(11..15h), 2=Chiều(16..18h), 3=Đêm(19..4h)
inline int getDayPeriod(int hour) {
  if (hour >= 5 && hour <= 10)  return 0; // Bình minh / Buổi sáng
  if (hour >= 11 && hour <= 15) return 1; // Mặt trời đứng bóng / Buổi trưa
  if (hour >= 16 && hour <= 18) return 2; // Hoàng hôn / Buổi chiều
  return 3;                               // Mặt trăng & sao / Ban đêm
}

// Vẽ Icon Mặt trời / Mặt trăng theo buổi tại (x, y) kích thước 28x28
inline void drawDayPeriodIcon(int x, int y, int hour, uint16_t bgCol) {
  int period = getDayPeriod(hour);
  const char* pngPaths[4] = {
    "/icons/morning.png",
    "/icons/noon.png",
    "/icons/afternoon.png",
    "/icons/night.png"
  };

  lcd.fillRect(x, y, 28, 28, bgCol);

  // Nếu trên thẻ SD có sẵn file PNG -> Vẽ trực tiếp từ thẻ SD
  if (sdCardMounted && SD_MMC.exists(pngPaths[period])) {
    lcd.drawPngFile(SD_MMC, pngPaths[period], x, y, 28, 28);
    return;
  }

  // Fallback Vector sắc nét nếu chưa chép file PNG vào thẻ
  int cx = x + 14;
  int cy = y + 14;
  if (period == 0) {
    // SÁNG (Bình minh): Đường chân trời + Nửa mặt trời mọc + Tia nắng ấm
    uint16_t sunCol = lcd.color565(255, 200, 40);
    lcd.fillCircle(cx, cy + 3, 6, sunCol);
    lcd.fillRect(x + 2, cy + 4, 24, 10, bgCol);
    lcd.drawFastHLine(x + 3, cy + 4, 22, lcd.color565(120, 180, 255));
    lcd.drawLine(cx, cy - 7, cx, cy - 4, sunCol);
    lcd.drawLine(cx - 7, cy - 4, cx - 5, cy - 2, sunCol);
    lcd.drawLine(cx + 7, cy - 4, cx + 5, cy - 2, sunCol);
  } else if (period == 1) {
    // TRƯA (Nắng gắt): Mặt trời tròn rực rỡ giữa trời + 8 tia nắng
    uint16_t sunCol = lcd.color565(255, 225, 0);
    lcd.fillCircle(cx, cy, 6, sunCol);
    for (int a = 0; a < 8; a++) {
      float rad = a * 0.785398f;
      int x1 = cx + (int)roundf(cosf(rad) * 8.0f);
      int y1 = cy + (int)roundf(sinf(rad) * 8.0f);
      int x2 = cx + (int)roundf(cosf(rad) * 11.0f);
      int y2 = cy + (int)roundf(sinf(rad) * 11.0f);
      lcd.drawLine(x1, y1, x2, y2, sunCol);
    }
  } else if (period == 2) {
    // CHIỀU (Hoàng hôn): Mặt trời cam đỏ lặn dần xuống sóng nước
    uint16_t setCol = lcd.color565(255, 110, 30);
    lcd.fillCircle(cx, cy + 2, 7, setCol);
    lcd.fillRect(x + 2, cy + 3, 24, 11, bgCol);
    lcd.drawFastHLine(x + 2, cy + 3, 24, lcd.color565(255, 160, 60));
    lcd.drawFastHLine(x + 5, cy + 7, 18, lcd.color565(90, 140, 210));
  } else {
    // ĐÊM: Mặt trăng lưỡi liềm vàng dịu + 2 ngôi sao
    uint16_t moonCol = lcd.color565(255, 230, 110);
    lcd.fillCircle(cx - 1, cy + 1, 7, moonCol);
    lcd.fillCircle(cx + 3, cy - 2, 6, bgCol);
    lcd.drawPixel(x + 5, y + 6, TFT_WHITE);
    lcd.drawPixel(x + 22, y + 7, TFT_CYAN);
    lcd.drawPixel(x + 20, y + 20, TFT_WHITE);
  }
}

// Vẽ Icon Thời tiết theo mã WMO tại (x, y) kích thước 28x28
inline void drawWeatherConditionIcon(int x, int y, int wmoCode, uint16_t bgCol) {
  const char* pngPath = "/icons/clear.png";
  if (wmoCode == 0)       pngPath = "/icons/clear.png";
  else if (wmoCode <= 3)  pngPath = "/icons/cloudy.png";
  else if (wmoCode <= 48) pngPath = "/icons/fog.png";
  else if (wmoCode <= 82) pngPath = "/icons/rain.png";
  else                    pngPath = "/icons/storm.png";

  lcd.fillRect(x, y, 28, 28, bgCol);

  if (sdCardMounted && SD_MMC.exists(pngPath)) {
    lcd.drawPngFile(SD_MMC, pngPath, x, y, 28, 28);
    return;
  }

  // Fallback Vector cho Thời tiết
  uint16_t cloudCol = lcd.color565(195, 210, 225);
  if (wmoCode == 0) {
    // Trời quang: Ngôi sao lấp lánh / Nắng đẹp
    uint16_t col = lcd.color565(100, 230, 160);
    lcd.fillCircle(x + 14, y + 14, 5, col);
    lcd.drawCircle(x + 14, y + 14, 9, col);
  } else if (wmoCode <= 3) {
    // Nhiều mây
    lcd.fillCircle(x + 10, y + 15, 5, cloudCol);
    lcd.fillCircle(x + 16, y + 12, 6, cloudCol);
    lcd.fillCircle(x + 21, y + 15, 4, cloudCol);
    lcd.fillRect(x + 10, y + 14, 11, 6, cloudCol);
  } else if (wmoCode <= 48) {
    // Sương mù
    for (int i = 0; i < 3; i++) {
      lcd.drawFastHLine(x + 4, y + 9 + i * 5, 20, cloudCol);
      lcd.drawFastHLine(x + 6, y + 10 + i * 5, 16, cloudCol);
    }
  } else if (wmoCode <= 82) {
    // Mưa: Đám mây + 3 hạt mưa xanh
    lcd.fillCircle(x + 10, y + 11, 4, cloudCol);
    lcd.fillCircle(x + 15, y + 9, 5, cloudCol);
    lcd.fillCircle(x + 20, y + 11, 4, cloudCol);
    lcd.fillRect(x + 10, y + 10, 10, 5, cloudCol);
    uint16_t dropCol = lcd.color565(70, 185, 255);
    lcd.drawLine(x + 9,  y + 18, x + 7,  y + 24, dropCol);
    lcd.drawLine(x + 15, y + 18, x + 13, y + 24, dropCol);
    lcd.drawLine(x + 21, y + 18, x + 19, y + 24, dropCol);
  } else {
    // Giông sét: Đám mây xám + Tia sét vàng
    uint16_t darkCloud = lcd.color565(140, 155, 175);
    lcd.fillCircle(x + 10, y + 10, 4, darkCloud);
    lcd.fillCircle(x + 15, y + 8, 5, darkCloud);
    lcd.fillCircle(x + 20, y + 10, 4, darkCloud);
    lcd.fillRect(x + 10, y + 9, 10, 5, darkCloud);
    lcd.drawLine(x + 16, y + 14, x + 12, y + 20, TFT_YELLOW);
    lcd.drawLine(x + 12, y + 20, x + 16, y + 20, TFT_YELLOW);
    lcd.drawLine(x + 16, y + 20, x + 13, y + 26, TFT_YELLOW);
  }
}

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
};

inline DashboardCache uiCache;
inline int currentTab = 0;          // 0: Dashboard, 1: Cài đặt NVS, 2: GIF Screensaver, 3: FFT Control, 4: Cài đặt Phím Remote, 5: Dự báo Thời tiết
inline int settingsSubTab = 0;      // 0: 1. ĐÈN, 1: 2. FFT, 2: 3. TỰ ĐỘNG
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

inline ActionDesc getActionDesc(uint8_t id) {
  switch (id) {
    case ACT_ID_LAMP_TOGGLE:    return {"ĐÈN", "BẬT/TẮT", "ĐÈN", 0x2465};
    case ACT_ID_FAN_TOGGLE:     return {"QUẠT", "BẬT/TẮT", "QUẠT", 0x1376};
    case ACT_ID_FAN_ON:         return {"QUẠT", "BẬT", "QUẠT ON", 0x1376};
    case ACT_ID_NIGHT_MODE:     return {"CHẾ ĐỘ", "NGỦ ĐÊM", "NGỦ", 0x71B5};
    case ACT_ID_LAMP_MINUS:     return {"-", "SÁNG", "SÁNG -", 0x29C8};
    case ACT_ID_LAMP_PLUS:      return {"+", "SÁNG", "SÁNG +", 0x29C8};
    case ACT_ID_LAMP_MAX:       return {"ĐÈN", "TỐI ĐA", "TỐI ĐA", 0xEAA2};
    case ACT_ID_OFF_ALL:        return {"TẮT", "TẤT CẢ", "TẮT HẾT", 0xB924};
    case ACT_ID_OPEN_GIF:       return {"XEM", "GIF", "GIF", 0x0C93};
    case ACT_ID_SD_TOGGLE:      return {"THÁO", "THẺ SD", "THẺ SD", 0xB4A2};

    case ACT_ID_FFT_POWER:      return {"FFT", "BẬT/TẮT", "FFT ON", 0x05B5};
    case ACT_ID_FFT_AUTO:       return {"TỰ ĐỘNG", "FFT", "TĐ FFT", 0x24C8};
    case ACT_ID_FFT_NIGHT:      return {"FFT", "NGỦ/MAX", "FFT NGỦ", 0x71B5};
    case ACT_ID_FFT_BR_UP:      return {"FFT +", "SÁNG", "FFT +", 0x4A6B};
    case ACT_ID_FFT_BR_DOWN:    return {"FFT -", "SÁNG", "FFT -", 0x4A6B};
    case ACT_ID_FFT_SPD_UP:     return {"FFT +", "TỐC ĐỘ", "SPD +", 0x62AA};
    case ACT_ID_FFT_SPD_DOWN:   return {"FFT -", "TỐC ĐỘ", "SPD -", 0x62AA};
    case ACT_ID_FFT_THEME_PREV: return {"CHỦ ĐỀ", "< TRÁI", "THM <", 0x52AC};
    case ACT_ID_FFT_THEME_NEXT: return {"CHỦ ĐỀ", "PHẢI >", "THM >", 0x52AC};
    case ACT_ID_FFT_THEME_0:    return {"CHỦ ĐỀ 0", "F1 INFO", "T0:F1", 0x04F5};
    case ACT_ID_FFT_THEME_1:    return {"CHỦ ĐỀ 1", "LỬA", "T1:LỬA", 0xD262};
    case ACT_ID_FFT_THEME_2:    return {"CHỦ ĐỀ 2", "MƯA", "T2:MƯA", 0x0644};
    case ACT_ID_FFT_THEME_3:    return {"CHỦ ĐỀ 3", "SÓNG", "T3:SÓNG", 0x037B};
    case ACT_ID_FFT_THEME_4:    return {"CHỦ ĐỀ 4", "NYAN", "T4:NYAN", 0x999B};
    case ACT_ID_FFT_THEME_5:    return {"CHỦ ĐỀ 5", "BÁNH KEM", "T5:BÁNH", 0xD1CA};
    case ACT_ID_FFT_THEME_6:    return {"CHỦ ĐỀ 6", "SAO BĂNG", "T6:SB", 0x41B3};
    case ACT_ID_FFT_THEME_7:    return {"CHỦ ĐỀ 7", "PHÒNG NGỦ", "T7:PHÒNG", 0x0554};
    case ACT_ID_AUTO_TOGGLE:    return {"TỰ ĐỘNG", "ĐÈN", "TĐ ĐÈN", 0x14A8};
    case ACT_ID_SCREEN_LEFT:    return {"MÀN", "< TRÁI", "MH <", 0x2355};
    case ACT_ID_SCREEN_RIGHT:   return {"MÀN", "PHẢI >", "MH >", 0x2355};
    case ACT_ID_TOGGLE_HEALTH:  return {"BẢNG", "TRẠNG THÁI", "TR.THÁI", 0x04D4};
    default:                    return {"--", "--", "--", 0x39E7};
  }
}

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
  bool isVis = false;
  uint8_t activeTheme = 255;
  uint8_t powerMode = 255;
  bool isMatrixOn = false;
  bool fftAuto = false;
  uint8_t br = 255;
  uint8_t spd = 255;
  char l1[40] = "";
  char l2[40] = "";
};
inline FftTabCache fftCache;

inline void resetDashboardCache() {
  uiCache.initialized = false;
  settingsDirtyRedraw = true;
  settingsCache.initialized = false;
  fftTabDirtyRedraw = true;
  fftCache.initialized = false;
  editorTabDirtyRedraw = true;
}

inline void drawRstButton(uint8_t holdPct = 0) {
  uint16_t baseCol = lcd.color565(185, 35, 35);
  uint16_t fillCol = lcd.color565(255, 130, 0);
  lcd.fillRoundRect(284, 3, 32, 24, 4, baseCol);

  if (holdPct > 0) {
    int fillW = map(constrain(holdPct, 0, 100), 0, 100, 0, 30);
    if (fillW > 0) {
      lcd.fillRect(285, 4, fillW, 22, fillCol);
    }
  }

  lcd.drawRoundRect(284, 3, 32, 24, 4, (holdPct > 0) ? TFT_YELLOW : TFT_WHITE);
  useVnFont();
  lcd.setTextColor(TFT_WHITE);
  lcd.drawCenterString("RST", 300, 8);
}

// Vẽ 1 trong 5 ô nút bấm nhanh ở hàng đáy của Dashboard
inline void drawDashboardSlot(int slot, uint8_t actId, bool isLampOn, bool isFanOn, bool isFftOn, bool autoEnabled = true, bool fftAutoEn = true, bool isNightLamp = false) {
  int bx = 0, bw = 0;
  int by = 174, bh = 58;
  if (slot == 0)      { bx = 6;   bw = 70; }
  else if (slot == 1) { bx = 82;  bw = 70; }
  else if (slot == 2) { bx = 158; bw = 70; }
  else if (slot == 3) { bx = 234; bw = 38; }
  else if (slot == 4) { bx = 278; bw = 36; }

  ActionDesc desc = getActionDesc(actId);
  uint16_t bgCol = desc.color;
  const char* line1 = desc.l1;
  const char* line2 = desc.l2;

  if (actId == ACT_ID_LAMP_TOGGLE) {
    bgCol = isLampOn ? lcd.color565(200, 45, 45) : lcd.color565(35, 140, 45);
    line1 = "ĐÈN";
    line2 = isLampOn ? "TẮT" : "BẬT";
  } else if (actId == ACT_ID_FAN_TOGGLE) {
    bgCol = isFanOn ? lcd.color565(20, 110, 180) : lcd.color565(55, 65, 75);
    line1 = "QUẠT";
    line2 = isFanOn ? "TẮT" : "BẬT";
  } else if (actId == ACT_ID_FFT_POWER) {
    bgCol = isFftOn ? lcd.color565(180, 45, 140) : lcd.color565(45, 55, 65);
    line1 = "FFT";
    line2 = isFftOn ? "TẮT" : "BẬT";
  } else if (actId == ACT_ID_AUTO_TOGGLE) {
    bgCol = autoEnabled ? lcd.color565(22, 120, 52) : lcd.color565(135, 38, 38);
    line1 = "TỰ ĐỘNG";
    line2 = autoEnabled ? "ĐÈN: BẬT" : "ĐÈN: TẮT";
  } else if (actId == ACT_ID_FFT_AUTO) {
    bgCol = fftAutoEn ? lcd.color565(22, 120, 52) : lcd.color565(135, 38, 38);
    line1 = "TỰ ĐỘNG";
    line2 = fftAutoEn ? "FFT: BẬT" : "FFT: TẮT";
  } else if (actId == ACT_ID_NIGHT_MODE) {
    bgCol = isNightLamp ? lcd.color565(45, 55, 130) : (isLampOn ? lcd.color565(180, 110, 20) : desc.color);
    line1 = isNightLamp ? "NGỦ ĐÊM" : "ĐÈN MAX";
    line2 = isNightLamp ? "ĐANG BẬT" : (isLampOn ? "ĐANG SÁNG" : "NGỦ/MAX");
  }

  lcd.fillRoundRect(bx, by, bw, bh, 6, bgCol);
  lcd.drawRoundRect(bx, by, bw, bh, 6, TFT_WHITE);
  int cx = bx + bw / 2;

  if (bw < 45 && (line1[0] == '-' || line1[0] == '+')) {
    useMonoFont(2);
    lcd.setTextColor(TFT_WHITE, bgCol);
    lcd.drawCenterString(line1, cx, by + 18);
    useVnFont();
  } else {
    useVnFont();
    lcd.setTextColor(TFT_WHITE, bgCol);
    lcd.drawCenterString(line1, cx, by + 10);
    lcd.drawCenterString(line2, cx, by + 29);
  }
}

#endif // DISPLAY_DRIVER_H
