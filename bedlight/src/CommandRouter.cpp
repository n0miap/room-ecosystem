#include <strings.h>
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
#include "FirebaseBridge.h"

int cmdJsonInt(JsonVariantConst v, int defVal) {
  if (v.isNull()) return defVal;
  if (v.is<bool>()) return v.as<bool>() ? 1 : 0;
  if (v.is<const char*>()) {
    const char* s = v.as<const char*>();
    if (!s || s[0] == '\0') return defVal;
    if (strcasecmp(s, "true") == 0 || strcasecmp(s, "on") == 0) return 1;
    if (strcasecmp(s, "false") == 0 || strcasecmp(s, "off") == 0) return 0;
    return atoi(s);
  }
  return v.as<int>();
}


bool cmdParseBool(const char* raw, bool defVal) {
  if (!raw || raw[0] == '\0') return defVal;
  if (strcmp(raw, "1") == 0 || strcasecmp(raw, "true") == 0 || strcasecmp(raw, "on") == 0) return true;
  if (strcmp(raw, "0") == 0 || strcasecmp(raw, "false") == 0 || strcasecmp(raw, "off") == 0) return false;
  return defVal;
}


bool cmdJsonBool(JsonVariantConst v, bool defVal) {
  if (v.isNull()) return defVal;
  if (v.is<bool>()) return v.as<bool>();
  if (v.is<const char*>()) return cmdParseBool(v.as<const char*>(), defVal);
  return v.as<int>() != 0;
}

static bool parseLuxCurveString(const char* raw, uint16_t outLux[LUX_CURVE_MAX_POINTS], uint8_t outPct[LUX_CURVE_MAX_POINTS], uint8_t& outCnt) {
  if (!raw || raw[0] == '\0') return false;
  uint16_t lx[LUX_CURVE_MAX_POINTS] = {0};
  uint8_t  pc[LUX_CURVE_MAX_POINTS] = {0};
  const char* p = raw;
  int cnt = 0;
  while (*p && cnt < LUX_CURVE_MAX_POINTS) {
    while (*p == ' ' || *p == ',') p++;
    if (*p == '\0') break;
    char* end1 = nullptr;
    long xVal = strtol(p, &end1, 10);
    if (end1 == p || !end1 || *end1 != ':') return false;
    p = end1 + 1;
    char* end2 = nullptr;
    long yVal = strtol(p, &end2, 10);
    if (end2 == p) return false;
    lx[cnt] = (uint16_t)constrain((int)xVal, 0, 5000);
    pc[cnt] = (uint8_t)constrain((int)yVal, 0, 100);
    cnt++;
    p = end2;
  }
  while (*p == ' ' || *p == ',') p++;
  if (cnt < 2 || *p != '\0') return false;
  uint8_t c = (uint8_t)cnt;
  sanitizeLuxCurve(lx, pc, c);
  outCnt = c;
  memcpy(outLux, lx, sizeof(lx));
  memcpy(outPct, pc, sizeof(pc));
  return true;
}


void applyControlArgs(bool hasLamp, int lampVal, bool hasFan, int fanVal,
                             bool hasAction, int actVal, const String* fftPwrStr,
                             bool hasFftBr, int fftBrVal, bool hasFftSpd, int fftSpdVal,
                             bool hasFftTheme, int fftThemeVal) {
  bool isAwakeCtrl = (hasLamp && lampVal > 0) || hasFan ||
                     (hasAction && actVal != ACT_ID_NONE && actVal != ACT_ID_OFF_ALL &&
                      actVal != ACT_ID_NIGHT_MODE && actVal != ACT_ID_FFT_NIGHT) ||
                     (fftPwrStr && fftPwrStr->length() > 0) ||
                     hasFftBr || hasFftSpd || hasFftTheme;
  if (isAwakeCtrl) noteUserAwakeInteraction();
  else fbNoteActiveWindow();
  if (luxCalState == 1 && !luxCalInternalDriving &&
      (hasLamp || hasAction || (fftPwrStr && fftPwrStr->length() > 0) || hasFftBr)) {
    abortLuxCalibration("Da huy do thao tac dieu khien");
  }

  if (hasLamp) {
    setTargetBrightness(constrain(lampVal, 0, MAX_BRIGHTNESS), true);
  }
  if (hasFan) {
    setFan(fanVal != 0, true);
  }
  if (hasAction) {
    executeAction((uint8_t)actVal);
  }
  if (fftPwrStr && fftPwrStr->length() > 0) {
    if (*fftPwrStr == "toggle") executeAction(ACT_ID_FFT_POWER);
    else if (*fftPwrStr == "2") setFftAutoEnabled(true);
    else if (*fftPwrStr == "1") setFftManualPower(true);
    else setFftManualPower(false);
  }
  if (hasFftBr) {
    setFftManualBrightness((uint8_t)constrain(fftBrVal, 10, 255));
  }
  if (hasFftSpd) {
    uint8_t sp = (uint8_t)constrain(fftSpdVal, 10, 200);
    fftSpeedPercent = sp;
    lastFftTelemetry.speedPercent = sp;
    sendFftCommand(CMD_SET_SPEED, sp);
  }
  if (hasFftTheme) {
    int8_t th = (int8_t)constrain(fftThemeVal, 0, FFT_THEME_COUNT - 1);
    fftThemeIndex = th;
    lastFftTelemetry.activeTheme = (uint8_t)th;
    sendFftCommand(CMD_SET_THEME, th);
  }
  resetDashboardCache();
  webStatusDirty = true;
  fbStatusDirty.store(true);
}


