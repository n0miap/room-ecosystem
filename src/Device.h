#ifndef DEVICE_H
#define DEVICE_H

#include "Config.h"
#include "DisplayDriver.h"
#include "Storage.h"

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
inline bool ntpSynced = false;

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
inline volatile bool weatherForceRefresh = false;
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
  settings.fftDayBr         = 255;
  settings.fftEveBr         = prefs.getUChar("fftEveBr", DEFAULT_FFT_EVE_BR);
  settings.fftNightBr       = prefs.getUChar("fftNigBr", DEFAULT_FFT_NIGHT_BR);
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
  prefs.putUChar("fftDayBr", 255);
  prefs.putUChar("fftEveBr", settings.fftEveBr);
  prefs.putUChar("fftNigBr", settings.fftNightBr);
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
  settings.fftDayBr   = 255;
  settings.fftEveBr   = DEFAULT_FFT_EVE_BR;
  settings.fftNightBr = DEFAULT_FFT_NIGHT_BR;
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

inline void stepScheduleTime15m(uint8_t& hour, uint8_t& min) {
  int total = ((int)hour * 60 + (int)min + 15) % 1440;
  hour = (uint8_t)(total / 60);
  min  = (uint8_t)(total % 60);
}

inline void adjustSettingRow(int row, int dir) {
  if (settingsSubTab == 1) {
    switch (row) {
      case 0:
        settings.fftEveBr = (uint8_t)constrain((int)settings.fftEveBr + dir * 5, 0, 255);
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
      case 1:
        settings.fftNightBr = (uint8_t)constrain((int)settings.fftNightBr + dir * 5, 0, 255);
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

// =============================================================================
// --- 7. LẤY THÔNG TIN THỜI TIẾT THỜI GIAN THỰC (THREAD-SAFE) ---
// =============================================================================
inline uint8_t calcDayOfWeek(int y, int m, int d) {
  static const int t[] = {0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4};
  if (m < 3) y -= 1;
  return (uint8_t)((y + y / 4 - y / 100 + y / 400 + t[m - 1] + d) % 7); // 0=CN, 1=T2..6=T7
}

inline unsigned long openMeteoBlockedUntilMs = 0;
inline volatile bool weatherCacheSavePending = false;

inline int64_t wxDaysFromCivil(int y, int m, int d) {
  y -= m <= 2;
  const int era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = (unsigned)(y - era * 400);
  const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return (int64_t)era * 146097 + (int64_t)doe - 719468;
}

inline void wxCivilFromDays(int64_t z, int& y, int& m, int& d) {
  z += 719468;
  const int64_t era = (z >= 0 ? z : z - 146096) / 146097;
  const unsigned doe = (unsigned)(z - era * 146097);
  const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  y = (int)yoe + (int)(era * 400);
  const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  const unsigned mp = (5 * doy + 2) / 153;
  d = (int)(doy - (153 * mp + 2) / 5 + 1);
  m = (int)(mp + (mp < 10 ? 3 : -9));
  y += (m <= 2);
}

inline bool utcIsoToLocalGmt7(const char* iso, int& ly, int& lm, int& ld, int& lH, uint8_t& lDow) {
  if (!iso || strlen(iso) < 13) return false;
  int y = 0, m = 0, d = 0, H = 0, M = 0, S = 0;
  if (sscanf(iso, "%d-%d-%dT%d:%d:%d", &y, &m, &d, &H, &M, &S) < 4) return false;
  int64_t days = wxDaysFromCivil(y, m, d);
  H += 7;
  if (H >= 24) {
    H -= 24;
    days += 1;
  }
  wxCivilFromDays(days, ly, lm, ld);
  lH = H;
  lDow = calcDayOfWeek(ly, lm, ld);
  return true;
}

inline int metSymbolToWmo(const char* sym) {
  if (!sym || sym[0] == '\0') return 3;
  if (strstr(sym, "thunder")) return 95;
  if (strstr(sym, "heavyrain")) return 65;
  if (strstr(sym, "rain") || strstr(sym, "sleet")) return 61;
  if (strstr(sym, "drizzle")) return 51;
  if (strstr(sym, "fog")) return 45;
  if (strstr(sym, "cloudy")) return 3;
  if (strstr(sym, "fair") || strstr(sym, "partly")) return 1;
  if (strstr(sym, "clearsky")) return 0;
  return 3;
}

inline int metRainProbFromData(float precipMm, const char* sym) {
  if (precipMm >= 2.0f) return 90;
  if (precipMm >= 0.8f) return 75;
  if (precipMm >= 0.3f) return 55;
  if (precipMm >= 0.1f) return 35;
  if (sym && strstr(sym, "thunder")) return 80;
  if (sym && (strstr(sym, "rain") || strstr(sym, "sleet"))) return 60;
  return 0;
}

inline bool fetchMetNorwayForCoords(const String& latCopy, const String& lonCopy, WeatherInfo& outW) {
  if (WiFi.status() != WL_CONNECTED) return false;
  if (!parseValidLatLon(latCopy, lonCopy)) return false;

  char latBuf[16], lonBuf[16];
  snprintf(latBuf, sizeof(latBuf), "%.4f", strtod(latCopy.c_str(), nullptr));
  snprintf(lonBuf, sizeof(lonBuf), "%.4f", strtod(lonCopy.c_str(), nullptr));

  WiFiClientSecure client;
  client.setInsecure();
  client.setTimeout(8);

  HTTPClient http;
  String url = String("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=") + latBuf + "&lon=" + lonBuf;
  if (!http.begin(client, url)) return false;
  http.useHTTP10(true);
  http.setTimeout(8000);
  http.setUserAgent("SmartBedlightESP32/1.0 (github.com/n0miap/bedlight)");

  int httpCode = http.GET();
  bool ok = false;
  if (httpCode == HTTP_CODE_OK) {
    JsonDocument filter;
    JsonObject ts0 = filter["properties"]["timeseries"][0].to<JsonObject>();
    ts0["time"] = true;
    ts0["data"]["instant"]["details"]["air_temperature"] = true;
    ts0["data"]["instant"]["details"]["relative_humidity"] = true;
    ts0["data"]["next_1_hours"]["summary"]["symbol_code"] = true;
    ts0["data"]["next_1_hours"]["details"]["precipitation_amount"] = true;
    ts0["data"]["next_6_hours"]["summary"]["symbol_code"] = true;
    ts0["data"]["next_6_hours"]["details"]["precipitation_amount"] = true;

    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter));
    if (!err) {
      JsonArray ts = doc["properties"]["timeseries"].as<JsonArray>();
      if (ts.size() > 0) {
        WeatherInfo tempW;
        JsonObject first = ts[0];
        JsonObject inst0 = first["data"]["instant"]["details"];
        tempW.temp = inst0["air_temperature"] | 0.0f;
        tempW.humidity = (int)roundf(inst0["relative_humidity"] | 0.0f);

        const char* sym0 = first["data"]["next_1_hours"]["summary"]["symbol_code"] | "";
        float precip0 = first["data"]["next_1_hours"]["details"]["precipitation_amount"] | -1.0f;
        if (sym0[0] == '\0') sym0 = first["data"]["next_6_hours"]["summary"]["symbol_code"] | "";
        if (precip0 < 0.0f) precip0 = first["data"]["next_6_hours"]["details"]["precipitation_amount"] | 0.0f;
        if (precip0 < 0.0f) precip0 = 0.0f;

        tempW.rainMm = precip0;
        tempW.weatherCode = metSymbolToWmo(sym0);
        tempW.rainProb = metRainProbFromData(precip0, sym0);

        uint8_t hCnt = 0;
        for (size_t idx = 0; idx < ts.size() && hCnt < 6; idx += 3) {
          JsonObject entry = ts[idx];
          const char* iso = entry["time"] | "";
          int ly = 0, lm = 0, ld = 0, lH = 0;
          uint8_t lDow = 0;
          if (!utcIsoToLocalGmt7(iso, ly, lm, ld, lH, lDow)) continue;
          float tVal = entry["data"]["instant"]["details"]["air_temperature"] | 0.0f;
          const char* sym = entry["data"]["next_1_hours"]["summary"]["symbol_code"] | "";
          float pr = entry["data"]["next_1_hours"]["details"]["precipitation_amount"] | -1.0f;
          if (sym[0] == '\0') sym = entry["data"]["next_6_hours"]["summary"]["symbol_code"] | "";
          if (pr < 0.0f) pr = entry["data"]["next_6_hours"]["details"]["precipitation_amount"] | 0.0f;
          if (pr < 0.0f) pr = 0.0f;

          tempW.hourly[hCnt].hour = (uint8_t)lH;
          tempW.hourly[hCnt].tempC = (int8_t)roundf(tVal);
          tempW.hourly[hCnt].rainProb = (uint8_t)metRainProbFromData(pr, sym);
          tempW.hourly[hCnt].weatherCode = (uint8_t)metSymbolToWmo(sym);
          hCnt++;
        }
        tempW.hourlyCount = hCnt;

        struct DailyAcc {
          int y = 0, m = 0, d = 0;
          uint8_t dow = 0;
          float minT = 999.0f;
          float maxT = -999.0f;
          int maxRain = 0;
          int code = 0;
          bool hasDayCode = false;
          bool used = false;
        } daysAcc[7];
        uint8_t dCnt = 0;

        for (size_t idx = 0; idx < ts.size(); idx++) {
          JsonObject entry = ts[idx];
          const char* iso = entry["time"] | "";
          int ly = 0, lm = 0, ld = 0, lH = 0;
          uint8_t lDow = 0;
          if (!utcIsoToLocalGmt7(iso, ly, lm, ld, lH, lDow)) continue;

          int slot = -1;
          for (int k = 0; k < dCnt; k++) {
            if (daysAcc[k].y == ly && daysAcc[k].m == lm && daysAcc[k].d == ld) {
              slot = k;
              break;
            }
          }
          if (slot < 0) {
            if (dCnt >= 7) break;
            slot = dCnt++;
            daysAcc[slot].y = ly;
            daysAcc[slot].m = lm;
            daysAcc[slot].d = ld;
            daysAcc[slot].dow = lDow;
            daysAcc[slot].used = true;
          }

          float tVal = entry["data"]["instant"]["details"]["air_temperature"] | 0.0f;
          if (tVal < daysAcc[slot].minT) daysAcc[slot].minT = tVal;
          if (tVal > daysAcc[slot].maxT) daysAcc[slot].maxT = tVal;

          const char* sym = entry["data"]["next_6_hours"]["summary"]["symbol_code"] | "";
          float pr = entry["data"]["next_6_hours"]["details"]["precipitation_amount"] | -1.0f;
          if (sym[0] == '\0') sym = entry["data"]["next_1_hours"]["summary"]["symbol_code"] | "";
          if (pr < 0.0f) pr = entry["data"]["next_1_hours"]["details"]["precipitation_amount"] | 0.0f;
          if (pr < 0.0f) pr = 0.0f;

          int rp = metRainProbFromData(pr, sym);
          if (rp > daysAcc[slot].maxRain) daysAcc[slot].maxRain = rp;
          int wmo = metSymbolToWmo(sym);
          if (!daysAcc[slot].hasDayCode || (lH >= 10 && lH <= 16) || wmo > daysAcc[slot].code) {
            if (lH >= 10 && lH <= 16) daysAcc[slot].hasDayCode = true;
            if (wmo >= daysAcc[slot].code || (lH >= 10 && lH <= 16)) daysAcc[slot].code = wmo;
          }
        }

        for (int k = 0; k < dCnt; k++) {
          tempW.daily[k].month = (uint8_t)daysAcc[k].m;
          tempW.daily[k].day = (uint8_t)daysAcc[k].d;
          tempW.daily[k].dow = daysAcc[k].dow;
          tempW.daily[k].tempMin = (int8_t)roundf(daysAcc[k].minT < 900.0f ? daysAcc[k].minT : tempW.temp);
          tempW.daily[k].tempMax = (int8_t)roundf(daysAcc[k].maxT > -900.0f ? daysAcc[k].maxT : tempW.temp);
          tempW.daily[k].rainProb = (uint8_t)constrain(daysAcc[k].maxRain, 0, 100);
          tempW.daily[k].weatherCode = (uint8_t)daysAcc[k].code;
        }
        tempW.dailyCount = dCnt;

        tempW.valid = true;
        tempW.lastUpdate = millis();
        outW = tempW;
        ok = true;
        Serial.printf("[WEATHER] MET Norway OK (%s,%s): %.1fC, RH %d%%\n", latBuf, lonBuf, tempW.temp, tempW.humidity);
      }
    } else {
      Serial.printf("[WEATHER] MET Norway JSON err: %s\n", err.c_str());
    }
  } else {
    Serial.printf("[WEATHER] MET Norway HTTP %d\n", httpCode);
  }
  http.end();
  return ok;
}

inline bool fetchWeatherForCoords(const String& latCopy, const String& lonCopy, WeatherInfo& outW) {
  if (WiFi.status() != WL_CONNECTED) return false;
  if (!parseValidLatLon(latCopy, lonCopy)) return false;

  bool omBlocked = (openMeteoBlockedUntilMs > 0 && (int32_t)(millis() - openMeteoBlockedUntilMs) < 0);
  if (!omBlocked) {
    HTTPClient http;
    String url = String("http://api.open-meteo.com/v1/forecast?latitude=") + latCopy +
                 "&longitude=" + lonCopy +
                 "&current=temperature_2m,relative_humidity_2m,rain,weather_code"
                 "&hourly=temperature_2m,precipitation_probability,weather_code&forecast_hours=16"
                 "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7"
                 "&timezone=auto";
    http.begin(url);
    http.setTimeout(5000);
    const char* hdrs[] = {"Retry-After"};
    http.collectHeaders(hdrs, 1);
    int httpCode = http.GET();
    bool ok = false;

    if (httpCode == HTTP_CODE_OK) {
      String payload = http.getString();
      JsonDocument doc;
      if (!deserializeJson(doc, payload)) {
        WeatherInfo tempW;
        tempW.temp = doc["current"]["temperature_2m"] | 0.0f;
        tempW.humidity = doc["current"]["relative_humidity_2m"] | 0;
        tempW.rainMm = doc["current"]["rain"] | 0.0f;
        tempW.weatherCode = doc["current"]["weather_code"] | 0;
        tempW.rainProb = doc["hourly"]["precipitation_probability"][0] | 0;

        JsonArray hTimes = doc["hourly"]["time"].as<JsonArray>();
        JsonArray hTemps = doc["hourly"]["temperature_2m"].as<JsonArray>();
        JsonArray hRains = doc["hourly"]["precipitation_probability"].as<JsonArray>();
        JsonArray hCodes = doc["hourly"]["weather_code"].as<JsonArray>();
        uint8_t hCnt = 0;
        for (int idx = 0; idx < 16 && hCnt < 6; idx += 3) {
          if (idx < (int)hTimes.size() && idx < (int)hTemps.size() &&
              idx < (int)hRains.size() && idx < (int)hCodes.size()) {
            const char* ts = hTimes[idx] | "";
            tempW.hourly[hCnt].hour = (strlen(ts) >= 13) ? (uint8_t)atoi(ts + 11) : (uint8_t)(idx % 24);
            tempW.hourly[hCnt].tempC = (int8_t)roundf(hTemps[idx] | 0.0f);
            tempW.hourly[hCnt].rainProb = (uint8_t)constrain((int)(hRains[idx] | 0), 0, 100);
            tempW.hourly[hCnt].weatherCode = (uint8_t)(hCodes[idx] | 0);
            hCnt++;
          }
        }
        tempW.hourlyCount = hCnt;

        JsonArray dTimes = doc["daily"]["time"].as<JsonArray>();
        JsonArray dCodes = doc["daily"]["weather_code"].as<JsonArray>();
        JsonArray dMax   = doc["daily"]["temperature_2m_max"].as<JsonArray>();
        JsonArray dMin   = doc["daily"]["temperature_2m_min"].as<JsonArray>();
        JsonArray dRain  = doc["daily"]["precipitation_probability_max"].as<JsonArray>();
        uint8_t dCnt = 0;
        for (int d = 0; d < 7; d++) {
          if (d < (int)dTimes.size() && d < (int)dCodes.size() &&
              d < (int)dMax.size() && d < (int)dMin.size() && d < (int)dRain.size()) {
            const char* ds = dTimes[d] | "";
            int y = 2026, m = 1, day = 1;
            if (sscanf(ds, "%d-%d-%d", &y, &m, &day) == 3) {
              tempW.daily[dCnt].month = (uint8_t)m;
              tempW.daily[dCnt].day = (uint8_t)day;
              tempW.daily[dCnt].dow = calcDayOfWeek(y, m, day);
              tempW.daily[dCnt].tempMin = (int8_t)roundf(dMin[d] | 0.0f);
              tempW.daily[dCnt].tempMax = (int8_t)roundf(dMax[d] | 0.0f);
              tempW.daily[dCnt].rainProb = (uint8_t)constrain((int)(dRain[d] | 0), 0, 100);
              tempW.daily[dCnt].weatherCode = (uint8_t)(dCodes[d] | 0);
              dCnt++;
            }
          }
        }
        tempW.dailyCount = dCnt;

        tempW.valid = true;
        tempW.lastUpdate = millis();
        outW = tempW;
        ok = true;
      }
    } else if (httpCode == 429) {
      unsigned long retrySec = 1800UL;
      if (http.hasHeader("Retry-After")) {
        unsigned long parsed = strtoul(http.header("Retry-After").c_str(), nullptr, 10);
        if (parsed >= 900UL) retrySec = min(parsed, 21600UL);
      }
      openMeteoBlockedUntilMs = millis() + retrySec * 1000UL;
      Serial.printf("[WEATHER] Open-Meteo 429 -> cooldown %lus, fallback MET Norway\n", retrySec);
    } else {
      Serial.printf("[WEATHER] Open-Meteo HTTP %d -> fallback MET Norway\n", httpCode);
    }
    http.end();
    if (ok) return true;
  }

  return fetchMetNorwayForCoords(latCopy, lonCopy, outW);
}

inline int getFavLocCountSafe() {
  int cnt = 0;
  if (!netCfgMutex) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    xSemaphoreGive(netCfgMutex);
  }
  return cnt;
}

