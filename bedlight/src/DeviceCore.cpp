#include "DeviceCore.h"
#include "DisplayDriver.h"
#include "Device.h"

void loadIrCodesFromPrefsSafely() {
  size_t storedLen = prefs.getBytesLength("irCodes");
  if (storedLen == TOTAL_IR_KEYS * sizeof(uint32_t)) {
    uint32_t loadedIrCodes[TOTAL_IR_KEYS] = {0};
    if (prefs.getBytes("irCodes", loadedIrCodes, sizeof(loadedIrCodes)) == sizeof(loadedIrCodes)) {
      for (int i = 0; i < TOTAL_IR_KEYS; i++) irKeys[i].code = loadedIrCodes[i];
      Serial.printf("[NVS] Da tai bang ma %d phim Remote IR tu Flash!\n", TOTAL_IR_KEYS);
    }
  } else if (storedLen == 29 * sizeof(uint32_t)) {
    uint32_t oldCodes[29] = {0};
    if (prefs.getBytes("irCodes", oldCodes, sizeof(oldCodes)) == sizeof(oldCodes)) {
      for (int i = 0; i < 12; i++) irKeys[i].code = oldCodes[i];
      irKeys[12].code = 0;
      for (int i = 12; i < 29; i++) irKeys[i + 1].code = oldCodes[i];
      Serial.println("[NVS] Da migrate bang ma 29 -> 30 phim Remote IR!");
    }
  } else if (storedLen == 27 * sizeof(uint32_t)) {
    uint32_t oldCodes[27] = {0};
    if (prefs.getBytes("irCodes", oldCodes, sizeof(oldCodes)) == sizeof(oldCodes)) {
      for (int i = 0; i < 12; i++) irKeys[i].code = oldCodes[i];
      irKeys[12].code = 0;
      for (int i = 12; i < 27; i++) irKeys[i + 1].code = oldCodes[i];
      for (int i = 28; i < TOTAL_IR_KEYS; i++) irKeys[i].code = 0;
      Serial.println("[NVS] Da migrate bang ma 27 -> 30 phim Remote IR!");
    }
  } else if (storedLen == 25 * sizeof(uint32_t)) {
    uint32_t oldCodes[25] = {0};
    if (prefs.getBytes("irCodes", oldCodes, sizeof(oldCodes)) == sizeof(oldCodes)) {
      for (int i = 0; i < 10; i++) irKeys[i].code = oldCodes[i];
      irKeys[10].code = 0;
      irKeys[11].code = 0;
      irKeys[12].code = 0;
      for (int i = 10; i < 25; i++) irKeys[i + 3].code = oldCodes[i];
      for (int i = 28; i < TOTAL_IR_KEYS; i++) irKeys[i].code = 0;
      Serial.println("[NVS] Da migrate bang ma 25 -> 30 phim Remote IR!");
    }
  } else if (storedLen == 24 * sizeof(uint32_t)) {
    uint32_t oldCodes[24] = {0};
    if (prefs.getBytes("irCodes", oldCodes, sizeof(oldCodes)) == sizeof(oldCodes)) {
      for (int i = 0; i < 9; i++) irKeys[i].code = oldCodes[i];
      irKeys[9].code = 0;
      irKeys[10].code = 0;
      irKeys[11].code = 0;
      irKeys[12].code = 0;
      for (int i = 9; i < 24; i++) irKeys[i + 4].code = oldCodes[i];
      for (int i = 28; i < TOTAL_IR_KEYS; i++) irKeys[i].code = 0;
      Serial.println("[NVS] Da migrate bang ma 24 -> 30 phim Remote IR!");
    }
  }
}


