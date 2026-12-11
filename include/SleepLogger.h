#ifndef SLEEP_LOGGER_H
#define SLEEP_LOGGER_H

#include "Storage.h"

// =============================================================================
// --- 5. GHI NHẬT KÝ GIẤC NGỦ & MÔI TRƯỜNG VÀO /logs/sleep.csv MỖI 1 PHÚT ---
// =============================================================================
inline void logSleepAndEnvironmentCSV(
    bool hasTime, const struct tm& timeinfo,
    const WeatherInfo& w,
    uint8_t radarType, uint16_t radarDistCm,
    int lampBr, bool fanOn,
    bool roomValid = false, float roomTempC = 0.0f,
    float roomHumPct = 0.0f, uint16_t co2Ppm = 0,
    uint8_t moveEng = 0, uint8_t sleepStateCode = 0)
{
  if (!sdCardMounted || sdBusyTransfer || isOtaUpdating) return;
  unsigned long now = millis();
  if (now < 15000UL) return; // Chờ cảm biến / NTP / thời tiết ổn định sau boot
  if (lastSleepLogMs != 0 && (now - lastSleepLogMs < SLEEP_LOG_INTERVAL_MS)) return;
  lastSleepLogMs = now;

  if (!SD_MMC.exists("/logs")) SD_MMC.mkdir("/logs");
  if (SD_MMC.exists("/logs/sleep.csv")) {
    File chk = SD_MMC.open("/logs/sleep.csv", FILE_READ);
    if (chk) {
      size_t sz = chk.size();
      chk.close();
      if (sz > 1048576UL) {
        if (SD_MMC.exists("/logs/sleep_prev.csv")) SD_MMC.remove("/logs/sleep_prev.csv");
        SD_MMC.rename("/logs/sleep.csv", "/logs/sleep_prev.csv");
      }
    }
  }
  bool writeHeader = !SD_MMC.exists("/logs/sleep.csv");
  File f = SD_MMC.open("/logs/sleep.csv", FILE_APPEND);
  if (!f) return;

  if (writeHeader) {
    f.println("Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState");
  }

  char timeBuf[24];
  if (hasTime) {
    snprintf(timeBuf, sizeof(timeBuf), "%04d-%02d-%02d %02d:%02d:%02d",
             timeinfo.tm_year + 1900, timeinfo.tm_mon + 1, timeinfo.tm_mday,
             timeinfo.tm_hour, timeinfo.tm_min, timeinfo.tm_sec);
  } else {
    snprintf(timeBuf, sizeof(timeBuf), "Uptime_%lus", now / 1000UL);
  }

  const char* rStateStr = (radarType == 0) ? "NONE" :
                          (radarType == 1) ? "MOVING" :
                          (radarType == 2) ? "STATIC_SLEEP" : "BOTH";

  char rtBuf[12] = "";
  char rhBuf[12] = "";
  char co2Buf[12] = "";
  if (roomValid) {
    if (roomTempC > -90.0f) snprintf(rtBuf, sizeof(rtBuf), "%.1f", roomTempC);
    if (roomHumPct > 0.0f) snprintf(rhBuf, sizeof(rhBuf), "%.1f", roomHumPct);
    if (co2Ppm > 0) snprintf(co2Buf, sizeof(co2Buf), "%u", (unsigned int)co2Ppm);
  }

  f.printf("%s,%.1f,%d,%d,%s,%u,%d,%d,%s,%s,%s,%u,%u\n",
           timeBuf, w.temp, w.humidity, w.rainProb,
           rStateStr, radarDistCm, lampBr, fanOn ? 1 : 0,
           rtBuf, rhBuf, co2Buf,
           (unsigned int)moveEng, (unsigned int)sleepStateCode);
  f.close();
  Serial.printf("[SD-LOG] Da ghi 1 dong vao /logs/sleep.csv (%s)\n", timeBuf);
}

// =============================================================================
// --- 5B. NHẬN DIỆN GIẤC NGỦ 4 TRẠNG THÁI (24/7) -> /logs/sleep_sessions.csv ---
// =============================================================================
struct SleepRadarWindow {
  uint32_t totalFrames = 0;
  uint32_t occFrames = 0;
  uint32_t inBedFrames = 0;
  uint32_t stillFrames = 0;
  uint32_t movingFrames = 0;
  uint32_t moveEngSum = 0;
  uint32_t statEngSum = 0;
  uint8_t  moveEngMax = 0;

