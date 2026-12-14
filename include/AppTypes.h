#ifndef APP_TYPES_H
#define APP_TYPES_H

#include <Arduino.h>
#include "HardwarePins.h"
#include "EspNowLink.h"

enum SleepDetectState : uint8_t {
  SLEEP_ST_AWAKE      = 0,
  SLEEP_ST_CANDIDATE  = 1,
  SLEEP_ST_SLEEPING   = 2,
  SLEEP_ST_WAKE_GRACE = 3
};

struct SystemSettings {
  uint16_t radarMaxDistCm    = DEFAULT_RADAR_MAX_DIST_CM;
  uint16_t radarOffDelaySec  = DEFAULT_RADAR_OFF_DELAY_SEC;
  uint8_t  nightModeBr       = DEFAULT_NIGHT_MODE_BR;
  uint8_t  fftDayBr          = DEFAULT_FFT_DAY_BR;
  uint8_t  fftEveBr          = DEFAULT_FFT_EVE_BR;
  uint8_t  fftNightBr        = DEFAULT_FFT_NIGHT_BR;
  uint8_t  fftUnlockLvl      = 0;
  uint16_t fftMaxMa          = DEFAULT_FFT_MAX_MA;
  uint8_t  eveningHour       = DEFAULT_GIO_BAT_DEN_TOI;
  uint8_t  nightHour         = DEFAULT_GIO_BAT_DEN_NGU;
  uint8_t  curfewHour        = DEFAULT_GIO_TAT_HET;
  uint8_t  wakeHour          = DEFAULT_GIO_THUC_DAY;
  uint8_t  eveningMin        = 0;
  uint8_t  nightMin          = 0;
  uint8_t  curfewMin         = 0;
  uint8_t  wakeMin           = 0;
  uint8_t  lcdBrightActive   = LCD_BRIGHT_ACTIVE;
  uint8_t  lcdBrightDimmed   = LCD_BRIGHT_DIMMED;
  uint16_t lcdDimTimeoutSec  = (LCD_DIM_TIMEOUT_MS / 1000UL);
  bool     fanClimateAuto    = DEFAULT_FAN_CLIMATE_AUTO;
  uint16_t fanTempOnX10      = DEFAULT_FAN_TEMP_ON_X10;
  uint16_t fanCo2OnPpm       = DEFAULT_FAN_CO2_ON_PPM;
  bool     fanAllowDeepSleep = DEFAULT_FAN_ALLOW_DEEP_SLEEP;
  uint16_t sleepMinDistCm    = DEFAULT_SLEEP_MIN_DIST_CM;
  uint16_t sleepMaxDistCm    = DEFAULT_SLEEP_MAX_DIST_CM;
  uint8_t  sleepMoveEngMax   = DEFAULT_SLEEP_MOVE_ENG_MAX;
  uint8_t  sleepMaxLampBr    = DEFAULT_SLEEP_MAX_LAMP_BR;
  uint16_t sleepMinDurMin    = DEFAULT_SLEEP_MIN_DUR_MIN;
  bool     sleepAllowDayNap  = DEFAULT_SLEEP_ALLOW_DAY_NAP;
  bool     luxLampAuto       = DEFAULT_LUX_LAMP_AUTO;
  bool     luxFftAuto        = DEFAULT_LUX_FFT_AUTO;
  bool     luxSleepAssist    = DEFAULT_LUX_SLEEP_ASSIST;
  uint16_t luxDarkTh         = DEFAULT_LUX_DARK_TH;
  uint16_t luxBrightTh       = DEFAULT_LUX_BRIGHT_TH;
  uint16_t luxSleepBrightVeto = DEFAULT_LUX_SLEEP_BRIGHT_VETO;
  uint16_t luxLampK10        = DEFAULT_LUX_LAMP_K10;
  uint16_t luxFftK10         = DEFAULT_LUX_FFT_K10;
};

inline uint8_t clampFftHw(int v, uint8_t lvl) {
  return (uint8_t)constrain(v, 0, lvl ? 255 : FFT_LOCKED_MAX_HW);
}

inline uint16_t clampFftMa(int v, uint8_t lvl) {
  int hi = (lvl >= 2) ? 8000 : (lvl == 1 ? 4000 : DEFAULT_FFT_MAX_MA);
  return (uint16_t)constrain(v, 500, hi);
}

inline void sanitizeFftPower(SystemSettings& s) {
  if (s.fftUnlockLvl > 2) s.fftUnlockLvl = 2;
  s.fftDayBr   = clampFftHw(s.fftDayBr, s.fftUnlockLvl);
  s.fftEveBr   = clampFftHw(s.fftEveBr, s.fftUnlockLvl);
  s.fftNightBr = clampFftHw(s.fftNightBr, s.fftUnlockLvl);
  s.fftMaxMa   = clampFftMa(s.fftMaxMa, s.fftUnlockLvl);
}

