#ifndef DISPLAY_DRIVER_H
#define DISPLAY_DRIVER_H

#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include <Wire.h>
#include <cstring>
#include "Config.h"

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
// --- 2. QUẢN LÝ ĐÈN NỀN BẰNG LEDC KÊNH 6 ĐỘC LẬP ---
// =============================================================================
#define LCD_BL_CHANNEL 6

inline void initBacklight() {
  ledcSetup(LCD_BL_CHANNEL, 5000, 8);
  ledcAttachPin(LCD_BL_PIN, LCD_BL_CHANNEL);
  ledcWrite(LCD_BL_CHANNEL, 0);
}

inline void setBacklight(uint8_t brightness) {
  ledcWrite(LCD_BL_CHANNEL, brightness);
}

// =============================================================================
// --- 3. CẤU HÌNH CẢM ỨNG ĐIỆN DUNG FT6336G (I2C) ---
// =============================================================================
#define FT6336_ADDR   0x38
#define CTP_SDA       16
#define CTP_SCL       15
#define CTP_RST       18
#define CTP_INT       17

extern unsigned long lastTouchOrActivity;
extern bool screenDimmed;
extern bool touchAvailable;

inline void wakeScreen() {
  lastTouchOrActivity = millis();
  if (screenDimmed) {
    setBacklight(LCD_BRIGHT_ACTIVE);
    screenDimmed = false;
  }
}

inline void initDisplayAndTouch() {
  initBacklight();

  lcd.init();
  lcd.setRotation(1); // Landscape (320 x 240)
  lcd.fillScreen(TFT_BLACK);
  setBacklight(LCD_BRIGHT_ACTIVE);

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
  if (!touchAvailable) return false;
  if (digitalRead(CTP_INT) == HIGH) return false;

  uint8_t d[5];
  Wire.beginTransmission(FT6336_ADDR);
  Wire.write(0x02);
  if (Wire.endTransmission(false) != 0) return false;

  Wire.requestFrom((uint8_t)FT6336_ADDR, (uint8_t)5);
  for (int i = 0; i < 5; i++) {
    d[i] = Wire.available() ? Wire.read() : 0;
  }

  if ((d[0] & 0x0F) == 0) return false;

  uint16_t rx = ((uint16_t)(d[1] & 0x0F) << 8) | d[2];
  uint16_t ry = ((uint16_t)(d[3] & 0x0F) << 8) | d[4];
  if (rx >= 240 || ry >= 320) return false;

  *x = constrain(319 - ry, 0, 319);
  *y = constrain(rx, 0, 239);

  wakeScreen();
  return true;
}

inline const char* getWeatherDesc(int code) {
  if (code == 0) return "Troi quang";
  if (code <= 3) return "Nhieu may";
  if (code <= 48) return "Suong mu";
  if (code <= 55) return "Mua phun";
  if (code <= 65) return "Co mua";
  if (code <= 82) return "Mua rao";
  if (code >= 95) return "Giong set";
  return "Co mua";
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
  const char* modeName = nullptr;
  bool weatherValid = false;
  unsigned long weatherLastUpdate = 0;
  int dayPeriod = -1;
  bool sdMounted = false;
};

inline DashboardCache uiCache;
inline int currentTab = 0;          // 0: Dashboard, 1: Cài đặt NVS, 2: GIF Screensaver, 3: FFT Control, 4: Cài đặt Phím Remote
inline int selectedSettingRow = 0;  // Dòng đang chọn trên Tab Cài đặt (0..4)
inline bool settingsDirtyRedraw = true;
inline bool fftTabDirtyRedraw = true;
inline bool editorTabDirtyRedraw = true;
inline unsigned long saveBannerUntilMs = 0;
inline unsigned long editorSaveBannerUntilMs = 0;

inline int selectedIrKeyIndex = 0;       // 0..23 (Phím Remote đang chọn để học mã HEX)
inline uint32_t lastLearnedCode = 0;     // Mã vừa học được
inline int lastLearnedKeyIndex = -1;     // Vị trí vừa học
inline unsigned long lastLearnFeedbackMs = 0;
inline bool irHasUnsavedChanges = false; // Cờ kiểm tra có thay đổi mã IR chưa lưu Flash

inline int irSubTab = 0;            // 0: 1. BEDLIGHT (0..8), 1: 2. LED FFT (9..23)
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
    case ACT_ID_LAMP_TOGGLE:    return {"DEN", "BAT/TAT", "DEN", 0x2465};
    case ACT_ID_FAN_TOGGLE:     return {"QUAT", "BAT/TAT", "QUAT", 0x1376};
    case ACT_ID_NIGHT_MODE:     return {"CHE DO", "NGU DEM", "NGU", 0x71B5};
    case ACT_ID_LAMP_MINUS:     return {"-", "SANG", "SANG -", 0x29C8};
    case ACT_ID_LAMP_PLUS:      return {"+", "SANG", "SANG +", 0x29C8};
    case ACT_ID_LAMP_MAX:       return {"DEN", "MAX 100%", "MAX", 0xEAA2};
    case ACT_ID_OFF_ALL:        return {"TAT", "TAT CA", "TAT HET", 0xB924};
    case ACT_ID_OPEN_GIF:       return {"XEM", "GIF", "GIF", 0x0C93};
    case ACT_ID_SD_TOGGLE:      return {"EJECT", "THE SD", "THE SD", 0xB4A2};

    case ACT_ID_FFT_POWER:      return {"FFT", "BAT/TAT", "FFT ON", 0x05B5};
    case ACT_ID_FFT_AUTO:       return {"FFT", "AUTO", "AUTO", 0x24C8};
    case ACT_ID_FFT_BR_UP:      return {"FFT +", "SANG", "FFT +", 0x4A6B};
    case ACT_ID_FFT_BR_DOWN:    return {"FFT -", "SANG", "FFT -", 0x4A6B};
    case ACT_ID_FFT_SPD_UP:     return {"FFT +", "TOC DO", "SPD +", 0x62AA};
    case ACT_ID_FFT_SPD_DOWN:   return {"FFT -", "TOC DO", "SPD -", 0x62AA};
    case ACT_ID_FFT_THEME_PREV: return {"THEME", "< TRAI", "THM <", 0x52AC};
    case ACT_ID_FFT_THEME_NEXT: return {"THEME", "PHAI >", "THM >", 0x52AC};
    case ACT_ID_FFT_THEME_0:    return {"THEME 0", "F1 INFO", "T0:F1", 0x04F5};
    case ACT_ID_FFT_THEME_1:    return {"THEME 1", "LUA", "T1:LUA", 0xD262};
    case ACT_ID_FFT_THEME_2:    return {"THEME 2", "MUA", "T2:MUA", 0x0644};
    case ACT_ID_FFT_THEME_3:    return {"THEME 3", "SONG", "T3:SONG", 0x037B};
    case ACT_ID_FFT_THEME_4:    return {"THEME 4", "NYAN", "T4:NYAN", 0x999B};
    case ACT_ID_FFT_THEME_5:    return {"THEME 5", "CAKE 19", "T5:CAKE", 0xD1CA};
    default:                    return {"--", "--", "--", 0x39E7};
  }
}

