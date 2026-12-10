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
      char fbBuf[48];
      snprintf(fbBuf, sizeof(fbBuf), "--:-- - %dC (Mua %d%%)", (int)currentTemp, (int)rainChance);
      currentText = String(fbBuf);
    }
  } 
  else if (topPage == 1) { textColor = matrix.Color(150, 255, 0); currentText = getF1Line(1); }
  else if (topPage == 2) { textColor = matrix.Color(255, 50, 50); currentText = getF1Line(2); } 
  else if (topPage == 3) { textColor = matrix.Color(255, 215, 0); currentText = getF1Line(3); }
  else if (topPage == 4) { textColor = matrix.Color(0, 150, 255); currentText = getF1Line(4); }
  else if (topPage == 5) {
    textColor = matrix.Color(70, 255, 180);
    currentText = buildFftFavoritesTickerLine();
    if (currentText.length() == 0) {
      topPage = 0;
      textColor = matrix.Color(0, 255, 200);
      currentText = "NHA " + String(currentTemp) + "C (" + String(rainChance) + "%)";
    }
  }

  int textWidth = currentText.length() * 6;
  unsigned long scrollDelay = (unsigned long)max(5.0f, (float)TOP_SCROLL_SPEED / max(0.1f, (float)speedFactor));
  if (millis() - lastTopScrollTime > scrollDelay) {
    lastTopScrollTime = millis(); 
    topScrollX--; 
    if (topScrollX < -textWidth) { 
      topScrollX = 32; 
      int pageCount = (buildFftFavoritesTickerLine().length() > 0) ? 6 : 5;
      topPage = (topPage + 1) % pageCount;
    }
  }

  carX += 0.6f * speedFactor; 
  if (carX > 36) carX = -12; 
  drawF1Car((int)carX, 9); 
  for (int x = 0; x < 32; x += 4) matrix.drawFastHLine(x, 15, 2, matrix.Color(40, 40, 40));
  matrix.setCursor(topScrollX, 0); 
  matrix.setTextColor(textColor); 
  matrix.print(currentText);
  showMatrixSafe();
}

// --- THEME 1: LỬA (Ổn định ở mọi tốc độ 10%..200%, không tràn byte / vỡ pixel) ---
inline uint8_t heat[32][16];
inline unsigned long lastFireStepMs = 0;
inline float fireStepAccum = 0.0f;
inline uint8_t lastFireDrawnHwBr = 255;

inline void stepFireSimulation() {
  // 1. Lan truyền & làm nguội nhiệt hướng lên trên (luôn chia 4 => không bao giờ vượt 255)
  for (int y = 0; y < 15; y++) {
    int minCool = (y < 6) ? 14 : 7;
    int maxCool = (y < 6) ? 30 : 20;
    for (int x = 0; x < 32; x++) {
      int below = (int)heat[x][y + 1] * 2
                + (int)heat[(x + 1) & 31][y + 1]
                + (int)heat[(x + 31) & 31][y + 1];
      int cooled = (below >> 2) - random(minCool, maxCool);
      heat[x][y] = (cooled > 0) ? (uint8_t)cooled : 0;
    }
  }

  // 2. Tạo tàn lửa ở hàng đáy (y = 15) rồi làm mịn nhẹ theo chiều ngang
  for (int x = 0; x < 32; x++) {
    if (random(0, 100) < 58) {
      int spark = (int)heat[x][15] + random(90, 175);
      heat[x][15] = (spark > 248) ? 248 : (uint8_t)spark;
    } else {
      int decay = random(16, 36);
      heat[x][15] = (heat[x][15] > decay) ? (uint8_t)(heat[x][15] - decay) : 40;
    }
  }
  uint8_t baseRow[32];
  for (int x = 0; x < 32; x++) {
    baseRow[x] = (uint8_t)(((int)heat[x][15] * 2 + (int)heat[(x + 1) & 31][15] + (int)heat[(x + 31) & 31][15]) >> 2);
  }
  for (int x = 0; x < 32; x++) heat[x][15] = baseRow[x];
}

