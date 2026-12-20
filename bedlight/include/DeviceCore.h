#ifndef DEVICE_CORE_H
#define DEVICE_CORE_H

#include "Config.h"
#include "DisplayDriver.h"

// =============================================================================
// --- 1. KHỞI TẠO ĐỐI TƯỢNG PHẦN CỨNG & LƯU TRỮ NVS ---
// =============================================================================
// lcd (LGFX) được khai báo extern trong DisplayDriver.h và định nghĩa trong AppState.cpp

// SEN0539-EN (DFRobot_DF2301Q) chạy cố định trên I2C (0x64)

// Radar HLK-LD2410C chạy trên UART1 (IO44 RX, IO43 TX)

// settings được khai báo extern trong DisplayDriver.h và định nghĩa trong AppState.cpp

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
inline bool manualLampOffLock = false;      // Người dùng chủ động tắt đèn khi đang có người -> Auto đèn không bật đè (không ảnh hưởng quạt)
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
inline bool bedTempManual = false;       // Thủ công tạm thời cho Đèn & Quạt (RAM-only, tự hủy sau 1h rời phòng hoặc reboot)
inline bool fftTempManual = false;       // Thủ công tạm thời cho LED FFT (RAM-only, tự hủy sau 1h rời phòng hoặc reboot)
#define FFT_NIGHT_LOGIC_BR 60            // Mức sáng logic chế độ ngủ đêm thủ công cho FFT (PWR_FORCE_ON, maxHw=80)
#define FFT_NIGHT_AUTO_BR  160           // Mức sáng logic chế độ ngủ đêm Auto cho FFT (~hwBr 8/255 trong cap FFT_MAX_HW_BRIGHTNESS_NIGHT=18)

// Thời tiết + Mutex đa nhân
inline WeatherInfo weather;
inline std::atomic<bool> weatherForceRefresh{false};
inline SemaphoreHandle_t weatherMutex = nullptr;

// Màn hình & Cảm ứng (extern trong DisplayDriver.h, định nghĩa tại AppState.cpp)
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
void loadIrCodesFromPrefsSafely();

void loadSettingsFromNVS();

void saveAutoModeToNVS();

void saveWeatherLocToNVS(const String& lat, const String& lon, const String& locName);

void saveBedWifiChannelIfChanged(uint8_t ch);

void saveSettingsToNVS();

void saveButtonSlotsToNVS();

void saveIrKeysToNVS();

void resetIrKeysToDefault();

void reloadIrKeysFromNVS();


void resetSettingsToDefault();

void resetFftSettingsToDefault();

void resetClimateSettingsToDefault();

void resetSleepSettingsToDefault();

void resetLuxSettingsToDefault(bool resetCal = false);

void loadLuxLearnFromNVS();

void saveLuxLearnToNVS();

void stepScheduleTime15m(uint8_t& hour, uint8_t& min);


// =============================================================================
// --- 4. HÀM TÍNH BÙ GAMMA CHUẨN CIE 1931 L* (8-BIT 0..255 -> 10-BIT 18..1023) ---
// =============================================================================
float cieLstarToLuminance(float p255);

int ciePerceptualToDuty10(float p255);

const uint16_t* getCieDutyLut();

int logicalToGammaDuty(int br255);

int gammaDutyToLogical(int duty10);

// =============================================================================
// --- 5. ĐIỀU KHIỂN ĐÈN LED RGB ONBOARD (WS2812 - IO42) ---
// =============================================================================
void setRgb(uint8_t r, uint8_t g, uint8_t b);

void updateRgbIndicator();

// =============================================================================
// --- 6. ĐIỀU KHIỂN QUẠT (ON / OFF) ---
// =============================================================================
void setFan(bool on, bool isManual = false, bool wakeLcd = true);

bool hasValidRoomClimateSensors();

void toggleFan(bool isManual = true);


#endif // DEVICE_CORE_H
