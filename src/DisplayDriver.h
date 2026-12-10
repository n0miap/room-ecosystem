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
inline volatile bool weatherTabDirtyRedraw = true;
inline unsigned long lastWeatherTabDrawUpdateMs = 0;
inline int lastWeatherTabViewIndex = -1;
inline int lastWeatherTabTotal = -1;
inline String lastWeatherTabTitle = "";
inline volatile bool weatherRefreshingBadge = false;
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

// -----------------------------------------------------------------------------
// VẼ TAB 0: MÀN HÌNH CHÍNH (DASHBOARD + ICON BUỔI/THỜI TIẾT + 5 NÚT NHANH)
// -----------------------------------------------------------------------------
inline void drawDashboard(
    int hour, int min, int sec,
    bool wifiOk, bool radarPresent, uint16_t radarDistCm, int countdownSec,
    int currentBr, int targetBr,
    bool fanOn,
    const WeatherInfo& w,
    const char* modeName, bool isManual, bool autoEnabled,
    const SystemSettings& cfg, bool fftAutoEn = true) 
{
  const uint16_t topBg  = lcd.color565(12, 16, 24);
  const uint16_t cardBg = lcd.color565(18, 22, 28);
  const uint16_t border = lcd.color565(60, 70, 85);
  const uint16_t divCol = lcd.color565(35, 45, 55);

  bool firstDraw = !uiCache.initialized;
  lcd.startWrite();

  if (firstDraw) {
    lcd.fillScreen(TFT_BLACK);
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, lcd.color565(40, 50, 70));

    // Nút [ RST ] màu đỏ ở góc phải cùng (X = 284..316, Y = 3..27)
    drawRstButton(0);

    // Nút [ CÀI ĐẶT ] (X = 230..280, Y = 3..27)
    uint16_t cfgBtnCol = lcd.color565(35, 85, 140);
    lcd.fillRoundRect(230, 3, 50, 24, 4, cfgBtnCol);
    lcd.drawRoundRect(230, 3, 50, 24, 4, TFT_CYAN);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, cfgBtnCol);
    lcd.drawCenterString("CÀI ĐẶT", 255, 8);

    // Nút [ PHÍM ] (X = 180..226, Y = 3..27) mở Tab 4 Chỉnh sửa nút
    uint16_t btnEdCol = lcd.color565(25, 115, 130);
    lcd.fillRoundRect(180, 3, 46, 24, 4, btnEdCol);
    lcd.drawRoundRect(180, 3, 46, 24, 4, TFT_CYAN);
    lcd.setTextColor(TFT_WHITE, btnEdCol);
    lcd.drawCenterString("PHÍM", 203, 8);

    // Khung Card Trái (Thiết bị)
    lcd.fillRoundRect(6, 34, 168, 132, 6, cardBg);
    lcd.drawRoundRect(6, 34, 168, 132, 6, border);
    useVnFont();
    lcd.setTextColor(TFT_CYAN, cardBg);
    lcd.drawString("THIẾT BỊ (VUỐT TRÁI: FFT)", 12, 37);
    lcd.drawFastHLine(12, 51, 156, divCol);
    lcd.drawFastHLine(12, 100, 156, divCol);

    // Khung Card Phải (Thời tiết & Khung giờ)
    lcd.fillRoundRect(180, 34, 134, 132, 6, cardBg);
    lcd.drawRoundRect(180, 34, 134, 132, 6, border);
    lcd.setTextColor(lcd.color565(255, 170, 50), cardBg);
    lcd.drawString("THỜI TIẾT", 186, 37);
    lcd.drawFastHLine(186, 51, 122, divCol);
  }

  // 1. TOP BAR: WiFi, Đồng hồ, Trạng thái Radar
  bool anyCrash = isCrashResetCode(bedResetReason) || (fftHealthOnline && isCrashResetCode(lastFftHealth.resetReason));
  if (firstDraw || wifiOk != uiCache.wifiOk || anyCrash != uiCache.anyCrash) {
    lcd.fillRect(2, 5, 25, 20, topBg);
    uint16_t wfCol = anyCrash ? TFT_ORANGE : (wifiOk ? TFT_GREEN : TFT_RED);
    lcd.fillCircle(7, 14, 3, wfCol);
    useVnFont();
    lcd.setTextColor(wfCol, topBg);
    lcd.drawString("WF", 13, 8);
    uiCache.wifiOk = wifiOk;
    uiCache.anyCrash = anyCrash;
  }

  if (firstDraw || hour != uiCache.hour || min != uiCache.min || sec != uiCache.sec) {
    char timeStr[12];
    if (hour >= 0) snprintf(timeStr, sizeof(timeStr), "%02d:%02d:%02d", hour, min, sec);
    else snprintf(timeStr, sizeof(timeStr), "--:--:--");

    lcd.fillRect(28, 4, 100, 22, topBg);
    useMonoFont(2);
    lcd.setTextColor(TFT_WHITE, topBg);
    lcd.drawCenterString(timeStr, 78, 7);
    uiCache.hour = hour;
    uiCache.min = min;
    uiCache.sec = sec;
  }

  uint16_t roundedDist = (radarDistCm / 5) * 5;
  if (firstDraw || radarPresent != uiCache.radarPresent || roundedDist != uiCache.radarDistCm) {
    lcd.fillRect(130, 5, 48, 20, topBg);
    useVnFont();
    char rBuf[16];
    if (radarPresent) {
      lcd.fillCircle(134, 14, 3, TFT_GREEN);
      lcd.setTextColor(TFT_GREEN, topBg);
      if (radarDistCm == 0) {
        snprintf(rBuf, sizeof(rBuf), "<75cm");
      } else {
        snprintf(rBuf, sizeof(rBuf), "%ucm", radarDistCm);
      }
      lcd.drawString(rBuf, 140, 8);
    } else {
      lcd.fillCircle(134, 14, 3, TFT_DARKGRAY);
      lcd.setTextColor(TFT_LIGHTGRAY, topBg);
      if (radarDistCm > 0 && radarDistCm < 999) {
        snprintf(rBuf, sizeof(rBuf), "%u", radarDistCm);
      } else {
        snprintf(rBuf, sizeof(rBuf), "TRỐNG");
      }
      lcd.drawString(rBuf, 140, 8);
    }
    uiCache.radarPresent = radarPresent;
    uiCache.radarDistCm = roundedDist;
  }

  // 2. CARD THIẾT BỊ + THANH SLIDER ĐỘ SÁNG
  bool isLampOn = (targetBr > 0 || currentBr > 0);
  if (firstDraw || currentBr != uiCache.currentBr || isLampOn != uiCache.isLampOn) {
    int percent = map(currentBr, 0, MAX_BRIGHTNESS, 0, 100);
    lcd.fillRect(12, 53, 156, 14, cardBg);
    useVnFont();

    char lampStr[40];
    if (isLampOn) {
      snprintf(lampStr, sizeof(lampStr), "ĐÈN: BẬT (%d%%)", percent);
      lcd.setTextColor(lcd.color565(255, 215, 0), cardBg);
    } else {
      snprintf(lampStr, sizeof(lampStr), "ĐÈN: ĐANG TẮT (CHẠM)");
      lcd.setTextColor(TFT_DARKGRAY, cardBg);
    }
    lcd.drawString(lampStr, 12, 53);

    int barX = 12, barY = 68, barW = 156, barH = 12;
    lcd.drawRoundRect(barX, barY, barW, barH, 3, TFT_LIGHTGRAY);
    int fillW = map(currentBr, 0, MAX_BRIGHTNESS, 0, barW - 4);
    if (fillW > 0) {
      uint16_t fillCol = (currentBr <= cfg.nightModeBr) ? lcd.color565(255, 140, 0) : lcd.color565(255, 220, 50);
      lcd.fillRect(barX + 2, barY + 2, fillW, barH - 4, fillCol);
    }
    if (fillW < barW - 4) {
      lcd.fillRect(barX + 2 + fillW, barY + 2, (barW - 4) - fillW, barH - 4, lcd.color565(10, 10, 15));
    }

    uiCache.currentBr = currentBr;
  }

  if (firstDraw || fanOn != uiCache.fanOn) {
    lcd.fillRect(12, 83, 156, 15, cardBg);
    useVnFont();
    if (fanOn) {
      lcd.setTextColor(lcd.color565(0, 220, 255), cardBg);
      lcd.drawString("QUẠT: ĐANG BẬT", 12, 83);
      lcd.fillCircle(160, 90, 4, lcd.color565(0, 220, 255));
    } else {
      lcd.setTextColor(TFT_DARKGRAY, cardBg);
      lcd.drawString("QUẠT: ĐANG TẮT", 12, 83);
      lcd.fillCircle(160, 90, 4, TFT_DARKGRAY);
    }
  }

  bool curMusicActive = fftNodeOnline && lastFftTelemetry.isVisualizerActive && (lastFftTelemetry.infoLine1[0] != '\0');
  char curTrack[48] = "";
  if (curMusicActive) {
    snprintf(curTrack, sizeof(curTrack), "Nhạc: %.20s", lastFftTelemetry.infoLine1);
  }

  bool modeChanged = firstDraw || (isManual != uiCache.isManual) ||
                     (autoEnabled != uiCache.autoModeEnabled) ||
                     (countdownSec != uiCache.countdownSec) ||
                     (uiCache.modeName == nullptr) || (strcmp(modeName, uiCache.modeName) != 0) ||
                     (curMusicActive != uiCache.musicActive) ||
                     (curMusicActive && strncmp(curTrack, uiCache.trackName, sizeof(uiCache.trackName)) != 0);
  if (modeChanged) {
    lcd.fillRect(10, 102, 160, 62, cardBg);

    // Nút bấm Bật/Tắt Tự động riêng cho Đèn ngủ & Quạt
    uint16_t autoBg  = autoEnabled ? lcd.color565(22, 120, 52) : lcd.color565(135, 38, 38);
    uint16_t autoBrd = autoEnabled ? TFT_GREEN : TFT_ORANGE;
    lcd.fillRoundRect(12, 102, 156, 19, 4, autoBg);
    lcd.drawRoundRect(12, 102, 156, 19, 4, autoBrd);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, autoBg);
    lcd.drawCenterString(autoEnabled ? "TỰ ĐỘNG ĐÈN: BẬT" : "TỰ ĐỘNG ĐÈN: TẮT", 90, 104);

    if (!autoEnabled) {
      lcd.setTextColor(TFT_ORANGE, cardBg);
      lcd.drawString("Thủ công (Đã tắt tự động)", 12, 123);
    } else {
      lcd.setTextColor(lcd.color565(160, 180, 210), cardBg);
      lcd.drawString(modeName, 12, 123);
    }

    char subInfo[56];
    if (countdownSec >= 0) {
      lcd.setTextColor(lcd.color565(255, 110, 80), cardBg);
      snprintf(subInfo, sizeof(subInfo), "Vắng mặt -> Tắt sau: %ds", countdownSec);
    } else {
      lcd.setTextColor(lcd.color565(120, 140, 160), cardBg);
      snprintf(subInfo, sizeof(subInfo), "Radar <=%ucm | Trễ %us", cfg.radarMaxDistCm, cfg.radarOffDelaySec);
    }
    lcd.drawString(subInfo, 12, 137);

    if (curMusicActive) {
      lcd.setTextColor(lcd.color565(0, 245, 180), cardBg);
      lcd.drawString(curTrack, 12, 151);
    } else {
      char curfewStr[44];
      snprintf(curfewStr, sizeof(curfewStr), "Ngủ %02d:%02d - Dậy %02d:%02d",
               cfg.curfewHour, cfg.curfewMin, cfg.wakeHour, cfg.wakeMin);
      lcd.setTextColor(lcd.color565(100, 115, 135), cardBg);
      lcd.drawString(curfewStr, 12, 151);
    }

    uiCache.isManual = isManual;
    uiCache.autoModeEnabled = autoEnabled;
    uiCache.modeName = modeName;
    uiCache.countdownSec = countdownSec;
    uiCache.musicActive = curMusicActive;
    snprintf(uiCache.trackName, sizeof(uiCache.trackName), "%s", curTrack);
  }

  // 3. CARD PHẢI: PHÒNG NGỦ (SHT45 + SCD40) KẾT HỢP THỜI TIẾT REAL-TIME (CẬP NHẬT TỪNG DÒNG CHỐNG NHÁY)
  int curPeriod = getDayPeriod(hour);
  uint8_t rainAlert = getUpcomingRainAlertPct(w);
  bool roomValid = fftEnvOnline &&
                   lastFftEnvMs > 0 &&
                   (int32_t)(millis() - lastFftEnvMs) < (int32_t)ESPNOW_ENV_TIMEOUT_MS &&
                   (lastFftEnv.roomTempX10 != -32768 || lastFftEnv.co2Ppm > 0);
  int curRoomHumInt = (lastFftEnv.roomHumX10 != 0xFFFF) ? (int)roundf(lastFftEnv.roomHumX10 / 10.0f) : -1;

  if (firstDraw || roomValid != uiCache.roomValid) {
    lcd.fillRect(184, 35, 126, 15, cardBg);
    useVnFont();
    lcd.setTextColor(roomValid ? TFT_CYAN : lcd.color565(255, 170, 50), cardBg);
    lcd.drawString(roomValid ? "PHÒNG NGỦ" : "THỜI TIẾT", 186, 37);
  }

  if (roomValid) {
    bool cardReset = firstDraw || !uiCache.roomValid;
    if (cardReset) {
      lcd.fillRect(184, 53, 126, 84, cardBg);
    }

    if (cardReset || curPeriod != uiCache.dayPeriod) {
      drawDayPeriodIcon(280, 54, hour, cardBg);
    }
    if (cardReset || w.valid != uiCache.weatherValid || (w.valid && w.weatherCode != uiCache.weatherCode)) {
      if (w.valid) {
        drawWeatherConditionIcon(280, 84, w.weatherCode, cardBg);
      } else {
        lcd.fillRect(280, 84, 28, 28, cardBg);
      }
    }

    bool hasTempNow = (lastFftEnv.roomTempX10 != -32768);
    bool hasTempPrev = (uiCache.roomTempX10 != -32768);
    bool tempPresenceChanged = cardReset || (hasTempNow != hasTempPrev);
    if (tempPresenceChanged || (hasTempNow && lastFftEnv.roomTempX10 != uiCache.roomTempX10)) {
      lcd.fillRect(184, 54, 94, tempPresenceChanged ? 38 : 22, cardBg);
      if (hasTempNow) {
        char tempBuf[16];
        snprintf(tempBuf, sizeof(tempBuf), "%.1fC", lastFftEnv.roomTempX10 / 10.0f);
        useMonoFont(2);
        lcd.setTextColor(lcd.color565(255, 215, 60), cardBg);
        lcd.drawString(tempBuf, 186, 56);
      } else {
        useVnFont();
        lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
        lcd.drawString("Đang đọc SHT45...", 186, 66);
      }
    }

    if (hasTempNow && (tempPresenceChanged || curRoomHumInt != uiCache.roomHumInt)) {
      lcd.fillRect(184, 77, 94, 15, cardBg);
      useVnFont();
      char humBuf[28];
      if (curRoomHumInt >= 0) {
        snprintf(humBuf, sizeof(humBuf), "Ẩm: %d%%", curRoomHumInt);
      } else {
        snprintf(humBuf, sizeof(humBuf), "Ẩm: --%%");
      }
      lcd.setTextColor(lcd.color565(80, 200, 255), cardBg);
      lcd.drawString(humBuf, 186, 78);
    }

    if (cardReset || w.valid != uiCache.weatherValid || w.lastUpdate != uiCache.weatherLastUpdate) {
      lcd.fillRect(184, 93, 94, 16, cardBg);
      useVnFont();
      char outBuf[32];
      if (w.valid) {
        snprintf(outBuf, sizeof(outBuf), "Ngoài:%.0fC M:%d%%", w.temp, (int)w.rainProb);
        lcd.setTextColor(lcd.color565(165, 185, 205), cardBg);
      } else {
        snprintf(outBuf, sizeof(outBuf), "Ngoài: --");
        lcd.setTextColor(TFT_DARKGRAY, cardBg);
      }
      lcd.drawString(outBuf, 186, 94);
    }

    bool needPillRedraw = cardReset || (rainAlert != uiCache.rainAlertPct) ||
                          (rainAlert < 70 && lastFftEnv.co2Ppm != uiCache.roomCo2);
    if (needPillRedraw) {
      useVnFont();
      if (rainAlert >= 70) {
        uint16_t alertBg = lcd.color565(12, 72, 145);
        lcd.fillRoundRect(185, 112, 124, 21, 4, alertBg);
        lcd.drawRoundRect(185, 112, 124, 21, 4, TFT_CYAN);
        char alertBuf[28];
        snprintf(alertBuf, sizeof(alertBuf), "SẮP MƯA %u%%!", rainAlert);
        lcd.setTextColor(TFT_WHITE, alertBg);
        lcd.drawCenterString(alertBuf, 247, 115);
      } else {
        uint16_t co2Bg = lcd.color565(18, 65, 38);
        uint16_t co2Brd = TFT_GREEN;
        char co2Buf[28];
        if (lastFftEnv.co2Ppm == 0) {
          co2Bg = lcd.color565(30, 38, 52);
          co2Brd = lcd.color565(90, 110, 135);
          snprintf(co2Buf, sizeof(co2Buf), "CO2: đang đo...");
        } else if (lastFftEnv.co2Ppm >= 1200) {
          co2Bg = lcd.color565(140, 22, 22);
          co2Brd = TFT_RED;
          snprintf(co2Buf, sizeof(co2Buf), "CO2: %u ppm!", (unsigned int)lastFftEnv.co2Ppm);
        } else if (lastFftEnv.co2Ppm >= 800) {
          co2Bg = lcd.color565(130, 78, 8);
          co2Brd = TFT_YELLOW;
          snprintf(co2Buf, sizeof(co2Buf), "CO2: %u ppm", (unsigned int)lastFftEnv.co2Ppm);
        } else {
          snprintf(co2Buf, sizeof(co2Buf), "CO2: %u ppm", (unsigned int)lastFftEnv.co2Ppm);
        }
        lcd.fillRoundRect(185, 112, 124, 21, 4, co2Bg);
        lcd.drawRoundRect(185, 112, 124, 21, 4, co2Brd);
        lcd.setTextColor(TFT_WHITE, co2Bg);
        lcd.drawCenterString(co2Buf, 247, 115);
      }
    }

    uiCache.roomValid = true;
    uiCache.roomTempX10 = lastFftEnv.roomTempX10;
    uiCache.roomHumX10 = lastFftEnv.roomHumX10;
    uiCache.roomHumInt = curRoomHumInt;
    uiCache.roomCo2 = lastFftEnv.co2Ppm;
    uiCache.weatherValid = w.valid;
    uiCache.weatherCode = w.weatherCode;
    uiCache.weatherLastUpdate = w.lastUpdate;
    uiCache.rainAlertPct = rainAlert;
    uiCache.dayPeriod = curPeriod;
  } else if (firstDraw || uiCache.roomValid ||
             w.valid != uiCache.weatherValid ||
             w.lastUpdate != uiCache.weatherLastUpdate ||
             rainAlert != uiCache.rainAlertPct ||
             curPeriod != uiCache.dayPeriod)
  {
    lcd.fillRect(184, 53, 126, 84, cardBg);
    drawDayPeriodIcon(280, 54, hour, cardBg);

    if (w.valid) {
      drawWeatherConditionIcon(280, 84, w.weatherCode, cardBg);

      char tempBuf[16];
      snprintf(tempBuf, sizeof(tempBuf), "%.1fC", w.temp);
      useMonoFont(2);
      lcd.setTextColor(lcd.color565(255, 215, 60), cardBg);
      lcd.drawString(tempBuf, 186, 58);

      useVnFont();
      char humBuf[28];
      snprintf(humBuf, sizeof(humBuf), "Độ ẩm: %d%%", w.humidity);
      lcd.setTextColor(lcd.color565(80, 200, 255), cardBg);
      lcd.drawString(humBuf, 186, 81);

      char rainBuf[32];
      if (w.rainMm > 0.0f) {
        snprintf(rainBuf, sizeof(rainBuf), "Mưa: %.1f mm", w.rainMm);
        lcd.setTextColor(lcd.color565(255, 100, 100), cardBg);
      } else if (w.rainProb > 0) {
        snprintf(rainBuf, sizeof(rainBuf), "X/s Mưa: %d%%", w.rainProb);
        lcd.setTextColor(lcd.color565(100, 180, 255), cardBg);
      } else {
        snprintf(rainBuf, sizeof(rainBuf), "Mưa: 0%% (Không)");
        lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      }
      lcd.drawString(rainBuf, 186, 97);

      if (rainAlert >= 70) {
        uint16_t alertBg = lcd.color565(12, 72, 145);
        lcd.fillRoundRect(185, 112, 124, 21, 4, alertBg);
        lcd.drawRoundRect(185, 112, 124, 21, 4, TFT_CYAN);
        char alertBuf[28];
        snprintf(alertBuf, sizeof(alertBuf), "SẮP MƯA %u%%!", rainAlert);
        lcd.setTextColor(TFT_WHITE, alertBg);
        lcd.drawCenterString(alertBuf, 247, 115);
      } else {
        lcd.setTextColor(TFT_GREEN, cardBg);
        lcd.drawString(getWeatherDesc(w.weatherCode), 186, 113);
      }
    } else {
      useVnFont();
      lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      lcd.drawString("Đang tải", 186, 73);
      lcd.drawString("dữ liệu...", 186, 90);
    }
    uiCache.roomValid = false;
    uiCache.roomTempX10 = -32768;
    uiCache.roomHumX10 = 0xFFFF;
    uiCache.roomHumInt = -1;
    uiCache.roomCo2 = 0;
    uiCache.weatherValid = w.valid;
    uiCache.weatherCode = w.weatherCode;
    uiCache.weatherLastUpdate = w.lastUpdate;
    uiCache.rainAlertPct = rainAlert;
    uiCache.dayPeriod = curPeriod;
  }

  if (firstDraw || sdCardMounted != uiCache.sdMounted) {
    uint16_t sdBtnCol = sdCardMounted ? lcd.color565(165, 85, 20) : lcd.color565(25, 120, 95);
    uint16_t sdBtnBrd = sdCardMounted ? TFT_ORANGE : TFT_CYAN;
    lcd.fillRoundRect(186, 138, 122, 22, 4, sdBtnCol);
    lcd.drawRoundRect(186, 138, 122, 22, 4, sdBtnBrd);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, sdBtnCol);
    lcd.drawCenterString(sdCardMounted ? "THÁO THẺ SD" : "ĐỌC LẠI THẺ SD", 247, 142);
    uiCache.sdMounted = sdCardMounted;
  }

  // 4. VẼ 5 NÚT BẤM NHANH Ở HÀNG ĐÁY (ĐỘNG THEO NVS DASHBOARD SLOTS)
  bool slotsChanged = false;
  for (int i = 0; i < 5; i++) {
    if (dashboardSlots[i] != uiCache.cachedSlots[i]) {
      slotsChanged = true;
      uiCache.cachedSlots[i] = dashboardSlots[i];
    }
  }

  bool isFftOn = lastFftTelemetry.isMatrixOn;
  bool curFftAuto = fftAutoEn;
  bool curNightLamp = isLampOn && (targetBr <= cfg.nightModeBr + 5);
  if (firstDraw || isLampOn != uiCache.isLampOn || fanOn != uiCache.fanOn || isFftOn != uiCache.isFftOn ||
      autoEnabled != uiCache.autoModeEnabled || curFftAuto != uiCache.fftAutoEnabled ||
      curNightLamp != uiCache.isNightMode || slotsChanged) {
    for (int s = 0; s < 5; s++) {
      drawDashboardSlot(s, dashboardSlots[s], isLampOn, fanOn, isFftOn, autoEnabled, curFftAuto, curNightLamp);
    }
    uiCache.isLampOn = isLampOn;
    uiCache.fanOn = fanOn;
    uiCache.isFftOn = isFftOn;
    uiCache.fftAutoEnabled = curFftAuto;
    uiCache.isNightMode = curNightLamp;
  }

  uiCache.initialized = true;
  lcd.endWrite();
}

