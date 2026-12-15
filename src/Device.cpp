#include "Device.h"
#include "DeviceCore.h"
#include "DisplayDriver.h"
#include "DisplayTabs.h"
#include "Storage.h"
#include "WeatherClient.h"
#include "RadarControl.h"
#include <esp_now.h>

void syncNTPTime() {
  configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
  Serial.println("[NTP] Dang dong bo gio GMT+7...");
}


bool fetchCurrentTime(struct tm* outTime) {
  if (!outTime) return false;
  time_t nowSec = time(nullptr);
  if (nowSec <= 0) return false;
  struct tm tmBuf {};
  if (!localtime_r(&nowSec, &tmBuf)) return false;
  if (tmBuf.tm_year <= (2016 - 1900)) return false;
  *outTime = tmBuf;
  ntpSynced = true;
  return true;
}


int getHour() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour;
}


int getMinuteOfDay() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour * 60 + timeinfo.tm_min;
}


int toMinuteOfDay(uint8_t h, uint8_t m) {
  return (int)h * 60 + (int)m;
}


bool isMinuteInRange(int curM, int startM, int endM) {
  if (curM < 0 || curM >= 1440) return false;
  if (startM == endM) return false;
  if (startM < endM) return (curM >= startM && curM < endM);
  return (curM >= startM || curM < endM);
}


bool isDeepSleepTime(int curMinOfDay) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  return isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.curfewHour, settings.curfewMin),
                         toMinuteOfDay(settings.wakeHour, settings.wakeMin));
}


bool isNightTime(int curMinOfDay) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return false;
  return !isDeepSleepTime(curMinOfDay) &&
         isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.nightHour, settings.nightMin),
                         toMinuteOfDay(settings.curfewHour, settings.curfewMin));
}


bool isNightToWakeWindow(int curMinOfDay) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return false;
  return isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.nightHour, settings.nightMin),
                         toMinuteOfDay(settings.wakeHour, settings.wakeMin));
}


bool isEveningTime(int curMinOfDay) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return false;
  return !isDeepSleepTime(curMinOfDay) &&
         !isNightTime(curMinOfDay) &&
         isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.eveningHour, settings.eveningMin),
                         toMinuteOfDay(settings.nightHour, settings.nightMin));
}


TimePeriod getTimePeriod(int curMinOfDay) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return PERIOD_UNKNOWN;
  if (isDeepSleepTime(curMinOfDay)) return PERIOD_DEEP_SLEEP;
  if (isNightTime(curMinOfDay))     return PERIOD_NIGHT;
  if (isEveningTime(curMinOfDay))   return PERIOD_EVENING;
  return PERIOD_DAY;
}


const char* getActiveModeName(int curMinOfDay) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return "Chưa có giờ NTP (Dự phòng)";
  if (isEveningTime(curMinOfDay)) return "Chiều tối: Sáng MAX";
  if (isNightTime(curMinOfDay))   return "Ban đêm: Sáng dịu";
  if (isDeepSleepTime(curMinOfDay)) return "Ngủ sâu: Khóa Radar";
  return "Ban ngày: Tắt";
}


void setTargetBrightness(int target, bool isManual, bool wakeLcd, bool slowLuxFade) {
  target = constrain(target, 0, MAX_BRIGHTNESS);
  if (isManual && !luxCalInternalDriving && luxCalState == 1) {
    abortLuxCalibration("Da huy do chinh den tay");
  }
  if (isManual || target == 0) {
    manualLampLuxFollow = false;
    luxLearnLampSceneLock = false;
  }
  lampFadeSlow = slowLuxFade && (target > 0) && (currentBrightness > 0);
  targetBrightness = target;
  targetPwmDuty = logicalToGammaDuty(target);
  if (!lampFadeSlow && targetPwmDuty != currentPwmDuty) {
    unsigned long until = millis() + 2200UL;
    luxBlankUntilMs = until ? until : 1UL;
  }

  if (wakeLcd) wakeScreen();

  if (isManual) {
    if (target > 0) {
      systemActive = true;
      manualOverride = true;
      manualLampOffLock = false;
      lampHoldEmpty = !radarOccupied;
      manualSleep = false;
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
      Serial.printf("[MANUAL] Bat den: %d/255 (PWM10: %d/1023)\n", target, targetPwmDuty);
    } else {
      manualOverride = false;
      manualLampOffLock = radarOccupied;
      lampHoldEmpty = false;
      if (!fanState) systemActive = false;
      if (radarOccupied) {
        Serial.println("[MANUAL] Tat den khi con nguoi (ManualLampOffLock = TRUE)");
      }
    }
  } else {
    if (target > 0) {
      systemActive = true;
      Serial.printf("[AUTO] Radar bat den: %d/255\n", target);
    } else {
      lampHoldEmpty = false;
      if (!fanState) systemActive = false;
      Serial.println("[AUTO] Radar tat den (het countdown)");
    }
  }
}