inline void renderFireEffect() {
  unsigned long now = millis();
  bool forceDraw = false;
  if (lastFireStepMs == 0 || now - lastFireStepMs > 250UL) {
    lastFireStepMs = now;
    fireStepAccum = 1.0f;
    forceDraw = true;
  } else {
    float dt = (float)(now - lastFireStepMs);
    lastFireStepMs = now;
    float spd = constrain((float)speedFactor, 0.1f, 2.0f);
    // 100% = ~26 bước/giây (38ms/bước); 200% = ~52 bước/giây — tăng tốc nhịp cháy thay vì bóp hệ số làm nguội
    fireStepAccum += (dt * spd) / 38.0f;
    if (fireStepAccum > 2.0f) fireStepAccum = 2.0f;
  }

  bool stepped = false;
  while (fireStepAccum >= 1.0f) {
    stepFireSimulation();
    fireStepAccum -= 1.0f;
    stepped = true;
  }

  if (!stepped && !forceDraw && lastFireDrawnHwBr == fftLastHwBr) {
    return;
  }
  lastFireDrawnHwBr = fftLastHwBr;

  for (int x = 0; x < 32; x++) {
    for (int y = 0; y < 16; y++) {
      uint8_t h = heat[x][y];
      uint16_t c = 0;
      if (h > 195) {
        uint8_t b = (uint8_t)(((int)(h - 195) * 105) / 60);
        uint8_t g = (uint8_t)(215 + (((int)(h - 195) * 35) / 60));
        c = matrix.Color(255, g, b);
      } else if (h > 95) {
        uint8_t g = (uint8_t)(((int)(h - 95) * 215) / 100);
        c = matrix.Color(255, g, 0);
      } else if (h > 16) {
        uint8_t r = (uint8_t)(((int)(h - 16) * 255) / 79);
        c = matrix.Color(r, 0, 0);
      }
      matrix.drawPixel(x, y, c);
    }
  }
  showMatrixSafe();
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
  showMatrixSafe();
}

// --- THEME 3: SÓNG BIỂN (OCEAN WAVES) ---
inline void renderOceanWavesEffect() {
  matrix.fillScreen(0);
  static unsigned long lastMs = 0;
  static float wavePhase = 0.0f;
  unsigned long now = millis();
  float dtSec = (lastMs == 0) ? 0.033f : min(0.1f, (float)(uint32_t)(now - lastMs) / 1000.0f);
  lastMs = now;
  wavePhase = fmodf(wavePhase + dtSec * speedFactor, 6283.185f);
  for (int x = 0; x < 32; x++) {
    int y1 = 10 + sinf((x * 0.4f) + (wavePhase * 3.0f)) * 2;
    int y2 = 12 + cosf((x * 0.5f) + (wavePhase * 4.0f)) * 2;
    matrix.drawFastVLine(x, y1, 16 - y1, matrix.Color(0, 50, 255)); 
    matrix.drawPixel(x, y1, 0xFFFF);
    matrix.drawFastVLine(x, y2, 16 - y2, matrix.Color(0, 150, 255)); 
    matrix.drawPixel(x, y2, 0xFFFF);
  }
  showMatrixSafe();
}

// --- THEME 4: NYAN CAT ---
inline void renderNyanCatEffect() {
  matrix.fillScreen(0);
  static unsigned long lastMs = 0;
  static float nyanPhase = 0.0f;
  unsigned long now = millis();
  float dtSec = (lastMs == 0) ? 0.033f : min(0.1f, (float)(uint32_t)(now - lastMs) / 1000.0f);
  lastMs = now;
  nyanPhase = fmodf(nyanPhase + dtSec * speedFactor, 600.0f);
  int step100 = (int)(nyanPhase * 10.0f);
  int step150 = (int)(nyanPhase * (1000.0f / 150.0f));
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
      matrix.drawPixel(x, 5 + i + (((x + step100) / 2) % 2), colors[i]);
    }
  }
  drawBitmask8x8(12, 4 + (step150 % 2), bmp_nyan_cat, matrix.Color(255, 200, 200));
  showMatrixSafe();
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
  static unsigned long lastCakeMs = 0;
  static float cakePhase = 0.0f;
  unsigned long nowCake = millis();
  float dtCake = (lastCakeMs == 0) ? 0.033f : min(0.1f, (float)(uint32_t)(nowCake - lastCakeMs) / 1000.0f);
  lastCakeMs = nowCake;
  cakePhase = fmodf(cakePhase + dtCake * 6.0f * speedFactor, 6283.185f);
  float pulse = (sinf(cakePhase) + 1.0f) * 0.5f;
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

  showMatrixSafe();
}

