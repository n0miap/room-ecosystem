#ifndef EFFECTS_H
#define EFFECTS_H

#include "Config.h"
#include "AudioFFT.h"

// --- SPRITES & BITMASKS ---
float carX = -12.0; int topPage = 0; uint16_t carHue = 0;
int topScrollX = 32; unsigned long lastTopScrollTime = 0; const int TOP_SCROLL_SPEED = 30;      

const uint8_t f1CarSprite[5][10] = {
  {0, 0, 0, 0, 1, 0, 0, 0, 0, 0}, {2, 1, 1, 1, 3, 1, 0, 0, 0, 0}, 
  {1, 1, 1, 1, 1, 1, 1, 1, 1, 1}, {2, 1, 0, 0, 0, 0, 0, 0, 1, 2}, {0, 0, 0, 0, 0, 0, 0, 0, 1, 0}  
};

inline void drawBitmask8x8(int x, int y, const uint8_t* bmp, uint16_t color) {
  for(int i=0; i<8; i++) for(int j=0; j<8; j++) if(bmp[i] & (1 << (7 - j))) matrix.drawPixel(x+j, y+i, color);
}

const uint8_t bmp_nyan_cat[8]     = {0x00, 0x81, 0xDB, 0xFF, 0xFF, 0x7E, 0x42, 0x00};

// --- THEME 0: F1 DASHBOARD ---
inline void drawF1Car(int startX, int startY) {
  carHue = (carHue + 4) % 360;
  uint16_t bodyColor = HsvToRgb565(carHue, 255, 255);
  for (int r = 0; r < 5; r++) for (int c = 0; c < 10; c++) {
    int px = startX + c, py = startY + r;
    if (px >= 0 && px < 32 && py >= 0 && py < 16) {
      if (f1CarSprite[r][c] == 1) matrix.drawPixel(px, py, bodyColor);
      else if (f1CarSprite[r][c] == 2) matrix.drawPixel(px, py, matrix.Color(120, 120, 120));
      else if (f1CarSprite[r][c] == 3) matrix.drawPixel(px, py, matrix.Color(255, 220, 0));
    }
  }
}

inline void renderStandbyDashboard() {
  matrix.fillScreen(0); String currentText = ""; uint16_t textColor = 0xFFFF;
  if (topPage == 0) {
    textColor = matrix.Color(0, 255, 200); struct tm timeinfo;
    if (getFastLocalTime(&timeinfo)) {
      char tBuf[50]; sprintf(tBuf, "%02d:%02d - %02d/%02d/%04d - %dC (Mua %d%%)", timeinfo.tm_hour, timeinfo.tm_min, timeinfo.tm_mday, timeinfo.tm_mon + 1, timeinfo.tm_year + 1900, currentTemp, rainChance);
      currentText = String(tBuf);
    } else currentText = "12:34 - 26/07/2026 - 28C (Mua 0%)";
  } 
  else if (topPage == 1) { textColor = matrix.Color(150, 255, 0); currentText = f1LastWinText; }
  else if (topPage == 2) { textColor = matrix.Color(255, 50, 50); currentText = f1CountdownText; } 
  else if (topPage == 3) { textColor = matrix.Color(255, 215, 0); currentText = f1WdcText; }
  else if (topPage == 4) { textColor = matrix.Color(0, 150, 255); currentText = f1WccText; }

  int textWidth = currentText.length() * 6;
  if (millis() - lastTopScrollTime > TOP_SCROLL_SPEED) {
    lastTopScrollTime = millis(); topScrollX--; 
    if (topScrollX < -textWidth) { topScrollX = 32; topPage = (topPage + 1) % 5; }
  }
  carX += 0.6f; if (carX > 36) carX = -12; drawF1Car((int)carX, 9); 
  for (int x = 0; x < 32; x += 4) matrix.drawFastHLine(x, 15, 2, matrix.Color(40, 40, 40));
  matrix.setCursor(topScrollX, 0); matrix.setTextColor(textColor); matrix.print(currentText);
  matrix.show();
}