inline void resetDashboardCache() {
  uiCache.initialized = false;
  settingsDirtyRedraw = true;
  fftTabDirtyRedraw = true;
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
  lcd.setTextSize(1);
  lcd.setTextColor(TFT_WHITE);
  lcd.drawCenterString("RST", 300, 11);
}

// Vẽ 1 trong 5 ô nút bấm nhanh ở hàng đáy của Dashboard
inline void drawDashboardSlot(int slot, uint8_t actId, bool isLampOn, bool isFanOn, bool isFftOn) {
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
    line1 = "DEN";
    line2 = isLampOn ? "TAT" : "BAT";
  } else if (actId == ACT_ID_FAN_TOGGLE) {
    bgCol = isFanOn ? lcd.color565(20, 110, 180) : lcd.color565(55, 65, 75);
    line1 = "QUAT";
    line2 = isFanOn ? "TAT" : "BAT";
  } else if (actId == ACT_ID_FFT_POWER) {
    bgCol = isFftOn ? lcd.color565(180, 45, 140) : lcd.color565(45, 55, 65);
    line1 = "FFT";
    line2 = isFftOn ? "TAT" : "BAT";
  }

  lcd.fillRoundRect(bx, by, bw, bh, 6, bgCol);
  lcd.drawRoundRect(bx, by, bw, bh, 6, TFT_WHITE);
  int cx = bx + bw / 2;

  if (bw < 45 && (line1[0] == '-' || line1[0] == '+')) {
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, bgCol);
    lcd.drawCenterString(line1, cx, by + 18);
  } else {
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, bgCol);
    lcd.drawCenterString(line1, cx, by + 11);
    lcd.drawCenterString(line2, cx, by + 30);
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
    const char* modeName, bool isManual,
    const SystemSettings& cfg) 
{
  const uint16_t topBg  = lcd.color565(12, 16, 24);
  const uint16_t cardBg = lcd.color565(18, 22, 28);
  const uint16_t border = lcd.color565(60, 70, 85);
  const uint16_t divCol = lcd.color565(35, 45, 55);

  bool firstDraw = !uiCache.initialized;

  if (firstDraw) {
    lcd.fillScreen(TFT_BLACK);
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, lcd.color565(40, 50, 70));

    // Nút [ RST ] màu đỏ ở góc phải cùng (X = 284..316, Y = 3..27)
    drawRstButton(0);

    // Nút [ CAI DAT ] (X = 230..280, Y = 3..27)
    uint16_t cfgBtnCol = lcd.color565(35, 85, 140);
    lcd.fillRoundRect(230, 3, 50, 24, 4, cfgBtnCol);
    lcd.drawRoundRect(230, 3, 50, 24, 4, TFT_CYAN);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, cfgBtnCol);
    lcd.drawCenterString("CAI DAT", 255, 11);

    // Nút [ NUT BAM ] (X = 180..226, Y = 3..27) mở Tab 4 Chỉnh sửa nút
    uint16_t btnEdCol = lcd.color565(25, 115, 130);
    lcd.fillRoundRect(180, 3, 46, 24, 4, btnEdCol);
    lcd.drawRoundRect(180, 3, 46, 24, 4, TFT_CYAN);
    lcd.setTextColor(TFT_WHITE, btnEdCol);
    lcd.drawCenterString("PHIM", 203, 11);

    // Khung Card Trái (Thiết bị)
    lcd.fillRoundRect(6, 34, 168, 132, 6, cardBg);
    lcd.drawRoundRect(6, 34, 168, 132, 6, border);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_CYAN, cardBg);
    lcd.drawString("THIET BI (VUOT TRAI: FFT)", 12, 40);
    lcd.drawFastHLine(12, 51, 156, divCol);
    lcd.drawFastHLine(12, 100, 156, divCol);

    // Khung Card Phải (Thời tiết & Khung giờ)
    lcd.fillRoundRect(180, 34, 134, 132, 6, cardBg);
    lcd.drawRoundRect(180, 34, 134, 132, 6, border);
    lcd.setTextColor(lcd.color565(255, 170, 50), cardBg);
    lcd.drawString("THOI TIET", 186, 40);
    lcd.drawFastHLine(186, 51, 122, divCol);
  }

  // 1. TOP BAR: WiFi, Đồng hồ, Trạng thái Radar
  if (firstDraw || wifiOk != uiCache.wifiOk) {
    lcd.fillRect(2, 5, 42, 20, topBg);
    lcd.setTextSize(1);
    if (wifiOk) {
      lcd.setTextColor(TFT_GREEN, topBg);
      lcd.drawString("WiFi:OK", 4, 10);
    } else {
      lcd.setTextColor(TFT_RED, topBg);
      lcd.drawString("WiFi:--", 4, 10);
    }
    uiCache.wifiOk = wifiOk;
  }

  if (firstDraw || hour != uiCache.hour || min != uiCache.min || sec != uiCache.sec) {
    char timeStr[12];
    if (hour >= 0) snprintf(timeStr, sizeof(timeStr), "%02d:%02d:%02d", hour, min, sec);
    else snprintf(timeStr, sizeof(timeStr), "--:--:--");

    lcd.fillRect(46, 4, 82, 22, topBg);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, topBg);
    lcd.drawCenterString(timeStr, 87, 6);
    uiCache.hour = hour;
    uiCache.min = min;
    uiCache.sec = sec;
  }

  uint16_t roundedDist = (radarDistCm / 5) * 5;
  if (firstDraw || radarPresent != uiCache.radarPresent || roundedDist != uiCache.radarDistCm) {
    lcd.fillRect(130, 5, 48, 20, topBg);
    lcd.setTextSize(1);
    char rBuf[16];
    if (radarPresent) {
      lcd.fillCircle(134, 14, 3, TFT_GREEN);
      lcd.setTextColor(TFT_GREEN, topBg);
      snprintf(rBuf, sizeof(rBuf), "%ucm", radarDistCm);
      lcd.drawString(rBuf, 140, 10);
    } else {
      lcd.fillCircle(134, 14, 3, TFT_DARKGRAY);
      lcd.setTextColor(TFT_LIGHTGRAY, topBg);
      if (radarDistCm > 0 && radarDistCm < 999) {
        snprintf(rBuf, sizeof(rBuf), "%u", radarDistCm);
      } else {
        snprintf(rBuf, sizeof(rBuf), "TRONG");
      }
      lcd.drawString(rBuf, 140, 10);
    }
    uiCache.radarPresent = radarPresent;
    uiCache.radarDistCm = roundedDist;
  }

  // 2. CARD THIẾT BỊ + THANH SLIDER ĐỘ SÁNG
  bool isLampOn = (targetBr > 0 || currentBr > 0);
  if (firstDraw || currentBr != uiCache.currentBr || isLampOn != uiCache.isLampOn) {
    int percent = map(currentBr, 0, MAX_BRIGHTNESS, 0, 100);
    lcd.fillRect(12, 54, 156, 12, cardBg);
    lcd.setTextSize(1);

    char lampStr[32];
    if (isLampOn) {
      snprintf(lampStr, sizeof(lampStr), "DEN: BAT (%d%%)", percent);
      lcd.setTextColor(lcd.color565(255, 215, 0), cardBg);
    } else {
      snprintf(lampStr, sizeof(lampStr), "DEN: DANG TAT (CHAM SLIDER)");
      lcd.setTextColor(TFT_DARKGRAY, cardBg);
    }
    lcd.drawString(lampStr, 12, 56);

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
    lcd.fillRect(12, 84, 156, 13, cardBg);
    lcd.setTextSize(1);
    if (fanOn) {
      lcd.setTextColor(lcd.color565(0, 220, 255), cardBg);
      lcd.drawString("QUAT: DANG BAT", 12, 86);
      lcd.fillCircle(160, 90, 4, lcd.color565(0, 220, 255));
    } else {
      lcd.setTextColor(TFT_DARKGRAY, cardBg);
      lcd.drawString("QUAT: DANG TAT", 12, 86);
      lcd.fillCircle(160, 90, 4, TFT_DARKGRAY);
    }
  }

  bool modeChanged = firstDraw || (isManual != uiCache.isManual) ||
                     (countdownSec != uiCache.countdownSec) ||
                     (uiCache.modeName == nullptr) || (strcmp(modeName, uiCache.modeName) != 0);
  if (modeChanged) {
    lcd.fillRect(12, 104, 156, 56, cardBg);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
    char modeTitle[32];
    snprintf(modeTitle, sizeof(modeTitle), "Che do: %s", isManual ? "THU CONG" : "TU DONG");
    lcd.drawString(modeTitle, 12, 106);

    lcd.setTextColor(lcd.color565(160, 180, 210), cardBg);
    lcd.drawString(modeName, 12, 120);

    char subInfo[36];
    if (countdownSec >= 0) {
      lcd.setTextColor(lcd.color565(255, 110, 80), cardBg);
      snprintf(subInfo, sizeof(subInfo), "Vang mat -> Tat sau: %ds", countdownSec);
    } else {
      lcd.setTextColor(lcd.color565(120, 140, 160), cardBg);
      snprintf(subInfo, sizeof(subInfo), "Radar <=%ucm | Tre %us", cfg.radarMaxDistCm, cfg.radarOffDelaySec);
    }
    lcd.drawString(subInfo, 12, 136);

    char curfewStr[32];
    snprintf(curfewStr, sizeof(curfewStr), "Gioi nghiem %02dh - Day %02dh", cfg.curfewHour, cfg.wakeHour);
    lcd.setTextColor(lcd.color565(100, 115, 135), cardBg);
    lcd.drawString(curfewStr, 12, 150);

    uiCache.isManual = isManual;
    uiCache.modeName = modeName;
    uiCache.countdownSec = countdownSec;
  }

  // 3. CARD THỜI TIẾT REAL-TIME
  int curPeriod = getDayPeriod(hour);
  if (firstDraw || w.valid != uiCache.weatherValid ||
      w.lastUpdate != uiCache.weatherLastUpdate || curPeriod != uiCache.dayPeriod) 
  {
    lcd.fillRect(184, 53, 126, 109, cardBg);
    drawDayPeriodIcon(280, 54, hour, cardBg);

    if (w.valid) {
      drawWeatherConditionIcon(280, 84, w.weatherCode, cardBg);

      char tempBuf[16];
      snprintf(tempBuf, sizeof(tempBuf), "%.1fC", w.temp);
      lcd.setTextSize(2);
      lcd.setTextColor(lcd.color565(255, 215, 60), cardBg);
      lcd.drawString(tempBuf, 186, 58);

      lcd.setTextSize(1);
      char humBuf[24];
      snprintf(humBuf, sizeof(humBuf), "Do am: %d%%", w.humidity);
      lcd.setTextColor(lcd.color565(80, 200, 255), cardBg);
      lcd.drawString(humBuf, 186, 82);

      char rainBuf[28];
      if (w.rainMm > 0.0f) {
        snprintf(rainBuf, sizeof(rainBuf), "Mua: %.1f mm", w.rainMm);
        lcd.setTextColor(lcd.color565(255, 100, 100), cardBg);
      } else if (w.rainProb > 0) {
        snprintf(rainBuf, sizeof(rainBuf), "X/s Mua: %d%%", w.rainProb);
        lcd.setTextColor(lcd.color565(100, 180, 255), cardBg);
      } else {
        snprintf(rainBuf, sizeof(rainBuf), "Mua: 0%% (Khong)");
        lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      }
      lcd.drawString(rainBuf, 186, 98);

      lcd.setTextColor(TFT_GREEN, cardBg);
      lcd.drawString(getWeatherDesc(w.weatherCode), 186, 114);

      const char* periodNames[4] = {"Buoi Sang", "Buoi Trua", "Buoi Chieu", "Ban Dem"};
      char statusFooter[28];
      snprintf(statusFooter, sizeof(statusFooter), "%s | SD:%s",
               periodNames[curPeriod], sdCardMounted ? "OK" : "--");
      lcd.setTextColor(lcd.color565(110, 130, 155), cardBg);
      lcd.drawString(statusFooter, 186, 148);
    } else {
      lcd.setTextSize(1);
      lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      lcd.drawString("Dang tai", 186, 75);
      lcd.drawString("du lieu...", 186, 92);
    }
    uiCache.weatherValid = w.valid;
    uiCache.weatherLastUpdate = w.lastUpdate;
    uiCache.dayPeriod = curPeriod;
  }

  if (firstDraw || sdCardMounted != uiCache.sdMounted) {
    uint16_t sdBtnCol = sdCardMounted ? lcd.color565(165, 85, 20) : lcd.color565(25, 120, 95);
    uint16_t sdBtnBrd = sdCardMounted ? TFT_ORANGE : TFT_CYAN;
    lcd.fillRoundRect(186, 138, 122, 22, 4, sdBtnCol);
    lcd.drawRoundRect(186, 138, 122, 22, 4, sdBtnBrd);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, sdBtnCol);
    lcd.drawCenterString(sdCardMounted ? "EJECT THE SD" : "DOC LAI THE SD", 247, 145);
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
  if (firstDraw || isLampOn != uiCache.isLampOn || fanOn != uiCache.fanOn || isFftOn != uiCache.isFftOn || slotsChanged) {
    for (int s = 0; s < 5; s++) {
      drawDashboardSlot(s, dashboardSlots[s], isLampOn, fanOn, isFftOn);
    }
    uiCache.isLampOn = isLampOn;
    uiCache.fanOn = fanOn;
    uiCache.isFftOn = isFftOn;
  }

  uiCache.initialized = true;
}