void changeBrightness(int amount) {
  if (amount < 0 && targetBrightness <= 0) return;
  int newBr = constrain(targetBrightness + amount, 5, MAX_BRIGHTNESS);
  setTargetBrightness(newBr, true);
}


void updateLightFade() {
  static bool fadeActive = false;
  float targetF = (float)targetBrightness;

  if (currentPwmDuty == targetPwmDuty && fabsf(currentPerceptualBr - targetF) <= 0.15f) {
    fadeActive = false;
    lampFadeSlow = false;
    return;
  }

  unsigned long now = millis();
  if (!fadeActive) {
    currentPerceptualBr = (currentPwmDuty <= 0) ? 0.0f : (float)gammaDutyToLogical(currentPwmDuty);
    fadeActive = true;
    lastFadeTime = now;
  }

  if (now - lastFadeTime >= FADE_INTERVAL_MS) {
    float dtSec = constrain((float)(now - lastFadeTime) / 1000.0f, 0.004f, 0.040f);
    lastFadeTime = now;

    // Fade trực tiếp trong không gian cảm nhận CIE 1931 L*; Lux Auto trượt chậm bất đối xứng kiểu điện thoại
    float diff = targetF - currentPerceptualBr;
    float slowTauUp = (settings.luxRespSpeed == 0) ? 1.1f : ((settings.luxRespSpeed == 2) ? 3.8f : 2.2f);
    float slowTauDn = (settings.luxRespSpeed == 0) ? 2.0f : ((settings.luxRespSpeed == 2) ? 7.5f : 4.5f);
    float slowMinUp = (settings.luxRespSpeed == 0) ? 5.5f : ((settings.luxRespSpeed == 2) ? 2.2f : 3.5f);
    float slowMinDn = (settings.luxRespSpeed == 0) ? 3.2f : ((settings.luxRespSpeed == 2) ? 1.2f : 2.0f);
    float tau = lampFadeSlow ? ((diff > 0.0f) ? slowTauUp : slowTauDn) : 0.16f;
    float alpha = 1.0f - expf(-dtSec / tau);
    float step = diff * alpha;
    float minStep = (lampFadeSlow ? ((diff > 0.0f) ? slowMinUp : slowMinDn) : 35.0f) * dtSec;
    if (fabsf(step) < minStep) step = copysignf(minStep, diff);

    if (fabsf(step) >= fabsf(diff) || fabsf(diff - step) <= 0.15f) {
      bool wasSlowFade = lampFadeSlow;
      currentPerceptualBr = targetF;
      currentPwmDuty = targetPwmDuty;
      ledcWrite(PWM_CHANNEL, currentPwmDuty);
      currentBrightness = targetBrightness;
      fadeActive = false;
      lampFadeSlow = false;
      if (!wasSlowFade) {
        unsigned long until = now + 2200UL;
        luxBlankUntilMs = until ? until : 1UL;
      }
      updateRgbIndicator();
    } else {
      currentPerceptualBr += step;
      int nextDuty = ciePerceptualToDuty10(currentPerceptualBr);
      if (nextDuty != currentPwmDuty) {
        currentPwmDuty = nextDuty;
        ledcWrite(PWM_CHANNEL, currentPwmDuty);
      }
      currentBrightness = constrain((int)roundf(currentPerceptualBr), 0, MAX_BRIGHTNESS);
    }
  }
  static int lastBlankDuty = -1;
  if (lampFadeSlow) {
    lastBlankDuty = currentPwmDuty;
  } else if (abs(currentPwmDuty - lastBlankDuty) > 6 || (currentPwmDuty == 0) != (lastBlankDuty == 0)) {
    lastBlankDuty = currentPwmDuty;
    unsigned long until = millis() + 2200UL;
    luxBlankUntilMs = until ? until : 1UL;
  }
}


