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

inline void spawnParticleEx(float x, float y, float vx, float vy, float life, uint8_t hue255, uint8_t sat) {
  for (int i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] <= 0.0f) {
      pX[i] = constrain(x, 0.0f, 31.0f);
      pY[i] = constrain(y, 0.0f, 15.0f);
      pVX[i] = vx;
      pVY[i] = vy;
      pLife[i] = life;
      pMaxLife[i] = max(0.05f, life);
      pHue[i] = hue255;
      pSat[i] = sat;
      return;
    }
  }
}

inline void spawnParticles(int x, float y, int colHueDeg) {
  uint8_t h8 = (uint8_t)(((colHueDeg % 360 + 360) % 360) * 255 / 360);
  for (int k = 0; k < 2; k++) {
    float px = (float)x + ((k == 0) ? 0.25f : 1.25f);
    float vx = ((float)random(-95, 96)) / 90.0f;
    float vy = -0.65f - ((float)random(0, 145)) / 100.0f;
    float life = 0.24f + ((float)random(0, 22)) / 100.0f;
    spawnParticleEx(px, y, vx, vy, life, h8, 225);
  }
}

inline void spawnBeatFirework(float ox, float oy, int baseHueDeg) {
  for (int k = 0; k < 6; k++) {
    float ang = -0.25f - ((float)k / 5.0f) * 2.64f; // Nửa vòng cung hướng lên trên
    float spd = 0.85f + ((float)random(0, 95)) / 100.0f;
    float vx = cosf(ang) * spd * 1.4f;
    float vy = sinf(ang) * spd * 1.15f;
    int hDeg = baseHueDeg + k * 28;
    uint8_t h8 = (uint8_t)(((hDeg % 360 + 360) % 360) * 255 / 360);
    float life = 0.30f + ((float)random(0, 22)) / 100.0f;
    spawnParticleEx(ox, oy, vx, vy, life, h8, (k % 2 == 0) ? 140 : 255);
  }
}