void applySceneCmd(const String& s) {
  wakeScreen();
  if (luxCalState == 1 && !luxCalInternalDriving) {
    abortLuxCalibration("Da huy do doi kich ban");
  }
  if (s != "sleep" && s != "off") noteUserAwakeInteraction();
  else fbNoteActiveWindow();
  if (s == "work") {
    setTargetBrightness(MAX_BRIGHTNESS, true);
    setFan(true, true);
    setFftManualBrightness(220);
    sendFftCommand(CMD_SET_THEME, 0);
    luxLearnLampSceneLock = true;
    luxLearnFftSceneLock = true;
  } else if (s == "chill") {
    setTargetBrightness(95, true);
    setFftManualBrightness(140);
    sendFftCommand(CMD_SET_THEME, 3);
    luxLearnLampSceneLock = true;
    luxLearnFftSceneLock = true;
  } else if (s == "sleep") {
    setTargetBrightness(settings.nightModeBr, true);
    setFan(true, true);
    setFftAutoEnabled(true);
    luxLearnLampSceneLock = true;
    luxLearnFftSceneLock = false;
  } else if (s == "off") {
    systemTurnOFF(true);
    luxLearnLampSceneLock = false;
    luxLearnFftSceneLock = false;
  }
  resetDashboardCache();
  webStatusDirty = true;
  fbStatusDirty.store(true);
}


bool applyScreenCmd(const String& c, int val) {
  if (c != "blank") noteUserAwakeInteraction();
  else fbNoteActiveWindow();

  if (c == "tab") {
    int t = constrain(val, 0, 6);
    if (currentTab == 2 && t != 2) stopGifPlayer();
    if (currentTab == 4 && t != 4 && irHasUnsavedChanges) {
      reloadIrKeysFromNVS();
      irHasUnsavedChanges = false;
    }
    currentTab = t;
    wakeScreen();
    if (t == 0) resetDashboardCache();
    else if (t == 1) settingsDirtyRedraw = true;
    else if (t == 2) startRandomGif(true);
    else if (t == 3) fftTabDirtyRedraw = true;
    else if (t == 4) editorTabDirtyRedraw = true;
    else if (t == 5) weatherTabDirtyRedraw = true;
    else if (t == 6) healthTabDirtyRedraw = true;
    lastUIDrawTime = 0;
  } else if (c == "wake") {
    wakeScreen();
  } else if (c == "blank") {
    stopGifPlayer();
    currentTab = 0;
    resetDashboardCache();
    setBacklight(0);
    screenDimmed = true;
    screenBlanked = true;
  } else if (c == "gif_next") {
    currentTab = 2;
    wakeScreen();
    startRandomGif(true);
  } else if (c == "gif_pin") {
    gifPinned = !gifPinned;
    lastHudDrawMs = 0;
  } else if (c == "gif_hud") {
    gifShowHud = !gifShowHud;
    if (currentTab == 2) {
      lcd.fillScreen(TFT_BLACK);
      if (gifIsPlaying) gif.reset();
      lastHudDrawMs = 0;
    }
  } else if (c == "sd_toggle") {
    if (sdCardMounted) ejectSDCard();
    else remountSDCard();
    resetDashboardCache();
  } else if (c == "wx_refresh") {
    weatherForceRefresh = true;
    weatherRefreshingBadge = true;
    weatherTabDirtyRedraw = true;
  } else if (c == "wx_loc") {
    stopGifPlayer();
    weatherViewIndex = constrain(val, 0, getFavLocCountSafe());
    currentTab = 5;
    wakeScreen();
    if (weatherViewIndex > 0 && !getFavWeatherSnapshot(weatherViewIndex - 1).valid) {
      weatherRefreshingBadge = true;
      favWeatherForceIdx = weatherViewIndex - 1;
    }
    weatherTabDirtyRedraw = true;
    lastUIDrawTime = 0;
  } else if (c == "fft_reboot") {
    appendHealthEvent("FFT", "INFO", "Lenh reboot FFT tu Web/Firebase");
    sendFftCommand(CMD_REBOOT_FFT);
  } else if (c == "reboot") {
    return true;
  }
  webStatusDirty = true;
  fbStatusDirty.store(true);
  return false;
}