void loadSettingsFromNVS() {
  prefs.begin("bedlight_cfg", false);
  bedBootCount = prefs.getULong("boots", 0) + 1;
  prefs.putULong("boots", bedBootCount);
  settings.radarMaxDistCm   = (uint16_t)constrain((int)prefs.getUShort("maxDist", DEFAULT_RADAR_MAX_DIST_CM), 0, 1000);
  settings.radarOffDelaySec = (uint16_t)constrain((int)prefs.getUShort("offDelay", DEFAULT_RADAR_OFF_DELAY_SEC), 0, 3600);
  settings.nightModeBr      = prefs.getUChar("nightBr", DEFAULT_NIGHT_MODE_BR);
  settings.fftUnlockLvl     = prefs.getUChar("fftUnl", 0);
  settings.fftMaxMa         = prefs.getUShort("fftMxMa", DEFAULT_FFT_MAX_MA);
  settings.fftDayBr         = prefs.getUChar("fftHwDay", DEFAULT_FFT_DAY_BR);
  settings.fftEveBr         = prefs.getUChar("fftHwEve", DEFAULT_FFT_EVE_BR);
  settings.fftNightBr       = prefs.getUChar("fftHwNig", DEFAULT_FFT_NIGHT_BR);
  sanitizeFftPower(settings);
  settings.eveningHour      = (uint8_t)constrain((int)prefs.getUChar("eveHour", DEFAULT_GIO_BAT_DEN_TOI), 0, 23);
  settings.nightHour        = (uint8_t)constrain((int)prefs.getUChar("nigHour", DEFAULT_GIO_BAT_DEN_NGU), 0, 23);
  settings.curfewHour       = (uint8_t)constrain((int)prefs.getUChar("curHour", DEFAULT_GIO_TAT_HET), 0, 23);
  settings.wakeHour         = (uint8_t)constrain((int)prefs.getUChar("wakHour", DEFAULT_GIO_THUC_DAY), 0, 23);
  settings.eveningMin       = (uint8_t)constrain((int)prefs.getUChar("eveMin", 0), 0, 59);
  settings.nightMin         = (uint8_t)constrain((int)prefs.getUChar("nigMin", 0), 0, 59);
  settings.curfewMin        = (uint8_t)constrain((int)prefs.getUChar("curMin", 0), 0, 59);
  settings.wakeMin          = (uint8_t)constrain((int)prefs.getUChar("wakMin", 0), 0, 59);
  settings.lcdBrightActive  = prefs.getUChar("lcdBrAct", LCD_BRIGHT_ACTIVE);
  settings.lcdBrightDimmed  = prefs.getUChar("lcdBrDim", LCD_BRIGHT_DIMMED);
  settings.lcdDimTimeoutSec = (uint16_t)constrain((int)prefs.getUShort("lcdDimS", (LCD_DIM_TIMEOUT_MS / 1000UL)), 0, 3600);
  settings.fanClimateAuto    = prefs.getBool("fanCliEn", DEFAULT_FAN_CLIMATE_AUTO);
  settings.fanTempOnX10      = (uint16_t)constrain((int)prefs.getUShort("fanTOn", DEFAULT_FAN_TEMP_ON_X10), 200, 380);
  settings.fanCo2OnPpm       = (uint16_t)constrain((int)prefs.getUShort("fanCOn", DEFAULT_FAN_CO2_ON_PPM), 600, 2500);
  settings.fanAllowDeepSleep = prefs.getBool("fanSlpEn", DEFAULT_FAN_ALLOW_DEEP_SLEEP);
  settings.sleepMinDistCm    = (uint16_t)constrain((int)prefs.getUShort("slpMinD", DEFAULT_SLEEP_MIN_DIST_CM), 0, 600);
  settings.sleepMaxDistCm    = (uint16_t)constrain((int)prefs.getUShort("slpMaxD", DEFAULT_SLEEP_MAX_DIST_CM), 0, 600);
  if (settings.sleepMaxDistCm > 0 && settings.sleepMinDistCm > settings.sleepMaxDistCm) {
    settings.sleepMinDistCm = 0;
  }
  settings.sleepMoveEngMax   = (uint8_t)constrain((int)prefs.getUChar("slpMvMax", DEFAULT_SLEEP_MOVE_ENG_MAX), 1, 100);
  settings.sleepMaxLampBr    = (uint8_t)constrain((int)prefs.getUChar("slpLmpMx", DEFAULT_SLEEP_MAX_LAMP_BR), 0, 100);
  settings.sleepMinDurMin    = (uint16_t)constrain((int)prefs.getUShort("slpMinM", DEFAULT_SLEEP_MIN_DUR_MIN), 15, 180);
  settings.sleepAllowDayNap  = prefs.getBool("slpNapEn", DEFAULT_SLEEP_ALLOW_DAY_NAP);
  settings.luxLampAuto       = prefs.getBool("luxLmpEn", DEFAULT_LUX_LAMP_AUTO);
  settings.luxFftAuto        = prefs.getBool("luxFftEn", DEFAULT_LUX_FFT_AUTO);
  settings.luxSleepAssist    = prefs.getBool("luxSlpEn", DEFAULT_LUX_SLEEP_ASSIST);
  settings.luxDarkTh         = (uint16_t)constrain((int)prefs.getUShort("luxDark", DEFAULT_LUX_DARK_TH), 1, 500);
  settings.luxBrightTh       = (uint16_t)constrain((int)prefs.getUShort("luxBrt", DEFAULT_LUX_BRIGHT_TH), 10, 2000);
  if (settings.luxBrightTh < settings.luxDarkTh + 10) settings.luxBrightTh = settings.luxDarkTh + 10;
  settings.luxSleepBrightVeto = (uint16_t)constrain((int)prefs.getUShort("luxSlpBr", DEFAULT_LUX_SLEEP_BRIGHT_VETO), 20, 2000);
  settings.luxLampK10        = (uint16_t)constrain((int)prefs.getUShort("luxKLmp", DEFAULT_LUX_LAMP_K10), 0, 60000);
  settings.luxLampK25_10     = (uint16_t)constrain((int)prefs.getUShort("luxKL25", 0), 0, 60000);
  settings.luxLampK50_10     = (uint16_t)constrain((int)prefs.getUShort("luxKL50", 0), 0, 60000);
  settings.luxLampK75_10     = (uint16_t)constrain((int)prefs.getUShort("luxKL75", 0), 0, 60000);
  settings.luxFftK10         = (uint16_t)constrain((int)prefs.getUShort("luxKFft", DEFAULT_LUX_FFT_K10), 0, 60000);
  settings.luxLampCurveCnt      = (uint8_t)constrain((int)prefs.getUChar("luxLCn", LUX_CURVE_POINTS), 2, LUX_CURVE_MAX_POINTS);
  settings.luxFftCurveCnt       = (uint8_t)constrain((int)prefs.getUChar("luxFCn", LUX_CURVE_POINTS), 2, LUX_CURVE_MAX_POINTS);
  settings.luxLampNightCurveCnt = (uint8_t)constrain((int)prefs.getUChar("luxLNCn", LUX_CURVE_POINTS), 2, LUX_CURVE_MAX_POINTS);
  settings.luxFftNightCurveCnt  = (uint8_t)constrain((int)prefs.getUChar("luxFNCn", LUX_CURVE_POINTS), 2, LUX_CURVE_MAX_POINTS);
  {
    size_t lcxLen = prefs.getBytesLength("luxLCx");
    if (lcxLen == (LUX_CURVE_POINTS * sizeof(uint16_t)) || lcxLen == sizeof(settings.luxLampCurveLux)) {
      prefs.getBytes("luxLCx", settings.luxLampCurveLux, lcxLen);
    }
    size_t lcyLen = prefs.getBytesLength("luxLCy");
    if (lcyLen == LUX_CURVE_POINTS || lcyLen == sizeof(settings.luxLampCurvePct)) {
      prefs.getBytes("luxLCy", settings.luxLampCurvePct, lcyLen);
    }
    size_t fcxLen = prefs.getBytesLength("luxFCx");
    if (fcxLen == (LUX_CURVE_POINTS * sizeof(uint16_t)) || fcxLen == sizeof(settings.luxFftCurveLux)) {
      prefs.getBytes("luxFCx", settings.luxFftCurveLux, fcxLen);
    }
    size_t fcyLen = prefs.getBytesLength("luxFCy");
    if (fcyLen == LUX_CURVE_POINTS || fcyLen == sizeof(settings.luxFftCurvePct)) {
      prefs.getBytes("luxFCy", settings.luxFftCurvePct, fcyLen);
    }
    size_t lncxLen = prefs.getBytesLength("luxLNCx");
    if (lncxLen == (LUX_CURVE_POINTS * sizeof(uint16_t)) || lncxLen == sizeof(settings.luxLampNightCurveLux)) {
      prefs.getBytes("luxLNCx", settings.luxLampNightCurveLux, lncxLen);
    }
    size_t lncyLen = prefs.getBytesLength("luxLNCy");
    if (lncyLen == LUX_CURVE_POINTS || lncyLen == sizeof(settings.luxLampNightCurvePct)) {
      prefs.getBytes("luxLNCy", settings.luxLampNightCurvePct, lncyLen);
    }
    size_t fncxLen = prefs.getBytesLength("luxFNCx");
    if (fncxLen == (LUX_CURVE_POINTS * sizeof(uint16_t)) || fncxLen == sizeof(settings.luxFftNightCurveLux)) {
      prefs.getBytes("luxFNCx", settings.luxFftNightCurveLux, fncxLen);
    }
    size_t fncyLen = prefs.getBytesLength("luxFNCy");
    if (fncyLen == LUX_CURVE_POINTS || fncyLen == sizeof(settings.luxFftNightCurvePct)) {
      prefs.getBytes("luxFNCy", settings.luxFftNightCurvePct, fncyLen);
    }
  }
  sanitizeLuxCurve(settings.luxLampCurveLux, settings.luxLampCurvePct, settings.luxLampCurveCnt);
  sanitizeLuxCurve(settings.luxFftCurveLux, settings.luxFftCurvePct, settings.luxFftCurveCnt);
  sanitizeLuxCurve(settings.luxLampNightCurveLux, settings.luxLampNightCurvePct, settings.luxLampNightCurveCnt);
  sanitizeLuxCurve(settings.luxFftNightCurveLux, settings.luxFftNightCurvePct, settings.luxFftNightCurveCnt);
  settings.luxLearnMode     = (uint8_t)constrain((int)prefs.getUChar("luxLrnMd", DEFAULT_LUX_LEARN_MODE), 0, 2);
  settings.luxLearnDwellSec = (uint16_t)constrain((int)prefs.getUShort("luxLDwl", DEFAULT_LUX_LEARN_DWELL_SEC), 15, 600);
  settings.luxCrossfadeMin  = (uint8_t)constrain((int)prefs.getUChar("luxXfad", DEFAULT_LUX_CROSSFADE_MIN), 0, 60);
  settings.luxRespSpeed     = (uint8_t)constrain((int)prefs.getUChar("luxSpd", DEFAULT_LUX_RESP_SPEED), 0, 2);
  settings.luxFftUseAmbLux  = prefs.getBool("luxFAmb", DEFAULT_LUX_FFT_USE_AMB_LUX);
  autoModeEnabled           = prefs.getBool("autoEn", true);
  fftAutoEnabled            = prefs.getBool("fftAutoEn", true);
  bedSavedWifiChannel       = prefs.getUChar("wfCh", 0);
  fftPowerMode              = fftAutoEnabled ? PWR_AUTO_SYNC : PWR_OFF;
  fftManualOverride         = false;
  fftManualSleep            = false;
  lampHoldEmpty             = false;
  fanHoldEmpty              = false;
  fftHoldEmpty              = false;

  uint8_t loadedSlots[5] = {0};
  if (prefs.getBytes("btnSlots", loadedSlots, 5) == 5) {
    bool valid = true;
    for (int i = 0; i < 5; i++) {
      if (loadedSlots[i] == 32) loadedSlots[i] = ACT_ID_FFT_THEME_7;
      if (loadedSlots[i] == 0 || loadedSlots[i] > ACT_ID_TOGGLE_HEALTH) { valid = false; break; }
    }
    if (valid) memcpy(dashboardSlots, loadedSlots, 5);
  }

  String nvsLat = prefs.getString("wxLat", "");
  String nvsLon = prefs.getString("wxLon", "");
  String nvsName = prefs.getString("wxName", "");
  nvsLat.trim();
  nvsLon.trim();
  if (nvsLat.length() > 0 && nvsLon.length() > 0) {
    netCfg.weatherLat = nvsLat;
    netCfg.weatherLon = nvsLon;
    netCfg.hasNvsWeatherLoc = true;
    String cleanName = sanitizeWeatherLocName(nvsName);
    if (cleanName.length() > 0) netCfg.weatherName = cleanName;
  }

  loadIrCodesFromPrefsSafely();
  prefs.end();
  loadLuxLearnFromNVS();

  Serial.printf("[NVS] Da tai cau hinh: MaxDist=%ucm, OffDelay=%us, NightBr=%u, FftBr=%u/%u/%u, AutoDen=%d, AutoFFT=%d, Toi=%02u:%02u, Dem=%02u:%02u, Tat=%02u:%02u, Day=%02u:%02u\n",
                settings.radarMaxDistCm, settings.radarOffDelaySec, settings.nightModeBr,
                settings.fftDayBr, settings.fftEveBr, settings.fftNightBr,
                autoModeEnabled ? 1 : 0, fftAutoEnabled ? 1 : 0,
                settings.eveningHour, settings.eveningMin,
                settings.nightHour, settings.nightMin,
                settings.curfewHour, settings.curfewMin,
                settings.wakeHour, settings.wakeMin);
}


