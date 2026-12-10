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
    float roomHumPct = 0.0f, uint16_t co2Ppm = 0)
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
    f.println("Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm");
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

  f.printf("%s,%.1f,%d,%d,%s,%u,%d,%d,%s,%s,%s\n",
           timeBuf, w.temp, w.humidity, w.rainProb,
           rStateStr, radarDistCm, lampBr, fanOn ? 1 : 0,
           rtBuf, rhBuf, co2Buf);
  f.close();
  Serial.printf("[SD-LOG] Da ghi 1 dong vao /logs/sleep.csv (%s)\n", timeBuf);
}

// =============================================================================
// --- 5B. LƯU TRỮ DÀI HẠN CÁC PHIÊN NGỦ (24/7: ĐÊM + TRƯA) -> /logs/sleep_sessions.csv ---
// =============================================================================
struct SleepSessionTracker {
  bool active = false;
  uint32_t startEpoch = 0;
  uint32_t lastOccEpoch = 0;
  unsigned long awayStartMs = 0;
  bool awayByBrightLamp = false;
  float tempSum = 0.0f;
  uint32_t tempCnt = 0;
  float humSum = 0.0f;
  uint32_t humCnt = 0;
  uint64_t co2Sum = 0;
  uint32_t co2Cnt = 0;
  uint16_t maxCo2 = 0;
  uint32_t fanTicks = 0;
  uint32_t totalTicks = 0;
};

inline SleepSessionTracker sleepTracker;

inline bool updateSleepSessionTracker(
    bool hasTime, const struct tm& timeinfo,
    bool occ, int lampBr, bool fanOn,
    const WeatherInfo& w,
    bool roomValid, float roomTempC, float roomHumPct, uint16_t co2Ppm)
{
  (void)timeinfo;
  static unsigned long lastTrackMs = 0;
  unsigned long nowMs = millis();
  if (nowMs < 15000UL) return false;
  if (lastTrackMs != 0 && (nowMs - lastTrackMs < 10000UL)) return false;
  lastTrackMs = nowMs;

  if (!hasTime) return false;
  uint32_t nowEpoch = (uint32_t)time(nullptr);
  if (nowEpoch < 1700000000UL) return false;

  bool sleepingNow = occ && (lampBr <= 65);
  if (sleepingNow) {
    if (!sleepTracker.active) {
      sleepTracker = SleepSessionTracker();
      sleepTracker.active = true;
      sleepTracker.startEpoch = nowEpoch;
    }
    sleepTracker.lastOccEpoch = nowEpoch;
    sleepTracker.awayStartMs = 0;
    sleepTracker.awayByBrightLamp = false;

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
    return false;
  }

  if (!sleepTracker.active) return false;

  if (sleepTracker.awayStartMs == 0) {
    sleepTracker.awayStartMs = nowMs;
    sleepTracker.awayByBrightLamp = (occ && lampBr > 65);
    return false;
  }

  unsigned long graceMs = sleepTracker.awayByBrightLamp ? (5UL * 60000UL) : (15UL * 60000UL);
  if (occ && lampBr > 65 && !sleepTracker.awayByBrightLamp) {
    sleepTracker.awayByBrightLamp = true;
  }
  if (nowMs - sleepTracker.awayStartMs < graceMs) return false;

  // Kết thúc phiên ngủ: kiểm tra thời lượng >= 25 phút trước khi ghi vĩnh viễn
  uint32_t durMin = (sleepTracker.lastOccEpoch > sleepTracker.startEpoch)
                    ? ((sleepTracker.lastOccEpoch - sleepTracker.startEpoch) / 60UL)
                    : 0UL;
  if (durMin >= 25 && sdCardMounted && (sdBusyTransfer || isOtaUpdating)) {
    return false; // Hoãn reset để ghi lại ngay khi truyền SD kết thúc
  }
  bool saved = false;

  if (durMin >= 25 && sdCardMounted && !sdBusyTransfer && !isOtaUpdating) {
    time_t tS = (time_t)sleepTracker.startEpoch;
    time_t tE = (time_t)sleepTracker.lastOccEpoch;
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
    if (sf) {
      if (writeHdr) {
        sf.println("StartTS,EndTS,DurMin,Type,AvgTempC,AvgHumPct,AvgCo2Ppm,MaxCo2Ppm,FanPct");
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

      sf.printf("%s,%s,%lu,%s,%.1f,%d,%lu,%u,%d\n",
                stStr, enStr, (unsigned long)durMin, sType,
                avgT, avgH, (unsigned long)avgCo2, (unsigned int)sleepTracker.maxCo2, fanPct);
      sf.close();
      saved = true;
      Serial.printf("[SLEEP] Da luu phien ngu %s (%s -> %s, %lup)\n",
                    sType, stStr, enStr, (unsigned long)durMin);
    }
  }

  sleepTracker = SleepSessionTracker();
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