  void reset() {
    totalFrames = 0;
    occFrames = 0;
    inBedFrames = 0;
    stillFrames = 0;
    movingFrames = 0;
    moveEngSum = 0;
    statEngSum = 0;
    moveEngMax = 0;
  }
};

inline SleepRadarWindow sleepRadarWin;

inline bool isDistInSleepZone(bool occ, uint16_t distCm, const SystemSettings& cfg) {
  if (!occ) return false;
  uint16_t effMax = (cfg.sleepMaxDistCm > 0) ? cfg.sleepMaxDistCm : cfg.radarMaxDistCm;
  if (distCm == 0) {
    // HLK-LD2410C trả 0 khi đối tượng ở gần (<75cm)
    return (cfg.sleepMinDistCm == 0);
  }
  if (distCm < cfg.sleepMinDistCm) return false;
  if (effMax > 0 && distCm > effMax) return false;
  return true;
}

inline void feedSleepRadarFrame(bool occ, uint8_t targetType, uint16_t distCm,
                                uint8_t moveEng, uint8_t statEng, const SystemSettings& cfg) {
  sleepRadarWin.totalFrames++;
  if (occ) {
    sleepRadarWin.occFrames++;
    bool inBed = isDistInSleepZone(true, distCm, cfg);
    if (inBed) {
      sleepRadarWin.inBedFrames++;
      if (targetType == 2) {
        sleepRadarWin.stillFrames++;
      } else if (targetType == 1 || targetType == 3) {
        sleepRadarWin.movingFrames++;
      }
      sleepRadarWin.moveEngSum += moveEng;
      sleepRadarWin.statEngSum += statEng;
      if (moveEng > sleepRadarWin.moveEngMax) sleepRadarWin.moveEngMax = moveEng;
    }
  }
}

inline bool isNightSleepWindow(int curMinOfDay, const SystemSettings& cfg) {
  if (curMinOfDay < 0) return false;
  int startMin = (int)cfg.nightHour * 60 + (int)cfg.nightMin;
  int endMin = (((int)cfg.wakeHour + 3) % 24) * 60 + (int)cfg.wakeMin;
  if (startMin == endMin) return true;
  if (startMin < endMin) return (curMinOfDay >= startMin && curMinOfDay < endMin);
  return (curMinOfDay >= startMin || curMinOfDay < endMin);
}

inline const char* sleepStateToStr(SleepDetectState s) {
  switch (s) {
    case SLEEP_ST_CANDIDATE:  return "CANDIDATE";
    case SLEEP_ST_SLEEPING:   return "SLEEPING";
    case SLEEP_ST_WAKE_GRACE: return "WAKE_GRACE";
    default:                  return "AWAKE";
  }
}

struct SleepSessionTracker {
  SleepDetectState state = SLEEP_ST_AWAKE;
  uint32_t startEpoch = 0;
  uint32_t lastSleepEpoch = 0;
  uint16_t candMinutes = 0;
  uint8_t  candTwitchGrace = 0;
  uint32_t sleepMinutes = 0;
  uint32_t stillMinutes = 0;
  uint16_t pendingRestlessMin = 0;
  uint16_t awayRunMinutes = 0;
  uint16_t wakeRunMinutes = 0;
  uint16_t vetoRunMinutes = 0;
  unsigned long dismissUntilMs = 0;
  uint8_t  lastStillPct = 0;
  uint8_t  lastOccPct = 0;
  uint8_t  lastMoveEngAvg = 0;
  char     reason[64] = "Đang khởi tạo";

  float tempSum = 0.0f;
  uint32_t tempCnt = 0;
  float humSum = 0.0f;
  uint32_t humCnt = 0;
  uint64_t co2Sum = 0;
  uint32_t co2Cnt = 0;
  uint16_t maxCo2 = 0;
  uint32_t fanTicks = 0;
  uint32_t totalTicks = 0;

