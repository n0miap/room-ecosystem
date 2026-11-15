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

  Wire.setPins(CTP_SDA, CTP_SCL);
  Wire.begin(CTP_SDA, CTP_SCL, 100000U);
  Wire.setTimeOut(50);

  pinMode(CTP_RST, OUTPUT);
  digitalWrite(CTP_RST, LOW);
  delay(10);
  digitalWrite(CTP_RST, HIGH);
  delay(150);

  pinMode(CTP_INT, INPUT_PULLUP);

  Wire.beginTransmission(FT6336_ADDR);
  if (Wire.endTransmission() == 0) {
    Serial.println("[TOUCH] FT6336G (0x38) SAN SANG.");
    touchAvailable = true;
    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x80);
    Wire.write(40);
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

  uint8_t d[7];
  Wire.beginTransmission(FT6336_ADDR);
  Wire.write(0x02);
  if (Wire.endTransmission(false) != 0) return false;

  Wire.requestFrom((uint8_t)FT6336_ADDR, (uint8_t)7);
  for (int i = 0; i < 7; i++) {
    d[i] = Wire.available() ? Wire.read() : 0;
  }

  if ((d[0] & 0x0F) == 0) return false;

  uint16_t rx = ((uint16_t)(d[1] & 0x0F) << 8) | d[2];
  uint16_t ry = ((uint16_t)(d[3] & 0x0F) << 8) | d[4];

  if (rx >= 240 || ry >= 320) return false;

  // Khớp chuẩn với lcd.setRotation(1) (xoay ngang 90 độ theo chiều kim đồng hồ)
  *x = constrain(319 - ry, 0, 319);
  *y = constrain(rx, 0, 239);

  // Bỏ comment dòng dưới nếu muốn xem tọa độ trên Serial Monitor khi test:
   Serial.printf("[TOUCH] raw(%u, %u) -> screen(%u, %u)\n", rx, ry, *x, *y);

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
// --- 4. QUẢN LÝ 2 TAB GIAO DIỆN (TAB 0: DASHBOARD | TAB 1: CÀI ĐẶT NVS) ---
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
  bool isManual = false;
  const char* modeName = nullptr;
  bool weatherValid = false;
  unsigned long weatherLastUpdate = 0;
};

inline DashboardCache uiCache;
inline int currentTab = 0;          // 0: Dashboard chính, 1: Tab Cài đặt
inline int selectedSettingRow = 0;  // Dòng đang chọn trên Tab Cài đặt (0..4)
inline bool settingsDirtyRedraw = true;
inline unsigned long saveBannerUntilMs = 0;

inline void resetDashboardCache() {
  uiCache.initialized = false;
  settingsDirtyRedraw = true;
}