void turnOnLightOnly(bool isManual) {
  int m = getMinuteOfDay();
  int targetLight = 0;

  if (!isManual && settings.luxLampAuto && roomLuxValid && luxCalState != 1 && !isDeepSleepTime(m)) {
    targetLight = computeAdaptiveLampTarget(m, false);
    if (targetLight > 0) setTargetBrightness(targetLight, false);
    return;
  }

  if (isManual && settings.luxLampAuto && roomLuxValid && luxCalState != 1) {
    targetLight = computeAdaptiveLampTarget(m, true);
    setTargetBrightness(targetLight, true);
    manualLampLuxFollow = (settings.luxLampK10 > 0);
    return;
  }

  if (m < 0) {
    targetLight = isManual ? MAX_BRIGHTNESS : max((int)settings.nightModeBr, (int)FALLBACK_NO_NTP_BR);
  } else if (isManual ? isNightToWakeWindow(m) : isNightTime(m)) {
    targetLight = settings.nightModeBr;
  } else if (isEveningTime(m)) {
    targetLight = MAX_BRIGHTNESS;
  } else if (isDeepSleepTime(m)) {
    if (isManual) targetLight = settings.nightModeBr;
    else return;
  } else {
    if (isManual) targetLight = MAX_BRIGHTNESS;
  }

  if (targetLight > 0) {
    setTargetBrightness(targetLight, isManual);
  }
}


void systemTurnON(bool isManual) {
  int m = getMinuteOfDay();
  if (!isManual && isDeepSleepTime(m)) return;

  turnOnLightOnly(isManual);
  if (isManual) {
    setFan(true, true);
  } else if (!(settings.fanClimateAuto && hasValidRoomClimateSensors())) {
    if (!manualFanOffLock) setFan(true, false);
  } else {
    lastClimateFanChangeMs = 0;
  }
  systemActive = true;
}


void systemTurnOFF(bool isManual, bool wakeLcd) {
  setTargetBrightness(0, isManual, wakeLcd);
  setFan(false, isManual, wakeLcd);

  systemActive = false;
  fanClimateDriven = false;
  radarAbsentStartMs = 0;
  radarCountdownSec = -1;

  if (isManual) {
    manualOverride = false;
    manualLampOffLock = radarOccupied;
    manualFanOverride = false;
    manualFanOffLock = radarOccupied;
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    if (radarOccupied) {
      manualSleep = true;
      Serial.println("[MANUAL] Tat he thong khi con nguoi (ManualSleep = TRUE)");
    }
    setFftManualPower(false);
  }
}


void readdFftEspNowPeer() {
  if (!fftPeerAdded) return;
  esp_now_peer_info_t peerInfo = {};
  memcpy(peerInfo.peer_addr, fftMac, 6);
  peerInfo.channel = 0;
  peerInfo.encrypt = false;
  if (esp_now_is_peer_exist(fftMac)) esp_now_del_peer(fftMac);
  esp_now_add_peer(&peerInfo);
}