inline void processAudioFFT() {
  unsigned long nowMs = millis();
  float dtSec = (lastFftProcMs == 0) ? 0.022f : constrain((float)(nowMs - lastFftProcMs) / 1000.0f, 0.005f, 0.15f);
  lastFftProcMs = nowMs;

  // 1. Khử NaN + tính DC trung bình
  double sumDc = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float s = isfinite(vReal[i]) ? constrain(vReal[i], -1000.0f, 1000.0f) : 0.0f;
    vReal[i] = s;
    sumDc += (double)s;
  }
  float dcMean = (float)(sumDc / (double)SAMPLES);

  // 1B. Trích xuất dải sóng Oscilloscope 32 điểm (lấy mẫu AC sạch trước khi nhân cửa sổ Hann)
  float rawScope[32] = {0};
  float peakAc = 0.002f;
  for (int x = 0; x < 32; x++) {
    double acc = 0.0;
    int base = x * 8;
    for (int j = 0; j < 8; j++) {
      float ac = vReal[base + j] - dcMean;
      acc += (double)ac;
      if (fabsf(ac) > peakAc) peakAc = fabsf(ac);
    }
    rawScope[x] = (float)(acc / 8.0);
  }
  float normInv = 1.0f / max(0.015f, peakAc);
  for (int x = 0; x < 32; x++) {
    float normSample = constrain(rawScope[x] * normInv, -1.0f, 1.0f);
    scopeWave[x] = scopeWave[x] * 0.45f + normSample * 0.55f;
  }

  // 1C. Nhân cửa sổ Hann LUT + tính RMS khung
  const float* winLut = getHannWindowLut();
  double sumSqAll = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float centered = vReal[i] - dcMean;
    sumSqAll += (double)(centered * centered);
    vReal[i] = centered * winLut[i];
    vImag[i] = 0.0f;
  }
  float frameRms = sqrtf((float)(sumSqAll / (double)SAMPLES));

  if (frameRms < 0.0020f) {
    for (int col = 0; col < 16; col++) targetHeights[col] = 0.0f;
    bassLevel *= 0.85f;
    midLevel *= 0.85f;
    trebleLevel *= 0.85f;
    return;
  }

  // 2. Chạy FFT + biên độ chuẩn hóa
  FFT.compute(FFTDirection::Forward);
  FFT.complexToMagnitude();

  // 3. Gom năng lượng 16 băng logarit bằng RMS + Peak Blend & trừ nền nhiễu từng băng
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
  if (!isfinite(framePeakDb)) framePeakDb = -42.0f;
  if (!isfinite(agcPeakDb)) agcPeakDb = -18.0f;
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

  // 5. Cập nhật mức Bass / Mid / Treble chuẩn hóa (0..1) để lái hiệu ứng nền đa lớp
  float bNow = (targetHeights[0] + targetHeights[1] + targetHeights[2]) / 48.0f;
  float mNow = (targetHeights[5] + targetHeights[6] + targetHeights[7] + targetHeights[8]) / 64.0f;
  float tNow = (targetHeights[11] + targetHeights[12] + targetHeights[13] + targetHeights[14]) / 64.0f;
  bassLevel   = bassLevel   * 0.55f + bNow * 0.45f;
  midLevel    = midLevel    * 0.60f + mNow * 0.40f;
  trebleLevel = trebleLevel * 0.50f + tNow * 0.50f;

  // 6. Phát hiện Beat Drop (Spectral Flux nửa sóng trên 4 cột đầu) -> Kích Shockwave + Pháo hoa
  float flux = 0.0f;
  for (int col = 0; col < 4; col++) {
    float diff = cleanMag[col] - prevBeatEnergy[col];
    if (diff > 0.0f) flux += diff;
    prevBeatEnergy[col] = prevBeatEnergy[col] * 0.55f + cleanMag[col] * 0.45f;
  }
  fluxMean = fluxMean * 0.92f + flux * 0.08f;
  if (flux > max(0.008f, fluxMean * 2.20f) && (nowMs - lastBeatAtMs > 140UL)) {
    lastBeatAtMs = nowMs;
    bgBeatPulse = 1.0f;
    shockRadius = 0.5f;
    shockIntensity = 1.0f;

    // Tìm cột cao nhất đang đánh để phóng sóng xung kích & tia pháo hoa
    int maxCol = 1;
    float maxH = 0.0f;
    for (int c = 0; c < 12; c++) {
      if (targetHeights[c] > maxH) {
        maxH = targetHeights[c];
        maxCol = c;
      }
    }
    shockOriginX = (float)(maxCol * 2) + 0.5f;
    if (maxH > 8.5f) {
      spawnBeatFirework(shockOriginX, max(2.0f, 15.5f - maxH), (int)hueShift + maxCol * 22);
    }
  }
}