void cmdApplySettingsPatch(JsonVariantConst doc) {
  fbNoteActiveWindow();
  JsonVariantConst rstVar = doc["reset"];
  if (!rstVar.isNull()) {
    const char* rstStr = rstVar.as<const char*>();
    int rstInt = cmdJsonInt(rstVar, 0);
    if (rstInt == 2 || (rstStr && strcasecmp(rstStr, "fft") == 0)) {
      resetFftSettingsToDefault();
    } else if (rstInt == 3 || (rstStr && strcasecmp(rstStr, "auto") == 0)) {
      resetClimateSettingsToDefault();
    } else if (rstInt == 4 || (rstStr && strcasecmp(rstStr, "sleep") == 0)) {
      resetSleepSettingsToDefault();
    } else if (rstInt == 5 || (rstStr && strcasecmp(rstStr, "lux") == 0)) {
      resetLuxSettingsToDefault(cmdJsonBool(doc["resetCal"], false));
    } else if (rstInt != 0 || (rstStr && (strcasecmp(rstStr, "all") == 0 || strcasecmp(rstStr, "true") == 0))) {
      resetSettingsToDefault();
    }
  } else {
    if (!doc["maxDist"].isNull())        settings.radarMaxDistCm    = (uint16_t)constrain(cmdJsonInt(doc["maxDist"], DEFAULT_RADAR_MAX_DIST_CM), 0, 1000);
    if (!doc["offDelay"].isNull())       settings.radarOffDelaySec  = (uint16_t)constrain(cmdJsonInt(doc["offDelay"], DEFAULT_RADAR_OFF_DELAY_SEC), 0, 3600);
    if (!doc["nightBr"].isNull())        settings.nightModeBr       = (uint8_t)constrain(cmdJsonInt(doc["nightBr"], DEFAULT_NIGHT_MODE_BR), 0, 255);
    if (!doc["fftUnlockLvl"].isNull())   settings.fftUnlockLvl      = (uint8_t)constrain(cmdJsonInt(doc["fftUnlockLvl"], 0), 0, 2);
    if (!doc["fftDayBr"].isNull())       settings.fftDayBr          = (uint8_t)constrain(cmdJsonInt(doc["fftDayBr"], DEFAULT_FFT_DAY_BR), 0, 255);
    if (!doc["fftEveBr"].isNull())       settings.fftEveBr          = (uint8_t)constrain(cmdJsonInt(doc["fftEveBr"], DEFAULT_FFT_EVE_BR), 0, 255);
    if (!doc["fftNightBr"].isNull())     settings.fftNightBr        = (uint8_t)constrain(cmdJsonInt(doc["fftNightBr"], DEFAULT_FFT_NIGHT_BR), 0, 255);
    if (!doc["fftMaxMa"].isNull())       settings.fftMaxMa          = (uint16_t)constrain(cmdJsonInt(doc["fftMaxMa"], DEFAULT_FFT_MAX_MA), 0, 20000);
    sanitizeFftPower(settings);

    if (!doc["eveHour"].isNull())        settings.eveningHour       = (uint8_t)constrain(cmdJsonInt(doc["eveHour"], DEFAULT_GIO_BAT_DEN_TOI), 0, 23);
    if (!doc["nigHour"].isNull())        settings.nightHour         = (uint8_t)constrain(cmdJsonInt(doc["nigHour"], DEFAULT_GIO_BAT_DEN_NGU), 0, 23);
    if (!doc["curHour"].isNull())        settings.curfewHour        = (uint8_t)constrain(cmdJsonInt(doc["curHour"], DEFAULT_GIO_TAT_HET), 0, 23);
    if (!doc["wakHour"].isNull())        settings.wakeHour          = (uint8_t)constrain(cmdJsonInt(doc["wakHour"], DEFAULT_GIO_THUC_DAY), 0, 23);
    if (!doc["eveMin"].isNull())         settings.eveningMin        = (uint8_t)constrain(cmdJsonInt(doc["eveMin"], 0), 0, 59);
    if (!doc["nigMin"].isNull())         settings.nightMin          = (uint8_t)constrain(cmdJsonInt(doc["nigMin"], 0), 0, 59);
    if (!doc["curMin"].isNull())         settings.curfewMin         = (uint8_t)constrain(cmdJsonInt(doc["curMin"], 0), 0, 59);
    if (!doc["wakMin"].isNull())         settings.wakeMin           = (uint8_t)constrain(cmdJsonInt(doc["wakMin"], 0), 0, 59);
    if (!doc["lcdBrAct"].isNull())       settings.lcdBrightActive   = (uint8_t)constrain(cmdJsonInt(doc["lcdBrAct"], LCD_BRIGHT_ACTIVE), 0, 255);
    if (!doc["lcdBrDim"].isNull())       settings.lcdBrightDimmed   = (uint8_t)constrain(cmdJsonInt(doc["lcdBrDim"], LCD_BRIGHT_DIMMED), 0, 255);
    if (!doc["lcdDimSec"].isNull())      settings.lcdDimTimeoutSec  = (uint16_t)constrain(cmdJsonInt(doc["lcdDimSec"], LCD_DIM_TIMEOUT_MS / 1000UL), 0, 3600);

    if (!doc["fanCliEn"].isNull()) {
      settings.fanClimateAuto = cmdJsonBool(doc["fanCliEn"], true);
      lastClimateFanChangeMs = 0;
    }
    if (!doc["fanTempOnX10"].isNull()) {
      settings.fanTempOnX10 = (uint16_t)constrain(cmdJsonInt(doc["fanTempOnX10"], DEFAULT_FAN_TEMP_ON_X10), 200, 380);
      lastClimateFanChangeMs = 0;
    } else if (!doc["fanTempOn"].isNull()) {
      float fv = doc["fanTempOn"].is<const char*>() ? atof(doc["fanTempOn"].as<const char*>()) : doc["fanTempOn"].as<float>();
      if (fv > 0.0f) {
        settings.fanTempOnX10 = (uint16_t)constrain((int)roundf(fv * 10.0f), 200, 380);
        lastClimateFanChangeMs = 0;
      }
    }
    if (!doc["fanCo2On"].isNull()) {
      settings.fanCo2OnPpm = (uint16_t)constrain(cmdJsonInt(doc["fanCo2On"], DEFAULT_FAN_CO2_ON_PPM), 600, 2500);
      lastClimateFanChangeMs = 0;
    }
    if (!doc["fanSlpEn"].isNull()) {
      settings.fanAllowDeepSleep = cmdJsonBool(doc["fanSlpEn"], false);
      lastClimateFanChangeMs = 0;
    }
    if (!doc["sleepMinDist"].isNull())   settings.sleepMinDistCm    = (uint16_t)constrain(cmdJsonInt(doc["sleepMinDist"], DEFAULT_SLEEP_MIN_DIST_CM), 0, 600);
    if (!doc["sleepMaxDist"].isNull())   settings.sleepMaxDistCm    = (uint16_t)constrain(cmdJsonInt(doc["sleepMaxDist"], DEFAULT_SLEEP_MAX_DIST_CM), 0, 600);
    if (settings.sleepMaxDistCm > 0 && settings.sleepMinDistCm > settings.sleepMaxDistCm) {
      settings.sleepMinDistCm = 0;
    }
    if (!doc["sleepMoveMax"].isNull())   settings.sleepMoveEngMax   = (uint8_t)constrain(cmdJsonInt(doc["sleepMoveMax"], DEFAULT_SLEEP_MOVE_ENG_MAX), 1, 100);
    if (!doc["sleepMaxLampBr"].isNull()) settings.sleepMaxLampBr    = (uint8_t)constrain(cmdJsonInt(doc["sleepMaxLampBr"], DEFAULT_SLEEP_MAX_LAMP_BR), 0, 100);
    if (!doc["sleepMinDur"].isNull())    settings.sleepMinDurMin    = (uint16_t)constrain(cmdJsonInt(doc["sleepMinDur"], DEFAULT_SLEEP_MIN_DUR_MIN), 15, 180);
    if (!doc["sleepDayNap"].isNull())    settings.sleepAllowDayNap  = cmdJsonBool(doc["sleepDayNap"], true);
    if (!doc["luxLampAuto"].isNull())    settings.luxLampAuto       = cmdJsonBool(doc["luxLampAuto"], DEFAULT_LUX_LAMP_AUTO);
    if (!doc["luxFftAuto"].isNull())     settings.luxFftAuto        = cmdJsonBool(doc["luxFftAuto"], DEFAULT_LUX_FFT_AUTO);
    if (!doc["luxSleepAssist"].isNull()) settings.luxSleepAssist    = cmdJsonBool(doc["luxSleepAssist"], DEFAULT_LUX_SLEEP_ASSIST);
    if (!doc["luxDarkTh"].isNull())      settings.luxDarkTh         = (uint16_t)constrain(cmdJsonInt(doc["luxDarkTh"], DEFAULT_LUX_DARK_TH), 1, 500);
    if (!doc["luxBrightTh"].isNull())    settings.luxBrightTh       = (uint16_t)constrain(cmdJsonInt(doc["luxBrightTh"], DEFAULT_LUX_BRIGHT_TH), 10, 2000);
    if (settings.luxBrightTh < settings.luxDarkTh + 10) settings.luxBrightTh = settings.luxDarkTh + 10;
    if (!doc["luxSleepBrightVeto"].isNull()) settings.luxSleepBrightVeto = (uint16_t)constrain(cmdJsonInt(doc["luxSleepBrightVeto"], DEFAULT_LUX_SLEEP_BRIGHT_VETO), 20, 2000);
    uint16_t prevLampK10 = settings.luxLampK10;
    bool lampKPatched = false;
    if (!doc["luxLampK10"].isNull()) {
      settings.luxLampK10 = (uint16_t)constrain(cmdJsonInt(doc["luxLampK10"], DEFAULT_LUX_LAMP_K10), 0, 60000);
      lampKPatched = true;
    } else if (!doc["luxLampK"].isNull()) {
      float kv = doc["luxLampK"].is<const char*>() ? atof(doc["luxLampK"].as<const char*>()) : doc["luxLampK"].as<float>();
      settings.luxLampK10 = (uint16_t)constrain((int)lroundf(max(0.0f, kv) * 10.0f), 0, 60000);
      lampKPatched = true;
    }
    if (lampKPatched) {
      if (settings.luxLampK10 == 0) {
        settings.luxLampK25_10 = 0;
        settings.luxLampK50_10 = 0;
        settings.luxLampK75_10 = 0;
      } else if (prevLampK10 > 0 && settings.luxLampK10 != prevLampK10 &&
                 (settings.luxLampK25_10 > 0 || settings.luxLampK50_10 > 0 || settings.luxLampK75_10 > 0)) {
        float sc = (float)settings.luxLampK10 / (float)prevLampK10;
        settings.luxLampK25_10 = (uint16_t)constrain((int)lroundf((float)settings.luxLampK25_10 * sc), 0, 60000);
        settings.luxLampK50_10 = (uint16_t)constrain((int)lroundf((float)settings.luxLampK50_10 * sc), 0, 60000);
        settings.luxLampK75_10 = (uint16_t)constrain((int)lroundf((float)settings.luxLampK75_10 * sc), 0, 60000);
      }
    }
    if (!doc["luxLampK25_10"].isNull()) settings.luxLampK25_10 = (uint16_t)constrain(cmdJsonInt(doc["luxLampK25_10"], 0), 0, 60000);
    if (!doc["luxLampK50_10"].isNull()) settings.luxLampK50_10 = (uint16_t)constrain(cmdJsonInt(doc["luxLampK50_10"], 0), 0, 60000);
    if (!doc["luxLampK75_10"].isNull()) settings.luxLampK75_10 = (uint16_t)constrain(cmdJsonInt(doc["luxLampK75_10"], 0), 0, 60000);
    if (!doc["luxFftK10"].isNull())      settings.luxFftK10         = (uint16_t)constrain(cmdJsonInt(doc["luxFftK10"], DEFAULT_LUX_FFT_K10), 0, 60000);
    else if (!doc["luxFftK"].isNull()) {
      float kv = doc["luxFftK"].is<const char*>() ? atof(doc["luxFftK"].as<const char*>()) : doc["luxFftK"].as<float>();
      settings.luxFftK10 = (uint16_t)constrain((int)lroundf(max(0.0f, kv) * 10.0f), 0, 60000);
    }
    bool learnReset = false;
    if (doc["luxLampCurve"].is<const char*>()) {
      uint16_t prevLx[LUX_CURVE_MAX_POINTS];
      uint8_t prevLCnt = settings.luxLampCurveCnt;
      memcpy(prevLx, settings.luxLampCurveLux, sizeof(prevLx));
      if (parseLuxCurveString(doc["luxLampCurve"].as<const char*>(), settings.luxLampCurveLux, settings.luxLampCurvePct, settings.luxLampCurveCnt)) {
        int lEnd = constrain((int)settings.luxLampCurveCnt, 2, LUX_CURVE_MAX_POINTS) - 1;
        if (doc["luxBrightTh"].isNull() && settings.luxLampCurvePct[lEnd] == 0) {
          settings.luxBrightTh = (uint16_t)constrain((int)settings.luxLampCurveLux[lEnd], (int)settings.luxDarkTh + 10, 2000);
        }
        if (prevLCnt != settings.luxLampCurveCnt || memcmp(prevLx, settings.luxLampCurveLux, prevLCnt * sizeof(uint16_t)) != 0) {
          memset(luxLearn.day.lamp, 0, sizeof(luxLearn.day.lamp));
          memset(luxLearn.day.lampGaps, 0, sizeof(luxLearn.day.lampGaps));
          learnReset = true;
        }
      }
    }
    if (doc["luxFftCurve"].is<const char*>()) {
      uint16_t prevFx[LUX_CURVE_MAX_POINTS];
      uint8_t prevFCnt = settings.luxFftCurveCnt;
      memcpy(prevFx, settings.luxFftCurveLux, sizeof(prevFx));
      if (parseLuxCurveString(doc["luxFftCurve"].as<const char*>(), settings.luxFftCurveLux, settings.luxFftCurvePct, settings.luxFftCurveCnt)) {
        if (prevFCnt != settings.luxFftCurveCnt || memcmp(prevFx, settings.luxFftCurveLux, prevFCnt * sizeof(uint16_t)) != 0) {
          memset(luxLearn.day.fft, 0, sizeof(luxLearn.day.fft));
          memset(luxLearn.day.fftGaps, 0, sizeof(luxLearn.day.fftGaps));
          learnReset = true;
        }
      }
    }
    if (doc["luxLampNightCurve"].is<const char*>()) {
      uint16_t prevLnx[LUX_CURVE_MAX_POINTS];
      uint8_t prevLNCnt = settings.luxLampNightCurveCnt;
      memcpy(prevLnx, settings.luxLampNightCurveLux, sizeof(prevLnx));
      if (parseLuxCurveString(doc["luxLampNightCurve"].as<const char*>(), settings.luxLampNightCurveLux, settings.luxLampNightCurvePct, settings.luxLampNightCurveCnt)) {
        if (prevLNCnt != settings.luxLampNightCurveCnt || memcmp(prevLnx, settings.luxLampNightCurveLux, prevLNCnt * sizeof(uint16_t)) != 0) {
          memset(luxLearn.night.lamp, 0, sizeof(luxLearn.night.lamp));
          memset(luxLearn.night.lampGaps, 0, sizeof(luxLearn.night.lampGaps));
          learnReset = true;
        }
      }
    }
    if (doc["luxFftNightCurve"].is<const char*>()) {
      uint16_t prevFnx[LUX_CURVE_MAX_POINTS];
      uint8_t prevFNCnt = settings.luxFftNightCurveCnt;
      memcpy(prevFnx, settings.luxFftNightCurveLux, sizeof(prevFnx));
      if (parseLuxCurveString(doc["luxFftNightCurve"].as<const char*>(), settings.luxFftNightCurveLux, settings.luxFftNightCurvePct, settings.luxFftNightCurveCnt)) {
        if (prevFNCnt != settings.luxFftNightCurveCnt || memcmp(prevFnx, settings.luxFftNightCurveLux, prevFNCnt * sizeof(uint16_t)) != 0) {
          memset(luxLearn.night.fft, 0, sizeof(luxLearn.night.fft));
          memset(luxLearn.night.fftGaps, 0, sizeof(luxLearn.night.fftGaps));
          learnReset = true;
        }
      }
    }
    if (learnReset) saveLuxLearnToNVS();
    if (!doc["luxLearnMode"].isNull()) {
      settings.luxLearnMode = (uint8_t)constrain(cmdJsonInt(doc["luxLearnMode"], DEFAULT_LUX_LEARN_MODE), 0, 2);
    }
    if (!doc["luxLearnDwellSec"].isNull()) {
      settings.luxLearnDwellSec = (uint16_t)constrain(cmdJsonInt(doc["luxLearnDwellSec"], DEFAULT_LUX_LEARN_DWELL_SEC), 15, 600);
    }
    if (!doc["luxCrossfadeMin"].isNull()) {
      settings.luxCrossfadeMin = (uint8_t)constrain(cmdJsonInt(doc["luxCrossfadeMin"], DEFAULT_LUX_CROSSFADE_MIN), 0, 60);
    }
    if (!doc["luxRespSpeed"].isNull()) {
      settings.luxRespSpeed = (uint8_t)constrain(cmdJsonInt(doc["luxRespSpeed"], DEFAULT_LUX_RESP_SPEED), 0, 2);
    }
    if (!doc["luxFftUseAmbLux"].isNull()) {
      settings.luxFftUseAmbLux = cmdJsonBool(doc["luxFftUseAmbLux"], DEFAULT_LUX_FFT_USE_AMB_LUX);
    }
  }

  saveSettingsToNVS();
  sendFftConfigSyncPacket(true);
  sendFftCommand(CMD_SYNC_HEARTBEAT);
  if (!screenBlanked) {
    setBacklight(screenDimmed ? settings.lcdBrightDimmed : settings.lcdBrightActive);
  }
  settingsDirtyRedraw = true;
  resetDashboardCache();
  webStatusDirty = true;
  fbStatusDirty.store(true);
}