// -----------------------------------------------------------------------------
// VẼ TAB 1: CÀI ĐẶT THÔNG SỐ TRỰC TIẾP TRÊN MÀN HÌNH & LƯU FLASH NVS
// -----------------------------------------------------------------------------
inline void drawSettingsTab(const SystemSettings& cfg, uint16_t liveRadarDistCm, bool radarPresent, bool fftAutoEn = true, bool fanOn = false, const char* fanReason = "--") {
  const uint16_t topBg  = lcd.color565(18, 26, 42);
  const uint16_t rowBg  = lcd.color565(20, 24, 32);
  const uint16_t selBg  = lcd.color565(35, 65, 105);

  lcd.startWrite();
  if (settingsDirtyRedraw) {
    lcd.fillScreen(TFT_BLACK);

    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);

    // 3 Sub-tabs ở Top Bar: [ 1. ĐÈN ] [ 2. FFT ] [ 3. TỰ ĐỘNG ]
    uint16_t tab0Bg = (settingsSubTab == 0) ? lcd.color565(25, 120, 160) : lcd.color565(35, 45, 55);
    lcd.fillRoundRect(4, 3, 66, 24, 4, tab0Bg);
    lcd.drawRoundRect(4, 3, 66, 24, 4, (settingsSubTab == 0) ? TFT_YELLOW : TFT_WHITE);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, tab0Bg);
    lcd.drawCenterString("1. ĐÈN", 37, 8);

    uint16_t tab1Bg = (settingsSubTab == 1) ? lcd.color565(25, 120, 160) : lcd.color565(35, 45, 55);
    lcd.fillRoundRect(73, 3, 60, 24, 4, tab1Bg);
    lcd.drawRoundRect(73, 3, 60, 24, 4, (settingsSubTab == 1) ? TFT_YELLOW : TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, tab1Bg);
    lcd.drawCenterString("2. FFT", 103, 8);

    uint16_t tab2Bg = (settingsSubTab == 2) ? lcd.color565(25, 120, 160) : lcd.color565(35, 45, 55);
    lcd.fillRoundRect(136, 3, 78, 24, 4, tab2Bg);
    lcd.drawRoundRect(136, 3, 78, 24, 4, (settingsSubTab == 2) ? TFT_YELLOW : TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, tab2Bg);
    lcd.drawCenterString("3. TỰ ĐỘNG", 175, 8);

    const char* labels[5];
    char values[5][44];
    if (settingsSubTab == 0) {
      labels[0] = "1. K/cách Radar BẬT:";
      labels[1] = "2. Thời gian chờ Tắt:";
      labels[2] = "3. Độ sáng Ngủ đêm:";
      labels[3] = "4. Tối / Đêm:";
      labels[4] = "5. Tắt / Dậy:";
      int nightPercent = map(cfg.nightModeBr, 0, 255, 0, 100);
      snprintf(values[0], sizeof(values[0]), "<= %u cm", cfg.radarMaxDistCm);
      snprintf(values[1], sizeof(values[1]), "%u giây", cfg.radarOffDelaySec);
      snprintf(values[2], sizeof(values[2]), "%d%% (PWM %u)", nightPercent, cfg.nightModeBr);
      snprintf(values[3], sizeof(values[3]), "%02d:%02d | %02d:%02d", cfg.eveningHour, cfg.eveningMin, cfg.nightHour, cfg.nightMin);
      snprintf(values[4], sizeof(values[4]), "%02d:%02d | %02d:%02d", cfg.curfewHour, cfg.curfewMin, cfg.wakeHour, cfg.wakeMin);
    } else if (settingsSubTab == 1) {
      labels[0] = "1. FFT Sáng Tối:";
      labels[1] = "2. FFT Sáng Đêm:";
      labels[2] = "3. FFT Tốc độ:";
      labels[3] = "4. FFT Auto Sync:";
      labels[4] = "5. FFT Ban ngày:";
      if (cfg.fftEveBr == 0) snprintf(values[0], sizeof(values[0]), "TẮT (0)");
      else snprintf(values[0], sizeof(values[0]), "%d%% (%u)", (int)map(cfg.fftEveBr, 0, 255, 0, 100), cfg.fftEveBr);
      if (cfg.fftNightBr == 0) snprintf(values[1], sizeof(values[1]), "TẮT (0)");
      else snprintf(values[1], sizeof(values[1]), "%d%% (%u)", (int)map(cfg.fftNightBr, 0, 255, 0, 100), cfg.fftNightBr);
      snprintf(values[2], sizeof(values[2]), "%u%%", fftSpeedPercent);
      snprintf(values[3], sizeof(values[3]), "%s", fftAutoEn ? "ĐANG BẬT" : "ĐANG TẮT");
      snprintf(values[4], sizeof(values[4]), "FULL 100%% (%02dh+)", cfg.wakeHour);
    } else {
      labels[0] = "1. Auto Quạt (Nh/CO2):";
      labels[1] = "2. Ngưỡng Nhiệt BẬT:";
      labels[2] = "3. Ngưỡng CO2 BẬT:";
      labels[3] = "4. Chạy lúc Ngủ sâu:";
      labels[4] = "5. Trạng thái Quạt:";
      snprintf(values[0], sizeof(values[0]), "%s", cfg.fanClimateAuto ? "ĐANG BẬT" : "CHỈ RADAR");
      snprintf(values[1], sizeof(values[1]), "%.1fC (tắt %.1f)",
               cfg.fanTempOnX10 / 10.0f, (cfg.fanTempOnX10 - FAN_TEMP_HYST_X10) / 10.0f);
      snprintf(values[2], sizeof(values[2]), "%u (tắt %d)",
               (unsigned int)cfg.fanCo2OnPpm, max(0, (int)cfg.fanCo2OnPpm - FAN_CO2_HYST_PPM));
      snprintf(values[3], sizeof(values[3]), "%s", cfg.fanAllowDeepSleep ? "CÓ (24/7)" : "KHÔNG");
      snprintf(values[4], sizeof(values[4]), "%.18s", (fanReason && fanReason[0]) ? fanReason : "--");
    }

    for (int i = 0; i < 5; i++) {
      int ry = 35 + i * 27;
      bool sel = (i == selectedSettingRow);
      uint16_t bg = sel ? selBg : rowBg;
      uint16_t brd = sel ? TFT_YELLOW : lcd.color565(50, 60, 75);

      lcd.fillRoundRect(6, ry, 308, 24, 4, bg);
      lcd.drawRoundRect(6, ry, 308, 24, 4, brd);

      useVnFont();
      lcd.setTextColor(sel ? TFT_YELLOW : TFT_LIGHTGRAY, bg);
      lcd.drawString(labels[i], 14, ry + 5);

      lcd.setTextColor(TFT_WHITE, bg);
      lcd.drawRightString(values[i], 306, ry + 5);
    }

    uint16_t minusCol = lcd.color565(50, 65, 85);
    lcd.fillRoundRect(6, 176, 56, 56, 6, minusCol);
    lcd.drawRoundRect(6, 176, 56, 56, 6, TFT_WHITE);
    useMonoFont(2);
    lcd.setTextColor(TFT_WHITE, minusCol);
    lcd.drawCenterString("-", 34, 196);

    lcd.fillRoundRect(66, 176, 56, 56, 6, minusCol);
    lcd.drawRoundRect(66, 176, 56, 56, 6, TFT_WHITE);
    lcd.drawCenterString("+", 94, 196);

    uint16_t saveCol = lcd.color565(25, 145, 55);
    lcd.fillRoundRect(126, 176, 76, 56, 6, saveCol);
    lcd.drawRoundRect(126, 176, 76, 56, 6, TFT_WHITE);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, saveCol);
    lcd.drawCenterString("LƯU VÀO", 164, 189);
    lcd.drawCenterString("FLASH", 164, 206);

    uint16_t rstCol = lcd.color565(150, 85, 20);
    lcd.fillRoundRect(206, 176, 54, 56, 6, rstCol);
    lcd.drawRoundRect(206, 176, 54, 56, 6, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, rstCol);
    lcd.drawCenterString("MẶC", 233, 189);
    lcd.drawCenterString("ĐỊNH", 233, 206);

    uint16_t backCol = lcd.color565(170, 40, 40);
    lcd.fillRoundRect(264, 176, 50, 56, 6, backCol);
    lcd.drawRoundRect(264, 176, 50, 56, 6, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, backCol);
    lcd.drawCenterString("QUAY", 289, 189);
    lcd.drawCenterString("LẠI", 289, 206);

    settingsDirtyRedraw = false;
    settingsCache.initialized = false;
  }

  // Zero-flicker live update riêng dòng 5 (Trạng thái Quạt Auto) khi đang ở sub-tab 3. TỰ ĐỘNG
  static char lastDrawnFanReason[36] = "";
  const char* curFanReasonStr = (fanReason && fanReason[0]) ? fanReason : "--";
  if (settingsSubTab == 2 && strncmp(lastDrawnFanReason, curFanReasonStr, sizeof(lastDrawnFanReason)) != 0) {
    int ry = 35 + 4 * 27;
    bool sel = (selectedSettingRow == 4);
    uint16_t bg = sel ? selBg : rowBg;
    uint16_t brd = sel ? TFT_YELLOW : lcd.color565(50, 60, 75);
    char valBuf[24];
    snprintf(valBuf, sizeof(valBuf), "%.18s", curFanReasonStr);
    lcd.fillRoundRect(6, ry, 308, 24, 4, bg);
    lcd.drawRoundRect(6, ry, 308, 24, 4, brd);
    useVnFont();
    lcd.setTextColor(sel ? TFT_YELLOW : TFT_LIGHTGRAY, bg);
    lcd.drawString("5. Trạng thái Quạt:", 14, ry + 5);
    lcd.setTextColor(TFT_WHITE, bg);
    lcd.drawRightString(valBuf, 306, ry + 5);
    snprintf(lastDrawnFanReason, sizeof(lastDrawnFanReason), "%s", curFanReasonStr);
  }

  bool bannerActive = (saveBannerUntilMs > 0 && (int32_t)(millis() - saveBannerUntilMs) < 0);
  uint16_t roundedDist = (liveRadarDistCm / 5) * 5;
  uint16_t badgeKey = 0;
  if (settingsSubTab == 1) {
    badgeKey = (uint16_t)(10000 + (fftNodeOnline ? 100 : 0) + (lastFftTelemetry.isMatrixOn ? 1 : 0));
  } else if (settingsSubTab == 2) {
    badgeKey = (uint16_t)(20000 + (fftEnvOnline ? 2000 : 0) + (fanOn ? 1000 : 0) + (abs(lastFftEnv.roomTempX10) % 900));
  } else {
    badgeKey = roundedDist;
  }
  if (!settingsCache.initialized ||
      bannerActive != settingsCache.bannerActive ||
      radarPresent != settingsCache.present ||
      badgeKey != settingsCache.distCm) {
    lcd.fillRect(216, 4, 102, 22, topBg);
    useVnFont();
    char liveStr[28];
    if (bannerActive) {
      lcd.setTextColor(TFT_GREEN, topBg);
      lcd.drawRightString("ĐÃ LƯU!", 315, 8);
    } else if (settingsSubTab == 0) {
      lcd.setTextColor(radarPresent ? TFT_GREEN : TFT_ORANGE, topBg);
      snprintf(liveStr, sizeof(liveStr), "Đo: %u cm", liveRadarDistCm);
      lcd.drawRightString(liveStr, 315, 8);
    } else if (settingsSubTab == 1) {
      if (!fftNodeOnline) {
        lcd.setTextColor(TFT_RED, topBg);
        lcd.drawRightString("FFT: OFF", 315, 8);
      } else {
        lcd.setTextColor(lastFftTelemetry.isMatrixOn ? TFT_CYAN : TFT_ORANGE, topBg);
        lcd.drawRightString(lastFftTelemetry.isMatrixOn ? "FFT: ON" : "FFT: OFF", 315, 8);
      }
    } else {
      lcd.setTextColor(fanOn ? TFT_GREEN : TFT_CYAN, topBg);
      if (fftEnvOnline && lastFftEnv.roomTempX10 != -32768) {
        snprintf(liveStr, sizeof(liveStr), "%.1fC %s", lastFftEnv.roomTempX10 / 10.0f, fanOn ? "Q:ON" : "Q:OFF");
      } else {
        snprintf(liveStr, sizeof(liveStr), "QUẠT: %s", fanOn ? "ON" : "OFF");
      }
      lcd.drawRightString(liveStr, 315, 8);
    }
    settingsCache.initialized = true;
    settingsCache.bannerActive = bannerActive;
    settingsCache.present = radarPresent;
    settingsCache.distCm = badgeKey;
  }
  lcd.endWrite();
}