// -----------------------------------------------------------------------------
// VẼ TAB 0: MÀN HÌNH CHÍNH (DASHBOARD + TOUCH SLIDER + COUNTDOWN RADAR)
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

    // Nút [ CAI DAT ] ở góc phải Top Bar (X = 254..316, Y = 3..27)
    uint16_t cfgBtnCol = lcd.color565(35, 85, 140);
    lcd.fillRoundRect(254, 3, 62, 24, 4, cfgBtnCol);
    lcd.drawRoundRect(254, 3, 62, 24, 4, TFT_CYAN);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, cfgBtnCol);
    lcd.drawCenterString("CAI DAT", 285, 11);

    // Khung Card Trái (Thiết bị)
    lcd.fillRoundRect(6, 34, 168, 132, 6, cardBg);
    lcd.drawRoundRect(6, 34, 168, 132, 6, border);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_CYAN, cardBg);
    lcd.drawString("THIET BI (CHAM THANH SANG)", 12, 40);
    lcd.drawFastHLine(12, 51, 156, divCol);
    lcd.drawFastHLine(12, 100, 156, divCol);

    // Khung Card Phải (Thời tiết)
    lcd.fillRoundRect(180, 34, 134, 132, 6, cardBg);
    lcd.drawRoundRect(180, 34, 134, 132, 6, border);
    lcd.setTextColor(lcd.color565(255, 170, 50), cardBg);
    lcd.drawString("THOI TIET", 186, 40);
    lcd.drawFastHLine(186, 51, 122, divCol);

    // Nút 3: [ CHẾ ĐỘ NGỦ ĐÊM ]
    uint16_t btn3Col = lcd.color565(115, 55, 175);
    lcd.fillRoundRect(158, 174, 70, 58, 6, btn3Col);
    lcd.drawRoundRect(158, 174, 70, 58, 6, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, btn3Col);
    lcd.drawCenterString("CHE DO", 193, 185);
    lcd.drawCenterString("NGU DEM", 193, 204);

    // Nút 4: [ - GIẢM SÁNG ]
    uint16_t btn4Col = lcd.color565(45, 55, 70);
    lcd.fillRoundRect(234, 174, 38, 58, 6, btn4Col);
    lcd.drawRoundRect(234, 174, 38, 58, 6, TFT_WHITE);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, btn4Col);
    lcd.drawCenterString("-", 253, 192);

    // Nút 5: [ + TĂNG SÁNG ]
    uint16_t btn5Col = lcd.color565(45, 55, 70);
    lcd.fillRoundRect(278, 174, 36, 58, 6, btn5Col);
    lcd.drawRoundRect(278, 174, 36, 58, 6, TFT_WHITE);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, btn5Col);
    lcd.drawCenterString("+", 296, 192);
  }

  // 1. TOP BAR: WiFi, Đồng hồ, Trạng thái + Khoảng cách Radar
  if (firstDraw || wifiOk != uiCache.wifiOk) {
    lcd.fillRect(4, 5, 58, 20, topBg);
    lcd.setTextSize(1);
    if (wifiOk) {
      lcd.setTextColor(TFT_GREEN, topBg);
      lcd.drawString("WiFi:OK", 6, 10);
    } else {
      lcd.setTextColor(TFT_RED, topBg);
      lcd.drawString("WiFi:--", 6, 10);
    }
    uiCache.wifiOk = wifiOk;
  }

  if (firstDraw || hour != uiCache.hour || min != uiCache.min || sec != uiCache.sec) {
    char timeStr[12];
    if (hour >= 0) snprintf(timeStr, sizeof(timeStr), "%02d:%02d:%02d", hour, min, sec);
    else snprintf(timeStr, sizeof(timeStr), "--:--:--");

    lcd.fillRect(64, 4, 104, 22, topBg);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, topBg);
    lcd.drawCenterString(timeStr, 116, 6);
    uiCache.hour = hour;
    uiCache.min = min;
    uiCache.sec = sec;
  }

  uint16_t roundedDist = (radarDistCm / 5) * 5; // Làm tròn 5cm để đỡ nháy số
  if (firstDraw || radarPresent != uiCache.radarPresent || roundedDist != uiCache.radarDistCm) {
    lcd.fillRect(172, 5, 78, 20, topBg);
    lcd.setTextSize(1);
    char rBuf[18];
    if (radarPresent) {
      lcd.fillCircle(177, 14, 3, TFT_GREEN);
      lcd.setTextColor(TFT_GREEN, topBg);
      snprintf(rBuf, sizeof(rBuf), "%ucm", radarDistCm);
      lcd.drawString(rBuf, 184, 10);
    } else {
      lcd.fillCircle(177, 14, 3, TFT_DARKGRAY);
      lcd.setTextColor(TFT_LIGHTGRAY, topBg);
      if (radarDistCm > 0 && radarDistCm < 999) {
        snprintf(rBuf, sizeof(rBuf), "NGOAI(%u)", radarDistCm);
      } else {
        snprintf(rBuf, sizeof(rBuf), "TRONG");
      }
      lcd.drawString(rBuf, 184, 10);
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

    // Thanh Touch Slider (cao 12px để dễ chạm vuốt)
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

  if (firstDraw || isLampOn != uiCache.isLampOn) {
    uint16_t btn1Col = isLampOn ? lcd.color565(200, 45, 45) : lcd.color565(35, 140, 45);
    lcd.fillRoundRect(6, 174, 70, 58, 6, btn1Col);
    lcd.drawRoundRect(6, 174, 70, 58, 6, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, btn1Col);
    lcd.drawCenterString("DEN", 41, 185);
    lcd.drawCenterString(isLampOn ? "TAT" : "BAT", 41, 204);
    uiCache.isLampOn = isLampOn;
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

    uint16_t btn2Col = fanOn ? lcd.color565(20, 110, 180) : lcd.color565(55, 65, 75);
    lcd.fillRoundRect(82, 174, 70, 58, 6, btn2Col);
    lcd.drawRoundRect(82, 174, 70, 58, 6, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, btn2Col);
    lcd.drawCenterString("QUAT", 117, 185);
    lcd.drawCenterString(fanOn ? "TAT" : "BAT", 117, 204);
    uiCache.fanOn = fanOn;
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

    // Hiển thị đồng hồ đếm ngược tắt đèn hoặc thông số ngưỡng Radar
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
  if (firstDraw || w.valid != uiCache.weatherValid || w.lastUpdate != uiCache.weatherLastUpdate) {
    lcd.fillRect(184, 54, 126, 108, cardBg);
    if (w.valid) {
      char tempBuf[16];
      snprintf(tempBuf, sizeof(tempBuf), "%.1f C", w.temp);
      lcd.setTextSize(2);
      lcd.setTextColor(lcd.color565(255, 215, 60), cardBg);
      lcd.drawString(tempBuf, 186, 57);

      lcd.setTextSize(1);
      char humBuf[24];
      snprintf(humBuf, sizeof(humBuf), "Do am: %d%%", w.humidity);
      lcd.setTextColor(lcd.color565(80, 200, 255), cardBg);
      lcd.drawString(humBuf, 186, 80);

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
      lcd.drawString(rainBuf, 186, 96);

      lcd.setTextColor(TFT_GREEN, cardBg);
      lcd.drawString(getWeatherDesc(w.weatherCode), 186, 112);

      lcd.setTextColor(lcd.color565(100, 115, 135), cardBg);
      lcd.drawString("Open-Meteo Realtime", 186, 148);
    } else {
      lcd.setTextSize(1);
      lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
      lcd.drawString("Dang tai", 186, 75);
      lcd.drawString("du lieu...", 186, 92);
    }
    uiCache.weatherValid = w.valid;
    uiCache.weatherLastUpdate = w.lastUpdate;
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

    // Top Bar Cài đặt
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, TFT_CYAN);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_CYAN, topBg);
    lcd.drawString("CAI DAT HE THONG (CHAM DONG -> BAM - / +)", 8, 10);

    // 5 dòng cài đặt (Y = 35 .. 170, mỗi dòng cao 26px)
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

    // Hàng nút điều khiển phía dưới (Y = 176 .. 234)
    // Nút [ - GIẢM ] (X = 6..62)
    uint16_t minusCol = lcd.color565(50, 65, 85);
    lcd.fillRoundRect(6, 176, 56, 56, 6, minusCol);
    lcd.drawRoundRect(6, 176, 56, 56, 6, TFT_WHITE);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, minusCol);
    lcd.drawCenterString("-", 34, 196);

    // Nút [ + TĂNG ] (X = 66..122)
    lcd.fillRoundRect(66, 176, 56, 56, 6, minusCol);
    lcd.drawRoundRect(66, 176, 56, 56, 6, TFT_WHITE);
    lcd.drawCenterString("+", 94, 196);

    // Nút [ LƯU FLASH ] (X = 126..202)
    uint16_t saveCol = lcd.color565(25, 145, 55);
    lcd.fillRoundRect(126, 176, 76, 56, 6, saveCol);
    lcd.drawRoundRect(126, 176, 76, 56, 6, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, saveCol);
    lcd.drawCenterString("LUU VAO", 164, 192);
    lcd.drawCenterString("FLASH", 164, 208);

    // Nút [ MẶC ĐỊNH ] (X = 206..260)
    uint16_t rstCol = lcd.color565(150, 85, 20);
    lcd.fillRoundRect(206, 176, 54, 56, 6, rstCol);
    lcd.drawRoundRect(206, 176, 54, 56, 6, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, rstCol);
    lcd.drawCenterString("MAC", 233, 192);
    lcd.drawCenterString("DINH", 233, 208);

    // Nút [ QUAY LẠI ] (X = 264..314)
    uint16_t backCol = lcd.color565(170, 40, 40);
    lcd.fillRoundRect(264, 176, 50, 56, 6, backCol);
    lcd.drawRoundRect(264, 176, 50, 56, 6, TFT_WHITE);
    lcd.setTextColor(TFT_WHITE, backCol);
    lcd.drawCenterString("QUAY", 289, 192);
    lcd.drawCenterString("LAI", 289, 208);

    settingsDirtyRedraw = false;
  }

  // Luôn cập nhật Khoảng cách Radar thực tế trên góc phải Top Bar để dễ căn ngưỡng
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