void cmdApplySlotsPatch(JsonVariantConst doc) {
  fbNoteActiveWindow();
  const char* keys[5] = {"s0", "s1", "s2", "s3", "s4"};
  for (int i = 0; i < 5; i++) {
    if (!doc[keys[i]].isNull()) {
      int v = cmdJsonInt(doc[keys[i]], 0);
      if (v == 32) v = ACT_ID_FFT_THEME_7;
      if (v >= 1 && v <= ACT_ID_TOGGLE_HEALTH) dashboardSlots[i] = (uint8_t)v;
    }
  }
  saveButtonSlotsToNVS();
  resetDashboardCache();
  webStatusDirty = true;
  fbStatusDirty.store(true);
}


bool cmdApplyIrAction(const char* opRaw, int idx, const char* hexStr) {
  fbNoteActiveWindow();
  String op = opRaw ? String(opRaw) : String("");
  bool ok = true;
  if (op == "learn" && idx >= 0 && idx < TOTAL_IR_KEYS) {
    webIrLearnIndex = (webIrLearnIndex == idx) ? -1 : idx;
  } else if (op == "set" && idx >= 0 && idx < TOTAL_IR_KEYS && hexStr && hexStr[0] != '\0') {
    irKeys[idx].code = (uint32_t)strtoul(hexStr, nullptr, 16);
    irHasUnsavedChanges = true;
    editorTabDirtyRedraw = true;
  } else if (op == "clear" && idx >= 0 && idx < TOTAL_IR_KEYS) {
    irKeys[idx].code = 0;
    irHasUnsavedChanges = true;
    editorTabDirtyRedraw = true;
  } else if (op == "test" && idx >= 0 && idx < TOTAL_IR_KEYS) {
    executeAction(irKeys[idx].actionId);
    resetDashboardCache();
  } else if (op == "save") {
    saveIrKeysToNVS();
    irHasUnsavedChanges = false;
    webIrLearnIndex = -1;
    editorTabDirtyRedraw = true;
  } else if (op == "reset") {
    resetIrKeysToDefault();
    irHasUnsavedChanges = true;
    webIrLearnIndex = -1;
    editorTabDirtyRedraw = true;
  } else {
    ok = false;
  }
  if (ok) {
    firebaseIrDirtyFlag = true;
    webStatusDirty = true;
    fbStatusDirty.store(true);
  }
  return ok;
}