// -----------------------------------------------------------------------------
// VẼ TAB 3: MÀN HÌNH ĐIỀU KHIỂN & INFO BẢNG LED MATRIX FFT 32x16 (CHỐNG NHẤP NHÁY)
// -----------------------------------------------------------------------------
inline void drawFftControlTab(bool fftAutoEn) {
  const uint16_t topBg  = lcd.color565(14, 20, 32);
  const uint16_t cardBg = lcd.color565(18, 22, 28);
  const uint16_t border = lcd.color565(60, 70, 85);

  unsigned long nowMs = millis();
  bool online = fftNodeOnline && lastFftTelemetryMs > 0 &&
                (int32_t)(nowMs - lastFftTelemetryMs) < (int32_t)ESPNOW_TELEM_TIMEOUT_MS;
  bool fullRedraw = fftTabDirtyRedraw || !fftCache.initialized;

  char l1[40], l2[40];
  snprintf(l1, sizeof(l1), "%.36s", lastFftTelemetry.infoLine1[0] ? lastFftTelemetry.infoLine1 : "---");
  snprintf(l2, sizeof(l2), "%.36s", lastFftTelemetry.infoLine2[0] ? lastFftTelemetry.infoLine2 : "---");

  bool badgeChanged  = fullRedraw || (online != fftCache.online);
  bool cardChanged   = fullRedraw || (online != fftCache.online) ||
                       (lastFftTelemetry.isVisualizerActive != fftCache.isVis) ||
                       (lastFftTelemetry.activeTheme != fftCache.activeTheme) ||
                       (lastFftTelemetry.powerMode != fftCache.powerMode) ||
                       (fftAutoEn != fftCache.fftAuto) ||
                       (lastFftTelemetry.isMatrixOn != fftCache.isMatrixOn) ||
                       (strcmp(l1, fftCache.l1) != 0) ||
                       (strcmp(l2, fftCache.l2) != 0);
  bool brChanged     = fullRedraw || (fftManualBrightness != fftCache.br);
  bool spdChanged    = fullRedraw || (fftSpeedPercent != fftCache.spd);
  bool pwrBtnChanged = fullRedraw || (lastFftTelemetry.isMatrixOn != fftCache.isMatrixOn);
  bool autoBtnChanged = fullRedraw || (fftAutoEn != fftCache.fftAuto) || (lastFftTelemetry.powerMode != fftCache.powerMode);
  bool themesChanged = fullRedraw || (online != fftCache.online) || (lastFftTelemetry.activeTheme != fftCache.activeTheme);

  if (!fullRedraw && !badgeChanged && !cardChanged && !brChanged && !spdChanged &&
      !pwrBtnChanged && !autoBtnChanged && !themesChanged) {
    return;
  }

  lcd.startWrite();

  if (fullRedraw) {
    lcd.fillScreen(TFT_BLACK);

    // 1. TOP BAR (Y = 0..30)
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);

    // Nút [ < CHÍNH ] quay về Dashboard
    lcd.fillRoundRect(4, 3, 62, 24, 4, lcd.color565(35, 85, 140));
    lcd.drawRoundRect(4, 3, 62, 24, 4, TFT_CYAN);
    useVnFont();
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("< CHÍNH", 35, 8);

    // Tiêu đề
    lcd.setTextColor(TFT_CYAN);
    lcd.drawString("BẢNG LED FFT 32x16", 74, 8);

    // 2. KHUNG CARD LIVE INFO (Y = 32..84)
    lcd.fillRoundRect(6, 32, 308, 52, 5, cardBg);
    lcd.drawRoundRect(6, 32, 308, 52, 5, border);

    // 3. KHUNG SLIDERS TĨNH (- / viền / +)
    lcd.fillRoundRect(6, 100, 28, 18, 3, lcd.color565(50, 60, 75));
    lcd.drawRoundRect(6, 100, 28, 18, 3, TFT_WHITE);
    lcd.fillRoundRect(282, 100, 32, 18, 3, lcd.color565(50, 60, 75));
    lcd.drawRoundRect(282, 100, 32, 18, 3, TFT_WHITE);
    lcd.drawRoundRect(38, 100, 240, 18, 3, TFT_LIGHTGRAY);

    lcd.fillRoundRect(6, 132, 28, 18, 3, lcd.color565(50, 60, 75));
    lcd.drawRoundRect(6, 132, 28, 18, 3, TFT_WHITE);
    lcd.fillRoundRect(282, 132, 32, 18, 3, lcd.color565(50, 60, 75));
    lcd.drawRoundRect(282, 132, 32, 18, 3, TFT_WHITE);
    lcd.drawRoundRect(38, 132, 240, 18, 3, TFT_LIGHTGRAY);

    useMonoFont(1);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("-", 20, 105);
    lcd.drawCenterString("+", 298, 105);
    lcd.drawCenterString("-", 20, 137);
    lcd.drawCenterString("+", 298, 137);

    // 4. 2 NÚT CHUYỂN CHỦ ĐỀ TĨNH (Y = 152..186)
    useVnFont();
    lcd.fillRoundRect(162, 152, 74, 34, 4, lcd.color565(45, 55, 75));
    lcd.drawRoundRect(162, 152, 74, 34, 4, TFT_WHITE);
    lcd.drawCenterString("< CHỦ ĐỀ", 199, 162);

    lcd.fillRoundRect(242, 152, 72, 34, 4, lcd.color565(45, 55, 75));
    lcd.drawRoundRect(242, 152, 72, 34, 4, TFT_WHITE);
    lcd.drawCenterString("CHỦ ĐỀ >", 278, 162);

    fftTabDirtyRedraw = false;
  }

  // Cập nhật Badge ESP-NOW
  if (badgeChanged) {
    uint16_t badgeCol = online ? lcd.color565(25, 140, 45) : lcd.color565(180, 95, 20);
    lcd.fillRoundRect(220, 3, 96, 24, 4, badgeCol);
    lcd.drawRoundRect(220, 3, 96, 24, 4, TFT_WHITE);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, badgeCol);
    lcd.drawCenterString(online ? "ESP-NOW: OK" : "CHỜ KẾT NỐI", 268, 8);
  }

  // Cập nhật Live Info Card
  if (cardChanged) {
    lcd.fillRect(10, 34, 300, 48, cardBg);
    useVnFont();

    if (online) {
      if (lastFftTelemetry.isVisualizerActive) {
        lcd.setTextColor(TFT_CYAN, cardBg);
        lcd.drawString("ĐANG NHÁY NHẠC UDP", 12, 34);
      } else {
        char thmTitle[44];
        const char* tNames[9] = {
          "F1 DASHBOARD", "LỬA (FIRE)", "MƯA (RAIN)", "SÓNG (WAVES)",
          "NYAN CAT", "BÁNH KEM 19", "GIỜ + THỜI TIẾT", "SAO BĂNG / TUYẾT", "PHÒNG NGỦ (ENV)"
        };
        snprintf(thmTitle, sizeof(thmTitle), "CHỦ ĐỀ %d: %s", lastFftTelemetry.activeTheme,
                 (lastFftTelemetry.activeTheme < 9) ? tNames[lastFftTelemetry.activeTheme] : "---");
        lcd.setTextColor(lcd.color565(255, 215, 60), cardBg);
        lcd.drawString(thmTitle, 12, 34);
      }

      const char* pName = "TỰ ĐỘNG";
      uint16_t pCol = TFT_GREEN;
      if (lastFftTelemetry.powerMode == PWR_OFF) {
        pName = "ĐANG TẮT";
        pCol = TFT_RED;
      } else if (lastFftTelemetry.powerMode == PWR_FORCE_ON) {
        pName = fftAutoEn ? "TẠM GHI ĐÈ" : "THỦ CÔNG";
        pCol = TFT_YELLOW;
      } else {
        pName = lastFftTelemetry.isMatrixOn ? "TỰ ĐỘNG" : "TỰ ĐỘNG (TẮT)";
        pCol = lastFftTelemetry.isMatrixOn ? TFT_GREEN : TFT_LIGHTGRAY;
      }
      lcd.setTextColor(pCol, cardBg);
      lcd.drawRightString(pName, 306, 34);

      lcd.setTextColor(TFT_WHITE, cardBg);
      lcd.drawString(l1, 12, 49);
      lcd.setTextColor(lcd.color565(140, 180, 220), cardBg);
      lcd.drawString(l2, 12, 64);
    } else {
      lcd.setTextColor(TFT_ORANGE, cardBg);
      lcd.drawString("Chưa nhận được Telemetry từ Bảng LED 32x16", 12, 40);
      lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      lcd.drawString("Kiểm tra nguồn & WiFi của Node LED Matrix", 12, 56);
    }
  }

  // Cập nhật Slider 1: Độ sáng LED Matrix
  if (brChanged) {
    int brPct = map(fftManualBrightness, 0, 255, 0, 100);
    char brTitle[52];
    snprintf(brTitle, sizeof(brTitle), "ĐỘ SÁNG LED: %d%% (Mức %u/255)", brPct, fftManualBrightness);
    lcd.fillRect(6, 85, 308, 14, TFT_BLACK);
    useVnFont();
    lcd.setTextColor(lcd.color565(255, 180, 40), TFT_BLACK);
    lcd.drawString(brTitle, 6, 85);

    int fillBrW = map(fftManualBrightness, 0, 255, 0, 236);
    if (fillBrW > 0) lcd.fillRect(40, 102, fillBrW, 14, lcd.color565(255, 160, 20));
    if (fillBrW < 236) lcd.fillRect(40 + fillBrW, 102, 236 - fillBrW, 14, lcd.color565(15, 15, 20));
  }

  // Cập nhật Slider 2: Tốc độ hiệu ứng
  if (spdChanged) {
    char spdTitle[52];
    snprintf(spdTitle, sizeof(spdTitle), "TỐC ĐỘ HIỆU ỨNG: %d%% (x%.2f)", fftSpeedPercent, fftSpeedPercent / 100.0f);
    lcd.fillRect(6, 118, 308, 14, TFT_BLACK);
    useVnFont();
    lcd.setTextColor(lcd.color565(60, 200, 255), TFT_BLACK);
    lcd.drawString(spdTitle, 6, 118);

    int fillSpdW = map(constrain((int)fftSpeedPercent, 10, 200), 10, 200, 0, 236);
    if (fillSpdW > 0) lcd.fillRect(40, 134, fillSpdW, 14, lcd.color565(0, 180, 240));
    if (fillSpdW < 236) lcd.fillRect(40 + fillSpdW, 134, 236 - fillSpdW, 14, lcd.color565(15, 15, 20));
  }

  // Cập nhật Nút BẬT / TẮT nguồn FFT
  if (pwrBtnChanged) {
    uint16_t pwrBtnCol = (lastFftTelemetry.isMatrixOn) ? lcd.color565(180, 45, 45) : lcd.color565(35, 140, 45);
    lcd.fillRoundRect(6, 152, 72, 34, 4, pwrBtnCol);
    lcd.drawRoundRect(6, 152, 72, 34, 4, TFT_WHITE);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, pwrBtnCol);
    lcd.drawCenterString("BẬT / TẮT", 42, 162);
  }

  // Cập nhật Nút TỰ ĐỘNG riêng của FFT (Toggle BẬT / TẮT)
  if (autoBtnChanged) {
    uint16_t autoBtnCol = fftAutoEn ? lcd.color565(22, 130, 60) : lcd.color565(135, 38, 38);
    uint16_t autoBrd    = fftAutoEn ? TFT_YELLOW : TFT_WHITE;
    lcd.fillRoundRect(84, 152, 72, 34, 4, autoBtnCol);
    lcd.drawRoundRect(84, 152, 72, 34, 4, autoBrd);
    useVnFont();
    lcd.setTextColor(TFT_WHITE, autoBtnCol);
    lcd.drawCenterString("TỰ ĐỘNG", 120, 155);
    lcd.drawCenterString(fftAutoEn ? "ĐANG BẬT" : "ĐANG TẮT", 120, 170);
  }

  // Cập nhật Lưới 8 nút chọn Theme trực tiếp (4 cột x 2 hàng, Y=190..236)
  if (themesChanged) {
    const char* themeNames[8] = {
      "0:F1", "1:LỬA", "2:MƯA", "3:SÓNG",
      "4:NYAN", "5:BÁNH", "6:BĂNG", "7:PHÒNG"
    };
    const uint16_t themeCols[8] = {
      lcd.color565(0, 140, 180),
      lcd.color565(200, 70, 20),
      lcd.color565(20, 140, 70),
      lcd.color565(20, 80, 200),
      lcd.color565(160, 40, 140),
      lcd.color565(180, 130, 20),
      lcd.color565(65, 55, 155),
      lcd.color565(15, 135, 115)
    };

    for (int t = 0; t < 8; t++) {
      int col = t % 4;
      int row = t / 4;
      int tx = 6 + col * 78;
      int ty = 190 + row * 24;
      bool sel = (online && lastFftTelemetry.activeTheme == t);
      uint16_t bg = themeCols[t];
      lcd.fillRoundRect(tx, ty, 74, 21, 4, bg);
      lcd.drawRoundRect(tx, ty, 74, 21, 4, sel ? TFT_YELLOW : TFT_WHITE);
      if (sel) {
        lcd.drawRoundRect(tx + 1, ty + 1, 72, 19, 3, TFT_YELLOW);
      }
      useVnFont();
      lcd.setTextColor(TFT_WHITE, bg);
      lcd.drawCenterString(themeNames[t], tx + 37, ty + 4);
    }
  }

  fftCache.initialized = true;
  fftCache.online = online;
  fftCache.isVis = lastFftTelemetry.isVisualizerActive;
  fftCache.activeTheme = lastFftTelemetry.activeTheme;
  fftCache.powerMode = lastFftTelemetry.powerMode;
  fftCache.isMatrixOn = lastFftTelemetry.isMatrixOn;
  fftCache.fftAuto = fftAutoEn;
  fftCache.br = fftManualBrightness;
  fftCache.spd = fftSpeedPercent;
  snprintf(fftCache.l1, sizeof(fftCache.l1), "%s", l1);
  snprintf(fftCache.l2, sizeof(fftCache.l2), "%s", l2);

  useVnFont();
  lcd.endWrite();
}