// -----------------------------------------------------------------------------
// VẼ TAB 1: CÀI ĐẶT THÔNG SỐ TRỰC TIẾP TRÊN MÀN HÌNH & LƯU FLASH NVS
// -----------------------------------------------------------------------------
inline void drawSettingsTab(const SystemSettings& cfg, uint16_t liveRadarDistCm, bool radarPresent) {
  const uint16_t topBg  = lcd.color565(18, 26, 42);
  const uint16_t rowBg  = lcd.color565(20, 24, 32);
  const uint16_t selBg  = lcd.color565(35, 65, 105);

  if (settingsDirtyRedraw) {
    lcd.fillScreen(TFT_BLACK);

    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_CYAN, topBg);
    lcd.drawString("CAI DAT HE THONG (CHAM DONG -> BAM - / +)", 8, 10);

    const char* labels[5] = {
      "1. K/cach Radar ON:",
      "2. Countdown Tat:",
      "3. Do sang Ngu dem:",
      "4. Gio Toi / Dem:",
      "5. Gio Tat / Day:"
    };

    char values[5][32];
    int nightPercent = map(cfg.nightModeBr, 0, 255, 0, 100);
    snprintf(values[0], sizeof(values[0]), "<= %u cm", cfg.radarMaxDistCm);
    snprintf(values[1], sizeof(values[1]), "%u giay", cfg.radarOffDelaySec);
    snprintf(values[2], sizeof(values[2]), "%d%% (PWM %u)", nightPercent, cfg.nightModeBr);
    snprintf(values[3], sizeof(values[3]), "Toi %02dh | Dem %02dh", cfg.eveningHour, cfg.nightHour);
    snprintf(values[4], sizeof(values[4]), "Tat %02dh | Day %02dh", cfg.curfewHour, cfg.wakeHour);

    for (int i = 0; i < 5; i++) {
      int ry = 35 + i * 27;
      bool sel = (i == selectedSettingRow);
      uint16_t bg = sel ? selBg : rowBg;
      uint16_t brd = sel ? TFT_YELLOW : lcd.color565(50, 60, 75);

      lcd.fillRoundRect(6, ry, 308, 24, 4, bg);
      lcd.drawRoundRect(6, ry, 308, 24, 4, brd);

      lcd.setTextSize(1);
      lcd.setTextColor(sel ? TFT_YELLOW : TFT_LIGHTGRAY, bg);
      lcd.drawString(labels[i], 14, ry + 8);

      lcd.setTextColor(TFT_WHITE, bg);
      lcd.drawRightString(values[i], 306, ry + 8);
    }

    uint16_t minusCol = lcd.color565(50, 65, 85);
    lcd.fillRoundRect(6, 176, 56, 56, 6, minusCol);
    lcd.drawRoundRect(6, 176, 56, 56, 6, TFT_WHITE);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, minusCol);
    lcd.drawCenterString("-", 34, 196);

    lcd.fillRoundRect(66, 176, 56, 56, 6, minusCol);
    lcd.drawRoundRect(66, 176, 56, 56, 6, TFT_WHITE);
    lcd.drawCenterString("+", 94, 196);

    uint16_t saveCol = lcd.color565(25, 145, 55);
    lcd.fillRoundRect(126, 176, 76, 56, 6, saveCol);
    lcd.drawRoundRect(126, 176, 76, 56, 6, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, saveCol);
    lcd.drawCenterString("LUU VAO", 164, 192);
    lcd.drawCenterString("FLASH", 164, 208);

    uint16_t rstCol = lcd.color565(150, 85, 20);
    lcd.fillRoundRect(206, 176, 54, 56, 6, rstCol);
    lcd.drawRoundRect(206, 176, 54, 56, 6, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, rstCol);
    lcd.drawCenterString("MAC", 233, 192);
    lcd.drawCenterString("DINH", 233, 208);

    uint16_t backCol = lcd.color565(170, 40, 40);
    lcd.fillRoundRect(264, 176, 50, 56, 6, backCol);
    lcd.drawRoundRect(264, 176, 50, 56, 6, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, backCol);
    lcd.drawCenterString("QUAY", 289, 192);
    lcd.drawCenterString("LAI", 289, 208);

    settingsDirtyRedraw = false;
  }

  lcd.fillRect(228, 4, 90, 22, topBg);
  lcd.setTextSize(1);
  char liveStr[20];
  if (millis() < saveBannerUntilMs) {
    lcd.setTextColor(TFT_GREEN, topBg);
    lcd.drawRightString("DA LUU FLASH!", 314, 10);
  } else {
    lcd.setTextColor(radarPresent ? TFT_GREEN : TFT_ORANGE, topBg);
    snprintf(liveStr, sizeof(liveStr), "Do: %u cm", liveRadarDistCm);
    lcd.drawRightString(liveStr, 314, 10);
  }
}

