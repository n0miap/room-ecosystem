#ifndef RADAR_CONTROL_H
#define RADAR_CONTROL_H

#include "Device.h"

// =============================================================================
// --- 11. BỘ GIẢI MÃ FRAME UART HLK-LD2410C + COUNTDOWN TẮT ĐÈN ---
// =============================================================================
inline void pollRadarUART() {
  static uint8_t rxBuf[96];
  static uint8_t rxLen = 0;
  static unsigned long radarDropStartMs = 0;
  static unsigned long lastUartWarnMs = 0;
  bool gotNewFrame = false;

  while (radarSerial.available()) {
    uint8_t b = radarSerial.read();

    if (rxLen >= sizeof(rxBuf)) {
      memmove(rxBuf, rxBuf + 1, sizeof(rxBuf) - 1);
      rxLen = sizeof(rxBuf) - 1;
    }
    rxBuf[rxLen++] = b;

    if (rxLen >= 23 &&
        rxBuf[rxLen - 4] == 0xF8 &&
        rxBuf[rxLen - 3] == 0xF7 &&
        rxBuf[rxLen - 2] == 0xF6 &&
        rxBuf[rxLen - 1] == 0xF5) {
      for (int hdr = (int)rxLen - 23; hdr >= 0; hdr--) {
        if (rxBuf[hdr] == 0xF4 && rxBuf[hdr + 1] == 0xF3 &&
            rxBuf[hdr + 2] == 0xF2 && rxBuf[hdr + 3] == 0xF1) {
          uint16_t frameLen = (uint16_t)(rxLen - hdr);
          uint16_t payloadLen = (uint16_t)rxBuf[hdr + 4] | ((uint16_t)rxBuf[hdr + 5] << 8);
          if (payloadLen >= 13 &&
              (uint16_t)(10 + payloadLen) == frameLen &&
              (rxBuf[hdr + 6] == 0x01 || rxBuf[hdr + 6] == 0x02) &&
              rxBuf[hdr + 7] == 0xAA &&
              rxBuf[rxLen - 6] == 0x55) {
            uint8_t  state      = rxBuf[hdr + 8] & 0x03;
            uint16_t moveDist   = (uint16_t)rxBuf[hdr + 9]  | ((uint16_t)rxBuf[hdr + 10] << 8);
            uint8_t  moveEng    = rxBuf[hdr + 11];
            uint16_t statDist   = (uint16_t)rxBuf[hdr + 12] | ((uint16_t)rxBuf[hdr + 13] << 8);
            uint8_t  statEng    = rxBuf[hdr + 14];
            uint16_t detectDist = (uint16_t)rxBuf[hdr + 15] | ((uint16_t)rxBuf[hdr + 16] << 8);

            uint16_t bestDist = 0;
            if (state == 1) {
              bestDist = (moveDist > 0) ? moveDist : detectDist;
            } else if (state == 2) {
              bestDist = (statDist > 0) ? statDist : detectDist;
            } else if (state == 3) {
              if (moveDist > 0 && statDist > 0) {
                bestDist = min(moveDist, statDist);
              } else if (moveDist == 0 && statDist == 0) {
                bestDist = detectDist;
              } else {
                bestDist = (detectDist > 0 && detectDist <= max(moveDist, statDist)) ? detectDist : 0;
              }
              if (detectDist > 0 && detectDist < bestDist) {
                bestDist = detectDist;
              }
            }

            radarTargetType = state;
            radarMoveDistCm = moveDist;
            radarStatDistCm = statDist;
            radarDetDistCm = detectDist;
            radarMoveEnergy = moveEng;
            radarStatEnergy = statEng;
            radarRawDistCm = (state != 0) ? bestDist : 0;
            lastRadarFrameMs = millis();
            radarFrameCount++;
            gotNewFrame = true;
            rxLen = 0;
            break;
          }
        }
      }
    }
  }

  unsigned long now = millis();
  bool uartFresh = (lastRadarFrameMs > 0 && (now - lastRadarFrameMs < RADAR_UART_TIMEOUT_MS));
  radarUartActive = uartFresh;

  bool rawOccupied = false;
  if (uartFresh) {
    uint16_t offThresh = (settings.radarMaxDistCm > 0)
                         ? (uint16_t)min(1000, (int)settings.radarMaxDistCm + RADAR_HYSTERESIS_CM)
                         : 0;
    uint16_t activeThresh = radarOccupied ? offThresh : settings.radarMaxDistCm;
    rawOccupied = (settings.radarMaxDistCm > 0) &&
                  (radarTargetType != 0) &&
                  (radarRawDistCm <= activeThresh);
  } else {
    if (lastRadarFrameMs > 0 && (now - lastUartWarnMs >= 10000UL)) {
      lastUartWarnMs = now;
      Serial.println("[RADAR] Mat tin hieu UART > 5s -> fallback HLK_OUT_PIN");
    }
    rawOccupied = (settings.radarMaxDistCm > 0) && (digitalRead(HLK_OUT_PIN) == HIGH);
    radarRawDistCm = rawOccupied ? settings.radarMaxDistCm : 0;
  }

  if (rawOccupied) {
    radarOccupied = true;
    radarDropStartMs = 0;
    radarLiveDistCm = radarRawDistCm;
  } else if (radarOccupied) {
    if (radarDropStartMs == 0) {
      radarDropStartMs = now;
    } else if (now - radarDropStartMs >= RADAR_GLITCH_DROP_MS) {
      radarOccupied = false;
      radarDropStartMs = 0;
      radarLiveDistCm = (uartFresh && radarTargetType != 0) ? radarRawDistCm : 0;
    }
  } else {
    radarDropStartMs = 0;
    radarLiveDistCm = (uartFresh && radarTargetType != 0) ? radarRawDistCm : 0;
  }

  if (gotNewFrame) {
    feedSleepRadarFrame(radarOccupied, radarTargetType, radarLiveDistCm,
                        radarMoveEnergy, radarStatEnergy, settings);
  }
}