// -----------------------------------------------------------------------------
// VẼ TAB 4: CÀI ĐẶT & HỌC MÃ PHÍM REMOTE IR (2 SUB-TAB: 1. BEDLIGHT & 2. LED FFT)
// -----------------------------------------------------------------------------
inline void drawRemoteSetupTab() {
  unsigned long now = millis();
  const uint16_t topBg  = lcd.color565(18, 24, 34);
  const uint16_t cardBg = lcd.color565(12, 16, 24);

  if (editorTabDirtyRedraw) {
    lcd.startWrite();
    lcd.fillScreen(TFT_BLACK);

    // 1. TOP BAR (Y = 0..30)
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);

    // Nút [ < ]
    lcd.fillRoundRect(2, 3, 27, 24, 4, lcd.color565(35, 45, 60));
    lcd.drawRoundRect(2, 3, 27, 24, 4, TFT_WHITE);
    useVnFont();
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("<", 15, 8);

    // Sub-tab 1: [ 1. BEDLIGHT ]
    uint16_t tab1Bg = (irSubTab == 0) ? lcd.color565(25, 120, 160) : lcd.color565(35, 45, 55);
    lcd.fillRoundRect(31, 3, 83, 24, 4, tab1Bg);
    lcd.drawRoundRect(31, 3, 83, 24, 4, (irSubTab == 0) ? TFT_YELLOW : TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, tab1Bg);
    lcd.drawCenterString("1. BEDLIGHT", 72, 8);

    // Sub-tab 2: [ 2. LED FFT ]
    uint16_t tab2Bg = (irSubTab == 1) ? lcd.color565(25, 120, 160) : lcd.color565(35, 45, 55);
    lcd.fillRoundRect(116, 3, 75, 24, 4, tab2Bg);
    lcd.drawRoundRect(116, 3, 75, 24, 4, (irSubTab == 1) ? TFT_YELLOW : TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, tab2Bg);
    lcd.drawCenterString("2. LED FFT", 153, 8);

    // Nút [ XÓA ] (Xóa mã phím đang chọn về 0x00000000)
    lcd.fillRoundRect(193, 3, 41, 24, 4, lcd.color565(170, 50, 40));
    lcd.drawRoundRect(193, 3, 41, 24, 4, TFT_ORANGE);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("XÓA", 213, 8);

    // Nút [ RST ] (Khôi phục toàn bộ mặc định ban đầu)
    lcd.fillRoundRect(236, 3, 41, 24, 4, lcd.color565(130, 30, 30));
    lcd.drawRoundRect(236, 3, 41, 24, 4, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("RST", 256, 8);

    // Nút [ LƯU ] (Lưu Flash NVS - Sáng vàng nếu có thay đổi chưa lưu)
    uint16_t saveBg = irHasUnsavedChanges ? lcd.color565(180, 110, 0) : lcd.color565(25, 140, 50);
    uint16_t saveBorder = irHasUnsavedChanges ? TFT_YELLOW : TFT_GREEN;
    lcd.fillRoundRect(279, 3, 40, 24, 4, saveBg);
    lcd.drawRoundRect(279, 3, 40, 24, 4, saveBorder);
    lcd.setTextColor(irHasUnsavedChanges ? TFT_YELLOW : TFT_WHITE);
    lcd.drawCenterString("LƯU", 299, 8);

    // 2. DÒNG THÔNG BÁO / HƯỚNG DẪN (Y = 32..49)
    lcd.fillRect(0, 32, 320, 18, cardBg);
    lcd.drawFastHLine(0, 50, 320, lcd.color565(40, 50, 65));
    useVnFont();
    if (editorSaveBannerUntilMs > 0 && (int32_t)(now - editorSaveBannerUntilMs) < 0) {
      lcd.setTextColor(TFT_GREEN, cardBg);
      lcd.drawCenterString(">>> ĐÃ LƯU 30 PHÍM REMOTE VÀO FLASH! <<<", 160, 34);
    } else if (lastLearnFeedbackMs > 0 && (uint32_t)(now - lastLearnFeedbackMs) < 2200 && lastLearnedKeyIndex >= 0) {
      char fMsg[96];
      if (lastLearnedCode == 0) {
        lcd.setTextColor(TFT_ORANGE, cardBg);
        snprintf(fMsg, sizeof(fMsg), "ĐÃ XÓA [%s] VỀ 0x00000000! (Bấm [LƯU])", irKeys[lastLearnedKeyIndex].label);
      } else {
        lcd.setTextColor(TFT_YELLOW, cardBg);
        snprintf(fMsg, sizeof(fMsg), "ĐÃ HỌC [%s]: 0x%08X (Bấm [LƯU])", irKeys[lastLearnedKeyIndex].label, (unsigned int)lastLearnedCode);
      }
      lcd.drawCenterString(fMsg, 160, 34);
    } else if (irHasUnsavedChanges) {
      lcd.setTextColor(TFT_YELLOW, cardBg);
      lcd.drawCenterString("* CÓ THAY ĐỔI CHƯA LƯU! Nhớ bấm [LƯU]", 160, 34);
    } else {
      lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      if (irSubTab == 0) {
        lcd.drawCenterString("Chọn ô Bedlight (1..13) -> Bấm Remote / [XÓA]", 160, 34);
      } else {
        lcd.drawCenterString("Chọn ô LED FFT (1..17) -> Bấm Remote / [XÓA]", 160, 34);
      }
    }

    // 3. VÙNG HIỂN THỊ CÁC Ô PHÍM (Y = 52..234)
    if (irSubTab == 0) {
      // --- SUB-TAB 1: 13 PHÍM BEDLIGHT & MÀN HÌNH (3 cột x 5 hàng) ---
      for (int i = 0; i < 13; i++) {
        int col = i / 5;   // 0, 1, 2
        int row = i % 5;   // 0..4
        int bx = 4 + col * 106;
        int by = 53 + row * 36;
        int bw = 100;
        int bh = 33;

        bool isSelected = (i == selectedIrKeyIndex);
        bool isJustLearned = (i == lastLearnedKeyIndex && (now - lastLearnFeedbackMs < 1800));

        uint16_t boxBg = isJustLearned ? lcd.color565(15, 80, 35) :
                         (isSelected ? lcd.color565(20, 60, 100) : lcd.color565(22, 28, 38));
        uint16_t boxBorder = isJustLearned ? TFT_GREEN :
                             (isSelected ? TFT_YELLOW : lcd.color565(55, 65, 80));

        lcd.fillRoundRect(bx, by, bw, bh, 4, boxBg);
        lcd.drawRoundRect(bx, by, bw, bh, 4, boxBorder);
        if (isSelected || isJustLearned) {
          lcd.drawRoundRect(bx + 1, by + 1, bw - 2, bh - 2, 3, boxBorder);
        }

        // Dòng 1: Tên phím
        useVnFont();
        lcd.setTextColor(isSelected ? TFT_YELLOW : TFT_WHITE, boxBg);
        lcd.drawString(irKeys[i].label, bx + 4, by + 2);

        // Dòng 2: Mã HEX hoặc trạng thái
        char codeBuf[28];
        if (isSelected) {
          snprintf(codeBuf, sizeof(codeBuf), "[ĐANG HỌC]");
          lcd.setTextColor(TFT_CYAN, boxBg);
        } else if (irKeys[i].code != 0) {
          snprintf(codeBuf, sizeof(codeBuf), "0x%08X", (unsigned int)irKeys[i].code);
          lcd.setTextColor(lcd.color565(175, 195, 215), boxBg);
        } else {
          snprintf(codeBuf, sizeof(codeBuf), "[Chưa cài đặt]");
          lcd.setTextColor(TFT_DARKGRAY, boxBg);
        }
        lcd.drawString(codeBuf, bx + 4, by + 16);
      }
    } else {
      // --- SUB-TAB 2: 17 PHÍM LED MATRIX FFT (3 cột x 6 hàng) ---
      for (int k = 0; k < (TOTAL_IR_KEYS - 13); k++) {
        int i = 13 + k;
        int col = k / 6;   // 0, 1, 2
        int row = k % 6;   // 0..5
        int bx = 4 + col * 106;
        int by = 53 + row * 30;
        int bw = 100;
        int bh = 28;

        bool isSelected = (i == selectedIrKeyIndex);
        bool isJustLearned = (i == lastLearnedKeyIndex && (now - lastLearnFeedbackMs < 1800));

        uint16_t boxBg = isJustLearned ? lcd.color565(15, 80, 35) :
                         (isSelected ? lcd.color565(20, 60, 100) : lcd.color565(22, 28, 38));
        uint16_t boxBorder = isJustLearned ? TFT_GREEN :
                             (isSelected ? TFT_YELLOW : lcd.color565(55, 65, 80));

        lcd.fillRoundRect(bx, by, bw, bh, 4, boxBg);
        lcd.drawRoundRect(bx, by, bw, bh, 4, boxBorder);
        if (isSelected || isJustLearned) {
          lcd.drawRoundRect(bx + 1, by + 1, bw - 2, bh - 2, 3, boxBorder);
        }

        useVnFont();
        lcd.setTextColor(isSelected ? TFT_YELLOW : TFT_WHITE, boxBg);
        lcd.drawString(irKeys[i].label, bx + 4, by + 1);

        char codeBuf[28];
        if (isSelected) {
          snprintf(codeBuf, sizeof(codeBuf), "[ĐANG HỌC]");
          lcd.setTextColor(TFT_CYAN, boxBg);
        } else if (irKeys[i].code != 0) {
          snprintf(codeBuf, sizeof(codeBuf), "0x%08X", (unsigned int)irKeys[i].code);
          lcd.setTextColor(lcd.color565(175, 195, 215), boxBg);
        } else {
          snprintf(codeBuf, sizeof(codeBuf), "--");
          lcd.setTextColor(TFT_DARKGRAY, boxBg);
        }
        lcd.drawString(codeBuf, bx + 4, by + 14);
      }
    }

    editorTabDirtyRedraw = false;
    lcd.endWrite();
  }
}