inline void fetchWeather() {
  if (WiFi.status() != WL_CONNECTED) return;

  String latCopy = WEATHER_LAT;
  String lonCopy = WEATHER_LON;
  if (!netCfgMutex) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
    xSemaphoreGive(netCfgMutex);
  } else {
    return;
  }

  WeatherInfo tempW;
  if (fetchWeatherForCoords(latCopy, lonCopy, tempW)) {
    if (!weatherMutex) {
      weather = tempW;
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      weather = tempW;
      xSemaphoreGive(weatherMutex);
    }
    weatherCacheSavePending = true;
  }
}

inline WeatherInfo getWeatherSnapshot();

#define WX_CACHE_MAGIC 0x57584331UL
struct WeatherCacheFile {
  uint32_t magic;
  char lat[16];
  char lon[16];
  WeatherInfo info;
};

inline void saveWeatherCacheOnCore1() {
  static unsigned long lastNvsWxSaveMs = 0;
  String latCopy = WEATHER_LAT;
  String lonCopy = WEATHER_LON;
  if (!netCfgMutex) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
    xSemaphoreGive(netCfgMutex);
  } else {
    return;
  }
  WeatherInfo snap = getWeatherSnapshot();
  if (!snap.valid) return;

  WeatherCacheFile cf = {};
  cf.magic = WX_CACHE_MAGIC;
  strlcpy(cf.lat, latCopy.c_str(), sizeof(cf.lat));
  strlcpy(cf.lon, lonCopy.c_str(), sizeof(cf.lon));
  cf.info = snap;

  if (sdCardMounted && !isOtaUpdating) {
    File wf = SD_MMC.open("/weather_cache.tmp", FILE_WRITE);
    if (wf) {
      size_t w = wf.write((const uint8_t*)&cf, sizeof(cf));
      wf.close();
      if (w == sizeof(cf)) atomicRenameOnSD("/weather_cache.tmp", "/weather_cache.bin");
      else SD_MMC.remove("/weather_cache.tmp");
    }
  }

  unsigned long now = millis();
  if (lastNvsWxSaveMs == 0 || (uint32_t)(now - lastNvsWxSaveMs) >= 1800000UL) {
    lastNvsWxSaveMs = now;
    prefs.begin("bedlight_wx", false);
    prefs.putBytes("wx", &cf, sizeof(cf));
    prefs.end();
  }
}