  void resetSessionData(const char* newReason = "Đang thức") {
    state = SLEEP_ST_AWAKE;
    startEpoch = 0;
    lastSleepEpoch = 0;
    candMinutes = 0;
    candTwitchGrace = 0;
    sleepMinutes = 0;
    stillMinutes = 0;
    pendingRestlessMin = 0;
    awayRunMinutes = 0;
    wakeRunMinutes = 0;
    vetoRunMinutes = 0;
    tempSum = 0.0f;
    tempCnt = 0;
    humSum = 0.0f;
    humCnt = 0;
    co2Sum = 0;
    co2Cnt = 0;
    maxCo2 = 0;
    fanTicks = 0;
    totalTicks = 0;
    if (newReason) strlcpy(reason, newReason, sizeof(reason));
  }
};

inline SleepSessionTracker sleepTracker;

inline void accumulateSleepEnvSample(
    bool fanOn, const WeatherInfo& w,
    bool roomValid, float roomTempC, float roomHumPct, uint16_t co2Ppm)
{
  if (roomValid && roomTempC > -90.0f) {
    sleepTracker.tempSum += roomTempC;
    sleepTracker.tempCnt++;
  } else if (w.valid) {
    sleepTracker.tempSum += w.temp;
    sleepTracker.tempCnt++;
  }
  if (roomValid && roomHumPct > 0.0f) {
    sleepTracker.humSum += roomHumPct;
    sleepTracker.humCnt++;
  } else if (w.valid && w.humidity > 0) {
    sleepTracker.humSum += (float)w.humidity;
    sleepTracker.humCnt++;
  }
  if (roomValid && co2Ppm > 0) {
    sleepTracker.co2Sum += co2Ppm;
    sleepTracker.co2Cnt++;
    if (co2Ppm > sleepTracker.maxCo2) sleepTracker.maxCo2 = co2Ppm;
  }
  if (fanOn) sleepTracker.fanTicks++;
  sleepTracker.totalTicks++;
}

inline bool persistSleepSessionRecord(const SystemSettings& cfg) {
  uint32_t durMin = (sleepTracker.lastSleepEpoch > sleepTracker.startEpoch)
                    ? ((sleepTracker.lastSleepEpoch - sleepTracker.startEpoch) / 60UL)
                    : 0UL;
  if (durMin < cfg.sleepMinDurMin) return false;
  if (!sdCardMounted || sdBusyTransfer || isOtaUpdating) return false;

  time_t tS = (time_t)sleepTracker.startEpoch;
  time_t tE = (time_t)sleepTracker.lastSleepEpoch;
  struct tm stTm = {}, enTm = {};
  localtime_r(&tS, &stTm);
  localtime_r(&tE, &enTm);

  int stH = stTm.tm_hour;
  const char* sType = (durMin >= 240 || stH >= 20 || stH <= 5) ? "NIGHT"
                    : ((stH >= 11 && stH <= 16) ? "NAP" : "SHORT");

  if (!SD_MMC.exists("/logs")) SD_MMC.mkdir("/logs");
  if (SD_MMC.exists("/logs/sleep_sessions.csv")) {
    File chk = SD_MMC.open("/logs/sleep_sessions.csv", FILE_READ);
    if (chk) {
      size_t sz = chk.size();
      chk.close();
      if (sz > 524288UL) {
        if (SD_MMC.exists("/logs/sleep_sessions_prev.csv")) SD_MMC.remove("/logs/sleep_sessions_prev.csv");
        SD_MMC.rename("/logs/sleep_sessions.csv", "/logs/sleep_sessions_prev.csv");
      }
    }
  }
  bool writeHdr = !SD_MMC.exists("/logs/sleep_sessions.csv");
  File sf = SD_MMC.open("/logs/sleep_sessions.csv", FILE_APPEND);
  if (!sf) return false;

  if (writeHdr) {
    sf.println("StartTS,EndTS,DurMin,Type,AvgTempC,AvgHumPct,AvgCo2Ppm,MaxCo2Ppm,FanPct,StillPct");
  }
  char stStr[20], enStr[20];
  snprintf(stStr, sizeof(stStr), "%04d-%02d-%02d %02d:%02d",
           stTm.tm_year + 1900, stTm.tm_mon + 1, stTm.tm_mday, stTm.tm_hour, stTm.tm_min);
  snprintf(enStr, sizeof(enStr), "%04d-%02d-%02d %02d:%02d",
           enTm.tm_year + 1900, enTm.tm_mon + 1, enTm.tm_mday, enTm.tm_hour, enTm.tm_min);
  float avgT = sleepTracker.tempCnt ? (sleepTracker.tempSum / (float)sleepTracker.tempCnt) : 0.0f;
  int avgH = sleepTracker.humCnt ? (int)roundf(sleepTracker.humSum / (float)sleepTracker.humCnt) : 0;
  uint32_t avgCo2 = sleepTracker.co2Cnt ? (uint32_t)(sleepTracker.co2Sum / sleepTracker.co2Cnt) : 0UL;
  int fanPct = sleepTracker.totalTicks ? (int)((sleepTracker.fanTicks * 100UL) / sleepTracker.totalTicks) : 0;
  int stillPct = sleepTracker.sleepMinutes ? (int)((sleepTracker.stillMinutes * 100UL) / sleepTracker.sleepMinutes) : 100;
  stillPct = constrain(stillPct, 0, 100);

  sf.printf("%s,%s,%lu,%s,%.1f,%d,%lu,%u,%d,%d\n",
            stStr, enStr, (unsigned long)durMin, sType,
            avgT, avgH, (unsigned long)avgCo2, (unsigned int)sleepTracker.maxCo2, fanPct, stillPct);
  sf.close();
  Serial.printf("[SLEEP] Da luu phien ngu %s (%s -> %s, %lup, yen %d%%)\n",
                sType, stStr, enStr, (unsigned long)durMin, stillPct);
  return true;
}

