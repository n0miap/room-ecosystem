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
      c.spi_host   = SPI2_HOST; // FSPI: Native IOMUX cho IO10-13 trên ESP32-S3
      c.spi_mode   = 0;
      c.freq_write = 40000000;  // 40MHz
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
      c.pin_rst      = -1;    // RST nối thẳng vào nút EN của ESP32-S3
      c.pin_busy     = -1;
      c.panel_width  = 240;
      c.panel_height = 320;
      c.offset_x     = 0;
      c.offset_y     = 0;
      c.invert       = true;  // BẮT BUỘC BẬT để đúng màu (ILI9341V cần invert)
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
  Serial.println("[BL] Backlight PWM (IO45, CH6): San sang");
}

inline void setBacklight(uint8_t brightness) {
  ledcWrite(LCD_BL_CHANNEL, brightness);
}

// =============================================================================
// --- 3. CẤU HÌNH CẢM ỨNG ĐIỆN DUNG FT6336G (I2C) AN TOÀN CHỐNG TREO ---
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
  Serial.println("[LCD] Khoi dong man hinh 2.8\" ILI9341V...");
  initBacklight();

  lcd.init();
  lcd.setRotation(1); // Landscape (320 x 240)
  lcd.fillScreen(TFT_BLACK);

  setBacklight(LCD_BRIGHT_ACTIVE);
  Serial.println("[LCD] Man hinh san sang!");

  Serial.println("[TOUCH] Khoi dong cam ung FT6336G...");
  Wire.setPins(CTP_SDA, CTP_SCL);
  Wire.begin(CTP_SDA, CTP_SCL, 100000U);
  Wire.setTimeOut(50); // Timeout 50ms chống treo bus I2C

  pinMode(CTP_RST, OUTPUT);
  digitalWrite(CTP_RST, LOW);
  delay(10);
  digitalWrite(CTP_RST, HIGH);
  delay(150);

  pinMode(CTP_INT, INPUT_PULLUP);

  Wire.beginTransmission(FT6336_ADDR);
  if (Wire.endTransmission() == 0) {
    Serial.println("[TOUCH] Da tim thay FT6336G (0x38)! Cam ung SAN SANG.");
    touchAvailable = true;

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x80);
    Wire.write(40);
    Wire.endTransmission();
  } else {
    Serial.println("[TOUCH] Khong tim thay FT6336G (0x38) - Hoat dong o che do khong cam ung.");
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

  if (rx > 300 || ry > 360) return false;

  long mappedY = map(rx, 20, 230, 0, 240);
  long mappedX = map(ry, 16, 306, 0, 320);

  *x = constrain(mappedX, 0, 319);
  *y = constrain(239 - mappedY, 0, 239);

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
// --- 4. GIAO DIỆN HIỂN THỊ ĐẦU GIƯỜNG (DIRTY-FLAG PARTIAL REDRAW) ---
// =============================================================================
struct DashboardCache {
  bool initialized = false;
  bool wifiOk = false;
  bool radarPresent = false;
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

inline void resetDashboardCache() {
  uiCache.initialized = false;
}

inline void drawDashboard(
    int hour, int min, int sec,
    bool wifiOk, bool radarPresent,
    int currentBr, int targetBr,
    bool fanOn,
    const WeatherInfo& w,
    const char* modeName, bool isManual) 
{
  const uint16_t topBg  = lcd.color565(12, 16, 24);
  const uint16_t cardBg = lcd.color565(18, 22, 28);
  const uint16_t border = lcd.color565(60, 70, 85);
  const uint16_t divCol = lcd.color565(35, 45, 55);

  bool firstDraw = !uiCache.initialized;

  // ---------------------------------------------------------
  // 0. VẼ KHUNG TĨNH 1 LẦN DUY NHẤT KHI KHỞI TẠO DASHBOARD
  // ---------------------------------------------------------
  if (firstDraw) {
    // Nền Top Bar
    lcd.fillRect(0, 0, 320, 30, topBg);
    lcd.drawFastHLine(0, 30, 320, lcd.color565(40, 50, 70));

    // Khung Card Trái (Thiết bị)
    lcd.fillRoundRect(6, 34, 168, 132, 6, cardBg);
    lcd.drawRoundRect(6, 34, 168, 132, 6, border);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_CYAN, cardBg);
    lcd.drawString("THIET BI PHONG", 12, 40);
    lcd.drawFastHLine(12, 51, 156, divCol);
    lcd.drawFastHLine(12, 100, 156, divCol);
    lcd.setTextColor(lcd.color565(120, 130, 150), cardBg);
    lcd.drawString("Tat het 00h - Bat 06h", 12, 148);

    // Khung Card Phải (Thời tiết)
    lcd.fillRoundRect(180, 34, 134, 132, 6, cardBg);
    lcd.drawRoundRect(180, 34, 134, 132, 6, border);
    lcd.setTextColor(lcd.color565(255, 170, 50), cardBg);
    lcd.drawString("THOI TIET", 186, 40);
    lcd.drawFastHLine(186, 51, 122, divCol);

    // Nút 3: [ CHẾ ĐỘ NGỦ ĐÊM ] (Tĩnh)
    uint16_t btn3Col = lcd.color565(115, 55, 175);
    lcd.fillRoundRect(158, 174, 70, 58, 6, btn3Col);
    lcd.drawRoundRect(158, 174, 70, 58, 6, TFT_WHITE);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_WHITE, btn3Col);
    lcd.drawCenterString("CHE DO", 193, 185);
    lcd.drawCenterString("NGU DEM", 193, 204);

    // Nút 4: [ - GIẢM SÁNG ] (Tĩnh)
    uint16_t btn4Col = lcd.color565(45, 55, 70);
    lcd.fillRoundRect(234, 174, 38, 58, 6, btn4Col);
    lcd.drawRoundRect(234, 174, 38, 58, 6, TFT_WHITE);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, btn4Col);
    lcd.drawCenterString("-", 253, 192);

    // Nút 5: [ + TĂNG SÁNG ] (Tĩnh)
    uint16_t btn5Col = lcd.color565(45, 55, 70);
    lcd.fillRoundRect(278, 174, 36, 58, 6, btn5Col);
    lcd.drawRoundRect(278, 174, 36, 58, 6, TFT_WHITE);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, btn5Col);
    lcd.drawCenterString("+", 296, 192);
  }

  // ---------------------------------------------------------
  // 1. TOP BAR: WiFi, Đồng hồ, Radar (chỉ vẽ phần thay đổi)
  // ---------------------------------------------------------
  if (firstDraw || wifiOk != uiCache.wifiOk) {
    lcd.fillRect(6, 5, 72, 20, topBg);
    lcd.setTextSize(1);
    if (wifiOk) {
      lcd.setTextColor(TFT_GREEN, topBg);
      lcd.drawString("WiFi: OK", 8, 9);
    } else {
      lcd.setTextColor(TFT_RED, topBg);
      lcd.drawString("WiFi: OFF", 8, 9);
    }
    uiCache.wifiOk = wifiOk;
  }

  if (firstDraw || hour != uiCache.hour || min != uiCache.min || sec != uiCache.sec) {
    char timeStr[12];
    if (hour >= 0) {
      snprintf(timeStr, sizeof(timeStr), "%02d:%02d:%02d", hour, min, sec);
    } else {
      snprintf(timeStr, sizeof(timeStr), "--:--:--");
    }
    lcd.fillRect(92, 4, 126, 22, topBg);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_WHITE, topBg);
    lcd.drawCenterString(timeStr, 155, 6);
    uiCache.hour = hour;
    uiCache.min = min;
    uiCache.sec = sec;
  }

  if (firstDraw || radarPresent != uiCache.radarPresent) {
    lcd.fillRect(230, 5, 86, 20, topBg);
    lcd.setTextSize(1);
    if (radarPresent) {
      lcd.fillCircle(240, 15, 4, TFT_GREEN);
      lcd.setTextColor(TFT_GREEN, topBg);
      lcd.drawString("CO NGUOI", 249, 9);
    } else {
      lcd.fillCircle(240, 15, 4, TFT_DARKGRAY);
      lcd.setTextColor(TFT_LIGHTGRAY, topBg);
      lcd.drawString("TRONG", 249, 9);
    }
    uiCache.radarPresent = radarPresent;
  }

  // ---------------------------------------------------------
  // 2. CARD THIẾT BỊ & NÚT ĐÈN / QUẠT
  // ---------------------------------------------------------
  bool isLampOn = (targetBr > 0 || currentBr > 0);

  if (firstDraw || currentBr != uiCache.currentBr || isLampOn != uiCache.isLampOn) {
    int percent = map(currentBr, 0, MAX_BRIGHTNESS, 0, 100);
    lcd.fillRect(12, 55, 156, 12, cardBg);
    lcd.setTextSize(1);

    char lampStr[32];
    if (isLampOn) {
      snprintf(lampStr, sizeof(lampStr), "DEN: BAT (%d%%)", percent);
      lcd.setTextColor(lcd.color565(255, 215, 0), cardBg);
    } else {
      snprintf(lampStr, sizeof(lampStr), "DEN: DANG TAT");
      lcd.setTextColor(TFT_DARKGRAY, cardBg);
    }
    lcd.drawString(lampStr, 12, 57);

    // Thanh progress bar độ sáng
    int barX = 12, barY = 70, barW = 156, barH = 8;
    lcd.drawRoundRect(barX, barY, barW, barH, 2, TFT_DARKGRAY);
    int fillW = map(currentBr, 0, MAX_BRIGHTNESS, 0, barW - 4);
    if (fillW > 0) {
      uint16_t fillCol = (currentBr <= NIGHT_MODE) ? lcd.color565(255, 140, 0) : lcd.color565(255, 220, 50);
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
    lcd.fillRect(12, 83, 156, 13, cardBg);
    lcd.setTextSize(1);
    if (fanOn) {
      lcd.setTextColor(lcd.color565(0, 220, 255), cardBg);
      lcd.drawString("QUAT: DANG BAT", 12, 85);
      lcd.fillCircle(160, 89, 4, lcd.color565(0, 220, 255));
    } else {
      lcd.setTextColor(TFT_DARKGRAY, cardBg);
      lcd.drawString("QUAT: DANG TAT", 12, 85);
      lcd.fillCircle(160, 89, 4, TFT_DARKGRAY);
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
                     (uiCache.modeName == nullptr) || (strcmp(modeName, uiCache.modeName) != 0);
  if (modeChanged) {
    lcd.fillRect(12, 104, 156, 36, cardBg);
    lcd.setTextSize(1);
    lcd.setTextColor(TFT_LIGHTGRAY, cardBg);
    char modeTitle[32];
    snprintf(modeTitle, sizeof(modeTitle), "Che do: %s", isManual ? "THU CONG" : "TU DONG");
    lcd.drawString(modeTitle, 12, 106);

    lcd.setTextColor(lcd.color565(160, 180, 210), cardBg);
    lcd.drawString(modeName, 12, 120);

    uiCache.isManual = isManual;
    uiCache.modeName = modeName;
  }

  // ---------------------------------------------------------
  // 3. CARD THỜI TIẾT REAL-TIME (chỉ vẽ khi có dữ liệu mới)
  // ---------------------------------------------------------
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

inline int checkTouchButton(uint16_t x, uint16_t y) {
  if (y >= 170 && y <= 238) {
    if (x >= 4   && x <= 78)  return 1; // Nút 1: ĐÈN Bật/Tắt
    if (x >= 80  && x <= 154) return 2; // Nút 2: QUẠT Bật/Tắt
    if (x >= 156 && x <= 230) return 3; // Nút 3: CHẾ ĐỘ NGỦ ĐÊM
    if (x >= 232 && x <= 274) return 4; // Nút 4: GIẢM SÁNG
    if (x >= 276 && x <= 318) return 5; // Nút 5: TĂNG SÁNG
  }
  return 0;
}

#endif