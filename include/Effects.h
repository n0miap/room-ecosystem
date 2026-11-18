#ifndef EFFECTS_H
#define EFFECTS_H

#include "Config.h"
#include "AudioFFT.h"

// --- SPRITES & BITMASKS ---
inline float carX = -12.0; 
inline int topPage = 0; 
inline uint16_t carHue = 0;
inline int topScrollX = 32; 
inline unsigned long lastTopScrollTime = 0; 
inline const int TOP_SCROLL_SPEED = 30;      

inline const uint8_t f1CarSprite[5][10] = {
  {0, 0, 0, 0, 1, 0, 0, 0, 0, 0}, {2, 1, 1, 1, 3, 1, 0, 0, 0, 0}, 
  {1, 1, 1, 1, 1, 1, 1, 1, 1, 1}, {2, 1, 0, 0, 0, 0, 0, 0, 1, 2}, {0, 0, 0, 0, 0, 0, 0, 0, 1, 0}  
};

inline void drawBitmask8x8(int x, int y, const uint8_t* bmp, uint16_t color) {
  for(int i=0; i<8; i++) for(int j=0; j<8; j++) if(bmp[i] & (1 << (7 - j))) matrix.drawPixel(x+j, y+i, color);
}

inline const uint8_t bmp_nyan_cat[8] = {0x00, 0x81, 0xDB, 0xFF, 0xFF, 0x7E, 0x42, 0x00};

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
  matrix.fillScreen(0); 
  String currentText = ""; 
  uint16_t textColor = 0xFFFF;

  if (topPage == 0) {
    textColor = matrix.Color(0, 255, 200); 
    struct tm timeinfo;
    if (getFastLocalTime(&timeinfo)) {
      char tBuf[50]; 
      sprintf(tBuf, "%02d:%02d - %02d/%02d/%04d - %dC (Mua %d%%)", 
              timeinfo.tm_hour, timeinfo.tm_min, timeinfo.tm_mday, timeinfo.tm_mon + 1, timeinfo.tm_year + 1900, currentTemp, rainChance);
      currentText = String(tBuf);
    } else {
      currentText = "12:34 - 26/07/2026 - 28C (Mua 0%)";
    }
  } 
  else if (topPage == 1) { textColor = matrix.Color(150, 255, 0); currentText = f1LastWinText; }
  else if (topPage == 2) { textColor = matrix.Color(255, 50, 50); currentText = f1CountdownText; } 
  else if (topPage == 3) { textColor = matrix.Color(255, 215, 0); currentText = f1WdcText; }
  else if (topPage == 4) { textColor = matrix.Color(0, 150, 255); currentText = f1WccText; }

  int textWidth = currentText.length() * 6;
  unsigned long scrollDelay = (unsigned long)max(5.0f, (float)TOP_SCROLL_SPEED / max(0.1f, (float)speedFactor));
  if (millis() - lastTopScrollTime > scrollDelay) {
    lastTopScrollTime = millis(); 
    topScrollX--; 
    if (topScrollX < -textWidth) { 
      topScrollX = 32; 
      topPage = (topPage + 1) % 5; 
    }
  }

  carX += 0.6f * speedFactor; 
  if (carX > 36) carX = -12; 
  drawF1Car((int)carX, 9); 
  for (int x = 0; x < 32; x += 4) matrix.drawFastHLine(x, 15, 2, matrix.Color(40, 40, 40));
  matrix.setCursor(topScrollX, 0); 
  matrix.setTextColor(textColor); 
  matrix.print(currentText);
  matrix.show();
}

// --- THEME 1: LỬA ---
inline uint8_t heat[32][16];
inline void renderFireEffect() {
  float cooling = 3.1f / max(0.5f, min(2.0f, (float)speedFactor));
  for (int x = 0; x < 32; x++) for (int y = 0; y < 15; y++) {
    heat[x][y] = (heat[x][y + 1] + heat[(x + 1) % 32][y + 1] + heat[(x - 1 + 32) % 32][y + 1]) / cooling;
    if (heat[x][y] > 2) heat[x][y] -= random(0, max(2, (int)round(3.0f * speedFactor)));
  }
  int spawnProb = (int)constrain(60.0f * speedFactor, 30.0f, 95.0f);
  for (int x = 0; x < 32; x++) if (random(0, 100) < spawnProb) heat[x][15] = random(180, 255);
  for (int x = 0; x < 32; x++) for (int y = 0; y < 16; y++) {
    uint8_t h = heat[x][y]; 
    uint16_t c = 0;
    if (h > 180) c = matrix.Color(255, 255, h - 180);
    else if (h > 80) c = matrix.Color(255, (h - 80) * 2, 0);
    else if (h > 10) c = matrix.Color(h * 2, 0, 0);
    matrix.drawPixel(x, y, c);
  }
  matrix.show();
}