// --- CHẾ ĐỘ ĐÊM TỐI GIẢN: ĐỒNG HỒ ĐỎ/CAM ẤM (BLUE = 0) ---
inline void renderNightClockEffect() {
  matrix.fillScreen(0);
  struct tm timeinfo;
  if (getFastLocalTime(&timeinfo)) {
    char hhStr[4], mmStr[4];
    snprintf(hhStr, sizeof(hhStr), "%02d", timeinfo.tm_hour);
    snprintf(mmStr, sizeof(mmStr), "%02d", timeinfo.tm_min);

    uint16_t amberCol = matrix.Color(255, 55, 0); // Đỏ cam ấm, không ánh sáng xanh
    matrix.setTextSize(1);
    matrix.setTextColor(amberCol);
    matrix.setCursor(3, 4);
    matrix.print(hhStr);
    matrix.setCursor(18, 4);
    matrix.print(mmStr);

    // Dấu hai chấm ở giữa nhấp nháy dịu mỗi giây
    bool colonBright = ((millis() / 1000) % 2 == 0);
    uint16_t colonCol = colonBright ? matrix.Color(255, 65, 0) : matrix.Color(80, 12, 0);
    matrix.drawPixel(15, 6, colonCol);
    matrix.drawPixel(15, 10, colonCol);
  } else {
    matrix.drawPixel(15, 7, matrix.Color(120, 20, 0));
    matrix.drawPixel(16, 7, matrix.Color(120, 20, 0));
  }
  showMatrixSafe();
}

