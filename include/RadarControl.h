#ifndef RADAR_CONTROL_H
#define RADAR_CONTROL_H

#include "Config.h"

// =============================================================================
// --- 11. BỘ GIẢI MÃ FRAME UART HLK-LD2410C + COUNTDOWN TẮT ĐÈN ---
// =============================================================================
void pollRadarUART();

void processRadarPresenceAndCountdown(int curMinOfDay);

void processScheduleTransitions(int curMinOfDay);

// =============================================================================
// --- 11B. TỰ ĐỘNG QUẠT THEO NHIỆT ĐỘ (SHT45) & CO2 (SCD40) ---
// =============================================================================
void processClimateFanAutomation(int curMinOfDay);

// =============================================================================
// --- 11C. CẢM BIẾN ÁNH SÁNG VEML7700, TỰ HIỆU CHUẨN & ADAPTIVE DIMMING ---
// =============================================================================
void updateRoomLuxFromEnvPacket(unsigned long now);

bool startLuxCalibration();

void abortLuxCalibration(const char* reason);

void processLuxCalibration();

int computeAdaptiveLampTarget(int curMinOfDay, bool forManualToggle = false);

void processLuxAdaptiveAutomation(int curMinOfDay);

void computeSuggestedLuxCurve(bool isFft, uint8_t outPct[LUX_CURVE_POINTS], bool* outHasDiff = nullptr);

void processLuxLearning(int curMinOfDay);

bool applyLuxLearnAction(const char* act);

void setSleepTimerMinutes(int minutes);

void processSleepTimer();

// Tự động bật GIF Screensaver vào ban ngày/tối, giảm sáng ban đêm, hoặc tắt hẳn đèn nền lúc ngủ sâu
void updateScreenBrightness(int curMinOfDay = -2);

// Nháy dịu LED RGB khi mưa >= 70% (xanh dương) hoặc CO2 >= 1200 ppm (cam-đỏ ấm), trừ giờ ngủ sâu
void updateRainAlertRgbPulse(int curMinOfDay, const WeatherInfo& w);


#endif // RADAR_CONTROL_H
