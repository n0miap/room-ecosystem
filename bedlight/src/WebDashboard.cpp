#include "WebDashboard.h"
#include "WebDashboardHtml.h"
#include "CommandRouter.h"
#include "Device.h"
#include "DeviceCore.h"
#include "DisplayDriver.h"
#include "DisplayTabs.h"
#include "Storage.h"
#include "SleepLogger.h"
#include "BackupManager.h"
#include "WeatherClient.h"
#include "RadarControl.h"
#include <ESPmDNS.h>
#include <Update.h>
#include <esp_task_wdt.h>

bool constantTimeStrEq(const char* a, const char* b) {
  if (!a || !b) return false;
  size_t la = strlen(a);
  size_t lb = strlen(b);
  size_t maxLen = (la > lb) ? la : lb;
  uint8_t diff = (uint8_t)(la ^ lb);
  for (size_t i = 0; i < maxLen; i++) {
    uint8_t ca = (i < la) ? (uint8_t)a[i] : 0;
    uint8_t cb = (i < lb) ? (uint8_t)b[i] : 0;
    diff |= (uint8_t)(ca ^ cb);
  }
  return diff == 0;
}


bool isDeviceTokenStringValid(const char* provided) {
  if (DEVICE_API_TOKEN[0] == '\0') return true;
  if (!provided || provided[0] == '\0') return false;
  return constantTimeStrEq(provided, DEVICE_API_TOKEN);
}


bool isDeviceTokenValid() {
  if (DEVICE_API_TOKEN[0] == '\0') return true;
  if (webServer.hasHeader("X-Device-Token")) {
    String tok = webServer.header("X-Device-Token");
    tok.trim();
    if (isDeviceTokenStringValid(tok.c_str())) return true;
  }
  if (webServer.hasArg("token")) {
    String tok = webServer.arg("token");
    tok.trim();
    if (isDeviceTokenStringValid(tok.c_str())) return true;
  }
  return false;
}


bool checkDeviceAuth() {
  if (isDeviceTokenValid()) return true;
  webServer.send(401, "application/json", "{\"ok\":false,\"error\":\"Unauthorized: missing or invalid X-Device-Token\"}");
  return false;
}


String sanitizeGifFilename(String rawName) {
  int slash = max(rawName.lastIndexOf('/'), rawName.lastIndexOf('\\'));
  if (slash >= 0) rawName = rawName.substring(slash + 1);
  String clean = "";
  for (size_t i = 0; i < rawName.length() && clean.length() < 96; i++) {
    char c = rawName[i];
    if (isalnum((unsigned char)c) || c == '.' || c == '_' || c == '-') {
      clean += c;
    } else if (c == ' ') {
      clean += '_';
    }
  }
  String lower = clean;
  lower.toLowerCase();
  if (!lower.endsWith(".gif") || clean.startsWith(".")) return "";
  if (clean.length() > 48) {
    clean = clean.substring(0, 44) + clean.substring(clean.length() - 4);
  }
  return clean;
}


static void formatLuxCurveStr(char* out, size_t outSz, const uint16_t luxArr[], const uint8_t pctArr[], uint8_t cnt) {
  int n = constrain((int)cnt, 2, LUX_CURVE_MAX_POINTS);
  int pos = 0;
  out[0] = '\0';
  for (int i = 0; i < n; i++) {
    int rem = (int)outSz - pos;
    if (rem <= 1) break;
    int w = snprintf(out + pos, rem, "%s%u:%u", (pos > 0) ? "," : "", (unsigned)luxArr[i], (unsigned)pctArr[i]);
    if (w < 0 || w >= rem) break;
    pos += w;
  }
}