inline void dismissActiveSleepSession(uint32_t cooldownMin = 30) {
  unsigned long untilMs = millis() + cooldownMin * 60000UL;
  sleepTracker.dismissUntilMs = untilMs ? untilMs : 1;
  sleepTracker.resetSessionData("Đã hủy tay (tạm khóa 30p)");
  Serial.printf("[SLEEP] Nguoi dung huy phien -> khoa nhan dien %lu phut\n", (unsigned long)cooldownMin);
}

inline bool deleteSleepSessionFromCsv(const String& startTS, const String& endTS) {
  if (!sdCardMounted || sdBusyTransfer || isOtaUpdating) return false;
  if (startTS.length() < 10 || endTS.length() < 10) return false;
  if (!SD_MMC.exists("/logs/sleep_sessions.csv")) return false;

  String matchPrefix = startTS + "," + endTS + ",";
  File src = SD_MMC.open("/logs/sleep_sessions.csv", FILE_READ);
  if (!src) return false;

  const char* tmpPath = "/logs/sleep_sessions.tmp";
  if (SD_MMC.exists(tmpPath)) SD_MMC.remove(tmpPath);
  File dst = SD_MMC.open(tmpPath, FILE_WRITE);
  if (!dst) {
    src.close();
    return false;
  }

  char line[256];
  size_t pos = 0;
  bool removed = false;
  bool firstLine = true;

  auto flushLine = [&](bool hasNewline) {
    line[pos] = 0;
    while (pos > 0 && (line[pos - 1] == '\r' || line[pos - 1] == '\n')) {
      line[--pos] = 0;
    }
    if (pos > 0) {
      if (!firstLine && strncmp(line, matchPrefix.c_str(), matchPrefix.length()) == 0) {
        removed = true;
      } else {
        dst.print(line);
        if (hasNewline) dst.print('\n');
      }
      firstLine = false;
    }
    pos = 0;
  };

  while (src.available()) {
    int c = src.read();
    if (c < 0) break;
    if (c == '\n') {
      flushLine(true);
    } else if (pos < sizeof(line) - 1) {
      line[pos++] = (char)c;
    }
  }
  if (pos > 0) flushLine(true);

  src.close();
  dst.close();

  if (removed) {
    SD_MMC.remove("/logs/sleep_sessions.csv");
    SD_MMC.rename(tmpPath, "/logs/sleep_sessions.csv");
    Serial.printf("[SLEEP] Da xoa phien ngu khoi SD: %s -> %s\n", startTS.c_str(), endTS.c_str());
    return true;
  }
  SD_MMC.remove(tmpPath);
  return false;
}