// --- THEME 2: MƯA ---
inline int dropY[32] = {0};
inline int dropSpeed[32] = {0};
inline void renderRainEffect() {
  matrix.fillScreen(0);
  for (int x = 0; x < 32; x++) {
    if (dropSpeed[x] == 0) { 
      int chance = max(5, (int)(30.0f / max(0.2f, (float)speedFactor)));
      if (random(0, chance) == 1) { 
        dropY[x] = 0; 
        dropSpeed[x] = max(1, (int)round(random(1, 4) * speedFactor)); 
      } 
    } 
    else { 
      dropY[x] += dropSpeed[x]; 
      if (dropY[x] > 20) dropSpeed[x] = 0; 
    }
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
  float tf = (float)t * speedFactor;
  for (int x = 0; x < 32; x++) {
    int y1 = 10 + sin((x * 0.4f) + (tf * 0.003f)) * 2;
    int y2 = 12 + cos((x * 0.5f) + (tf * 0.004f)) * 2;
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
  float tf = (float)t * speedFactor;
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
      matrix.drawPixel(x, 5 + i + (((x + (int)(tf / 100.0f)) / 2) % 2), colors[i]);
    }
  }
  drawBitmask8x8(12, 4 + ((int)(tf / 150.0f)) % 2, bmp_nyan_cat, matrix.Color(255, 200, 200));
  matrix.show();
}

// --- THEME 5: BÁNH SINH NHẬT 19 NẾN (BIRTHDAY CAKE 19 CANDLES) ---
struct CakeConfettiParticle {
  float x;
  float y;
  float vy;
  uint16_t color;
};

inline const int NUM_CAKE_CONFETTI = 12;
inline CakeConfettiParticle cakeConfetti[NUM_CAKE_CONFETTI];
inline bool cakeConfettiInit = false;

inline void initCakeConfetti() {
  for (int i = 0; i < NUM_CAKE_CONFETTI; i++) {
    if (i < 5) cakeConfetti[i].x = random(0, 4);
    else if (i < 10) cakeConfetti[i].x = random(28, 32);
    else cakeConfetti[i].x = random(4, 28);
    cakeConfetti[i].y = random(-10, 16);
    cakeConfetti[i].vy = 0.2f + (random(10, 35) / 100.0f);
    cakeConfetti[i].color = HsvToRgb565(random(0, 360), 220, 255);
  }
  cakeConfettiInit = true;
}