struct HourlyForecastItem {
  uint8_t hour = 0;
  int8_t  tempC = 0;
  uint8_t rainProb = 0;
  uint8_t weatherCode = 0;
};

struct DailyForecastItem {
  uint8_t month = 0;
  uint8_t day = 0;
  uint8_t dow = 0;
  int8_t  tempMin = 0;
  int8_t  tempMax = 0;
  uint8_t rainProb = 0;
  uint8_t weatherCode = 0;
};

struct WeatherInfo {
  float temp = 0.0f;
  int humidity = 0;
  int rainProb = 0;
  float rainMm = 0.0f;
  int weatherCode = 0;
  bool valid = false;
  unsigned long lastUpdate = 0;
  HourlyForecastItem hourly[6];
  uint8_t hourlyCount = 0;
  DailyForecastItem daily[7];
  uint8_t dailyCount = 0;
};

inline uint8_t getUpcomingRainAlertPct(const WeatherInfo& w) {
  if (!w.valid) return 0;
  int maxProb = constrain(w.rainProb, 0, 100);
  int hCheck = (w.hourlyCount < 3) ? (int)w.hourlyCount : 3;
  for (int i = 0; i < hCheck; i++) {
    if ((int)w.hourly[i].rainProb > maxProb) maxProb = w.hourly[i].rainProb;
  }
  return (maxProb >= 70) ? (uint8_t)maxProb : 0;
}

struct RuntimeNetConfig {
  String wifiSsid;
  String wifiPass;
  String weatherLat;
  String weatherLon;
  String weatherName;
  bool hasNvsWeatherLoc = false;
};

struct FavLocationItem {
  String id;
  String name;
  String lat;
  String lon;
};

struct HealthLogEntry {
  char ts[20];
  char dev[5];
  char lvl[5];
  char msg[64];
};

enum ButtonActionId : uint8_t {
  ACT_ID_NONE           = 0,
  ACT_ID_LAMP_TOGGLE    = 1,
  ACT_ID_FAN_TOGGLE     = 2,
  ACT_ID_NIGHT_MODE     = 3,
  ACT_ID_LAMP_NIGHT_MAX = 3,
  ACT_ID_LAMP_MINUS     = 4,
  ACT_ID_LAMP_PLUS      = 5,
  ACT_ID_LAMP_MAX       = 6,
  ACT_ID_OFF_ALL        = 7,
  ACT_ID_OPEN_GIF       = 8,
  ACT_ID_SD_TOGGLE      = 9,
  ACT_ID_FFT_POWER      = 10,
  ACT_ID_FFT_AUTO       = 11,
  ACT_ID_FFT_BR_UP      = 12,
  ACT_ID_FFT_BR_DOWN    = 13,
  ACT_ID_FFT_SPD_UP     = 14,
  ACT_ID_FFT_SPD_DOWN   = 15,
  ACT_ID_FFT_THEME_PREV = 16,
  ACT_ID_FFT_THEME_NEXT = 17,
  ACT_ID_FFT_THEME_0    = 18,
  ACT_ID_FFT_THEME_1    = 19,
  ACT_ID_FFT_THEME_2    = 20,
  ACT_ID_FFT_THEME_3    = 21,
  ACT_ID_FFT_THEME_4    = 22,
  ACT_ID_FFT_THEME_5    = 23,
  ACT_ID_FAN_ON         = 24,
  ACT_ID_FFT_NIGHT      = 25,
  ACT_ID_AUTO_TOGGLE    = 26,
  ACT_ID_SCREEN_LEFT    = 27,
  ACT_ID_SCREEN_RIGHT   = 28,
  ACT_ID_FFT_THEME_6     = 29,
  ACT_ID_FFT_THEME_7     = 30,
  ACT_ID_TOGGLE_HEALTH   = 31,
  ACT_ID_BED_TEMP_MANUAL = 32,
  ACT_ID_FFT_TEMP_MANUAL = 33
};

struct IrKeyItem {
  char label[32];
  uint32_t defaultCode;
  uint32_t code;
  uint8_t actionId;
};

inline const char* getResetReasonName(uint8_t r) {
  switch (r) {
    case 1:  return "POWERON";
    case 3:  return "SW";
    case 4:  return "PANIC";
    case 5:  return "INT_WDT";
    case 6:  return "TASK_WDT";
    case 7:  return "WDT";
    case 8:  return "DEEPSLEEP";
    case 9:  return "BROWNOUT";
    case 10: return "SDIO";
    default: return "OTHER";
  }
}

inline bool isCrashResetCode(uint8_t r) {
  return (r == 4 || r == 5 || r == 6 || r == 7 || r == 9);
}

#endif // APP_TYPES_H