inline void drawButtonEditorTab() {
  drawRemoteSetupTab();
}

// -----------------------------------------------------------------------------
// VẼ TAB 5: DỰ BÁO THỜI TIẾT TRONG NGÀY & TRONG TUẦN (BÊN TRÁI MÀN HÌNH CHÍNH)
// -----------------------------------------------------------------------------
inline void drawMiniWeatherIcon(int x, int y, uint8_t wmoCode, uint16_t bgCol, int size = 14) {
  int half = size / 2;
  int cx = x + half;
  int cy = y + half;
  uint16_t cloudCol = lcd.color565(195, 210, 225);

  if (wmoCode == 0) {
    uint16_t sunCol = lcd.color565(255, 210, 40);
    int r = max(2, size / 4);
    lcd.fillCircle(cx, cy, r, sunCol);
    lcd.drawFastHLine(cx - half + 1, cy, size - 2, sunCol);
    lcd.drawFastVLine(cx, cy - half + 1, size - 2, sunCol);
  } else if (wmoCode <= 3) {
    int r = max(2, size / 4);
    lcd.fillCircle(cx - r / 2, cy, r, cloudCol);
    lcd.fillCircle(cx + r / 2, cy - 1, r, cloudCol);
    lcd.fillRect(cx - r, cy, r * 2, r + 1, cloudCol);
  } else if (wmoCode <= 48) {
    for (int i = 0; i < 3; i++) {
      lcd.drawFastHLine(x + 1, y + 2 + i * max(2, size / 4), size - 2, cloudCol);
    }
  } else if (wmoCode <= 82) {
    int r = max(2, size / 4);
    lcd.fillCircle(cx - r / 2, cy - 2, r, cloudCol);
    lcd.fillCircle(cx + r / 2, cy - 3, r, cloudCol);
    lcd.fillRect(cx - r, cy - 2, r * 2, r, cloudCol);
    uint16_t dropCol = lcd.color565(75, 190, 255);
    lcd.drawLine(cx - r, cy + 2, cx - r - 1, cy + half - 1, dropCol);
    lcd.drawLine(cx,     cy + 2, cx - 1,     cy + half - 1, dropCol);
    lcd.drawLine(cx + r, cy + 2, cx + r - 1, cy + half - 1, dropCol);
  } else {
    int r = max(2, size / 4);
    uint16_t darkCloud = lcd.color565(145, 160, 180);
    lcd.fillCircle(cx - r / 2, cy - 2, r, darkCloud);
    lcd.fillCircle(cx + r / 2, cy - 3, r, darkCloud);
    lcd.fillRect(cx - r, cy - 2, r * 2, r, darkCloud);
    lcd.drawLine(cx + 1, cy + 1, cx - 2, cy + 4, TFT_YELLOW);
    lcd.drawLine(cx - 2, cy + 4, cx + 1, cy + 4, TFT_YELLOW);
    lcd.drawLine(cx + 1, cy + 4, cx - 1, cy + half, TFT_YELLOW);
  }
  (void)bgCol;
}

