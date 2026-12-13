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

void drawBitmask8x8(int x, int y, const uint8_t* bmp, uint16_t color);

inline const uint8_t bmp_nyan_cat[8] = {0x00, 0x81, 0xDB, 0xFF, 0xFF, 0x7E, 0x42, 0x00};

// --- THEME 0: F1 DASHBOARD ---
void drawF1Car(int startX, int startY);

void renderStandbyDashboard();

// --- THEME 1: LỬA (Ổn định ở mọi tốc độ 10%..200%, không tràn byte / vỡ pixel) ---
inline uint8_t heat[32][16];
inline unsigned long lastFireStepMs = 0;
inline float fireStepAccum = 0.0f;
inline uint8_t lastFireDrawnHwBr = 255;

void stepFireSimulation();

void renderFireEffect();

// --- THEME 2: MƯA ---
inline int dropY[32] = {0};
inline int dropSpeed[32] = {0};
void renderRainEffect();

// --- THEME 3: SÓNG BIỂN (OCEAN WAVES) ---
void renderOceanWavesEffect();

// --- THEME 4: NYAN CAT ---
void renderNyanCatEffect();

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

void initCakeConfetti();

void renderBirthdayCakeEffect();

// --- MINI FONT 3x5 CHO THEME PHÒNG NGỦ ---
void drawMini3x5Char(int x, int y, char c, uint16_t col);

int mini3x5CharWidth(char c);

int mini3x5TextWidth(const char* s);

void drawMini3x5Text(int x, int y, const char* s, uint16_t col);

// --- THEME 6: SAO BĂNG / TUYẾT RƠI DỊU MẮT ---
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

void renderMeteorSnowEffect();

// --- THEME 7: TRẠM PHÒNG NGỦ (GIỜ + NHIỆT/ẨM SHT45 + CO2 SCD40) ---
void renderBedroomEnvEffect();

void renderStandbyThemeManager();

#endif