void saveAutoModeToNVS() {
  prefs.begin("bedlight_cfg", false);
  prefs.putBool("autoEn", autoModeEnabled);
  prefs.putBool("fftAutoEn", fftAutoEnabled);
  prefs.end();
}


void saveWeatherLocToNVS(const String& lat, const String& lon, const String& locName) {
  prefs.begin("bedlight_cfg", false);
  prefs.putString("wxLat", lat);
  prefs.putString("wxLon", lon);
  prefs.putString("wxName", locName);
  prefs.end();
  Serial.printf("[NVS] Da luu toa do Nha: %s (%s, %s)\n", locName.c_str(), lat.c_str(), lon.c_str());
}


void saveBedWifiChannelIfChanged(uint8_t ch) {
  if (ch < 1 || ch > 13 || ch == bedSavedWifiChannel) return;
  bedSavedWifiChannel = ch;
  prefs.begin("bedlight_cfg", false);
  prefs.putUChar("wfCh", ch);
  prefs.end();
}


void saveSettingsToNVS() {
  prefs.begin("bedlight_cfg", false);
  prefs.putUShort("maxDist", settings.radarMaxDistCm);
  prefs.putUShort("offDelay", settings.radarOffDelaySec);
  prefs.putUChar("nightBr", settings.nightModeBr);
  prefs.putUChar("fftHwDay", settings.fftDayBr);
  prefs.putUChar("fftHwEve", settings.fftEveBr);
  prefs.putUChar("fftHwNig", settings.fftNightBr);
  prefs.putUChar("fftUnl", settings.fftUnlockLvl);
  prefs.putUShort("fftMxMa", settings.fftMaxMa);
  prefs.putUChar("eveHour", settings.eveningHour);
  prefs.putUChar("nigHour", settings.nightHour);
  prefs.putUChar("curHour", settings.curfewHour);
  prefs.putUChar("wakHour", settings.wakeHour);
  prefs.putUChar("eveMin", settings.eveningMin);
  prefs.putUChar("nigMin", settings.nightMin);
  prefs.putUChar("curMin", settings.curfewMin);
  prefs.putUChar("wakMin", settings.wakeMin);
  prefs.putUChar("lcdBrAct", settings.lcdBrightActive);
  prefs.putUChar("lcdBrDim", settings.lcdBrightDimmed);
  prefs.putUShort("lcdDimS", settings.lcdDimTimeoutSec);
  prefs.putBool("fanCliEn", settings.fanClimateAuto);
  prefs.putUShort("fanTOn", settings.fanTempOnX10);
  prefs.putUShort("fanCOn", settings.fanCo2OnPpm);
  prefs.putBool("fanSlpEn", settings.fanAllowDeepSleep);
  prefs.putUShort("slpMinD", settings.sleepMinDistCm);
  prefs.putUShort("slpMaxD", settings.sleepMaxDistCm);
  prefs.putUChar("slpMvMax", settings.sleepMoveEngMax);
  prefs.putUChar("slpLmpMx", settings.sleepMaxLampBr);
  prefs.putUShort("slpMinM", settings.sleepMinDurMin);
  prefs.putBool("slpNapEn", settings.sleepAllowDayNap);
  prefs.putBool("luxLmpEn", settings.luxLampAuto);
  prefs.putBool("luxFftEn", settings.luxFftAuto);
  prefs.putBool("luxSlpEn", settings.luxSleepAssist);
  prefs.putUShort("luxDark", settings.luxDarkTh);
  prefs.putUShort("luxBrt", settings.luxBrightTh);
  prefs.putUShort("luxSlpBr", settings.luxSleepBrightVeto);
  prefs.putUShort("luxKLmp", settings.luxLampK10);
  prefs.putUShort("luxKL25", settings.luxLampK25_10);
  prefs.putUShort("luxKL50", settings.luxLampK50_10);
  prefs.putUShort("luxKL75", settings.luxLampK75_10);
  prefs.putUShort("luxKFft", settings.luxFftK10);
  sanitizeLuxCurve(settings.luxLampCurveLux, settings.luxLampCurvePct, settings.luxLampCurveCnt);
  sanitizeLuxCurve(settings.luxFftCurveLux, settings.luxFftCurvePct, settings.luxFftCurveCnt);
  sanitizeLuxCurve(settings.luxLampNightCurveLux, settings.luxLampNightCurvePct, settings.luxLampNightCurveCnt);
  sanitizeLuxCurve(settings.luxFftNightCurveLux, settings.luxFftNightCurvePct, settings.luxFftNightCurveCnt);
  prefs.putUChar("luxLCn", settings.luxLampCurveCnt);
  prefs.putUChar("luxFCn", settings.luxFftCurveCnt);
  prefs.putUChar("luxLNCn", settings.luxLampNightCurveCnt);
  prefs.putUChar("luxFNCn", settings.luxFftNightCurveCnt);
  prefs.putBytes("luxLCx", settings.luxLampCurveLux, sizeof(settings.luxLampCurveLux));
  prefs.putBytes("luxLCy", settings.luxLampCurvePct, sizeof(settings.luxLampCurvePct));
  prefs.putBytes("luxFCx", settings.luxFftCurveLux, sizeof(settings.luxFftCurveLux));
  prefs.putBytes("luxFCy", settings.luxFftCurvePct, sizeof(settings.luxFftCurvePct));
  prefs.putBytes("luxLNCx", settings.luxLampNightCurveLux, sizeof(settings.luxLampNightCurveLux));
  prefs.putBytes("luxLNCy", settings.luxLampNightCurvePct, sizeof(settings.luxLampNightCurvePct));
  prefs.putBytes("luxFNCx", settings.luxFftNightCurveLux, sizeof(settings.luxFftNightCurveLux));
  prefs.putBytes("luxFNCy", settings.luxFftNightCurvePct, sizeof(settings.luxFftNightCurvePct));
  prefs.putUChar("luxLrnMd", settings.luxLearnMode);
  prefs.putUShort("luxLDwl", settings.luxLearnDwellSec);
  prefs.putUChar("luxXfad", settings.luxCrossfadeMin);
  prefs.putUChar("luxSpd", settings.luxRespSpeed);
  prefs.putBool("luxFAmb", settings.luxFftUseAmbLux);
  prefs.putBytes("btnSlots", dashboardSlots, 5);
  prefs.end();
  Serial.println("[NVS] Da luu cau hinh moi vao Flash!");
}