inline const char* getShortWeatherText(uint8_t wmoCode) {
  if (wmoCode == 0)       return "Nắng";
  if (wmoCode <= 3)       return "Có mây";
  if (wmoCode <= 48)      return "Sương";
  if (wmoCode <= 57)      return "Mưa nhẹ";
  if (wmoCode <= 82)      return "Có mưa";
  return "Giông";
}

inline void drawWeatherForecastTab(const WeatherInfo& w, const String& locName, bool isHome, int viewIdx, int totalLocs) {
  if (!weatherTabDirtyRedraw &&
      (w.lastUpdate == lastWeatherTabDrawUpdateMs) &&
      (viewIdx == lastWeatherTabViewIndex) &&
      (totalLocs == lastWeatherTabTotal) &&
      (locName == lastWeatherTabTitle)) {
    return;
  }

  const uint16_t topBg  = lcd.color565(14, 20, 32);
  const uint16_t cardBg = lcd.color565(18, 22, 28);
  const uint16_t border = lcd.color565(55, 68, 85);

  lcd.startWrite();
  lcd.fillScreen(TFT_BLACK);

  // 1. TOP BAR (Y = 0..26)
  lcd.fillRect(0, 0, 320, 26, topBg);
  lcd.drawFastHLine(0, 26, 320, TFT_CYAN);
  useVnFont();

  auto clampTitleWidth = [&](String s, int maxPx) {
    bool trunc = false;
    while (lcd.textWidth(s.c_str()) > maxPx && s.length() > 4) {
      int cut = s.length() - 1;
      while (cut > 0 && (((uint8_t)s[cut] & 0xC0) == 0x80)) cut--;
      if (cut <= 0) break;
      s.remove(cut);
      trunc = true;
    }
    if (trunc) s += "..";
    return s;
  };

  if (totalLocs > 1) {
    uint16_t navBg = lcd.color565(30, 48, 72);
    lcd.fillRoundRect(3, 3, 22, 20, 4, navBg);
    lcd.drawRoundRect(3, 3, 22, 20, 4, TFT_CYAN);
    lcd.setTextColor(TFT_WHITE, navBg);
    lcd.drawCenterString("<", 14, 6);

    String prefix = String(viewIdx + 1) + "/" + String(totalLocs) + (isHome ? " NHÀ: " : " ");
    String title = clampTitleWidth(prefix + (locName.length() > 0 ? locName : String("Ở nhà")), 128);
    lcd.setTextColor(isHome ? TFT_CYAN : TFT_YELLOW, topBg);
    lcd.drawString(title.c_str(), 28, 6);

    lcd.fillRoundRect(165, 3, 22, 20, 4, navBg);
    lcd.drawRoundRect(165, 3, 22, 20, 4, TFT_CYAN);
    lcd.setTextColor(TFT_WHITE, navBg);
    lcd.drawCenterString(">", 176, 6);

    uint16_t refBg = weatherRefreshingBadge ? lcd.color565(150, 95, 20) : lcd.color565(35, 55, 75);
    lcd.fillRoundRect(190, 3, 58, 20, 4, refBg);
    lcd.drawRoundRect(190, 3, 58, 20, 4, weatherRefreshingBadge ? TFT_YELLOW : TFT_LIGHTGRAY);
    lcd.setTextColor(TFT_WHITE, refBg);
    lcd.drawCenterString(weatherRefreshingBadge ? "ĐANG TẢI" : "LÀM MỚI", 219, 6);
  } else {
    String title = clampTitleWidth((locName.length() > 0) ? (String("NHÀ: ") + locName) : String("THỜI TIẾT Ở NHÀ"), 170);
    lcd.setTextColor(TFT_CYAN, topBg);
    lcd.drawString(title.c_str(), 6, 6);

    // Nút [ LÀM MỚI ] (X = 188..248)
    uint16_t refBg = weatherRefreshingBadge ? lcd.color565(150, 95, 20) : lcd.color565(35, 55, 75);
    lcd.fillRoundRect(188, 3, 60, 20, 4, refBg);
    lcd.drawRoundRect(188, 3, 60, 20, 4, weatherRefreshingBadge ? TFT_YELLOW : TFT_LIGHTGRAY);
    lcd.setTextColor(TFT_WHITE, refBg);
    lcd.drawCenterString(weatherRefreshingBadge ? "ĐANG TẢI" : "LÀM MỚI", 218, 6);
  }

  // Nút [ CHÍNH > ] ở bên phải để quay về Dashboard
  uint16_t backBg = lcd.color565(35, 85, 140);
  lcd.fillRoundRect(252, 3, 64, 20, 4, backBg);
  lcd.drawRoundRect(252, 3, 64, 20, 4, TFT_CYAN);
  lcd.setTextColor(TFT_WHITE, backBg);
  lcd.drawCenterString("CHÍNH >", 284, 6);

  // 2. KHUNG 1: DỰ BÁO TRONG NGÀY (Y = 29..103, H = 74)
  lcd.fillRoundRect(4, 29, 312, 74, 5, cardBg);
  lcd.drawRoundRect(4, 29, 312, 74, 5, border);
  lcd.setTextColor(TFT_YELLOW, cardBg);
  lcd.drawString("TRONG NGÀY (3H)", 10, 30);

  char curBuf[44];
  if (w.valid) {
    snprintf(curBuf, sizeof(curBuf), "Hiện tại: %.1f°C | %d%%", w.temp, w.humidity);
    lcd.setTextColor(TFT_CYAN, cardBg);
  } else {
    snprintf(curBuf, sizeof(curBuf), "Đang cập nhật...");
    lcd.setTextColor(TFT_ORANGE, cardBg);
  }
  lcd.drawRightString(curBuf, 310, 30);
  lcd.drawFastHLine(8, 44, 304, lcd.color565(35, 45, 60));

  if (w.valid && w.hourlyCount > 0) {
    int cnt = min((int)w.hourlyCount, 6);
    for (int i = 0; i < cnt; i++) {
      const HourlyForecastItem& item = w.hourly[i];
      int cx = 10 + i * 50 + 25;

      char hStr[16];
      if (i == 0) {
        snprintf(hStr, sizeof(hStr), "Bây giờ");
        lcd.setTextColor(TFT_CYAN, cardBg);
      } else {
        snprintf(hStr, sizeof(hStr), "%02dh", item.hour);
        lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      }
      lcd.drawCenterString(hStr, cx, 45);

      drawMiniWeatherIcon(cx - 7, 58, item.weatherCode, cardBg, 14);

      char tStr[12];
      snprintf(tStr, sizeof(tStr), "%d°C", (int)item.tempC);
      lcd.setTextColor(TFT_WHITE, cardBg);
      lcd.drawCenterString(tStr, cx, 74);

      char rStr[8];
      snprintf(rStr, sizeof(rStr), "%u%%", item.rainProb);
      lcd.setTextColor(item.rainProb >= 30 ? lcd.color565(85, 200, 255) : TFT_DARKGRAY, cardBg);
      lcd.drawCenterString(rStr, cx, 88);

      if (i < cnt - 1) {
        lcd.drawFastVLine(10 + (i + 1) * 50, 48, 50, lcd.color565(30, 38, 50));
      }
    }
  } else {
    lcd.setTextColor(TFT_DARKGRAY, cardBg);
    lcd.drawCenterString("Chưa có dữ liệu dự báo theo giờ", 160, 66);
  }

  // 3. KHUNG 2: DỰ BÁO TRONG TUẦN 7 NGÀY (Y = 107..237, H = 130)
  lcd.fillRoundRect(4, 107, 312, 130, 5, cardBg);
  lcd.drawRoundRect(4, 107, 312, 130, 5, border);
  lcd.setTextColor(TFT_YELLOW, cardBg);
  lcd.drawString("TRONG TUẦN (7 NGÀY)", 10, 108);
  lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
  lcd.drawRightString("MƯA    THẤP - CAO", 310, 108);
  lcd.drawFastHLine(8, 122, 304, lcd.color565(35, 45, 60));

  if (w.valid && w.dailyCount > 0) {
    int cnt = min((int)w.dailyCount, 7);
    int weekMin = w.daily[0].tempMin;
    int weekMax = w.daily[0].tempMax;
    for (int d = 1; d < cnt; d++) {
      if (w.daily[d].tempMin < weekMin) weekMin = w.daily[d].tempMin;
      if (w.daily[d].tempMax > weekMax) weekMax = w.daily[d].tempMax;
    }
    int span = max(1, weekMax - weekMin);

    static const char* dowNames[7] = {"CN", "T2", "T3", "T4", "T5", "T6", "T7"};
    const int barX = 216;
    const int barW = 60;

    for (int d = 0; d < cnt; d++) {
      const DailyForecastItem& item = w.daily[d];
      int ry = 124 + d * 16;
      uint16_t rowBg = (d % 2 == 0) ? lcd.color565(22, 28, 38) : cardBg;
      lcd.fillRect(7, ry, 306, 15, rowBg);

      char dayLabel[18];
      uint16_t dayCol;
      if (d == 0) {
        snprintf(dayLabel, sizeof(dayLabel), "H.Nay %02d/%02d", item.day, item.month);
        dayCol = TFT_CYAN;
      } else {
        const char* dn = (item.dow < 7) ? dowNames[item.dow] : "--";
        snprintf(dayLabel, sizeof(dayLabel), "%s %02d/%02d", dn, item.day, item.month);
        dayCol = (item.dow == 0) ? TFT_ORANGE : TFT_WHITE;
      }
      lcd.setTextColor(dayCol, rowBg);
      lcd.drawString(dayLabel, 10, ry + 1);

      drawMiniWeatherIcon(86, ry + 1, item.weatherCode, rowBg, 12);

      lcd.setTextColor(TFT_LIGHTGRAY, rowBg);
      lcd.drawString(getShortWeatherText(item.weatherCode), 104, ry + 1);

      char rStr[8];
      snprintf(rStr, sizeof(rStr), "%u%%", item.rainProb);
      lcd.setTextColor(item.rainProb >= 40 ? lcd.color565(85, 200, 255) : TFT_DARKGRAY, rowBg);
      lcd.drawRightString(rStr, 184, ry + 1);

      char minStr[8], maxStr[10];
      snprintf(minStr, sizeof(minStr), "%d", (int)item.tempMin);
      snprintf(maxStr, sizeof(maxStr), "%d°C", (int)item.tempMax);
      lcd.setTextColor(lcd.color565(130, 200, 255), rowBg);
      lcd.drawRightString(minStr, 211, ry + 1);

      // Thanh dải nhiệt độ Min -> Max trong tuần
      lcd.fillRoundRect(barX, ry + 5, barW, 5, 2, lcd.color565(35, 42, 55));
      int xStart = barX + ((int)(item.tempMin - weekMin) * barW) / span;
      int xEnd   = barX + ((int)(item.tempMax - weekMin) * barW) / span;
      int segW   = max(4, xEnd - xStart);
      if (xStart + segW > barX + barW) xStart = barX + barW - segW;
      lcd.fillRoundRect(xStart, ry + 5, segW, 5, 2, lcd.color565(255, 165, 40));

      lcd.setTextColor(lcd.color565(255, 195, 75), rowBg);
      lcd.drawRightString(maxStr, 310, ry + 1);
    }
  } else {
    lcd.setTextColor(TFT_DARKGRAY, cardBg);
    lcd.drawCenterString("Đang chờ dữ liệu dự báo tuần...", 160, 166);
  }

  weatherTabDirtyRedraw = false;
  lastWeatherTabDrawUpdateMs = w.lastUpdate;
  lastWeatherTabViewIndex = viewIdx;
  lastWeatherTabTotal = totalLocs;
  lastWeatherTabTitle = locName;
  lcd.endWrite();
}

