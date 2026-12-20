#include "Config.h"
#include "AudioFFT.h"
#include <Gesture.h>

Adafruit_NeoMatrix matrix = Adafruit_NeoMatrix(
  32, 8, 1, 2,
  LED_PIN,
  NEO_TILE_BOTTOM + NEO_TILE_LEFT + NEO_TILE_ROWS + NEO_TILE_ZIGZAG +
  NEO_MATRIX_TOP + NEO_MATRIX_LEFT + NEO_MATRIX_COLUMNS + NEO_MATRIX_ZIGZAG,
  NEO_GRB + NEO_KHZ800
);
WiFiUDP udp;
paj7620 gestureSensor;
Preferences fftPrefs;
ArduinoFFT<float> FFT = ArduinoFFT<float>(vReal, vImag, SAMPLES, 44100.0f);

String buildFftFavoritesTickerLine() {
  String out = "";
  auto collect = [&]() {
    int validCnt = 0;
    for (int i = 0; i < fftFavLocCount && i < FFT_MAX_FAV_LOCS; i++) {
      if (fftFavLocs[i].showOnFft && fftFavLocs[i].weatherValid) validCnt++;
    }
    if (validCnt == 0) return;

    char buf[48];
    snprintf(buf, sizeof(buf), "NHA %dC(%d%%)", (int)currentTemp, (int)rainChance);
    out = String(buf);
    for (int i = 0; i < fftFavLocCount && i < FFT_MAX_FAV_LOCS; i++) {
      if (fftFavLocs[i].showOnFft && fftFavLocs[i].weatherValid) {
        snprintf(buf, sizeof(buf), " | %s %dC(%d%%)", fftFavLocs[i].tag, (int)fftFavLocs[i].tempC, (int)fftFavLocs[i].rainProb);
        out += buf;
      }
    }
  };
  if (fftWxMutex && xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    collect();
    xSemaphoreGive(fftWxMutex);
  } else if (!fftWxMutex) {
    collect();
  }
  return out;
}