void saveButtonSlotsToNVS() {
  prefs.begin("bedlight_cfg", false);
  prefs.putBytes("btnSlots", dashboardSlots, 5);
  prefs.end();
  Serial.println("[NVS] Da luu 5 Nut Bam Dashboard vao Flash!");
}


void saveIrKeysToNVS() {
  prefs.begin("bedlight_cfg", false);
  uint32_t codes[TOTAL_IR_KEYS];
  for (int i = 0; i < TOTAL_IR_KEYS; i++) codes[i] = irKeys[i].code;
  prefs.putBytes("irCodes", codes, sizeof(codes));
  prefs.end();
  Serial.printf("[NVS] Da luu %d ma phim Remote IR vao Flash!\n", TOTAL_IR_KEYS);
}


void resetIrKeysToDefault() {
  for (int i = 0; i < TOTAL_IR_KEYS; i++) {
    irKeys[i].code = irKeys[i].defaultCode;
  }
  Serial.println("[RAM] Da khoi phuc ma phim Remote IR ve mac dinh tren RAM (chua luu Flash)!");
}


void reloadIrKeysFromNVS() {
  prefs.begin("bedlight_cfg", true);
  loadIrCodesFromPrefsSafely();
  prefs.end();
}


void resetSettingsToDefault() {
  settings = SystemSettings();
}