// --- MINI FONT 3x5 CHO THEME 6 ---
inline void drawMini3x5Char(int x, int y, char c, uint16_t col) {
  uint8_t rows[5] = {0, 0, 0, 0, 0}; // 3 bit thấp mỗi hàng
  if (c == 'o') {
    rows[0]=6; rows[1]=6; rows[2]=0; rows[3]=0; rows[4]=0;
  } else {
    if (c >= 'a' && c <= 'z') c = (char)(c - 'a' + 'A');
    switch (c) {
      case '0': rows[0]=7; rows[1]=5; rows[2]=5; rows[3]=5; rows[4]=7; break;
      case '1': rows[0]=2; rows[1]=6; rows[2]=2; rows[3]=2; rows[4]=7; break;
      case '2': rows[0]=7; rows[1]=1; rows[2]=7; rows[3]=4; rows[4]=7; break;
      case '3': rows[0]=7; rows[1]=1; rows[2]=7; rows[3]=1; rows[4]=7; break;
      case '4': rows[0]=5; rows[1]=5; rows[2]=7; rows[3]=1; rows[4]=1; break;
      case '5': rows[0]=7; rows[1]=4; rows[2]=7; rows[3]=1; rows[4]=7; break;
      case '6': rows[0]=7; rows[1]=4; rows[2]=7; rows[3]=5; rows[4]=7; break;
      case '7': rows[0]=7; rows[1]=1; rows[2]=1; rows[3]=2; rows[4]=2; break;
      case '8': rows[0]=7; rows[1]=5; rows[2]=7; rows[3]=5; rows[4]=7; break;
      case '9': rows[0]=7; rows[1]=5; rows[2]=7; rows[3]=1; rows[4]=7; break;
      case 'A': rows[0]=2; rows[1]=5; rows[2]=7; rows[3]=5; rows[4]=5; break;
      case 'B': rows[0]=6; rows[1]=5; rows[2]=6; rows[3]=5; rows[4]=6; break;
      case 'C': rows[0]=7; rows[1]=4; rows[2]=4; rows[3]=4; rows[4]=7; break;
      case 'D': rows[0]=6; rows[1]=5; rows[2]=5; rows[3]=5; rows[4]=6; break;
      case 'E': rows[0]=7; rows[1]=4; rows[2]=6; rows[3]=4; rows[4]=7; break;
      case 'F': rows[0]=7; rows[1]=4; rows[2]=6; rows[3]=4; rows[4]=4; break;
      case 'G': rows[0]=7; rows[1]=4; rows[2]=5; rows[3]=5; rows[4]=7; break;
      case 'H': rows[0]=5; rows[1]=5; rows[2]=7; rows[3]=5; rows[4]=5; break;
      case 'I': rows[0]=7; rows[1]=2; rows[2]=2; rows[3]=2; rows[4]=7; break;
      case 'J': rows[0]=1; rows[1]=1; rows[2]=1; rows[3]=5; rows[4]=7; break;
      case 'K': rows[0]=5; rows[1]=5; rows[2]=6; rows[3]=5; rows[4]=5; break;
      case 'L': rows[0]=4; rows[1]=4; rows[2]=4; rows[3]=4; rows[4]=7; break;
      case 'M': rows[0]=5; rows[1]=7; rows[2]=7; rows[3]=5; rows[4]=5; break;
      case 'N': rows[0]=5; rows[1]=7; rows[2]=7; rows[3]=7; rows[4]=5; break;
      case 'O': rows[0]=7; rows[1]=5; rows[2]=5; rows[3]=5; rows[4]=7; break;
      case 'P': rows[0]=7; rows[1]=5; rows[2]=7; rows[3]=4; rows[4]=4; break;
      case 'Q': rows[0]=7; rows[1]=5; rows[2]=5; rows[3]=7; rows[4]=3; break;
      case 'R': rows[0]=6; rows[1]=5; rows[2]=6; rows[3]=5; rows[4]=5; break;
      case 'S': rows[0]=7; rows[1]=4; rows[2]=7; rows[3]=1; rows[4]=7; break;
      case 'T': rows[0]=7; rows[1]=2; rows[2]=2; rows[3]=2; rows[4]=2; break;
      case 'U': rows[0]=5; rows[1]=5; rows[2]=5; rows[3]=5; rows[4]=7; break;
      case 'V': rows[0]=5; rows[1]=5; rows[2]=5; rows[3]=5; rows[4]=2; break;
      case 'W': rows[0]=5; rows[1]=5; rows[2]=7; rows[3]=7; rows[4]=5; break;
      case 'X': rows[0]=5; rows[1]=5; rows[2]=2; rows[3]=5; rows[4]=5; break;
      case 'Y': rows[0]=5; rows[1]=5; rows[2]=2; rows[3]=2; rows[4]=2; break;
      case 'Z': rows[0]=7; rows[1]=1; rows[2]=2; rows[3]=4; rows[4]=7; break;
      case '-': rows[0]=0; rows[1]=0; rows[2]=7; rows[3]=0; rows[4]=0; break;
      case '+': rows[0]=0; rows[1]=2; rows[2]=7; rows[3]=2; rows[4]=0; break;
      case '%': rows[0]=5; rows[1]=1; rows[2]=2; rows[3]=4; rows[4]=5; break;
      case '.': rows[0]=0; rows[1]=0; rows[2]=0; rows[3]=0; rows[4]=4; break;
      case ':': rows[0]=0; rows[1]=4; rows[2]=0; rows[3]=4; rows[4]=0; break;
      case '/': rows[0]=1; rows[1]=1; rows[2]=2; rows[3]=4; rows[4]=4; break;
      default: return;
    }
  }
  for (int r = 0; r < 5; r++) {
    for (int colBit = 0; colBit < 3; colBit++) {
      if (rows[r] & (1 << (2 - colBit))) {
        int px = x + colBit;
        int py = y + r;
        if (px >= 0 && px < 32 && py >= 0 && py < 16) {
          matrix.drawPixel(px, py, col);
        }
      }
    }
  }
}

inline int mini3x5CharWidth(char c) {
  if (c == 'o' || c == '.' || c == ':') return 2;
  if (c == ' ') return 2;
  return 3;
}

inline int mini3x5TextWidth(const char* s) {
  int w = 0;
  for (int i = 0; s[i] != '\0'; i++) {
    w += mini3x5CharWidth(s[i]);
    if (s[i + 1] != '\0') w += 1;
  }
  return w;
}

inline void drawMini3x5Text(int x, int y, const char* s, uint16_t col) {
  int cx = x;
  for (int i = 0; s[i] != '\0'; i++) {
    if (s[i] != ' ') drawMini3x5Char(cx, y, s[i], col);
    cx += mini3x5CharWidth(s[i]) + 1;
  }
}