void sendFftConfigSyncPacket(bool force) {
  unsigned long now = millis();
  if (!force && lastFftCfgSyncMs != 0 && (now - lastFftCfgSyncMs < 15000UL)) return;
  lastFftCfgSyncMs = now;

  WeatherInfo wSnap = getWeatherSnapshot();
  EspNowConfigPacket cfg = {};
  cfg.magic = ESPNOW_CFG_MAGIC;
  cfg.tempC = (int16_t)roundf(wSnap.temp);
  int maxR = max(wSnap.rainProb, (int)getUpcomingRainAlertPct(wSnap));
  cfg.rainProb = (uint8_t)constrain(maxR, 0, 100);
  cfg.wxValid = wSnap.valid ? 1 : 0;
  cfg.nightHour = settings.nightHour;
  cfg.curfewHour = settings.curfewHour;
  cfg.wakeHour = settings.wakeHour;
  cfg.nightMin = settings.nightMin;
  cfg.curfewMin = settings.curfewMin;
  cfg.wakeMin = settings.wakeMin;
  cfg.eveningHour = settings.eveningHour;
  cfg.eveningMin = settings.eveningMin;
  cfg.fftDayBr = settings.fftDayBr;
  cfg.fftEveBr = settings.fftEveBr;
  cfg.fftNightBr = settings.fftNightBr;
  cfg.fftUnlockLvl = settings.fftUnlockLvl;
  cfg.fftMaxMa = settings.fftMaxMa;
  cfg.luxFftAuto = settings.luxFftAuto ? 1 : 0;
  cfg.luxFftK10 = settings.luxFftK10;
  memcpy(cfg.fftCurveLux, settings.luxFftCurveLux, sizeof(cfg.fftCurveLux));
  memcpy(cfg.fftCurvePct, settings.luxFftCurvePct, sizeof(cfg.fftCurvePct));
  cfg.fftCurveCount = (uint8_t)constrain((int)settings.luxFftCurveCnt, 2, LUX_CURVE_MAX_POINTS);
  for (int i = 0; i < LUX_CURVE_EXT_POINTS; i++) {
    cfg.fftCurveLuxExt[i] = settings.luxFftCurveLux[LUX_CURVE_POINTS + i];
    cfg.fftCurvePctExt[i] = settings.luxFftCurvePct[LUX_CURVE_POINTS + i];
  }
  cfg.fftNightCurveCount = (uint8_t)constrain((int)settings.luxFftNightCurveCnt, 2, LUX_CURVE_MAX_POINTS);
  memcpy(cfg.fftNightCurveLux, settings.luxFftNightCurveLux, sizeof(cfg.fftNightCurveLux));
  memcpy(cfg.fftNightCurvePct, settings.luxFftNightCurvePct, sizeof(cfg.fftNightCurvePct));
  uint32_t sysNow = (uint32_t)time(nullptr);
  cfg.ntpEpoch = (wifiConnected && sysNow >= 1700000000UL) ? sysNow : 0;

  bool useBroadcast = (!fftPeerAdded || bedEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : fftMac;
  esp_now_send(targetMac, (const uint8_t*)&cfg, sizeof(cfg));
}


void sendFftCommand(uint8_t cmdType, int8_t param) {
  EspNowCommandPacket cmd = {};
  cmd.magic = ESPNOW_CMD_MAGIC;
  cmd.cmdType = cmdType;
  cmd.powerMode = fftPowerMode;

  int m = getMinuteOfDay();

  // 1. Sau giờ tắt tới sáng (Curfew / Giới nghiêm): TẮT LUÔN tới sáng mới bật lại
  bool isCurfew  = isDeepSleepTime(m); // Trả về false nếu m < 0 (chưa đồng bộ NTP)

  // 2. Từ đêm tới giờ tắt: CHẾ ĐỘ ĐÊM (ánh sáng ngủ dịu mắt)
  bool isNight   = isNightTime(m);

  // 3. Chiều tối (tối -> đêm)
  bool isEvening = isEveningTime(m);

  // 4. Trạng thái BẬT/TẮT & độ sáng tự động theo từng khung giờ (Bám tay Lux / Ngủ sâu / Đêm / Tối / Ngày / Lux Adaptive)
  if (manualFftLuxFollow && luxFftAdaptiveActive && settings.luxFftAuto && roomLuxValid && luxCalState != 1 && !fftManualSleep) {
    cmd.autoTargetOn = 3;
    cmd.autoBrightness255 = clampFftHw(luxFftAdaptiveHw, settings.fftUnlockLvl);
  } else if (isCurfew || !fftAutoActive || fftManualSleep) {
    cmd.autoTargetOn = 0;
    cmd.autoBrightness255 = 0;
  } else if (isNight && settings.fftNightBr == 0) {
    cmd.autoTargetOn = 0;
    cmd.autoBrightness255 = 0;
  } else if (luxFftAdaptiveActive && settings.luxFftAuto && roomLuxValid && luxCalState != 1) {
    cmd.autoTargetOn = 3;
    cmd.autoBrightness255 = clampFftHw(luxFftAdaptiveHw, settings.fftUnlockLvl);
  } else if (isNight) {
    // Từ đêm tới giờ tắt: giữ nguyên theme hiện tại, chỉ giảm độ sáng ngủ (autoTargetOn=2 -> cap maxHw=18)
    cmd.autoTargetOn = 2;
    cmd.autoBrightness255 = 255; // độ sáng thật nằm ở trần phần cứng (settings.fftNightBr)
  } else if (isEvening) {
    if (settings.fftEveBr == 0) {
      cmd.autoTargetOn = 0;
      cmd.autoBrightness255 = 0;
    } else {
      cmd.autoTargetOn = 1;
      cmd.autoBrightness255 = 255; // độ sáng thật nằm ở trần phần cứng (settings.fftEveBr)
    }
  } else {
    // Ban ngày (từ giờ thức dậy -> chiều tối): Luôn bật FULL 100% (255)
    cmd.autoTargetOn = 1;
    cmd.autoBrightness255 = 255;
  }

  cmd.manualBrightness255 = fftManualBrightness;
  cmd.speedPercent = fftSpeedPercent;
  cmd.themeIndex = (param >= 0) ? param : fftThemeIndex;

  if (cmdType == CMD_SET_POWER_MODE) {
    cmd.powerMode = (uint8_t)param;
    fftPowerMode = (uint8_t)param;
  } else if (cmdType == CMD_SET_BRIGHTNESS) {
    cmd.manualBrightness255 = (uint8_t)param;
    fftManualBrightness = (uint8_t)param;
    cmd.powerMode = PWR_FORCE_ON;
    fftPowerMode = PWR_FORCE_ON;
  } else if (cmdType == CMD_SET_SPEED) {
    cmd.speedPercent = (uint8_t)param;
    fftSpeedPercent = (uint8_t)param;
  } else if (cmdType == CMD_SET_THEME) {
    cmd.themeIndex = param;
    fftThemeIndex = param;
    if (fftPowerMode == PWR_OFF) {
      cmd.powerMode = PWR_FORCE_ON;
      fftPowerMode = PWR_FORCE_ON;
    }
  } else if (cmdType == CMD_STEP_THEME) {
    cmd.themeIndex = param;
    if (fftPowerMode == PWR_OFF) {
      cmd.powerMode = PWR_FORCE_ON;
      fftPowerMode = PWR_FORCE_ON;
    }
  }

  if (cmdType != CMD_SYNC_HEARTBEAT) {
    lastFftCmdSentMs = millis();
  }

  bool useBroadcast = (!fftPeerAdded || bedEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : fftMac;
  if (useBroadcast && fftPeerAdded) {
    readdFftEspNowPeer();
  }
  esp_err_t err = esp_now_send(targetMac, (const uint8_t*)&cmd, sizeof(cmd));
  if (err != ESP_OK) {
    bedEspNowFails++;
    if (bedEspNowConsecFails < 255) bedEspNowConsecFails++;
    readdFftEspNowPeer();
  }
  if (cmdType != CMD_REBOOT_FFT) {
    sendFftConfigSyncPacket(cmdType != CMD_SYNC_HEARTBEAT);
  }
}


void setAutoModeEnabled(bool enabled) {
  bedTempManual = false;
  bool changed = (autoModeEnabled != enabled);
  autoModeEnabled = enabled;
  if (changed) saveAutoModeToNVS();

  if (enabled) {
    manualOverride = false;
    manualLampOffLock = false;
    manualFanOverride = false;
    manualFanOffLock = false;
    lastClimateFanChangeMs = 0;
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    manualSleep = false;
    radarAbsentStartMs = 0;
    radarCountdownSec = -1;
    int m = getMinuteOfDay();
    bool curDeepSleep = isDeepSleepTime(m);
    if (radarOccupied && !curDeepSleep) {
      if (targetBrightness == 0) {
        turnOnLightOnly(false);
      }
      if (!fanState) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false);
        }
      }
    }
    Serial.println("[AUTO DEN] Da BAT che do tu dong (Den ngu & Quat)");
  } else {
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    if (!fftAutoEnabled) {
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
    }
    Serial.println("[AUTO DEN] Da TAT che do tu dong (Den ngu & Quat)");
  }
  resetDashboardCache();
}


