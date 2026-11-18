#ifndef AUDIO_FFT_H
#define AUDIO_FFT_H

#include "Config.h"

const int SAMPLES = 256;
float vReal[SAMPLES];
float vImag[SAMPLES];
ArduinoFFT<float> FFT = ArduinoFFT<float>(vReal, vImag, SAMPLES, 44100.0);

float targetHeights[16] = {0};
float currentHeights[16] = {0};
int peakHeights[16] = {0}; 
int peakDelay[16]   = {0}; 

float runningMax = 1.0;          
const float NOISE_GATE = 0.05;
uint16_t bgColor = 0x0000; 

float sensitivityDamping = 0.995; 
float gainMultiplier = 1.3;       
uint16_t hueShift = 0; 

#define MAX_PARTICLES 20
float pX[MAX_PARTICLES], pY[MAX_PARTICLES];
float pVX[MAX_PARTICLES], pVY[MAX_PARTICLES];
int pLife[MAX_PARTICLES] = {0}; 
uint16_t pColor[MAX_PARTICLES];

int startBin[16] = {1, 2, 3, 4, 5, 7, 9, 12, 16, 21, 27, 34, 43, 54, 68, 86};
int endBin[16]   = {1, 2, 3, 4, 6, 8, 11, 15, 20, 26, 33, 42, 53, 67, 85, 127};

const float colWeight[16] = {
  1.00f, 1.00f, 1.05f, 1.10f, 1.20f, 1.30f, 1.40f, 1.50f, 
  1.65f, 1.80f, 2.00f, 2.20f, 2.50f, 2.80f, 3.20f, 3.80f  
};

inline uint16_t HsvToRgb565(int h, uint8_t s, uint8_t v) {
  float r, g, b;
  float h_f = h / 60.0; float s_f = s / 255.0; float v_f = v / 255.0;
  int i = floor(h_f); float f = h_f - i;
  float p = v_f * (1.0 - s_f); float q = v_f * (1.0 - s_f * f); float t = v_f * (1.0 - s_f * (1.0 - f));
  switch (i % 6) {
    case 0: r = v_f; g = t; b = p; break; case 1: r = q; g = v_f; b = p; break;
    case 2: r = p; g = v_f; b = t; break; case 3: r = p; g = q; b = v_f; break;
    case 4: r = t; g = p; b = v_f; break; case 5: r = v_f; g = p; b = q; break;
  }
  return (((uint8_t)(r*255) & 0xF8) << 8) | (((uint8_t)(g*255) & 0xFC) << 3) | ((uint8_t)(b*255) >> 3);
}

inline void spawnParticles(int x, int y, uint16_t color) {
  int spawned = 0;
  for (int i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] == 0) {
      pX[i] = x + 1; pY[i] = y;
      pVX[i] = ((float)rand() / RAND_MAX) * 2.0 - 1.0;  
      pVY[i] = -((float)rand() / RAND_MAX) * 1.5 - 0.5; 
      pLife[i] = random(5, 10);                         
      pColor[i] = color;
      spawned++;
      if (spawned >= 2) break; 
    }
  }
}

inline void processAudioFFT() {
  for (int i = 0; i < SAMPLES; i++) vImag[i] = 0.0;
  FFT.windowing(FFT_WIN_TYP_HAMMING, FFT_FORWARD);
  FFT.compute(FFT_FORWARD);
  FFT.complexToMagnitude();

  float currentFrameMax = 0;
  float columnSums[16] = {0}; 

  for (int col = 0; col < 16; col++) {
    float sum = 0; int count = 0;
    for (int b = startBin[col]; b <= endBin[col]; b++) { sum += vReal[b]; count++; }
    columnSums[col] = (sum / count) * colWeight[col]; 
    if (columnSums[col] > currentFrameMax) currentFrameMax = columnSums[col];
  }

  if (currentFrameMax > runningMax) { runningMax = currentFrameMax; } 
  else { runningMax *= sensitivityDamping; if (runningMax < 0.04) runningMax = 0.04; }

  bgColor = (columnSums[0] > runningMax * 0.82) ? matrix.Color(12, 0, 24) : 0x0000; 

  for (int col = 0; col < 16; col++) {
    if (columnSums[col] > NOISE_GATE) {
      targetHeights[col] = (columnSums[col] / runningMax) * 16.0f * gainMultiplier; 
      if (targetHeights[col] > 16.0f) targetHeights[col] = 16.0f;
    } else targetHeights[col] = 0.0f;
  }
}

inline void renderVisualizerFrame() {
  hueShift = (hueShift + max(1, (int)round(2.0f * speedFactor))) % 360;
  matrix.fillScreen(bgColor); 

  for (int col = 0; col < 16; col++) {
    if (targetHeights[col] > currentHeights[col]) currentHeights[col] += (targetHeights[col] - currentHeights[col]) * 0.45f;
    else currentHeights[col] += (targetHeights[col] - currentHeights[col]) * 0.20f;

    int x = col * 2; int h = (int)currentHeights[col];
    uint16_t colColor = HsvToRgb565((hueShift + (col * 22)) % 360, 255, 255);

    if (targetHeights[col] > currentHeights[col] + 3.0f && h > 8) spawnParticles(x, 16 - h, colColor);

    if (h >= peakHeights[col]) { peakHeights[col] = h; peakDelay[col] = 3; } 
    else { if (peakDelay[col] > 0) peakDelay[col]--; else if (peakHeights[col] > 0) peakHeights[col] -= 1; }

    if (h > 0) matrix.fillRect(x, 16 - h, 2, h, colColor); 
    int peakY = 16 - peakHeights[col];
    if (peakHeights[col] > 0 && peakY < 16) matrix.drawFastHLine(x, peakY, 2, matrix.Color(255, 255, 255)); 
  }

  for (int i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] > 0) {
      pX[i] += pVX[i]; pY[i] += pVY[i]; pVY[i] += 0.2f; pLife[i]--;
      if (pX[i] < 0 || pX[i] > 31 || pY[i] > 15 || pLife[i] <= 0) pLife[i] = 0;
      else matrix.drawPixel((int)pX[i], (int)pY[i], pColor[i]);
    }
  }
  matrix.show();
}

#endif