String buildStatusJson() {
  struct tm ti;
  char tBuf[12] = "--:--:--";
  if (fetchCurrentTime(&ti)) {
    snprintf(tBuf, sizeof(tBuf), "%02d:%02d:%02d", ti.tm_hour, ti.tm_min, ti.tm_sec);
  }
  WeatherInfo w = getWeatherSnapshot();

  long sleepRemSec = -1;
  if (sleepTimerEndMs > 0) {
    long diff = (long)(sleepTimerEndMs - millis());
    if (diff > 0) sleepRemSec = diff / 1000L;
  }

  char lastIrBuf[12] = "";
  if (lastIrAnyCode != 0) {
    snprintf(lastIrBuf, sizeof(lastIrBuf), "0x%08X", (unsigned int)lastIrAnyCode);
  }

  JsonDocument doc;
  doc["time"] = tBuf;
  doc["epoch"] = (uint32_t)time(nullptr);
  doc["ip"] = WiFi.localIP().toString();
  doc["host"] = OTA_HOSTNAME;
  doc["uptimeSec"] = (uint32_t)(millis() / 1000UL);
  doc["freeHeapKb"] = (uint32_t)(ESP.getFreeHeap() / 1024U);
  doc["rssi"] = WiFi.RSSI();
  doc["chipTemp"] = temperatureRead();
  doc["sd"] = sdCardMounted.load();
  doc["sdUsedMb"] = sdCardMounted.load() ? (uint32_t)(SD_MMC.usedBytes() / (1024ULL * 1024ULL)) : 0;
  doc["sdTotalMb"] = sdCardMounted.load() ? (uint32_t)(SD_MMC.totalBytes() / (1024ULL * 1024ULL)) : 0;
  doc["curTab"] = currentTab;
  doc["gifPinned"] = gifPinned;
  doc["gifHud"] = gifShowHud;
  doc["screenBlanked"] = screenBlanked;
  doc["sleepRemSec"] = sleepRemSec;
  doc["irUnsaved"] = irHasUnsavedChanges;
  doc["webIrLearnIdx"] = webIrLearnIndex;
  doc["lastIrHex"] = lastIrBuf;
  doc["radar"] = radarOccupied;
  doc["dist"] = radarLiveDistCm;
  doc["cd"] = radarCountdownSec;
  doc["radarUart"] = radarUartActive;
  doc["radarState"] = radarTargetType;
  doc["radarMoveDist"] = radarMoveDistCm;
  doc["radarStatDist"] = radarStatDistCm;
  doc["radarDetDist"] = radarDetDistCm;
  doc["radarFrames"] = radarFrameCount;
  doc["radarMoveEng"] = radarMoveEnergy;
  doc["radarStatEng"] = radarStatEnergy;
  doc["fftViz"] = (fftNodeOnline && lastFftTelemetry.isVisualizerActive);
  doc["lamp"] = targetBrightness;
  doc["fan"] = fanState;
  doc["autoMode"] = autoModeEnabled;
  doc["fftAutoMode"] = fftAutoEnabled;
  doc["bedTempManual"] = bedTempManual;
  doc["fftTempManual"] = fftTempManual;
  doc["fftManualOvr"] = fftManualOverride;
  doc["wxValid"] = w.valid;
  doc["temp"] = w.temp;
  doc["hum"] = w.humidity;
  doc["rainProb"] = w.rainProb;
  doc["rainAlertPct"] = getUpcomingRainAlertPct(w);
  String wxLatCopy = WEATHER_LAT;
  String wxLonCopy = WEATHER_LON;
  String wxNameCopy = WEATHER_LOC_NAME;
  if (!netCfgMutex) {
    wxLatCopy = netCfg.weatherLat;
    wxLonCopy = netCfg.weatherLon;
    wxNameCopy = netCfg.weatherName;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    wxLatCopy = netCfg.weatherLat;
    wxLonCopy = netCfg.weatherLon;
    wxNameCopy = netCfg.weatherName;
    xSemaphoreGive(netCfgMutex);
  }
  doc["lat"] = wxLatCopy;
  doc["lon"] = wxLonCopy;
  doc["locName"] = wxNameCopy;
  doc["favCount"] = favLocCount;
  doc["wxViewIdx"] = weatherViewIndex;
  doc["fftOnline"] = fftNodeOnline;
  doc["fftOn"] = lastFftTelemetry.isMatrixOn;
  doc["fftMode"] = lastFftTelemetry.powerMode;
  doc["fftTheme"] = lastFftTelemetry.activeTheme;
  doc["fftBr"] = fftManualBrightness;
  doc["fftSpd"] = fftSpeedPercent;
  bool fftHOn = fftHealthOnline && lastFftHealthMs > 0 &&
                (int32_t)(millis() - lastFftHealthMs) < (int32_t)ESPNOW_HEALTH_TIMEOUT_MS;
  doc["fftHealthOk"] = fftHOn;
  doc["fftHwBr"] = lastFftHealth.hwBrightness;
  doc["fftEstMa"] = lastFftHealth.estCurrentMa;
  doc["fftScalePct"] = lastFftHealth.powerScalePct;
  doc["fftTrack"] = lastFftTelemetry.infoLine1;
  doc["fanAutoReason"] = fanAutoReason;
  doc["fanCliDriven"] = fanClimateDriven;

  JsonObject slp = doc["sleep"].to<JsonObject>();
  slp["state"] = (uint8_t)sleepTracker.state;
  slp["stateTxt"] = sleepStateToStr(sleepTracker.state);
  slp["startEpoch"] = sleepTracker.startEpoch;
  uint32_t nowEp = (uint32_t)time(nullptr);
  uint32_t liveDur = (sleepTracker.state != SLEEP_ST_AWAKE && sleepTracker.startEpoch > 0 && nowEp >= sleepTracker.startEpoch)
                     ? ((nowEp - sleepTracker.startEpoch) / 60UL)
                     : 0UL;
  slp["durMin"] = liveDur;
  uint8_t sessStillPct = (sleepTracker.sleepMinutes > 0)
                         ? (uint8_t)constrain((int)((sleepTracker.stillMinutes * 100UL) / sleepTracker.sleepMinutes), 0, 100)
                         : sleepTracker.lastStillPct;
  slp["stillPct"] = sessStillPct;
  slp["minStillPct"] = sleepTracker.lastStillPct;
  slp["moveEng"] = sleepTracker.lastMoveEngAvg;
  slp["occPct"] = sleepTracker.lastOccPct;
  unsigned long nowMs = millis();
  uint32_t disRem = (sleepTracker.dismissUntilMs != 0 && (int32_t)(nowMs - sleepTracker.dismissUntilMs) < 0)
                    ? (uint32_t)(((sleepTracker.dismissUntilMs - nowMs) + 59999UL) / 60000UL)
                    : 0UL;
  slp["dismissRemMin"] = disRem;
  slp["reason"] = sleepTracker.reason;

  bool roomValid = fftEnvOnline && lastFftEnvMs > 0 &&
                   (int32_t)(millis() - lastFftEnvMs) < (int32_t)ESPNOW_ENV_TIMEOUT_MS &&
                   (lastFftEnv.roomTempX10 != -32768 || lastFftEnv.co2Ppm > 0 || roomLuxValid);
  JsonObject rm = doc["room"].to<JsonObject>();
  rm["valid"] = roomValid;
  rm["hasTemp"] = (lastFftEnv.roomTempX10 != -32768);
  rm["temp"] = (lastFftEnv.roomTempX10 != -32768) ? (lastFftEnv.roomTempX10 / 10.0f) : 0.0f;
  rm["hum"] = (lastFftEnv.roomHumX10 != 0xFFFF) ? (lastFftEnv.roomHumX10 / 10.0f) : 0.0f;
  rm["co2"] = lastFftEnv.co2Ppm;
  rm["vemlOk"] = roomLuxValid;
  rm["lux"] = roomLuxValid ? (roundf(roomAmbientLux * 10.0f) / 10.0f) : 0.0f;
  rm["rawLux"] = roomLuxValid ? (roundf(roomRawLux * 10.0f) / 10.0f) : 0.0f;
  rm["fftLux"] = roomLuxValid ? (roundf(roomFftViewLux * 10.0f) / 10.0f) : 0.0f;
  int curMin = getMinuteOfDay();
  bool curIsNightCurve = isNightToWakeWindow(curMin);
  float blend = getNightCurveBlend(curMin);
  luxNightBlend = blend;
  float dayLampPct = evalLogLuxCurvePct(roomAmbientLux, settings.luxLampCurveLux, settings.luxLampCurvePct, settings.luxLampCurveCnt);
  float nightLampPct = evalLogLuxCurvePct(roomAmbientLux, settings.luxLampNightCurveLux, settings.luxLampNightCurvePct, settings.luxLampNightCurveCnt);
  float dayFftPct = evalLogLuxCurvePct(roomFftViewLux, settings.luxFftCurveLux, settings.luxFftCurvePct, settings.luxFftCurveCnt);
  float nightFftPct = evalLogLuxCurvePct(roomFftViewLux, settings.luxFftNightCurveLux, settings.luxFftNightCurvePct, settings.luxFftNightCurveCnt);
  rm["isNightCurve"] = curIsNightCurve;
  rm["nightBlend"] = roundf(blend * 100.0f) / 100.0f;
  rm["lampTargetPct"] = roomLuxValid ? (int)roundf(dayLampPct * (1.0f - blend) + nightLampPct * blend) : 0;
  rm["fftTargetPct"] = roomLuxValid ? (int)roundf(dayFftPct * (1.0f - blend) + nightFftPct * blend) : 0;
  rm["lampManualLuxFollow"] = manualLampLuxFollow;
  rm["fftManualLuxFollow"] = manualFftLuxFollow;
  {
    int lampActPct = (targetBrightness > 0)
                     ? constrain((int)roundf(((float)targetBrightness / (float)MAX_BRIGHTNESS) * 100.0f), 0, 100)
                     : 0;
    rm["lampActualPct"] = lampActPct;
    rm["lampIsManual"] = (manualOverride && !manualLampLuxFollow && targetBrightness > 0);

    bool fftOn = fftNodeOnline && lastFftTelemetry.isMatrixOn;
    bool fftManual = (fftOn && fftPowerMode == PWR_FORCE_ON && !manualFftLuxFollow);
    uint8_t fullHiHw = clampFftHw(settings.fftDayBr, settings.fftUnlockLvl);
    int fftActPct = 0;
    if (fftManual) {
      fftActPct = constrain((int)roundf(((float)lastFftTelemetry.brightness255 / 255.0f) * 100.0f), 0, 100);
    } else if (fftOn && fftHealthOnline) {
      if (fullHiHw == 0) {
        fftActPct = 0;
      } else {
        uint8_t loHw = min((uint8_t)2, fullHiHw);
        float y = (fullHiHw > loHw) ? constrain(((float)lastFftHealth.hwBrightness - (float)loHw) / (float)(fullHiHw - loHw), 0.0f, 1.0f) : 1.0f;
        fftActPct = (int)roundf(luminanceToCieLstarPct(y));
      }
    }
    rm["fftActualPct"] = fftActPct;
    rm["fftIsManual"] = fftManual;
  }
  rm["luxCalState"] = luxCalState;
  rm["luxCalMsg"] = luxCalMsg;
  rm["luxFftHw"] = luxFftAdaptiveActive ? luxFftAdaptiveHw : 0;
  rm["rtcEpoch"] = lastFftEnv.rtcEpoch;
  rm["shtOk"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_SHT45_OK);
  rm["scdOk"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_SCD40_OK);
  rm["scdStale"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_SCD40_STALE);
  rm["scdZero"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_SCD40_ZERO);
  rm["scdFail"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_SCD40_ST_FAIL);
  rm["rtcOk"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_DS3231_OK);
  rm["rtcValid"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_RTC_VALID);
  rm["pajOk"] = (bool)(lastFftEnv.sensorFlags & ENV_FLAG_PAJ_OK);
  rm["tempSrc"] = lastFftEnv.tempSource;
  rm["ageSec"] = fftEnvOnline ? (uint32_t)((millis() - lastFftEnvMs) / 1000UL) : 9999UL;

  JsonObject st = doc["settings"].to<JsonObject>();
  st["maxDist"] = settings.radarMaxDistCm;
  st["offDelay"] = settings.radarOffDelaySec;
  st["nightBr"] = settings.nightModeBr;
  st["fftDayBr"] = settings.fftDayBr;
  st["fftUnlockLvl"] = settings.fftUnlockLvl;
  st["fftMaxMa"] = settings.fftMaxMa;
  st["fftEveBr"] = settings.fftEveBr;
  st["fftNightBr"] = settings.fftNightBr;
  st["eveHour"] = settings.eveningHour;
  st["nigHour"] = settings.nightHour;
  st["curHour"] = settings.curfewHour;
  st["wakHour"] = settings.wakeHour;
  st["eveMin"] = settings.eveningMin;
  st["nigMin"] = settings.nightMin;
  st["curMin"] = settings.curfewMin;
  st["wakMin"] = settings.wakeMin;
  st["lcdBrAct"] = settings.lcdBrightActive;
  st["lcdBrDim"] = settings.lcdBrightDimmed;
  st["lcdDimSec"] = settings.lcdDimTimeoutSec;
  st["fanCliEn"] = settings.fanClimateAuto;
  st["fanTempOn"] = settings.fanTempOnX10 / 10.0f;
  st["fanCo2On"] = settings.fanCo2OnPpm;
  st["fanSlpEn"] = settings.fanAllowDeepSleep;
  st["sleepMinDist"] = settings.sleepMinDistCm;
  st["sleepMaxDist"] = settings.sleepMaxDistCm;
  st["sleepMoveMax"] = settings.sleepMoveEngMax;
  st["sleepMaxLampBr"] = settings.sleepMaxLampBr;
  st["sleepMinDur"] = settings.sleepMinDurMin;
  st["sleepDayNap"] = settings.sleepAllowDayNap;
  st["luxLampAuto"] = settings.luxLampAuto;
  st["luxFftAuto"] = settings.luxFftAuto;
  st["luxSleepAssist"] = settings.luxSleepAssist;
  st["luxDarkTh"] = settings.luxDarkTh;
  st["luxBrightTh"] = settings.luxBrightTh;
  st["luxSleepBrightVeto"] = settings.luxSleepBrightVeto;
  st["luxLampK10"] = settings.luxLampK10;
  st["luxLampK25_10"] = settings.luxLampK25_10;
  st["luxLampK50_10"] = settings.luxLampK50_10;
  st["luxLampK75_10"] = settings.luxLampK75_10;
  st["luxFftK10"] = settings.luxFftK10;
  char cBuf[96];
  formatLuxCurveStr(cBuf, sizeof(cBuf), settings.luxLampCurveLux, settings.luxLampCurvePct, settings.luxLampCurveCnt);
  st["luxLampCurve"] = cBuf;
  formatLuxCurveStr(cBuf, sizeof(cBuf), settings.luxFftCurveLux, settings.luxFftCurvePct, settings.luxFftCurveCnt);
  st["luxFftCurve"] = cBuf;
  formatLuxCurveStr(cBuf, sizeof(cBuf), settings.luxLampNightCurveLux, settings.luxLampNightCurvePct, settings.luxLampNightCurveCnt);
  st["luxLampNightCurve"] = cBuf;
  formatLuxCurveStr(cBuf, sizeof(cBuf), settings.luxFftNightCurveLux, settings.luxFftNightCurvePct, settings.luxFftNightCurveCnt);
  st["luxFftNightCurve"] = cBuf;
  st["luxLearnMode"] = settings.luxLearnMode;
  st["luxLearnDwellSec"] = settings.luxLearnDwellSec;
  st["luxCrossfadeMin"] = settings.luxCrossfadeMin;
  st["luxRespSpeed"] = settings.luxRespSpeed;
  st["luxFftUseAmbLux"] = settings.luxFftUseAmbLux;

  JsonObject lrn = doc["luxLearn"].to<JsonObject>();
  lrn["mode"] = settings.luxLearnMode;
  lrn["isNight"] = curIsNightCurve;
  lrn["lampDwellSec"] = luxLearnLampDwellSec;
  lrn["fftDwellSec"] = luxLearnFftDwellSec;
  lrn["paused"] = luxLearnPaused;
  lrn["sceneLocked"] = (luxLearnLampSceneLock || luxLearnFftSceneLock);
  lrn["lampSceneLocked"] = luxLearnLampSceneLock;
  lrn["fftSceneLocked"] = luxLearnFftSceneLock;
  lrn["dwellTargetSec"] = settings.luxLearnDwellSec;

  auto fillLearnPeriod = [&](JsonObject dst, bool periodNight) {
    const LuxLearnPeriodData& lp = periodNight ? luxLearn.night : luxLearn.day;
    uint16_t lampSugLux[LUX_CURVE_MAX_POINTS] = {0}, fftSugLux[LUX_CURVE_MAX_POINTS] = {0};
    uint8_t  lampSugPct[LUX_CURVE_MAX_POINTS] = {0}, fftSugPct[LUX_CURVE_MAX_POINTS] = {0};
    uint8_t  lampSugCnt = periodNight ? settings.luxLampNightCurveCnt : settings.luxLampCurveCnt;
    uint8_t  fftSugCnt  = periodNight ? settings.luxFftNightCurveCnt  : settings.luxFftCurveCnt;
    bool lampDiff = false, fftDiff = false, lampNew = false, fftNew = false;
    int lampNewIdx = -1, fftNewIdx = -1;
    computeSuggestedLuxCurve(false, periodNight, lampSugLux, lampSugPct, &lampSugCnt, &lampDiff, &lampNew, &lampNewIdx);
    computeSuggestedLuxCurve(true,  periodNight, fftSugLux,  fftSugPct,  &fftSugCnt,  &fftDiff,  &fftNew,  &fftNewIdx);

    dst["lampSamples"] = lp.lampTotal;
    dst["fftSamples"] = lp.fftTotal;
    dst["hasBackup"] = lp.hasBackup;
    dst["lampDiff"] = lampDiff;
    dst["fftDiff"] = fftDiff;
    dst["lampNewKnot"] = lampNew;
    dst["fftNewKnot"] = fftNew;
    dst["lampNewIdx"] = lampNewIdx;
    dst["fftNewIdx"] = fftNewIdx;
    formatLuxCurveStr(cBuf, sizeof(cBuf), lampSugLux, lampSugPct, lampSugCnt);
    dst["lampSuggested"] = cBuf;
    formatLuxCurveStr(cBuf, sizeof(cBuf), fftSugLux, fftSugPct, fftSugCnt);
    dst["fftSuggested"] = cBuf;
    dst["hasLampLearned"] = lp.hasLampLearned;
    dst["hasFftLearned"] = lp.hasFftLearned;
    if (lp.hasLampLearned) {
      formatLuxCurveStr(cBuf, sizeof(cBuf), lp.lampLearnedLux, lp.lampLearnedPct, lp.lampLearnedCnt);
      dst["lampLearned"] = cBuf;
    } else {
      dst["lampLearned"] = "";
    }
    if (lp.hasFftLearned) {
      formatLuxCurveStr(cBuf, sizeof(cBuf), lp.fftLearnedLux, lp.fftLearnedPct, lp.fftLearnedCnt);
      dst["fftLearned"] = cBuf;
    } else {
      dst["fftLearned"] = "";
    }
    char ptBuf[288] = "";
    int ptPos = 0;
    int startIdx = (luxLearn.histCount < LUX_LEARN_HIST_CAP) ? 0 : (int)luxLearn.histHead;
    for (int i = 0; i < (int)luxLearn.histCount; i++) {
      int idx = (startIdx + i) % LUX_LEARN_HIST_CAP;
      const LuxLearnSamplePt& sp = luxLearn.hist[idx];
      bool spNight = ((sp.kind & 2) != 0);
      if (spNight != periodNight) continue;
      int rem = (int)sizeof(ptBuf) - ptPos;
      if (rem <= 1) break;
      int wrote = snprintf(ptBuf + ptPos, rem, "%s%c:%u:%u",
                           (ptPos > 0) ? "," : "",
                           ((sp.kind & 1) != 0) ? 'F' : 'L',
                           (unsigned)sp.lux, (unsigned)sp.pct);
      if (wrote < 0 || wrote >= rem) break;
      ptPos += wrote;
    }
    dst["pts"] = ptBuf;
  };
  fillLearnPeriod(lrn["day"].to<JsonObject>(), false);
  fillLearnPeriod(lrn["night"].to<JsonObject>(), true);

  JsonArray sl = doc["slots"].to<JsonArray>();
  for (int i = 0; i < 5; i++) sl.add(dashboardSlots[i]);

  String out;
  serializeJson(doc, out);
  return out;
}