void toggleAutoMode() {
  setAutoModeEnabled(!autoModeEnabled);
}


void setFftAutoEnabled(bool enabled) {
  if (!luxCalInternalDriving && luxCalState == 1) {
    abortLuxCalibration("Da huy do doi Auto FFT");
  }
  manualFftLuxFollow = false;
  fftTempManual = false;
  bool changed = (fftAutoEnabled != enabled);
  fftAutoEnabled = enabled;
  if (changed) saveAutoModeToNVS();

  if (enabled) {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftManualSleep = false;
    fftPowerMode = PWR_AUTO_SYNC;
    int m = getMinuteOfDay();
    bool curDeepSleep = isDeepSleepTime(m);
    fftAutoActive = (radarOccupied && !curDeepSleep);
    lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
    sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
    Serial.println("[AUTO FFT] Da BAT che do tu dong (Bang LED Matrix FFT)");
  } else {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftManualSleep = false;
    fftAutoActive = false;
    fftPowerMode = lastFftTelemetry.isMatrixOn ? PWR_FORCE_ON : PWR_OFF;
    lastFftTelemetry.powerMode = fftPowerMode;
    sendFftCommand(CMD_SET_POWER_MODE, fftPowerMode);
    Serial.println("[AUTO FFT] Da TAT che do tu dong (Bang LED Matrix FFT)");
  }
  uiCache.initialized = false;
  fftTabDirtyRedraw = true;
  fftCache.initialized = false;
}