inline void renderBirthdayCakeEffect() {
  if (!cakeConfettiInit) initCakeConfetti();
  matrix.fillScreen(0);

  // 1. Pháo giấy Confetti rơi lấp lánh trong không khí (nhân speedFactor)
  for (int i = 0; i < NUM_CAKE_CONFETTI; i++) {
    cakeConfetti[i].y += cakeConfetti[i].vy * speedFactor;
    if (cakeConfetti[i].y >= 16.0f) {
      cakeConfetti[i].y = 0.0f;
      if (i < 5) cakeConfetti[i].x = random(0, 4);
      else if (i < 10) cakeConfetti[i].x = random(28, 32);
      else cakeConfetti[i].x = random(4, 28);
      cakeConfetti[i].color = HsvToRgb565(random(0, 360), 220, 255);
    }
    int px = (int)cakeConfetti[i].x;
    int py = (int)cakeConfetti[i].y;
    if (px >= 0 && px < 32 && py >= 0 && py < 16) {
      if (!(py >= 8 && px >= 4 && px <= 27)) {
        matrix.drawPixel(px, py, cakeConfetti[i].color);
      }
    }
  }

  // 2. Dĩa bánh kem / Đế bánh bạc ánh kim (y = 15, x = 2..29)
  for (int x = 2; x <= 29; x++) {
    if (x == 2 || x == 29) matrix.drawPixel(x, 15, matrix.Color(80, 90, 110));
    else if (x >= 8 && x <= 23) matrix.drawPixel(x, 15, matrix.Color(220, 230, 255));
    else matrix.drawPixel(x, 15, matrix.Color(140, 150, 175));
  }

  // 3. Viền ngọc trai kem trang trí chân bánh (y = 14, x = 3..28)
  for (int x = 3; x <= 28; x++) {
    if (x % 2 == 0) matrix.drawPixel(x, 14, matrix.Color(255, 255, 255));
    else matrix.drawPixel(x, 14, matrix.Color(255, 215, 210));
  }

  // 4. Thân bánh bông lan dâu tây đỏ (y = 9..13, x = 4..27)
  uint16_t spongeColor = matrix.Color(160, 35, 65);
  for (int y = 9; y <= 13; y++) {
    for (int x = 4; x <= 27; x++) {
      matrix.drawPixel(x, y, spongeColor);
    }
  }

  // 5. Lớp nhân kem sữa thơm ngon giữa tầng bánh (y = 8, x = 4..27)
  matrix.drawFastHLine(4, 8, 24, matrix.Color(255, 235, 215));

  // 6. Mặt kem vani trên đỉnh bánh (y = 4..6, x = 5..26)
  uint16_t frostingColor = matrix.Color(255, 248, 235);
  for (int y = 4; y <= 6; y++) {
    for (int x = 5; x <= 26; x++) {
      matrix.drawPixel(x, y, frostingColor);
    }
  }

  // Kem chảy mềm viền bánh (drips at y = 7)
  for (int x = 4; x <= 27; x++) {
    if (x == 5 || x == 8 || x == 11 || x == 14 || x == 17 || x == 20 || x == 23 || x == 26) {
      matrix.drawPixel(x, 7, frostingColor);
    } else {
      matrix.drawPixel(x, 7, spongeColor);
    }
  }

  // 7. Cốm nhiều màu trang trí trên thân bánh (Sprinkles)
  matrix.drawPixel(6, 9, matrix.Color(0, 240, 255));    // Xanh ngọc
  matrix.drawPixel(8, 12, matrix.Color(50, 255, 50));   // Xanh lá
  matrix.drawPixel(10, 10, matrix.Color(255, 255, 0));  // Vàng chanh
  matrix.drawPixel(21, 10, matrix.Color(255, 50, 180)); // Hồng neon
  matrix.drawPixel(23, 12, matrix.Color(255, 140, 0));  // Cam
  matrix.drawPixel(25, 9, matrix.Color(0, 240, 255));   // Xanh ngọc

  // 8. Số "19" phát sáng vàng kim lấp lánh ở trung tâm thân bánh (nhân speedFactor)
  unsigned long t = millis();
  float pulse = (sin(t * 0.006f * speedFactor) + 1.0f) * 0.5f;
  uint8_t r = 220 + (uint8_t)(pulse * 35.0f);
  uint8_t g = 170 + (uint8_t)(pulse * 50.0f);
  uint8_t b = (uint8_t)(pulse * 60.0f);
  uint16_t numColor = matrix.Color(r, g, b);

  // Số '1' (x = 12..14, y = 9..13)
  matrix.drawPixel(13, 9, numColor);
  matrix.drawPixel(12, 10, numColor); matrix.drawPixel(13, 10, numColor);
  matrix.drawPixel(13, 11, numColor);
  matrix.drawPixel(13, 12, numColor);
  matrix.drawPixel(12, 13, numColor); matrix.drawPixel(13, 13, numColor); matrix.drawPixel(14, 13, numColor);

  // Số '9' (x = 16..19, y = 9..13)
  for (int x = 16; x <= 19; x++) matrix.drawPixel(x, 9, numColor);
  matrix.drawPixel(16, 10, numColor); matrix.drawPixel(19, 10, numColor);
  for (int x = 16; x <= 19; x++) matrix.drawPixel(x, 11, numColor);
  matrix.drawPixel(19, 12, numColor);
  for (int x = 16; x <= 19; x++) matrix.drawPixel(x, 13, numColor);

  // 9. Hàng nến phía sau: 10 nến
  for (int c = 0; c < 10; c++) {
    int cx = 6 + c * 2;
    uint16_t stickColor = HsvToRgb565((c * 2 * 360) / 19, 210, 255);
    matrix.drawPixel(cx, 2, stickColor);
    matrix.drawPixel(cx, 3, stickColor);

    int flicker = random(0, 100);
    if (flicker < 25) {
      matrix.drawPixel(cx, 0, matrix.Color(255, 255, 210));
      matrix.drawPixel(cx, 1, matrix.Color(255, 140, 0));
    } else if (flicker < 80) {
      matrix.drawPixel(cx, 0, matrix.Color(255, 215, 0));
      matrix.drawPixel(cx, 1, matrix.Color(255, 100, 0));
    } else {
      matrix.drawPixel(cx, 1, matrix.Color(255, 220, 40));
    }
  }

  // 10. Hàng nến phía trước: 9 nến
  for (int c = 0; c < 9; c++) {
    int cx = 7 + c * 2;
    uint16_t stickColor = HsvToRgb565(((c * 2 + 1) * 360) / 19, 210, 255);
    matrix.drawPixel(cx, 4, stickColor);
    matrix.drawPixel(cx, 5, stickColor);

    int flicker = random(0, 100);
    if (flicker < 25) {
      matrix.drawPixel(cx, 2, matrix.Color(255, 255, 210));
      matrix.drawPixel(cx, 3, matrix.Color(255, 140, 0));
    } else if (flicker < 80) {
      matrix.drawPixel(cx, 2, matrix.Color(255, 215, 0));
      matrix.drawPixel(cx, 3, matrix.Color(255, 100, 0));
    } else {
      matrix.drawPixel(cx, 3, matrix.Color(255, 220, 40));
    }
  }

  matrix.show();
}

inline void renderStandbyThemeManager() {
  switch (standbyTheme) {
    case 0: renderStandbyDashboard(); break; 
    case 1: renderFireEffect(); break;       
    case 2: renderRainEffect(); break;       
    case 3: renderOceanWavesEffect(); break;   
    case 4: renderNyanCatEffect(); break;
    case 5: renderBirthdayCakeEffect(); break;
  }
}

#endif