void resetFftSettingsToDefault() {
  settings.fftDayBr   = DEFAULT_FFT_DAY_BR;
  settings.fftEveBr   = DEFAULT_FFT_EVE_BR;
  settings.fftNightBr = DEFAULT_FFT_NIGHT_BR;
  settings.fftUnlockLvl = 0;
  settings.fftMaxMa   = DEFAULT_FFT_MAX_MA;
  fftSpeedPercent     = 100;
  sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
  sendFftCommand(CMD_SYNC_HEARTBEAT);
}


void resetClimateSettingsToDefault() {
  settings.fanClimateAuto    = DEFAULT_FAN_CLIMATE_AUTO;
  settings.fanTempOnX10      = DEFAULT_FAN_TEMP_ON_X10;
  settings.fanCo2OnPpm       = DEFAULT_FAN_CO2_ON_PPM;
  settings.fanAllowDeepSleep = DEFAULT_FAN_ALLOW_DEEP_SLEEP;
  lastClimateFanChangeMs     = 0;
}


void resetSleepSettingsToDefault() {
  settings.sleepMinDistCm   = DEFAULT_SLEEP_MIN_DIST_CM;
  settings.sleepMaxDistCm   = DEFAULT_SLEEP_MAX_DIST_CM;
  settings.sleepMoveEngMax  = DEFAULT_SLEEP_MOVE_ENG_MAX;
  settings.sleepMaxLampBr   = DEFAULT_SLEEP_MAX_LAMP_BR;
  settings.sleepMinDurMin   = DEFAULT_SLEEP_MIN_DUR_MIN;
  settings.sleepAllowDayNap = DEFAULT_SLEEP_ALLOW_DAY_NAP;
}


