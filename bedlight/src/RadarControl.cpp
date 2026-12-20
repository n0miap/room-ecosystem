#include "RadarControl.h"
#include "Device.h"
#include "DeviceCore.h"
#include "DisplayDriver.h"
#include "DisplayTabs.h"
#include "Storage.h"
#include "SleepLogger.h"
#include <SD_MMC.h>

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
          if (targetBrightness == 0 && !manualOverride && !manualLampOffLock) {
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
    bool sleepNeedsReset  = (!bedTempManual && (manualSleep || manualLampOffLock || manualFanOffLock)) || (!fftTempManual && fftManualSleep);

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
          bool wasManualMode = (fftPowerMode != PWR_AUTO_SYNC) || manualFftLuxFollow;
          fftManualOverride = false;
          manualFftLuxFollow = false;
          luxFftAdaptiveActive = false;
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
        if (!bedTempManual) {
          manualSleep = false;
          manualLampOffLock = false;
          manualFanOffLock = false;
          fanClimateDriven = false;
          lastClimateFanChangeMs = 0;
        }
        if (!fftTempManual) {
          fftManualSleep = false;
        }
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

    bool needBedReenable = (!autoModeEnabled || bedTempManual || manualOverride || manualLampOffLock || manualFanOverride || manualFanOffLock || manualSleep || lampHoldEmpty || fanHoldEmpty);
    bool needFftReenable = (!fftAutoEnabled || fftTempManual || fftManualOverride || manualFftLuxFollow || fftManualSleep || fftHoldEmpty || fftPowerMode != PWR_AUTO_SYNC);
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


static float getLampOffCutoffLux(bool isNight = false) {
  int cnt = constrain((int)(isNight ? settings.luxLampNightCurveCnt : settings.luxLampCurveCnt), 2, LUX_CURVE_MAX_POINTS);
  const uint16_t* lx = isNight ? settings.luxLampNightCurveLux : settings.luxLampCurveLux;
  const uint8_t*  py = isNight ? settings.luxLampNightCurvePct : settings.luxLampCurvePct;
  if (py[cnt - 1] != 0) return 0.0f;
  int idx = cnt - 1;
  while (idx > 0 && py[idx - 1] == 0) idx--;
  return max(10.0f, (float)lx[idx]);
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
      manualLampOffLock = false;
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
      manualLampOffLock = false;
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
      float cutoff = getLampOffCutoffLux();
      float dayCutoff = (cutoff > 0.0f) ? cutoff : 99999.0f;
      if (!(settings.luxLampAuto && roomLuxValid && luxCalState != 1 &&
            roomAmbientLux < dayCutoff)) {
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
    if (radarOccupied && autoModeEnabled && !bedTempManual && !manualSleep) {
      if (!manualOverride && !manualLampOffLock) {
        int tgt = (settings.luxLampAuto && roomLuxValid && luxCalState != 1)
                  ? computeAdaptiveLampTarget(curMinOfDay)
                  : MAX_BRIGHTNESS;
        if (tgt > 0 && targetBrightness < tgt) {
          setTargetBrightness(tgt, false, false);
        }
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
    if (radarOccupied && autoModeEnabled && !bedTempManual && !manualSleep) {
      if (!manualOverride && !manualLampOffLock) {
        int tgt = (settings.luxLampAuto && roomLuxValid && luxCalState != 1)
                  ? computeAdaptiveLampTarget(curMinOfDay)
                  : settings.nightModeBr;
        if (targetBrightness != tgt) {
          setTargetBrightness(tgt, false, false);
        }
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
  uint8_t step = 0; // 1=dark, 2=25%, 3=50%, 4=75%, 5=100%, 6=fft
  unsigned long startMs = 0;
  unsigned long stepStartMs = 0;
  unsigned long lastSeenSampleMs = 0;
  float sumLux = 0.0f;
  uint8_t sampleCnt = 0;
  float baseLux = 0.0f;
  float lamp25Lux = 0.0f;
  float lamp50Lux = 0.0f;
  float lamp75Lux = 0.0f;
  float lamp100Lux = 0.0f;
  float fftLux = 0.0f;
  uint32_t maSum = 0;
  uint8_t maCnt = 0;

  int prevTargetBr = 0;
  bool prevManualOvr = false;
  bool prevManualLampOffLock = false;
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
  manualLampOffLock = sLuxCal.prevManualLampOffLock;
  manualSleep = sLuxCal.prevManualSleep;
  setTargetBrightness(sLuxCal.prevTargetBr, sLuxCal.prevManualOvr, false);
  manualOverride = sLuxCal.prevManualOvr;
  manualLampOffLock = sLuxCal.prevManualLampOffLock;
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

float evalLampSelfLux(int duty10) {
  int d = constrain(duty10, 0, PWM_MAX_DUTY);
  if (d <= 0 || settings.luxLampK10 == 0) return 0.0f;
  float k100 = (float)settings.luxLampK10 * 0.1f;
  if (settings.luxLampK25_10 == 0 && settings.luxLampK50_10 == 0 && settings.luxLampK75_10 == 0) {
    return k100 * ((float)d / (float)PWM_MAX_DUTY);
  }
  int xd[5] = {
    0,
    logicalToGammaDuty(64),
    logicalToGammaDuty(128),
    logicalToGammaDuty(192),
    PWM_MAX_DUTY
  };
  float yk[5] = {
    0.0f,
    (float)settings.luxLampK25_10 * 0.1f,
    (float)settings.luxLampK50_10 * 0.1f,
    (float)settings.luxLampK75_10 * 0.1f,
    k100
  };
  for (int i = 1; i < 5; i++) {
    if (xd[i] <= xd[i - 1]) xd[i] = xd[i - 1] + 1;
    if (yk[i] < yk[i - 1]) yk[i] = yk[i - 1];
  }
  for (int i = 0; i < 4; i++) {
    if (d <= xd[i + 1]) {
      float span = (float)(xd[i + 1] - xd[i]);
      float t = (span > 0.0f) ? ((float)(d - xd[i]) / span) : 0.0f;
      return yk[i] + t * (yk[i + 1] - yk[i]);
    }
  }
  return yk[4];
}

int sLastEnvDuty = -1;
unsigned long sLastEnvDutyMs = 0;

static void enforceMonotonicPct(uint8_t* pct, int cnt, bool increasing) {
  if (!pct || cnt < 2) return;
  if (cnt > LUX_CURVE_MAX_POINTS) cnt = LUX_CURVE_MAX_POINTS;
  struct IsoBlock { uint16_t sum; uint8_t count; };
  IsoBlock blk[LUX_CURVE_MAX_POINTS];
  int bCnt = 0;
  for (int i = 0; i < cnt; i++) {
    blk[bCnt++] = { (uint16_t)constrain((int)pct[i], 0, 100), 1 };
    while (bCnt >= 2) {
      float avgPrev = (float)blk[bCnt - 2].sum / (float)blk[bCnt - 2].count;
      float avgCur  = (float)blk[bCnt - 1].sum / (float)blk[bCnt - 1].count;
      bool viol = increasing ? (avgPrev > avgCur + 1e-4f) : (avgPrev < avgCur - 1e-4f);
      if (!viol) break;
      blk[bCnt - 2].sum += blk[bCnt - 1].sum;
      blk[bCnt - 2].count += blk[bCnt - 1].count;
      bCnt--;
    }
  }
  int outIdx = 0;
  for (int b = 0; b < bCnt; b++) {
    uint8_t val = (uint8_t)constrain((int)lroundf((float)blk[b].sum / (float)blk[b].count), 0, 100);
    for (int j = 0; j < blk[b].count && outIdx < cnt; j++) {
      pct[outIdx++] = val;
    }
  }
}
} // namespace

float getNightCurveBlend(int curMinOfDay) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return 0.0f;
  int nightStart = toMinuteOfDay(settings.nightHour, settings.nightMin);
  int wakeStart  = toMinuteOfDay(settings.wakeHour, settings.wakeMin);
  if (nightStart == wakeStart) return 0.0f;
  bool inNight = isNightToWakeWindow(curMinOfDay);
  int fadeMin = constrain((int)settings.luxCrossfadeMin, 0, 60);
  if (fadeMin <= 0) return inNight ? 1.0f : 0.0f;
  int nightLen = (wakeStart - nightStart + 1440) % 1440;
  int dayLen   = 1440 - nightLen;
  if (inNight) {
    int span = min(fadeMin, max(1, nightLen));
    int sinceNight = (curMinOfDay - nightStart + 1440) % 1440;
    return (sinceNight < span) ? constrain((float)sinceNight / (float)span, 0.0f, 1.0f) : 1.0f;
  }
  int span = min(fadeMin, max(1, dayLen));
  int sinceWake = (curMinOfDay - wakeStart + 1440) % 1440;
  return (sinceWake < span) ? constrain(1.0f - (float)sinceWake / (float)span, 0.0f, 1.0f) : 0.0f;
}

void updateRoomLuxFromEnvPacket(unsigned long now) {
  bool ok = (lastFftEnv.sensorFlags2 & ENV_FLAG2_VEML_OK) && (lastFftEnv.roomLuxX10 != ROOM_LUX_INVALID);
  if (!ok) {
    roomLuxValid = false;
    luxFftAdaptiveActive = false;
    return;
  }
  roomRawLux = (float)lastFftEnv.roomLuxX10 / 10.0f;
  lastVemlSampleMs = now ? now : 1UL;

  int effDuty = currentPwmDuty;
  if (lampFadeSlow && sLastEnvDuty >= 0 && (now - sLastEnvDutyMs) <= 1800UL) {
    effDuty = (sLastEnvDuty > currentPwmDuty)
              ? ((sLastEnvDuty * 2 + currentPwmDuty) / 3)
              : ((sLastEnvDuty + currentPwmDuty) / 2);
  }
  sLastEnvDuty = currentPwmDuty;
  sLastEnvDutyMs = now;

  int ledOnlyMa = (fftHealthOnline && lastFftTelemetry.isMatrixOn && lastFftHealth.estCurrentMa > 100)
                  ? ((int)lastFftHealth.estCurrentMa - 100)
                  : 0;
  float fftMaFrac = (float)ledOnlyMa / 1000.0f;
  float lampSelfLux = evalLampSelfLux(effDuty);
  float fftSelfLux  = ((float)settings.luxFftK10 * 0.1f) * fftMaFrac;
  float estAmb    = max(0.0f, roomRawLux - lampSelfLux - fftSelfLux);
  float estFftLux = settings.luxFftUseAmbLux ? estAmb : max(0.0f, roomRawLux - fftSelfLux);

  if (!roomLuxValid) {
    roomAmbientLux = estAmb;
    roomFftViewLux = estFftLux;
    roomLuxValid = true;
  } else {
    float aFftUp = (settings.luxRespSpeed == 0) ? 0.42f : ((settings.luxRespSpeed == 2) ? 0.16f : 0.28f);
    float aFftDn = (settings.luxRespSpeed == 0) ? 0.35f : ((settings.luxRespSpeed == 2) ? 0.12f : 0.22f);
    float aAmbUp = (settings.luxRespSpeed == 0) ? 0.40f : ((settings.luxRespSpeed == 2) ? 0.14f : 0.25f);
    float aAmbDn = (settings.luxRespSpeed == 0) ? 0.35f : ((settings.luxRespSpeed == 2) ? 0.12f : 0.22f);
    bool blankClear = (int32_t)(now - luxBlankUntilMs) >= 0 && (lampFadeSlow || abs(targetPwmDuty - currentPwmDuty) <= 10);

    if (!settings.luxFftUseAmbLux) {
      float aFft = (estFftLux > roomFftViewLux) ? aFftUp : ((estFftLux <= 0.3f) ? max(aFftDn, 0.35f) : aFftDn);
      roomFftViewLux = roomFftViewLux * (1.0f - aFft) + estFftLux * aFft;
    }

    if (blankClear) {
      float aAmb = (estAmb > roomAmbientLux) ? aAmbUp : ((roomRawLux <= 0.4f && estAmb <= 0.2f) ? max(aAmbDn, 0.38f) : aAmbDn);
      roomAmbientLux = roomAmbientLux * (1.0f - aAmb) + estAmb * aAmb;
      if (roomAmbientLux < 0.05f) roomAmbientLux = 0.0f;
      if (settings.luxFftUseAmbLux) {
        roomFftViewLux = roomFftViewLux * (1.0f - aAmb) + estFftLux * aAmb;
        if (roomFftViewLux < 0.05f) roomFftViewLux = 0.0f;
      }
    }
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
  sLuxCal.prevManualLampOffLock = manualLampOffLock;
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
  sLuxCal.lamp25Lux = 0.0f;
  sLuxCal.lamp50Lux = 0.0f;
  sLuxCal.lamp75Lux = 0.0f;
  sLuxCal.lamp100Lux = 0.0f;
  sLuxCal.fftLux = 0.0f;
  sLuxCal.maSum = 0;
  sLuxCal.maCnt = 0;

  luxCalState = 1;
  strlcpy(luxCalMsg, "B1/6: Tat den & FFT do nen toi...", sizeof(luxCalMsg));

  luxCalInternalDriving = true;
  setTargetBrightness(0, false, false);
  fftPowerMode = PWR_OFF;
  lastFftTelemetry.powerMode = PWR_OFF;
  sendFftCommand(CMD_SET_POWER_MODE, PWR_OFF);
  luxCalInternalDriving = false;

  webStatusDirty = true;
  fbStatusDirty.store(true);
  appendHealthEvent("BED", "INFO", "Bat dau Tu hieu chuan VEML7700 (6 buoc ~20s)");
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
  if (now - sLuxCal.startMs >= 38000UL) {
    abortLuxCalibration("Het thoi gian cho VEML7700 (38s)");
    return;
  }

  unsigned long stepElapsed = now - sLuxCal.stepStartMs;
  unsigned long settleMs = (sLuxCal.step == 1) ? 2600UL : ((sLuxCal.step == 6) ? 3200UL : 2200UL);
  if (stepElapsed < settleMs) {
    sLuxCal.lastSeenSampleMs = lastVemlSampleMs;
    return;
  }

  if (lastVemlSampleMs != sLuxCal.lastSeenSampleMs) {
    sLuxCal.lastSeenSampleMs = lastVemlSampleMs;
    sLuxCal.sumLux += roomRawLux;
    sLuxCal.sampleCnt++;
    if (sLuxCal.step == 6 && fftHealthOnline && lastFftTelemetry.isMatrixOn && lastFftHealth.estCurrentMa > 100) {
      sLuxCal.maSum += (uint32_t)(lastFftHealth.estCurrentMa - 100);
      sLuxCal.maCnt++;
    }
  }
  if (sLuxCal.sampleCnt < 2 && stepElapsed < settleMs + 2500UL) return;

  float avgLux = (sLuxCal.sampleCnt > 0) ? (sLuxCal.sumLux / (float)sLuxCal.sampleCnt) : roomRawLux;
  if (sLuxCal.step == 1) {
    sLuxCal.baseLux = avgLux;
    sLuxCal.step = 2;
    sLuxCal.stepStartMs = now;
    sLuxCal.sumLux = 0.0f;
    sLuxCal.sampleCnt = 0;
    strlcpy(luxCalMsg, "B2/6: Do den 25%...", sizeof(luxCalMsg));
    luxCalInternalDriving = true;
    setTargetBrightness(64, false, false);
    luxCalInternalDriving = false;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (sLuxCal.step == 2) {
    sLuxCal.lamp25Lux = avgLux;
    sLuxCal.step = 3;
    sLuxCal.stepStartMs = now;
    sLuxCal.sumLux = 0.0f;
    sLuxCal.sampleCnt = 0;
    strlcpy(luxCalMsg, "B3/6: Do den 50%...", sizeof(luxCalMsg));
    luxCalInternalDriving = true;
    setTargetBrightness(128, false, false);
    luxCalInternalDriving = false;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (sLuxCal.step == 3) {
    sLuxCal.lamp50Lux = avgLux;
    sLuxCal.step = 4;
    sLuxCal.stepStartMs = now;
    sLuxCal.sumLux = 0.0f;
    sLuxCal.sampleCnt = 0;
    strlcpy(luxCalMsg, "B4/6: Do den 75%...", sizeof(luxCalMsg));
    luxCalInternalDriving = true;
    setTargetBrightness(192, false, false);
    luxCalInternalDriving = false;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (sLuxCal.step == 4) {
    sLuxCal.lamp75Lux = avgLux;
    sLuxCal.step = 5;
    sLuxCal.stepStartMs = now;
    sLuxCal.sumLux = 0.0f;
    sLuxCal.sampleCnt = 0;
    strlcpy(luxCalMsg, "B5/6: Do den 100%...", sizeof(luxCalMsg));
    luxCalInternalDriving = true;
    setTargetBrightness(MAX_BRIGHTNESS, false, false);
    luxCalInternalDriving = false;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (sLuxCal.step == 5) {
    sLuxCal.lamp100Lux = avgLux;
    sLuxCal.step = 6;
    sLuxCal.stepStartMs = now;
    sLuxCal.sumLux = 0.0f;
    sLuxCal.sampleCnt = 0;
    sLuxCal.maSum = 0;
    sLuxCal.maCnt = 0;
    strlcpy(luxCalMsg, "B6/6: Bat FFT Max do he so FFT...", sizeof(luxCalMsg));
    luxCalInternalDriving = true;
    setTargetBrightness(0, false, false);
    fftPowerMode = PWR_FORCE_ON;
    fftManualBrightness = 255;
    lastFftTelemetry.powerMode = PWR_FORCE_ON;
    sendFftCommand(CMD_SET_BRIGHTNESS, 255);
    luxCalInternalDriving = false;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (sLuxCal.step == 6) {
    sLuxCal.fftLux = avgLux;
    float k25  = max(0.0f, sLuxCal.lamp25Lux  - sLuxCal.baseLux);
    float k50  = max(k25,  sLuxCal.lamp50Lux  - sLuxCal.baseLux);
    float k75  = max(k50,  sLuxCal.lamp75Lux  - sLuxCal.baseLux);
    float k100 = max(k75,  sLuxCal.lamp100Lux - sLuxCal.baseLux);
    int calLedMa = (sLuxCal.maCnt > 0)
                   ? (int)((sLuxCal.maSum + (sLuxCal.maCnt / 2U)) / sLuxCal.maCnt)
                   : ((fftHealthOnline && lastFftTelemetry.isMatrixOn && lastFftHealth.estCurrentMa > 100)
                      ? ((int)lastFftHealth.estCurrentMa - 100)
                      : 0);
    float kFft = (calLedMa >= 30) ? max(0.0f, (sLuxCal.fftLux - sLuxCal.baseLux) * 1000.0f / (float)calLedMa) : 0.0f;

    settings.luxLampK25_10 = (uint16_t)constrain((int)lroundf(k25  * 10.0f), 0, 60000);
    settings.luxLampK50_10 = (uint16_t)constrain((int)lroundf(k50  * 10.0f), 0, 60000);
    settings.luxLampK75_10 = (uint16_t)constrain((int)lroundf(k75  * 10.0f), 0, 60000);
    settings.luxLampK10    = (uint16_t)constrain((int)lroundf(k100 * 10.0f), 0, 60000);
    settings.luxFftK10     = (uint16_t)constrain((int)lroundf(kFft * 10.0f), 0, 60000);
    saveSettingsToNVS();
    sendFftConfigSyncPacket(true);
    restorePreCalibrationState();

    // Dat lai ambientLux ve gia tri thuc sau hieu chuan
    roomAmbientLux = sLuxCal.baseLux;
    roomFftViewLux = sLuxCal.baseLux;
    luxBlankUntilMs = now + 2400UL;
    luxCalState = 2;
    sLuxCal.step = 0;
    snprintf(luxCalMsg, sizeof(luxCalMsg), "OK: kDen=%.1f (4 moc), kFFT=%.1f (nen %.1fLx)", k100, kFft, sLuxCal.baseLux);
    appendHealthEvent("BED", "INFO", luxCalMsg);
    settingsDirtyRedraw = true;
    resetDashboardCache();
    webStatusDirty = true;
    fbStatusDirty.store(true);
  }
}

int computeAdaptiveLampTarget(int curMinOfDay, bool forManualToggle) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  bool isNight = isNightToWakeWindow(curMinOfDay);
  float blend = getNightCurveBlend(curMinOfDay);
  luxNightBlend = blend;
  int fallbackMaxBr = isNight ? (int)settings.nightModeBr : MAX_BRIGHTNESS;
  fallbackMaxBr = constrain(fallbackMaxBr, 1, MAX_BRIGHTNESS);
  const int minFloor = 3;
  const int manualMinBr = isNight ? 15 : max(minFloor, (int)roundf((float)MAX_BRIGHTNESS * 0.15f));

  if (!roomLuxValid || !settings.luxLampAuto) return fallbackMaxBr;

  if (!forManualToggle && settings.luxLampK10 == 0) {
    const uint16_t* lx = isNight ? settings.luxLampNightCurveLux : settings.luxLampCurveLux;
    float darkOnLux = max((float)settings.luxDarkTh, (float)lx[1]);
    return (roomAmbientLux <= darkOnLux) ? fallbackMaxBr : 0;
  }

  float dayPct = evalLogLuxCurvePct(roomAmbientLux, settings.luxLampCurveLux, settings.luxLampCurvePct, settings.luxLampCurveCnt);
  float nightPct = evalLogLuxCurvePct(roomAmbientLux, settings.luxLampNightCurveLux, settings.luxLampNightCurvePct, settings.luxLampNightCurveCnt);
  float pct = dayPct * (1.0f - blend) + nightPct * blend;
  if (forManualToggle) {
    if (pct <= 0.5f) return manualMinBr;
    int val = (int)roundf((pct / 100.0f) * (float)MAX_BRIGHTNESS);
    return constrain(max(manualMinBr, val), manualMinBr, MAX_BRIGHTNESS);
  }

  float dayCut = getLampOffCutoffLux(false);
  float nightCut = getLampOffCutoffLux(true);
  float cutoffLux = (dayCut > 0.0f && nightCut > 0.0f) ? (dayCut * (1.0f - blend) + nightCut * blend) : getLampOffCutoffLux(isNight);
  if (cutoffLux > 0.0f && roomAmbientLux >= cutoffLux * 1.15f) return 0;
  if (pct <= 0.5f) return 0;
  int val = (int)roundf((pct / 100.0f) * (float)MAX_BRIGHTNESS);
  return constrain(val, minFloor, MAX_BRIGHTNESS);
}

uint8_t computeAdaptiveFftHw(int curMinOfDay, bool forManualToggle) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  float blend = getNightCurveBlend(curMinOfDay);
  luxNightBlend = blend;
  uint8_t fullHiHw = clampFftHw(settings.fftDayBr, settings.fftUnlockLvl);
  if (fullHiHw == 0) return 0;

  if (!forManualToggle && isNightTime(curMinOfDay) && settings.fftNightBr == 0 && blend >= 0.99f) return 0;

  float dayPct = evalLogLuxCurvePct(roomFftViewLux, settings.luxFftCurveLux, settings.luxFftCurvePct, settings.luxFftCurveCnt);
  float nightPct = evalLogLuxCurvePct(roomFftViewLux, settings.luxFftNightCurveLux, settings.luxFftNightCurvePct, settings.luxFftNightCurveCnt);
  float pct = dayPct * (1.0f - blend) + nightPct * blend;
  uint8_t fullLoHw = min((uint8_t)2, fullHiHw);
  if (pct <= 0.5f) return forManualToggle ? fullLoHw : 0;

  float y = cieLstarToLuminance(pct * 2.55f);
  return clampFftHw((int)roundf((float)fullLoHw + y * (float)(fullHiHw - fullLoHw)), settings.fftUnlockLvl);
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
  bool curDeepSleep = isDeepSleepTime(curMinOfDay);
  unsigned long adjIntervalMs = (settings.luxRespSpeed == 0) ? 900UL : ((settings.luxRespSpeed == 2) ? 3200UL : 1800UL);
  unsigned long fftAdjMs = (settings.luxRespSpeed == 0) ? 700UL : ((settings.luxRespSpeed == 2) ? 2200UL : 1200UL);

  if (manualLampLuxFollow && settings.luxLampK10 == 0) {
    manualLampLuxFollow = false;
  }

  // --- A. FULL ADAPTIVE DIMMING CHO ĐÈN BEDLIGHT (5-point Log-Lux + Manual-Toggle Follow) ---
  if (manualLampLuxFollow && targetBrightness > 0 && settings.luxLampAuto && settings.luxLampK10 > 0) {
    darkHoldSinceMs = 0;
    brightHoldSinceMs = 0;
    int desiredBr = computeAdaptiveLampTarget(curMinOfDay, true);
    int stepTh = (targetBrightness <= 35 || desiredBr <= 35) ? 2 : 4;
    if (desiredBr > 0 && abs(desiredBr - targetBrightness) >= stepTh && (now - lastLampAdjMs >= adjIntervalMs)) {
      setTargetBrightness(desiredBr, false, false, true);
      lastLampAdjMs = now;
    }
  } else if (radarOccupied && autoModeEnabled && !bedTempManual && !manualOverride && !manualLampOffLock && !manualSleep && !curDeepSleep && settings.luxLampAuto) {
    bool isNight = isNightToWakeWindow(curMinOfDay);
    int periodMaxBr = isNight ? (int)settings.nightModeBr : MAX_BRIGHTNESS;
    periodMaxBr = constrain(periodMaxBr, 1, MAX_BRIGHTNESS);
    if (settings.luxLampK10 == 0) {
      // Chua hieu chuan: chi tu bat khi phong that toi, khong tu tat do anh den tu chieu
      brightHoldSinceMs = 0;
      float darkOnLux = max(darkTh, (float)(isNight ? settings.luxLampNightCurveLux[1] : settings.luxLampCurveLux[1]));
      if (targetBrightness == 0) {
        if (roomAmbientLux <= darkOnLux) {
          if (darkHoldSinceMs == 0) darkHoldSinceMs = now;
          if (now - darkHoldSinceMs >= 4000UL) {
            darkHoldSinceMs = 0;
            setTargetBrightness(periodMaxBr, false, false, false);
            lastLampAdjMs = now;
          }
        } else {
          darkHoldSinceMs = 0;
        }
      } else {
        darkHoldSinceMs = 0;
        if (targetBrightness > periodMaxBr && (now - lastLampAdjMs >= adjIntervalMs)) {
          setTargetBrightness(periodMaxBr, false, false, true);
          lastLampAdjMs = now;
        }
      }
    } else {
      float cutoffLux = getLampOffCutoffLux(isNight);
      bool hasOffEnd = (cutoffLux > 0.0f);
      if (targetBrightness == 0) {
        brightHoldSinceMs = 0;
        if (!hasOffEnd || roomAmbientLux <= cutoffLux * 0.85f) {
          if (darkHoldSinceMs == 0) darkHoldSinceMs = now;
          if (now - darkHoldSinceMs >= 4000UL) {
            darkHoldSinceMs = 0;
            int br = computeAdaptiveLampTarget(curMinOfDay, false);
            if (br > 0) {
              setTargetBrightness(br, false, false, false);
              lastLampAdjMs = now;
            }
          }
        } else {
          darkHoldSinceMs = 0;
        }
      } else {
        darkHoldSinceMs = 0;
        if (hasOffEnd && roomAmbientLux >= cutoffLux * 1.15f) {
          if (brightHoldSinceMs == 0) brightHoldSinceMs = now;
          if (now - brightHoldSinceMs >= 10000UL) {
            brightHoldSinceMs = 0;
            setTargetBrightness(0, false, false, false);
            lastLampAdjMs = now;
          }
        } else {
          brightHoldSinceMs = 0;
          int desiredBr = computeAdaptiveLampTarget(curMinOfDay, false);
          int stepTh = (targetBrightness <= 35 || desiredBr <= 35) ? 2 : 4;
          if (desiredBr > 0 && abs(desiredBr - targetBrightness) >= stepTh && (now - lastLampAdjMs >= adjIntervalMs)) {
            setTargetBrightness(desiredBr, false, false, true);
            lastLampAdjMs = now;
          }
        }
      }
    }
  } else {
    darkHoldSinceMs = 0;
    brightHoldSinceMs = 0;
  }

  // --- B. ADAPTIVE BRIGHTNESS CHO BẢNG LED FFT (Log-Lux + CIE 1931 L* + Trần đêm + Bám tay) ---
  if (manualFftLuxFollow && !settings.luxFftAuto) {
    manualFftLuxFollow = false;
    luxFftAdaptiveActive = false;
    lastSentFftHw = -1;
    fftPowerMode = PWR_FORCE_ON;
    lastFftTelemetry.powerMode = PWR_FORCE_ON;
    sendFftCommand(CMD_SET_POWER_MODE, PWR_FORCE_ON);
  }
  bool fftManualFollowRun = manualFftLuxFollow && settings.luxFftAuto && !fftManualSleep;
  bool fftAutoLuxRun = settings.luxFftAuto && fftAutoEnabled && !fftTempManual && fftAutoActive && !fftManualOverride && !fftManualSleep && !curDeepSleep;
  if (fftManualFollowRun || fftAutoLuxRun) {
    if (!fftManualFollowRun && isNightTime(curMinOfDay) && settings.fftNightBr == 0 && getNightCurveBlend(curMinOfDay) >= 0.99f) {
      if (luxFftAdaptiveActive) {
        luxFftAdaptiveActive = false;
        lastSentFftHw = -1;
        sendFftCommand(CMD_SYNC_HEARTBEAT);
      }
      return;
    }
    uint8_t targetHw = computeAdaptiveFftHw(curMinOfDay, fftManualFollowRun);

    bool prevAct = luxFftAdaptiveActive;
    luxFftAdaptiveActive = true;
    luxFftAdaptiveHw = targetHw;
    int fftStepTh = (targetHw < 16 || lastSentFftHw < 16) ? 1 : 2;
    if (!prevAct || (abs((int)targetHw - (int)lastSentFftHw) >= fftStepTh && (now - lastFftLuxSendMs >= fftAdjMs))) {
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

float luminanceToCieLstarPct(float y) {
  y = constrain(y, 0.0f, 1.0f);
  float L = (y <= 0.008856f) ? (y * 903.3f) : (116.0f * cbrtf(y) - 16.0f);
  return constrain(L, 0.0f, 100.0f);
}

void computeSuggestedLuxCurve(bool isFft,
                              bool isNight,
                              uint16_t outLux[LUX_CURVE_MAX_POINTS],
                              uint8_t  outPct[LUX_CURVE_MAX_POINTS],
                              uint8_t* outCount,
                              bool*    outHasDiff,
                              bool*    outHasNewKnot,
                              int*     outNewKnotIdx,
                              uint16_t minGapCount) {
  const LuxLearnPeriodData& lp = isNight ? luxLearn.night : luxLearn.day;
  uint8_t curCnt = isNight
                   ? (isFft ? settings.luxFftNightCurveCnt : settings.luxLampNightCurveCnt)
                   : (isFft ? settings.luxFftCurveCnt      : settings.luxLampCurveCnt);
  curCnt = (uint8_t)constrain((int)curCnt, 2, LUX_CURVE_MAX_POINTS);
  const uint16_t* curLuxArr = isNight
                              ? (isFft ? settings.luxFftNightCurveLux : settings.luxLampNightCurveLux)
                              : (isFft ? settings.luxFftCurveLux      : settings.luxLampCurveLux);
  const uint8_t*  curPctArr = isNight
                              ? (isFft ? settings.luxFftNightCurvePct : settings.luxLampNightCurvePct)
                              : (isFft ? settings.luxFftCurvePct      : settings.luxLampCurvePct);
  const LuxLearnKnotAcc* accArr = isFft ? lp.fft : lp.lamp;
  const LuxLearnGapCluster* gapArr = isFft ? lp.fftGaps : lp.lampGaps;

  memset(outLux, 0, sizeof(uint16_t) * LUX_CURVE_MAX_POINTS);
  memset(outPct, 0, sizeof(uint8_t)  * LUX_CURVE_MAX_POINTS);
  for (int k = 0; k < (int)curCnt; k++) {
    outLux[k] = curLuxArr[k];
    uint8_t curPct = curPctArr[k];
    const LuxLearnKnotAcc& acc = accArr[k];
    if (acc.sumW < 1.5f || !isfinite(acc.sumW) || !isfinite(acc.sumPctW)) {
      outPct[k] = curPct;
    } else {
      float meanPct = constrain(acc.sumPctW / acc.sumW, 0.0f, 100.0f);
      float conf = constrain((acc.sumW - 1.0f) / 4.0f, 0.0f, 1.0f);
      outPct[k] = (uint8_t)constrain((int)roundf((float)curPct * (1.0f - conf) + meanPct * conf), 0, 100);
    }
  }

  bool addedNew = false;
  int newIdx = -1;
  uint8_t outCnt = curCnt;
  if (outCnt < LUX_CURVE_MAX_POINTS) {
    int bestSlot = -1;
    float bestScore = 0.0f;
    uint16_t bestLux = 0;
    uint8_t bestPct = 0;
    for (int s = 0; s < LUX_LEARN_GAP_SLOTS; s++) {
      const LuxLearnGapCluster& g = gapArr[s];
      if (g.count < minGapCount || g.sumW < (float)minGapCount ||
          !isfinite(g.sumLogW) || !isfinite(g.sumPctW)) continue;
      float avgLog = g.sumLogW / g.sumW;
      uint16_t candLux = (uint16_t)constrain((int)roundf(expm1f(avgLog)), 0, 5000);
      uint8_t  candPct = (uint8_t)constrain((int)roundf(g.sumPctW / g.sumW), 0, 100);
      float minLogD = 99.0f;
      for (int k = 0; k < (int)outCnt; k++) {
        float d = fabsf(log1pf((float)candLux) - log1pf((float)outLux[k]));
        if (d < minLogD) minLogD = d;
      }
      float pred = evalLogLuxCurvePct((float)candLux, outLux, outPct, outCnt);
      float dev = fabsf((float)candPct - pred);
      if (minLogD >= 0.45f && dev >= 8.0f) {
        float score = g.sumW * dev;
        if (score > bestScore) {
          bestScore = score;
          bestSlot = s;
          bestLux = candLux;
          bestPct = candPct;
        }
      }
    }
    if (bestSlot >= 0) {
      int ins = (int)outCnt;
      for (int k = (int)outCnt; k > 0; k--) {
        if (outLux[k - 1] > bestLux) {
          outLux[k] = outLux[k - 1];
          outPct[k] = outPct[k - 1];
          ins = k - 1;
        } else {
          break;
        }
      }
      outLux[ins] = bestLux;
      outPct[ins] = bestPct;
      outCnt++;
      addedNew = true;
      newIdx = ins;
    }
  }

  enforceMonotonicPct(outPct, (int)outCnt, isFft);
  if (outCount) *outCount = outCnt;
  if (outHasNewKnot) *outHasNewKnot = addedNew;
  if (outNewKnotIdx) *outNewKnotIdx = newIdx;
  if (outHasDiff) {
    bool diff = addedNew || (outCnt != curCnt);
    if (!diff) {
      for (int k = 0; k < (int)outCnt; k++) {
        if (abs((int)outPct[k] - (int)curPctArr[k]) >= 2) {
          diff = true;
          break;
        }
      }
    }
    *outHasDiff = diff;
  }
}

static void recordLuxLearnSample(bool isFft, bool isNight, float lux, uint8_t pct) {
  lux = constrain(lux, 0.0f, 5000.0f);
  pct = (uint8_t)constrain((int)pct, 0, 100);

  LuxLearnPeriodData& lp = isNight ? luxLearn.night : luxLearn.day;
  uint8_t& curCntRef = isNight
                       ? (isFft ? settings.luxFftNightCurveCnt : settings.luxLampNightCurveCnt)
                       : (isFft ? settings.luxFftCurveCnt      : settings.luxLampCurveCnt);
  int curCnt = constrain((int)curCntRef, 2, LUX_CURVE_MAX_POINTS);
  uint16_t* luxArr = isNight
                     ? (isFft ? settings.luxFftNightCurveLux : settings.luxLampNightCurveLux)
                     : (isFft ? settings.luxFftCurveLux      : settings.luxLampCurveLux);
  uint8_t*  pctArr = isNight
                     ? (isFft ? settings.luxFftNightCurvePct : settings.luxLampNightCurvePct)
                     : (isFft ? settings.luxFftCurvePct      : settings.luxLampCurvePct);
  LuxLearnKnotAcc* accArr = isFft ? lp.fft : lp.lamp;
  LuxLearnGapCluster* gapArr = isFft ? lp.fftGaps : lp.lampGaps;

  float logL = log1pf(lux);
  float minLogDist = 99.0f;
  for (int k = 0; k < curCnt; k++) {
    float d = fabsf(logL - log1pf((float)luxArr[k]));
    if (d < minLogDist) minLogDist = d;
  }
  float predPct = evalLogLuxCurvePct(lux, luxArr, pctArr, (uint8_t)curCnt);
  float devPct = fabsf((float)pct - predPct);

  float knotScale = 1.0f;
  if (curCnt < LUX_CURVE_MAX_POINTS && minLogDist >= 0.45f) {
    int gIdx = -1;
    float bestDist = 99.0f;
    for (int s = 0; s < LUX_LEARN_GAP_SLOTS; s++) {
      if (gapArr[s].sumW > 0.0f) {
        float cLog = gapArr[s].sumLogW / gapArr[s].sumW;
        float d = fabsf(logL - cLog);
        if (d <= 0.35f && d < bestDist) {
          bestDist = d;
          gIdx = s;
        }
      }
    }
    if (gIdx < 0) {
      for (int s = 0; s < LUX_LEARN_GAP_SLOTS; s++) {
        if (gapArr[s].sumW <= 0.0f) { gIdx = s; break; }
      }
    }
    if (gIdx < 0) {
      float minW = 2.0f;
      for (int s = 0; s < LUX_LEARN_GAP_SLOTS; s++) {
        if (gapArr[s].sumW < minW) { minW = gapArr[s].sumW; gIdx = s; }
      }
      if (gIdx >= 0) gapArr[gIdx] = LuxLearnGapCluster();
    }
    if (gIdx >= 0) {
      if (gapArr[gIdx].sumW > 12.0f) {
        gapArr[gIdx].sumLogW *= 0.85f;
        gapArr[gIdx].sumPctW *= 0.85f;
        gapArr[gIdx].sumW *= 0.85f;
      }
      gapArr[gIdx].sumLogW += logL;
      gapArr[gIdx].sumPctW += (float)pct;
      gapArr[gIdx].sumW += 1.0f;
      if (gapArr[gIdx].count < 60000) gapArr[gIdx].count++;
      if (devPct >= 8.0f) knotScale = 0.35f;
    }
  }

  float wArr[LUX_CURVE_MAX_POINTS] = {0.0f};
  if (lux <= (float)luxArr[0]) {
    wArr[0] = knotScale;
  } else if (lux >= (float)luxArr[curCnt - 1]) {
    wArr[curCnt - 1] = knotScale;
  } else {
    for (int i = 0; i < curCnt - 1; i++) {
      float x0 = (float)luxArr[i];
      float x1 = (float)luxArr[i + 1];
      if (lux <= x1) {
        float lx0 = log1pf(x0);
        float lx1 = log1pf(x1);
        float span = lx1 - lx0;
        float t = (span <= 1e-4f) ? 1.0f : constrain((logL - lx0) / span, 0.0f, 1.0f);
        wArr[i] = (1.0f - t) * knotScale;
        wArr[i + 1] = t * knotScale;
        break;
      }
    }
  }

  bool touched[LUX_CURVE_MAX_POINTS] = {false};
  for (int k = 0; k < curCnt; k++) {
    if (wArr[k] > 0.05f) {
      touched[k] = true;
      if (accArr[k].sumW > 18.0f) {
        accArr[k].sumW *= 0.85f;
        accArr[k].sumPctW *= 0.85f;
      }
      accArr[k].sumW += wArr[k];
      accArr[k].sumPctW += (float)pct * wArr[k];
      if (wArr[k] >= 0.35f && accArr[k].count < 60000) accArr[k].count++;
    }
  }

  if (isFft) {
    if (lp.fftTotal < 60000) lp.fftTotal++;
  } else {
    if (lp.lampTotal < 60000) lp.lampTotal++;
  }

  uint8_t slot = luxLearn.histHead % LUX_LEARN_HIST_CAP;
  luxLearn.hist[slot].lux = (uint16_t)roundf(lux);
  luxLearn.hist[slot].pct = pct;
  luxLearn.hist[slot].kind = (uint8_t)((isNight ? 2 : 0) | (isFft ? 1 : 0));
  luxLearn.histHead = (uint8_t)((slot + 1) % LUX_LEARN_HIST_CAP);
  if (luxLearn.histCount < LUX_LEARN_HIST_CAP) luxLearn.histCount++;

  uint32_t nowEpoch = (uint32_t)time(nullptr);
  if (sdCardMounted && !sdBusyTransfer && !isOtaUpdating) {
    if (!SD_MMC.exists("/logs")) SD_MMC.mkdir("/logs");
    bool needHdr = !SD_MMC.exists("/logs/lux_learn.csv");
    File lf = SD_MMC.open("/logs/lux_learn.csv", FILE_APPEND);
    if (lf) {
      if (needHdr) lf.println("epoch,kind,lux,pct,mode");
      const char* kindStr = isFft ? (isNight ? "fft_night" : "fft_day") : (isNight ? "lamp_night" : "lamp_day");
      lf.printf("%lu,%s,%.1f,%u,%u\n", (unsigned long)nowEpoch, kindStr, lux, pct, settings.luxLearnMode);
      lf.close();
    }
  }

  if (settings.luxLearnMode == 2) {
    static unsigned long lastAutoNudgeMs[2] = {0, 0};
    int pIdx = isNight ? 1 : 0;
    unsigned long nowMs = millis();
    bool epochOk = (nowEpoch >= 1700000000UL)
                   ? (lp.lastAutoCommitEpoch == 0 || nowEpoch >= lp.lastAutoCommitEpoch + 21600UL)
                   : (lastAutoNudgeMs[pIdx] == 0 || (nowMs - lastAutoNudgeMs[pIdx] >= 21600000UL));
    if (epochOk) {
      uint16_t sugLux[LUX_CURVE_MAX_POINTS] = {0};
      uint8_t  sugPct[LUX_CURVE_MAX_POINTS] = {0};
      uint8_t  sugCnt = (uint8_t)curCnt;
      bool hasDiff = false, hasNewKnot = false;
      int newIdx = -1;
      computeSuggestedLuxCurve(isFft, isNight, sugLux, sugPct, &sugCnt, &hasDiff, &hasNewKnot, &newIdx, LUX_LEARN_MIN_SAMPLES);

      const uint8_t*  pLampCnt = &(isNight ? settings.luxLampNightCurveCnt : settings.luxLampCurveCnt);
      const uint16_t* pLampLux = isNight ? settings.luxLampNightCurveLux : settings.luxLampCurveLux;
      const uint8_t*  pLampPct = isNight ? settings.luxLampNightCurvePct : settings.luxLampCurvePct;
      const uint8_t*  pFftCnt  = &(isNight ? settings.luxFftNightCurveCnt  : settings.luxFftCurveCnt);
      const uint16_t* pFftLux  = isNight ? settings.luxFftNightCurveLux  : settings.luxFftCurveLux;
      const uint8_t*  pFftPct  = isNight ? settings.luxFftNightCurvePct  : settings.luxFftCurvePct;

      if (hasNewKnot && newIdx >= 0 && sugCnt > curCnt) {
        if (!lp.hasBackup) {
          lp.lampBackupCnt = *pLampCnt;
          memcpy(lp.lampBackupLux, pLampLux, sizeof(lp.lampBackupLux));
          memcpy(lp.lampBackupPct, pLampPct, sizeof(lp.lampBackupPct));
          lp.fftBackupCnt = *pFftCnt;
          memcpy(lp.fftBackupLux, pFftLux, sizeof(lp.fftBackupLux));
          memcpy(lp.fftBackupPct, pFftPct, sizeof(lp.fftBackupPct));
          lp.hasBackup = true;
        }
        // Giữ mức dịch nhẹ ±5% cho các mốc cũ và chèn thẳng mốc mới đã hội tụ (>= 3 mẫu)
        for (int k = 0; k < (int)sugCnt; k++) {
          if (k == newIdx) continue;
          int origIdx = (k < newIdx) ? k : (k - 1);
          int delta = constrain((int)sugPct[k] - (int)pctArr[origIdx], -5, 5);
          sugPct[k] = (uint8_t)constrain((int)pctArr[origIdx] + delta, 0, 100);
        }
        enforceMonotonicPct(sugPct, (int)sugCnt, isFft);
        curCntRef = sugCnt;
        memcpy(luxArr, sugLux, sizeof(uint16_t) * LUX_CURVE_MAX_POINTS);
        memcpy(pctArr, sugPct, sizeof(uint8_t)  * LUX_CURVE_MAX_POINTS);
        if (isFft) {
          lp.hasFftLearned = true;
          lp.fftLearnedCnt = sugCnt;
          memcpy(lp.fftLearnedLux, sugLux, sizeof(lp.fftLearnedLux));
          memcpy(lp.fftLearnedPct, sugPct, sizeof(lp.fftLearnedPct));
        } else {
          lp.hasLampLearned = true;
          lp.lampLearnedCnt = sugCnt;
          memcpy(lp.lampLearnedLux, sugLux, sizeof(lp.lampLearnedLux));
          memcpy(lp.lampLearnedPct, sugPct, sizeof(lp.lampLearnedPct));
        }
        memset(accArr, 0, sizeof(LuxLearnKnotAcc) * LUX_CURVE_MAX_POINTS);
        memset(gapArr, 0, sizeof(LuxLearnGapCluster) * LUX_LEARN_GAP_SLOTS);
        if (nowEpoch >= 1700000000UL) lp.lastAutoCommitEpoch = nowEpoch;
        lastAutoNudgeMs[pIdx] = nowMs;
        saveSettingsToNVS();
        if (isFft) sendFftConfigSyncPacket(true);
        appendHealthEvent("BED", "INFO", isFft ? "Tu hoc Lux: them moc moi cho FFT" : "Tu hoc Lux: them moc moi cho Den");
      } else if (hasDiff) {
        bool readyToNudge = false;
        for (int k = 0; k < curCnt; k++) {
          if (touched[k] && accArr[k].count >= LUX_LEARN_MIN_SAMPLES && accArr[k].sumW >= 2.5f &&
              abs((int)sugPct[k] - (int)pctArr[k]) >= 2) {
            readyToNudge = true;
            break;
          }
        }
        if (readyToNudge) {
          uint8_t nextArr[LUX_CURVE_MAX_POINTS] = {0};
          memcpy(nextArr, pctArr, sizeof(nextArr));
          bool changed = false;
          for (int k = 0; k < curCnt; k++) {
            if (accArr[k].count >= LUX_LEARN_MIN_SAMPLES && accArr[k].sumW >= 2.5f) {
              int delta = constrain((int)roundf(((float)sugPct[k] - (float)pctArr[k]) * 0.25f), -5, 5);
              if (abs(delta) >= 2) {
                nextArr[k] = (uint8_t)constrain((int)pctArr[k] + delta, 0, 100);
                changed = true;
              }
            }
          }
          if (changed) {
            enforceMonotonicPct(nextArr, curCnt, isFft);
          }
          if (changed) {
            if (!lp.hasBackup) {
              lp.lampBackupCnt = *pLampCnt;
              memcpy(lp.lampBackupLux, pLampLux, sizeof(lp.lampBackupLux));
              memcpy(lp.lampBackupPct, pLampPct, sizeof(lp.lampBackupPct));
              lp.fftBackupCnt = *pFftCnt;
              memcpy(lp.fftBackupLux, pFftLux, sizeof(lp.fftBackupLux));
              memcpy(lp.fftBackupPct, pFftPct, sizeof(lp.fftBackupPct));
              lp.hasBackup = true;
            }
            memcpy(pctArr, nextArr, sizeof(nextArr));
            if (isFft) {
              lp.hasFftLearned = true;
              lp.fftLearnedCnt = (uint8_t)curCnt;
              memcpy(lp.fftLearnedLux, luxArr, sizeof(lp.fftLearnedLux));
              memcpy(lp.fftLearnedPct, nextArr, sizeof(lp.fftLearnedPct));
            } else {
              lp.hasLampLearned = true;
              lp.lampLearnedCnt = (uint8_t)curCnt;
              memcpy(lp.lampLearnedLux, luxArr, sizeof(lp.lampLearnedLux));
              memcpy(lp.lampLearnedPct, nextArr, sizeof(lp.lampLearnedPct));
            }
            if (nowEpoch >= 1700000000UL) lp.lastAutoCommitEpoch = nowEpoch;
            lastAutoNudgeMs[pIdx] = nowMs;
            saveSettingsToNVS();
            if (isFft) sendFftConfigSyncPacket(true);
            appendHealthEvent("BED", "INFO", isFft ? "Tu hoc Lux: cap nhat duong cong FFT" : "Tu hoc Lux: cap nhat duong cong Den");
          }
        }
      }
    }
  }

  saveLuxLearnToNVS();
  webStatusDirty = true;
  fbStatusDirty.store(true);
}

static bool sLuxLearnResetLampDwellReq = false;
static bool sLuxLearnResetFftDwellReq  = false;

void processLuxLearning(int curMinOfDay) {
  static unsigned long lastPollMs = 0;
  static unsigned long lampStartMs = 0;
  static int lampRefBr = -1;
  static float lampLuxSum = 0.0f;
  static uint16_t lampTicks = 0;
  static bool lampRecorded = false;
  static unsigned long lastLampRecordMs = 0;

  static unsigned long fftStartMs = 0;
  static int fftRefBr = -1;
  static float fftLuxSum = 0.0f;
  static uint16_t fftTicks = 0;
  static bool fftRecorded = false;
  static unsigned long lastFftRecordMs = 0;

  unsigned long now = millis();
  if (lastPollMs != 0 && (now - lastPollMs < 1000UL)) return;
  lastPollMs = now;

  static bool lastLearnNight = false;
  static bool learnNightInit = false;
  bool isNight = isNightToWakeWindow(curMinOfDay);

  if (learnNightInit && isNight != lastLearnNight) {
    sLuxLearnResetLampDwellReq = true;
    sLuxLearnResetFftDwellReq  = true;
  }
  if (sLuxLearnResetLampDwellReq) {
    lampStartMs = 0; lampTicks = 0; lampRecorded = false;
    lastLampRecordMs = 0;
    sLuxLearnResetLampDwellReq = false;
  }
  if (sLuxLearnResetFftDwellReq) {
    fftStartMs = 0; fftTicks = 0; fftRecorded = false;
    lastFftRecordMs = 0;
    sLuxLearnResetFftDwellReq = false;
  }
  lastLearnNight = isNight;
  learnNightInit = true;

  if (settings.luxLearnMode == 0 || luxLearnPaused || !roomLuxValid || luxCalState == 1 ||
      !radarOccupied || sleepTimerEndMs > 0 || isDeepSleepTime(curMinOfDay)) {
    lampStartMs = 0; lampTicks = 0; lampRecorded = false;
    fftStartMs = 0; fftTicks = 0; fftRecorded = false;
    luxLearnLampDwellSec = 0;
    luxLearnFftDwellSec = 0;
    return;
  }

  uint16_t dwellTargetSec = (uint16_t)constrain((int)settings.luxLearnDwellSec, 15, 600);
  unsigned long dwellMs = (unsigned long)dwellTargetSec * 1000UL;

  // 1. Theo dõi chỉnh tay Đèn Bedlight (chỉ học khi người dùng tự đặt mức tay và giữ >= dwellTargetSec)
  if (!luxLearnLampSceneLock && settings.luxLampAuto && settings.luxLampK10 > 0 && manualOverride && !manualLampLuxFollow && targetBrightness > 0) {
    if (lampStartMs == 0 || abs(targetBrightness - lampRefBr) > 6) {
      lampStartMs = now;
      lampRefBr = targetBrightness;
      lampLuxSum = 0.0f;
      lampTicks = 0;
      lampRecorded = false;
    } else if (!lampRecorded) {
      lampLuxSum += roomAmbientLux;
      lampTicks++;
      if ((now - lampStartMs >= dwellMs) &&
          (lastLampRecordMs == 0 || (now - lastLampRecordMs >= LUX_LEARN_COOLDOWN_MS)) &&
          lampTicks > 0) {
        float avgLux = lampLuxSum / (float)lampTicks;
        uint8_t pct = (uint8_t)constrain((int)roundf(((float)targetBrightness / (float)MAX_BRIGHTNESS) * 100.0f), 0, 100);
        recordLuxLearnSample(false, isNight, avgLux, pct);
        lampRecorded = true;
        lastLampRecordMs = now;
      }
    }
  } else {
    lampStartMs = 0; lampTicks = 0; lampRecorded = false;
  }

  // 2. Theo dõi chỉnh tay LED FFT (slider / IR / cử chỉ PAJ7620 khi PWR_FORCE_ON, không học khi đang Bám tay)
  if (!luxLearnFftSceneLock && settings.luxFftAuto && fftNodeOnline && lastFftTelemetry.isMatrixOn && fftPowerMode == PWR_FORCE_ON && !manualFftLuxFollow) {
    uint8_t hiHw = clampFftHw(settings.fftDayBr, settings.fftUnlockLvl);
    if (hiHw < 4) {
      fftStartMs = 0; fftTicks = 0; fftRecorded = false;
    } else {
      int curFftBr = (int)lastFftTelemetry.brightness255;
      if (fftStartMs == 0 || abs(curFftBr - fftRefBr) > 8) {
        fftStartMs = now;
        fftRefBr = curFftBr;
        fftLuxSum = 0.0f;
        fftTicks = 0;
        fftRecorded = false;
      } else if (!fftRecorded) {
        fftLuxSum += roomFftViewLux;
        fftTicks++;
        if ((now - fftStartMs >= dwellMs) &&
            (lastFftRecordMs == 0 || (now - lastFftRecordMs >= LUX_LEARN_COOLDOWN_MS)) &&
            fftTicks > 0) {
          float avgLux = fftLuxSum / (float)fftTicks;
          uint8_t pct = (uint8_t)constrain((int)roundf(((float)curFftBr / 255.0f) * 100.0f), 0, 100);
          recordLuxLearnSample(true, isNight, avgLux, pct);
          fftRecorded = true;
          lastFftRecordMs = now;
        }
      }
    }
  } else {
    fftStartMs = 0; fftTicks = 0; fftRecorded = false;
  }

  luxLearnLampDwellSec = (!lampRecorded && lampStartMs > 0)
                         ? (uint16_t)min((unsigned long)dwellTargetSec, (now - lampStartMs) / 1000UL) : 0;
  luxLearnFftDwellSec  = (!fftRecorded && fftStartMs > 0)
                         ? (uint16_t)min((unsigned long)dwellTargetSec, (now - fftStartMs) / 1000UL) : 0;
}

static void filterLuxLearnHist(bool removeLamp, bool removeFft, bool targetNight) {
  LuxLearnSamplePt kept[LUX_LEARN_HIST_CAP];
  uint8_t keptCnt = 0;
  int startIdx = (luxLearn.histCount < LUX_LEARN_HIST_CAP) ? 0 : (int)luxLearn.histHead;
  for (int i = 0; i < (int)luxLearn.histCount; i++) {
    int idx = (startIdx + i) % LUX_LEARN_HIST_CAP;
    const LuxLearnSamplePt& sp = luxLearn.hist[idx];
    bool spNight = ((sp.kind & 2) != 0);
    bool spFft   = ((sp.kind & 1) != 0);
    bool drop = (spNight == targetNight) && ((spFft && removeFft) || (!spFft && removeLamp));
    if (!drop) kept[keptCnt++] = sp;
  }
  memset(luxLearn.hist, 0, sizeof(luxLearn.hist));
  if (keptCnt > 0) memcpy(luxLearn.hist, kept, sizeof(LuxLearnSamplePt) * keptCnt);
  luxLearn.histCount = keptCnt;
  luxLearn.histHead = keptCnt % LUX_LEARN_HIST_CAP;
}

bool applyLuxLearnAction(const char* act) {
  if (!act || act[0] == '\0') return false;
  bool isNight = isNightToWakeWindow(getMinuteOfDay());
  char baseAct[24];
  strlcpy(baseAct, act, sizeof(baseAct));
  size_t len = strlen(baseAct);
  if (len > 4 && strcmp(baseAct + len - 4, "_day") == 0) {
    isNight = false;
    baseAct[len - 4] = '\0';
  } else if (len > 6 && strcmp(baseAct + len - 6, "_night") == 0) {
    isNight = true;
    baseAct[len - 6] = '\0';
  }

  LuxLearnPeriodData& lp = isNight ? luxLearn.night : luxLearn.day;
  uint8_t& lCnt  = isNight ? settings.luxLampNightCurveCnt : settings.luxLampCurveCnt;
  uint16_t* lLux = isNight ? settings.luxLampNightCurveLux : settings.luxLampCurveLux;
  uint8_t*  lPct = isNight ? settings.luxLampNightCurvePct : settings.luxLampCurvePct;
  uint8_t& fCnt  = isNight ? settings.luxFftNightCurveCnt  : settings.luxFftCurveCnt;
  uint16_t* fLux = isNight ? settings.luxFftNightCurveLux  : settings.luxFftCurveLux;
  uint8_t*  fPct = isNight ? settings.luxFftNightCurvePct  : settings.luxFftCurvePct;

  bool did = false;
  bool syncFft = false;

  if (strcmp(baseAct, "pause_on") == 0 || strcmp(baseAct, "pause_off") == 0 || strcmp(baseAct, "pause_toggle") == 0) {
    if (strcmp(baseAct, "pause_on") == 0) luxLearnPaused = true;
    else if (strcmp(baseAct, "pause_off") == 0) luxLearnPaused = false;
    else luxLearnPaused = !luxLearnPaused;
    if (luxLearnPaused) {
      luxLearnLampDwellSec = 0;
      luxLearnFftDwellSec = 0;
      sLuxLearnResetLampDwellReq = true;
      sLuxLearnResetFftDwellReq = true;
    }
    webStatusDirty = true;
    fbStatusDirty.store(true);
    return true;
  } else if (strcmp(baseAct, "resume_lamp") == 0) {
    int m = getMinuteOfDay();
    manualOverride = false;
    manualLampOffLock = false;
    bedTempManual = false;
    manualSleep = false;
    luxLearnLampSceneLock = false;
    if (autoModeEnabled && radarOccupied && !isDeepSleepTime(m)) {
      manualLampLuxFollow = false;
      int br = computeAdaptiveLampTarget(m, false);
      setTargetBrightness(br, false, false, true);
    } else if (settings.luxLampK10 > 0) {
      manualLampLuxFollow = true;
      int br = computeAdaptiveLampTarget(m, true);
      setTargetBrightness(br, false, false, true);
    }
    appendHealthEvent("BED", "INFO", "Tha tay Den -> Bam lai duong cong Lux");
    did = true;
  } else if (strcmp(baseAct, "resume_fft") == 0) {
    fftManualOverride = false;
    fftTempManual = false;
    fftManualSleep = false;
    luxLearnFftSceneLock = false;
    if (fftAutoEnabled) {
      setFftAutoEnabled(true);
    } else {
      manualFftLuxFollow = true;
      fftPowerMode = PWR_FORCE_ON;
      lastFftTelemetry.powerMode = PWR_FORCE_ON;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_FORCE_ON);
    }
    syncFft = true;
    appendHealthEvent("FFT", "INFO", "Tha tay FFT -> Bam lai duong cong Lux");
    did = true;
  } else if (strcmp(baseAct, "reject_lamp") == 0 || strcmp(baseAct, "reject_fft") == 0 || strcmp(baseAct, "reject_all") == 0) {
    bool rejLamp = (strcmp(baseAct, "reject_lamp") == 0 || strcmp(baseAct, "reject_all") == 0);
    bool rejFft  = (strcmp(baseAct, "reject_fft")  == 0 || strcmp(baseAct, "reject_all") == 0);
    if (rejLamp) {
      memset(lp.lamp, 0, sizeof(lp.lamp));
      memset(lp.lampGaps, 0, sizeof(lp.lampGaps));
      lp.lampTotal = 0;
    }
    if (rejFft) {
      memset(lp.fft, 0, sizeof(lp.fft));
      memset(lp.fftGaps, 0, sizeof(lp.fftGaps));
      lp.fftTotal = 0;
    }
    filterLuxLearnHist(rejLamp, rejFft, isNight);
    if (isNight == isNightToWakeWindow(getMinuteOfDay())) {
      if (rejLamp) { luxLearnLampDwellSec = 0; sLuxLearnResetLampDwellReq = true; }
      if (rejFft)  { luxLearnFftDwellSec  = 0; sLuxLearnResetFftDwellReq  = true; }
    }
    saveLuxLearnToNVS();
    appendHealthEvent("BED", "INFO", rejLamp && !rejFft ? "Tu choi goi y Lux Den" : (rejFft && !rejLamp ? "Tu choi goi y Lux FFT" : "Tu choi goi y Lux"));
    did = true;
  } else if (strcmp(baseAct, "apply_lamp") == 0 || strcmp(baseAct, "apply_fft") == 0 || strcmp(baseAct, "apply_all") == 0) {
    bool doLamp = (strcmp(baseAct, "apply_lamp") == 0 || strcmp(baseAct, "apply_all") == 0);
    bool doFft  = (strcmp(baseAct, "apply_fft") == 0 || strcmp(baseAct, "apply_all") == 0);
    uint16_t lampSugLux[LUX_CURVE_MAX_POINTS] = {0}, fftSugLux[LUX_CURVE_MAX_POINTS] = {0};
    uint8_t  lampSugPct[LUX_CURVE_MAX_POINTS] = {0}, fftSugPct[LUX_CURVE_MAX_POINTS] = {0};
    uint8_t  lampSugCnt = lCnt, fftSugCnt = fCnt;
    bool lampDiff = false, fftDiff = false;
    bool lampNew = false, fftNew = false;
    if (doLamp) computeSuggestedLuxCurve(false, isNight, lampSugLux, lampSugPct, &lampSugCnt, &lampDiff, &lampNew);
    if (doFft)  computeSuggestedLuxCurve(true,  isNight, fftSugLux,  fftSugPct,  &fftSugCnt,  &fftDiff,  &fftNew);
    if (!(doLamp && lampDiff) && !(doFft && fftDiff)) return false;

    if (!lp.hasBackup) {
      lp.lampBackupCnt = lCnt;
      memcpy(lp.lampBackupLux, lLux, sizeof(lp.lampBackupLux));
      memcpy(lp.lampBackupPct, lPct, sizeof(lp.lampBackupPct));
      lp.fftBackupCnt = fCnt;
      memcpy(lp.fftBackupLux, fLux, sizeof(lp.fftBackupLux));
      memcpy(lp.fftBackupPct, fPct, sizeof(lp.fftBackupPct));
      lp.hasBackup = true;
    }
    if (doLamp && lampDiff) {
      lCnt = lampSugCnt;
      memcpy(lLux, lampSugLux, sizeof(lampSugLux));
      memcpy(lPct, lampSugPct, sizeof(lampSugPct));
      lp.hasLampLearned = true;
      lp.lampLearnedCnt = lampSugCnt;
      memcpy(lp.lampLearnedLux, lampSugLux, sizeof(lp.lampLearnedLux));
      memcpy(lp.lampLearnedPct, lampSugPct, sizeof(lp.lampLearnedPct));
      if (lampNew) {
        memset(lp.lamp, 0, sizeof(lp.lamp));
        memset(lp.lampGaps, 0, sizeof(lp.lampGaps));
      }
    }
    if (doFft && fftDiff) {
      fCnt = fftSugCnt;
      memcpy(fLux, fftSugLux, sizeof(fftSugLux));
      memcpy(fPct, fftSugPct, sizeof(fftSugPct));
      lp.hasFftLearned = true;
      lp.fftLearnedCnt = fftSugCnt;
      memcpy(lp.fftLearnedLux, fftSugLux, sizeof(lp.fftLearnedLux));
      memcpy(lp.fftLearnedPct, fftSugPct, sizeof(lp.fftLearnedPct));
      if (fftNew) {
        memset(lp.fft, 0, sizeof(lp.fft));
        memset(lp.fftGaps, 0, sizeof(lp.fftGaps));
      }
      syncFft = true;
    }
    saveSettingsToNVS();
    saveLuxLearnToNVS();
    appendHealthEvent("BED", "INFO", isNight ? "Ap dung duong cong Lux Dem tu thoi quen" : "Ap dung duong cong Lux Ngay tu thoi quen");
    did = true;
  } else if (strcmp(baseAct, "undo") == 0) {
    if (!lp.hasBackup) return false;
    uint8_t prevLampCnt = lCnt;
    uint8_t prevFftCnt = fCnt;
    uint16_t prevLampLux[LUX_CURVE_MAX_POINTS];
    uint16_t prevFftLux[LUX_CURVE_MAX_POINTS];
    memcpy(prevLampLux, lLux, sizeof(prevLampLux));
    memcpy(prevFftLux, fLux, sizeof(prevFftLux));

    lCnt = (uint8_t)constrain((int)lp.lampBackupCnt, 2, LUX_CURVE_MAX_POINTS);
    memcpy(lLux, lp.lampBackupLux, sizeof(lp.lampBackupLux));
    memcpy(lPct, lp.lampBackupPct, sizeof(lp.lampBackupPct));
    fCnt = (uint8_t)constrain((int)lp.fftBackupCnt, 2, LUX_CURVE_MAX_POINTS);
    memcpy(fLux, lp.fftBackupLux, sizeof(lp.fftBackupLux));
    memcpy(fPct, lp.fftBackupPct, sizeof(lp.fftBackupPct));
    sanitizeLuxCurve(lLux, lPct, lCnt);
    sanitizeLuxCurve(fLux, fPct, fCnt);

    bool lampXChanged = (lCnt != prevLampCnt) ||
                        (memcmp(lLux, prevLampLux, sizeof(prevLampLux)) != 0);
    bool fftXChanged = (fCnt != prevFftCnt) ||
                       (memcmp(fLux, prevFftLux, sizeof(prevFftLux)) != 0);
    if (lampXChanged) {
      memset(lp.lamp, 0, sizeof(lp.lamp));
      memset(lp.lampGaps, 0, sizeof(lp.lampGaps));
    }
    if (fftXChanged) {
      memset(lp.fft, 0, sizeof(lp.fft));
      memset(lp.fftGaps, 0, sizeof(lp.fftGaps));
    }
    if (lampXChanged || fftXChanged) {
      saveLuxLearnToNVS();
    }

    saveSettingsToNVS();
    syncFft = true;
    appendHealthEvent("BED", "INFO", isNight ? "Hoan tac duong cong Lux Dem" : "Hoan tac duong cong Lux Ngay");
    did = true;
  } else if (strcmp(baseAct, "reset") == 0) {
    lp = LuxLearnPeriodData();
    filterLuxLearnHist(true, true, isNight);

    if (isNight == isNightToWakeWindow(getMinuteOfDay())) {
      luxLearnLampDwellSec = 0;
      luxLearnFftDwellSec = 0;
      sLuxLearnResetLampDwellReq = true;
      sLuxLearnResetFftDwellReq = true;
    }
    saveLuxLearnToNVS();
    appendHealthEvent("BED", "INFO", isNight ? "Da xoa du lieu hoc Lux Dem" : "Da xoa du lieu hoc Lux Ngay");
    did = true;
  } else {
    return false;
  }

  if (syncFft) {
    sendFftConfigSyncPacket(true);
    sendFftCommand(CMD_SYNC_HEARTBEAT);
  }
  settingsDirtyRedraw = true;
  webStatusDirty = true;
  fbStatusDirty.store(true);
  return did;
}