// =============================================================================
// --- 5. NHẬN DIỆN VÙNG CHẠM CHO CẢ 2 TAB ---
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
  ACT_CFG_BACK = 13
};

inline TouchAction checkTouchAction(uint16_t x, uint16_t y, int* outParam = nullptr) {
  if (currentTab == 0) {
    // 1. Nút [ CAI DAT ] trên góc phải Top Bar
    if (y <= 32 && x >= 248) {
      return ACT_OPEN_SETTINGS;
    }
    // 2. Thanh trượt cảm ứng độ sáng (Touch Slider: X = 10..172, Y = 52..84)
    if (y >= 52 && y <= 84 && x >= 10 && x <= 172) {
      if (outParam) {
        int br = map(constrain((int)x, 14, 166), 14, 166, 0, MAX_BRIGHTNESS);
        *outParam = br;
      }
      return ACT_SLIDER_BRIGHTNESS;
    }
    // 3. Hàng 5 nút bấm dưới đáy
    if (y >= 170 && y <= 238) {
      if (x >= 4   && x <= 78)  return ACT_BTN_LAMP;
      if (x >= 80  && x <= 154) return ACT_BTN_FAN;
      if (x >= 156 && x <= 230) return ACT_BTN_NIGHT;
      if (x >= 232 && x <= 274) return ACT_BTN_MINUS;
      if (x >= 276 && x <= 318) return ACT_BTN_PLUS;
    }
  } else {
    // TAB 1: CÀI ĐẶT
    // Chọn 1 trong 5 dòng thông số (Y = 35 .. 170)
    if (y >= 34 && y <= 170) {
      int row = (y - 35) / 27;
      if (row >= 0 && row < 5) {
        if (outParam) *outParam = row;
        return ACT_CFG_SELECT_ROW;
      }
    }
    // Hàng nút chức năng dưới đáy (Y = 172 .. 238)
    if (y >= 172 && y <= 238) {
      if (x >= 4   && x <= 63)  return ACT_CFG_MINUS;
      if (x >= 65  && x <= 123) return ACT_CFG_PLUS;
      if (x >= 125 && x <= 203) return ACT_CFG_SAVE;
      if (x >= 205 && x <= 261) return ACT_CFG_DEFAULTS;
      if (x >= 263 && x <= 318) return ACT_CFG_BACK;
    }
  }
  return ACT_NONE;
}

#endif