// -----------------------------------------------------------------------------
// VẼ TAB 3: MÀN HÌNH ĐIỀU KHIỂN & INFO BẢNG LED MATRIX FFT 32x16
// -----------------------------------------------------------------------------
inline void drawFftControlTab() {
  const uint16_t topBg  = lcd.color565(14, 20, 32);
  const uint16_t cardBg = lcd.color565(18, 22, 28);
  const uint16_t border = lcd.color565(60, 70, 85);

  bool online = (millis() - lastFftTelemetryMs < 3000);

  if (fftTabDirtyRedraw) {
    lcd.fillScreen(TFT_BLACK);

    // 1. TOP BAR (Y = 0..30)
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);

    // Nút [ < CHINH ] quay về Dashboard
    lcd.fillRoundRect(4, 3, 62, 24, 4, lcd.color565(35, 85, 140));
    lcd.drawRoundRect(4, 3, 62, 24, 4, TFT_CYAN);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("< CHINH", 35, 11);

    // Tiêu đề
    lcd.setTextColor(TFT_CYAN);
    lcd.drawString("BANG LED FFT 32x16", 74, 11);

    // 2. KHUNG CARD LIVE INFO (Y = 32..84)
    lcd.fillRoundRect(6, 32, 308, 52, 5, cardBg);
    lcd.drawRoundRect(6, 32, 308, 52, 5, border);

    // 3. ROW 4 NÚT NGUỒN & THEME (Y = 152..186)
    // Nút BAT / TAT
    uint16_t pwrBtnCol = (lastFftTelemetry.isMatrixOn) ? lcd.color565(180, 45, 45) : lcd.color565(35, 140, 45);
    lcd.fillRoundRect(6, 152, 72, 34, 4, pwrBtnCol);
    lcd.drawRoundRect(6, 152, 72, 34, 4, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("BAT / TAT", 42, 164);

    // Nút AUTO SYNC
    uint16_t autoBtnCol = (lastFftTelemetry.powerMode == PWR_AUTO_SYNC) ? lcd.color565(30, 140, 180) : lcd.color565(50, 60, 75);
    lcd.fillRoundRect(84, 152, 72, 34, 4, autoBtnCol);
    lcd.drawRoundRect(84, 152, 72, 34, 4, (lastFftTelemetry.powerMode == PWR_AUTO_SYNC) ? TFT_YELLOW : TFT_WHITE);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("AUTO SYNC", 120, 164);

    // Nút < THEME
    lcd.fillRoundRect(162, 152, 74, 34, 4, lcd.color565(45, 55, 75));
    lcd.drawRoundRect(162, 152, 74, 34, 4, TFT_WHITE);
    lcd.drawCenterString("< THEME", 199, 164);

    // Nút THEME >
    lcd.fillRoundRect(242, 152, 72, 34, 4, lcd.color565(45, 55, 75));
    lcd.drawRoundRect(242, 152, 72, 34, 4, TFT_WHITE);
    lcd.drawCenterString("THEME >", 278, 164);

    // 4. HÀNG 6 NÚT CHỌN THEME TRỰC TIẾP (Y = 192..234)
    const char* themeNames[6] = {"0:F1", "1:LUA", "2:MUA", "3:SONG", "4:NYAN", "5:CAKE"};
    const uint16_t themeCols[6] = {
      lcd.color565(0, 140, 180),
      lcd.color565(200, 70, 20),
      lcd.color565(20, 140, 70),
      lcd.color565(20, 80, 200),
      lcd.color565(160, 40, 140),
      lcd.color565(180, 130, 20)
    };

    for (int t = 0; t < 6; t++) {
      int tx = 6 + t * 52;
      bool sel = (online && lastFftTelemetry.activeTheme == t);
      uint16_t bg = themeCols[t];
      lcd.fillRoundRect(tx, 192, 48, 42, 4, bg);
      lcd.drawRoundRect(tx, 192, 48, 42, 4, sel ? TFT_YELLOW : TFT_WHITE);
      if (sel) {
        lcd.drawRoundRect(tx + 1, 193, 46, 40, TFT_YELLOW);
      }
      lcd.setTextSize(1);
      lcd.setTextColor(TFT_WHITE, bg);
      lcd.drawCenterString(themeNames[t], tx + 24, 208);
    }

    fftTabDirtyRedraw = false;
  }

  // Cập nhật Badge kết nối ESP-NOW
  uint16_t badgeCol = online ? lcd.color565(25, 140, 45) : lcd.color565(180, 95, 20);
  lcd.fillRoundRect(220, 3, 96, 24, 4, badgeCol);
  lcd.drawRoundRect(220, 3, 96, 24, 4, TFT_WHITE);
  lcd.setTextSize(1);
  lcd.setTextColor(TFT_WHITE, badgeCol);
  lcd.drawCenterString(online ? "ESP-NOW: OK" : "CHO KET NOI", 268, 11);

  // Cập nhật nội dung Live Info Card
  lcd.fillRect(10, 34, 300, 48, cardBg);
  lcd.setTextSize(1);

  if (online) {
    if (lastFftTelemetry.isVisualizerActive) {
      lcd.setTextColor(TFT_CYAN, cardBg);
      lcd.drawString("DANG NHAY NHAC UDP", 12, 36);
    } else {
      char thmTitle[32];
      const char* tNames[6] = {"F1 DASHBOARD", "LUA (FIRE)", "MUA (RAIN)", "SONG (WAVES)", "NYAN CAT", "BANH KEM 19"};
      snprintf(thmTitle, sizeof(thmTitle), "THEME %d: %s", lastFftTelemetry.activeTheme, 
               (lastFftTelemetry.activeTheme < 6) ? tNames[lastFftTelemetry.activeTheme] : "---");
      lcd.setTextColor(lcd.color565(255, 215, 60), cardBg);
      lcd.drawString(thmTitle, 12, 36);
    }

    const char* pwrNames[3] = {"DANG TAT", "THU CONG", "AUTO SYNC"};
    const char* pName = (lastFftTelemetry.powerMode <= 2) ? pwrNames[lastFftTelemetry.powerMode] : "AUTO";
    uint16_t pCol = (lastFftTelemetry.powerMode == 0) ? TFT_RED : (lastFftTelemetry.powerMode == 2 ? TFT_GREEN : TFT_YELLOW);
    lcd.setTextColor(pCol, cardBg);
    lcd.drawRightString(pName, 306, 36);

    // Dòng 2 & 3: infoLine1 và infoLine2
    lcd.setTextColor(TFT_WHITE, cardBg);
    char l1[40], l2[40];
    snprintf(l1, sizeof(l1), "%.36s", lastFftTelemetry.infoLine1[0] ? lastFftTelemetry.infoLine1 : "---");
    snprintf(l2, sizeof(l2), "%.36s", lastFftTelemetry.infoLine2[0] ? lastFftTelemetry.infoLine2 : "---");
    lcd.drawString(l1, 12, 50);
    lcd.setTextColor(lcd.color565(140, 180, 220), cardBg);
    lcd.drawString(l2, 12, 65);
  } else {
    lcd.setTextColor(TFT_ORANGE, cardBg);
    lcd.drawString("Chua nhan duoc Telemetry tu Bang LED 32x16", 12, 42);
    lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
    lcd.drawString("Kiem tra nguon & WiFi cua Node LED Matrix", 12, 58);
  }

  // Cập nhật Slider 1: Độ sáng LED Matrix (Y = 88..116)
  int brPct = map(fftManualBrightness, 0, 255, 0, 100);
  char brTitle[40];
  snprintf(brTitle, sizeof(brTitle), "DO SANG LED: %d%% (Logic %u/255)", brPct, fftManualBrightness);
  lcd.fillRect(6, 88, 308, 10, TFT_BLACK);
  lcd.setTextColor(lcd.color565(255, 180, 40), TFT_BLACK);
  lcd.drawString(brTitle, 6, 88);

  // Nút [-]
  lcd.fillRoundRect(6, 100, 28, 18, 3, lcd.color565(50, 60, 75));
  lcd.drawRoundRect(6, 100, 28, 18, 3, TFT_WHITE);
  lcd.setTextSize(1);
  lcd.setTextColor(TFT_WHITE);
  lcd.drawCenterString("-", 20, 105);

  // Thanh kéo Slider độ sáng
  lcd.drawRoundRect(38, 100, 240, 18, 3, TFT_LIGHTGRAY);
  int fillBrW = map(fftManualBrightness, 0, 255, 0, 236);
  if (fillBrW > 0) lcd.fillRect(40, 102, fillBrW, 14, lcd.color565(255, 160, 20));
  if (fillBrW < 236) lcd.fillRect(40 + fillBrW, 102, 236 - fillBrW, 14, lcd.color565(15, 15, 20));

  // Nút [+]
  lcd.fillRoundRect(282, 100, 32, 18, 3, lcd.color565(50, 60, 75));
  lcd.drawRoundRect(282, 100, 32, 18, 3, TFT_WHITE);
  lcd.drawCenterString("+", 298, 105);

  // Cập nhật Slider 2: Tốc độ hiệu ứng (Y = 120..148)
  char spdTitle[40];
  snprintf(spdTitle, sizeof(spdTitle), "TOC DO HIEU UNG: %d%% (x%.2f)", fftSpeedPercent, fftSpeedPercent / 100.0f);
  lcd.fillRect(6, 120, 308, 10, TFT_BLACK);
  lcd.setTextColor(lcd.color565(60, 200, 255), TFT_BLACK);
  lcd.drawString(spdTitle, 6, 120);

  // Nút [-]
  lcd.fillRoundRect(6, 132, 28, 18, 3, lcd.color565(50, 60, 75));
  lcd.drawRoundRect(6, 132, 28, 18, 3, TFT_WHITE);
  lcd.drawCenterString("-", 20, 137);

  // Thanh kéo Slider tốc độ
  lcd.drawRoundRect(38, 132, 240, 18, 3, TFT_LIGHTGRAY);
  int fillSpdW = map(constrain((int)fftSpeedPercent, 10, 200), 10, 200, 0, 236);
  if (fillSpdW > 0) lcd.fillRect(40, 134, fillSpdW, 14, lcd.color565(0, 180, 240));
  if (fillSpdW < 236) lcd.fillRect(40 + fillSpdW, 134, 236 - fillSpdW, 14, lcd.color565(15, 15, 20));

  // Nút [+]
  lcd.fillRoundRect(282, 132, 32, 18, 3, lcd.color565(50, 60, 75));
  lcd.drawRoundRect(282, 132, 32, 18, 3, TFT_WHITE);
  lcd.drawCenterString("+", 298, 137);
}

