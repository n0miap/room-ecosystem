#ifndef DEVICE_CORE_H
#define DEVICE_CORE_H

#include "Config.h"
#include "DisplayDriver.h"
#include "DisplayTabs.h"
#include "Storage.h"
#include "SleepLogger.h"
#include "BackupManager.h"

// =============================================================================
// --- 1. KHỞI TẠO ĐỐI TƯỢNG PHẦN CỨNG & LƯU TRỮ NVS ---
// =============================================================================
inline LGFX lcd;
inline Adafruit_NeoPixel rgbLed(NUM_LEDS, RGB_LED_PIN, NEO_GRB + NEO_KHZ800);

// SEN0539-EN (DFRobot_DF2301Q) chạy cố định trên I2C (0x64)
inline DFRobot_DF2301Q_I2C asr(&Wire, VOICE_I2C_ADDR);

// Radar HLK-LD2410C chạy trên UART1 (IO44 RX, IO43 TX)
inline HardwareSerial radarSerial(1);

// Bộ nhớ Flash NVS lưu cấu hình
inline Preferences prefs;
inline SystemSettings settings;

// =============================================================================
// --- 2. BIẾN TRẠNG THÁI HỆ THỐNG ---
// =============================================================================
inline int currentBrightness = 0;
inline int targetBrightness = 0;
inline int currentPwmDuty = 0;
inline int targetPwmDuty = 0;
inline unsigned long lastFadeTime = 0;

inline bool fanState = false;
inline bool manualFanOverride = false;
inline bool manualFanOffLock = false;       // Người dùng chủ động tắt quạt khi đang có người -> Climate Auto không bật đè
inline bool fanClimateDriven = false;       // Quạt đang được bật bởi tự động Nhiệt/CO2
inline unsigned long lastClimateFanChangeMs = 0;
inline char fanAutoReason[36] = "Khởi tạo";
inline bool lampHoldEmpty = false;
inline bool fanHoldEmpty = false;

inline bool systemActive = false;
inline bool manualSleep = false;
inline bool fftManualSleep = false;
inline bool fftManualOverride = false;
inline bool fftHoldEmpty = false;
inline bool curfewExecuted = false;
inline bool manualOverride = false;
inline bool voiceReady = false;
inline bool wifiConnected = false;
inline std::atomic<bool> ntpSynced{false};

// Trạng thái Radar UART & Đếm ngược tắt đèn (Grace Period)
inline uint16_t radarLiveDistCm = 0;
inline uint16_t radarRawDistCm = 0;
inline uint16_t radarMoveDistCm = 0;
inline uint16_t radarStatDistCm = 0;
inline uint16_t radarDetDistCm = 0;
inline uint8_t  radarMoveEnergy = 0;
inline uint8_t  radarStatEnergy = 0;
inline uint8_t  radarTargetType = 0;
inline uint32_t radarFrameCount = 0;
inline bool     radarUartActive = false;
inline unsigned long lastRadarFrameMs = 0;
inline bool radarOccupied = false;
inline bool lastRadarOccupied = false;
inline unsigned long radarAbsentStartMs = 0;
inline unsigned long radarContinuousAbsentStartMs = 0;
inline int radarCountdownSec = -1;
inline bool fftAutoActive = false;       // Trạng thái bật/tắt tự động thực tế của bảng LED FFT theo HLK
inline bool autoModeEnabled = true;      // Công tắc Bật/Tắt Tự động riêng cho Đèn ngủ & Quạt
inline bool fftAutoEnabled = true;       // Công tắc Bật/Tắt Tự động riêng cho Bảng LED Matrix FFT
#define FFT_NIGHT_LOGIC_BR 60            // Mức sáng logic chế độ ngủ đêm thủ công cho FFT (PWR_FORCE_ON, maxHw=80)
#define FFT_NIGHT_AUTO_BR  160           // Mức sáng logic chế độ ngủ đêm Auto cho FFT (~hwBr 8/255 trong cap FFT_MAX_HW_BRIGHTNESS_NIGHT=18)