// --- THEME 1: LỬA ---
uint8_t heat[32][16];
inline void renderFireEffect() {
  for (int x = 0; x < 32; x++) for (int y = 0; y < 15; y++) {
    heat[x][y] = (heat[x][y + 1] + heat[(x + 1) % 32][y + 1] + heat[(x - 1 + 32) % 32][y + 1]) / 3.1f;
    if (heat[x][y] > 2) heat[x][y] -= random(0, 3);
  }
  for (int x = 0; x < 32; x++) if (random(0, 100) < 60) heat[x][15] = random(180, 255);
  for (int x = 0; x < 32; x++) for (int y = 0; y < 16; y++) {
    uint8_t h = heat[x][y]; uint16_t c = 0;
    if (h > 180) c = matrix.Color(255, 255, h - 180);
    else if (h > 80) c = matrix.Color(255, (h - 80) * 2, 0);
    else if (h > 10) c = matrix.Color(h * 2, 0, 0);
    matrix.drawPixel(x, y, c);
  }
  matrix.show();
}

// --- THEME 2: MƯA ---
int dropY[32] = {0}, dropSpeed[32] = {0};
inline void renderRainEffect() {
  matrix.fillScreen(0);
  for (int x = 0; x < 32; x++) {
    if (dropSpeed[x] == 0) { if (random(0, 30) == 1) { dropY[x] = 0; dropSpeed[x] = random(1, 3); } } 
    else { dropY[x] += dropSpeed[x]; if (dropY[x] > 20) dropSpeed[x] = 0; }
    if (dropSpeed[x] > 0) {
      int y = dropY[x];
      if (y < 16) matrix.drawPixel(x, y, 0xFFFF);
      if (y - 1 >= 0 && y - 1 < 16) matrix.drawPixel(x, y - 1, matrix.Color(0, 255, 100));
      if (y - 2 >= 0 && y - 2 < 16) matrix.drawPixel(x, y - 2, matrix.Color(0, 100, 40));
    }
  }
  matrix.show();
}

// --- THEME 3: SÓNG BIỂN (OCEAN WAVES) ---
inline void renderOceanWavesEffect() {
  matrix.fillScreen(0);
  unsigned long t = millis();
  for (int x = 0; x < 32; x++) {
    int y1 = 10 + sin((x * 0.4) + (t * 0.003)) * 2;
    int y2 = 12 + cos((x * 0.5) + (t * 0.004)) * 2;
    matrix.drawFastVLine(x, y1, 16 - y1, matrix.Color(0, 50, 255)); 
    matrix.drawPixel(x, y1, 0xFFFF);
    matrix.drawFastVLine(x, y2, 16 - y2, matrix.Color(0, 150, 255)); 
    matrix.drawPixel(x, y2, 0xFFFF);
  }
  matrix.show();
}

// --- THEME 4: NYAN CAT ---
inline void renderNyanCatEffect() {
  matrix.fillScreen(0);
  unsigned long t = millis();
  uint16_t colors[6] = { 
    matrix.Color(255, 0, 0), 
    matrix.Color(255, 128, 0), 
    matrix.Color(255, 255, 0), 
    matrix.Color(0, 255, 0), 
    matrix.Color(0, 0, 255), 
    matrix.Color(128, 0, 255) 
  };
  for (int x = 0; x < 12; x++) {
    for (int i = 0; i < 6; i++) {
      matrix.drawPixel(x, 5 + i + (((x + t / 100) / 2) % 2), colors[i]);
    }
  }
  drawBitmask8x8(12, 4 + (t / 150) % 2, bmp_nyan_cat, matrix.Color(255, 200, 200));
  matrix.show();
}

inline void renderStandbyThemeManager() {
  switch (standbyTheme) {
    case 0: renderStandbyDashboard(); break; 
    case 1: renderFireEffect(); break;       
    case 2: renderRainEffect(); break;       
    case 3: renderOceanWavesEffect(); break;   
    case 4: renderNyanCatEffect(); break;
  }
}

#endif