void resetLuxSettingsToDefault(bool resetCal) {
  settings.luxLampAuto        = DEFAULT_LUX_LAMP_AUTO;
  settings.luxFftAuto         = DEFAULT_LUX_FFT_AUTO;
  settings.luxSleepAssist     = DEFAULT_LUX_SLEEP_ASSIST;
  settings.luxDarkTh          = DEFAULT_LUX_DARK_TH;
  settings.luxBrightTh        = DEFAULT_LUX_BRIGHT_TH;
  settings.luxSleepBrightVeto = DEFAULT_LUX_SLEEP_BRIGHT_VETO;
  const uint16_t defLx[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_LAMP_C0_X, DEFAULT_LUX_LAMP_C1_X, DEFAULT_LUX_LAMP_C2_X, DEFAULT_LUX_LAMP_C3_X, DEFAULT_LUX_LAMP_C4_X
  };
  const uint8_t defLy[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_LAMP_C0_Y, DEFAULT_LUX_LAMP_C1_Y, DEFAULT_LUX_LAMP_C2_Y, DEFAULT_LUX_LAMP_C3_Y, DEFAULT_LUX_LAMP_C4_Y
  };
  const uint16_t defFx[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_FFT_C0_X, DEFAULT_LUX_FFT_C1_X, DEFAULT_LUX_FFT_C2_X, DEFAULT_LUX_FFT_C3_X, DEFAULT_LUX_FFT_C4_X
  };
  const uint8_t defFy[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_FFT_C0_Y, DEFAULT_LUX_FFT_C1_Y, DEFAULT_LUX_FFT_C2_Y, DEFAULT_LUX_FFT_C3_Y, DEFAULT_LUX_FFT_C4_Y
  };
  const uint16_t defLnx[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_LAMP_N0_X, DEFAULT_LUX_LAMP_N1_X, DEFAULT_LUX_LAMP_N2_X, DEFAULT_LUX_LAMP_N3_X, DEFAULT_LUX_LAMP_N4_X
  };
  const uint8_t defLny[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_LAMP_N0_Y, DEFAULT_LUX_LAMP_N1_Y, DEFAULT_LUX_LAMP_N2_Y, DEFAULT_LUX_LAMP_N3_Y, DEFAULT_LUX_LAMP_N4_Y
  };
  const uint16_t defFnx[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_FFT_N0_X, DEFAULT_LUX_FFT_N1_X, DEFAULT_LUX_FFT_N2_X, DEFAULT_LUX_FFT_N3_X, DEFAULT_LUX_FFT_N4_X
  };
  const uint8_t defFny[LUX_CURVE_POINTS] = {
    DEFAULT_LUX_FFT_N0_Y, DEFAULT_LUX_FFT_N1_Y, DEFAULT_LUX_FFT_N2_Y, DEFAULT_LUX_FFT_N3_Y, DEFAULT_LUX_FFT_N4_Y
  };
  memset(settings.luxLampCurveLux,      0, sizeof(settings.luxLampCurveLux));
  memset(settings.luxLampCurvePct,      0, sizeof(settings.luxLampCurvePct));
  memset(settings.luxFftCurveLux,       0, sizeof(settings.luxFftCurveLux));
  memset(settings.luxFftCurvePct,       0, sizeof(settings.luxFftCurvePct));
  memset(settings.luxLampNightCurveLux, 0, sizeof(settings.luxLampNightCurveLux));
  memset(settings.luxLampNightCurvePct, 0, sizeof(settings.luxLampNightCurvePct));
  memset(settings.luxFftNightCurveLux,  0, sizeof(settings.luxFftNightCurveLux));
  memset(settings.luxFftNightCurvePct,  0, sizeof(settings.luxFftNightCurvePct));
  settings.luxLampCurveCnt      = LUX_CURVE_POINTS;
  settings.luxFftCurveCnt       = LUX_CURVE_POINTS;
  settings.luxLampNightCurveCnt = LUX_CURVE_POINTS;
  settings.luxFftNightCurveCnt  = LUX_CURVE_POINTS;
  memcpy(settings.luxLampCurveLux,      defLx,  sizeof(defLx));
  memcpy(settings.luxLampCurvePct,      defLy,  sizeof(defLy));
  memcpy(settings.luxFftCurveLux,       defFx,  sizeof(defFx));
  memcpy(settings.luxFftCurvePct,       defFy,  sizeof(defFy));
  memcpy(settings.luxLampNightCurveLux, defLnx, sizeof(defLnx));
  memcpy(settings.luxLampNightCurvePct, defLny, sizeof(defLny));
  memcpy(settings.luxFftNightCurveLux,  defFnx, sizeof(defFnx));
  memcpy(settings.luxFftNightCurvePct,  defFny, sizeof(defFny));
  settings.luxLearnMode     = DEFAULT_LUX_LEARN_MODE;
  settings.luxLearnDwellSec = DEFAULT_LUX_LEARN_DWELL_SEC;
  settings.luxCrossfadeMin  = DEFAULT_LUX_CROSSFADE_MIN;
  settings.luxRespSpeed     = DEFAULT_LUX_RESP_SPEED;
  settings.luxFftUseAmbLux  = DEFAULT_LUX_FFT_USE_AMB_LUX;
  if (resetCal) {
    settings.luxLampK10    = DEFAULT_LUX_LAMP_K10;
    settings.luxLampK25_10 = 0;
    settings.luxLampK50_10 = 0;
    settings.luxLampK75_10 = 0;
    settings.luxFftK10     = DEFAULT_LUX_FFT_K10;
  }
}