inline void loadWeatherCacheOnCore1() {
  String latCopy = WEATHER_LAT;
  String lonCopy = WEATHER_LON;
  if (!netCfgMutex) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
    xSemaphoreGive(netCfgMutex);
  }

  WeatherCacheFile cf = {};
  bool loaded = false;
  if (sdCardMounted && SD_MMC.exists("/weather_cache.bin")) {
    File f = SD_MMC.open("/weather_cache.bin", FILE_READ);
    if (f) {
      if (f.size() == sizeof(cf) && f.read((uint8_t*)&cf, sizeof(cf)) == sizeof(cf)) {
        loaded = true;
      }
      f.close();
    }
  }
  if (!loaded) {
    prefs.begin("bedlight_wx", true);
    if (prefs.getBytesLength("wx") == sizeof(cf)) {
      if (prefs.getBytes("wx", &cf, sizeof(cf)) == sizeof(cf)) {
        loaded = true;
      }
    }
    prefs.end();
  }
  if (loaded && cf.magic == WX_CACHE_MAGIC && cf.info.valid &&
      strcmp(cf.lat, latCopy.c_str()) == 0 && strcmp(cf.lon, lonCopy.c_str()) == 0) {
    cf.info.lastUpdate = millis();
    if (!weatherMutex) {
      weather = cf.info;
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      weather = cf.info;
      xSemaphoreGive(weatherMutex);
    }
    Serial.printf("[WEATHER] Khoi phuc cache (%.1fC, %d%%) tu SD/NVS\n", cf.info.temp, cf.info.humidity);
  }
}

inline bool fetchFavWeather(int idx) {
  if (idx < 0 || idx >= MAX_FAV_LOCATIONS || WiFi.status() != WL_CONNECTED) return false;
  String latCopy = "";
  String lonCopy = "";
  if (!netCfgMutex) {
    if (idx < favLocCount) {
      latCopy = favLocs[idx].lat;
      lonCopy = favLocs[idx].lon;
    }
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    if (idx < favLocCount) {
      latCopy = favLocs[idx].lat;
      lonCopy = favLocs[idx].lon;
    }
    xSemaphoreGive(netCfgMutex);
  } else {
    return false;
  }
  if (latCopy.length() == 0 || lonCopy.length() == 0) return false;

  WeatherInfo tempW;
  if (fetchWeatherForCoords(latCopy, lonCopy, tempW)) {
    int targetIdx = -1;
    if (!netCfgMutex) {
      for (int j = 0; j < favLocCount && j < MAX_FAV_LOCATIONS; j++) {
        if (favLocs[j].lat == latCopy && favLocs[j].lon == lonCopy) { targetIdx = j; break; }
      }
    } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      for (int j = 0; j < favLocCount && j < MAX_FAV_LOCATIONS; j++) {
        if (favLocs[j].lat == latCopy && favLocs[j].lon == lonCopy) { targetIdx = j; break; }
      }
      xSemaphoreGive(netCfgMutex);
    }
    if (targetIdx < 0) return false;

    if (!weatherMutex) {
      favWeather[targetIdx] = tempW;
      return true;
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      favWeather[targetIdx] = tempW;
      xSemaphoreGive(weatherMutex);
      return true;
    }
  }
  return false;
}

inline WeatherInfo getWeatherSnapshot() {
  WeatherInfo snap;
  if (!weatherMutex) {
    snap = weather;
  } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    snap = weather;
    xSemaphoreGive(weatherMutex);
  }
  return snap;
}

inline WeatherInfo getFavWeatherSnapshot(int idx) {
  WeatherInfo snap;
  if (idx < 0 || idx >= MAX_FAV_LOCATIONS) return snap;
  if (!weatherMutex) {
    snap = favWeather[idx];
  } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    snap = favWeather[idx];
    xSemaphoreGive(weatherMutex);
  }
  return snap;
}