// -----------------------------------------------------------------------------
// VẼ TAB 4: CÀI ĐẶT & HỌC MÃ PHÍM REMOTE IR (2 SUB-TAB: 1. BEDLIGHT & 2. LED FFT)
// -----------------------------------------------------------------------------
inline void drawRemoteSetupTab() {
  unsigned long now = millis();
  const uint16_t topBg  = lcd.color565(18, 24, 34);
  const uint16_t cardBg = lcd.color565(12, 16, 24);

  if (editorTabDirtyRedraw) {
    lcd.fillScreen(TFT_BLACK);

    // 1. TOP BAR (Y = 0..30)
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);

    // Nút [ < ]
    lcd.fillRoundRect(2, 3, 27, 24, 4, lcd.color565(35, 45, 60));
    lcd.drawRoundRect(2, 3, 27, 24, 4, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("<", 15, 11);

    // Sub-tab 1: [ 1. BEDLIGHT ]
    uint16_t tab1Bg = (irSubTab == 0) ? lcd.color565(25, 120, 160) : lcd.color565(35, 45, 55);
    lcd.fillRoundRect(31, 3, 83, 24, 4, tab1Bg);
    lcd.drawRoundRect(31, 3, 83, 24, 4, (irSubTab == 0) ? TFT_YELLOW : TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, tab1Bg);
    lcd.drawCenterString("1. BEDLIGHT", 72, 11);

    // Sub-tab 2: [ 2. LED FFT ]
    uint16_t tab2Bg = (irSubTab == 1) ? lcd.color565(25, 120, 160) : lcd.color565(35, 45, 55);
    lcd.fillRoundRect(116, 3, 75, 24, 4, tab2Bg);
    lcd.drawRoundRect(116, 3, 75, 24, 4, (irSubTab == 1) ? TFT_YELLOW : TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, tab2Bg);
    lcd.drawCenterString("2. LED FFT", 153, 11);

    // Nút [ XOA ] (Xóa mã phím đang chọn về 0x00000000)
    lcd.fillRoundRect(193, 3, 41, 24, 4, lcd.color565(170, 50, 40));
    lcd.drawRoundRect(193, 3, 41, 24, 4, TFT_ORANGE);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("XOA", 213, 11);

    // Nút [ RST ] (Khôi phục toàn bộ mặc định ban đầu)
    lcd.fillRoundRect(236, 3, 41, 24, 4, lcd.color565(130, 30, 30));
    lcd.drawRoundRect(236, 3, 41, 24, 4, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE);
    lcd.drawCenterString("RST", 256, 11);

    // Nút [ LUU ] (Lưu Flash NVS - Sáng vàng nếu có thay đổi chưa lưu)
    uint16_t saveBg = irHasUnsavedChanges ? lcd.color565(180, 110, 0) : lcd.color565(25, 140, 50);
    uint16_t saveBorder = irHasUnsavedChanges ? TFT_YELLOW : TFT_GREEN;
    lcd.fillRoundRect(279, 3, 40, 24, 4, saveBg);
    lcd.drawRoundRect(279, 3, 40, 24, 4, saveBorder);
    lcd.setTextColor(irHasUnsavedChanges ? TFT_YELLOW : TFT_WHITE);
    lcd.drawCenterString("LUU", 299, 11);

    // 2. DÒNG THÔNG BÁO / HƯỚNG DẪN (Y = 32..49)
    lcd.fillRect(0, 32, 320, 18, cardBg);
    lcd.drawFastHLine(0, 50, 320, lcd.color565(40, 50, 65));
    lcd.setTextSize(1);
    if (editorSaveBannerUntilMs > 0 && now < editorSaveBannerUntilMs) {
      lcd.setTextColor(TFT_GREEN, cardBg);
      lcd.drawCenterString(">>> DA LUU 24 PHIM REMOTE VAO FLASH! <<<", 160, 37);
    } else if (irHasUnsavedChanges) {
      lcd.setTextColor(TFT_YELLOW, cardBg);
      lcd.drawCenterString("* CO THAY DOI CHUA LUU! Nho bam [LUU]", 160, 37);
    } else if (lastLearnFeedbackMs > 0 && (now - lastLearnFeedbackMs < 2200) && lastLearnedKeyIndex >= 0) {
      char fMsg[64];
      if (lastLearnedCode == 0) {
        lcd.setTextColor(TFT_ORANGE, cardBg);
        snprintf(fMsg, sizeof(fMsg), "DA XOA [%s] VE 0x00000000! (Bam [LUU])", irKeys[lastLearnedKeyIndex].label);
      } else {
        lcd.setTextColor(TFT_YELLOW, cardBg);
        snprintf(fMsg, sizeof(fMsg), "DA HOC [%s]: 0x%08X (Bam [LUU])", irKeys[lastLearnedKeyIndex].label, (unsigned int)lastLearnedCode);
      }
      lcd.drawCenterString(fMsg, 160, 37);
    } else {
      lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      if (irSubTab == 0) {
        lcd.drawCenterString("Chon o Bedlight (1..9) -> Bam Remote / [XOA]", 160, 37);
      } else {
        lcd.drawCenterString("Chon o LED FFT (1..15) -> Bam Remote / [XOA]", 160, 37);
      }
    }

    // 3. VÙNG HIỂN THỊ CÁC Ô PHÍM (Y = 52..234)
    if (irSubTab == 0) {
      // --- SUB-TAB 1: 9 PHÍM BEDLIGHT & MÀN HÌNH (2 cột x 5 hàng) ---
      for (int i = 0; i < 9; i++) {
        int col = (i >= 5) ? 1 : 0;
        int row = (i >= 5) ? (i - 5) : i;
        int bx = (col == 0) ? 4 : 162;
        int by = 53 + row * 36;
        int bw = 154;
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
          lcd.drawRoundRect(bx + 1, by + 1, bw - 2, bh - 2, boxBorder);
        }

        // Dòng 1: Tên phím
        lcd.setTextSize(1);
        lcd.setTextColor(isSelected ? TFT_YELLOW : TFT_WHITE, boxBg);
        lcd.drawString(irKeys[i].label, bx + 6, by + 4);

        // Dòng 2: Mã HEX hoặc trạng thái
        char codeBuf[28];
        if (isSelected) {
          snprintf(codeBuf, sizeof(codeBuf), "0x%08X [HOC...]", (unsigned int)irKeys[i].code);
          lcd.setTextColor(TFT_CYAN, boxBg);
        } else if (irKeys[i].code != 0) {
          snprintf(codeBuf, sizeof(codeBuf), "HEX: 0x%08X", (unsigned int)irKeys[i].code);
          lcd.setTextColor(lcd.color565(175, 195, 215), boxBg);
        } else {
          snprintf(codeBuf, sizeof(codeBuf), "[Chua cai dat]");
          lcd.setTextColor(TFT_DARKGRAY, boxBg);
        }
        lcd.drawString(codeBuf, bx + 6, by + 18);
      }
    } else {
      // --- SUB-TAB 2: 15 PHÍM LED MATRIX FFT (3 cột x 5 hàng) ---
      for (int k = 0; k < 15; k++) {
        int i = 9 + k;
        int col = k / 5;   // 0, 1, 2
        int row = k % 5;   // 0..4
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
          lcd.drawRoundRect(bx + 1, by + 1, bw - 2, bh - 2, boxBorder);
        }

        lcd.setTextSize(1);
        lcd.setTextColor(isSelected ? TFT_YELLOW : TFT_WHITE, boxBg);
        lcd.drawString(irKeys[i].label, bx + 4, by + 4);

        char codeBuf[24];
        if (isSelected) {
          snprintf(codeBuf, sizeof(codeBuf), "[DANG HOC]");
          lcd.setTextColor(TFT_CYAN, boxBg);
        } else if (irKeys[i].code != 0) {
          snprintf(codeBuf, sizeof(codeBuf), "0x%08X", (unsigned int)irKeys[i].code);
          lcd.setTextColor(lcd.color565(175, 195, 215), boxBg);
        } else {
          snprintf(codeBuf, sizeof(codeBuf), "--");
          lcd.setTextColor(TFT_DARKGRAY, boxBg);
        }
        lcd.drawString(codeBuf, bx + 4, by + 18);
      }
    }

    editorTabDirtyRedraw = false;
  }
}