void toggleFftAutoMode() {
  setFftAutoEnabled(!fftAutoEnabled);
}


void setBedTempManual(bool enabled) {
  if (!luxCalInternalDriving && luxCalState == 1) {
    abortLuxCalibration("Da huy do bat/tat Thu cong tam");
  }
  bedTempManual = enabled;
  if (enabled) {
    manualOverride = (targetBrightness > 0);
    manualFanOverride = fanState;
    lampHoldEmpty = (targetBrightness > 0);
    fanHoldEmpty = fanState;
    if (!fftAutoEnabled || fftTempManual) {
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
    }
    appendHealthEvent("BED", "INFO", "Bat Thu cong tam (Den/Quat)");
  } else {
    manualOverride = false;
    manualLampOffLock = false;
    manualFanOverride = false;
    manualFanOffLock = false;
    manualSleep = false;
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    lastClimateFanChangeMs = 0;
    radarAbsentStartMs = 0;
    radarCountdownSec = -1;
    if (autoModeEnabled) {
      int m = getMinuteOfDay();
      bool curDeepSleep = isDeepSleepTime(m);
      if (radarOccupied && !curDeepSleep) {
        if (targetBrightness == 0) {
          turnOnLightOnly(false);
        }
        if (!fanState) {
          if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
            lastClimateFanChangeMs = 0;
          } else {
            setFan(true, false);
          }
        }
      }
    }
    appendHealthEvent("BED", "INFO", "Tat Thu cong tam -> Tro lai Auto");
  }
  resetDashboardCache();
  webStatusDirty = true;
  fbStatusDirty.store(true);
}


void setFftTempManual(bool enabled) {
  if (!luxCalInternalDriving && luxCalState == 1) {
    abortLuxCalibration("Da huy do bat/tat Thu cong tam FFT");
  }
  manualFftLuxFollow = false;
  fftTempManual = enabled;
  if (enabled) {
    fftManualOverride = true;
    fftHoldEmpty = true;
    fftManualSleep = false;
    fftAutoActive = false;
    fftPowerMode = lastFftTelemetry.isMatrixOn ? PWR_FORCE_ON : PWR_OFF;
    lastFftTelemetry.powerMode = fftPowerMode;
    sendFftCommand(CMD_SET_POWER_MODE, fftPowerMode);
    appendHealthEvent("FFT", "INFO", "Bat Thu cong tam (LED FFT)");
  } else {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftManualSleep = false;
    if (fftAutoEnabled) {
      fftPowerMode = PWR_AUTO_SYNC;
      int m = getMinuteOfDay();
      bool curDeepSleep = isDeepSleepTime(m);
      fftAutoActive = (radarOccupied && !curDeepSleep);
      lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
    }
    appendHealthEvent("FFT", "INFO", "Tat Thu cong tam FFT -> Tro lai Auto");
  }
  uiCache.initialized = false;
  fftTabDirtyRedraw = true;
  fftCache.initialized = false;
  webStatusDirty = true;
  fbStatusDirty.store(true);
}