inline bool updateSleepSessionTracker(
    bool hasTime, const struct tm& timeinfo, int curMinOfDay,
    bool occ, bool radarUartOk, uint8_t radarType, uint16_t radarDistCm, uint8_t liveMoveEng,
    int lampBr, bool fanOn, bool isManualSleep, bool isDeepSleep,
    bool fftOnline, bool fftVizActive, const SystemSettings& cfg,
    const WeatherInfo& w,
    bool roomValid, float roomTempC, float roomHumPct, uint16_t co2Ppm)
{
  (void)timeinfo;
  static unsigned long lastPreviewMs = 0;
  static unsigned long lastEvalMs = 0;
  unsigned long nowMs = millis();
  if (nowMs < 15000UL) return false;

  if (lastUserAwakeInteractMs != 0 && (uint32_t)(nowMs - lastUserAwakeInteractMs) >= 10UL * 60000UL) {
    lastUserAwakeInteractMs = 0;
  }
  if (sleepTracker.dismissUntilMs != 0 && (int32_t)(nowMs - sleepTracker.dismissUntilMs) >= 0) {
    sleepTracker.dismissUntilMs = 0;
  }

  bool dismissActive = (sleepTracker.dismissUntilMs != 0 && (int32_t)(nowMs - sleepTracker.dismissUntilMs) < 0);
  bool nightTier = isDeepSleep || isManualSleep || isNightSleepWindow(curMinOfDay, cfg);
  uint32_t interactWinMs = nightTier ? (3UL * 60000UL) : (5UL * 60000UL);
  bool recentInteract = (lastUserAwakeInteractMs != 0) && ((uint32_t)(nowMs - lastUserAwakeInteractMs) < interactWinMs);
  bool fftMusicVeto = fftOnline && fftVizActive;
  bool lampVeto = nightTier ? (lampBr > (int)cfg.sleepMaxLampBr) : (lampBr > 0);
  bool dayNapBlocked = (!nightTier && !cfg.sleepAllowDayNap &&
                        (sleepTracker.state == SLEEP_ST_AWAKE || sleepTracker.state == SLEEP_ST_CANDIDATE));

  const char* vetoReason = nullptr;
  if (dismissActive) vetoReason = "Đang khóa tay 30p";
  else if (fftMusicVeto) vetoReason = "Đang phát nhạc FFT";
  else if (recentInteract) vetoReason = "Vừa thao tác điều khiển";
  else if (lampVeto) vetoReason = nightTier ? "Đèn vượt ngưỡng ngủ" : "Ban ngày đèn đang bật";
  else if (dayNapBlocked) vetoReason = "Đã tắt ngủ trưa tự động";

  bool do10sPreview = (lastPreviewMs == 0 || (nowMs - lastPreviewMs >= 10000UL));
  bool do1mEval = (lastEvalMs == 0) ? (nowMs >= 75000UL) : (nowMs - lastEvalMs >= 60000UL);

  if (do10sPreview) {
    lastPreviewMs = nowMs;
    if (sleepTracker.state == SLEEP_ST_AWAKE) {
      if (vetoReason) {
        strlcpy(sleepTracker.reason, vetoReason, sizeof(sleepTracker.reason));
      } else if (!hasTime || (uint32_t)time(nullptr) < 1700000000UL) {
        strlcpy(sleepTracker.reason, "Chờ đồng bộ giờ NTP", sizeof(sleepTracker.reason));
      } else if (!radarUartOk && !isDeepSleep && !isManualSleep) {
        strlcpy(sleepTracker.reason, "Radar mất UART (fallback)", sizeof(sleepTracker.reason));
      } else if (!occ) {
        strlcpy(sleepTracker.reason, "Phòng trống", sizeof(sleepTracker.reason));
      } else if (!isDistInSleepZone(occ, radarDistCm, cfg)) {
        strlcpy(sleepTracker.reason, "Ngoài vùng giường", sizeof(sleepTracker.reason));
      } else if (radarUartOk && (radarType != 2 || liveMoveEng > cfg.sleepMoveEngMax)) {
        strlcpy(sleepTracker.reason, "Đang cử động trên giường", sizeof(sleepTracker.reason));
      } else {
        strlcpy(sleepTracker.reason, nightTier ? "Đang yên (chờ chốt 1p)" : "Nằm yên ban ngày (chờ)", sizeof(sleepTracker.reason));
      }
    }
  }

  if (!do1mEval) return false;
  lastEvalMs = nowMs;

  // Tiêu thụ cửa sổ khung Radar tích lũy trong 1 phút qua
  uint32_t tot = sleepRadarWin.totalFrames;
  uint8_t occPct = 0, inBedPct = 0, stillPct = 0, avgMoveEng = liveMoveEng;
  if (tot > 0) {
    occPct = (uint8_t)((sleepRadarWin.occFrames * 100UL) / tot);
    inBedPct = (uint8_t)((sleepRadarWin.inBedFrames * 100UL) / tot);
    stillPct = sleepRadarWin.inBedFrames ? (uint8_t)((sleepRadarWin.stillFrames * 100UL) / sleepRadarWin.inBedFrames) : 0;
    avgMoveEng = sleepRadarWin.inBedFrames ? (uint8_t)(sleepRadarWin.moveEngSum / sleepRadarWin.inBedFrames) : liveMoveEng;
  } else {
    occPct = occ ? 100 : 0;
    bool inBedNow = isDistInSleepZone(occ, radarDistCm, cfg);
    inBedPct = inBedNow ? 100 : 0;
    stillPct = (inBedNow && (!radarUartOk || radarType == 2)) ? 100 : 0;
    avgMoveEng = radarUartOk ? liveMoveEng : 0;
  }
  sleepRadarWin.reset();

  sleepTracker.lastOccPct = occPct;
  sleepTracker.lastStillPct = stillPct;
  sleepTracker.lastMoveEngAvg = avgMoveEng;

  if (!hasTime) return false;
  uint32_t nowEpoch = (uint32_t)time(nullptr);
  if (nowEpoch < 1700000000UL) return false;

  uint8_t dayMoveMax = (uint8_t)max(5, ((int)cfg.sleepMoveEngMax * 60) / 100);
  bool inBedOk = nightTier ? (inBedPct >= 80) : (inBedPct >= 90);
  bool stillOk = false;
  if (radarUartOk) {
    stillOk = nightTier
              ? (inBedOk && stillPct >= 75 && avgMoveEng <= cfg.sleepMoveEngMax)
              : (inBedOk && stillPct >= 90 && avgMoveEng <= dayMoveMax);
  } else {
    // Fallback HLK_OUT_PIN: chỉ duy trì phiên ngủ đêm đang chạy, không khởi tạo giấc mới
    stillOk = inBedOk;
  }

  bool canUseFallback = (isDeepSleep || isManualSleep);
  bool saved = false;

  if (sleepTracker.state == SLEEP_ST_AWAKE) {
    if (vetoReason) {
      strlcpy(sleepTracker.reason, vetoReason, sizeof(sleepTracker.reason));
    } else if (!radarUartOk && !canUseFallback) {
      strlcpy(sleepTracker.reason, "Radar mất UART (fallback)", sizeof(sleepTracker.reason));
    } else if (inBedOk && stillOk) {
      sleepTracker.resetSessionData("Đang vào giấc (1/?)");
      sleepTracker.state = SLEEP_ST_CANDIDATE;
      sleepTracker.startEpoch = nowEpoch;
      sleepTracker.lastSleepEpoch = nowEpoch;
      sleepTracker.candMinutes = 1;
      sleepTracker.candTwitchGrace = 0;
      accumulateSleepEnvSample(fanOn, w, roomValid, roomTempC, roomHumPct, co2Ppm);
      uint16_t reqMin = isManualSleep ? 8 : (nightTier ? 12 : 20);
      snprintf(sleepTracker.reason, sizeof(sleepTracker.reason), "Đang vào giấc (1/%up)", (unsigned int)reqMin);
    } else if (occPct < 50) {
      strlcpy(sleepTracker.reason, "Phòng trống", sizeof(sleepTracker.reason));
    } else if (inBedPct < 50) {
      strlcpy(sleepTracker.reason, "Ngoài vùng giường", sizeof(sleepTracker.reason));
    } else {
      strlcpy(sleepTracker.reason, "Đang cử động trên giường", sizeof(sleepTracker.reason));
    }
    return false;
  }

  if (sleepTracker.state == SLEEP_ST_CANDIDATE) {
    uint16_t reqMin = isManualSleep ? 8 : (nightTier ? 12 : 20);
    if (vetoReason) {
      sleepTracker.resetSessionData(vetoReason);
      return false;
    }
    if (!radarUartOk && !canUseFallback) {
      sleepTracker.resetSessionData("Radar mất UART");
      return false;
    }
    if (inBedPct < 50) {
      sleepTracker.resetSessionData("Rời vùng giường");
      return false;
    }
    if (inBedOk && stillOk) {
      sleepTracker.candMinutes++;
      sleepTracker.candTwitchGrace = 0;
      sleepTracker.lastSleepEpoch = nowEpoch;
      accumulateSleepEnvSample(fanOn, w, roomValid, roomTempC, roomHumPct, co2Ppm);
      if (sleepTracker.candMinutes >= reqMin) {
        sleepTracker.state = SLEEP_ST_SLEEPING;
        sleepTracker.sleepMinutes = sleepTracker.candMinutes;
        sleepTracker.stillMinutes = sleepTracker.candMinutes;
        sleepTracker.pendingRestlessMin = 0;
        sleepTracker.awayRunMinutes = 0;
        sleepTracker.wakeRunMinutes = 0;
        sleepTracker.vetoRunMinutes = 0;
        snprintf(sleepTracker.reason, sizeof(sleepTracker.reason), "Đang ngủ (%s)", nightTier ? "Đêm" : "Trưa");
      } else {
        snprintf(sleepTracker.reason, sizeof(sleepTracker.reason),
                 "Đang vào giấc (%u/%up)", (unsigned int)sleepTracker.candMinutes, (unsigned int)reqMin);
      }
    } else if (sleepTracker.candTwitchGrace == 0) {
      sleepTracker.candTwitchGrace = 1;
      accumulateSleepEnvSample(fanOn, w, roomValid, roomTempC, roomHumPct, co2Ppm);
      strlcpy(sleepTracker.reason, "Chờ ổn định nằm yên", sizeof(sleepTracker.reason));
    } else {
      sleepTracker.resetSessionData("Cử động khi vào giấc");
    }
    return false;
  }

  // SLEEP_ST_SLEEPING hoặc SLEEP_ST_WAKE_GRACE
  if (inBedPct >= 50) {
    accumulateSleepEnvSample(fanOn, w, roomValid, roomTempC, roomHumPct, co2Ppm);
  }

  bool finalizeNow = false;
  if (vetoReason) {
    sleepTracker.state = SLEEP_ST_WAKE_GRACE;
    sleepTracker.vetoRunMinutes++;
    sleepTracker.awayRunMinutes = 0;
    sleepTracker.wakeRunMinutes = 0;
    if (sleepTracker.vetoRunMinutes >= 4) {
      finalizeNow = true;
    } else {
      snprintf(sleepTracker.reason, sizeof(sleepTracker.reason),
               "%s (%u/4p)", vetoReason, (unsigned int)sleepTracker.vetoRunMinutes);
    }
  } else if (inBedPct < 50) {
    sleepTracker.state = SLEEP_ST_WAKE_GRACE;
    sleepTracker.awayRunMinutes++;
    sleepTracker.vetoRunMinutes = 0;
    sleepTracker.wakeRunMinutes = 0;
    if (sleepTracker.awayRunMinutes >= 15) {
      finalizeNow = true;
    } else {
      snprintf(sleepTracker.reason, sizeof(sleepTracker.reason),
               "Rời giường (%u/15p)", (unsigned int)sleepTracker.awayRunMinutes);
    }
  } else if (stillOk) {
    if (sleepTracker.pendingRestlessMin > 0) {
      sleepTracker.sleepMinutes += sleepTracker.pendingRestlessMin;
      sleepTracker.pendingRestlessMin = 0;
    }
    sleepTracker.state = SLEEP_ST_SLEEPING;
    sleepTracker.sleepMinutes++;
    sleepTracker.stillMinutes++;
    sleepTracker.lastSleepEpoch = nowEpoch;
    sleepTracker.awayRunMinutes = 0;
    sleepTracker.wakeRunMinutes = 0;
    sleepTracker.vetoRunMinutes = 0;
    strlcpy(sleepTracker.reason, nightTier ? "Đang ngủ yên (Đêm)" : "Đang ngủ yên (Trưa)", sizeof(sleepTracker.reason));
  } else {
    sleepTracker.state = SLEEP_ST_WAKE_GRACE;
    sleepTracker.wakeRunMinutes++;
    sleepTracker.pendingRestlessMin++;
    sleepTracker.awayRunMinutes = 0;
    sleepTracker.vetoRunMinutes = 0;
    if (sleepTracker.wakeRunMinutes >= 8) {
      finalizeNow = true;
    } else {
      snprintf(sleepTracker.reason, sizeof(sleepTracker.reason),
               "Trằn trọc (%u/8p)", (unsigned int)sleepTracker.wakeRunMinutes);
    }
  }

  if (finalizeNow) {
    uint32_t durMin = (sleepTracker.lastSleepEpoch > sleepTracker.startEpoch)
                      ? ((sleepTracker.lastSleepEpoch - sleepTracker.startEpoch) / 60UL)
                      : 0UL;
    if (durMin >= cfg.sleepMinDurMin && sdCardMounted && (sdBusyTransfer || isOtaUpdating)) {
      strlcpy(sleepTracker.reason, "Chờ ghi phiên ngủ vào SD...", sizeof(sleepTracker.reason));
      return false;
    }
    saved = persistSleepSessionRecord(cfg);
    sleepTracker.resetSessionData("Đã kết thúc phiên ngủ");
  }
  return saved;
}