inline void processRadarPresenceAndCountdown(int curMinOfDay) {
  pollRadarUART();
  unsigned long now = millis();
  bool curDeepSleep = isDeepSleepTime(curMinOfDay);

  static bool prevInit = false;
  static bool prevAutoEn = true;
  static bool prevFftAutoEn = true;
  static bool prevManualOvr = false;
  static bool prevManualFanOvr = false;
  static bool prevFftManualOvr = false;
  if (!prevInit) {
    prevInit = true;
    prevAutoEn = autoModeEnabled;
    prevFftAutoEn = fftAutoEnabled;
    prevManualOvr = manualOverride;
    prevManualFanOvr = manualFanOverride;
    prevFftManualOvr = fftManualOverride;
  }

  // Nếu đang trong giờ ngủ sâu (curfew -> wake): khóa tự động FFT nếu đang bật
  if (curDeepSleep && fftAutoEnabled && fftAutoActive) {
    fftAutoActive = false;
    sendFftCommand(CMD_SYNC_HEARTBEAT);
  }

  if (radarOccupied) {
    radarAbsentStartMs = 0;
    radarCountdownSec = -1;
    radarContinuousAbsentStartMs = 0;
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    fftHoldEmpty = false;

    if (!lastRadarOccupied) {
      Serial.printf("[RADAR] Phat hien nguoi trong vung: %u cm (<= %u cm)\n",
                    radarLiveDistCm, settings.radarMaxDistCm);
      if (!curDeepSleep) {
        wakeScreen();
        if (autoModeEnabled && !manualSleep) {
          if (targetBrightness == 0 && !manualOverride) {
            turnOnLightOnly(false);
          }
          if (!fanState && !manualFanOverride && !manualFanOffLock) {
            if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
              lastClimateFanChangeMs = 0;
            } else {
              setFan(true, false);
            }
          }
        }
      }
    }

    // Bảng LED FFT đi theo công tắc riêng fftAutoEnabled, fftManualSleep & fftManualOverride
    if (fftAutoEnabled && !curDeepSleep && !fftManualSleep && !fftManualOverride && !fftAutoActive) {
      fftAutoActive = true;
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else {
    bool lampNeedsAutoOff = autoModeEnabled && (targetBrightness > 0) && !lampHoldEmpty;
    bool fanNeedsAutoOff  = autoModeEnabled && fanState && !fanHoldEmpty;
    bool bedNeedsOff      = lampNeedsAutoOff || fanNeedsAutoOff;
    bool fftNeedsOff      = fftAutoEnabled && (fftAutoActive || fftManualOverride || (fftPowerMode == PWR_FORCE_ON)) && !fftHoldEmpty;
    bool sleepNeedsReset  = manualSleep || fftManualSleep;

    // Đếm ngược khi có thiết bị tự động đang bật HOẶC cần xóa khóa manualSleep khi rời phòng
    if (bedNeedsOff || fftNeedsOff || sleepNeedsReset) {
      if (radarAbsentStartMs == 0) {
        radarAbsentStartMs = now;
        if (bedNeedsOff || fftNeedsOff) {
          Serial.printf("[RADAR] Ngoai vung (%u cm) -> Bat dau dem nguoc %u giay...\n",
                        radarLiveDistCm, settings.radarOffDelaySec);
        }
      }

      unsigned long elapsedSec = (now - radarAbsentStartMs) / 1000UL;
      if (elapsedSec >= settings.radarOffDelaySec) {
        if (bedNeedsOff || fftNeedsOff) {
          Serial.println("[RADAR] Het thoi gian countdown -> Tu dong TAT!");
        }
        if (lampNeedsAutoOff && fanNeedsAutoOff) {
          systemTurnOFF(false, false);
          manualOverride = false;
          manualFanOverride = false;
          lampHoldEmpty = false;
          fanHoldEmpty = false;
        } else {
          if (lampNeedsAutoOff) {
            setTargetBrightness(0, false, false);
            manualOverride = false;
            lampHoldEmpty = false;
          }
          if (fanNeedsAutoOff) {
            setFan(false, false, false);
            manualFanOverride = false;
            fanHoldEmpty = false;
          }
        }
        if (fftNeedsOff) {
          bool wasManualMode = (fftPowerMode != PWR_AUTO_SYNC);
          fftManualOverride = false;
          fftHoldEmpty = false;
          fftAutoActive = false;
          if (wasManualMode) {
            fftPowerMode = PWR_AUTO_SYNC;
            lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
            lastFftTelemetry.isMatrixOn = false;
            sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
          } else {
            sendFftCommand(CMD_SYNC_HEARTBEAT);
          }
        }
        manualSleep = false;
        fftManualSleep = false;
        manualFanOffLock = false;
        fanClimateDriven = false;
        lastClimateFanChangeMs = 0;
        radarAbsentStartMs = 0;
        radarCountdownSec = -1;
      } else {
        radarCountdownSec = (bedNeedsOff || fftNeedsOff)
                            ? ((int)settings.radarOffDelaySec - (int)elapsedSec)
                            : -1;
      }
    } else {
      // Phòng đang trống và mọi thứ tự động đã tắt -> Đứng yên, KHÔNG chạy countdown!
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
    }

    // Rời phòng liên tục >= 1 giờ -> Tự động bật lại Auto cho cả Bedlight & FFT
    bool autoJustDisabled = (prevAutoEn && !autoModeEnabled) ||
                            (prevFftAutoEn && !fftAutoEnabled) ||
                            (!prevManualOvr && manualOverride) ||
                            (!prevManualFanOvr && manualFanOverride) ||
                            (!prevFftManualOvr && fftManualOverride);
    if (radarContinuousAbsentStartMs == 0 || autoJustDisabled) {
      radarContinuousAbsentStartMs = now;
    }

    bool needBedReenable = (!autoModeEnabled || manualOverride || manualFanOverride || manualFanOffLock || manualSleep || lampHoldEmpty || fanHoldEmpty);
    bool needFftReenable = (!fftAutoEnabled || fftManualOverride || fftManualSleep || fftHoldEmpty || fftPowerMode != PWR_AUTO_SYNC);
    if (needBedReenable || needFftReenable) {
      if (now - radarContinuousAbsentStartMs >= AUTO_REENABLE_AWAY_MS) {
        if (needBedReenable) {
          setAutoModeEnabled(true);
        }
        if (needFftReenable) {
          setFftAutoEnabled(true);
        }
        radarContinuousAbsentStartMs = now;
        Serial.println("[AUTO] Roi vung radar lien tuc >= 1 gio -> Tu dong BAT lai Auto (Bedlight & FFT)!");
        appendHealthEvent("BED", "INFO", "Roi phong >= 1h -> Tu bat lai Auto");
      }
    } else {
      radarContinuousAbsentStartMs = now;
    }
  }

  lastRadarOccupied = radarOccupied;
  prevAutoEn = autoModeEnabled;
  prevFftAutoEn = fftAutoEnabled;
  prevManualOvr = manualOverride;
  prevManualFanOvr = manualFanOverride;
  prevFftManualOvr = fftManualOverride;
}

inline void processScheduleTransitions(int curMinOfDay) {
  static TimePeriod lastPeriod = PERIOD_UNKNOWN;
  TimePeriod curPeriod = getTimePeriod(curMinOfDay);
  if (curPeriod == PERIOD_UNKNOWN) return;
  if (curPeriod == lastPeriod) return;

  TimePeriod prevPeriod = lastPeriod;
  lastPeriod = curPeriod;

  if (curPeriod == PERIOD_DEEP_SLEEP) {
    if (autoModeEnabled && (systemActive || targetBrightness > 0 || fanState)) {
      systemTurnOFF(false, false);
      manualOverride = false;
      manualFanOverride = false;
      lampHoldEmpty = false;
      fanHoldEmpty = false;
    }
    manualFanOffLock = false;
    fanClimateDriven = false;
    lastClimateFanChangeMs = 0;
    if (fftAutoEnabled) {
      fftManualOverride = false;
      fftHoldEmpty = false;
      fftAutoActive = false;
      if (fftPowerMode != PWR_AUTO_SYNC) {
        fftPowerMode = PWR_AUTO_SYNC;
        lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
        sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
      } else {
        sendFftCommand(CMD_SYNC_HEARTBEAT);
      }
    }
    curfewExecuted = true;
    Serial.println("[SCHEDULE] Buoc vao khung Ngu sau / Gioi nghiem -> Tat tu dong!");
    return;
  }

  curfewExecuted = false;

  // Rời khung Ngủ sâu (vd 06:00 sáng) hoặc sang Ban ngày -> Reset khóa sleep & khóa tắt quạt tay
  if (prevPeriod == PERIOD_DEEP_SLEEP || (curPeriod == PERIOD_DAY && (prevPeriod == PERIOD_NIGHT || prevPeriod == PERIOD_EVENING))) {
    manualSleep = false;
    fftManualSleep = false;
    manualFanOffLock = false;
    lastClimateFanChangeMs = 0;
  }

  bool fftWakeSynced = false;
  if (prevPeriod == PERIOD_DEEP_SLEEP && fftAutoEnabled) {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftManualSleep = false;
    if (radarOccupied) fftAutoActive = true;
    if (fftPowerMode != PWR_AUTO_SYNC) {
      fftPowerMode = PWR_AUTO_SYNC;
      lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
      fftWakeSynced = true;
    }
  }

  if (curPeriod == PERIOD_DAY) {
    if (autoModeEnabled && !manualOverride && targetBrightness > 0) {
      setTargetBrightness(0, false, false);
    }
    if (prevPeriod == PERIOD_DEEP_SLEEP && radarOccupied) {
      if (autoModeEnabled && !fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
      if (fftAutoEnabled && !fftManualOverride && !fftAutoActive) {
        fftAutoActive = true;
      }
    }
    if (fftAutoEnabled && !fftManualOverride && !fftWakeSynced) {
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else if (curPeriod == PERIOD_EVENING) {
    if (radarOccupied && autoModeEnabled && !manualSleep && !manualOverride) {
      if (targetBrightness < MAX_BRIGHTNESS) {
        setTargetBrightness(MAX_BRIGHTNESS, false, false);
      }
      if (!fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
    }
    if (radarOccupied && fftAutoEnabled && !fftManualSleep && !fftManualOverride) {
      fftAutoActive = true;
      if (!fftWakeSynced) sendFftCommand(CMD_SYNC_HEARTBEAT);
    } else if (fftWakeSynced) {
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else if (curPeriod == PERIOD_NIGHT) {
    if (radarOccupied && autoModeEnabled && !manualSleep && !manualOverride) {
      if (targetBrightness != settings.nightModeBr) {
        setTargetBrightness(settings.nightModeBr, false, false);
      }
      if (!fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
    }
    if (fftAutoEnabled && !fftManualOverride) {
      if (radarOccupied && !fftManualSleep) fftAutoActive = true;
      if (!fftWakeSynced) sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  }
}

// =============================================================================
// --- 11B. TỰ ĐỘNG QUẠT THEO NHIỆT ĐỘ (SHT45) & CO2 (SCD40) ---
// =============================================================================
inline void processClimateFanAutomation(int curMinOfDay) {
  static unsigned long lastEvalMs = 0;
  unsigned long now = millis();
  if (lastEvalMs != 0 && (now - lastEvalMs < 500UL)) return;
  lastEvalMs = now;

  if (!autoModeEnabled) {
    strlcpy(fanAutoReason, "Tắt Auto chung", sizeof(fanAutoReason));
    return;
  }
  if (!settings.fanClimateAuto) {
    strlcpy(fanAutoReason, "Chế độ Radar", sizeof(fanAutoReason));
    return;
  }
  if (manualFanOverride) {
    strlcpy(fanAutoReason, "Khóa tay: BẬT", sizeof(fanAutoReason));
    return;
  }
  if (manualFanOffLock) {
    strlcpy(fanAutoReason, "Khóa tay: TẮT", sizeof(fanAutoReason));
    return;
  }
  if (!radarOccupied) {
    strlcpy(fanAutoReason, "Chờ Radar", sizeof(fanAutoReason));
    return;
  }
  bool deepSleep = isDeepSleepTime(curMinOfDay);
  if ((deepSleep || manualSleep) && !settings.fanAllowDeepSleep) {
    if (fanClimateDriven && fanState) {
      setFan(false, false, false);
      fanClimateDriven = false;
    }
    strlcpy(fanAutoReason, deepSleep ? "Khóa Ngủ sâu" : "Khóa Ngủ tay", sizeof(fanAutoReason));
    return;
  }
  if (!hasValidRoomClimateSensors()) {
    strlcpy(fanAutoReason, "CB Offline (Radar)", sizeof(fanAutoReason));
    if (!fanState) setFan(true, false, false);
    return;
  }

  bool hasTemp = (lastFftEnv.roomTempX10 != -32768);
  int16_t tX10 = lastFftEnv.roomTempX10;
  bool hasCo2 = (lastFftEnv.co2Ppm > 0);
  uint16_t co2 = lastFftEnv.co2Ppm;

  bool tempHot  = hasTemp && (tX10 >= (int16_t)settings.fanTempOnX10);
  bool tempCool = !hasTemp || (tX10 <= (int16_t)settings.fanTempOnX10 - FAN_TEMP_HYST_X10);
  bool co2High  = hasCo2 && (co2 >= settings.fanCo2OnPpm);
  bool co2Ok    = !hasCo2 || ((int32_t)co2 <= (int32_t)settings.fanCo2OnPpm - FAN_CO2_HYST_PPM);
  bool holdReady = (lastClimateFanChangeMs == 0) || ((now - lastClimateFanChangeMs) >= FAN_CLIMATE_MIN_HOLD_MS);

  if (!fanState) {
    if (tempHot || co2High) {
      if (holdReady) {
        setFan(true, false, false);
        fanClimateDriven = true;
        lastClimateFanChangeMs = now ? now : 1;
        const char* why = (tempHot && co2High) ? "Nhiệt+CO2 -> BẬT"
                        : (tempHot ? "Nhiệt cao -> BẬT" : "CO2 cao -> BẬT");
        strlcpy(fanAutoReason, why, sizeof(fanAutoReason));
        char logMsg[64];
        snprintf(logMsg, sizeof(logMsg), "Auto Quat ON: %.1fC, CO2 %uppm",
                 hasTemp ? (tX10 / 10.0f) : 0.0f, (unsigned int)co2);
        appendHealthEvent("BED", "INFO", logMsg);
      } else {
        unsigned long remSec = (FAN_CLIMATE_MIN_HOLD_MS - (now - lastClimateFanChangeMs) + 999UL) / 1000UL;
        snprintf(fanAutoReason, sizeof(fanAutoReason), "Chờ bật (%lus)", remSec);
      }
    } else {
      strlcpy(fanAutoReason, "Mát & Thoáng (TẮT)", sizeof(fanAutoReason));
    }
  } else {
    if (tempHot && co2High) {
      strlcpy(fanAutoReason, "Nhiệt+CO2 cao (BẬT)", sizeof(fanAutoReason));
    } else if (tempHot) {
      strlcpy(fanAutoReason, "Nhiệt cao (BẬT)", sizeof(fanAutoReason));
    } else if (co2High) {
      strlcpy(fanAutoReason, "CO2 cao (BẬT)", sizeof(fanAutoReason));
    } else if (tempCool && co2Ok) {
      if (holdReady) {
        setFan(false, false, false);
        fanClimateDriven = false;
        lastClimateFanChangeMs = now ? now : 1;
        strlcpy(fanAutoReason, "Mát & Thoáng -> TẮT", sizeof(fanAutoReason));
        char logMsg[64];
        snprintf(logMsg, sizeof(logMsg), "Auto Quat OFF: %.1fC, CO2 %uppm",
                 hasTemp ? (tX10 / 10.0f) : 0.0f, (unsigned int)co2);
        appendHealthEvent("BED", "INFO", logMsg);
      } else {
        unsigned long remSec = (FAN_CLIMATE_MIN_HOLD_MS - (now - lastClimateFanChangeMs) + 999UL) / 1000UL;
        snprintf(fanAutoReason, sizeof(fanAutoReason), "Giữ mát (%lus)", remSec);
      }
    } else {
      strlcpy(fanAutoReason, "Vùng đệm (BẬT)", sizeof(fanAutoReason));
    }
  }
}

inline void setSleepTimerMinutes(int minutes) {
  if (minutes <= 0) {
    sleepTimerEndMs = 0;
    sleepTimerFadeStartBr = 0;
    return;
  }
  sleepTimerEndMs = millis() + (unsigned long)minutes * 60000UL;
  sleepTimerFadeStartBr = targetBrightness;
  lastSleepFadeStepMs = 0;
}

inline void processSleepTimer() {
  if (sleepTimerEndMs == 0) return;
  unsigned long now = millis();
  if ((long)(now - sleepTimerEndMs) >= 0) {
    sleepTimerEndMs = 0;
    sleepTimerFadeStartBr = 0;
    Serial.println("[SLEEP TIMER] Het gio -> Tat den, quat va bang LED FFT!");
    systemTurnOFF(true, false);
    return;
  }
  unsigned long remMs = sleepTimerEndMs - now;
  if (targetBrightness > sleepTimerFadeStartBr) {
    sleepTimerFadeStartBr = targetBrightness;
  }
  if (remMs <= 60000UL && targetBrightness > 0 && sleepTimerFadeStartBr > 0 && (now - lastSleepFadeStepMs >= 2500)) {
    lastSleepFadeStepMs = now;
    int fadedBr = (int)((uint64_t)sleepTimerFadeStartBr * remMs / 60000UL);
    if (fadedBr < targetBrightness) {
      setTargetBrightness(max(1, fadedBr), false, false);
    }
  }
}

// Tự động bật GIF Screensaver vào ban ngày/tối, giảm sáng ban đêm, hoặc tắt hẳn đèn nền lúc ngủ sâu
inline void updateScreenBrightness(int curMinOfDay = -2) {
  bool deepSleep = isDeepSleepTime(curMinOfDay);
  bool nightTime = isNightTime(curMinOfDay);
  static uint8_t lastTargetBl = 255;

  // Sáng hôm sau khi có người thì đánh thức lại màn hình đang tắt đèn nền
  if (!deepSleep && !nightTime && screenBlanked && radarOccupied) {
    wakeScreen();
    lastTargetBl = 255;
    return;
  }

  if (settings.lcdDimTimeoutSec == 0) {
    if (!screenBlanked && (screenDimmed || lastTargetBl != settings.lcdBrightActive)) {
      setBacklight(settings.lcdBrightActive);
      screenDimmed = false;
      lastTargetBl = settings.lcdBrightActive;
    }
    return;
  }

  unsigned long now = millis();
  unsigned long dimTimeoutMs = (unsigned long)constrain((int)settings.lcdDimTimeoutSec, 1, 3600) * 1000UL;
  if (now - lastTouchOrActivity <= dimTimeoutMs) {
    if (!screenDimmed && !screenBlanked && lastTargetBl != settings.lcdBrightActive) {
      setBacklight(settings.lcdBrightActive);
      lastTargetBl = settings.lcdBrightActive;
    }
    return;
  }

  bool protectIrTab = (currentTab == 4 && irHasUnsavedChanges);

  if (deepSleep || nightTime) {
    // Ban đêm / Ngủ sâu: Đóng GIF hoặc Tab khác, quay về Dashboard (trừ Tab 4 đang học IR chưa lưu)
    if (currentTab != 0 && !protectIrTab) {
      stopGifPlayer();
      currentTab = 0;
      resetDashboardCache();
    }
    uint8_t targetBl = deepSleep ? 0 : settings.lcdBrightDimmed;
    if (!screenDimmed || lastTargetBl != targetBl) {
      setBacklight(targetBl);
      screenDimmed = true;
      screenBlanked = (targetBl == 0);
      lastTargetBl = targetBl;
    }
  } else {
    // Ban ngày / Chiều tối: xử lý tất cả các Tab (trừ Tab 4 đang học IR chưa lưu)
    if (radarOccupied) {
      if (!gifFileList.empty() && currentTab != 2 && !protectIrTab) {
        currentTab = 2;
        startRandomGif(true);
      }
      if (screenDimmed || screenBlanked || lastTargetBl != settings.lcdBrightActive) {
        setBacklight(settings.lcdBrightActive);
        screenDimmed = false;
        screenBlanked = false;
        lastTargetBl = settings.lcdBrightActive;
      }
    } else {
      if (currentTab == 2) {
        stopGifPlayer();
        currentTab = 0;
        resetDashboardCache();
      } else if (currentTab != 0 && !protectIrTab) {
        currentTab = 0;
        resetDashboardCache();
      }
      if (!screenDimmed || lastTargetBl != settings.lcdBrightDimmed) {
        setBacklight(settings.lcdBrightDimmed);
        screenDimmed = true;
        screenBlanked = false;
        lastTargetBl = settings.lcdBrightDimmed;
      }
    }
  }
}

// Nháy dịu LED RGB khi mưa >= 70% (xanh dương) hoặc CO2 >= 1200 ppm (cam-đỏ ấm), trừ giờ ngủ sâu
inline void updateRainAlertRgbPulse(int curMinOfDay, const WeatherInfo& w) {
  static unsigned long lastPulseStepMs = 0;
  static bool wasPulsing = false;
  unsigned long now = millis();
  if (now - lastPulseStepMs < 60) return;
  lastPulseStepMs = now;

  bool rainAlert = (getUpcomingRainAlertPct(w) >= 70);
  bool co2Alert  = hasValidRoomClimateSensors() && (lastFftEnv.co2Ppm >= 1200);
  bool canPulse  = (rainAlert || co2Alert) && !isDeepSleepTime(curMinOfDay);
  if (!canPulse) {
    if (wasPulsing) {
      wasPulsing = false;
      updateRgbIndicator();
    }
    return;
  }

  // Giữ phản hồi nháy xanh lá ngắn khi vừa chạm / bấm remote
  if (now - lastTouchOrActivity < 1400) return;

  wasPulsing = true;
  uint32_t phase = now % 3200UL;
  uint32_t half = (phase < 1600UL) ? phase : (3200UL - phase);
  bool showRain = rainAlert && (!co2Alert || ((now / 3200UL) % 2 == 0));
  if (showRain) {
    uint8_t blue = (uint8_t)(8 + (half * 52UL) / 1600UL);
    uint8_t green = (uint8_t)(2 + (half * 12UL) / 1600UL);
    setRgb(0, green, blue);
  } else {
    uint8_t red = (uint8_t)(14 + (half * 54UL) / 1600UL);
    uint8_t green = (uint8_t)(4 + (half * 14UL) / 1600UL);
    setRgb(red, green, 0);
  }
}


#endif // RADAR_CONTROL_H