inline void drawButtonEditorTab() {
  drawRemoteSetupTab();
}

// =============================================================================
// --- 6. NHẬN DIỆN VÙNG CHẠM CHO CẢ 5 TAB GIAO DIỆN ---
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
  ACT_IR_SELECT_KEY      = 56, // param: keyIndex (0..24)
  // Alias giữ tương thích mã nguồn cũ
  ACT_ED_SUBTAB_BEDLIGHT = 51,
  ACT_ED_SUBTAB_FFT      = 52,
  ACT_ED_SAVE            = 55,
  ACT_ED_BACK            = 50,
  ACT_ED_SELECT_SLOT     = 56,
  ACT_ED_ASSIGN_ACTION   = 56
};

inline TouchAction checkTouchAction(uint16_t x, uint16_t y, int* outParam = nullptr) {
  if (currentTab == 0) {
    // Top Bar (Y <= 32)
    if (y <= 32) {
      if (x >= 180 && x <= 226) return ACT_OPEN_BUTTON_EDITOR;
      if (x >= 230 && x <= 280) return ACT_OPEN_SETTINGS;
      if (x >= 284 && x <= 318) return ACT_HARD_RESET;
    }
    // Thanh kéo độ sáng đèn trên Tab 0
    if (y >= 52 && y <= 84 && x >= 10 && x <= 172) {
      if (outParam) {
        int br = map(constrain((int)x, 14, 166), 14, 166, 0, MAX_BRIGHTNESS);
        *outParam = br;
      }
      return ACT_SLIDER_BRIGHTNESS;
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
    // TAB 1: CÀI ĐẶT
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
        *outParam = map(constrain((int)x, 40, 276), 40, 276, 0, 255);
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
    // Hàng 6 nút chọn Theme trực tiếp (Y = 190..238)
    if (y >= 190 && y <= 238) {
      int thm = (x - 6) / 52;
      if (thm >= 0 && thm < 6) {
        if (outParam) *outParam = thm;
        return ACT_FFT_SELECT_THEME;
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
      int row = (y - 53) / 36;
      if (row >= 0 && row < 5) {
        if (irSubTab == 0) {
          // Sub-tab 0: 9 phím Bedlight & Màn hình (2 cột x 5 hàng)
          int col = (x < 160) ? 0 : 1;
          int idx = (col == 0) ? row : (5 + row);
          if (idx >= 0 && idx < 9) {
            if (outParam) *outParam = idx;
            return ACT_IR_SELECT_KEY;
          }
        } else {
          // Sub-tab 1: 15 phím LED Matrix FFT (3 cột x 5 hàng)
          int col = (x - 4) / 106;
          if (col >= 0 && col < 3) {
            int idx = 9 + col * 5 + row;
            if (idx >= 9 && idx < TOTAL_IR_KEYS) {
              if (outParam) *outParam = idx;
              return ACT_IR_SELECT_KEY;
            }
          }
        }
      }
    }
  }
  return ACT_NONE;
}

#endif