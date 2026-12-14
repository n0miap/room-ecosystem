#include "RadarControl.h"
#include "Device.h"
#include "DeviceCore.h"
#include "DisplayDriver.h"
#include "DisplayTabs.h"
#include "Storage.h"
#include "SleepLogger.h"

void pollRadarUART() {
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


void processRadarPresenceAndCountdown(int curMinOfDay) {
  pollRadarUART();
  unsigned long now = millis();
  bool curDeepSleep = isDeepSleepTime(curMinOfDay);

  static bool prevInit = false;
  static bool prevAutoEn = true;
  static bool prevFftAutoEn = true;
  static bool prevManualOvr = false;
  static bool prevManualFanOvr = false;
  static bool prevFftManualOvr = false;
  static bool prevBedTempMan = false;
  static bool prevFftTempMan = false;
  if (!prevInit) {
    prevInit = true;
    prevAutoEn = autoModeEnabled;
    prevFftAutoEn = fftAutoEnabled;
    prevManualOvr = manualOverride;
    prevManualFanOvr = manualFanOverride;
    prevFftManualOvr = fftManualOverride;
    prevBedTempMan = bedTempManual;
    prevFftTempMan = fftTempManual;
  }

  // Nếu đang trong giờ ngủ sâu (curfew -> wake): khóa tự động FFT nếu đang bật
  if (curDeepSleep && fftAutoEnabled && !fftTempManual && fftAutoActive) {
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
        if (autoModeEnabled && !bedTempManual && !manualSleep) {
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

    // Bảng LED FFT đi theo công tắc riêng fftAutoEnabled, fftTempManual, fftManualSleep & fftManualOverride
    if (fftAutoEnabled && !fftTempManual && !curDeepSleep && !fftManualSleep && !fftManualOverride && !fftAutoActive) {
      fftAutoActive = true;
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else {
    bool lampNeedsAutoOff = autoModeEnabled && !bedTempManual && (targetBrightness > 0) && !lampHoldEmpty;
    bool fanNeedsAutoOff  = autoModeEnabled && !bedTempManual && fanState && !fanHoldEmpty;
    bool bedNeedsOff      = lampNeedsAutoOff || fanNeedsAutoOff;
    bool fftNeedsOff      = fftAutoEnabled && !fftTempManual && (fftAutoActive || fftManualOverride || (fftPowerMode == PWR_FORCE_ON)) && !fftHoldEmpty;
    bool sleepNeedsReset  = (!bedTempManual && manualSleep) || (!fftTempManual && fftManualSleep);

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
                            (!prevFftManualOvr && fftManualOverride) ||
                            (!prevBedTempMan && bedTempManual) ||
                            (!prevFftTempMan && fftTempManual);
    if (radarContinuousAbsentStartMs == 0 || autoJustDisabled) {
      radarContinuousAbsentStartMs = now;
    }

    bool needBedReenable = (!autoModeEnabled || bedTempManual || manualOverride || manualFanOverride || manualFanOffLock || manualSleep || lampHoldEmpty || fanHoldEmpty);
    bool needFftReenable = (!fftAutoEnabled || fftTempManual || fftManualOverride || fftManualSleep || fftHoldEmpty || fftPowerMode != PWR_AUTO_SYNC);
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
  prevBedTempMan = bedTempManual;
  prevFftTempMan = fftTempManual;
}


void processScheduleTransitions(int curMinOfDay) {
  static TimePeriod lastPeriod = PERIOD_UNKNOWN;
  TimePeriod curPeriod = getTimePeriod(curMinOfDay);
  if (curPeriod == PERIOD_UNKNOWN) return;
  if (curPeriod == lastPeriod) return;

  TimePeriod prevPeriod = lastPeriod;
  lastPeriod = curPeriod;

  if (curPeriod == PERIOD_DEEP_SLEEP) {
    if (autoModeEnabled && !bedTempManual && (systemActive || targetBrightness > 0 || fanState)) {
      systemTurnOFF(false, false);
      manualOverride = false;
      manualFanOverride = false;
      lampHoldEmpty = false;
      fanHoldEmpty = false;
    }
    if (!bedTempManual) {
      manualFanOffLock = false;
      fanClimateDriven = false;
      lastClimateFanChangeMs = 0;
    }
    if (fftAutoEnabled && !fftTempManual) {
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
    if (!bedTempManual) {
      manualSleep = false;
      manualFanOffLock = false;
      lastClimateFanChangeMs = 0;
    }
    if (!fftTempManual) {
      fftManualSleep = false;
    }
  }

  bool fftWakeSynced = false;
  if (prevPeriod == PERIOD_DEEP_SLEEP && fftAutoEnabled && !fftTempManual) {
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
    if (autoModeEnabled && !bedTempManual && !manualOverride && targetBrightness > 0) {
      if (!(settings.luxLampAuto && roomLuxValid && luxCalState != 1 &&
            roomAmbientLux < (float)max((int)settings.luxDarkTh + 10, (int)settings.luxBrightTh))) {
        setTargetBrightness(0, false, false);
      }
    }
    if (prevPeriod == PERIOD_DEEP_SLEEP && radarOccupied) {
      if (autoModeEnabled && !bedTempManual && !fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
      if (fftAutoEnabled && !fftTempManual && !fftManualOverride && !fftAutoActive) {
        fftAutoActive = true;
      }
    }
    if (fftAutoEnabled && !fftTempManual && !fftManualOverride && !fftWakeSynced) {
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else if (curPeriod == PERIOD_EVENING) {
    if (radarOccupied && autoModeEnabled && !bedTempManual && !manualSleep && !manualOverride) {
      int tgt = (settings.luxLampAuto && roomLuxValid && luxCalState != 1)
                ? computeAdaptiveLampTarget(curMinOfDay)
                : MAX_BRIGHTNESS;
      if (tgt > 0 && targetBrightness < tgt) {
        setTargetBrightness(tgt, false, false);
      }
      if (!fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
    }
    if (radarOccupied && fftAutoEnabled && !fftTempManual && !fftManualSleep && !fftManualOverride) {
      fftAutoActive = true;
      if (!fftWakeSynced) sendFftCommand(CMD_SYNC_HEARTBEAT);
    } else if (fftWakeSynced) {
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else if (curPeriod == PERIOD_NIGHT) {
    if (radarOccupied && autoModeEnabled && !bedTempManual && !manualSleep && !manualOverride) {
      int tgt = (settings.luxLampAuto && roomLuxValid && luxCalState != 1)
                ? computeAdaptiveLampTarget(curMinOfDay)
                : settings.nightModeBr;
      if (targetBrightness != tgt) {
        setTargetBrightness(tgt, false, false);
      }
      if (!fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
    }
    if (fftAutoEnabled && !fftTempManual && !fftManualOverride) {
      if (radarOccupied && !fftManualSleep) fftAutoActive = true;
      if (!fftWakeSynced) sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  }
}


void processClimateFanAutomation(int curMinOfDay) {
  static unsigned long lastEvalMs = 0;
  unsigned long now = millis();
  if (lastEvalMs != 0 && (now - lastEvalMs < 500UL)) return;
  lastEvalMs = now;

  if (!autoModeEnabled) {
    strlcpy(fanAutoReason, "Tắt Auto chung", sizeof(fanAutoReason));
    return;
  }
  if (bedTempManual) {
    strlcpy(fanAutoReason, "Thủ công tạm", sizeof(fanAutoReason));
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


void setSleepTimerMinutes(int minutes) {
  if (minutes <= 0) {
    sleepTimerEndMs = 0;
    sleepTimerFadeStartBr = 0;
    return;
  }
  sleepTimerEndMs = millis() + (unsigned long)minutes * 60000UL;
  sleepTimerFadeStartBr = targetBrightness;
  lastSleepFadeStepMs = 0;
}


void processSleepTimer() {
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


void updateScreenBrightness(int curMinOfDay) {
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


void updateRainAlertRgbPulse(int curMinOfDay, const WeatherInfo& w) {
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

namespace {
struct LuxCalSession {
  uint8_t step = 0; // 1=dark, 2=lamp, 3=fft
  unsigned long startMs = 0;
  unsigned long stepStartMs = 0;
  unsigned long lastSeenSampleMs = 0;
  float sumLux = 0.0f;
  uint8_t sampleCnt = 0;
  float baseLux = 0.0f;
  float lampLux = 0.0f;
  float fftLux = 0.0f;

  int prevTargetBr = 0;
  bool prevManualOvr = false;
  bool prevManualSleep = false;
  bool prevAutoEn = true;
  bool prevFftAutoEn = true;
  uint8_t prevFftMode = PWR_AUTO_SYNC;
  uint8_t prevFftManualBr = 180;
  bool prevFftManualOvr = false;
  bool prevFftManualSleep = false;
  bool prevFftAutoActive = false;
} sLuxCal;

void restorePreCalibrationState() {
  luxCalInternalDriving = true;
  autoModeEnabled = sLuxCal.prevAutoEn;
  manualOverride = sLuxCal.prevManualOvr;
  manualSleep = sLuxCal.prevManualSleep;
  setTargetBrightness(sLuxCal.prevTargetBr, sLuxCal.prevManualOvr, false);
  manualOverride = sLuxCal.prevManualOvr;
  manualSleep = sLuxCal.prevManualSleep;

  fftAutoEnabled = sLuxCal.prevFftAutoEn;
  fftManualOverride = sLuxCal.prevFftManualOvr;
  fftManualSleep = sLuxCal.prevFftManualSleep;
  fftAutoActive = sLuxCal.prevFftAutoActive;
  fftPowerMode = sLuxCal.prevFftMode;
  fftManualBrightness = sLuxCal.prevFftManualBr;
  lastFftTelemetry.powerMode = sLuxCal.prevFftMode;
  if (sLuxCal.prevFftMode == PWR_FORCE_ON) {
    sendFftCommand(CMD_SET_BRIGHTNESS, sLuxCal.prevFftManualBr);
  } else {
    sendFftCommand(CMD_SET_POWER_MODE, sLuxCal.prevFftMode);
  }
  luxCalInternalDriving = false;
}
} // namespace

void updateRoomLuxFromEnvPacket(unsigned long now) {
  bool ok = (lastFftEnv.sensorFlags2 & ENV_FLAG2_VEML_OK) && (lastFftEnv.roomLuxX10 != ROOM_LUX_INVALID);
  if (!ok) {
    roomLuxValid = false;
    luxFftAdaptiveActive = false;
    return;
  }
  roomRawLux = (float)lastFftEnv.roomLuxX10 / 10.0f;
  lastVemlSampleMs = now ? now : 1UL;

  float lampLinFrac = constrain((float)currentPwmDuty / (float)PWM_MAX_DUTY, 0.0f, 1.0f);
  float fftMaFrac = (fftHealthOnline && lastFftTelemetry.isMatrixOn)
                    ? ((float)lastFftHealth.estCurrentMa / 1000.0f)
                    : 0.0f;
  float selfLux = ((float)settings.luxLampK10 * 0.1f) * lampLinFrac +
                  ((float)settings.luxFftK10 * 0.1f) * fftMaFrac;
  float estAmb = max(0.0f, roomRawLux - selfLux);

  if (!roomLuxValid) {
    roomAmbientLux = estAmb;
    roomLuxValid = true;
  } else if ((int32_t)(now - luxBlankUntilMs) >= 0 && abs(targetPwmDuty - currentPwmDuty) <= 8) {
    roomAmbientLux = roomAmbientLux * 0.78f + estAmb * 0.22f;
  }
}

bool startLuxCalibration() {
  if (!roomLuxValid) {
    luxCalState = 3;
    strlcpy(luxCalMsg, "Chua thay VEML7700 tren bus I2C", sizeof(luxCalMsg));
    webStatusDirty = true;
    fbStatusDirty.store(true);
    return false;
  }
  if (luxCalState == 1) return true;

  unsigned long now = millis();
  sLuxCal.prevTargetBr = targetBrightness;
  sLuxCal.prevManualOvr = manualOverride;
  sLuxCal.prevManualSleep = manualSleep;
  sLuxCal.prevAutoEn = autoModeEnabled;
  sLuxCal.prevFftAutoEn = fftAutoEnabled;
  sLuxCal.prevFftMode = fftPowerMode;
  sLuxCal.prevFftManualBr = fftManualBrightness;
  sLuxCal.prevFftManualOvr = fftManualOverride;
  sLuxCal.prevFftManualSleep = fftManualSleep;
  sLuxCal.prevFftAutoActive = fftAutoActive;

  sLuxCal.step = 1;
  sLuxCal.startMs = now;
  sLuxCal.stepStartMs = now;
  sLuxCal.lastSeenSampleMs = lastVemlSampleMs;
  sLuxCal.sumLux = 0.0f;
  sLuxCal.sampleCnt = 0;
  sLuxCal.baseLux = 0.0f;
  sLuxCal.lampLux = 0.0f;
  sLuxCal.fftLux = 0.0f;

  luxCalState = 1;
  strlcpy(luxCalMsg, "B1/3: Tat den & FFT do nen toi...", sizeof(luxCalMsg));

  luxCalInternalDriving = true;
  setTargetBrightness(0, false, false);
  fftPowerMode = PWR_OFF;
  lastFftTelemetry.powerMode = PWR_OFF;
  sendFftCommand(CMD_SET_POWER_MODE, PWR_OFF);
  luxCalInternalDriving = false;

  webStatusDirty = true;
  fbStatusDirty.store(true);
  appendHealthEvent("BED", "INFO", "Bat dau Tu hieu chuan VEML7700 (~10s)");
  return true;
}

void abortLuxCalibration(const char* reason) {
  if (luxCalState != 1) return;
  restorePreCalibrationState();
  luxCalState = 3;
  strlcpy(luxCalMsg, (reason && reason[0]) ? reason : "Da huy hieu chuan", sizeof(luxCalMsg));
  sLuxCal.step = 0;
  webStatusDirty = true;
  fbStatusDirty.store(true);
}

void processLuxCalibration() {
  if (luxCalState != 1) return;
  unsigned long now = millis();
  if (!roomLuxValid) {
    abortLuxCalibration("Mat tin hieu VEML7700 khi hieu chuan");
    return;
  }
  if (now - sLuxCal.startMs >= 18000UL) {
    abortLuxCalibration("Het thoi gian cho VEML7700 (18s)");
    return;
  }

  unsigned long stepElapsed = now - sLuxCal.stepStartMs;
  unsigned long settleMs = (sLuxCal.step == 3) ? 2500UL : 2200UL;
  if (stepElapsed < settleMs) {
    sLuxCal.lastSeenSampleMs = lastVemlSampleMs;
    return;
  }

  if (lastVemlSampleMs != sLuxCal.lastSeenSampleMs) {
    sLuxCal.lastSeenSampleMs = lastVemlSampleMs;
    sLuxCal.sumLux += roomRawLux;
    sLuxCal.sampleCnt++;
  }
  if (sLuxCal.sampleCnt < 2 && stepElapsed < settleMs + 2500UL) return;

  float avgLux = (sLuxCal.sampleCnt > 0) ? (sLuxCal.sumLux / (float)sLuxCal.sampleCnt) : roomRawLux;
  if (sLuxCal.step == 1) {
    sLuxCal.baseLux = avgLux;
    sLuxCal.step = 2;
    sLuxCal.stepStartMs = now;
    sLuxCal.sumLux = 0.0f;
    sLuxCal.sampleCnt = 0;
    strlcpy(luxCalMsg, "B2/3: Bat Den 100% do he so tu chieu...", sizeof(luxCalMsg));
    luxCalInternalDriving = true;
    setTargetBrightness(MAX_BRIGHTNESS, false, false);
    luxCalInternalDriving = false;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (sLuxCal.step == 2) {
    sLuxCal.lampLux = avgLux;
    sLuxCal.step = 3;
    sLuxCal.stepStartMs = now;
    sLuxCal.sumLux = 0.0f;
    sLuxCal.sampleCnt = 0;
    strlcpy(luxCalMsg, "B3/3: Bat FFT Max do he so FFT...", sizeof(luxCalMsg));
    luxCalInternalDriving = true;
    setTargetBrightness(0, false, false);
    fftPowerMode = PWR_FORCE_ON;
    fftManualBrightness = 255;
    lastFftTelemetry.powerMode = PWR_FORCE_ON;
    sendFftCommand(CMD_SET_BRIGHTNESS, 255);
    luxCalInternalDriving = false;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (sLuxCal.step == 3) {
    sLuxCal.fftLux = avgLux;
    float kLamp = max(0.0f, sLuxCal.lampLux - sLuxCal.baseLux);
    uint16_t calMa = (fftHealthOnline && lastFftTelemetry.isMatrixOn) ? lastFftHealth.estCurrentMa : 0;
    float kFft = (calMa >= 30) ? max(0.0f, (sLuxCal.fftLux - sLuxCal.baseLux) * 1000.0f / (float)calMa) : 0.0f;

    settings.luxLampK10 = (uint16_t)constrain((int)lroundf(kLamp * 10.0f), 0, 60000);
    settings.luxFftK10  = (uint16_t)constrain((int)lroundf(kFft * 10.0f), 0, 60000);
    saveSettingsToNVS();
    restorePreCalibrationState();

    // Dat lai ambientLux ve gia tri thuc sau hieu chuan
    roomAmbientLux = sLuxCal.baseLux;
    luxBlankUntilMs = now + 1800UL;
    luxCalState = 2;
    sLuxCal.step = 0;
    snprintf(luxCalMsg, sizeof(luxCalMsg), "OK: kDen=%.1f, kFFT=%.1f (nen %.1fLx)", kLamp, kFft, sLuxCal.baseLux);
    appendHealthEvent("BED", "INFO", luxCalMsg);
    settingsDirtyRedraw = true;
    resetDashboardCache();
    webStatusDirty = true;
    fbStatusDirty.store(true);
  }
}

int computeAdaptiveLampTarget(int curMinOfDay) {
  int periodMaxBr = isNightTime(curMinOfDay) ? (int)settings.nightModeBr : MAX_BRIGHTNESS;
  float darkTh = (float)settings.luxDarkTh;
  float brightTh = (float)max((int)settings.luxDarkTh + 10, (int)settings.luxBrightTh);
  if (!roomLuxValid || !settings.luxLampAuto) return periodMaxBr;
  if (settings.luxLampK10 == 0) {
    return (roomAmbientLux <= darkTh) ? periodMaxBr : 0;
  }
  if (roomAmbientLux >= brightTh * 1.15f) return 0;
  float t = constrain((brightTh - roomAmbientLux) / (brightTh - darkTh), 0.0f, 1.0f);
  int minBr = min(18, periodMaxBr);
  return constrain((int)roundf((float)minBr + t * (float)max(0, periodMaxBr - minBr)), 0, periodMaxBr);
}

void processLuxAdaptiveAutomation(int curMinOfDay) {
  static unsigned long darkHoldSinceMs = 0;
  static unsigned long brightHoldSinceMs = 0;
  static unsigned long lastLampAdjMs = 0;
  static unsigned long lastFftLuxSendMs = 0;
  static int16_t lastSentFftHw = -1;

  unsigned long now = millis();
  if (luxCalState == 1 || !roomLuxValid) {
    darkHoldSinceMs = 0;
    brightHoldSinceMs = 0;
    if (!roomLuxValid) {
      luxFftAdaptiveActive = false;
      lastSentFftHw = -1;
    }
    return;
  }

  float darkTh = (float)settings.luxDarkTh;
  float brightTh = (float)max((int)settings.luxDarkTh + 10, (int)settings.luxBrightTh);
  bool curDeepSleep = isDeepSleepTime(curMinOfDay);

  // --- A. FULL ADAPTIVE DIMMING CHO ĐÈN BEDLIGHT ---
  if (radarOccupied && autoModeEnabled && !bedTempManual && !manualOverride && !manualSleep && !curDeepSleep && settings.luxLampAuto) {
    int periodMaxBr = isNightTime(curMinOfDay) ? (int)settings.nightModeBr : MAX_BRIGHTNESS;
    if (settings.luxLampK10 == 0) {
      // Chua hieu chuan: chi tu bat khi phong that toi, khong tu tat do anh den tu chieu
      brightHoldSinceMs = 0;
      if (targetBrightness == 0) {
        if (roomAmbientLux <= darkTh) {
          if (darkHoldSinceMs == 0) darkHoldSinceMs = now;
          if (now - darkHoldSinceMs >= 4000UL) {
            darkHoldSinceMs = 0;
            setTargetBrightness(periodMaxBr, false, false);
            lastLampAdjMs = now;
          }
        } else {
          darkHoldSinceMs = 0;
        }
      } else {
        darkHoldSinceMs = 0;
        if (targetBrightness > periodMaxBr && (now - lastLampAdjMs >= 2500UL)) {
          setTargetBrightness(periodMaxBr, false, false);
          lastLampAdjMs = now;
        }
      }
    } else {
      if (targetBrightness == 0) {
        brightHoldSinceMs = 0;
        if (roomAmbientLux <= brightTh * 0.80f) {
          if (darkHoldSinceMs == 0) darkHoldSinceMs = now;
          if (now - darkHoldSinceMs >= 4000UL) {
            darkHoldSinceMs = 0;
            int br = computeAdaptiveLampTarget(curMinOfDay);
            if (br > 0) {
              setTargetBrightness(br, false, false);
              lastLampAdjMs = now;
            }
          }
        } else {
          darkHoldSinceMs = 0;
        }
      } else {
        darkHoldSinceMs = 0;
        if (roomAmbientLux >= brightTh * 1.15f) {
          if (brightHoldSinceMs == 0) brightHoldSinceMs = now;
          if (now - brightHoldSinceMs >= 10000UL) {
            brightHoldSinceMs = 0;
            setTargetBrightness(0, false, false);
            lastLampAdjMs = now;
          }
        } else {
          brightHoldSinceMs = 0;
          int desiredBr = computeAdaptiveLampTarget(curMinOfDay);
          if (desiredBr > 0 && abs(desiredBr - targetBrightness) >= 6 && (now - lastLampAdjMs >= 2500UL)) {
            setTargetBrightness(desiredBr, false, false);
            lastLampAdjMs = now;
          }
        }
      }
    }
  } else {
    darkHoldSinceMs = 0;
    brightHoldSinceMs = 0;
  }

  // --- B. ADAPTIVE BRIGHTNESS CHO BẢNG LED FFT ---
  if (settings.luxFftAuto && fftAutoEnabled && !fftTempManual && fftAutoActive && !fftManualOverride && !fftManualSleep && !curDeepSleep) {
    if (isNightTime(curMinOfDay) && settings.fftNightBr == 0) {
      if (luxFftAdaptiveActive) {
        luxFftAdaptiveActive = false;
        lastSentFftHw = -1;
        sendFftCommand(CMD_SYNC_HEARTBEAT);
      }
      return;
    }
    float lampLinFrac = constrain((float)currentPwmDuty / (float)PWM_MAX_DUTY, 0.0f, 1.0f);
    float lampSelfLux = ((float)settings.luxLampK10 * 0.1f) * lampLinFrac;
    float displayLux = roomAmbientLux + 0.12f * lampSelfLux;
    float u = constrain((log1pf(max(0.0f, displayLux)) - log1pf(darkTh)) / max(0.1f, log1pf(brightTh) - log1pf(darkTh)), 0.0f, 1.0f);

    uint8_t loHw = (settings.fftNightBr > 0) ? settings.fftNightBr : 4;
    uint8_t hiHw = isNightTime(curMinOfDay)
                   ? max(loHw, min(settings.fftEveBr, (uint8_t)30))
                   : (isEveningTime(curMinOfDay) ? settings.fftEveBr : settings.fftDayBr);
    if (hiHw < loHw) hiHw = loHw;
    uint8_t targetHw = clampFftHw((int)roundf((float)loHw + u * (float)(hiHw - loHw)), settings.fftUnlockLvl);

    bool prevAct = luxFftAdaptiveActive;
    luxFftAdaptiveActive = true;
    luxFftAdaptiveHw = targetHw;
    if (!prevAct || (abs((int)targetHw - (int)lastSentFftHw) >= 2 && (now - lastFftLuxSendMs >= 1500UL))) {
      lastSentFftHw = targetHw;
      lastFftLuxSendMs = now;
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else {
    if (luxFftAdaptiveActive) {
      luxFftAdaptiveActive = false;
      lastSentFftHw = -1;
      if (fftAutoEnabled) sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  }
}