// --- THEME 6: ĐỒNG HỒ + NHIỆT ĐỘ / MƯA (XOAY VÒNG Ở NHÀ & VỊ TRÍ ƯA THÍCH) ---
inline void renderClockWeatherMinimalEffect() {
  matrix.fillScreen(0);
  struct tm ti;
  bool hasTime = getFastLocalTime(&ti);

  char hhStr[4] = "--", mmStr[4] = "--";
  if (hasTime) {
    snprintf(hhStr, sizeof(hhStr), "%02d", ti.tm_hour);
    snprintf(mmStr, sizeof(mmStr), "%02d", ti.tm_min);
  }

  uint16_t clockCol = matrix.Color(200, 242, 255);
  matrix.setTextSize(1);
  matrix.setTextColor(clockCol);
  matrix.setCursor(3, 1);
  matrix.print(hhStr);
  matrix.setCursor(17, 1);
  matrix.print(mmStr);

  bool colonOn = ((millis() / 800) % 2 == 0);
  uint16_t colonCol = colonOn ? matrix.Color(0, 220, 255) : matrix.Color(0, 65, 95);
  matrix.drawPixel(15, 3, colonCol);
  matrix.drawPixel(15, 5, colonCol);

  char tag[18] = "NHA";
  int dispTemp = currentTemp;
  int dispRain = rainChance;
  bool showTagPhase = false;
  int slotIdx = 0;
  int totalSlots = 1;
  unsigned long elapsedMs = 0;
  getActiveFftWeatherDisplay(tag, sizeof(tag), &dispTemp, &dispRain, &showTagPhase, &slotIdx, &totalSlots, &elapsedMs);

  if (showTagPhase && elapsedMs < 2200UL) {
    bool isHome = (strcmp(tag, "NHA") == 0);
    uint16_t tagCol = isHome ? matrix.Color(0, 230, 255) : matrix.Color(70, 255, 175);
    int tw = mini3x5TextWidth(tag);
    if (tw <= 32) {
      drawMini3x5Text((32 - tw) / 2, 9, tag, tagCol);
    } else {
      int startX = 2;
      int endX = 30 - tw;
      int drawX = startX;
      if (elapsedMs > 300UL) {
        if (elapsedMs >= 1900UL) drawX = endX;
        else {
          float p = (float)(elapsedMs - 300UL) / 1600.0f;
          drawX = startX + (int)roundf(p * (float)(endX - startX));
        }
      }
      drawMini3x5Text(drawX, 9, tag, tagCol);
    }
  } else {
    char tempStr[12];
    snprintf(tempStr, sizeof(tempStr), "%doC", dispTemp);
    drawMini3x5Text(1, 9, tempStr, matrix.Color(255, 195, 45));

    char rainStr[12];
    snprintf(rainStr, sizeof(rainStr), "%d%%", constrain(dispRain, 0, 100));
    int rw = mini3x5TextWidth(rainStr);
    bool heavyRain = (dispRain >= 70);
    uint16_t rainCol = heavyRain
      ? (((millis() / 600) % 2 == 0) ? matrix.Color(60, 200, 255) : matrix.Color(20, 100, 200))
      : matrix.Color(55, 175, 255);
    drawMini3x5Text(max(16, 32 - rw), 9, rainStr, rainCol);
  }

  if (hasTime) {
    int secPx = (ti.tm_sec * 32) / 59;
    if (secPx > 0) matrix.drawFastHLine(0, 15, min(32, secPx), matrix.Color(0, 75, 95));
  }
  if (totalSlots > 1) {
    int dotX = (slotIdx * 30) / max(1, totalSlots - 1);
    matrix.drawPixel(constrain(dotX, 0, 30), 15, matrix.Color(70, 255, 175));
    matrix.drawPixel(constrain(dotX + 1, 1, 31), 15, matrix.Color(70, 255, 175));
  }
  showMatrixSafe();
}

// --- THEME 7: SAO BĂNG / TUYẾT RƠI DỊU MẮT ---
struct SnowFlake {
  float x;
  float y;
  float vy;
  uint8_t bright;
  uint8_t phase;
};
struct MeteorBolt {
  bool active;
  float x;
  float y;
  float vx;
  float vy;
  uint8_t cool;
};

