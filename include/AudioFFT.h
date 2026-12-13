#ifndef AUDIO_FFT_H
#define AUDIO_FFT_H

#include "Config.h"

inline const int SAMPLES = 256;
inline float vReal[SAMPLES];
inline float vImag[SAMPLES];
extern ArduinoFFT<float> FFT;

inline float targetHeights[16] = {0};
inline float currentHeights[16] = {0};
inline float peakHeights[16] = {0};
inline float peakVel[16] = {0};
inline float peakHoldSec[16] = {0};

inline float bandNoiseFloor[16] = {
  0.002f, 0.002f, 0.002f, 0.002f, 0.002f, 0.002f, 0.002f, 0.002f,
  0.002f, 0.002f, 0.002f, 0.002f, 0.002f, 0.002f, 0.002f, 0.002f
};
inline float prevBeatEnergy[4] = {0};
inline float fluxMean = 0.002f;
inline unsigned long lastBeatAtMs = 0;
inline unsigned long lastFftProcMs = 0;

inline float agcPeakDb = -16.0f;
inline float bgBeatPulse = 0.0f;
inline float hueShift = 0.0f;

// Chỉ số năng lượng từng dải để điều phối nhiều lớp hiệu ứng trên cùng 1 màn hình FFT
inline float bassLevel = 0.0f;
inline float midLevel = 0.0f;
inline float trebleLevel = 0.0f;
inline float shockRadius = 99.0f;
inline float shockOriginX = 15.5f;
inline float shockIntensity = 0.0f;
inline float scopeWave[32] = {0};

#define MAX_PARTICLES 36
inline float pX[MAX_PARTICLES], pY[MAX_PARTICLES];
inline float pVX[MAX_PARTICLES], pVY[MAX_PARTICLES];
inline float pLife[MAX_PARTICLES] = {0};
inline float pMaxLife[MAX_PARTICLES] = {0.35f};
inline uint8_t pHue[MAX_PARTICLES] = {0};
inline uint8_t pSat[MAX_PARTICLES] = {255};

// Phân dải 16 cột logarit phủ 172 Hz .. 16.2 kHz (44.1 kHz / 256 => ~172.3 Hz/bin)
inline const int startBin[16] = {1, 2, 3, 4, 5, 7,  9, 11, 14, 18, 23, 29, 37, 47, 60, 76};
inline const int endBin[16]   = {1, 2, 3, 4, 6, 8, 10, 13, 17, 22, 28, 36, 46, 59, 75, 94};

// Bù độ nghiêng pink-noise tự nhiên
inline const float colWeight[16] = {
  0.82f, 0.85f, 0.88f, 0.92f, 0.96f, 1.00f, 1.06f, 1.12f,
  1.18f, 1.25f, 1.32f, 1.40f, 1.50f, 1.60f, 1.72f, 1.85f
};

const float* getHannWindowLut();

uint16_t HsvToRgb565(int h, uint8_t s, uint8_t v);

void spawnParticleEx(float x, float y, float vx, float vy, float life, uint8_t hue255, uint8_t sat);

void spawnParticles(int x, float y, int colHueDeg);

void spawnBeatFirework(float ox, float oy, int baseHueDeg);

void processAudioFFT();

void renderVisualizerFrame();

#endif