namespace {
struct LuxLearnNvsBlob {
  uint32_t magic;
  uint16_t ver;
  LuxLearnData data;
};
constexpr uint32_t LUX_LEARN_NVS_MAGIC = 0x4C584C4EUL;
}

static void sanitizeLuxLearnPeriod(LuxLearnPeriodData& p) {
  p.lampBackupCnt  = (uint8_t)constrain((int)p.lampBackupCnt, 2, LUX_CURVE_MAX_POINTS);
  p.fftBackupCnt   = (uint8_t)constrain((int)p.fftBackupCnt,  2, LUX_CURVE_MAX_POINTS);
  p.lampLearnedCnt = (uint8_t)constrain((int)p.lampLearnedCnt, 2, LUX_CURVE_MAX_POINTS);
  p.fftLearnedCnt  = (uint8_t)constrain((int)p.fftLearnedCnt,  2, LUX_CURVE_MAX_POINTS);
  for (int i = 0; i < LUX_CURVE_MAX_POINTS; i++) {
    if (!isfinite(p.lamp[i].sumW) || p.lamp[i].sumW < 0.0f) p.lamp[i].sumW = 0.0f;
    if (!isfinite(p.lamp[i].sumPctW) || p.lamp[i].sumPctW < 0.0f) p.lamp[i].sumPctW = 0.0f;
    if (!isfinite(p.fft[i].sumW) || p.fft[i].sumW < 0.0f) p.fft[i].sumW = 0.0f;
    if (!isfinite(p.fft[i].sumPctW) || p.fft[i].sumPctW < 0.0f) p.fft[i].sumPctW = 0.0f;
    if (p.lampBackupLux[i] > 5000) p.lampBackupLux[i] = 5000;
    if (p.fftBackupLux[i] > 5000) p.fftBackupLux[i] = 5000;
    if (p.lampBackupPct[i] > 100) p.lampBackupPct[i] = 100;
    if (p.fftBackupPct[i] > 100) p.fftBackupPct[i] = 100;
    if (p.lampLearnedLux[i] > 5000) p.lampLearnedLux[i] = 5000;
    if (p.fftLearnedLux[i] > 5000) p.fftLearnedLux[i] = 5000;
    if (p.lampLearnedPct[i] > 100) p.lampLearnedPct[i] = 100;
    if (p.fftLearnedPct[i] > 100) p.fftLearnedPct[i] = 100;
  }
  for (int i = 0; i < LUX_LEARN_GAP_SLOTS; i++) {
    if (!isfinite(p.lampGaps[i].sumLogW) || p.lampGaps[i].sumLogW < 0.0f) p.lampGaps[i].sumLogW = 0.0f;
    if (!isfinite(p.lampGaps[i].sumPctW) || p.lampGaps[i].sumPctW < 0.0f) p.lampGaps[i].sumPctW = 0.0f;
    if (!isfinite(p.lampGaps[i].sumW) || p.lampGaps[i].sumW < 0.0f) p.lampGaps[i].sumW = 0.0f;
    if (!isfinite(p.fftGaps[i].sumLogW) || p.fftGaps[i].sumLogW < 0.0f) p.fftGaps[i].sumLogW = 0.0f;
    if (!isfinite(p.fftGaps[i].sumPctW) || p.fftGaps[i].sumPctW < 0.0f) p.fftGaps[i].sumPctW = 0.0f;
    if (!isfinite(p.fftGaps[i].sumW) || p.fftGaps[i].sumW < 0.0f) p.fftGaps[i].sumW = 0.0f;
  }
}

void loadLuxLearnFromNVS() {
  luxLearn = LuxLearnData();
  Preferences lp;
  if (!lp.begin("lux_learn", true)) return;
  LuxLearnNvsBlob blob = {};
  if (lp.getBytesLength("blob") == sizeof(blob)) {
    lp.getBytes("blob", &blob, sizeof(blob));
    if (blob.magic == LUX_LEARN_NVS_MAGIC && blob.ver == 3) {
      luxLearn = blob.data;
      if (luxLearn.histCount > LUX_LEARN_HIST_CAP) luxLearn.histCount = LUX_LEARN_HIST_CAP;
      if (luxLearn.histHead >= LUX_LEARN_HIST_CAP) luxLearn.histHead = 0;
      sanitizeLuxLearnPeriod(luxLearn.day);
      sanitizeLuxLearnPeriod(luxLearn.night);
    }
  }
  lp.end();
}