inline WeatherInfo getActiveWeatherTabSnapshot(String& outName, bool& outIsHome, int& outIdx, int& outTotal) {
  int cnt = 0;
  String homeName = WEATHER_LOC_NAME;
  String favName = "";
  int reqIdx = weatherViewIndex;

  if (!netCfgMutex) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    homeName = netCfg.weatherName;
    if (reqIdx < 0 || reqIdx > cnt) reqIdx = 0;
    if (reqIdx > 0) favName = favLocs[reqIdx - 1].name;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    homeName = netCfg.weatherName;
    if (reqIdx < 0 || reqIdx > cnt) reqIdx = 0;
    if (reqIdx > 0) favName = favLocs[reqIdx - 1].name;
    xSemaphoreGive(netCfgMutex);
  } else {
    outTotal = 1;
    outIdx = 0;
    outIsHome = true;
    outName = homeName;
    return WeatherInfo();
  }

  weatherViewIndex = reqIdx;
  outTotal = cnt + 1;
  outIdx = reqIdx;
  outIsHome = (reqIdx == 0);
  outName = outIsHome ? homeName : favName;
  return outIsHome ? getWeatherSnapshot() : getFavWeatherSnapshot(reqIdx - 1);
}

inline String buildFavoritesJson() {
  JsonDocument doc;
  if (!netCfgMutex) {
    doc["updatedAt"] = favLocUpdatedAt;
    JsonArray arr = doc["items"].to<JsonArray>();
    for (int i = 0; i < favLocCount && i < MAX_FAV_LOCATIONS; i++) {
      JsonObject o = arr.add<JsonObject>();
      o["id"] = favLocs[i].id;
      o["name"] = favLocs[i].name;
      o["lat"] = favLocs[i].lat;
      o["lon"] = favLocs[i].lon;
    }
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    doc["updatedAt"] = favLocUpdatedAt;
    JsonArray arr = doc["items"].to<JsonArray>();
    for (int i = 0; i < favLocCount && i < MAX_FAV_LOCATIONS; i++) {
      JsonObject o = arr.add<JsonObject>();
      o["id"] = favLocs[i].id;
      o["name"] = favLocs[i].name;
      o["lat"] = favLocs[i].lat;
      o["lon"] = favLocs[i].lon;
    }
    xSemaphoreGive(netCfgMutex);
  } else {
    return "";
  }
  String out;
  serializeJson(doc, out);
  return out;
}

inline void saveFavoritesToNVSAndSD(const String& jsonStr, uint32_t updatedAt) {
  prefs.begin("bedlight_favs", false);
  prefs.putString("json", jsonStr);
  prefs.putULong("upd", updatedAt);
  prefs.end();

  if (sdCardMounted && !isOtaUpdating) {
    File wf = SD_MMC.open("/favorites.tmp", FILE_WRITE);
    if (wf) {
      size_t w = wf.print(jsonStr);
      wf.close();
      if (w > 0) atomicRenameOnSD("/favorites.tmp", "/favorites.json");
      else SD_MMC.remove("/favorites.tmp");
    }
  }
  Serial.printf("[FAV] Da luu %d vi tri ua thich vao NVS/SD (upd=%lu)\n", favLocCount, (unsigned long)updatedAt);
}

inline bool applyFavoritesJson(const String& jsonStr, bool persist, bool markFbDirty, bool allowOlder = false) {
  JsonDocument doc;
  if (deserializeJson(doc, jsonStr)) return false;

  JsonArray arr;
  bool hasArr = false;
  uint32_t incomingUpd = 0;
  if (doc.is<JsonArray>()) {
    arr = doc.as<JsonArray>();
    hasArr = true;
  } else if (doc.is<JsonObject>() && doc["items"].is<JsonArray>()) {
    arr = doc["items"].as<JsonArray>();
    incomingUpd = doc["updatedAt"] | 0;
    hasArr = true;
  } else if (doc.is<JsonObject>() && !doc["updatedAt"].isNull()) {
    // Firebase RTDB strips empty arrays (items: []), leaving only {"updatedAt": ...}
    incomingUpd = doc["updatedAt"] | 0;
    hasArr = false;
  } else {
    return false;
  }

  if (!allowOlder && incomingUpd > 0 && favLocUpdatedAt > 0 && incomingUpd <= favLocUpdatedAt) {
    return false;
  }

  FavLocationItem nextItems[MAX_FAV_LOCATIONS];
  int nextCnt = 0;
  if (hasArr) {
    for (JsonObject o : arr) {
      if (nextCnt >= MAX_FAV_LOCATIONS) break;
      String lat = o["lat"] | "";
      String lon = o["lon"] | "";
      lat.trim();
      lon.trim();
      if (!parseValidLatLon(lat, lon)) continue;

      String name = sanitizeWeatherLocName(String(o["name"] | ""));
      if (name.length() == 0) name = String("Vị trí ") + String(nextCnt + 1);

      String id = sanitizeFavId(String(o["id"] | ""));
      if (id.length() == 0) id = String("fav_") + String(nextCnt + 1);

      nextItems[nextCnt].id = id;
      nextItems[nextCnt].name = name;
      nextItems[nextCnt].lat = lat;
      nextItems[nextCnt].lon = lon;
      nextCnt++;
    }
  }

  uint32_t finalUpd = incomingUpd;
  if (finalUpd == 0) {
    time_t nowT = time(nullptr);
    finalUpd = (nowT > 1700000000) ? (uint32_t)nowT : (favLocUpdatedAt + 1);
  }

  FavLocationItem oldItems[MAX_FAV_LOCATIONS];
  int oldCnt = 0;
  uint32_t oldUpd = 0;
  if (!netCfgMutex) {
    oldCnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    oldUpd = favLocUpdatedAt;
    for (int i = 0; i < oldCnt; i++) oldItems[i] = favLocs[i];
    for (int i = 0; i < MAX_FAV_LOCATIONS; i++) {
      favLocs[i] = (i < nextCnt) ? nextItems[i] : FavLocationItem();
    }
    favLocCount = nextCnt;
    favLocUpdatedAt = finalUpd;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(200)) == pdTRUE) {
    oldCnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    oldUpd = favLocUpdatedAt;
    for (int i = 0; i < oldCnt; i++) oldItems[i] = favLocs[i];
    for (int i = 0; i < MAX_FAV_LOCATIONS; i++) {
      favLocs[i] = (i < nextCnt) ? nextItems[i] : FavLocationItem();
    }
    favLocCount = nextCnt;
    favLocUpdatedAt = finalUpd;
    xSemaphoreGive(netCfgMutex);
  } else {
    return false;
  }

  bool sameItems = (nextCnt == oldCnt);
  if (sameItems) {
    for (int i = 0; i < nextCnt; i++) {
      if (oldItems[i].id != nextItems[i].id || oldItems[i].name != nextItems[i].name ||
          oldItems[i].lat != nextItems[i].lat || oldItems[i].lon != nextItems[i].lon) {
        sameItems = false;
        break;
      }
    }
  }

  if (sameItems && finalUpd <= oldUpd) {
    return true;
  }

  if (!sameItems) {
    if (!weatherMutex) {
      WeatherInfo oldWx[MAX_FAV_LOCATIONS];
      for (int i = 0; i < oldCnt; i++) oldWx[i] = favWeather[i];
      for (int i = 0; i < MAX_FAV_LOCATIONS; i++) favWeather[i] = WeatherInfo();
      for (int i = 0; i < nextCnt; i++) {
        for (int j = 0; j < oldCnt; j++) {
          if (oldWx[j].valid && oldItems[j].lat == nextItems[i].lat && oldItems[j].lon == nextItems[i].lon) {
            favWeather[i] = oldWx[j];
            break;
          }
        }
      }
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
      WeatherInfo oldWx[MAX_FAV_LOCATIONS];
      for (int i = 0; i < oldCnt; i++) oldWx[i] = favWeather[i];
      for (int i = 0; i < MAX_FAV_LOCATIONS; i++) favWeather[i] = WeatherInfo();
      for (int i = 0; i < nextCnt; i++) {
        for (int j = 0; j < oldCnt; j++) {
          if (oldWx[j].valid && oldItems[j].lat == nextItems[i].lat && oldItems[j].lon == nextItems[i].lon) {
            favWeather[i] = oldWx[j];
            break;
          }
        }
      }
      xSemaphoreGive(weatherMutex);
    }
    if (weatherViewIndex > nextCnt) weatherViewIndex = 0;
  }

  if (persist) {
    String fj = buildFavoritesJson();
    if (fj.length() > 2) saveFavoritesToNVSAndSD(fj, finalUpd);
  }
  if (markFbDirty) {
    firebaseFavoritesDirtyFlag = true;
  }
  if (!sameItems) {
    favWeatherForceIdx = -2;
    weatherTabDirtyRedraw = true;
  }
  webStatusDirty = true;
  return true;
}

