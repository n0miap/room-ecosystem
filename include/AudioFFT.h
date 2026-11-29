#ifndef AUDIO_FFT_H
#define AUDIO_FFT_H

#include "Config.h"

inline const int SAMPLES = 256;
inline float vReal[SAMPLES];
inline float vImag[SAMPLES];
inline ArduinoFFT<float> FFT = ArduinoFFT<float>(vReal, vImag, SAMPLES, 44100.0f);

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

#define MAX_PARTICLES 20
inline float pX[MAX_PARTICLES], pY[MAX_PARTICLES];
inline float pVX[MAX_PARTICLES], pVY[MAX_PARTICLES];
inline float pLife[MAX_PARTICLES] = {0};
inline uint16_t pColor[MAX_PARTICLES];

// Phân dải 16 cột logarit phủ 172 Hz .. 16.2 kHz (44.1 kHz / 256 => ~172.3 Hz/bin)
inline const int startBin[16] = {1, 2, 3, 4, 5, 7,  9, 11, 14, 18, 23, 29, 37, 47, 60, 76};
inline const int endBin[16]   = {1, 2, 3, 4, 6, 8, 10, 13, 17, 22, 28, 36, 46, 59, 75, 94};

// Bù độ nghiêng pink-noise tự nhiên (không thổi phồng nhiễu cao tần như hệ số 3.8x cũ)
inline const float colWeight[16] = {
  0.82f, 0.85f, 0.88f, 0.92f, 0.96f, 1.00f, 1.06f, 1.12f,
  1.18f, 1.25f, 1.32f, 1.40f, 1.50f, 1.60f, 1.72f, 1.85f
};

inline const float* getHannWindowLut() {
  static float win[SAMPLES];
  static bool ready = false;
  if (!ready) {
    const float coherentScale = 2.0f / (float)SAMPLES; // Bù suy hao -6dB của cửa sổ Hann
    for (int i = 0; i < SAMPLES; i++) {
      float w = 0.5f * (1.0f - cosf((2.0f * (float)PI * (float)i) / (float)(SAMPLES - 1)));
      win[i] = w * coherentScale;
    }
    ready = true;
  }
  return win;
}

inline uint16_t HsvToRgb565(int h, uint8_t s, uint8_t v) {
  h = ((h % 360) + 360) % 360;
  float r = 0, g = 0, b = 0;
  float h_f = h / 60.0f; float s_f = s / 255.0f; float v_f = v / 255.0f;
  int i = (int)floorf(h_f); float f = h_f - i;
  float p = v_f * (1.0f - s_f); float q = v_f * (1.0f - s_f * f); float t = v_f * (1.0f - s_f * (1.0f - f));
  switch (i % 6) {
    case 0: r = v_f; g = t; b = p; break;
    case 1: r = q; g = v_f; b = p; break;
    case 2: r = p; g = v_f; b = t; break;
    case 3: r = p; g = q; b = v_f; break;
    case 4: r = t; g = p; b = v_f; break;
    case 5: r = v_f; g = p; b = q; break;
  }
  return (((uint8_t)(r * 255.0f) & 0xF8) << 8)
       | (((uint8_t)(g * 255.0f) & 0xFC) << 3)
       | ((uint8_t)(b * 255.0f) >> 3);
}

inline void spawnParticles(int x, float y, uint16_t color) {
  int spawned = 0;
  for (int i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] <= 0.0f) {
      pX[i] = (float)x + ((random(0, 2) == 0) ? 0.25f : 1.25f);
      pY[i] = constrain(y, 0.0f, 15.0f);
      pVX[i] = ((float)random(-100, 101)) / 90.0f;
      pVY[i] = -0.6f - ((float)random(0, 140)) / 100.0f;
      pLife[i] = 0.22f + ((float)random(0, 22)) / 100.0f; // Giây thực
      pColor[i] = color;
      spawned++;
      if (spawned >= 2) break;
    }
  }
}

