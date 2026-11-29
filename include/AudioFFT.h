#ifndef AUDIO_FFT_H
#define AUDIO_FFT_H

#include "Config.h"

inline const int SAMPLES = 256;
inline float vReal[SAMPLES];
inline float vImag[SAMPLES];
inline ArduinoFFT<float> FFT = ArduinoFFT<float>(vReal, vImag, SAMPLES, 44100.0);

inline float targetHeights[16] = {0};
inline float currentHeights[16] = {0};
inline int peakHeights[16] = {0}; 
inline float peakDelay[16] = {0}; 

inline float runningMax = 1.0f;          
inline float adaptiveNoiseFloor = 0.04f;
inline float prevBassEnergy = 0.0f;
inline const float NOISE_GATE = 0.04f;
inline uint16_t bgColor = 0x0000; 

inline float sensitivityDamping = 0.995f; 
inline float gainMultiplier = 1.25f;       
inline uint16_t hueShift = 0; 

#define MAX_PARTICLES 20
inline float pX[MAX_PARTICLES], pY[MAX_PARTICLES];
inline float pVX[MAX_PARTICLES], pVY[MAX_PARTICLES];
inline float pLife[MAX_PARTICLES] = {0}; 
inline uint16_t pColor[MAX_PARTICLES];

inline int startBin[16] = {1, 2, 3, 4, 5, 7, 9, 12, 16, 21, 27, 34, 43, 54, 68, 86};
inline int endBin[16]   = {1, 2, 3, 4, 6, 8, 11, 15, 20, 26, 33, 42, 53, 67, 85, 127};

inline const float colWeight[16] = {
  1.00f, 1.00f, 1.05f, 1.10f, 1.20f, 1.30f, 1.40f, 1.50f, 
  1.65f, 1.80f, 2.00f, 2.20f, 2.50f, 2.80f, 3.20f, 3.80f  
};

inline uint16_t HsvToRgb565(int h, uint8_t s, uint8_t v) {
  h = ((h % 360) + 360) % 360;
  float r = 0, g = 0, b = 0;
  float h_f = h / 60.0f; float s_f = s / 255.0f; float v_f = v / 255.0f;
  int i = (int)floorf(h_f); float f = h_f - i;
  float p = v_f * (1.0f - s_f); float q = v_f * (1.0f - s_f * f); float t = v_f * (1.0f - s_f * (1.0f - f));
  switch (i % 6) {
    case 0: r = v_f; g = t; b = p; break; case 1: r = q; g = v_f; b = p; break;
    case 2: r = p; g = v_f; b = t; break; case 3: r = p; g = q; b = v_f; break;
    case 4: r = t; g = p; b = v_f; break; case 5: r = v_f; g = p; b = q; break;
  }
  return (((uint8_t)(r * 255) & 0xF8) << 8) | (((uint8_t)(g * 255) & 0xFC) << 3) | ((uint8_t)(b * 255) >> 3);
}

inline void spawnParticles(int x, int y, uint16_t color) {
  int spawned = 0;
  for (int i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] <= 0.0f) {
      pX[i] = x + 1; pY[i] = y;
      pVX[i] = ((float)rand() / RAND_MAX) * 2.0f - 1.0f;  
      pVY[i] = -((float)rand() / RAND_MAX) * 1.5f - 0.5f; 
      pLife[i] = (float)random(5, 10);                         
      pColor[i] = color;
      spawned++;
      if (spawned >= 2) break; 
    }
  }
}