void setF1Texts(const String* lastWin,  const String* countdown,  const String* wdc,  const String* wcc) {
  if (!f1TextMutex) {
    if (lastWin)   f1LastWinText   = *lastWin;
    if (countdown) f1CountdownText = *countdown;
    if (wdc)       f1WdcText       = *wdc;
    if (wcc)       f1WccText       = *wcc;
  } else if (xSemaphoreTake(f1TextMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    if (lastWin)   f1LastWinText   = *lastWin;
    if (countdown) f1CountdownText = *countdown;
    if (wdc)       f1WdcText       = *wdc;
    if (wcc)       f1WccText       = *wcc;
    xSemaphoreGive(f1TextMutex);
  }
}

String getF1Line(int page) {
  String out = "";
  if (!f1TextMutex) {
    if (page == 1) out = f1LastWinText;
    else if (page == 2) out = f1CountdownText;
    else if (page == 3) out = f1WdcText;
    else if (page == 4) out = f1WccText;
  } else if (xSemaphoreTake(f1TextMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    if (page == 1) out = f1LastWinText;
    else if (page == 2) out = f1CountdownText;
    else if (page == 3) out = f1WdcText;
    else if (page == 4) out = f1WccText;
    xSemaphoreGive(f1TextMutex);
  }
  return out;
}

uint8_t checkAutoBrightness(bool applyMatrix) {
  struct tm timeinfo;
  bool hasTime = getFastLocalTime(&timeinfo);
  int curMinOfDay = hasTime ? (timeinfo.tm_hour * 60 + timeinfo.tm_min) : -1;
  int eveM = (int)bedlightEveningHour * 60 + (int)bedlightEveningMin;
  int nigM = (int)bedlightNightHour * 60 + (int)bedlightNightMin;
  int curM = (int)bedlightCurfewHour * 60 + (int)bedlightCurfewMin;
  int wakM = (int)bedlightWakeHour * 60 + (int)bedlightWakeMin;

  bool isCurfew  = hasTime && isFftMinuteInRange(curMinOfDay, curM, wakM);
  bool isNight   = hasTime && !isCurfew && isFftMinuteInRange(curMinOfDay, nigM, curM);
  bool isEvening = hasTime && !isCurfew && !isNight && isFftMinuteInRange(curMinOfDay, eveM, nigM);

  bool hasBedlightLink = (lastBedlightPacketMs > 0 && (millis() - lastBedlightPacketMs < 10000));

  // Tự động trở về AUTO_SYNC vào đúng giờ:phút thức dậy (khi chạy độc lập chưa có Bedlight sync)
  static int lastMinOfDay = -1;
  if (hasTime && curMinOfDay != lastMinOfDay) {
    if (!hasBedlightLink && lastMinOfDay >= 0 && curMinOfDay == wakM && currentPowerMode != PWR_AUTO_SYNC) {
      currentPowerMode = PWR_AUTO_SYNC;
      isScreenOffByGesture = false;
      markFftNvsDirty();
      fftTelemetryImmediate = true;
    }
    lastMinOfDay = curMinOfDay;
  }

  bool isLuxAuto = (currentPowerMode == PWR_AUTO_SYNC) && hasBedlightLink && (bedlightAutoTargetOn == 3);
  bool isNightAuto = !isLuxAuto && (currentPowerMode == PWR_AUTO_SYNC) &&
                     ((hasBedlightLink && bedlightAutoTargetOn == 2) ||
                      (!hasBedlightLink && isNight));
  bool isEveAuto = !isLuxAuto && (currentPowerMode == PWR_AUTO_SYNC) && !isNightAuto && isEvening;
  uint8_t maxHw = isLuxAuto ? fftClampHw(bedlightAutoBrightness255, fftUnlockLvl)
                            : (isNightAuto ? bedlightFftNightBr : (isEveAuto ? bedlightFftEveBr : bedlightFftDayBr));

  uint8_t targetBr255 = 0;

  if (currentPowerMode == PWR_OFF) {
    targetBr255 = 0;
  } else if (currentPowerMode == PWR_FORCE_ON) {
    targetBr255 = currentLogicBrightness;
  } else { // PWR_AUTO_SYNC
    if (hasBedlightLink) {
      if (bedlightAutoTargetOn == 0) {
        targetBr255 = 0;
      } else if (bedlightAutoTargetOn == 3) {
        targetBr255 = (maxHw > 0) ? 255 : 0;
      } else {
        targetBr255 = bedlightAutoBrightness255;
      }
    } else {
      // Fallback khi Bedlight chưa bật hoặc mất kết nối (tự đọc VEML7700 nếu đã bật Lux Auto)
      bool usedStandaloneLux = false;
      if (!isCurfew && fftLuxAutoEn) {
        uint32_t lx10 = ROOM_LUX_INVALID;
        uint8_t fl2 = 0;
        portENTER_CRITICAL(&fftEnvMux);
        lx10 = roomLuxX10;
        fl2 = envSensorFlags2;
        portEXIT_CRITICAL(&fftEnvMux);
        if ((fl2 & ENV_FLAG2_VEML_OK) && lx10 != ROOM_LUX_INVALID) {
          usedStandaloneLux = true;
          float rawLux = (float)lx10 / 10.0f;
          int ledMa = (fftEstCurrentMa > 100) ? ((int)fftEstCurrentMa - 100) : 0;
          float estLux = max(0.0f, rawLux - ((float)fftLuxK10 * 0.1f) * ((float)ledMa / 1000.0f));
          if (applyMatrix) {
            static unsigned long lastLocalLuxMs = 0;
            unsigned long nowL = millis();
            if (!fftLocalLuxInit) {
              fftLocalViewLux = estLux;
              fftLocalLuxInit = true;
              lastLocalLuxMs = nowL;
            } else {
              float ldt = constrain((float)(nowL - lastLocalLuxMs) / 1000.0f, 0.004f, 0.20f);
              lastLocalLuxMs = nowL;
              float tauLux = (estLux > fftLocalViewLux) ? 2.5f : 6.0f;
              float aLux = 1.0f - expf(-ldt / tauLux);
              fftLocalViewLux = fftLocalViewLux * (1.0f - aLux) + estLux * aLux;
            }
          }
          uint8_t fullHiHw = fftClampHw(bedlightFftDayBr, fftUnlockLvl);
          if (isNight && bedlightFftNightBr == 0) {
            maxHw = 0;
            targetBr255 = 0;
          } else {
            const uint16_t* lx = isNight ? fftLuxNightCurveLux : fftLuxCurveLux;
            const uint8_t*  py = isNight ? fftLuxNightCurvePct : fftLuxCurvePct;
            uint8_t cnt        = isNight ? fftLuxNightCurveCnt : fftLuxCurveCnt;
            float pct = evalFftLogLuxCurvePct(fftLocalLuxInit ? fftLocalViewLux : estLux, lx, py, cnt);
            if (pct <= 0.5f || fullHiHw == 0) {
              maxHw = 0;
              targetBr255 = 0;
            } else {
              uint8_t loHw = min((uint8_t)2, fullHiHw);
              float y = fftCieLstarToLuminance(pct * 2.55f);
              maxHw = fftClampHw((int)roundf((float)loHw + y * (float)(fullHiHw - loHw)), fftUnlockLvl);
              isLuxAuto = true;
              targetBr255 = (maxHw > 0) ? 255 : 0;
            }
          }
        }
      }
      if (!usedStandaloneLux) {
        if (!hasTime) {
          targetBr255 = 255;
        } else if (isCurfew) {
          targetBr255 = 0;
        } else if (isNight) {
          targetBr255 = bedlightFftNightBr ? 255 : 0;
        } else if (isEvening) {
          targetBr255 = bedlightFftEveBr ? 255 : 0;
        } else {
          targetBr255 = 255;
        }
      }
    }
  }

  if (!applyMatrix) {
    return calculateHwBrightness(targetBr255, maxHw);
  }

  // Fade mượt trực tiếp trong không gian cảm nhận CIE 1931 L* + fade mượt cap maxHw (80 <-> 18)
  unsigned long nowMs = millis();
  if (fftLastFadeTimeMs == 0) fftLastFadeTimeMs = nowMs;
  float dtSec = constrain((float)(nowMs - fftLastFadeTimeMs) / 1000.0f, 0.004f, 0.060f);
  fftLastFadeTimeMs = nowMs;
  float alpha = 1.0f - expf(-dtSec / 0.16f);

  float targetF = (float)targetBr255;
  float diff = targetF - fftFadePerceptualBr;
  if (fabsf(diff) <= 0.35f) {
    fftFadePerceptualBr = targetF;
  } else {
    float step = diff * alpha;
    float minStep = 35.0f * dtSec;
    if (fabsf(step) < minStep) step = copysignf(minStep, diff);
    if (fabsf(step) >= fabsf(diff) || fabsf(diff - step) <= 0.35f) {
      fftFadePerceptualBr = targetF;
    } else {
      fftFadePerceptualBr += step;
    }
  }

  static float fftFadeMaxHw = (float)FFT_MAX_HW_BRIGHTNESS_DAY;
  static bool prevWasOn = false;
  bool curWantOn = (targetBr255 > 0 && maxHw > 0);
  if (maxHw == 0) targetBr255 = 0;
  float targetMaxHwF = (float)maxHw;
  float diffHw = targetMaxHwF - fftFadeMaxHw;
  float alphaHw = alpha;
  if (isLuxAuto && prevWasOn && curWantOn) {
    float tauHw = (diffHw > 0.0f) ? 1.8f : 3.5f;
    alphaHw = 1.0f - expf(-dtSec / tauHw);
  }
  prevWasOn = curWantOn;
  if (fabsf(diffHw) <= 0.15f) {
    fftFadeMaxHw = targetMaxHwF;
  } else {
    fftFadeMaxHw += diffHw * alphaHw;
  }
  uint8_t curMaxHw = (uint8_t)constrain((int)roundf(fftFadeMaxHw), 1, 255);

  uint8_t hwBr = calculateFadedHwBrightness(fftFadePerceptualBr, curMaxHw);
  fftLastHwBr = hwBr;
  // Giữ buffer của matrix ở mức full 8-bit; việc bù Gamma 2.2 + độ sáng CIE L* + Power Limiter được thực hiện đồng bộ trong showMatrixSafe()
  matrix.setBrightness(255);
  return hwBr;
}

void showMatrixSafe() {
  uint8_t* px = matrix.getPixels();
  uint16_t nBytes = matrix.numPixels() * 3;
  uint32_t sumRgb = 0;
  uint8_t hwBr = fftLastHwBr;
  const uint8_t* gLut = getWs2812GammaLut();

  if (px && nBytes > 0) {
    if (hwBr == 0) {
      memset(px, 0, nBytes);
    } else {
      for (uint16_t i = 0; i < nBytes; i++) {
        uint8_t orig = px[i];
        if (orig == 0) continue;
        uint32_t g = gLut[orig];
        uint32_t v = (g * (uint32_t)hwBr + 127UL) / 255UL;
        if (v == 0 && orig >= 12) v = 1;
        px[i] = (uint8_t)v;
        sumRgb += v;
      }
    }
  }

  uint32_t estMa = 100UL + (sumRgb * 20UL) / 255UL;
  uint32_t limitMa = fftMaxLedMa;
  if (estMa > limitMa && sumRgb > 0) {
    uint32_t budgetMa = limitMa - 100UL;
    uint32_t rawMa = estMa - 100UL;
    uint32_t scale256 = (budgetMa * 256UL) / rawMa;
    if (scale256 < 1UL) scale256 = 1UL;
    if (scale256 > 256UL) scale256 = 256UL;
    for (uint16_t i = 0; i < nBytes; i++) {
      px[i] = (uint8_t)(((uint32_t)px[i] * scale256) >> 8);
    }
    fftPowerScalePct = (uint8_t)constrain((int)((scale256 * 100UL) / 256UL), 1, 100);
    fftEstCurrentMa = (uint16_t)(100UL + ((rawMa * scale256) >> 8));
  } else {
    fftPowerScalePct = 100;
    fftEstCurrentMa = (uint16_t)min((uint32_t)65535UL, estMa);
  }
  matrix.show();
}

void loadFftStateFromNVS() {
  fftPrefs.begin("fftcfg", false);
  standbyTheme = constrain((int)fftPrefs.getUChar("theme", 0), 0, FFT_THEME_COUNT - 1);
  currentLogicBrightness = constrain((int)fftPrefs.getUChar("br", 180), 10, 255);
  currentSpeedPercent = constrain((int)fftPrefs.getUChar("spd", 100), 10, 200);
  speedFactor = currentSpeedPercent / 100.0f;
  uint8_t savedPwr = fftPrefs.getUChar("pwr", PWR_AUTO_SYNC);
  currentPowerMode = (savedPwr <= PWR_AUTO_SYNC) ? savedPwr : PWR_AUTO_SYNC;
  isScreenOffByGesture = (currentPowerMode == PWR_OFF);
  fftBootCount = fftPrefs.getULong("boots", 0) + 1;
  fftPrefs.putULong("boots", fftBootCount);
  fftSavedWifiChannel = fftPrefs.getUChar("wfCh", 0);
  fftUnlockLvl = fftPrefs.getUChar("unl", 0);
  bedlightFftDayBr = fftPrefs.getUChar("hwD", FFT_MAX_HW_BRIGHTNESS_DAY);
  bedlightFftEveBr = fftPrefs.getUChar("hwE", FFT_MAX_HW_BRIGHTNESS_DAY);
  bedlightFftNightBr = fftPrefs.getUChar("hwN", 8);
  fftMaxLedMa = fftPrefs.getUShort("mxMa", FFT_MAX_LED_MA);
  fftLuxAutoEn = fftPrefs.getBool("luxEn", true);
  fftLuxK10 = (uint16_t)constrain((int)fftPrefs.getUShort("luxKF", 0), 0, 60000);
  fftLuxCurveCnt = (uint8_t)constrain((int)fftPrefs.getUChar("luxCn", LUX_CURVE_POINTS), 2, LUX_CURVE_MAX_POINTS);
  fftLuxNightCurveCnt = (uint8_t)constrain((int)fftPrefs.getUChar("luxNCn", LUX_CURVE_POINTS), 2, LUX_CURVE_MAX_POINTS);
  {
    size_t cxLen = fftPrefs.getBytesLength("luxCx");
    if (cxLen == (LUX_CURVE_POINTS * sizeof(uint16_t)) || cxLen == sizeof(fftLuxCurveLux)) {
      fftPrefs.getBytes("luxCx", fftLuxCurveLux, cxLen);
    }
    size_t cyLen = fftPrefs.getBytesLength("luxCy");
    if (cyLen == LUX_CURVE_POINTS || cyLen == sizeof(fftLuxCurvePct)) {
      fftPrefs.getBytes("luxCy", fftLuxCurvePct, cyLen);
    }
    size_t ncxLen = fftPrefs.getBytesLength("luxNCx");
    if (ncxLen == sizeof(fftLuxNightCurveLux)) {
      fftPrefs.getBytes("luxNCx", fftLuxNightCurveLux, ncxLen);
    }
    size_t ncyLen = fftPrefs.getBytesLength("luxNCy");
    if (ncyLen == sizeof(fftLuxNightCurvePct)) {
      fftPrefs.getBytes("luxNCy", fftLuxNightCurvePct, ncyLen);
    }
  }
  sanitizeFftLuxCurve(fftLuxCurveLux, fftLuxCurvePct, fftLuxCurveCnt);
  sanitizeFftLuxCurve(fftLuxNightCurveLux, fftLuxNightCurvePct, fftLuxNightCurveCnt);
  fftApplyPowerLimits();
  fftPrefs.end();
  Serial.printf("[NVS] Loaded FFT (boot #%lu): theme=%d, br=%u, spd=%u%%, pwr=%u\n",
                (unsigned long)fftBootCount, standbyTheme, currentLogicBrightness, currentSpeedPercent, currentPowerMode);
}

void saveFftStateToNVS() {
  fftPrefs.begin("fftcfg", false);
  fftPrefs.putUChar("theme", (uint8_t)standbyTheme);
  fftPrefs.putUChar("br", currentLogicBrightness);
  fftPrefs.putUChar("spd", currentSpeedPercent);
  fftPrefs.putUChar("pwr", currentPowerMode);
  fftPrefs.putUChar("unl", fftUnlockLvl);
  fftPrefs.putUChar("hwD", bedlightFftDayBr);
  fftPrefs.putUChar("hwE", bedlightFftEveBr);
  fftPrefs.putUChar("hwN", bedlightFftNightBr);
  fftPrefs.putUShort("mxMa", fftMaxLedMa);
  fftPrefs.putBool("luxEn", fftLuxAutoEn);
  fftPrefs.putUShort("luxKF", fftLuxK10);
  sanitizeFftLuxCurve(fftLuxCurveLux, fftLuxCurvePct, fftLuxCurveCnt);
  sanitizeFftLuxCurve(fftLuxNightCurveLux, fftLuxNightCurvePct, fftLuxNightCurveCnt);
  fftPrefs.putUChar("luxCn", fftLuxCurveCnt);
  fftPrefs.putBytes("luxCx", fftLuxCurveLux, sizeof(fftLuxCurveLux));
  fftPrefs.putBytes("luxCy", fftLuxCurvePct, sizeof(fftLuxCurvePct));
  fftPrefs.putUChar("luxNCn", fftLuxNightCurveCnt);
  fftPrefs.putBytes("luxNCx", fftLuxNightCurveLux, sizeof(fftLuxNightCurveLux));
  fftPrefs.putBytes("luxNCy", fftLuxNightCurvePct, sizeof(fftLuxNightCurvePct));
  fftPrefs.end();
  Serial.printf("[NVS] Saved FFT: theme=%d, br=%u, spd=%u%%, pwr=%u\n",
                standbyTheme, currentLogicBrightness, currentSpeedPercent, currentPowerMode);
}

void saveFftWifiChannelIfChanged(uint8_t ch) {
  if (ch < 1 || ch > 13 || ch == fftSavedWifiChannel) return;
  fftSavedWifiChannel = ch;
  fftPrefs.begin("fftcfg", false);
  fftPrefs.putUChar("wfCh", ch);
  fftPrefs.end();
}