// -----------------------------------------------------------------------------
// VẼ TAB 6: GIÁM SÁT SỨC KHỎE, NGUỒN & NHẬT KÝ SỰ CỐ 2 ESP32 (ZERO-FLICKER)
// -----------------------------------------------------------------------------
inline void drawHealthMonitorTab() {
  const uint16_t topBg  = lcd.color565(14, 20, 32);
  const uint16_t cardBg = lcd.color565(18, 22, 28);
  const uint16_t border = lcd.color565(60, 70, 85);

  static LGFX_Sprite rowSpr(&lcd);
  static bool sprReady = false;
  if (!sprReady) {
    rowSpr.setColorDepth(16);
    sprReady = rowSpr.createSprite(304, 15);
  }

  static char prevBed[5][44] = {};
  static uint16_t prevBedCol[5] = {};
  static char prevFftTitle[28] = {};
  static uint16_t prevFftTitleCol = 0;
  static char prevFft[5][44] = {};
  static uint16_t prevFftCol[5] = {};
  static char prevLog[5][72] = {};
  static uint16_t prevLogCol[5] = {};

  bool full = healthTabDirtyRedraw;
  healthTabDirtyRedraw = false;
  healthTabDataDirty = false;

  auto drawRowFast = [&](int x, int y, int w, const char* txt, uint16_t col, char* cacheTxt, size_t cacheSz, uint16_t& cacheCol) {
    if (!full && cacheCol == col && strcmp(cacheTxt, txt) == 0) return;
    strlcpy(cacheTxt, txt, cacheSz);
    cacheCol = col;
    if (sprReady) {
      rowSpr.fillSprite(cardBg);
      if (vnFontReady) {
        rowSpr.setFont(&vnFont);
        rowSpr.setTextSize(1);
      } else {
        rowSpr.setFont(&lgfx::fonts::Font0);
        rowSpr.setTextSize(1);
      }
      rowSpr.setTextColor(col, cardBg);
      rowSpr.drawString(txt, 0, 0);
      lcd.setClipRect(x, y, w, 15);
      rowSpr.pushSprite(x, y);
      lcd.waitDMA();
      lcd.clearClipRect();
    } else {
      lcd.fillRect(x, y, w, 15, cardBg);
      useVnFont();
      lcd.setTextColor(col, cardBg);
      lcd.drawString(txt, x, y);
    }
  };

  lcd.startWrite();
  if (full) {
    memset(prevBed, 0, sizeof(prevBed));
    memset(prevBedCol, 0, sizeof(prevBedCol));
    memset(prevFftTitle, 0, sizeof(prevFftTitle));
    prevFftTitleCol = 0;
    memset(prevFft, 0, sizeof(prevFft));
    memset(prevFftCol, 0, sizeof(prevFftCol));
    memset(prevLog, 0, sizeof(prevLog));
    memset(prevLogCol, 0, sizeof(prevLogCol));

    lcd.fillScreen(TFT_BLACK);
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);

    lcd.fillRoundRect(4, 3, 62, 24, 4, lcd.color565(35, 85, 140));
    lcd.drawRoundRect(4, 3, 62, 24, 4, TFT_CYAN);
    useVnFont();
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("< CHÍNH", 35, 8);

    lcd.setTextColor(TFT_CYAN);
    lcd.drawCenterString("GIÁM SÁT 2 ESP32", 158, 8);

    lcd.fillRoundRect(250, 3, 66, 24, 4, lcd.color565(135, 38, 38));
    lcd.drawRoundRect(250, 3, 66, 24, 4, TFT_ORANGE);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("XÓA LOG", 283, 8);

    lcd.fillRoundRect(4, 34, 154, 96, 5, cardBg);
    lcd.drawRoundRect(4, 34, 154, 96, 5, border);
    lcd.fillRoundRect(162, 34, 154, 96, 5, cardBg);
    lcd.drawRoundRect(162, 34, 154, 96, 5, border);
    lcd.fillRoundRect(4, 134, 312, 102, 5, cardBg);
    lcd.drawRoundRect(4, 134, 312, 102, 5, border);

    // Tiêu đề tĩnh chỉ vẽ 1 lần
    lcd.setTextColor(TFT_CYAN, cardBg);
    lcd.drawString("1. BEDLIGHT (CHÍNH)", 10, 38);
    lcd.setTextColor(TFT_YELLOW, cardBg);
    lcd.drawString("NHẬT KÝ SỰ CỐ / REBOOT (2 ESP32):", 10, 138);
  }

  // --- CARD TRÁI: BEDLIGHT (cập nhật từng dòng không xóa nền) ---
  char bBuf[44];
  bool bedCrash = isCrashResetCode(bedResetReason);
  snprintf(bBuf, sizeof(bBuf), "Boot #%lu | %s", (unsigned long)bedBootCount, getResetReasonName(bedResetReason));
  drawRowFast(10, 53, 144, bBuf, bedCrash ? TFT_RED : TFT_GREEN, prevBed[0], sizeof(prevBed[0]), prevBedCol[0]);

  uint32_t bedUp = (uint32_t)(millis() / 1000UL);
  snprintf(bBuf, sizeof(bBuf), "Up: %lug%lup | %.1fC", (unsigned long)(bedUp / 3600), (unsigned long)((bedUp % 3600) / 60), temperatureRead());
  drawRowFast(10, 68, 144, bBuf, TFT_WHITE, prevBed[1], sizeof(prevBed[1]), prevBedCol[1]);

  snprintf(bBuf, sizeof(bBuf), "RAM: %u/%u KB", (unsigned int)(ESP.getFreeHeap() / 1024U), (unsigned int)(ESP.getMinFreeHeap() / 1024U));
  drawRowFast(10, 83, 144, bBuf, lcd.color565(175, 200, 225), prevBed[2], sizeof(prevBed[2]), prevBedCol[2]);

  snprintf(bBuf, sizeof(bBuf), "WF:%ddBm | Drop:%u/%u", WiFi.RSSI(), bedWifiDrops, bedFbFails);
  drawRowFast(10, 98, 144, bBuf, lcd.color565(140, 165, 190), prevBed[3], sizeof(prevBed[3]), prevBedCol[3]);

  snprintf(bBuf, sizeof(bBuf), "ESP-NOW Err: %u | SD:%s", bedEspNowFails, sdCardMounted ? "OK" : "NO");
  drawRowFast(10, 113, 144, bBuf, sdCardMounted ? TFT_GREEN : TFT_ORANGE, prevBed[4], sizeof(prevBed[4]), prevBedCol[4]);

  // --- CARD PHẢI: FFT MATRIX ---
  unsigned long nowMs = millis();
  bool fftOn = fftHealthOnline && lastFftHealthMs > 0 &&
               (int32_t)(nowMs - lastFftHealthMs) < (int32_t)ESPNOW_HEALTH_TIMEOUT_MS;
  drawRowFast(168, 38, 144, fftOn ? "2. FFT 32x16 [ONLINE]" : "2. FFT 32x16 [CHỜ]",
              fftOn ? TFT_GREEN : TFT_ORANGE, prevFftTitle, sizeof(prevFftTitle), prevFftTitleCol);

  if (lastFftHealth.bootCount > 0) {
    bool fftCrash = isCrashResetCode(lastFftHealth.resetReason);
    snprintf(bBuf, sizeof(bBuf), "Boot #%lu | %s", (unsigned long)lastFftHealth.bootCount, getResetReasonName(lastFftHealth.resetReason));
    drawRowFast(168, 53, 144, bBuf, fftCrash ? TFT_RED : TFT_GREEN, prevFft[0], sizeof(prevFft[0]), prevFftCol[0]);

    snprintf(bBuf, sizeof(bBuf), "Up:%lug%lup | %.1fC", (unsigned long)(lastFftHealth.uptimeSec / 3600), (unsigned long)((lastFftHealth.uptimeSec % 3600) / 60), lastFftHealth.chipTempX10 / 10.0f);
    drawRowFast(168, 68, 144, bBuf, TFT_WHITE, prevFft[1], sizeof(prevFft[1]), prevFftCol[1]);

    snprintf(bBuf, sizeof(bBuf), "RAM: %u/%u KB", lastFftHealth.freeHeapKb, lastFftHealth.minFreeHeapKb);
    drawRowFast(168, 83, 144, bBuf, lcd.color565(175, 200, 225), prevFft[2], sizeof(prevFft[2]), prevFftCol[2]);

    snprintf(bBuf, sizeof(bBuf), "LED:%umA (%u%%) %ums", lastFftHealth.estCurrentMa, lastFftHealth.powerScalePct, lastFftHealth.maxFrameMs);
    drawRowFast(168, 98, 144, bBuf, (lastFftHealth.powerScalePct < 90) ? TFT_YELLOW : TFT_CYAN, prevFft[3], sizeof(prevFft[3]), prevFftCol[3]);

    if (fftEnvOnline && (int32_t)(nowMs - lastFftEnvMs) < (int32_t)ESPNOW_ENV_TIMEOUT_MS) {
      snprintf(bBuf, sizeof(bBuf), "SHT:%s SCD:%s RTC:%s",
               (lastFftEnv.sensorFlags & ENV_FLAG_SHT45_OK) ? "OK" : "--",
               (lastFftEnv.sensorFlags & ENV_FLAG_SCD40_OK) ? "OK" : "--",
               (lastFftEnv.sensorFlags & ENV_FLAG_DS3231_OK) ? ((lastFftEnv.sensorFlags & ENV_FLAG_RTC_VALID) ? "OK" : "0") : "--");
      bool allSensOk = (lastFftEnv.sensorFlags & ENV_FLAG_SHT45_OK) &&
                       (lastFftEnv.sensorFlags & ENV_FLAG_SCD40_OK) &&
                       (lastFftEnv.sensorFlags & ENV_FLAG_RTC_VALID);
      drawRowFast(168, 113, 144, bBuf, allSensOk ? TFT_GREEN : TFT_YELLOW, prevFft[4], sizeof(prevFft[4]), prevFftCol[4]);
    } else {
      snprintf(bBuf, sizeof(bBuf), "Drop WF:%u NOW:%u I2C:%u", lastFftHealth.wifiDrops, lastFftHealth.espNowFails, lastFftHealth.i2cRecoveries);
      drawRowFast(168, 113, 144, bBuf, lcd.color565(140, 165, 190), prevFft[4], sizeof(prevFft[4]), prevFftCol[4]);
    }
  } else {
    drawRowFast(168, 53, 144, "", cardBg, prevFft[0], sizeof(prevFft[0]), prevFftCol[0]);
    drawRowFast(168, 68, 144, "Chưa nhận gói Health FFT", TFT_DARKGRAY, prevFft[1], sizeof(prevFft[1]), prevFftCol[1]);
    drawRowFast(168, 83, 144, "", cardBg, prevFft[2], sizeof(prevFft[2]), prevFftCol[2]);
    drawRowFast(168, 98, 144, "", cardBg, prevFft[3], sizeof(prevFft[3]), prevFftCol[3]);
    drawRowFast(168, 113, 144, "", cardBg, prevFft[4], sizeof(prevFft[4]), prevFftCol[4]);
  }

  // --- KHUNG DƯỚI: 5 DÒNG NHẬT KÝ SỰ KIỆN MỚI NHẤT ---
  HealthLogEntry snap[5] = {};
  int nShow = 0;
  auto grabRecent = [&]() {
    int total = healthLogCount;
    nShow = min(5, total);
    for (int i = 0; i < nShow; i++) {
      int idx = (healthLogHead - 1 - i + HEALTH_LOG_CAP) % HEALTH_LOG_CAP;
      snap[i] = healthLogBuf[idx];
    }
  };
  if (healthMutex && xSemaphoreTake(healthMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    grabRecent();
    xSemaphoreGive(healthMutex);
  } else {
    grabRecent();
  }

  for (int i = 0; i < 5; i++) {
    int ly = 154 + i * 16;
    if (nShow == 0) {
      if (i == 0) {
        drawRowFast(10, ly, 300, "Chưa có sự cố nào được ghi nhận.", TFT_DARKGRAY, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
      } else {
        drawRowFast(10, ly, 300, "", cardBg, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
      }
    } else if (i < nShow) {
      uint16_t col = (strcmp(snap[i].lvl, "CRIT") == 0) ? TFT_RED
                   : ((strcmp(snap[i].lvl, "WARN") == 0) ? TFT_YELLOW : lcd.color565(175, 200, 220));
      char line[72];
      snprintf(line, sizeof(line), "%s [%s] %.36s", snap[i].ts, snap[i].dev, snap[i].msg);
      drawRowFast(10, ly, 300, line, col, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
    } else {
      drawRowFast(10, ly, 300, "", cardBg, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
    }
  }

  lcd.endWrite();
}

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
  ACT_CFG_SUBTAB_AUTO     = 24, // Sub-tab Tự động Quạt (SHT45 + SCD40)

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

inline TouchAction checkTouchAction(uint16_t x, uint16_t y, int* outParam = nullptr) {
  if (currentTab == 0) {
    // Top Bar (Y <= 32)
    if (y <= 32) {
      if (x <= 176) return ACT_OPEN_HEALTH_TAB;
      if (x >= 180 && x <= 226) return ACT_OPEN_BUTTON_EDITOR;
      if (x >= 230 && x <= 280) return ACT_OPEN_SETTINGS;
      if (x >= 284 && x <= 318) return ACT_HARD_RESET;
    }
    // Chạm vào thẻ Thời tiết bên phải để mở nhanh Tab 5
    if (x >= 180 && x <= 316 && y >= 36 && y <= 130) {
      return ACT_OPEN_WEATHER_TAB;
    }
    // Thanh kéo độ sáng đèn trên Tab 0
    if (y >= 52 && y <= 84 && x >= 10 && x <= 172) {
      if (outParam) {
        int br = map(constrain((int)x, 14, 166), 14, 166, 0, MAX_BRIGHTNESS);
        *outParam = br;
      }
      return ACT_SLIDER_BRIGHTNESS;
    }
    // Nút bật/tắt Tự động (Đèn ngủ + LED FFT) trên Card Trái
    if (x >= 8 && x <= 174 && y >= 100 && y <= 125) {
      return ACT_TOGGLE_AUTO_MODE;
    }
    // Nút Eject / Đọc SD
    if (x >= 184 && x <= 310 && y >= 136 && y <= 164) {
      return ACT_TOGGLE_SD_EJECT;
    }
    // 5 Ô Nút Bấm nhanh ở đáy (Y >= 170 && Y <= 238)
    if (y >= 170 && y <= 238) {
      if (x >= 4   && x <= 78)  { if (outParam) *outParam = 0; return ACT_EXECUTE_DASH_SLOT; }
      if (x >= 80  && x <= 154) { if (outParam) *outParam = 1; return ACT_EXECUTE_DASH_SLOT; }
      if (x >= 156 && x <= 230) { if (outParam) *outParam = 2; return ACT_EXECUTE_DASH_SLOT; }
      if (x >= 232 && x <= 274) { if (outParam) *outParam = 3; return ACT_EXECUTE_DASH_SLOT; }
      if (x >= 276 && x <= 318) { if (outParam) *outParam = 4; return ACT_EXECUTE_DASH_SLOT; }
    }
  } else if (currentTab == 1) {
    // TAB 1: CÀI ĐẶT (3 SUB-TAB: ĐÈN, FFT, TỰ ĐỘNG)
    if (y <= 32) {
      if (x >= 2 && x <= 71) return ACT_CFG_SUBTAB_BEDLIGHT;
      if (x >= 72 && x <= 134) return ACT_CFG_SUBTAB_FFT;
      if (x >= 135 && x <= 215) return ACT_CFG_SUBTAB_AUTO;
    }
    if (y >= 34 && y <= 170) {
      int row = (y - 35) / 27;
      if (row >= 0 && row < 5) {
        if (outParam) *outParam = row;
        return ACT_CFG_SELECT_ROW;
      }
    }
    if (y >= 172 && y <= 238) {
      if (x >= 4   && x <= 63)  return ACT_CFG_MINUS;
      if (x >= 65  && x <= 123) return ACT_CFG_PLUS;
      if (x >= 125 && x <= 203) return ACT_CFG_SAVE;
      if (x >= 205 && x <= 261) return ACT_CFG_DEFAULTS;
      if (x >= 263 && x <= 318) return ACT_CFG_BACK;
    }
  } else if (currentTab == 2) {
    // TAB 2: GIF SCREENSAVER
    if (y <= 36) {
      if (x <= 110) return ACT_GIF_TOGGLE_HUD;
      if (x >= 210) return ACT_GIF_TOGGLE_PIN;
    }
    return ACT_GIF_NEXT;
  } else if (currentTab == 3) {
    // TAB 3: ĐIỀU KHIỂN LED MATRIX FFT
    if (y <= 32) {
      if (x <= 70) return ACT_FFT_BACK;
    }
    // Slider 1: Độ sáng LED (Y = 94..120)
    if (y >= 94 && y <= 120) {
      if (x <= 36) return ACT_FFT_BTN_BR_MINUS;
      if (x >= 280) return ACT_FFT_BTN_BR_PLUS;
      if (outParam) {
        *outParam = map(constrain((int)x, 40, 276), 40, 276, 10, 255);
      }
      return ACT_FFT_SLIDER_BRIGHTNESS;
    }
    // Slider 2: Tốc độ hiệu ứng (Y = 124..150)
    if (y >= 124 && y <= 150) {
      if (x <= 36) return ACT_FFT_BTN_SPD_MINUS;
      if (x >= 280) return ACT_FFT_BTN_SPD_PLUS;
      if (outParam) {
        *outParam = map(constrain((int)x, 40, 276), 40, 276, 10, 200);
      }
      return ACT_FFT_SLIDER_SPEED;
    }
    // Hàng 4 nút nguồn & theme (Y = 152..188)
    if (y >= 152 && y <= 188) {
      if (x >= 4   && x <= 80)  return ACT_FFT_POWER_TOGGLE;
      if (x >= 82  && x <= 158) return ACT_FFT_AUTO_SYNC;
      if (x >= 160 && x <= 238) return ACT_FFT_THEME_PREV;
      if (x >= 240 && x <= 318) return ACT_FFT_THEME_NEXT;
    }
    // Lưới 8 nút chọn Theme trực tiếp (4 cột x 2 hàng, Y = 190..238)
    if (y >= 190 && y <= 238) {
      int row = (y < 213) ? 0 : 1;
      int col = ((int)x - 6) / 78;
      if (col >= 0 && col < 4) {
        int thm = row * 4 + col;
        if (thm >= 0 && thm < FFT_THEME_COUNT) {
          if (outParam) *outParam = thm;
          return ACT_FFT_SELECT_THEME;
        }
      }
    }
  } else if (currentTab == 4) {
    // TAB 4: CÀI ĐẶT PHÍM REMOTE IR (2 SUB-TAB: BEDLIGHT & LED FFT)
    if (y <= 30) {
      if (x <= 30) return ACT_IR_BACK;
      if (x >= 31 && x <= 113) return ACT_IR_SUBTAB_BEDLIGHT;
      if (x >= 115 && x <= 190) return ACT_IR_SUBTAB_FFT;
      if (x >= 192 && x <= 233) return ACT_IR_CLEAR_KEY;
      if (x >= 235 && x <= 276) return ACT_IR_RESET;
      if (x >= 278) return ACT_IR_SAVE;
    }
    // Lưới các ô phím (Y = 52..234)
    if (y >= 52 && y <= 234) {
      if (irSubTab == 0) {
        // Sub-tab 0: 13 phím Bedlight & Màn hình (3 cột x 5 hàng)
        int row = (y - 53) / 36;
        if (row >= 0 && row < 5) {
          int col = (x - 4) / 106;
          if (col >= 0 && col < 3) {
            int idx = col * 5 + row;
            if (idx >= 0 && idx < 13) {
              if (outParam) *outParam = idx;
              return ACT_IR_SELECT_KEY;
            }
          }
        }
      } else {
        // Sub-tab 1: 17 phím LED Matrix FFT (3 cột x 6 hàng)
        int row = (y - 53) / 30;
        if (row >= 0 && row < 6) {
          int col = (x - 4) / 106;
          if (col >= 0 && col < 3) {
            int idx = 13 + col * 6 + row;
            if (idx >= 13 && idx < TOTAL_IR_KEYS) {
              if (outParam) *outParam = idx;
              return ACT_IR_SELECT_KEY;
            }
          }
        }
      }
    }
  } else if (currentTab == 5) {
    // TAB 5: DỰ BÁO THỜI TIẾT TRONG NGÀY & TRONG TUẦN
    if (y <= 28) {
      if (x >= 250) return ACT_WEATHER_BACK;
      if (x >= 189 && x < 250) return ACT_WEATHER_REFRESH;
      if (favLocCount > 0) {
        if (x < 30) return ACT_WEATHER_LOC_PREV;
        return ACT_WEATHER_LOC_NEXT;
      }
    }
  } else if (currentTab == 6) {
    // TAB 6: GIÁM SÁT 2 ESP32 & LOG SỰ CỐ
    if (y <= 32) {
      if (x <= 70) return ACT_HEALTH_BACK;
      if (x >= 246) return ACT_HEALTH_CLEAR;
    }
  }
  return ACT_NONE;
}

#endif