inline void processAudioFFT() {
  for (int i = 0; i < SAMPLES; i++) {
    if (!isfinite(vReal[i])) vReal[i] = 0.0f;
    vImag[i] = 0.0f;
  }
  FFT.dcRemoval();
  FFT.windowing(FFT_WIN_TYP_HAMMING, FFT_FORWARD);
  FFT.compute(FFT_FORWARD);
  FFT.complexToMagnitude();

  float currentFrameMax = 0.0f;
  float columnSums[16] = {0}; 

  for (int col = 0; col < 16; col++) {
    float sum = 0.0f; int count = 0;
    for (int b = startBin[col]; b <= endBin[col]; b++) { sum += vReal[b]; count++; }
    columnSums[col] = (sum / max(1, count)) * colWeight[col]; 
    if (columnSums[col] > currentFrameMax) currentFrameMax = columnSums[col];
  }

  // Theo dõi nền nhiễu thích nghi để không nhảy vạch khi nhạc rất nhỏ/im lặng
  if (currentFrameMax < adaptiveNoiseFloor * 1.6f) {
    adaptiveNoiseFloor = adaptiveNoiseFloor * 0.97f + currentFrameMax * 0.03f;
  } else {
    adaptiveNoiseFloor = adaptiveNoiseFloor * 0.999f + currentFrameMax * 0.001f;
  }
  float floorGate = max(NOISE_GATE, adaptiveNoiseFloor * 1.35f);

  if (currentFrameMax > runningMax) { runningMax = currentFrameMax; } 
  else { runningMax *= sensitivityDamping; if (runningMax < 0.06f) runningMax = 0.06f; }

  // Beat onset dựa trên biến thiên năng lượng dải trầm (cột 0..1)
  float bassEnergy = (columnSums[0] + columnSums[1] * 0.7f);
  float bassFlux = bassEnergy - prevBassEnergy;
  prevBassEnergy = prevBassEnergy * 0.72f + bassEnergy * 0.28f;
  bgColor = (bassFlux > runningMax * 0.35f && bassEnergy > runningMax * 0.65f) ? matrix.Color(12, 0, 24) : 0x0000; 

  for (int col = 0; col < 16; col++) {
    if (columnSums[col] > floorGate) {
      float norm = (columnSums[col] - floorGate * 0.5f) / max(0.05f, runningMax);
      targetHeights[col] = constrain(norm * 16.0f * gainMultiplier, 0.0f, 16.0f);
    } else {
      targetHeights[col] = 0.0f;
    }
  }
}

inline void renderVisualizerFrame() {
  static unsigned long lastVisMs = 0;
  unsigned long nowMs = millis();
  float dtScale = (lastVisMs == 0) ? 1.0f : constrain((float)(nowMs - lastVisMs) / 22.22f, 0.25f, 2.5f);
  lastVisMs = nowMs;

  hueShift = (hueShift + max(1, (int)roundf(2.0f * speedFactor * dtScale))) % 360;
  matrix.fillScreen(bgColor); 

  float attackK = min(0.85f, 0.45f * dtScale);
  float decayK = min(0.65f, 0.20f * dtScale);

  for (int col = 0; col < 16; col++) {
    if (targetHeights[col] > currentHeights[col]) currentHeights[col] += (targetHeights[col] - currentHeights[col]) * attackK;
    else currentHeights[col] += (targetHeights[col] - currentHeights[col]) * decayK;

    int x = col * 2; int h = constrain((int)currentHeights[col], 0, 16);
    uint16_t colColor = HsvToRgb565((hueShift + (col * 22)) % 360, 255, 255);

    if (targetHeights[col] > currentHeights[col] + 3.0f && h > 8) spawnParticles(x, 16 - h, colColor);

    if (h >= peakHeights[col]) { peakHeights[col] = h; peakDelay[col] = 3.0f; } 
    else {
      if (peakDelay[col] > 0.0f) peakDelay[col] -= dtScale;
      else if (peakHeights[col] > 0) peakHeights[col] -= 1;
    }

    if (h > 0) matrix.fillRect(x, 16 - h, 2, h, colColor); 
    int peakY = 16 - peakHeights[col];
    if (peakHeights[col] > 0 && peakY >= 0 && peakY < 16) matrix.drawFastHLine(x, peakY, 2, matrix.Color(255, 255, 255)); 
  }

  for (int i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] > 0.0f) {
      pX[i] += pVX[i] * dtScale;
      pY[i] += pVY[i] * dtScale;
      pVY[i] += 0.2f * dtScale;
      pLife[i] -= dtScale;
      if (pX[i] < 0 || pX[i] > 31 || pY[i] < 0 || pY[i] > 15 || pLife[i] <= 0.0f) pLife[i] = 0.0f;
      else matrix.drawPixel((int)pX[i], (int)pY[i], pColor[i]);
    }
  }
  showMatrixSafe();
}

#endif