void cmdApplyLogsClear(const char* scopeRaw) {
  fbNoteActiveWindow();
  const char* scope = (scopeRaw && scopeRaw[0] != '\0') ? scopeRaw : "raw";
  bool clearedRaw = false;
  if (sdCardMounted) {
    if (strcmp(scope, "sessions") == 0) {
      if (SD_MMC.exists("/logs/sleep_sessions.csv")) SD_MMC.remove("/logs/sleep_sessions.csv");
    } else if (strcmp(scope, "all") == 0) {
      if (SD_MMC.exists("/logs/sleep.csv")) SD_MMC.remove("/logs/sleep.csv");
      if (SD_MMC.exists("/logs/sleep_prev.csv")) SD_MMC.remove("/logs/sleep_prev.csv");
      if (SD_MMC.exists("/logs/sleep_sessions.csv")) SD_MMC.remove("/logs/sleep_sessions.csv");
      clearedRaw = true;
    } else {
      if (SD_MMC.exists("/logs/sleep.csv")) SD_MMC.remove("/logs/sleep.csv");
      if (SD_MMC.exists("/logs/sleep_prev.csv")) SD_MMC.remove("/logs/sleep_prev.csv");
      clearedRaw = true;
    }
  } else if (strcmp(scope, "sessions") != 0) {
    clearedRaw = true;
  }
  if (clearedRaw) {
    fbClearDailyLogsFlag = true;
    fbDailyResetLocalState = true;
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      if (fbOutDailyLogBuf) { free(fbOutDailyLogBuf); fbOutDailyLogBuf = nullptr; }
      fbOutDailyLogLen = 0;
      fbOutDailyLogDate[0] = '\0';
      fbDeleteDailyLogDate[0] = '\0';
      fbDirtyDailyLog = false;
      fbExistingDailyCount = 0;
      xSemaphoreGive(fbMutex);
    }
  }
  firebaseLogsDirtyFlag = true;
  fbStatusDirty.store(true);
}