inline void loadFavoritesFromNVS() {
  prefs.begin("bedlight_favs", true);
  String saved = prefs.getString("json", "");
  prefs.end();
  if (saved.length() > 2) {
    applyFavoritesJson(saved, false, false, true);
    Serial.printf("[NVS] Da tai %d vi tri ua thich\n", favLocCount);
  }
}

inline void loadFavoritesFromSDIfEmpty() {
  if (favLocCount > 0 || !sdCardMounted || !SD_MMC.exists("/favorites.json")) return;
  File f = SD_MMC.open("/favorites.json", FILE_READ);
  if (!f) return;
  String raw = f.readString();
  f.close();
  if (raw.length() > 2) {
    applyFavoritesJson(raw, true, false, true);
    Serial.printf("[SD] Da khoi phuc %d vi tri ua thich tu /favorites.json\n", favLocCount);
  }
}

// =============================================================================
// --- 8. ĐỒNG BỘ THỜI GIAN NTP & PHÂN LOẠI KHUNG GIỜ ---
// =============================================================================
inline void syncNTPTime() {
  configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
  Serial.println("[NTP] Dang dong bo gio GMT+7...");
}

inline bool fetchCurrentTime(struct tm* outTime) {
  bool ok = getLocalTime(outTime, 0);
  if (ok) ntpSynced = true;
  return ok;
}

inline int getHour() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour;
}

inline int getMinuteOfDay() {
  struct tm timeinfo;
  if (!fetchCurrentTime(&timeinfo)) return -1;
  return timeinfo.tm_hour * 60 + timeinfo.tm_min;
}

inline int toMinuteOfDay(uint8_t h, uint8_t m) {
  return (int)h * 60 + (int)m;
}

inline bool isMinuteInRange(int curM, int startM, int endM) {
  if (curM < 0 || curM >= 1440) return false;
  if (startM == endM) return false;
  if (startM < endM) return (curM >= startM && curM < endM);
  return (curM >= startM || curM < endM);
}

inline bool isDeepSleepTime(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  return isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.curfewHour, settings.curfewMin),
                         toMinuteOfDay(settings.wakeHour, settings.wakeMin));
}

inline bool isNightTime(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return false;
  return !isDeepSleepTime(curMinOfDay) &&
         isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.nightHour, settings.nightMin),
                         toMinuteOfDay(settings.curfewHour, settings.curfewMin));
}

inline bool isEveningTime(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return false;
  return !isDeepSleepTime(curMinOfDay) &&
         !isNightTime(curMinOfDay) &&
         isMinuteInRange(curMinOfDay,
                         toMinuteOfDay(settings.eveningHour, settings.eveningMin),
                         toMinuteOfDay(settings.nightHour, settings.nightMin));
}

enum TimePeriod : uint8_t {
  PERIOD_UNKNOWN    = 0,
  PERIOD_DAY        = 1,
  PERIOD_EVENING    = 2,
  PERIOD_NIGHT      = 3,
  PERIOD_DEEP_SLEEP = 4
};

inline TimePeriod getTimePeriod(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return PERIOD_UNKNOWN;
  if (isDeepSleepTime(curMinOfDay)) return PERIOD_DEEP_SLEEP;
  if (isNightTime(curMinOfDay))     return PERIOD_NIGHT;
  if (isEveningTime(curMinOfDay))   return PERIOD_EVENING;
  return PERIOD_DAY;
}

inline const char* getActiveModeName(int curMinOfDay = -2) {
  if (curMinOfDay == -2) curMinOfDay = getMinuteOfDay();
  if (curMinOfDay < 0) return "Chưa có giờ NTP (Dự phòng)";
  if (isEveningTime(curMinOfDay)) return "Chiều tối: Sáng MAX";
  if (isNightTime(curMinOfDay))   return "Ban đêm: Sáng dịu";
  if (isDeepSleepTime(curMinOfDay)) return "Ngủ sâu: Khóa Radar";
  return "Ban ngày: Tắt";
}

// =============================================================================
// --- 9. ĐIỀU KHIỂN ĐÈN 10-BIT 24kHz GAMMA FADE NON-BLOCKING ---
// =============================================================================
inline void setTargetBrightness(int target, bool isManual = false, bool wakeLcd = true) {
  target = constrain(target, 0, MAX_BRIGHTNESS);
  targetBrightness = target;
  targetPwmDuty = logicalToGammaDuty(target);

  if (wakeLcd) wakeScreen();

  if (isManual) {
    if (target > 0) {
      systemActive = true;
      manualOverride = true;
      lampHoldEmpty = !radarOccupied;
      manualSleep = false;
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
      Serial.printf("[MANUAL] Bat den: %d/255 (PWM10: %d/1023)\n", target, targetPwmDuty);
    } else {
      manualOverride = false;
      lampHoldEmpty = false;
      if (!fanState) systemActive = false;
      if (radarOccupied) {
        manualSleep = true;
        Serial.println("[MANUAL] Tat den khi con nguoi (ManualSleep = TRUE)");
      }
    }
  } else {
    if (target > 0) {
      systemActive = true;
      Serial.printf("[AUTO] Radar bat den: %d/255\n", target);
    } else {
      lampHoldEmpty = false;
      if (!fanState) systemActive = false;
      Serial.println("[AUTO] Radar tat den (het countdown)");
    }
  }
}

inline void changeBrightness(int amount) {
  if (amount < 0 && targetBrightness <= 0) return;
  int newBr = constrain(targetBrightness + amount, 5, MAX_BRIGHTNESS);
  setTargetBrightness(newBr, true);
}

inline float currentPerceptualBr = 0.0f;

inline void updateLightFade() {
  static bool fadeActive = false;
  float targetF = (float)targetBrightness;

  if (currentPwmDuty == targetPwmDuty && fabsf(currentPerceptualBr - targetF) <= 0.15f) {
    fadeActive = false;
    return;
  }

  unsigned long now = millis();
  if (!fadeActive) {
    currentPerceptualBr = (currentPwmDuty <= 0) ? 0.0f : (float)gammaDutyToLogical(currentPwmDuty);
    fadeActive = true;
    lastFadeTime = now;
  }

  if (now - lastFadeTime >= FADE_INTERVAL_MS) {
    float dtSec = constrain((float)(now - lastFadeTime) / 1000.0f, 0.004f, 0.040f);
    lastFadeTime = now;

    // Fade trực tiếp trong không gian cảm nhận CIE 1931 L* -> mắt người thấy mượt đều từ 1%..100%
    float diff = targetF - currentPerceptualBr;
    float alpha = 1.0f - expf(-dtSec / 0.16f);
    float step = diff * alpha;
    float minStep = 35.0f * dtSec;
    if (fabsf(step) < minStep) step = copysignf(minStep, diff);

    if (fabsf(step) >= fabsf(diff) || fabsf(diff - step) <= 0.15f) {
      currentPerceptualBr = targetF;
      currentPwmDuty = targetPwmDuty;
      ledcWrite(PWM_CHANNEL, currentPwmDuty);
      currentBrightness = targetBrightness;
      fadeActive = false;
      updateRgbIndicator();
    } else {
      currentPerceptualBr += step;
      int nextDuty = ciePerceptualToDuty10(currentPerceptualBr);
      if (nextDuty != currentPwmDuty) {
        currentPwmDuty = nextDuty;
        ledcWrite(PWM_CHANNEL, currentPwmDuty);
      }
      currentBrightness = constrain((int)roundf(currentPerceptualBr), 0, MAX_BRIGHTNESS);
    }
  }
}

// =============================================================================
// --- 10. LOGIC BẬT / TẮT THEO KỊCH BẢN ---
// =============================================================================

inline void turnOnLightOnly(bool isManual = false) {
  int m = getMinuteOfDay();
  int targetLight = 0;

  if (m < 0) {
    targetLight = isManual ? MAX_BRIGHTNESS : max((int)settings.nightModeBr, (int)FALLBACK_NO_NTP_BR);
  } else if (isNightTime(m)) {
    targetLight = settings.nightModeBr;
  } else if (isEveningTime(m)) {
    targetLight = MAX_BRIGHTNESS;
  } else if (isDeepSleepTime(m)) {
    if (isManual) targetLight = settings.nightModeBr;
    else return;
  } else {
    if (isManual) targetLight = MAX_BRIGHTNESS;
  }

  if (targetLight > 0) {
    setTargetBrightness(targetLight, isManual);
  }
}