inline void processPendingHealthLogWrites() {
  if (!sdCardMounted || isOtaUpdating) return;
  while (true) {
    HealthLogEntry item = {};
    bool hasItem = false;
    if (!healthMutex) {
      if (healthSdTail != healthSdHead) {
        item = healthSdQueue[healthSdTail];
        healthSdTail = (healthSdTail + 1) % HEALTH_SD_Q_CAP;
        hasItem = true;
      }
    } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
      if (healthSdTail != healthSdHead) {
        item = healthSdQueue[healthSdTail];
        healthSdTail = (healthSdTail + 1) % HEALTH_SD_Q_CAP;
        hasItem = true;
      }
      xSemaphoreGive(healthMutex);
    } else {
      break;
    }
    if (!hasItem) break;

    if (!SD_MMC.exists("/logs")) SD_MMC.mkdir("/logs");
    // Giữ kích thước file dưới 128 KB để không đầy thẻ
    if (SD_MMC.exists("/logs/health.csv")) {
      File chk = SD_MMC.open("/logs/health.csv", FILE_READ);
      if (chk) {
        size_t sz = chk.size();
        chk.close();
        if (sz > 131072UL) {
          if (SD_MMC.exists("/logs/health_prev.csv")) SD_MMC.remove("/logs/health_prev.csv");
          SD_MMC.rename("/logs/health.csv", "/logs/health_prev.csv");
        }
      }
    }
    bool writeHdr = !SD_MMC.exists("/logs/health.csv");
    File hf = SD_MMC.open("/logs/health.csv", FILE_APPEND);
    if (hf) {
      if (writeHdr) hf.println("Time,Device,Level,Message");
      String safeMsg(item.msg);
      safeMsg.replace(",", ";");
      hf.printf("%s,%s,%s,%s\n", item.ts, item.dev, item.lvl, safeMsg.c_str());
      hf.close();
    }
  }
}

inline void clearHealthLogsAll() {
  if (!healthMutex) {
    healthLogCount = 0;
    healthLogHead = 0;
    healthSdHead = 0;
    healthSdTail = 0;
  } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(200)) == pdTRUE) {
    healthLogCount = 0;
    healthLogHead = 0;
    healthSdHead = 0;
    healthSdTail = 0;
    xSemaphoreGive(healthMutex);
  } else {
    return;
  }
  if (sdCardMounted && SD_MMC.exists("/logs/health.csv")) {
    SD_MMC.remove("/logs/health.csv");
  }
  firebaseHealthDirtyFlag = true;
  healthTabDataDirty = true;
}


#endif // SLEEP_LOGGER_H