void setFftManualPower(bool on) {
  if (!luxCalInternalDriving && luxCalState == 1) {
    abortLuxCalibration("Da huy do chinh FFT tay");
  }
  luxLearnFftSceneLock = false;
  if (on) {
    fftManualOverride = true;
    fftHoldEmpty = !radarOccupied;
    fftManualSleep = false;
    if (settings.luxFftAuto && roomLuxValid && luxCalState != 1) {
      manualFftLuxFollow = true;
      luxFftAdaptiveHw = computeAdaptiveFftHw(getMinuteOfDay(), true);
      luxFftAdaptiveActive = true;
      fftPowerMode = PWR_AUTO_SYNC;
      lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
      lastFftTelemetry.isMatrixOn = true;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
      Serial.printf("[MANUAL FFT] Bat tam thoi -> Bam Lux (hw=%u)\n", luxFftAdaptiveHw);
    } else {
      manualFftLuxFollow = false;
      fftPowerMode = PWR_FORCE_ON;
      lastFftTelemetry.powerMode = PWR_FORCE_ON;
      lastFftTelemetry.isMatrixOn = true;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_FORCE_ON);
      Serial.printf("[MANUAL FFT] Bat tam thoi (AutoFFT van %s)\n", fftAutoEnabled ? "BAT" : "TAT");
    }
  } else {
    fftManualOverride = false;
    manualFftLuxFollow = false;
    luxFftAdaptiveActive = false;
    fftHoldEmpty = false;
    fftAutoActive = false;
    if (fftAutoEnabled && !fftTempManual) {
      fftManualSleep = radarOccupied;
      fftPowerMode = PWR_AUTO_SYNC;
      lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
      lastFftTelemetry.isMatrixOn = false;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
      Serial.printf("[MANUAL FFT] Tat tam thoi (fftManualSleep=%d, AutoFFT van BAT)\n", fftManualSleep ? 1 : 0);
    } else {
      fftManualSleep = false;
      fftPowerMode = PWR_OFF;
      lastFftTelemetry.powerMode = PWR_OFF;
      lastFftTelemetry.isMatrixOn = false;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_OFF);
      Serial.println("[MANUAL FFT] Tat (AutoFFT dang TAT)");
    }
  }
  uiCache.initialized = false;
}


void setFftManualBrightness(uint8_t br) {
  if (!luxCalInternalDriving && luxCalState == 1) {
    abortLuxCalibration("Da huy do chinh sang FFT tay");
  }
  manualFftLuxFollow = false;
  luxFftAdaptiveActive = false;
  luxLearnFftSceneLock = false;
  br = (uint8_t)constrain((int)br, 10, 255);
  fftManualOverride = true;
  fftHoldEmpty = !radarOccupied;
  fftManualSleep = false;
  fftManualBrightness = br;
  fftPowerMode = PWR_FORCE_ON;
  lastFftTelemetry.brightness255 = br;
  lastFftTelemetry.powerMode = PWR_FORCE_ON;
  lastFftTelemetry.isMatrixOn = true;
  sendFftCommand(CMD_SET_BRIGHTNESS, br);
  uiCache.initialized = false;
}


void stepScreenTab(int dir) {
  static const int kOrder[4] = {2, 5, 0, 3}; // Trái ngoài (GIF) <-> Thời tiết <-> Chính <-> Phải (FFT)
  if (currentTab == 2) stopGifPlayer();

  int pos = -1;
  for (int i = 0; i < 4; i++) {
    if (kOrder[i] == currentTab) { pos = i; break; }
  }
  int nextTab = 0;
  if (pos >= 0) {
    nextTab = kOrder[(pos + (dir < 0 ? 3 : 1)) % 4];
  }

  currentTab = nextTab;
  wakeScreen();
  lastUIDrawTime = 0;
  if (nextTab == 0) {
    resetDashboardCache();
  } else if (nextTab == 2) {
    startRandomGif(true);
  } else if (nextTab == 3) {
    fftTabDirtyRedraw = true;
    fftCache.initialized = false;
  } else if (nextTab == 5) {
    weatherTabDirtyRedraw = true;
  }
}