// Thời tiết + Mutex đa nhân
inline WeatherInfo weather;
inline std::atomic<bool> weatherForceRefresh{false};
inline SemaphoreHandle_t weatherMutex = nullptr;

// Màn hình & Cảm ứng
inline unsigned long lastTouchOrActivity = 0;
inline bool screenDimmed = false;
inline bool screenBlanked = false;
inline bool touchAvailable = false;
inline unsigned long lastUIDrawTime = 0;

// Hẹn giờ đi ngủ (Sleep Timer) & Học phím IR từ Web
inline unsigned long sleepTimerEndMs = 0;
inline int sleepTimerFadeStartBr = 0;
inline unsigned long lastSleepFadeStepMs = 0;
inline int webIrLearnIndex = -1;
inline uint32_t lastIrAnyCode = 0;
inline unsigned long lastIrAnyMs = 0;

// =============================================================================
// --- 3. QUẢN LÝ LƯU / ĐỌC CẤU HÌNH TRONG BỘ NHỚ FLASH (NVS) ---
// =============================================================================
inline void loadIrCodesFromPrefsSafely() {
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

inline void loadSettingsFromNVS() {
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

  Serial.printf("[NVS] Da tai cau hinh: MaxDist=%ucm, OffDelay=%us, NightBr=%u, FftBr=%u/%u/%u, AutoDen=%d, AutoFFT=%d, Toi=%02u:%02u, Dem=%02u:%02u, Tat=%02u:%02u, Day=%02u:%02u\n",
                settings.radarMaxDistCm, settings.radarOffDelaySec, settings.nightModeBr,
                settings.fftDayBr, settings.fftEveBr, settings.fftNightBr,
                autoModeEnabled ? 1 : 0, fftAutoEnabled ? 1 : 0,
                settings.eveningHour, settings.eveningMin,
                settings.nightHour, settings.nightMin,
                settings.curfewHour, settings.curfewMin,
                settings.wakeHour, settings.wakeMin);
}

inline void saveAutoModeToNVS() {
  prefs.begin("bedlight_cfg", false);
  prefs.putBool("autoEn", autoModeEnabled);
  prefs.putBool("fftAutoEn", fftAutoEnabled);
  prefs.end();
}

inline void saveWeatherLocToNVS(const String& lat, const String& lon, const String& locName) {
  prefs.begin("bedlight_cfg", false);
  prefs.putString("wxLat", lat);
  prefs.putString("wxLon", lon);
  prefs.putString("wxName", locName);
  prefs.end();
  Serial.printf("[NVS] Da luu toa do Nha: %s (%s, %s)\n", locName.c_str(), lat.c_str(), lon.c_str());
}

inline void saveBedWifiChannelIfChanged(uint8_t ch) {
  if (ch < 1 || ch > 13 || ch == bedSavedWifiChannel) return;
  bedSavedWifiChannel = ch;
  prefs.begin("bedlight_cfg", false);
  prefs.putUChar("wfCh", ch);
  prefs.end();
}

inline void saveSettingsToNVS() {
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
  prefs.putBytes("btnSlots", dashboardSlots, 5);
  prefs.end();
  Serial.println("[NVS] Da luu cau hinh moi vao Flash!");
}

inline void saveButtonSlotsToNVS() {
  prefs.begin("bedlight_cfg", false);
  prefs.putBytes("btnSlots", dashboardSlots, 5);
  prefs.end();
  Serial.println("[NVS] Da luu 5 Nut Bam Dashboard vao Flash!");
}

inline void saveIrKeysToNVS() {
  prefs.begin("bedlight_cfg", false);
  uint32_t codes[TOTAL_IR_KEYS];
  for (int i = 0; i < TOTAL_IR_KEYS; i++) codes[i] = irKeys[i].code;
  prefs.putBytes("irCodes", codes, sizeof(codes));
  prefs.end();
  Serial.printf("[NVS] Da luu %d ma phim Remote IR vao Flash!\n", TOTAL_IR_KEYS);
}

inline void resetIrKeysToDefault() {
  for (int i = 0; i < TOTAL_IR_KEYS; i++) {
    irKeys[i].code = irKeys[i].defaultCode;
  }
  Serial.println("[RAM] Da khoi phuc ma phim Remote IR ve mac dinh tren RAM (chua luu Flash)!");
}

inline void reloadIrKeysFromNVS() {
  prefs.begin("bedlight_cfg", true);
  loadIrCodesFromPrefsSafely();
  prefs.end();
}

inline void sendFftCommand(uint8_t cmdType, int8_t param = 0);
inline void setFftAutoEnabled(bool enabled);
inline void setFftManualPower(bool on);
inline void setFftManualBrightness(uint8_t br);

inline void resetSettingsToDefault() {
  settings = SystemSettings();
}

inline void resetFftSettingsToDefault() {
  settings.fftDayBr   = DEFAULT_FFT_DAY_BR;
  settings.fftEveBr   = DEFAULT_FFT_EVE_BR;
  settings.fftNightBr = DEFAULT_FFT_NIGHT_BR;
  settings.fftUnlockLvl = 0;
  settings.fftMaxMa   = DEFAULT_FFT_MAX_MA;
  fftSpeedPercent     = 100;
  sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
  sendFftCommand(CMD_SYNC_HEARTBEAT);
}

inline void resetClimateSettingsToDefault() {
  settings.fanClimateAuto    = DEFAULT_FAN_CLIMATE_AUTO;
  settings.fanTempOnX10      = DEFAULT_FAN_TEMP_ON_X10;
  settings.fanCo2OnPpm       = DEFAULT_FAN_CO2_ON_PPM;
  settings.fanAllowDeepSleep = DEFAULT_FAN_ALLOW_DEEP_SLEEP;
  lastClimateFanChangeMs     = 0;
}

inline void resetSleepSettingsToDefault() {
  settings.sleepMinDistCm   = DEFAULT_SLEEP_MIN_DIST_CM;
  settings.sleepMaxDistCm   = DEFAULT_SLEEP_MAX_DIST_CM;
  settings.sleepMoveEngMax  = DEFAULT_SLEEP_MOVE_ENG_MAX;
  settings.sleepMaxLampBr   = DEFAULT_SLEEP_MAX_LAMP_BR;
  settings.sleepMinDurMin   = DEFAULT_SLEEP_MIN_DUR_MIN;
  settings.sleepAllowDayNap = DEFAULT_SLEEP_ALLOW_DAY_NAP;
}

inline void stepScheduleTime15m(uint8_t& hour, uint8_t& min) {
  int total = ((int)hour * 60 + (int)min + 15) % 1440;
  hour = (uint8_t)(total / 60);
  min  = (uint8_t)(total % 60);
}

inline void adjustSettingRow(int row, int dir) {
  if (settingsSubTab == 1) {
    switch (row) {
      case 0:
        settings.fftEveBr = clampFftHw((int)settings.fftEveBr + dir * 5, settings.fftUnlockLvl);
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
      case 1:
        settings.fftNightBr = clampFftHw((int)settings.fftNightBr + dir * 5, settings.fftUnlockLvl);
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
      case 2:
        fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent + dir * 5, 10, 200);
        sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
        break;
      case 3:
        setFftAutoEnabled(!fftAutoEnabled);
        break;
      case 4:
        settings.fftDayBr = clampFftHw((int)settings.fftDayBr + dir * 5, settings.fftUnlockLvl);
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
    }
    settingsDirtyRedraw = true;
    return;
  }

  if (settingsSubTab == 2) {
    switch (row) {
      case 0:
        settings.fanClimateAuto = !settings.fanClimateAuto;
        lastClimateFanChangeMs = 0;
        break;
      case 1:
        settings.fanTempOnX10 = (uint16_t)constrain((int)settings.fanTempOnX10 + dir * 5, 200, 380);
        lastClimateFanChangeMs = 0;
        break;
      case 2:
        settings.fanCo2OnPpm = (uint16_t)constrain((int)settings.fanCo2OnPpm + dir * 50, 600, 2500);
        lastClimateFanChangeMs = 0;
        break;
      case 3:
        settings.fanAllowDeepSleep = !settings.fanAllowDeepSleep;
        lastClimateFanChangeMs = 0;
        break;
      case 4:
        break;
    }
    settingsDirtyRedraw = true;
    return;
  }

  switch (row) {
    case 0:
      settings.radarMaxDistCm = constrain((int)settings.radarMaxDistCm + dir * 5, 0, 1000);
      break;
    case 1:
      settings.radarOffDelaySec = constrain((int)settings.radarOffDelaySec + dir * 1, 0, 3600);
      break;
    case 2:
      settings.nightModeBr = constrain((int)settings.nightModeBr + dir * 5, 0, 255);
      break;
    case 3:
      if (dir < 0) {
        stepScheduleTime15m(settings.eveningHour, settings.eveningMin);
      } else {
        stepScheduleTime15m(settings.nightHour, settings.nightMin);
      }
      break;
    case 4:
      if (dir < 0) {
        stepScheduleTime15m(settings.curfewHour, settings.curfewMin);
      } else {
        stepScheduleTime15m(settings.wakeHour, settings.wakeMin);
      }
      break;
  }
  settingsDirtyRedraw = true;
}