String buildHealthJson() {
  JsonDocument doc;
  doc["updatedAt"] = (uint32_t)time(nullptr);

  JsonObject b = doc["bedlight"].to<JsonObject>();
  b["bootCount"] = bedBootCount;
  b["uptimeSec"] = (uint32_t)(millis() / 1000UL);
  b["resetCode"] = bedResetReason;
  b["resetReason"] = getResetReasonName(bedResetReason);
  b["freeHeapKb"] = (uint32_t)(ESP.getFreeHeap() / 1024U);
  b["minFreeHeapKb"] = (uint32_t)(ESP.getMinFreeHeap() / 1024U);
  b["chipTemp"] = roundf(temperatureRead() * 10.0f) / 10.0f;
  b["rssi"] = WiFi.RSSI();
  b["wifiDrops"] = bedWifiDrops.load();
  b["fbFails"] = bedFbFails.load();
  b["espNowFails"] = bedEspNowFails.load();
  b["sdMounted"] = sdCardMounted.load();

  JsonObject f = doc["fft"].to<JsonObject>();
  unsigned long nowMs = millis();
  bool fftOn = fftHealthOnline && lastFftHealthMs > 0 &&
               (int32_t)(nowMs - lastFftHealthMs) < (int32_t)ESPNOW_HEALTH_TIMEOUT_MS;
  f["online"] = fftOn;
  f["bootCount"] = lastFftHealth.bootCount;
  f["uptimeSec"] = lastFftHealth.uptimeSec;
  f["resetCode"] = lastFftHealth.resetReason;
  f["resetReason"] = getResetReasonName(lastFftHealth.resetReason);
  f["freeHeapKb"] = lastFftHealth.freeHeapKb;
  f["minFreeHeapKb"] = lastFftHealth.minFreeHeapKb;
  f["chipTemp"] = lastFftHealth.chipTempX10 / 10.0f;
  f["rssi"] = lastFftHealth.rssi;
  f["powerScalePct"] = lastFftHealth.powerScalePct;
  f["estCurrentMa"] = lastFftHealth.estCurrentMa;
  f["maxLedMa"] = settings.fftMaxMa;
  f["wifiDrops"] = lastFftHealth.wifiDrops;
  f["espNowFails"] = lastFftHealth.espNowFails;
  f["i2cRecoveries"] = lastFftHealth.i2cRecoveries;
  f["maxFrameMs"] = lastFftHealth.maxFrameMs;
  f["activeTheme"] = lastFftHealth.activeTheme;
  f["hwBrightness"] = lastFftHealth.hwBrightness;
  f["pajOk"] = (lastFftHealth.pajOk != 0);
  bool envOn = fftEnvOnline && lastFftEnvMs > 0 &&
               (int32_t)(nowMs - lastFftEnvMs) < (int32_t)ESPNOW_ENV_TIMEOUT_MS;
  f["shtOk"] = envOn && (bool)(lastFftEnv.sensorFlags & ENV_FLAG_SHT45_OK);
  f["scdOk"] = envOn && (bool)(lastFftEnv.sensorFlags & ENV_FLAG_SCD40_OK);
  f["rtcOk"] = envOn && (bool)(lastFftEnv.sensorFlags & ENV_FLAG_DS3231_OK);
  f["rtcValid"] = envOn && (bool)(lastFftEnv.sensorFlags & ENV_FLAG_RTC_VALID);
  f["roomTemp"] = (envOn && lastFftEnv.roomTempX10 != -32768) ? (lastFftEnv.roomTempX10 / 10.0f) : 0.0f;
  f["roomHum"] = (envOn && lastFftEnv.roomHumX10 != 0xFFFF) ? (lastFftEnv.roomHumX10 / 10.0f) : 0.0f;
  f["co2Ppm"] = envOn ? lastFftEnv.co2Ppm : 0;
  f["vemlOk"] = envOn && roomLuxValid;
  f["roomLux"] = (envOn && roomLuxValid) ? (roundf(roomAmbientLux * 10.0f) / 10.0f) : 0.0f;

  JsonArray evArr = doc["events"].to<JsonArray>();
  auto fillEvents = [&]() {
    for (int i = 0; i < healthLogCount; i++) {
      int idx = (healthLogHead - 1 - i + HEALTH_LOG_CAP) % HEALTH_LOG_CAP;
      JsonObject eo = evArr.add<JsonObject>();
      eo["ts"] = healthLogBuf[idx].ts;
      eo["dev"] = healthLogBuf[idx].dev;
      eo["lvl"] = healthLogBuf[idx].lvl;
      eo["msg"] = healthLogBuf[idx].msg;
    }
  };
  if (!healthMutex) {
    fillEvents();
  } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    fillEvents();
    xSemaphoreGive(healthMutex);
  }

  String out;
  serializeJson(doc, out);
  return out;
}


void handleWebStatus() {
  webServer.send(200, "application/json", buildStatusJson());
}


String buildWeatherJson() {
  WeatherInfo w = getWeatherSnapshot();
  JsonDocument doc;
  doc["valid"] = w.valid;
  doc["temp"] = w.temp;
  doc["hum"] = w.humidity;
  doc["rainProb"] = w.rainProb;
  doc["rainMm"] = w.rainMm;
  doc["weatherCode"] = w.weatherCode;
  String wxLatCopy = WEATHER_LAT;
  String wxLonCopy = WEATHER_LON;
  String wxNameCopy = WEATHER_LOC_NAME;
  if (!netCfgMutex) {
    wxLatCopy = netCfg.weatherLat;
    wxLonCopy = netCfg.weatherLon;
    wxNameCopy = netCfg.weatherName;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    wxLatCopy = netCfg.weatherLat;
    wxLonCopy = netCfg.weatherLon;
    wxNameCopy = netCfg.weatherName;
    xSemaphoreGive(netCfgMutex);
  }
  doc["lat"] = wxLatCopy;
  doc["lon"] = wxLonCopy;
  doc["locName"] = wxNameCopy;

  JsonArray hArr = doc["hourly"].to<JsonArray>();
  for (int i = 0; i < w.hourlyCount && i < 6; i++) {
    JsonObject o = hArr.add<JsonObject>();
    o["hour"] = w.hourly[i].hour;
    o["temp"] = w.hourly[i].tempC;
    o["rain"] = w.hourly[i].rainProb;
    o["code"] = w.hourly[i].weatherCode;
  }

  JsonArray dArr = doc["daily"].to<JsonArray>();
  for (int d = 0; d < w.dailyCount && d < 7; d++) {
    JsonObject o = dArr.add<JsonObject>();
    o["month"] = w.daily[d].month;
    o["day"] = w.daily[d].day;
    o["dow"] = w.daily[d].dow;
    o["min"] = w.daily[d].tempMin;
    o["max"] = w.daily[d].tempMax;
    o["rain"] = w.daily[d].rainProb;
    o["code"] = w.daily[d].weatherCode;
  }

  String out;
  serializeJson(doc, out);
  return out;
}