void executeAction(uint8_t actionId) {
  wakeScreen();
  switch (actionId) {
    case ACT_ID_LAMP_TOGGLE:
      if (targetBrightness > 0) setTargetBrightness(0, true);
      else turnOnLightOnly(true);
      break;

    case ACT_ID_FAN_TOGGLE:
      toggleFan(true);
      break;

    case ACT_ID_FAN_ON:
      setFan(true, true);
      break;

    case ACT_ID_NIGHT_MODE:
      // Toggle giữa Chế độ Ngủ đêm và Đèn Max 100%
      if (targetBrightness >= MAX_BRIGHTNESS - 15) {
        setTargetBrightness(settings.nightModeBr, true);
      } else {
        setTargetBrightness(MAX_BRIGHTNESS, true);
      }
      break;

    case ACT_ID_LAMP_MINUS:
      changeBrightness(-STEP_IR);
      break;

    case ACT_ID_LAMP_PLUS:
      changeBrightness(STEP_IR);
      break;

    case ACT_ID_LAMP_MAX:
      setTargetBrightness(MAX_BRIGHTNESS, true);
      break;

    case ACT_ID_OFF_ALL:
      systemTurnOFF(true);
      break;

    case ACT_ID_OPEN_GIF:
      currentTab = 2;
      startRandomGif(true);
      break;

    case ACT_ID_SD_TOGGLE:
      if (sdCardMounted) {
        ejectSDCard();
      } else {
        remountSDCard();
      }
      resetDashboardCache();
      break;

    case ACT_ID_FFT_POWER:
      setFftManualPower(!lastFftTelemetry.isMatrixOn);
      break;

    case ACT_ID_FFT_AUTO:
      toggleFftAutoMode();
      break;

    case ACT_ID_FFT_BR_UP:
      setFftManualBrightness((uint8_t)constrain((int)fftManualBrightness + 25, 10, 255));
      break;

    case ACT_ID_FFT_BR_DOWN:
      setFftManualBrightness((uint8_t)constrain((int)fftManualBrightness - 25, 10, 255));
      break;

    case ACT_ID_FFT_SPD_UP:
      fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent + 15, 10, 200);
      sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
      break;

    case ACT_ID_FFT_SPD_DOWN:
      fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent - 15, 10, 200);
      sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
      break;

    case ACT_ID_FFT_THEME_PREV:
      sendFftCommand(CMD_STEP_THEME, -1);
      break;

    case ACT_ID_FFT_THEME_NEXT:
      sendFftCommand(CMD_STEP_THEME, 1);
      break;

    case ACT_ID_FFT_THEME_0:
      sendFftCommand(CMD_SET_THEME, 0);
      break;

    case ACT_ID_FFT_THEME_1:
      sendFftCommand(CMD_SET_THEME, 1);
      break;

    case ACT_ID_FFT_THEME_2:
      sendFftCommand(CMD_SET_THEME, 2);
      break;

    case ACT_ID_FFT_THEME_3:
      sendFftCommand(CMD_SET_THEME, 3);
      break;

    case ACT_ID_FFT_THEME_4:
      sendFftCommand(CMD_SET_THEME, 4);
      break;

    case ACT_ID_FFT_THEME_5:
      sendFftCommand(CMD_SET_THEME, 5);
      break;

    case ACT_ID_FFT_THEME_6:
      sendFftCommand(CMD_SET_THEME, 6);
      break;

    case ACT_ID_FFT_THEME_7:
      sendFftCommand(CMD_SET_THEME, 7);
      break;

    case ACT_ID_FFT_NIGHT:
      // Toggle giữa Độ sáng ngủ đêm (FFT_NIGHT_LOGIC_BR) và Max sáng (255) cho FFT
      setFftManualBrightness((fftManualBrightness >= 220) ? FFT_NIGHT_LOGIC_BR : 255);
      break;

    case ACT_ID_AUTO_TOGGLE:
      toggleAutoMode();
      break;

    case ACT_ID_SCREEN_LEFT:
      stepScreenTab(-1);
      break;

    case ACT_ID_SCREEN_RIGHT:
      stepScreenTab(+1);
      break;

    case ACT_ID_TOGGLE_HEALTH:
      if (currentTab == 6) {
        currentTab = 0;
        resetDashboardCache();
        lastUIDrawTime = 0;
      } else {
        if (currentTab == 2) stopGifPlayer();
        currentTab = 6;
        healthTabDirtyRedraw = true;
        lastUIDrawTime = 0;
      }
      break;

    case ACT_ID_BED_TEMP_MANUAL:
      setBedTempManual(!bedTempManual);
      break;

    case ACT_ID_FFT_TEMP_MANUAL:
      setFftTempManual(!fftTempManual);
      break;
  }
}