// =============================================================================
// --- 4. HÀM TÍNH BÙ GAMMA CHUẨN CIE 1931 L* (8-BIT 0..255 -> 10-BIT 18..1023) ---
// =============================================================================
inline float cieLstarToLuminance(float p255) {
  float c = constrain(p255, 0.0f, (float)MAX_BRIGHTNESS);
  float L = (c * 100.0f) / (float)MAX_BRIGHTNESS;
  if (L <= 8.0f) return L / 903.3f;
  float f = (L + 16.0f) / 116.0f;
  return f * f * f;
}

inline int ciePerceptualToDuty10(float p255) {
  if (p255 <= 0.0f) return 0;
  if (p255 >= (float)MAX_BRIGHTNESS) return PWM_MAX_DUTY;
  float y = cieLstarToLuminance(p255);
  int span = PWM_MAX_DUTY - PWM_MIN_DUTY;
  int duty = PWM_MIN_DUTY + (int)roundf(y * (float)span);
  return constrain(duty, PWM_MIN_DUTY, PWM_MAX_DUTY);
}

inline const uint16_t* getCieDutyLut() {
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

inline int logicalToGammaDuty(int br255) {
  if (br255 <= 0) return 0;
  if (br255 >= MAX_BRIGHTNESS) return PWM_MAX_DUTY;
  return (int)getCieDutyLut()[br255];
}

inline int gammaDutyToLogical(int duty10) {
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

// =============================================================================
// --- 5. ĐIỀU KHIỂN ĐÈN LED RGB ONBOARD (WS2812 - IO42) ---
// =============================================================================
inline void setRgb(uint8_t r, uint8_t g, uint8_t b) {
  rgbLed.setPixelColor(0, rgbLed.Color(r, g, b));
  rgbLed.show();
}

inline void updateRgbIndicator() {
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

// =============================================================================
// --- 6. ĐIỀU KHIỂN QUẠT (ON / OFF) ---
// =============================================================================
inline void setFan(bool on, bool isManual = false, bool wakeLcd = true) {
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
    if (on) manualSleep = false;
    Serial.printf("[MANUAL] Quat: %s\n", on ? "BAT" : "TAT");
  } else {
    if (!on) {
      fanClimateDriven = false;
      fanHoldEmpty = false;
    }
    Serial.printf("[AUTO] Quat: %s\n", on ? "BAT" : "TAT");
  }
}

inline bool hasValidRoomClimateSensors() {
  if (!fftEnvOnline || lastFftEnvMs == 0) return false;
  if ((int32_t)(millis() - lastFftEnvMs) >= (int32_t)ESPNOW_ENV_TIMEOUT_MS) return false;
  return (lastFftEnv.roomTempX10 != -32768) || (lastFftEnv.co2Ppm > 0);
}

inline void toggleFan(bool isManual = true) {
  setFan(!fanState, isManual);
}


#endif // DEVICE_CORE_H