inline void renderMeteorSnowEffect() {
  static bool initialized = false;
  static SnowFlake flakes[14];
  static MeteorBolt meteors[2];
  static const uint8_t starPos[4][2] = {{4, 2}, {13, 5}, {21, 1}, {28, 6}};

  if (!initialized) {
    initialized = true;
    for (int i = 0; i < 14; i++) {
      flakes[i].x = (float)random(0, 32);
      flakes[i].y = (float)random(0, 16);
      flakes[i].vy = 0.055f + (random(0, 10) / 100.0f);
      flakes[i].bright = random(65, 150);
      flakes[i].phase = random(0, 64);
    }
    for (int m = 0; m < 2; m++) {
      meteors[m].active = false;
      meteors[m].cool = random(15, 70);
    }
  }

  // Nền đêm xanh thẫm cực dịu mắt
  for (int y = 0; y < 16; y++) {
    uint8_t bgB = (uint8_t)(4 + (y / 4));
    uint8_t bgR = (uint8_t)(y / 8);
    uint16_t rowCol = matrix.Color(bgR, 2, bgB);
    matrix.drawFastHLine(0, y, 32, rowCol);
  }

  // Các ngôi sao nền lấp lánh nhẹ
  static unsigned long lastMeteorMs = 0;
  static float meteorPhase = 0.0f;
  unsigned long nowMs = millis();
  float dtMet = (lastMeteorMs == 0) ? 0.033f : min(0.1f, (float)(uint32_t)(nowMs - lastMeteorMs) / 1000.0f);
  lastMeteorMs = nowMs;
  meteorPhase = fmodf(meteorPhase + dtMet, 6283.185f);
  for (int s = 0; s < 4; s++) {
    uint8_t tw = (uint8_t)(18 + (sinf(meteorPhase * 2.0f + s * 1.7f) * 0.5f + 0.5f) * 35.0f);
    matrix.drawPixel(starPos[s][0], starPos[s][1], matrix.Color(tw / 2, tw / 2, tw));
  }

  float spd = max(0.2f, min(2.0f, (float)speedFactor));

  // Tuyết rơi dịu
  for (int i = 0; i < 14; i++) {
    flakes[i].y += flakes[i].vy * spd;
    float sway = sinf((meteorPhase * 1.5f) + flakes[i].phase) * 0.025f * spd;
    flakes[i].x += sway;
    if (flakes[i].x < 0) flakes[i].x += 32.0f;
    if (flakes[i].x >= 32.0f) flakes[i].x -= 32.0f;
    if (flakes[i].y >= 16.0f) {
      flakes[i].y = 0.0f;
      flakes[i].x = (float)random(0, 32);
      flakes[i].bright = random(65, 145);
    }
    int fx = (int)roundf(flakes[i].x) & 31;
    int fy = constrain((int)flakes[i].y, 0, 15);
    uint8_t br = flakes[i].bright;
    matrix.drawPixel(fx, fy, matrix.Color(br * 2 / 3, br * 4 / 5, br));
  }

  // Sao băng chéo nhẹ với đuôi mờ dần
  for (int m = 0; m < 2; m++) {
    if (!meteors[m].active) {
      if (meteors[m].cool > 0) meteors[m].cool--;
      else if (random(0, 100) < (int)(5 * spd + 2)) {
        meteors[m].active = true;
        meteors[m].x = (float)random(10, 31);
        meteors[m].y = (float)random(0, 4);
        meteors[m].vx = -0.42f - (random(0, 20) / 100.0f);
        meteors[m].vy = 0.24f + (random(0, 15) / 100.0f);
      }
    } else {
      for (int t = 0; t < 5; t++) {
        int tx = (int)roundf(meteors[m].x - meteors[m].vx * t * 1.4f);
        int ty = (int)roundf(meteors[m].y - meteors[m].vy * t * 1.4f);
        if (tx >= 0 && tx < 32 && ty >= 0 && ty < 16) {
          if (t == 0) {
            matrix.drawPixel(tx, ty, matrix.Color(255, 240, 200));
          } else {
            uint8_t fade = (uint8_t)max(20, 190 - t * 42);
            matrix.drawPixel(tx, ty, matrix.Color(fade / 2, fade * 3 / 4, fade));
          }
        }
      }
      meteors[m].x += meteors[m].vx * spd;
      meteors[m].y += meteors[m].vy * spd;
      if (meteors[m].x < -6.0f || meteors[m].y > 19.0f) {
        meteors[m].active = false;
        meteors[m].cool = random(40, 140);
      }
    }
  }
  showMatrixSafe();
}

