#ifndef DEVICE_H
#define DEVICE_H

#include "DeviceCore.h"
#include "WeatherClient.h"

// =============================================================================
// --- 8. ĐỒNG BỘ THỜI GIAN NTP & PHÂN LOẠI KHUNG GIỜ ---
// =============================================================================
inline void syncNTPTime() {
  configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
  Serial.println("[NTP] Dang dong bo gio GMT+7...");
}

inline bool fetchCurrentTime(struct tm* outTime) {
  bool ok = getLocalTime(outTime, 0);
  if (ok) ntpSynced = true;
  return ok;
}

inline int getHour() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour;
}

inline int getMinuteOfDay() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour * 60 + timeinfo.tm_min;
}

inline int toMinuteOfDay(uint8_t h, uint8_t m) {
  return (int)h * 60 + (int)m;
}

inline bool isMinuteInRange(int curM, int startM, int endM) {
  if (curM < 0 || curM >= 1440) return false;
  if (startM == endM) return false;
  if (startM < endM) return (curM >= startM && curM < endM);
  return (curM >= startM || curM < endM);
}

inline bool isDeepSleepTime(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  return isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.curfewHour, settings.curfewMin),
                         toMinuteOfDay(settings.wakeHour, settings.wakeMin));
}

inline bool isNightTime(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return false;
  return !isDeepSleepTime(curMinOfDay) &&
         isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.nightHour, settings.nightMin),
                         toMinuteOfDay(settings.curfewHour, settings.curfewMin));
}

inline bool isEveningTime(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return false;
  return !isDeepSleepTime(curMinOfDay) &&
         !isNightTime(curMinOfDay) &&
         isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.eveningHour, settings.eveningMin),
                         toMinuteOfDay(settings.nightHour, settings.nightMin));
}

enum TimePeriod : uint8_t {
  PERIOD_UNKNOWN    = 0,
  PERIOD_DAY        = 1,
  PERIOD_EVENING    = 2,
  PERIOD_NIGHT      = 3,
  PERIOD_DEEP_SLEEP = 4
};

inline TimePeriod getTimePeriod(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return PERIOD_UNKNOWN;
  if (isDeepSleepTime(curMinOfDay)) return PERIOD_DEEP_SLEEP;
  if (isNightTime(curMinOfDay))     return PERIOD_NIGHT;
  if (isEveningTime(curMinOfDay))   return PERIOD_EVENING;
  return PERIOD_DAY;
}

inline const char* getActiveModeName(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return "Chưa có giờ NTP (Dự phòng)";
  if (isEveningTime(curMinOfDay)) return "Chiều tối: Sáng MAX";
  if (isNightTime(curMinOfDay))   return "Ban đêm: Sáng dịu";
  if (isDeepSleepTime(curMinOfDay)) return "Ngủ sâu: Khóa Radar";
  return "Ban ngày: Tắt";
}

