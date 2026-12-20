#ifndef DEVICE_H
#define DEVICE_H

#include "Config.h"

// =============================================================================
// --- 8. ĐỒNG BỘ THỜI GIAN NTP & PHÂN LOẠI KHUNG GIỜ ---
// =============================================================================
void syncNTPTime();

bool fetchCurrentTime(struct tm* outTime);

int getHour();

int getMinuteOfDay();

int toMinuteOfDay(uint8_t h, uint8_t m);

bool isMinuteInRange(int curM, int startM, int endM);

bool isDeepSleepTime(int curMinOfDay = -2);

bool isNightTime(int curMinOfDay = -2);

bool isNightToWakeWindow(int curMinOfDay = -2);

bool isEveningTime(int curMinOfDay = -2);

enum TimePeriod : uint8_t {
  PERIOD_UNKNOWN    = 0,
  PERIOD_DAY        = 1,
  PERIOD_EVENING    = 2,
  PERIOD_NIGHT      = 3,
  PERIOD_DEEP_SLEEP = 4
};

TimePeriod getTimePeriod(int curMinOfDay = -2);

const char* getActiveModeName(int curMinOfDay = -2);

// =============================================================================
// --- 9. ĐIỀU KHIỂN ĐÈN 10-BIT 24kHz GAMMA FADE NON-BLOCKING ---
// =============================================================================
void setTargetBrightness(int target, bool isManual = false, bool wakeLcd = true, bool slowLuxFade = false);

void changeBrightness(int amount);

inline float currentPerceptualBr = 0.0f;

void updateLightFade();

// =============================================================================
// --- 10. LOGIC BẬT / TẮT THEO KỊCH BẢN ---
// =============================================================================

void turnOnLightOnly(bool isManual = false);

void systemTurnON(bool isManual = false);

void systemTurnOFF(bool isManual = false, bool wakeLcd = true);

// =============================================================================
// --- 10B. GỬI LỆNH ESP-NOW SANG ESP32-S3 FFT & THỰC THI 23 HÀNH ĐỘNG NÚT BẤM ---
// =============================================================================
inline unsigned long lastFftCmdSentMs = 0;
inline unsigned long lastFftCfgSyncMs = 0;

void readdFftEspNowPeer();

void sendFftConfigSyncPacket(bool force = false);

void sendFftCommand(uint8_t cmdType, int8_t param = 0);

void setAutoModeEnabled(bool enabled);

void toggleAutoMode();

void setFftAutoEnabled(bool enabled);

void toggleFftAutoMode();

void setBedTempManual(bool enabled);

void setFftTempManual(bool enabled);

void setFftManualPower(bool on);

void setFftManualBrightness(uint8_t br);

void stepScreenTab(int dir);

void executeAction(uint8_t actionId);


#endif // DEVICE_H