inline void systemTurnON(bool isManual = false) {
  int m = getMinuteOfDay();
  if (!isManual && isDeepSleepTime(m)) return;

  turnOnLightOnly(isManual);
  if (isManual) {
    setFan(true, true);
  } else if (!(settings.fanClimateAuto && hasValidRoomClimateSensors())) {
    if (!manualFanOffLock) setFan(true, false);
  } else {
    lastClimateFanChangeMs = 0;
  }
  systemActive = true;
}

inline void systemTurnOFF(bool isManual = false, bool wakeLcd = true) {
  setTargetBrightness(0, isManual, wakeLcd);
  setFan(false, isManual, wakeLcd);

  systemActive = false;
  fanClimateDriven = false;
  radarAbsentStartMs = 0;
  radarCountdownSec = -1;

  if (isManual) {
    manualOverride = false;
    manualFanOverride = false;
    manualFanOffLock = radarOccupied;
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    if (radarOccupied) {
      manualSleep = true;
      Serial.println("[MANUAL] Tat he thong khi con nguoi (ManualSleep = TRUE)");
    }
    setFftManualPower(false);
  }
}

// =============================================================================
// --- 10B. GỬI LỆNH ESP-NOW SANG ESP32-S3 FFT & THỰC THI 23 HÀNH ĐỘNG NÚT BẤM ---
// =============================================================================
inline unsigned long lastFftCmdSentMs = 0;
inline unsigned long lastFftCfgSyncMs = 0;

inline void readdFftEspNowPeer() {
  if (!fftPeerAdded) return;
  esp_now_peer_info_t peerInfo = {};
  memcpy(peerInfo.peer_addr, fftMac, 6);
  peerInfo.channel = 0;
  peerInfo.encrypt = false;
  if (esp_now_is_peer_exist(fftMac)) esp_now_del_peer(fftMac);
  esp_now_add_peer(&peerInfo);
}

