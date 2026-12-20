#ifndef SLEEP_LOGGER_H
#define SLEEP_LOGGER_H

#include "Storage.h"

// =============================================================================
// --- 5. GHI NHẬT KÝ GIẤC NGỦ & MÔI TRƯỜNG VÀO /logs/sleep.csv MỖI 1 PHÚT ---
// =============================================================================
void logSleepAndEnvironmentCSV(
    bool hasTime, const struct tm& timeinfo,
    const WeatherInfo& w,
    uint8_t radarType, uint16_t radarDistCm,
    int lampBr, bool fanOn,
    bool roomValid = false, float roomTempC = 0.0f,
    float roomHumPct = 0.0f, uint16_t co2Ppm = 0,
    uint8_t moveEng = 0, uint8_t sleepStateCode = 0,
    bool luxValid = false, float ambientLux = 0.0f);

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

bool isDistInSleepZone(bool occ, uint16_t distCm, const SystemSettings& cfg);

void feedSleepRadarFrame(bool occ, uint8_t targetType, uint16_t distCm,
                                uint8_t moveEng, uint8_t statEng, const SystemSettings& cfg);

bool isNightSleepWindow(int curMinOfDay, const SystemSettings& cfg);

const char* sleepStateToStr(SleepDetectState s);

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

void accumulateSleepEnvSample(
    bool fanOn, const WeatherInfo& w,
    bool roomValid, float roomTempC, float roomHumPct, uint16_t co2Ppm);

bool persistSleepSessionRecord(const SystemSettings& cfg);

void dismissActiveSleepSession(uint32_t cooldownMin = 30);

bool deleteSleepSessionFromCsv(const String& startTS, const String& endTS);

bool updateSleepSessionTracker(
    bool hasTime, const struct tm& timeinfo, int curMinOfDay,
    bool occ, bool radarUartOk, uint8_t radarType, uint16_t radarDistCm, uint8_t liveMoveEng,
    int lampBr, bool fanOn, bool isManualSleep, bool isDeepSleep,
    bool fftOnline, bool fftVizActive, const SystemSettings& cfg,
    const WeatherInfo& w,
    bool roomValid, float roomTempC, float roomHumPct, uint16_t co2Ppm,
    bool luxValid = false, float ambientLux = 0.0f);

void processPendingHealthLogWrites();

void clearHealthLogsAll();


#endif // SLEEP_LOGGER_H