bool saveLocationConfigToSD(const String& lat, const String& lon, const String& rawLocName) {
  if (!parseValidLatLon(lat, lon)) return false;

  String cleanName = sanitizeWeatherLocName(rawLocName);
  if (cleanName.length() == 0) {
    if (lat == WEATHER_LAT && lon == WEATHER_LON) {
      cleanName = WEATHER_LOC_NAME;
    } else {
      cleanName = String("Ở nhà (") + lat.substring(0, min(7, (int)lat.length())) + ")";
    }
  }

  String ssidCopy = ssid;
  String passCopy = pass;
  if (!netCfgMutex) {
    netCfg.weatherLat = lat;
    netCfg.weatherLon = lon;
    netCfg.weatherName = cleanName;
    netCfg.hasNvsWeatherLoc = true;
    ssidCopy = netCfg.wifiSsid;
    passCopy = netCfg.wifiPass;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(200)) == pdTRUE) {
    netCfg.weatherLat = lat;
    netCfg.weatherLon = lon;
    netCfg.weatherName = cleanName;
    netCfg.hasNvsWeatherLoc = true;
    ssidCopy = netCfg.wifiSsid;
    passCopy = netCfg.wifiPass;
    xSemaphoreGive(netCfgMutex);
  } else {
    return false;
  }

  saveWeatherLocToNVS(lat, lon, cleanName);

  if (sdCardMounted) {
    File wf = SD_MMC.open("/config.txt", FILE_WRITE);
    if (wf) {
      wf.println("# Cau hinh WiFi va Toa do Thoi tiet Open-Meteo");
      wf.printf("ssid=%s\n", ssidCopy.c_str());
      wf.printf("pass=%s\n", passCopy.c_str());
      wf.printf("lat=%s\n", lat.c_str());
      wf.printf("lon=%s\n", lon.c_str());
      wf.printf("locName=%s\n", cleanName.c_str());
      wf.close();
    }
  }
  weatherForceRefresh = true;
  weatherRefreshingBadge = true;
  weatherTabDirtyRedraw = true;
  webStatusDirty = true;
  fbStatusDirty.store(true);
  resetDashboardCache();
  return true;
}