inline void processAudioFFT() {
  unsigned long nowMs = millis();
  float dtSec = (lastFftProcMs == 0) ? 0.022f : constrain((float)(nowMs - lastFftProcMs) / 1000.0f, 0.005f, 0.15f);
  lastFftProcMs = nowMs;

  // 1. Khử NaN + tính DC trung bình & mức RMS khung mẫu
  double sumDc = 0.0;
  double sumSqAll = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float s = isfinite(vReal[i]) ? vReal[i] : 0.0f;
    vReal[i] = s;
    sumDc += (double)s;
  }
  float dcMean = (float)(sumDc / (double)SAMPLES);
  const float* winLut = getHannWindowLut();

  for (int i = 0; i < SAMPLES; i++) {
    float centered = vReal[i] - dcMean;
    sumSqAll += (double)(centered * centered);
    vReal[i] = centered * winLut[i];
    vImag[i] = 0.0f;
  }
  float frameRms = sqrtf((float)(sumSqAll / (double)SAMPLES));

  // Cắt hẳn khi tín hiệu cực nhỏ để cột nằm êm, tránh khuếch đại nhiễu nền lượng tử
  if (frameRms < 0.0020f) {
    for (int col = 0; col < 16; col++) targetHeights[col] = 0.0f;
    return;
  }

  // 2. Chạy FFT + tính biên độ chuẩn hóa (không phải tính lại cos() mỗi frame)
  FFT.compute(FFTDirection::Forward);
  FFT.complexToMagnitude();

  // 3. Gom năng lượng từng dải logarit bằng RMS + Peak Blend & cập nhật nền nhiễu từng cột
  float cleanMag[16] = {0};
  float frameMaxClean = 0.0f;

  for (int col = 0; col < 16; col++) {
    int sB = startBin[col];
    int eB = endBin[col];
    int cnt = max(1, eB - sB + 1);
    float sumSq = 0.0f;
    float peakBin = 0.0f;
    for (int b = sB; b <= eB; b++) {
      float m = vReal[b];
      sumSq += m * m;
      if (m > peakBin) peakBin = m;
    }
    float rmsBand = sqrtf(sumSq / (float)cnt);
    float rawBand = (0.65f * rmsBand + 0.35f * peakBin) * colWeight[col];

    // Theo dõi nền nhiễu độc lập cho từng băng tần
    if (rawBand < bandNoiseFloor[col]) {
      bandNoiseFloor[col] = bandNoiseFloor[col] * 0.85f + rawBand * 0.15f;
    } else if (rawBand < bandNoiseFloor[col] * 1.8f) {
      bandNoiseFloor[col] = bandNoiseFloor[col] * 0.992f + rawBand * 0.008f;
    }
    bandNoiseFloor[col] = constrain(bandNoiseFloor[col], 0.0005f, 0.025f);

    float subtracted = max(0.0f, rawBand - bandNoiseFloor[col] * 1.35f);
    cleanMag[col] = subtracted;
    if (subtracted > frameMaxClean) frameMaxClean = subtracted;
  }

  // 4. Dual-Speed AGC theo thang Decibel (20*log10)
  float framePeakDb = 20.0f * log10f(max(frameMaxClean, 1e-5f));
  if (framePeakDb > agcPeakDb) {
    float atk = 1.0f - expf(-dtSec / 0.060f);
    agcPeakDb += (framePeakDb - agcPeakDb) * atk;
  } else {
    agcPeakDb = max(-42.0f, agcPeakDb - 4.5f * dtSec);
  }
  const float dynamicRangeDb = 34.0f;
  float minDb = agcPeakDb - dynamicRangeDb;

  for (int col = 0; col < 16; col++) {
    if (cleanMag[col] <= 1e-5f) {
      targetHeights[col] = 0.0f;
    } else {
      float db = 20.0f * log10f(cleanMag[col]);
      float norm = constrain((db - minDb) / dynamicRangeDb, 0.0f, 1.0f);
      targetHeights[col] = constrain(powf(norm, 1.15f) * 16.0f, 0.0f, 16.0f);
    }
  }

  // 5. Phát hiện nhịp trống (Half-Wave Rectified Spectral Flux trên 4 băng Bass/Low-Mid)
  float flux = 0.0f;
  for (int col = 0; col < 4; col++) {
    float diff = cleanMag[col] - prevBeatEnergy[col];
    if (diff > 0.0f) flux += diff;
    prevBeatEnergy[col] = prevBeatEnergy[col] * 0.55f + cleanMag[col] * 0.45f;
  }
  fluxMean = fluxMean * 0.92f + flux * 0.08f;
  if (flux > max(0.008f, fluxMean * 2.25f) && (nowMs - lastBeatAtMs > 140UL)) {
    lastBeatAtMs = nowMs;
    bgBeatPulse = 1.0f;
  }
}