inline void sendFftConfigSyncPacket(bool force = false) {
  unsigned long now = millis();
  if (!force && lastFftCfgSyncMs != 0 && (now - lastFftCfgSyncMs < 15000UL)) return;
  lastFftCfgSyncMs = now;

  WeatherInfo wSnap = getWeatherSnapshot();
  EspNowConfigPacket cfg = {};
  cfg.magic = ESPNOW_CFG_MAGIC;
  cfg.tempC = (int16_t)roundf(wSnap.temp);
  int maxR = max(wSnap.rainProb, (int)getUpcomingRainAlertPct(wSnap));
  cfg.rainProb = (uint8_t)constrain(maxR, 0, 100);
  cfg.wxValid = wSnap.valid ? 1 : 0;
  cfg.nightHour = settings.nightHour;
  cfg.curfewHour = settings.curfewHour;
  cfg.wakeHour = settings.wakeHour;
  cfg.nightMin = settings.nightMin;
  cfg.curfewMin = settings.curfewMin;
  cfg.wakeMin = settings.wakeMin;
  cfg.eveningHour = settings.eveningHour;
  cfg.eveningMin = settings.eveningMin;
  cfg.fftDayBr = 255;
  cfg.fftEveBr = settings.fftEveBr;
  cfg.fftNightBr = settings.fftNightBr;
  uint32_t sysNow = (uint32_t)time(nullptr);
  cfg.ntpEpoch = (wifiConnected && sysNow >= 1700000000UL) ? sysNow : 0;

  bool useBroadcast = (!fftPeerAdded || bedEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : fftMac;
  esp_now_send(targetMac, (const uint8_t*)&cfg, sizeof(cfg));
}

inline void sendFftCommand(uint8_t cmdType, int8_t param) {
  EspNowCommandPacket cmd = {};
  cmd.magic = ESPNOW_CMD_MAGIC;
  cmd.cmdType = cmdType;
  cmd.powerMode = fftPowerMode;

  int m = getMinuteOfDay();

  // 1. Sau giờ tắt tới sáng (Curfew / Giới nghiêm): TẮT LUÔN tới sáng mới bật lại
  bool isCurfew  = isDeepSleepTime(m); // Trả về false nếu m < 0 (chưa đồng bộ NTP)

  // 2. Từ đêm tới giờ tắt: CHẾ ĐỘ ĐÊM (ánh sáng ngủ dịu mắt)
  bool isNight   = isNightTime(m);

  // 3. Chiều tối (tối -> đêm)
  bool isEvening = isEveningTime(m);

  // 4. Trạng thái BẬT/TẮT & độ sáng tự động theo từng khung giờ (Ngủ sâu / Đêm / Tối / Ngày)
  if (isCurfew || !fftAutoActive || fftManualSleep) {
    cmd.autoTargetOn = 0;
    cmd.autoBrightness255 = 0;
  } else if (isNight) {
    if (settings.fftNightBr == 0) {
      cmd.autoTargetOn = 0;
      cmd.autoBrightness255 = 0;
    } else {
      // Từ đêm tới giờ tắt: giữ nguyên theme hiện tại, chỉ giảm độ sáng ngủ (autoTargetOn=2 -> cap maxHw=18)
      cmd.autoTargetOn = 2;
      cmd.autoBrightness255 = settings.fftNightBr;
    }
  } else if (isEvening) {
    if (settings.fftEveBr == 0) {
      cmd.autoTargetOn = 0;
      cmd.autoBrightness255 = 0;
    } else {
      cmd.autoTargetOn = 1;
      cmd.autoBrightness255 = settings.fftEveBr;
    }
  } else {
    // Ban ngày (từ giờ thức dậy -> chiều tối): Luôn bật FULL 100% (255)
    cmd.autoTargetOn = 1;
    cmd.autoBrightness255 = 255;
  }

  cmd.manualBrightness255 = fftManualBrightness;
  cmd.speedPercent = fftSpeedPercent;
  cmd.themeIndex = (param >= 0) ? param : fftThemeIndex;

  if (cmdType == CMD_SET_POWER_MODE) {
    cmd.powerMode = (uint8_t)param;
    fftPowerMode = (uint8_t)param;
  } else if (cmdType == CMD_SET_BRIGHTNESS) {
    cmd.manualBrightness255 = (uint8_t)param;
    fftManualBrightness = (uint8_t)param;
    cmd.powerMode = PWR_FORCE_ON;
    fftPowerMode = PWR_FORCE_ON;
  } else if (cmdType == CMD_SET_SPEED) {
    cmd.speedPercent = (uint8_t)param;
    fftSpeedPercent = (uint8_t)param;
  } else if (cmdType == CMD_SET_THEME) {
    cmd.themeIndex = param;
    fftThemeIndex = param;
    if (fftPowerMode == PWR_OFF) {
      cmd.powerMode = PWR_FORCE_ON;
      fftPowerMode = PWR_FORCE_ON;
    }
  } else if (cmdType == CMD_STEP_THEME) {
    cmd.themeIndex = param;
    if (fftPowerMode == PWR_OFF) {
      cmd.powerMode = PWR_FORCE_ON;
      fftPowerMode = PWR_FORCE_ON;
    }
  }

  if (cmdType != CMD_SYNC_HEARTBEAT) {
    lastFftCmdSentMs = millis();
  }

  bool useBroadcast = (!fftPeerAdded || bedEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : fftMac;
  if (useBroadcast && fftPeerAdded) {
    readdFftEspNowPeer();
  }
  esp_err_t err = esp_now_send(targetMac, (const uint8_t*)&cmd, sizeof(cmd));
  if (err != ESP_OK) {
    bedEspNowFails++;
    if (bedEspNowConsecFails < 255) bedEspNowConsecFails++;
    readdFftEspNowPeer();
  }
  sendFftConfigSyncPacket(cmdType != CMD_SYNC_HEARTBEAT);
}

inline void setAutoModeEnabled(bool enabled) {
  bool changed = (autoModeEnabled != enabled);
  autoModeEnabled = enabled;
  if (changed) saveAutoModeToNVS();

  if (enabled) {
    manualOverride = false;
    manualFanOverride = false;
    manualFanOffLock = false;
    lastClimateFanChangeMs = 0;
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    manualSleep = false;
    radarAbsentStartMs = 0;
    radarCountdownSec = -1;
    int m = getMinuteOfDay();
    bool curDeepSleep = isDeepSleepTime(m);
    if (radarOccupied && !curDeepSleep && !systemActive) {
      systemTurnON(false);
    }
    Serial.println("[AUTO DEN] Da BAT che do tu dong (Den ngu & Quat)");
  } else {
    lampHoldEmpty = false;
    fanHoldEmpty = false;
    if (!fftAutoEnabled) {
      radarAbsentStartMs = 0;
      radarCountdownSec = -1;
    }
    Serial.println("[AUTO DEN] Da TAT che do tu dong (Den ngu & Quat)");
  }
  resetDashboardCache();
}

inline void toggleAutoMode() {
  setAutoModeEnabled(!autoModeEnabled);
}

inline void setFftAutoEnabled(bool enabled) {
  bool changed = (fftAutoEnabled != enabled);
  fftAutoEnabled = enabled;
  if (changed) saveAutoModeToNVS();

  if (enabled) {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftManualSleep = false;
    fftPowerMode = PWR_AUTO_SYNC;
    int m = getMinuteOfDay();
    bool curDeepSleep = isDeepSleepTime(m);
    fftAutoActive = (radarOccupied && !curDeepSleep);
    lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
    sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
    Serial.println("[AUTO FFT] Da BAT che do tu dong (Bang LED Matrix FFT)");
  } else {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftManualSleep = false;
    fftAutoActive = false;
    fftPowerMode = lastFftTelemetry.isMatrixOn ? PWR_FORCE_ON : PWR_OFF;
    lastFftTelemetry.powerMode = fftPowerMode;
    sendFftCommand(CMD_SET_POWER_MODE, fftPowerMode);
    Serial.println("[AUTO FFT] Da TAT che do tu dong (Bang LED Matrix FFT)");
  }
  uiCache.initialized = false;
  fftTabDirtyRedraw = true;
  fftCache.initialized = false;
}

inline void toggleFftAutoMode() {
  setFftAutoEnabled(!fftAutoEnabled);
}

inline void setFftManualPower(bool on) {
  if (on) {
    fftManualOverride = true;
    fftHoldEmpty = !radarOccupied;
    fftManualSleep = false;
    fftPowerMode = PWR_FORCE_ON;
    lastFftTelemetry.powerMode = PWR_FORCE_ON;
    lastFftTelemetry.isMatrixOn = true;
    sendFftCommand(CMD_SET_POWER_MODE, PWR_FORCE_ON);
    Serial.printf("[MANUAL FFT] Bat tam thoi (AutoFFT van %s)\n", fftAutoEnabled ? "BAT" : "TAT");
  } else {
    fftManualOverride = false;
    fftHoldEmpty = false;
    fftAutoActive = false;
    if (fftAutoEnabled) {
      fftManualSleep = radarOccupied;
      fftPowerMode = PWR_AUTO_SYNC;
      lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
      lastFftTelemetry.isMatrixOn = false;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
      Serial.printf("[MANUAL FFT] Tat tam thoi (fftManualSleep=%d, AutoFFT van BAT)\n", fftManualSleep ? 1 : 0);
    } else {
      fftManualSleep = false;
      fftPowerMode = PWR_OFF;
      lastFftTelemetry.powerMode = PWR_OFF;
      lastFftTelemetry.isMatrixOn = false;
      sendFftCommand(CMD_SET_POWER_MODE, PWR_OFF);
      Serial.println("[MANUAL FFT] Tat (AutoFFT dang TAT)");
    }
  }
  uiCache.initialized = false;
}

inline void setFftManualBrightness(uint8_t br) {
  br = (uint8_t)constrain((int)br, 10, 255);
  fftManualOverride = true;
  fftHoldEmpty = !radarOccupied;
  fftManualSleep = false;
  fftManualBrightness = br;
  fftPowerMode = PWR_FORCE_ON;
  lastFftTelemetry.brightness255 = br;
  lastFftTelemetry.powerMode = PWR_FORCE_ON;
  lastFftTelemetry.isMatrixOn = true;
  sendFftCommand(CMD_SET_BRIGHTNESS, br);
  uiCache.initialized = false;
}

inline void stepScreenTab(int dir) {
  static const int kOrder[4] = {2, 5, 0, 3}; // Trái ngoài (GIF) <-> Thời tiết <-> Chính <-> Phải (FFT)
  if (currentTab == 2) stopGifPlayer();

  int pos = -1;
  for (int i = 0; i < 4; i++) {
    if (kOrder[i] == currentTab) { pos = i; break; }
  }
  int nextTab = 0;
  if (pos >= 0) {
    nextTab = kOrder[(pos + (dir < 0 ? 3 : 1)) % 4];
  }

  currentTab = nextTab;
  wakeScreen();
  lastUIDrawTime = 0;
  if (nextTab == 0) {
    resetDashboardCache();
  } else if (nextTab == 2) {
    startRandomGif(true);
  } else if (nextTab == 3) {
    fftTabDirtyRedraw = true;
    fftCache.initialized = false;
  } else if (nextTab == 5) {
    weatherTabDirtyRedraw = true;
  }
}

inline void executeAction(uint8_t actionId) {
  wakeScreen();
  switch (actionId) {
    case ACT_ID_LAMP_TOGGLE:
      if (targetBrightness > 0) setTargetBrightness(0, true);
      else turnOnLightOnly(true);
      break;

    case ACT_ID_FAN_TOGGLE:
      toggleFan(true);
      break;

    case ACT_ID_FAN_ON:
      setFan(true, true);
      break;

    case ACT_ID_NIGHT_MODE:
      // Toggle giữa Chế độ Ngủ đêm và Đèn Max 100%
      if (targetBrightness >= MAX_BRIGHTNESS - 15) {
        setTargetBrightness(settings.nightModeBr, true);
      } else {
        setTargetBrightness(MAX_BRIGHTNESS, true);
      }
      break;

    case ACT_ID_LAMP_MINUS:
      changeBrightness(-STEP_IR);
      break;

    case ACT_ID_LAMP_PLUS:
      changeBrightness(STEP_IR);
      break;

    case ACT_ID_LAMP_MAX:
      setTargetBrightness(MAX_BRIGHTNESS, true);
      break;

    case ACT_ID_OFF_ALL:
      systemTurnOFF(true);
      break;

    case ACT_ID_OPEN_GIF:
      currentTab = 2;
      startRandomGif(true);
      break;

    case ACT_ID_SD_TOGGLE:
      if (sdCardMounted) {
        ejectSDCard();
      } else {
        remountSDCard();
      }
      resetDashboardCache();
      break;

    case ACT_ID_FFT_POWER:
      setFftManualPower(!lastFftTelemetry.isMatrixOn);
      break;

    case ACT_ID_FFT_AUTO:
      toggleFftAutoMode();
      break;

    case ACT_ID_FFT_BR_UP:
      setFftManualBrightness((uint8_t)constrain((int)fftManualBrightness + 25, 10, 255));
      break;

    case ACT_ID_FFT_BR_DOWN:
      setFftManualBrightness((uint8_t)constrain((int)fftManualBrightness - 25, 10, 255));
      break;

    case ACT_ID_FFT_SPD_UP:
      fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent + 15, 10, 200);
      sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
      break;

    case ACT_ID_FFT_SPD_DOWN:
      fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent - 15, 10, 200);
      sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
      break;

    case ACT_ID_FFT_THEME_PREV:
      sendFftCommand(CMD_STEP_THEME, -1);
      break;

    case ACT_ID_FFT_THEME_NEXT:
      sendFftCommand(CMD_STEP_THEME, 1);
      break;

    case ACT_ID_FFT_THEME_0:
      sendFftCommand(CMD_SET_THEME, 0);
      break;

    case ACT_ID_FFT_THEME_1:
      sendFftCommand(CMD_SET_THEME, 1);
      break;

    case ACT_ID_FFT_THEME_2:
      sendFftCommand(CMD_SET_THEME, 2);
      break;

    case ACT_ID_FFT_THEME_3:
      sendFftCommand(CMD_SET_THEME, 3);
      break;

    case ACT_ID_FFT_THEME_4:
      sendFftCommand(CMD_SET_THEME, 4);
      break;

    case ACT_ID_FFT_THEME_5:
      sendFftCommand(CMD_SET_THEME, 5);
      break;

    case ACT_ID_FFT_THEME_6:
      sendFftCommand(CMD_SET_THEME, 6);
      break;

    case ACT_ID_FFT_THEME_7:
      sendFftCommand(CMD_SET_THEME, 7);
      break;

    case ACT_ID_FFT_NIGHT:
      // Toggle giữa Độ sáng ngủ đêm (FFT_NIGHT_LOGIC_BR) và Max sáng (255) cho FFT
      setFftManualBrightness((fftManualBrightness >= 220) ? FFT_NIGHT_LOGIC_BR : 255);
      break;

    case ACT_ID_AUTO_TOGGLE:
      toggleAutoMode();
      break;

    case ACT_ID_SCREEN_LEFT:
      stepScreenTab(-1);
      break;

    case ACT_ID_SCREEN_RIGHT:
      stepScreenTab(+1);
      break;

    case ACT_ID_TOGGLE_HEALTH:
      if (currentTab == 6) {
        currentTab = 0;
        resetDashboardCache();
        lastUIDrawTime = 0;
      } else {
        if (currentTab == 2) stopGifPlayer();
        currentTab = 6;
        healthTabDirtyRedraw = true;
        lastUIDrawTime = 0;
      }
      break;
  }
}