// --- THEME 8: TRẠM PHÒNG NGỦ (GIỜ + NHIỆT/ẨM SHT45 + CO2 SCD40) ---
inline void renderBedroomEnvEffect() {
  matrix.fillScreen(0);
  struct tm ti;
  bool hasTime = getFastLocalTime(&ti);

  int16_t tX10;
  uint16_t hX10;
  uint16_t co2;
  uint8_t flags;
  portENTER_CRITICAL(&fftEnvMux);
  tX10 = roomTempX10;
  hX10 = roomHumX10;
  co2 = roomCo2Ppm;
  flags = envSensorFlags;
  portEXIT_CRITICAL(&fftEnvMux);

  // 1. Hàng trên: Đồng hồ HH:MM
  char hhStr[4] = "--", mmStr[4] = "--";
  if (hasTime) {
    snprintf(hhStr, sizeof(hhStr), "%02d", ti.tm_hour);
    snprintf(mmStr, sizeof(mmStr), "%02d", ti.tm_min);
  }
  matrix.setTextSize(1);
  matrix.setTextColor(matrix.Color(190, 245, 255));
  matrix.setCursor(3, 1);
  matrix.print(hhStr);
  matrix.setCursor(17, 1);
  matrix.print(mmStr);

  bool colonOn = ((millis() / 800) % 2 == 0);
  uint16_t colonCol = colonOn ? matrix.Color(0, 225, 255) : matrix.Color(0, 65, 95);
  matrix.drawPixel(15, 3, colonCol);
  matrix.drawPixel(15, 5, colonCol);

  // Chấm báo trạng thái CO2 góc trên phải
  uint16_t co2Col = matrix.Color(70, 240, 120);
  if (co2 >= 1200) {
    co2Col = (((millis() / 500) % 2) == 0) ? matrix.Color(255, 55, 55) : matrix.Color(110, 20, 20);
  } else if (co2 >= 800) {
    co2Col = matrix.Color(255, 185, 35);
  } else if (co2 == 0) {
    co2Col = matrix.Color(95, 115, 140);
  }
  if (flags & ENV_FLAG_SCD40_OK) {
    matrix.drawPixel(31, 0, co2Col);
    matrix.drawPixel(31, 1, co2Col);
  }

  // 2. Hàng dưới (y = 9..14): Luân phiên mỗi 4s giữa Nhiệt+Ẩm và CO2
  bool showCo2Phase = ((millis() / 4000UL) % 2 == 1);
  if (!showCo2Phase) {
    char tempStr[12] = "--oC";
    char humStr[12] = "--%";
    if (tX10 != -32768) {
      snprintf(tempStr, sizeof(tempStr), "%doC", (int)roundf(tX10 / 10.0f));
    }
    if (hX10 != 0xFFFF) {
      snprintf(humStr, sizeof(humStr), "%d%%", constrain((int)roundf(hX10 / 10.0f), 0, 100));
    }
    drawMini3x5Text(1, 9, tempStr, matrix.Color(255, 190, 45));
    int hw = mini3x5TextWidth(humStr);
    drawMini3x5Text(max(16, 32 - hw), 9, humStr, matrix.Color(75, 220, 255));
  } else {
    char co2Str[16];
    if (co2 > 0) snprintf(co2Str, sizeof(co2Str), "CO2 %u", (unsigned int)co2);
    else snprintf(co2Str, sizeof(co2Str), "CO2 --");
    int cw = mini3x5TextWidth(co2Str);
    drawMini3x5Text(max(0, (32 - cw) / 2), 9, co2Str, co2Col);
  }

  // Thanh tiến độ giây + chỉ báo SHT45
  if (hasTime) {
    int secPx = (ti.tm_sec * 32) / 59;
    if (secPx > 0) matrix.drawFastHLine(0, 15, min(32, secPx), co2Col);
  }
  if (flags & ENV_FLAG_SHT45_OK) {
    matrix.drawPixel(0, 0, matrix.Color(0, 210, 170));
  }
  showMatrixSafe();
}

inline void renderStandbyThemeManager() {
  if (isNightClockModeActive()) {
    renderNightClockEffect();
    return;
  }
  switch (standbyTheme) {
    case 0: renderStandbyDashboard(); break; 
    case 1: renderFireEffect(); break;       
    case 2: renderRainEffect(); break;       
    case 3: renderOceanWavesEffect(); break;   
    case 4: renderNyanCatEffect(); break;
    case 5: renderBirthdayCakeEffect(); break;
    case 6: renderClockWeatherMinimalEffect(); break;
    case 7: renderMeteorSnowEffect(); break;
    case 8: renderBedroomEnvEffect(); break;
  }
}

#endif