void handleWebWeather() {
  webServer.send(200, "application/json", buildWeatherJson());
}


void handleWebControl() {
  if (!checkDeviceAuth()) return;
  String fftPwr = webServer.hasArg("fft_power") ? webServer.arg("fft_power") : "";
  applyControlArgs(
    webServer.hasArg("lamp"), webServer.arg("lamp").toInt(),
    webServer.hasArg("fan"), webServer.arg("fan").toInt(),
    webServer.hasArg("action"), webServer.arg("action").toInt(),
    webServer.hasArg("fft_power") ? &fftPwr : nullptr,
    webServer.hasArg("fft_br"), webServer.arg("fft_br").toInt(),
    webServer.hasArg("fft_spd"), webServer.arg("fft_spd").toInt(),
    webServer.hasArg("fft_theme"), webServer.arg("fft_theme").toInt()
  );
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebScene() {
  if (!checkDeviceAuth()) return;
  applySceneCmd(webServer.arg("scene"));
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebSleepTimer() {
  if (!checkDeviceAuth()) return;
  int mins = webServer.hasArg("min") ? webServer.arg("min").toInt() : 0;
  setSleepTimerMinutes(constrain(mins, 0, 180));
  fbNoteActiveWindow();
  webStatusDirty = true;
  fbStatusDirty.store(true);
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebScreen() {
  if (!checkDeviceAuth()) return;
  String c = webServer.arg("cmd");
  int val = webServer.hasArg("val") ? webServer.arg("val").toInt() : 0;
  if (applyScreenCmd(c, val)) {
    webServer.send(200, "application/json", "{\"ok\":true}");
    delay(200);
    ESP.restart();
    return;
  }
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebSettings() {
  if (!checkDeviceAuth()) return;
  JsonDocument doc;
  for (int i = 0; i < webServer.args(); i++) {
    String k = webServer.argName(i);
    if (k.length() > 0 && k != "plain" && k != "token") {
      doc[k] = webServer.arg(i);
    }
  }
  cmdApplySettingsPatch(doc.as<JsonVariantConst>());
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebSlots() {
  if (!checkDeviceAuth()) return;
  JsonDocument doc;
  const char* keys[5] = {"s0", "s1", "s2", "s3", "s4"};
  for (int i = 0; i < 5; i++) {
    if (webServer.hasArg(keys[i])) doc[keys[i]] = webServer.arg(keys[i]);
  }
  cmdApplySlotsPatch(doc.as<JsonVariantConst>());
  webServer.send(200, "application/json", "{\"ok\":true}");
}


String buildIrListJson() {
  JsonDocument doc;
  doc["unsaved"] = irHasUnsavedChanges;
  doc["learnIdx"] = webIrLearnIndex;
  char lastHex[12] = "";
  if (lastIrAnyCode != 0) snprintf(lastHex, sizeof(lastHex), "0x%08X", (unsigned int)lastIrAnyCode);
  doc["lastIrHex"] = lastHex;

  JsonArray arr = doc["keys"].to<JsonArray>();
  for (int i = 0; i < TOTAL_IR_KEYS; i++) {
    JsonObject o = arr.add<JsonObject>();
    o["index"] = i;
    o["label"] = irKeys[i].label;
    char hexBuf[12];
    snprintf(hexBuf, sizeof(hexBuf), "0x%08X", (unsigned int)irKeys[i].code);
    o["codeHex"] = hexBuf;
    o["actionId"] = irKeys[i].actionId;
  }
  String out;
  serializeJson(doc, out);
  return out;
}


void handleWebIrList() {
  webServer.send(200, "application/json", buildIrListJson());
}


void handleWebIrAction() {
  if (!checkDeviceAuth()) return;
  String op = webServer.arg("op");
  int idx = webServer.hasArg("idx") ? webServer.arg("idx").toInt() : -1;
  if (!cmdApplyIrAction(op.c_str(), idx, webServer.hasArg("hex") ? webServer.arg("hex").c_str() : "")) {
    webServer.send(400, "text/plain", "Bad IR op");
    return;
  }
  webServer.send(200, "application/json", "{\"ok\":true}");
}


String buildGifListJson() {
  JsonDocument doc;
  doc["mounted"] = sdCardMounted.load();
  JsonArray arr = doc["files"].to<JsonArray>();
  if (sdCardMounted) {
    File dir = SD_MMC.open("/gifs");
    if (dir) {
      if (dir.isDirectory()) {
        File entry = dir.openNextFile();
        while (entry) {
          if (!entry.isDirectory()) {
            String nm = String(entry.name());
            int sl = nm.lastIndexOf('/');
            if (sl >= 0) nm = nm.substring(sl + 1);
            String lower = nm;
            lower.toLowerCase();
            if (!nm.startsWith(".") && lower.endsWith(".gif")) {
              JsonObject o = arr.add<JsonObject>();
              o["name"] = nm;
              o["size"] = (uint32_t)entry.size();
            }
          }
          entry.close();
          entry = dir.openNextFile();
        }
      }
      dir.close();
    }
  }
  String out;
  serializeJson(doc, out);
  return out;
}


void handleWebGifList() {
  webServer.send(200, "application/json", buildGifListJson());
}


void handleWebGifRaw() {
  if (!sdCardMounted || !webServer.hasArg("name")) {
    webServer.send(404, "text/plain", "Not found");
    return;
  }
  String clean = sanitizeGifFilename(webServer.arg("name"));
  String path = "/gifs/" + clean;
  if (clean.length() == 0 || !SD_MMC.exists(path)) {
    webServer.send(404, "text/plain", "Not found");
    return;
  }
  File f = SD_MMC.open(path, FILE_READ);
  if (!f) {
    webServer.send(500, "text/plain", "Open failed");
    return;
  }
  webServer.sendHeader("Cache-Control", "public, max-age=3600");
  webServer.streamFile(f, "image/gif");
  f.close();
}


void handleWebGifUploadData() {
  HTTPUpload& upload = webServer.upload();
  if (upload.status == UPLOAD_FILE_START) {
    webUploadValid = false;
    webUploadAuthFail = !isDeviceTokenValid();
    if (webUploadAuthFail) return;
    if (!sdCardMounted) return;
    stopGifPlayer();
    String clean = sanitizeGifFilename(upload.filename);
    if (clean.length() == 0) return;
    if (!SD_MMC.exists("/gifs")) SD_MMC.mkdir("/gifs");
    webUploadPath = "/gifs/" + clean;
    String tmpPath = webUploadPath + ".tmp";
    if (SD_MMC.exists(tmpPath)) SD_MMC.remove(tmpPath);
    webUploadFile = SD_MMC.open(tmpPath, FILE_WRITE);
    webUploadValid = (bool)webUploadFile;
    if (webUploadValid) sdBusyTransfer = true;
    Serial.printf("[WEB] Upload GIF bat dau: %s\n", webUploadPath.c_str());
  } else if (upload.status == UPLOAD_FILE_WRITE) {
    if (webUploadValid && webUploadFile) {
      if (webUploadFile.write(upload.buf, upload.currentSize) != upload.currentSize) {
        webUploadValid = false;
      }
      esp_task_wdt_reset();
    }
  } else if (upload.status == UPLOAD_FILE_END) {
    if (webUploadFile) {
      webUploadFile.close();
      String tmpPath = webUploadPath + ".tmp";
      if (webUploadValid && upload.totalSize > 0 && atomicRenameOnSD(tmpPath, webUploadPath)) {
        scanGifDirectory();
        resetDashboardCache();
        Serial.printf("[WEB] Upload GIF thanh cong (%u bytes)\n", (unsigned int)upload.totalSize);
      } else {
        webUploadValid = false;
        SD_MMC.remove(tmpPath);
      }
    }
    sdBusyTransfer = false;
  } else if (upload.status == UPLOAD_FILE_ABORTED) {
    if (webUploadFile) webUploadFile.close();
    webUploadValid = false;
    sdBusyTransfer = false;
    if (webUploadPath.length() > 0) SD_MMC.remove(webUploadPath + ".tmp");
  }
}


void handleWebGifDelete() {
  if (!checkDeviceAuth()) return;
  if (!sdCardMounted || !webServer.hasArg("name")) {
    webServer.send(400, "text/plain", "Bad request");
    return;
  }
  String clean = sanitizeGifFilename(webServer.arg("name"));
  if (clean.length() == 0) {
    webServer.send(400, "text/plain", "Invalid filename");
    return;
  }
  stopGifPlayer();
  String path = "/gifs/" + clean;
  if (SD_MMC.exists(path)) SD_MMC.remove(path);
  scanGifDirectory();
  resetDashboardCache();
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebGifPlay() {
  if (!checkDeviceAuth()) return;
  if (!sdCardMounted || !webServer.hasArg("name")) {
    webServer.send(400, "text/plain", "Bad request");
    return;
  }
  String clean = sanitizeGifFilename(webServer.arg("name"));
  if (clean.length() == 0) {
    webServer.send(400, "text/plain", "Invalid filename");
    return;
  }
  currentTab = 2;
  wakeScreen();
  startSpecificGifPath("/gifs/" + clean);
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void streamCsvTailResponse(const char* path, const char* header, size_t maxTail) {
  if (!sdCardMounted || !SD_MMC.exists(path)) {
    webServer.send(200, "text/csv", header);
    return;
  }
  File f = SD_MMC.open(path, FILE_READ);
  if (!f) {
    webServer.send(200, "text/csv", header);
    return;
  }

  size_t sz = f.size();
  bool trimmed = (sz > maxTail);
  if (trimmed) {
    f.seek(sz - maxTail);
    f.readStringUntil('\n');
  }
  size_t hdrBytes = trimmed ? strlen(header) : 0;
  size_t pos = f.position();
  size_t bodyBytes = (sz > pos) ? (sz - pos) : 0;
  webServer.setContentLength(hdrBytes + bodyBytes);
  webServer.send(200, "text/csv", "");

  WiFiClient client = webServer.client();
  auto writeAll = [&](const uint8_t* data, size_t len) -> bool {
    size_t sent = 0;
    unsigned long stallStart = millis();
    while (sent < len && client.connected()) {
      size_t w = client.write(data + sent, len - sent);
      if (w > 0) {
        sent += w;
        stallStart = millis();
      } else {
        if (millis() - stallStart > 3000UL) return false;
        delay(2);
      }
    }
    return (sent == len);
  };

  if (trimmed && hdrBytes > 0) {
    if (!writeAll((const uint8_t*)header, hdrBytes)) {
      f.close();
      return;
    }
  }
  uint8_t buf[2048];
  while (f.available() && client.connected()) {
    size_t n = f.read(buf, sizeof(buf));
    if (n == 0) break;
    if (!writeAll(buf, n)) break;
  }
  f.close();
}


static void streamCombinedSleepCsvTail(const char* header, size_t maxTail) {
  bool hasCur = sdCardMounted && SD_MMC.exists("/logs/sleep.csv");
  bool hasPrev = sdCardMounted && SD_MMC.exists("/logs/sleep_prev.csv");
  if (!hasCur && !hasPrev) {
    webServer.send(200, "text/csv", header);
    return;
  }
  File fCur = hasCur ? SD_MMC.open("/logs/sleep.csv", FILE_READ) : File();
  size_t curSz = fCur ? fCur.size() : 0;
  if (!hasPrev || curSz >= maxTail) {
    if (fCur) fCur.close();
    streamCsvTailResponse("/logs/sleep.csv", header, maxTail);
    return;
  }

  File fPrev = SD_MMC.open("/logs/sleep_prev.csv", FILE_READ);
  if (!fPrev) {
    if (fCur) fCur.close();
    streamCsvTailResponse("/logs/sleep.csv", header, maxTail);
    return;
  }

  auto skipOneLine = [](File& f) {
    while (f.available()) {
      int ch = f.read();
      if (ch < 0 || ch == '\n') break;
    }
  };
  size_t prevBudget = maxTail - curSz;
  size_t prevSz = fPrev.size();
  if (prevSz > prevBudget) {
    fPrev.seek(prevSz - prevBudget);
  }
  skipOneLine(fPrev); // Skip partial line or header line of sleep_prev.csv
  size_t prevPos = fPrev.position();
  size_t prevBytes = (prevSz > prevPos) ? (prevSz - prevPos) : 0;

  if (fCur) {
    skipOneLine(fCur); // Skip header line of sleep.csv
  }
  size_t curPos = fCur ? fCur.position() : 0;
  size_t curBytes = (curSz > curPos) ? (curSz - curPos) : 0;

  size_t hdrBytes = strlen(header);
  webServer.setContentLength(hdrBytes + prevBytes + curBytes);
  webServer.send(200, "text/csv", "");

  WiFiClient client = webServer.client();
  auto writeAll = [&](const uint8_t* data, size_t len) -> bool {
    size_t sent = 0;
    unsigned long stallStart = millis();
    while (sent < len && client.connected()) {
      size_t w = client.write(data + sent, len - sent);
      if (w > 0) {
        sent += w;
        stallStart = millis();
      } else {
        if (millis() - stallStart > 3000UL) return false;
        delay(2);
      }
    }
    return (sent == len);
  };

  bool ok = writeAll((const uint8_t*)header, hdrBytes);
  uint8_t buf[2048];
  size_t rem = prevBytes;
  while (ok && rem > 0 && client.connected()) {
    size_t want = rem > sizeof(buf) ? sizeof(buf) : rem;
    size_t n = fPrev.read(buf, want);
    if (n == 0) break;
    ok = writeAll(buf, n);
    rem -= n;
  }
  fPrev.close();

  rem = curBytes;
  while (ok && fCur && rem > 0 && client.connected()) {
    size_t want = rem > sizeof(buf) ? sizeof(buf) : rem;
    size_t n = fCur.read(buf, want);
    if (n == 0) break;
    ok = writeAll(buf, n);
    rem -= n;
  }
  if (fCur) fCur.close();
}


void handleWebLogs() {
  const char* header = "Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux\n";
  if (!sdCardMounted || (!SD_MMC.exists("/logs/sleep.csv") && !SD_MMC.exists("/logs/sleep_prev.csv"))) {
    webServer.send(200, "text/csv", header);
    return;
  }
  if (webServer.hasArg("download")) {
    File f = SD_MMC.open("/logs/sleep.csv", FILE_READ);
    if (!f) {
      webServer.send(200, "text/csv", header);
      return;
    }
    webServer.sendHeader("Content-Disposition", "attachment; filename=sleep.csv");
    webServer.streamFile(f, "text/csv");
    f.close();
    return;
  }
  streamCombinedSleepCsvTail(header, 1572864UL);
}


void handleWebSleepSessions() {
  const char* header = "StartTS,EndTS,DurMin,Type,AvgTempC,AvgHumPct,AvgCo2Ppm,MaxCo2Ppm,FanPct,StillPct\n";
  if (!sdCardMounted || !SD_MMC.exists("/logs/sleep_sessions.csv")) {
    webServer.send(200, "text/csv", header);
    return;
  }
  if (webServer.hasArg("download")) {
    File f = SD_MMC.open("/logs/sleep_sessions.csv", FILE_READ);
    if (!f) {
      webServer.send(200, "text/csv", header);
      return;
    }
    webServer.sendHeader("Content-Disposition", "attachment; filename=sleep_sessions.csv");
    webServer.streamFile(f, "text/csv");
    f.close();
    return;
  }
  streamCsvTailResponse("/logs/sleep_sessions.csv", header, 65536);
}


void handleWebLogsClear() {
  if (!checkDeviceAuth()) return;
  String scope = webServer.hasArg("scope") ? webServer.arg("scope") : "raw";
  cmdApplyLogsClear(scope.c_str());
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebSleepDismiss() {
  if (!checkDeviceAuth()) return;
  dismissActiveSleepSession(30);
  webStatusDirty = true;
  fbStatusDirty.store(true);
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebSleepSessionDelete() {
  if (!checkDeviceAuth()) return;
  String st = webServer.hasArg("startTS") ? webServer.arg("startTS") : "";
  String en = webServer.hasArg("endTS") ? webServer.arg("endTS") : "";
  st.trim();
  en.trim();
  bool ok = deleteSleepSessionFromCsv(st, en);
  if (ok) firebaseLogsDirtyFlag = true;
  webServer.send(ok ? 200 : 400, "application/json", ok ? "{\"ok\":true}" : "{\"ok\":false}");
}


void handleWebBackupList() {
  webServer.send(200, "application/json; charset=utf-8", buildBackupListJson());
}


void handleWebBackupRunCloud() {
  if (!checkDeviceAuth()) return;
  if (!sdCardMounted) {
    webServer.send(400, "application/json", "{\"ok\":false,\"error\":\"SD card not mounted\"}");
    return;
  }
  cloudBackupRequestNow = true;
  firebaseBackupsDirtyFlag = true;
  webServer.send(200, "application/json", "{\"ok\":true,\"message\":\"ESP32 dang keo Cloud vault vao the SD...\"}");
}


void handleWebBackupDownload() {
  if (!checkDeviceAuth()) return;
  if (!sdCardMounted) {
    webServer.send(400, "text/plain", "SD card not mounted");
    return;
  }
  String tp = sanitizeBackupType(webServer.hasArg("type") ? webServer.arg("type") : "plain");
  String sl = sanitizeBackupSlot(webServer.hasArg("slot") ? webServer.arg("slot") : "");
  if (tp.length() == 0 || sl.length() == 0) {
    webServer.send(400, "text/plain", "Invalid type or slot");
    return;
  }
  String path = "/backups/" + tp + "/" + sl + ".json";
  if (!SD_MMC.exists(path)) {
    webServer.send(404, "text/plain", "Backup not found");
    return;
  }
  File f = SD_MMC.open(path, FILE_READ);
  if (!f) {
    webServer.send(500, "text/plain", "Failed to open backup");
    return;
  }
  webServer.sendHeader("Content-Disposition", "attachment; filename=ee-lab-" + tp + "-" + sl + ".json");
  webServer.streamFile(f, "application/json; charset=utf-8");
  f.close();
}


void handleWebBackupUploadData() {
  HTTPUpload& upload = webServer.upload();
  if (upload.status == UPLOAD_FILE_START) {
    backupUploadValid = false;
    backupUploadAuthFail = !isDeviceTokenValid();
    backupUploadBytes = 0;
    if (backupUploadAuthFail) return;
    if (!sdCardMounted) return;
    stopGifPlayer();
    ensureBackupDirsOnSD();

    String sl = webServer.hasArg("slot") ? sanitizeBackupSlot(webServer.arg("slot")) : "";
    if (sl.length() == 0) {
      String isoTmp;
      uint32_t epTmp = 0;
      struct tm tiTmp;
      bool hasTm = formatBackupIsoAndEpoch(isoTmp, epTmp, tiTmp);
      sl = hasTm ? getBackupSlotForHour(tiTmp.tm_hour) : "slot_sang";
    }
    backupUploadSlot = sl;
    backupUploadParts = webServer.hasArg("parts") ? webServer.arg("parts").toInt() : -1;
    backupUploadBoxes = webServer.hasArg("boxes") ? webServer.arg("boxes").toInt() : -1;
    backupUploadTmpPath = "/backups/plain/" + sl + ".tmp";
    backupUploadFinalPath = "/backups/plain/" + sl + ".json";
    if (SD_MMC.exists(backupUploadTmpPath)) SD_MMC.remove(backupUploadTmpPath);

    backupUploadFile = SD_MMC.open(backupUploadTmpPath, FILE_WRITE);
    backupUploadValid = (bool)backupUploadFile;
    if (backupUploadValid) sdBusyTransfer = true;
  } else if (upload.status == UPLOAD_FILE_WRITE) {
    if (backupUploadValid && backupUploadFile) {
      size_t w = backupUploadFile.write(upload.buf, upload.currentSize);
      if (w == upload.currentSize) {
        backupUploadBytes += w;
      } else {
        backupUploadValid = false;
      }
      esp_task_wdt_reset();
    }
  } else if (upload.status == UPLOAD_FILE_END) {
    if (backupUploadFile) backupUploadFile.close();
    if (backupUploadValid && backupUploadBytes > 30 && atomicRenameOnSD(backupUploadTmpPath, backupUploadFinalPath)) {
      String isoNow;
      uint32_t epNow = 0;
      struct tm tiNow;
      formatBackupIsoAndEpoch(isoNow, epNow, tiNow);
      recordBackupSlotMeta("plain", backupUploadSlot.c_str(), (uint32_t)backupUploadBytes,
                           backupUploadParts, backupUploadBoxes, isoNow, epNow);
      rotateLongTermBackupsOnSD("plain", backupUploadFinalPath, (uint32_t)backupUploadBytes,
                                tiNow, epNow, backupUploadParts, backupUploadBoxes, isoNow);
      firebaseBackupsDirtyFlag = true;
      Serial.printf("[SD-BACKUP] Da nhan plain backup %s (%u bytes)\n",
                    backupUploadFinalPath.c_str(), (unsigned int)backupUploadBytes);
    } else {
      backupUploadValid = false;
      SD_MMC.remove(backupUploadTmpPath);
    }
    sdBusyTransfer = false;
  } else if (upload.status == UPLOAD_FILE_ABORTED) {
    if (backupUploadFile) backupUploadFile.close();
    backupUploadValid = false;
    sdBusyTransfer = false;
    if (backupUploadTmpPath.length() > 0) SD_MMC.remove(backupUploadTmpPath);
  }
}


void handleWebLocation() {
  if (!checkDeviceAuth()) return;
  if (!webServer.hasArg("lat") || !webServer.hasArg("lon")) {
    webServer.send(400, "text/plain", "Missing lat/lon");
    return;
  }
  String lat = webServer.arg("lat");
  String lon = webServer.arg("lon");
  String locName = webServer.hasArg("name") ? webServer.arg("name") : "";
  lat.trim();
  lon.trim();
  if (!saveLocationConfigToSD(lat, lon, locName)) {
    webServer.send(400, "text/plain", "Invalid lat/lon");
    return;
  }
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebFavoritesGet() {
  String fj = buildFavoritesJson();
  if (fj.length() < 2) {
    webServer.send(503, "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"Busy\"}");
    return;
  }
  webServer.send(200, "application/json; charset=utf-8", fj);
}


void handleWebFavoritesPost() {
  if (!checkDeviceAuth()) return;
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"ok\":false,\"error\":\"Missing JSON\"}");
    return;
  }
  if (!applyFavoritesJson(webServer.arg("plain"), true, true, true)) {
    webServer.send(400, "application/json", "{\"ok\":false,\"error\":\"Invalid favorites JSON\"}");
    return;
  }
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebIrExport() {
  JsonDocument doc;
  JsonArray arr = doc["keys"].to<JsonArray>();
  for (int i = 0; i < TOTAL_IR_KEYS; i++) {
    JsonObject o = arr.add<JsonObject>();
    o["index"] = i;
    o["label"] = irKeys[i].label;
    char hexBuf[12];
    snprintf(hexBuf, sizeof(hexBuf), "0x%08X", (unsigned int)irKeys[i].code);
    o["codeHex"] = hexBuf;
    o["code"] = (uint32_t)irKeys[i].code;
  }
  String out;
  serializeJsonPretty(doc, out);
  webServer.sendHeader("Content-Disposition", "attachment; filename=bedlight_ir_backup.json");
  webServer.send(200, "application/json", out);
}


void handleWebIrImport() {
  if (!checkDeviceAuth()) return;
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "text/plain", "Missing JSON body");
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, webServer.arg("plain"))) {
    webServer.send(400, "text/plain", "Invalid JSON");
    return;
  }
  JsonArray arr = doc.is<JsonArray>() ? doc.as<JsonArray>() : doc["keys"].as<JsonArray>();
  if (arr.isNull()) {
    webServer.send(400, "text/plain", "Missing keys array");
    return;
  }
  int pos = 0;
  for (JsonObject o : arr) {
    int idx = o["index"].is<int>() ? o["index"].as<int>() : pos;
    if (idx >= 0 && idx < TOTAL_IR_KEYS) {
      if (o["codeHex"].is<const char*>()) {
        irKeys[idx].code = (uint32_t)strtoul(o["codeHex"].as<const char*>(), nullptr, 16);
      } else if (o["code"].is<uint32_t>()) {
        irKeys[idx].code = o["code"].as<uint32_t>();
      }
    }
    pos++;
  }
  saveIrKeysToNVS();
  irHasUnsavedChanges = false;
  webIrLearnIndex = -1;
  editorTabDirtyRedraw = true;
  firebaseIrDirtyFlag = true;
  webServer.send(200, "application/json", "{\"ok\":true}");
}


void handleWebSocketEvent(uint8_t num, WStype_t type, uint8_t* payload, size_t length) {
  if (type == WStype_CONNECTED) {
    if (num < WEBSOCKETS_SERVER_CLIENT_MAX) {
      wsAuthed[num] = (DEVICE_API_TOKEN[0] == '\0');
    }
    if (num < WEBSOCKETS_SERVER_CLIENT_MAX && wsAuthed[num]) {
      String snap = buildStatusJson();
      webSocket.sendTXT(num, snap);
    } else {
      webSocket.sendTXT(num, "{\"type\":\"hello\",\"authRequired\":true}");
    }
    return;
  }
  if (type == WStype_DISCONNECTED) {
    if (num < WEBSOCKETS_SERVER_CLIENT_MAX) wsAuthed[num] = false;
    return;
  }
  if (type != WStype_TEXT || !payload || length == 0) return;

  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) return;
  const char* t = doc["type"] | "";

  if (strcmp(t, "auth") == 0) {
    bool ok = isDeviceTokenStringValid(doc["token"] | "");
    if (num < WEBSOCKETS_SERVER_CLIENT_MAX) wsAuthed[num] = ok;
    if (ok) {
      webSocket.sendTXT(num, "{\"type\":\"auth\",\"ok\":true}");
      String snap = buildStatusJson();
      webSocket.sendTXT(num, snap);
    } else {
      webSocket.sendTXT(num, "{\"type\":\"auth\",\"ok\":false}");
    }
    return;
  }

  if (num >= WEBSOCKETS_SERVER_CLIENT_MAX || (DEVICE_API_TOKEN[0] != '\0' && !wsAuthed[num])) {
    webSocket.sendTXT(num, "{\"type\":\"error\",\"error\":\"Unauthorized\"}");
    return;
  }

  if (strcmp(t, "ctrl") == 0) {
    String fftPwr = doc["fft_power"].is<const char*>() ? String(doc["fft_power"].as<const char*>())
                  : (doc["fft_power"].is<int>() ? String(doc["fft_power"].as<int>()) : "");
    applyControlArgs(
      !doc["lamp"].isNull(), cmdJsonInt(doc["lamp"], 0),
      !doc["fan"].isNull(), cmdJsonInt(doc["fan"], 0),
      !doc["action"].isNull(), cmdJsonInt(doc["action"], 0),
      !doc["fft_power"].isNull() ? &fftPwr : nullptr,
      !doc["fft_br"].isNull(), cmdJsonInt(doc["fft_br"], 180),
      !doc["fft_spd"].isNull(), cmdJsonInt(doc["fft_spd"], 100),
      !doc["fft_theme"].isNull(), cmdJsonInt(doc["fft_theme"], 0)
    );
  } else if (strcmp(t, "scene") == 0) {
    applySceneCmd(String(doc["scene"] | ""));
  } else if (strcmp(t, "sleep") == 0) {
    setSleepTimerMinutes(constrain(cmdJsonInt(doc["min"], 0), 0, 180));
    fbNoteActiveWindow();
    webStatusDirty = true;
    fbStatusDirty.store(true);
  } else if (strcmp(t, "screen") == 0) {
    String cmd = doc["cmd"] | "";
    int val = cmdJsonInt(doc["val"], 0);
    if (applyScreenCmd(cmd, val)) {
      delay(150);
      ESP.restart();
    }
  } else if (strcmp(t, "settings") == 0) {
    cmdApplySettingsPatch(doc.as<JsonVariantConst>());
  } else if (strcmp(t, "slots") == 0) {
    cmdApplySlotsPatch(doc.as<JsonVariantConst>());
  }
}


void broadcastWebStatus() {
  if (!webServerStarted || webSocket.connectedClients() == 0) return;

  static int lastBr = -1, lastFan = -1, lastOcc = -1, lastCd = -99, lastTab = -1, lastAuto = -1, lastFftAuto = -1;
  static int lastFftBr = -1, lastFftSpd = -1, lastFftThm = -1, lastFftPwr = -1, lastFftOn = -1;
  static int lastIrIdx = -99;
  static uint32_t lastIrCode = 0;
  static uint16_t lastEnvSeq = 0;
  static char lastFanReason[36] = "";
  static int lastRadarType = -1, lastRadarDist = -999, lastSleepSt = -1;
  static unsigned long lastRadarDistWsMs = 0;

  unsigned long now = millis();
  bool radarDistMoved = (abs((int)radarLiveDistCm - lastRadarDist) >= 5) && ((now - lastRadarDistWsMs) >= 1000UL);

  if (targetBrightness != lastBr || (int)fanState != lastFan || (int)autoModeEnabled != lastAuto ||
      (int)fftAutoEnabled != lastFftAuto ||
      (int)radarOccupied != lastOcc || (int)radarTargetType != lastRadarType ||
      (int)sleepTracker.state != lastSleepSt || radarDistMoved ||
      radarCountdownSec != lastCd || currentTab != lastTab || (int)fftManualBrightness != lastFftBr ||
      (int)fftSpeedPercent != lastFftSpd || (int)lastFftTelemetry.activeTheme != lastFftThm ||
      (int)lastFftTelemetry.powerMode != lastFftPwr || (int)lastFftTelemetry.isMatrixOn != lastFftOn ||
      webIrLearnIndex != lastIrIdx || lastIrAnyCode != lastIrCode || lastFftEnv.seq != lastEnvSeq ||
      strncmp(lastFanReason, fanAutoReason, sizeof(lastFanReason)) != 0) {
    lastBr = targetBrightness;
    lastFan = (int)fanState;
    lastAuto = (int)autoModeEnabled;
    lastFftAuto = (int)fftAutoEnabled;
    lastOcc = (int)radarOccupied;
    lastRadarType = (int)radarTargetType;
    lastSleepSt = (int)sleepTracker.state;
    if (radarDistMoved || lastRadarDist < 0) {
      lastRadarDist = (int)radarLiveDistCm;
      lastRadarDistWsMs = now;
    }
    lastCd = radarCountdownSec;
    lastTab = currentTab;
    lastFftBr = fftManualBrightness;
    lastFftSpd = fftSpeedPercent;
    lastFftThm = lastFftTelemetry.activeTheme;
    lastFftPwr = lastFftTelemetry.powerMode;
    lastFftOn = lastFftTelemetry.isMatrixOn;
    lastIrIdx = webIrLearnIndex;
    lastIrCode = lastIrAnyCode;
    lastEnvSeq = lastFftEnv.seq;
    strlcpy(lastFanReason, fanAutoReason, sizeof(lastFanReason));
    webStatusDirty = true;
  }

  if ((webStatusDirty && (now - lastWsBroadcastMs >= 50)) || (now - lastWsBroadcastMs >= 1000)) {
    lastWsBroadcastMs = now;
    webStatusDirty = false;
    String snap = buildStatusJson();
    if (DEVICE_API_TOKEN[0] == '\0') {
      webSocket.broadcastTXT(snap);
    } else {
      for (uint8_t i = 0; i < WEBSOCKETS_SERVER_CLIENT_MAX; i++) {
        if (wsAuthed[i] && webSocket.clientIsConnected(i)) {
          webSocket.sendTXT(i, snap);
        }
      }
    }
  }
}


String sanitizeWwwRelPath(String rawPath) {
  rawPath.trim();
  rawPath.replace('\\', '/');
  while (rawPath.startsWith("/")) rawPath = rawPath.substring(1);
  if (rawPath.length() == 0 || rawPath.length() > 96) return "";
  if (rawPath.indexOf("..") >= 0) return "";
  for (size_t i = 0; i < rawPath.length(); i++) {
    char c = rawPath[i];
    if (!isalnum((unsigned char)c) && c != '.' && c != '_' && c != '-' && c != '/') {
      return "";
    }
  }
  return rawPath;
}


void ensureParentDirsOnSD(const String& fullPath) {
  int pos = 1;
  while (true) {
    int slash = fullPath.indexOf('/', pos);
    if (slash < 0) break;
    String sub = fullPath.substring(0, slash);
    if (sub.length() > 0 && !SD_MMC.exists(sub)) {
      SD_MMC.mkdir(sub);
    }
    pos = slash + 1;
  }
}


String getMimeType(const String& path) {
  String p = path;
  p.toLowerCase();
  if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html; charset=utf-8";
  if (p.endsWith(".js") || p.endsWith(".mjs"))  return "application/javascript; charset=utf-8";
  if (p.endsWith(".css"))  return "text/css; charset=utf-8";
  if (p.endsWith(".json")) return "application/json; charset=utf-8";
  if (p.endsWith(".png"))  return "image/png";
  if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
  if (p.endsWith(".svg"))  return "image/svg+xml";
  if (p.endsWith(".ico"))  return "image/x-icon";
  if (p.endsWith(".csv"))  return "text/csv; charset=utf-8";
  if (p.endsWith(".txt"))  return "text/plain; charset=utf-8";
  return "application/octet-stream";
}


bool serveStaticFromSD(String uriPath) {
  if (!sdCardMounted) return false;
  int qIdx = uriPath.indexOf('?');
  if (qIdx >= 0) uriPath = uriPath.substring(0, qIdx);
  if (uriPath.indexOf("..") >= 0) return false;
  if (uriPath == "/" || uriPath.length() == 0) uriPath = "/index.html";
  if (!uriPath.startsWith("/")) uriPath = "/" + uriPath;

  String sdPath = "/www" + uriPath;
  if (!SD_MMC.exists(sdPath)) return false;

  File f = SD_MMC.open(sdPath, FILE_READ);
  if (!f || f.isDirectory()) {
    if (f) f.close();
    return false;
  }

  String mime = getMimeType(sdPath);
  if (sdPath.endsWith(".html") || sdPath.endsWith("sw.js") || sdPath.endsWith(".js")) {
    webServer.sendHeader("Cache-Control", "no-cache");
  } else {
    webServer.sendHeader("Cache-Control", "public, max-age=3600");
  }
  webServer.streamFile(f, mime);
  f.close();
  return true;
}


void handleWebWwwUploadData() {
  HTTPUpload& upload = webServer.upload();
  if (upload.status == UPLOAD_FILE_START) {
    wwwUploadValid = false;
    wwwUploadAuthFail = !isDeviceTokenValid();
    if (wwwUploadAuthFail) return;
    if (!sdCardMounted) return;
    stopGifPlayer();
    String rel = webServer.hasArg("path") ? sanitizeWwwRelPath(webServer.arg("path")) : sanitizeWwwRelPath(upload.filename);
    if (rel.length() == 0) return;
    wwwUploadPath = "/www/" + rel;
    ensureParentDirsOnSD(wwwUploadPath);
    String tmpPath = wwwUploadPath + ".tmp";
    if (SD_MMC.exists(tmpPath)) SD_MMC.remove(tmpPath);
    wwwUploadFile = SD_MMC.open(tmpPath, FILE_WRITE);
    wwwUploadValid = (bool)wwwUploadFile;
    if (wwwUploadValid) {
      sdBusyTransfer = true;
      Serial.printf("[WWW] Upload SD bat dau: %s\n", wwwUploadPath.c_str());
    }
  } else if (upload.status == UPLOAD_FILE_WRITE) {
    if (wwwUploadValid && wwwUploadFile) {
      if (wwwUploadFile.write(upload.buf, upload.currentSize) != upload.currentSize) {
        wwwUploadValid = false;
      }
      esp_task_wdt_reset();
    }
  } else if (upload.status == UPLOAD_FILE_END) {
    if (wwwUploadFile) {
      wwwUploadFile.close();
      String tmpPath = wwwUploadPath + ".tmp";
      if (wwwUploadValid && upload.totalSize > 0 && atomicRenameOnSD(tmpPath, wwwUploadPath)) {
        Serial.printf("[WWW] Upload SD xong: %s (%u bytes)\n", wwwUploadPath.c_str(), (unsigned int)upload.totalSize);
      } else {
        wwwUploadValid = false;
        SD_MMC.remove(tmpPath);
      }
    }
    sdBusyTransfer = false;
  } else if (upload.status == UPLOAD_FILE_ABORTED) {
    if (wwwUploadFile) wwwUploadFile.close();
    wwwUploadValid = false;
    sdBusyTransfer = false;
    if (wwwUploadPath.length() > 0) SD_MMC.remove(wwwUploadPath + ".tmp");
  }
}


void handleWebOtaUploadData() {
  HTTPUpload& upload = webServer.upload();
  static uint32_t webOtaLastDrawnBytes = 0;
  static int webOtaExpectedLen = 0;
  static int webOtaLastPct = -1;

  if (upload.status == UPLOAD_FILE_START) {
    otaUploadOk = false;
    otaUploadErr = "";
    otaRestartPending = false;
    otaUploadAuthFail = !isDeviceTokenValid();
    webOtaLastDrawnBytes = 0;
    webOtaLastPct = -1;
    if (otaUploadAuthFail) {
      otaUploadErr = "Unauthorized: missing or invalid X-Device-Token";
      return;
    }
    webOtaExpectedLen = webServer.hasHeader("Content-Length") ? webServer.header("Content-Length").toInt() : 0;
    String fn = upload.filename;
    fn.toLowerCase();
    if (!fn.endsWith(".bin")) {
      otaUploadErr = "Only .bin firmware files are allowed";
      return;
    }
    stopGifPlayer();
    isOtaUpdating = true;
    WiFi.setSleep(false);
    wakeScreen();
    Serial.printf("[WEB OTA] Bat dau nap: %s\n", upload.filename.c_str());
    if (!Update.begin(UPDATE_SIZE_UNKNOWN)) {
      otaUploadErr = Update.errorString();
      isOtaUpdating = false;
      lcd.fillScreen(TFT_BLACK);
      lcd.setTextSize(2);
      lcd.setTextColor(TFT_RED, TFT_BLACK);
      lcd.drawCenterString("WEB OTA LOI KHOI TAO", 160, 105);
    } else {
      lcd.fillScreen(TFT_BLACK);
      lcd.setTextSize(2);
      lcd.setTextColor(TFT_CYAN, TFT_BLACK);
      lcd.drawCenterString("DANG CAP NHAT WEB OTA", 160, 80);
      lcd.fillRect(40, 120, 240, 24, lcd.color565(20, 25, 35));
    }
  } else if (upload.status == UPLOAD_FILE_WRITE) {
    if (otaUploadErr.length() == 0) {
      if (Update.write(upload.buf, upload.currentSize) != upload.currentSize) {
        otaUploadErr = Update.errorString();
        Update.abort();
        isOtaUpdating = false;
        lcd.fillScreen(TFT_BLACK);
        lcd.setTextSize(2);
        lcd.setTextColor(TFT_RED, TFT_BLACK);
        lcd.drawCenterString("WEB OTA LOI GHI FLASH", 160, 105);
      } else {
        uint32_t totalWritten = (uint32_t)upload.totalSize;
        if (webOtaExpectedLen > 0) {
          int pct = constrain((int)((totalWritten * 100ULL) / (uint32_t)webOtaExpectedLen), 0, 100);
          if (pct - webOtaLastPct >= 5 || pct == 100) {
            webOtaLastPct = pct;
            lcd.fillRect(42, 122, map(pct, 0, 100, 0, 236), 20, TFT_GREEN);
          }
        } else if (totalWritten - webOtaLastDrawnBytes >= 32768UL) {
          webOtaLastDrawnBytes = totalWritten;
          char kbBuf[24];
          snprintf(kbBuf, sizeof(kbBuf), "%lu KB...", (unsigned long)(totalWritten / 1024UL));
          lcd.setTextSize(2);
          lcd.setTextColor(TFT_GREEN, TFT_BLACK);
          lcd.drawCenterString(kbBuf, 160, 156);
        }
      }
      esp_task_wdt_reset();
    }
  } else if (upload.status == UPLOAD_FILE_END) {
    if (otaUploadErr.length() == 0) {
      if (Update.end(true)) {
        otaUploadOk = true;
        otaRestartPending = true;
        lcd.fillScreen(TFT_BLACK);
        lcd.setTextSize(2);
        lcd.setTextColor(TFT_GREEN, TFT_BLACK);
        lcd.drawCenterString("WEB OTA OK! KHOI DONG", 160, 110);
        Serial.printf("[WEB OTA] Thanh cong (%u bytes)!\n", (unsigned int)upload.totalSize);
      } else {
        otaUploadErr = Update.errorString();
        if (Update.isRunning()) Update.abort();
      }
    } else if (Update.isRunning()) {
      Update.abort();
    }
    if (!otaUploadOk) {
      isOtaUpdating = false;
      lcd.fillScreen(TFT_BLACK);
      lcd.setTextSize(2);
      lcd.setTextColor(TFT_RED, TFT_BLACK);
      lcd.drawCenterString("WEB OTA THAT BAI", 160, 110);
      resetDashboardCache();
    }
  } else if (upload.status == UPLOAD_FILE_ABORTED) {
    if (Update.isRunning()) Update.abort();
    otaUploadErr = "Upload aborted";
    isOtaUpdating = false;
    resetDashboardCache();
  }
}


void initWebDashboard() {
  if (webServerStarted) return;

  const char* collectHdrs[] = {"Content-Length", "X-Device-Token", "Origin"};
  webServer.collectHeaders(collectHdrs, 3);
  webServer.enableCORS(true);

  webServer.on("/", HTTP_GET, []() {
    if (!serveStaticFromSD("/index.html")) {
      webServer.send_P(200, "text/html; charset=utf-8", WEB_INDEX_HTML);
    }
  });
  webServer.on("/lite", HTTP_GET, []() {
    webServer.send_P(200, "text/html; charset=utf-8", WEB_INDEX_HTML);
  });
  webServer.on("/api/status", HTTP_GET, handleWebStatus);
  webServer.on("/api/weather", HTTP_GET, handleWebWeather);
  webServer.on("/api/control", HTTP_POST, handleWebControl);
  webServer.on("/api/scene", HTTP_POST, handleWebScene);
  webServer.on("/api/sleeptimer", HTTP_POST, handleWebSleepTimer);
  webServer.on("/api/screen", HTTP_POST, handleWebScreen);
  webServer.on("/api/settings", HTTP_POST, handleWebSettings);
  webServer.on("/api/slots", HTTP_POST, handleWebSlots);
  webServer.on("/api/ir/list", HTTP_GET, handleWebIrList);
  webServer.on("/api/ir/action", HTTP_POST, handleWebIrAction);
  webServer.on("/api/gifs", HTTP_GET, handleWebGifList);
  webServer.on("/api/gifs/raw", HTTP_GET, handleWebGifRaw);
  webServer.on("/api/gifs/upload", HTTP_POST, []() {
    if (webUploadAuthFail || !isDeviceTokenValid()) {
      webServer.send(401, "application/json", "{\"ok\":false,\"error\":\"Unauthorized\"}");
      return;
    }
    webServer.send(webUploadValid ? 200 : 400, "text/plain", webUploadValid ? "OK" : "Invalid GIF or missing SD");
  }, handleWebGifUploadData);
  webServer.on("/api/gifs/delete", HTTP_POST, handleWebGifDelete);
  webServer.on("/api/gifs/play", HTTP_POST, handleWebGifPlay);
  webServer.on("/api/logs", HTTP_GET, handleWebLogs);
  webServer.on("/api/sleep_sessions", HTTP_GET, handleWebSleepSessions);
  webServer.on("/api/sleep/dismiss", HTTP_POST, handleWebSleepDismiss);
  webServer.on("/api/sleep_sessions/delete", HTTP_POST, handleWebSleepSessionDelete);
  webServer.on("/api/logs/clear", HTTP_POST, handleWebLogsClear);
  webServer.on("/api/scd40/calibrate", HTTP_POST, []() {
    if (!checkDeviceAuth()) return;
    sendFftCommand(CMD_SCD40_FRC, 0);
    appendHealthEvent("BED", "INFO", "Gui lenh hieu chuan SCD40 400ppm");
    webServer.send(200, "application/json", "{\"ok\":true,\"message\":\"Da gui lenh hieu chuan SCD40 (400 ppm) sang FFT!\"}");
  });
  webServer.on("/api/scd40/reinit", HTTP_POST, []() {
    if (!checkDeviceAuth()) return;
    sendFftCommand(CMD_SCD40_REINIT, 0);
    appendHealthEvent("BED", "INFO", "Gui lenh Reset/Reinit SCD40");
    webServer.send(200, "application/json", "{\"ok\":true,\"message\":\"Da gui lenh Reset SCD40 sang FFT!\"}");
  });
  webServer.on("/api/scd40/selftest", HTTP_POST, []() {
    if (!checkDeviceAuth()) return;
    sendFftCommand(CMD_SCD40_SELFTEST, 0);
    appendHealthEvent("BED", "INFO", "Gui lenh Self-Test SCD40 (~10s)");
    webServer.send(200, "application/json", "{\"ok\":true,\"message\":\"Da gui lenh Self-Test SCD40 sang FFT (cho ~11s)!\"}");
  });
  webServer.on("/api/lux/calibrate", HTTP_POST, []() {
    if (!checkDeviceAuth()) return;
    bool started = startLuxCalibration();
    String out = String("{\"ok\":") + (started ? "true" : "false") +
                 ",\"message\":\"" + String(luxCalMsg) + "\"}";
    webServer.send(started ? 200 : 400, "application/json", out);
  });
  webServer.on("/api/lux/learn", HTTP_POST, []() {
    if (!checkDeviceAuth()) return;
    String act = webServer.arg("act");
    bool ok = applyLuxLearnAction(act.c_str());
    webServer.send(ok ? 200 : 400, "application/json", ok ? "{\"ok\":true}" : "{\"ok\":false}");
  });
  webServer.on("/api/health", HTTP_GET, []() {
    webServer.send(200, "application/json", buildHealthJson());
  });
  webServer.on("/api/health/clear", HTTP_POST, []() {
    if (!checkDeviceAuth()) return;
    clearHealthLogsAll();
    webServer.send(200, "application/json", "{\"ok\":true}");
  });
  webServer.on("/api/backup/list", HTTP_GET, handleWebBackupList);
  webServer.on("/api/backup/run-cloud", HTTP_POST, handleWebBackupRunCloud);
  webServer.on("/api/backup/download", HTTP_GET, handleWebBackupDownload);
  webServer.on("/api/backup/upload", HTTP_POST, []() {
    if (backupUploadAuthFail || !isDeviceTokenValid()) {
      webServer.send(401, "application/json", "{\"ok\":false,\"error\":\"Unauthorized\"}");
      return;
    }
    if (backupUploadValid) {
      webServer.send(200, "application/json", buildBackupListJson());
    } else {
      webServer.send(400, "application/json", "{\"ok\":false,\"error\":\"SD backup upload failed\"}");
    }
  }, handleWebBackupUploadData);
  webServer.on("/api/location", HTTP_POST, handleWebLocation);
  webServer.on("/api/favorites", HTTP_GET, handleWebFavoritesGet);
  webServer.on("/api/favorites", HTTP_POST, handleWebFavoritesPost);
  webServer.on("/api/ir/export", HTTP_GET, handleWebIrExport);
  webServer.on("/api/ir/import", HTTP_POST, handleWebIrImport);
  webServer.on("/api/www/upload", HTTP_POST, []() {
    if (wwwUploadAuthFail || !isDeviceTokenValid()) {
      webServer.send(401, "application/json", "{\"ok\":false,\"error\":\"Unauthorized\"}");
      return;
    }
    if (wwwUploadValid) {
      String res = "{\"ok\":true,\"path\":\"" + wwwUploadPath + "\"}";
      webServer.send(200, "application/json", res);
    } else {
      webServer.send(400, "application/json", "{\"ok\":false,\"error\":\"SD upload failed\"}");
    }
  }, handleWebWwwUploadData);
  webServer.on("/api/ota/firmware", HTTP_POST, []() {
    if (otaUploadAuthFail || (!otaUploadOk && !isDeviceTokenValid())) {
      webServer.send(401, "application/json", "{\"ok\":false,\"error\":\"Unauthorized\"}");
      return;
    }
    if (otaUploadOk) {
      webServer.send(200, "application/json", "{\"ok\":true,\"message\":\"OTA Thanh cong! Dang khoi dong lai ESP32...\"}");
      delay(300);
      ESP.restart();
    } else {
      JsonDocument errDoc;
      errDoc["ok"] = false;
      errDoc["error"] = otaUploadErr.length() ? otaUploadErr : String("OTA failed");
      String out;
      serializeJson(errDoc, out);
      webServer.send(500, "application/json", out);
    }
  }, handleWebOtaUploadData);

  webServer.onNotFound([]() {
    if (webServer.method() == HTTP_OPTIONS) {
      webServer.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      webServer.sendHeader("Access-Control-Allow-Headers", "Content-Type, X-Device-Token");
      webServer.sendHeader("Access-Control-Max-Age", "600");
      webServer.send(204);
      return;
    }
    if (webServer.method() == HTTP_GET && serveStaticFromSD(webServer.uri())) {
      return;
    }
    webServer.send(404, "text/plain", "Not found");
  });

  MDNS.addService("http", "tcp", 80);
  webServer.begin();
  webSocket.begin();
  webSocket.onEvent(handleWebSocketEvent);
  webServerStarted = true;
  Serial.printf("[WEB] Dashboard & WS (:81) san sang tai: http://%s.local (hoac http://%s)\n",
                OTA_HOSTNAME, WiFi.localIP().toString().c_str());
}