inline void renderVisualizerFrame() {
  static unsigned long lastVisMs = 0;
  unsigned long nowMs = millis();
  float dtSec = (lastVisMs == 0) ? 0.0222f : constrain((float)(nowMs - lastVisMs) / 1000.0f, 0.004f, 0.080f);
  lastVisMs = nowMs;

  // Xoay màu nhanh hơn nhẹ mỗi khi bass đập mạnh
  float hueSpeed = (90.0f + bgBeatPulse * 140.0f) * speedFactor;
  hueShift = fmodf(hueShift + hueSpeed * dtSec, 360.0f);

  bgBeatPulse *= expf(-dtSec / 0.090f);
  if (bgBeatPulse < 0.02f) bgBeatPulse = 0.0f;

  if (shockIntensity > 0.01f) {
    shockRadius += 42.0f * speedFactor * dtSec;
    shockIntensity *= expf(-dtSec / 0.26f);
    if (shockRadius > 36.0f) shockIntensity = 0.0f;
  }

  // =========================================================================
  // LỚP 1: NỀN KHÍ QUYỂN BASS NEBULA + SÓNG XUNG KÍCH BEAT SHOCKWAVE
  // (Giữ độ sáng nền dịu < 55/255 để cột phổ chính nổi bật sắc nét phía trước)
  // =========================================================================
  float bassGlow = constrain(bassLevel * 1.15f + bgBeatPulse * 0.45f, 0.0f, 1.0f);
  for (int y = 0; y < 16; y++) {
    float rowNorm = (float)y / 15.0f;
    float amb = rowNorm * rowNorm * bassGlow;
    uint8_t baseR = (uint8_t)(amb * 24.0f + bgBeatPulse * 14.0f);
    uint8_t baseG = (uint8_t)(amb * 4.0f);
    uint8_t baseB = (uint8_t)(amb * 36.0f + bgBeatPulse * 24.0f);

    for (int x = 0; x < 32; x++) {
      uint8_t r = baseR, g = baseG, b = baseB;
      if (shockIntensity > 0.03f) {
        float dx = (float)x - shockOriginX;
        float dy = ((float)y - 11.0f) * 1.35f;
        float dist = sqrtf(dx * dx + dy * dy);
        float ring = max(0.0f, 1.0f - fabsf(dist - shockRadius) * 0.55f) * shockIntensity;
        if (ring > 0.02f) {
          r = (uint8_t)min(255, (int)r + (int)(ring * 36.0f));
          g = (uint8_t)min(255, (int)g + (int)(ring * 14.0f));
          b = (uint8_t)min(255, (int)b + (int)(ring * 52.0f));
        }
      }
      matrix.drawPixel(x, y, matrix.Color(r, g, b));
    }
  }

  // =========================================================================
  // LỚP 2: SAO LẤP LÁNH TREBLE SHIMMER Ở BẦU TRỜI TRÊN
  // =========================================================================
  static const uint8_t starPts[6][2] = {{2, 1}, {8, 3}, {14, 0}, {19, 2}, {25, 1}, {30, 3}};
  float starScale = constrain(0.15f + trebleLevel * 1.3f + bgBeatPulse * 0.35f, 0.1f, 1.0f);
  static unsigned long lastStarMs = 0;
  static float starPhase = 0.0f;
  float dtStar = (lastStarMs == 0) ? 0.033f : min(0.1f, (float)(uint32_t)(nowMs - lastStarMs) / 1000.0f);
  lastStarMs = nowMs;
  starPhase = fmodf(starPhase + dtStar * 6.0f, 6283.185f);
  for (int s = 0; s < 6; s++) {
    float tw = 0.45f + 0.55f * sinf(starPhase + (float)s * 1.73f);
    uint8_t sv = (uint8_t)constrain((int)roundf(tw * starScale * 58.0f), 0, 70);
    if (sv >= 8) {
      matrix.drawPixel(starPts[s][0], starPts[s][1], matrix.Color(sv * 2 / 3, sv * 4 / 5, sv));
    }
  }

  // =========================================================================
  // LỚP 3: DẢI SÓNG ÂM OSCILLOSCOPE MỜ PHÍA NỀN TRÊN (y = 1..6)
  // =========================================================================
  float scopeStrength = constrain(midLevel * 1.4f + bassLevel * 0.5f, 0.0f, 1.0f);
  if (scopeStrength > 0.08f) {
    uint8_t sV = (uint8_t)constrain((int)roundf(30.0f + scopeStrength * 52.0f), 20, 88);
    uint16_t scopeCol = matrix.Color(0, sV, (uint8_t)min(255, (int)(sV * 13 / 10)));
    for (int x = 0; x < 32; x++) {
      int sy = constrain((int)roundf(3.5f - scopeWave[x] * 2.5f), 0, 7);
      matrix.drawPixel(x, sy, scopeCol);
    }
  }

  // =========================================================================
  // LỚP 4: 16 CỘT PHỔ GRADIENT ĐỨNG + ĐỈNH NÓNG PLASMA + SUB-PIXEL ANTI-ALIAS
  // LỚP 5: VỆT ĐỈNH SAO CHỔI RƠI CÓ TRỌNG LỰC (COMET PEAK CAP + TRAIL)
  // =========================================================================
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
    int x = col * 2;

    if (tgt > hF + 2.4f && hF > 6.5f) {
      spawnParticles(x, 16.0f - hF, colHue);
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

    // Vẽ từng hàng của cột với gradient sắc độ + lõi sáng đỉnh cột + tách khối 2px
    for (int r = 0; r < fullRows; r++) {
      int y = 15 - r;
      float rowRatio = (float)(r + 1) / max(1.0f, hF);
      int rowHue = colHue - (int)((1.0f - rowRatio) * 26.0f);
      // Nếu cột đánh cao (>=10 px), đỉnh cột hơi pha ánh trắng rực (hot tip)
      uint8_t sat = (hF > 10.0f && rowRatio > 0.78f)
        ? (uint8_t)max(115, 255 - (int)((rowRatio - 0.78f) * 580.0f))
        : 255;
      uint8_t valL = (uint8_t)constrain((int)roundf(165.0f + rowRatio * 90.0f), 140, 255);
      uint8_t valR = (bgBeatPulse > 0.45f) ? valL : (uint8_t)((valL * 218) / 255);
      matrix.drawPixel(x, y, HsvToRgb565(rowHue, sat, valL));
      matrix.drawPixel(x + 1, y, HsvToRgb565(rowHue, sat, valR));
    }

    // Phản chiếu hào quang nhẹ dưới đáy khi cột đang thấp hoặc peak còn lơ lửng
    if (fullRows == 0 && peakHeights[col] > 0.8f) {
      uint16_t reflCol = HsvToRgb565(colHue, 255, 65);
      matrix.drawFastHLine(x, 15, 2, reflCol);
    }

    // Khử răng cưa pixel đỉnh phân số
    if (frac > 0.06f && fullRows < 16) {
      uint8_t topV = (uint8_t)constrain((int)roundf(frac * 255.0f), 1, 255);
      uint8_t topSat = (hF > 10.0f) ? 165 : 255;
      matrix.drawFastHLine(x, 15 - fullRows, 2, HsvToRgb565(colHue, topSat, topV));
    }

    // Đỉnh Peak Cap chuyển màu từ Vàng/Trắng nóng (mới chạm) -> Xanh băng (lúc rơi) + vệt đuôi sao chổi
    int peakY = 16 - (int)roundf(peakHeights[col]);
    if (peakHeights[col] > 0.4f && peakY >= 0 && peakY < 16) {
      if (peakVel[col] > 0.5f && peakY + 1 < 16 - fullRows) {
        matrix.drawFastHLine(x, peakY + 1, 2, HsvToRgb565(colHue, 160, 125));
      }
      uint16_t capCol = (peakHoldSec[col] > 0.10f)
        ? matrix.Color(255, 245, 200)
        : matrix.Color(180, 250, 255);
      matrix.drawFastHLine(x, peakY, 2, capCol);
    }
  }

  // =========================================================================
  // LỚP 6: HỆ THỐNG HẠT PHÁO HOA & TÀN LỬA VẬT LÝ (36 HẠT, MỜ DẦN MƯỢT)
  // =========================================================================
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
        float lifeRatio = constrain(pLife[i] / pMaxLife[i], 0.0f, 1.0f);
        uint8_t pv = (uint8_t)constrain((int)roundf(lifeRatio * 255.0f), 20, 255);
        int ph = ((int)pHue[i] * 360) / 255;
        matrix.drawPixel(px, py, HsvToRgb565(ph, pSat[i], pv));
      }
    }
  }

  showMatrixSafe();
}

#endif