inline void renderVisualizerFrame() {
  static unsigned long lastVisMs = 0;
  unsigned long nowMs = millis();
  float dtSec = (lastVisMs == 0) ? 0.0222f : constrain((float)(nowMs - lastVisMs) / 1000.0f, 0.004f, 0.080f);
  lastVisMs = nowMs;

  hueShift = fmodf(hueShift + 90.0f * speedFactor * dtSec, 360.0f);
  bgBeatPulse *= expf(-dtSec / 0.085f);
  if (bgBeatPulse < 0.02f) bgBeatPulse = 0.0f;

  uint16_t bgCol = (bgBeatPulse > 0.0f)
    ? matrix.Color((uint8_t)(bgBeatPulse * 28.0f), 0, (uint8_t)(bgBeatPulse * 52.0f))
    : 0x0000;
  matrix.fillScreen(bgCol);

  float attackK = 1.0f - expf(-dtSec / 0.020f);
  float decayK  = 1.0f - expf(-dtSec / 0.115f);

  for (int col = 0; col < 16; col++) {
    float tgt = targetHeights[col];
    if (tgt > currentHeights[col]) {
      currentHeights[col] += (tgt - currentHeights[col]) * attackK;
    } else {
      currentHeights[col] += (tgt - currentHeights[col]) * decayK;
    }
    currentHeights[col] = constrain(currentHeights[col], 0.0f, 16.0f);

    float hF = currentHeights[col];
    int colHue = ((int)hueShift + (col * 22)) % 360;
    uint16_t colColor = HsvToRgb565(colHue, 255, 255);
    int x = col * 2;

    if (tgt > hF + 2.8f && hF > 6.5f) {
      spawnParticles(x, 16.0f - hF, colColor);
    }

    // Peak hold rơi theo trọng lực thực
    if (hF >= peakHeights[col]) {
      peakHeights[col] = hF;
      peakVel[col] = 0.0f;
      peakHoldSec[col] = 0.24f;
    } else if (peakHoldSec[col] > 0.0f) {
      peakHoldSec[col] -= dtSec;
    } else if (peakHeights[col] > 0.0f) {
      peakVel[col] += 28.0f * dtSec;
      peakHeights[col] = max(0.0f, peakHeights[col] - peakVel[col] * dtSec);
    }

    int fullRows = (int)floorf(hF);
    float frac = hF - (float)fullRows;
    if (fullRows > 0) {
      matrix.fillRect(x, 16 - fullRows, 2, fullRows, colColor);
    }
    // Khử răng cưa mượt ở pixel đỉnh phân số (sub-pixel anti-aliasing)
    if (frac > 0.06f && fullRows < 16) {
      uint16_t topCol = HsvToRgb565(colHue, 255, (uint8_t)constrain((int)roundf(frac * 255.0f), 1, 255));
      matrix.drawFastHLine(x, 15 - fullRows, 2, topCol);
    }

    int peakY = 16 - (int)roundf(peakHeights[col]);
    if (peakHeights[col] > 0.4f && peakY >= 0 && peakY < 16) {
      matrix.drawFastHLine(x, peakY, 2, matrix.Color(255, 255, 255));
    }
  }

  for (int i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] > 0.0f) {
      pX[i] += pVX[i] * 45.0f * dtSec;
      pY[i] += pVY[i] * 45.0f * dtSec;
      pVY[i] += 4.2f * dtSec;
      pLife[i] -= dtSec;
      int px = (int)roundf(pX[i]);
      int py = (int)roundf(pY[i]);
      if (px < 0 || px > 31 || py < 0 || py > 15 || pLife[i] <= 0.0f) {
        pLife[i] = 0.0f;
      } else {
        matrix.drawPixel(px, py, pColor[i]);
      }
    }
  }

  showMatrixSafe();
}

#endif