// =============================================================================
// --- 9. ĐIỀU KHIỂN ĐÈN 10-BIT 24kHz GAMMA FADE NON-BLOCKING ---
// =============================================================================
inline void setTargetBrightness(int target, bool isManual = false, bool wakeLcd = true) {
  target = constrain(target, 0, MAX_BRIGHTNESS);
  targetBrightness = target;
  targetPwmDuty = logicalToGammaDuty(target);

  if (wakeLcd) wakeScreen();

  if (isManual) {
    if (target > 0) {
      systemActive = true;
      manualOverride = true;
      lampHoldEmpty = !radarOccupied;
      manualSleep = false;
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
      Serial.printf("[MANUAL] Bat den: %d/255 (PWM10: %d/1023)\n", target, targetPwmDuty);
    } else {
      manualOverride = false;
      lampHoldEmpty = false;
      if (!fanState) systemActive = false;
      if (radarOccupied) {
        manualSleep = true;
        Serial.println("[MANUAL] Tat den khi con nguoi (ManualSleep = TRUE)");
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

inline void changeBrightness(int amount) {
  if (amount < 0 && targetBrightness <= 0) return;
  int newBr = constrain(targetBrightness + amount, 5, MAX_BRIGHTNESS);
  setTargetBrightness(newBr, true);
}

inline float currentPerceptualBr = 0.0f;

inline void updateLightFade() {
  static bool fadeActive = false;
  float targetF = (float)targetBrightness;

  if (currentPwmDuty == targetPwmDuty && fabsf(currentPerceptualBr - targetF) <= 0.15f) {
    fadeActive = false;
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

    // Fade trực tiếp trong không gian cảm nhận CIE 1931 L* -> mắt người thấy mượt đều từ 1%..100%
    float diff = targetF - currentPerceptualBr;
    float alpha = 1.0f - expf(-dtSec / 0.16f);
    float step = diff * alpha;
    float minStep = 35.0f * dtSec;
    if (fabsf(step) < minStep) step = copysignf(minStep, diff);

    if (fabsf(step) >= fabsf(diff) || fabsf(diff - step) <= 0.15f) {
      currentPerceptualBr = targetF;
      currentPwmDuty = targetPwmDuty;
      ledcWrite(PWM_CHANNEL, currentPwmDuty);
      currentBrightness = targetBrightness;
      fadeActive = false;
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
}

// =============================================================================
// --- 10. LOGIC BẬT / TẮT THEO KỊCH BẢN ---
// =============================================================================

inline void turnOnLightOnly(bool isManual = false) {
  int m = getMinuteOfDay();
  int targetLight = 0;

  if (m < 0) {
    targetLight = isManual ? MAX_BRIGHTNESS : max((int)settings.nightModeBr, (int)FALLBACK_NO_NTP_BR);
  } else if (isNightTime(m)) {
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

inline void systemTurnON(bool isManual = false) {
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

inline void systemTurnOFF(bool isManual = false, bool wakeLcd = true) {
  setTargetBrightness(0, isManual, wakeLcd);
  setFan(false, isManual, wakeLcd);

  systemActive = false;
  fanClimateDriven = false;
  radarAbsentStartMs = 0;
  radarCountdownSec = -1;

  if (isManual) {
    manualOverride = false;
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

// =============================================================================
// --- 10B. GỬI LỆNH ESP-NOW SANG ESP32-S3 FFT & THỰC THI 23 HÀNH ĐỘNG NÚT BẤM ---
// =============================================================================
inline unsigned long lastFftCmdSentMs = 0;
inline unsigned long lastFftCfgSyncMs = 0;

inline void readdFftEspNowPeer() {
  if (!fftPeerAdded) return;
  esp_now_peer_info_t peerInfo = {};
  memcpy(peerInfo.peer_addr, fftMac, 6);
  peerInfo.channel = 0;
  peerInfo.encrypt = false;
  if (esp_now_is_peer_exist(fftMac)) esp_now_del_peer(fftMac);
  esp_now_add_peer(&peerInfo);
}

inline void sendFftConfigSyncPacket(bool force = false) {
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
  uint32_t sysNow = (uint32_t)time(nullptr);
  cfg.ntpEpoch = (wifiConnected && sysNow >= 1700000000UL) ? sysNow : 0;

  bool useBroadcast = (!fftPeerAdded || bedEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : fftMac;
  esp_now_send(targetMac, (const uint8_t*)&cfg, sizeof(cfg));
}

inline void sendFftCommand(uint8_t cmdType, int8_t param) {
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

  // 4. Trạng thái BẬT/TẮT & độ sáng tự động theo từng khung giờ (Ngủ sâu / Đêm / Tối / Ngày)
  if (isCurfew || !fftAutoActive || fftManualSleep) {
    cmd.autoTargetOn = 0;
    cmd.autoBrightness255 = 0;
  } else if (isNight) {
    if (settings.fftNightBr == 0) { // 0 = Tắt
      cmd.autoTargetOn = 0;
      cmd.autoBrightness255 = 0;
    } else {
      // Từ đêm tới giờ tắt: giữ nguyên theme hiện tại, chỉ giảm độ sáng ngủ (autoTargetOn=2 -> cap maxHw=18)
      cmd.autoTargetOn = 2;
      cmd.autoBrightness255 = 255; // độ sáng thật nằm ở trần phần cứng (settings.fftNightBr)
    }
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
  sendFftConfigSyncPacket(cmdType != CMD_SYNC_HEARTBEAT);
}

inline void setAutoModeEnabled(bool enabled) {
  bool changed = (autoModeEnabled != enabled);
  autoModeEnabled = enabled;
  if (changed) saveAutoModeToNVS();

  if (enabled) {
    manualOverride = false;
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
    if (radarOccupied && !curDeepSleep && !systemActive) {
      systemTurnON(false);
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

inline void toggleAutoMode() {
  setAutoModeEnabled(!autoModeEnabled);
}

inline void setFftAutoEnabled(bool enabled) {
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

inline void toggleFftAutoMode() {
  setFftAutoEnabled(!fftAutoEnabled);
}

inline void setFftManualPower(bool on) {
  if (on) {
    fftManualOverride = true;
    fftHoldEmpty = !radarOccupied;
    fftManualSleep = false;
    fftPowerMode = PWR_FORCE_ON;
    lastFftTelemetry.powerMode = PWR_FORCE_ON;
    lastFftTelemetry.isMatrixOn = true;
    sendFftCommand(CMD_SET_POWER_MODE, PWR_FORCE_ON);
    Serial.printf("[MANUAL FFT] Bat tam thoi (AutoFFT van %s)\n", fftAutoEnabled ? "BAT" : "TAT");
  } else {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftAutoActive = false;
    if (fftAutoEnabled) {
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

inline void setFftManualBrightness(uint8_t br) {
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

inline void stepScreenTab(int dir) {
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

inline void executeAction(uint8_t actionId) {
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
  }
}


#endif // DEVICE_H
