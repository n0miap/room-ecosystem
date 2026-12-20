#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <atomic>
#include <math.h>
#include <time.h>
#include <esp_system.h>
#include <WiFi.h>
#include <Preferences.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>
#include "HardwarePins.h"
#include "AppTypes.h"

#if __has_include("Secrets.h")
#include "Secrets.h"
#endif
#ifndef WIFI_DEFAULT_SSID
#define WIFI_DEFAULT_SSID ""
#endif
#ifndef WIFI_DEFAULT_PASS
#define WIFI_DEFAULT_PASS ""
#endif
#ifndef OTA_PASSWORD
#define OTA_PASSWORD ""
#endif
#ifndef DEVICE_API_TOKEN
#define DEVICE_API_TOKEN ""
#endif
#ifndef HOME_LAT
#define HOME_LAT "10.7769"
#endif
#ifndef HOME_LON
#define HOME_LON "106.7009"
#endif
#ifndef HOME_LOC_NAME
#define HOME_LOC_NAME "TP.HCM"
#endif

#define WEATHER_LAT         HOME_LAT
#define WEATHER_LON         HOME_LON
#define WEATHER_LOC_NAME    HOME_LOC_NAME

inline const char* ssid = WIFI_DEFAULT_SSID;
inline const char* pass = WIFI_DEFAULT_PASS;

// Mã Remote IR mặc định
inline constexpr unsigned long CODE_POWER_BTN = 0xFD020707;
inline constexpr unsigned long CODE_TANG      = 0xF8070707;
inline constexpr unsigned long CODE_GIAM      = 0xF40B0707;
inline constexpr unsigned long CODE_NGU       = 0xF00F0707;
inline constexpr unsigned long CODE_QUAT_0    = 0x47B80707;
inline constexpr unsigned long CODE_QUAT_1    = 0xFB040707;
inline constexpr unsigned long CODE_EXIT      = 0xFE010707;

// Hardware singletons (định nghĩa tại src/AppState.cpp)
extern Preferences prefs;
extern Adafruit_NeoPixel rgbLed;
extern HardwareSerial radarSerial;

// Trạng thái Node FFT lưu trên Bedlight
inline uint8_t fftMac[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
inline bool fftPeerAdded = false;
inline bool fftNodeOnline = false;
inline unsigned long lastFftTelemetryMs = 0;
inline EspNowTelemetryPacket lastFftTelemetry = {};
inline uint8_t fftPowerMode = PWR_AUTO_SYNC;
inline uint8_t fftManualBrightness = 180;
inline uint8_t fftSpeedPercent = 100;
inline int8_t fftThemeIndex = 0;
inline unsigned long lastFftHeartbeatMs = 0;
inline EspNowHealthPacket lastFftHealth = {};
inline unsigned long lastFftHealthMs = 0;
inline bool fftHealthOnline = false;
inline std::atomic<uint8_t> bedEspNowConsecFails{0};
inline uint8_t bedSavedWifiChannel = 0;
inline EspNowEnvPacket lastFftEnv = {};
inline unsigned long lastFftEnvMs = 0;
inline bool fftEnvOnline = false;

// Trạng thái cảm biến ánh sáng VEML7700 & Tự hiệu chuẩn / Adaptive Dimming
inline bool          roomLuxValid = false;
inline float         roomRawLux = 0.0f;
inline float         roomAmbientLux = 0.0f;
inline float         roomFftViewLux = 0.0f;
inline bool          manualLampLuxFollow = false;
inline bool          manualFftLuxFollow  = false;
inline bool          lampFadeSlow = false;
inline unsigned long luxBlankUntilMs = 0;
inline unsigned long lastVemlSampleMs = 0;
inline bool          luxFftAdaptiveActive = false;
inline uint8_t       luxFftAdaptiveHw = 0;
inline uint8_t       luxCalState = 0; // 0=idle, 1=running, 2=ok, 3=fail
inline char          luxCalMsg[64] = "Chua hieu chuan";
inline bool          luxCalInternalDriving = false;
inline LuxLearnData  luxLearn = {};
inline uint16_t      luxLearnLampDwellSec = 0;
inline uint16_t      luxLearnFftDwellSec  = 0;
inline bool          luxLearnPaused        = false;
inline bool          luxLearnLampSceneLock = false;
inline bool          luxLearnFftSceneLock  = false;
inline float         luxNightBlend         = 0.0f;

// Cấu hình & trạng thái chung giữa các module
inline RuntimeNetConfig netCfg = {ssid, pass, WEATHER_LAT, WEATHER_LON, WEATHER_LOC_NAME, false};
inline SemaphoreHandle_t netCfgMutex = nullptr;
inline FavLocationItem favLocs[MAX_FAV_LOCATIONS];
inline int favLocCount = 0;
inline uint32_t favLocUpdatedAt = 0;
inline WeatherInfo favWeather[MAX_FAV_LOCATIONS];
inline volatile int weatherViewIndex = 0;
inline std::atomic<int> favWeatherForceIdx{-1};
inline volatile bool firebaseFavoritesDirtyFlag = false;
inline std::atomic<bool> firebaseFavoritesPullNow{true};
inline bool webStatusDirty = false;
inline std::atomic<bool> fbStatusDirty{true};
inline std::atomic<bool> fbIdleSleepMode{false};
inline std::atomic<uint32_t> fbFastWindowUntilMs{0};
inline std::atomic<bool> sdCardMounted{false};
inline volatile bool isOtaUpdating = false;
inline volatile bool sdBusyTransfer = false;
inline volatile bool cloudBackupInProgress = false;
inline volatile bool firebaseIrDirtyFlag = false;
inline volatile bool firebaseLogsDirtyFlag = false;

// Giám sát sức khỏe & nhật ký sự cố
inline uint32_t bedBootCount = 0;
inline uint8_t  bedResetReason = 0;
inline std::atomic<uint16_t> bedWifiDrops{0};
inline std::atomic<uint16_t> bedFbFails{0};
inline std::atomic<uint16_t> bedEspNowFails{0};
inline volatile uint16_t bedVoiceErrors = 0;

inline HealthLogEntry healthLogBuf[HEALTH_LOG_CAP] = {};
inline int healthLogCount = 0;
inline int healthLogHead = 0;
inline HealthLogEntry healthSdQueue[HEALTH_SD_Q_CAP] = {};
inline int healthSdHead = 0;
inline int healthSdTail = 0;
inline SemaphoreHandle_t healthMutex = nullptr;
inline volatile bool firebaseHealthDirtyFlag = false;
inline volatile bool healthTabDirtyRedraw = true;
inline volatile bool healthTabDataDirty = true;

extern uint8_t dashboardSlots[5];
extern IrKeyItem irKeys[TOTAL_IR_KEYS];

// Helpers định nghĩa trong src/AppState.cpp
void fbNoteActiveWindow(uint32_t durationMs = 60000UL);
extern unsigned long lastUserAwakeInteractMs;
void noteUserAwakeInteraction();
String sanitizeWeatherLocName(String raw);
bool parseValidLatLon(const String& latStr, const String& lonStr);
String sanitizeFavId(String raw);
void appendHealthEvent(const char* dev, const char* lvl, const char* msg);

#endif // CONFIG_H