void saveLuxLearnToNVS() {
  Preferences lp;
  if (!lp.begin("lux_learn", false)) return;
  LuxLearnNvsBlob blob = {};
  blob.magic = LUX_LEARN_NVS_MAGIC;
  blob.ver = 3;
  blob.data = luxLearn;
  lp.putBytes("blob", &blob, sizeof(blob));
  lp.end();
}


void stepScheduleTime15m(uint8_t& hour, uint8_t& min) {
  int total = ((int)hour * 60 + (int)min + 15) % 1440;
  hour = (uint8_t)(total / 60);
  min  = (uint8_t)(total % 60);
}




float cieLstarToLuminance(float p255) {
  float c = constrain(p255, 0.0f, (float)MAX_BRIGHTNESS);
  float L = (c * 100.0f) / (float)MAX_BRIGHTNESS;
  if (L <= 8.0f) return L / 903.3f;
  float f = (L + 16.0f) / 116.0f;
  return f * f * f;
}


int ciePerceptualToDuty10(float p255) {
  if (p255 <= 0.0f) return 0;
  if (p255 >= (float)MAX_BRIGHTNESS) return PWM_MAX_DUTY;
  float y = cieLstarToLuminance(p255);
  int span = PWM_MAX_DUTY - PWM_MIN_DUTY;
  int duty = PWM_MIN_DUTY + (int)roundf(y * (float)span);
  return constrain(duty, PWM_MIN_DUTY, PWM_MAX_DUTY);
}


const uint16_t* getCieDutyLut() {
  static uint16_t lut[256];
  static bool ready = false;
  if (!ready) {
    lut[0] = 0;
    for (int i = 1; i <= MAX_BRIGHTNESS; i++) {
      lut[i] = (uint16_t)ciePerceptualToDuty10((float)i);
    }
    ready = true;
  }
  return lut;
}


int logicalToGammaDuty(int br255) {
  if (br255 <= 0) return 0;
  if (br255 >= MAX_BRIGHTNESS) return PWM_MAX_DUTY;
  return (int)getCieDutyLut()[br255];
}


int gammaDutyToLogical(int duty10) {
  if (duty10 <= 0) return 0;
  if (duty10 <= PWM_MIN_DUTY) return 1;
  if (duty10 >= PWM_MAX_DUTY) return MAX_BRIGHTNESS;
  const uint16_t* lut = getCieDutyLut();
  int lo = 1, hi = MAX_BRIGHTNESS;
  while (lo < hi) {
    int mid = (lo + hi + 1) >> 1;
    if ((int)lut[mid] <= duty10) lo = mid;
    else hi = mid - 1;
  }
  if (lo < MAX_BRIGHTNESS && abs((int)lut[lo + 1] - duty10) < abs(duty10 - (int)lut[lo])) {
    return lo + 1;
  }
  return lo;
}


void setRgb(uint8_t r, uint8_t g, uint8_t b) {
  rgbLed.setPixelColor(0, rgbLed.Color(r, g, b));
  rgbLed.show();
}


void updateRgbIndicator() {
  if (currentBrightness == 0 && !fanState) {
    if (wifiConnected) setRgb(0, 0, 2);
    else setRgb(0, 0, 0);
  } else if (fanState && currentBrightness == 0) {
    setRgb(0, 10, 25);
  } else if (currentBrightness <= settings.nightModeBr) {
    setRgb(20, 6, 0);
  } else {
    setRgb(60, 45, 10);
  }
}


void setFan(bool on, bool isManual, bool wakeLcd) {
  fanState = on;
  digitalWrite(FAN_PIN, on ? RELAY_ON : RELAY_OFF);
  if (wakeLcd) wakeScreen();
  updateRgbIndicator();
  if (on) {
    systemActive = true;
  } else if (targetBrightness == 0 && currentBrightness == 0) {
    systemActive = false;
  }

  if (isManual) {
    manualFanOverride = on;
    manualFanOffLock = (!on && radarOccupied);
    fanClimateDriven = false;
    fanHoldEmpty = (on && !radarOccupied);
    Serial.printf("[MANUAL] Quat: %s\n", on ? "BAT" : "TAT");
  } else {
    if (!on) {
      fanClimateDriven = false;
      fanHoldEmpty = false;
    }
    Serial.printf("[AUTO] Quat: %s\n", on ? "BAT" : "TAT");
  }
}


bool hasValidRoomClimateSensors() {
  if (!fftEnvOnline || lastFftEnvMs == 0) return false;
  if ((int32_t)(millis() - lastFftEnvMs) >= (int32_t)ESPNOW_ENV_TIMEOUT_MS) return false;
  return (lastFftEnv.roomTempX10 != -32768) || (lastFftEnv.co2Ppm > 0);
}


void toggleFan(bool isManual) {
  setFan(!fanState, isManual);
}