// =============================================================================
// --- 11. BỘ GIẢI MÃ FRAME UART HLK-LD2410C + COUNTDOWN TẮT ĐÈN ---
// =============================================================================
inline void pollRadarUART() {
  static uint8_t rxBuf[96];
  static uint8_t rxLen = 0;
  static unsigned long radarDropStartMs = 0;
  static unsigned long lastUartWarnMs = 0;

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
}

inline void processRadarPresenceAndCountdown(int curMinOfDay) {
  pollRadarUART();
  unsigned long now = millis();
  bool curDeepSleep = isDeepSleepTime(curMinOfDay);

  static bool prevInit = false;
  static bool prevAutoEn = true;
  static bool prevFftAutoEn = true;
  static bool prevManualOvr = false;
  static bool prevManualFanOvr = false;
  static bool prevFftManualOvr = false;
  if (!prevInit) {
    prevInit = true;
    prevAutoEn = autoModeEnabled;
    prevFftAutoEn = fftAutoEnabled;
    prevManualOvr = manualOverride;
    prevManualFanOvr = manualFanOverride;
    prevFftManualOvr = fftManualOverride;
  }

  // Nếu đang trong giờ ngủ sâu (curfew -> wake): khóa tự động FFT nếu đang bật
  if (curDeepSleep && fftAutoEnabled && fftAutoActive) {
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
        if (autoModeEnabled && !manualSleep) {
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

    // Bảng LED FFT đi theo công tắc riêng fftAutoEnabled, fftManualSleep & fftManualOverride
    if (fftAutoEnabled && !curDeepSleep && !fftManualSleep && !fftManualOverride && !fftAutoActive) {
      fftAutoActive = true;
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else {
    bool lampNeedsAutoOff = autoModeEnabled && (targetBrightness > 0) && !lampHoldEmpty;
    bool fanNeedsAutoOff  = autoModeEnabled && fanState && !fanHoldEmpty;
    bool bedNeedsOff      = lampNeedsAutoOff || fanNeedsAutoOff;
    bool fftNeedsOff      = fftAutoEnabled && (fftAutoActive || fftManualOverride || (fftPowerMode == PWR_FORCE_ON)) && !fftHoldEmpty;
    bool sleepNeedsReset  = manualSleep || fftManualSleep;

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
                            (!prevFftManualOvr && fftManualOverride);
    if (radarContinuousAbsentStartMs == 0 || autoJustDisabled) {
      radarContinuousAbsentStartMs = now;
    }

    bool needBedReenable = (!autoModeEnabled || manualOverride || manualFanOverride || manualFanOffLock || manualSleep || lampHoldEmpty || fanHoldEmpty);
    bool needFftReenable = (!fftAutoEnabled || fftManualOverride || fftManualSleep || fftHoldEmpty || fftPowerMode != PWR_AUTO_SYNC);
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
}

inline void processScheduleTransitions(int curMinOfDay) {
  static TimePeriod lastPeriod = PERIOD_UNKNOWN;
  TimePeriod curPeriod = getTimePeriod(curMinOfDay);
  if (curPeriod == PERIOD_UNKNOWN) return;
  if (curPeriod == lastPeriod) return;

  TimePeriod prevPeriod = lastPeriod;
  lastPeriod = curPeriod;

  if (curPeriod == PERIOD_DEEP_SLEEP) {
    if (autoModeEnabled && (systemActive || targetBrightness > 0 || fanState)) {
      systemTurnOFF(false, false);
      manualOverride = false;
      manualFanOverride = false;
      lampHoldEmpty = false;
      fanHoldEmpty = false;
    }
    manualFanOffLock = false;
    fanClimateDriven = false;
    lastClimateFanChangeMs = 0;
    if (fftAutoEnabled) {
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
    manualSleep = false;
    fftManualSleep = false;
    manualFanOffLock = false;
    lastClimateFanChangeMs = 0;
  }

  bool fftWakeSynced = false;
  if (prevPeriod == PERIOD_DEEP_SLEEP && fftAutoEnabled) {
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
    if (autoModeEnabled && !manualOverride && targetBrightness > 0) {
      setTargetBrightness(0, false, false);
    }
    if (prevPeriod == PERIOD_DEEP_SLEEP && radarOccupied) {
      if (autoModeEnabled && !fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
      if (fftAutoEnabled && !fftManualOverride && !fftAutoActive) {
        fftAutoActive = true;
      }
    }
    if (fftAutoEnabled && !fftManualOverride && !fftWakeSynced) {
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else if (curPeriod == PERIOD_EVENING) {
    if (radarOccupied && autoModeEnabled && !manualSleep && !manualOverride) {
      if (targetBrightness < MAX_BRIGHTNESS) {
        setTargetBrightness(MAX_BRIGHTNESS, false, false);
      }
      if (!fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
    }
    if (radarOccupied && fftAutoEnabled && !fftManualSleep && !fftManualOverride) {
      fftAutoActive = true;
      if (!fftWakeSynced) sendFftCommand(CMD_SYNC_HEARTBEAT);
    } else if (fftWakeSynced) {
      sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  } else if (curPeriod == PERIOD_NIGHT) {
    if (radarOccupied && autoModeEnabled && !manualSleep && !manualOverride) {
      if (targetBrightness != settings.nightModeBr) {
        setTargetBrightness(settings.nightModeBr, false, false);
      }
      if (!fanState && !manualFanOverride && !manualFanOffLock) {
        if (settings.fanClimateAuto && hasValidRoomClimateSensors()) {
          lastClimateFanChangeMs = 0;
        } else {
          setFan(true, false, false);
        }
      }
    }
    if (fftAutoEnabled && !fftManualOverride) {
      if (radarOccupied && !fftManualSleep) fftAutoActive = true;
      if (!fftWakeSynced) sendFftCommand(CMD_SYNC_HEARTBEAT);
    }
  }
}

// =============================================================================
// --- 11B. TỰ ĐỘNG QUẠT THEO NHIỆT ĐỘ (SHT45) & CO2 (SCD40) ---
// =============================================================================
inline void processClimateFanAutomation(int curMinOfDay) {
  static unsigned long lastEvalMs = 0;
  unsigned long now = millis();
  if (lastEvalMs != 0 && (now - lastEvalMs < 500UL)) return;
  lastEvalMs = now;

  if (!autoModeEnabled) {
    strlcpy(fanAutoReason, "Tắt Auto chung", sizeof(fanAutoReason));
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

inline void setSleepTimerMinutes(int minutes) {
  if (minutes <= 0) {
    sleepTimerEndMs = 0;
    sleepTimerFadeStartBr = 0;
    return;
  }
  sleepTimerEndMs = millis() + (unsigned long)minutes * 60000UL;
  sleepTimerFadeStartBr = targetBrightness;
  lastSleepFadeStepMs = 0;
}

inline void processSleepTimer() {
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

// Tự động bật GIF Screensaver vào ban ngày/tối, giảm sáng ban đêm, hoặc tắt hẳn đèn nền lúc ngủ sâu
inline void updateScreenBrightness(int curMinOfDay = -2) {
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

// Nháy dịu LED RGB khi mưa >= 70% (xanh dương) hoặc CO2 >= 1200 ppm (cam-đỏ ấm), trừ giờ ngủ sâu
inline void updateRainAlertRgbPulse(int curMinOfDay, const WeatherInfo& w) {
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

#endif