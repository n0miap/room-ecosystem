#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <ArduinoOTA.h>
#include <time.h>
#include <math.h>
#include <IRremote.hpp>
#include <DFRobot_DF2301Q.h>
#pragma pack() // BẮT BUỘC: Vá lỗi thư viện DFRobot_DF2301Q để sót #pragma pack(1)
#include <Adafruit_NeoPixel.h>

// =============================================================================
// --- 1. THÔNG TIN WIFI, OTA & ĐỒNG BỘ GIỜ NTP ---
// =============================================================================
inline const char* ssid = "Vinh Phu";
inline const char* pass = "apua2007";
#define OTA_HOSTNAME        "esp32-s3-bedlight"
#define WIFI_RETRY_MS       30000  // Kiểm tra kết nối lại WiFi mỗi 30 giây

// =============================================================================
// --- 2. SƠ ĐỒ CHÂN (PINOUT) BO MẠCH 2.8" ESP32-S3 DISPLAY (LCDWiki ES3C28P) ---
// =============================================================================
// Giắc cắm mở rộng GPIO (Expand Socket 1.25mm 4-Pin: IO2, IO3, IO14, IO21):
#define MOSFET_PIN          2    // IO2: Điều khiển MOSFET độ sáng đèn ngủ (PWM 11-bit)
#define IR_RECEIVE_PIN      3    // IO3: Mắt nhận tín hiệu hồng ngoại (IR Remote)
#define HLK_OUT_PIN         14   // IO14: Chân OUT dự phòng của Radar (nếu có nối kèm)
#define FAN_PIN             21   // IO21: Điều khiển Rơ-le / MOSFET Bật-Tắt Quạt
#define RELAY_ON            HIGH // Mức kích hoạt bật quạt (HIGH hoặc LOW tùy module relay)
#define RELAY_OFF           LOW

// Cảm biến Giọng nói DFRobot SEN0539-EN (DF2301Q) cố định dùng I2C:
// Cắm chung vào cổng I2C (SDA = IO16, SCL = IO15) ở địa chỉ 0x64
#define VOICE_I2C_ADDR      0x64

// Cảm biến Radar HLK-LD2410C dùng 2 chân UART (cắm cổng UART 4P trên bo):
// - Nối chân TX của Radar -> IO44 (RADAR_RX_PIN)
// - Nối chân RX của Radar -> IO43 (RADAR_TX_PIN)
#define RADAR_RX_PIN        44
#define RADAR_TX_PIN        43
#define RADAR_BAUD          256000 // Baudrate mặc định của HLK-LD2410C

// Đèn LED RGB WS2812 onboard (IO42) & Đèn nền LCD (IO45)
#define RGB_LED_PIN         42
#define NUM_LEDS            1
#define LCD_BL_PIN          45

// =============================================================================
// --- 3. CẤU HÌNH PWM 11-BIT (0..2047) + BÙ GAMMA 2.2 CHO ĐÈN NGỦ ---
// =============================================================================
#define PWM_FREQ            20000 
#define PWM_CHANNEL         0      
#define PWM_RESOLUTION      11     // 11-bit (0..2047) mượt gấp 8 lần 8-bit ở vùng tối
#define PWM_MAX_DUTY        2047
#define GAMMA_VALUE         2.2f

// Mức độ sáng logic hiển thị & điều khiển (0..255)
#define MAX_BRIGHTNESS      255
#define STEP_VOICE          40
#define STEP_IR             25
#define FADE_INTERVAL_MS    2      // Chu kỳ cập nhật nội suy PWM 11-bit (ms)

// Quản lý đèn nền màn hình LCD
#define LCD_BRIGHT_ACTIVE   220
#define LCD_BRIGHT_DIMMED   15
#define LCD_DIM_TIMEOUT_MS  25000  // Sau 25 giây không thao tác tự giảm sáng màn hình

// =============================================================================
// --- 4. GIÁ TRỊ MẶC ĐỊNH CHO RADAR & KỊCH BẢN (SỬA Ở ĐÂY HOẶC TRÊN MÀN HÌNH) ---
// =============================================================================
// Các giá trị dưới đây là mặc định lần đầu nạp code. Sau khi bạn chỉnh trên
// Tab [CAI DAT] của màn hình cảm ứng và bấm [LUU FLASH], mạch sẽ ưu tiên dùng
// thông số đã lưu trong Flash (NVS).
#define DEFAULT_RADAR_MAX_DIST_CM   250 // Khoảng cách tối đa tính là có người (cm). Vượt ngưỡng này coi như OFF
#define DEFAULT_RADAR_OFF_DELAY_SEC 30  // Thời gian countdown không thấy người liên tục trước khi tắt (giây)
#define DEFAULT_NIGHT_MODE_BR       25  // Độ sáng đèn ngủ dịu ban đêm (thang 0..255, ~10%)
#define DEFAULT_GIO_BAT_DEN_TOI     17  // 17h: Chiều tối (bật sáng MAX)
#define DEFAULT_GIO_BAT_DEN_NGU     21  // 21h: Ban đêm (bật sáng dịu)
#define DEFAULT_GIO_TAT_HET         0   // 00h: Giới nghiêm tự tắt đèn & quạt, khóa radar
#define DEFAULT_GIO_THUC_DAY        6   // 06h: Sáng thức dậy, mở khóa radar

struct SystemSettings {
  uint16_t radarMaxDistCm   = DEFAULT_RADAR_MAX_DIST_CM;   // 50 .. 600 cm
  uint16_t radarOffDelaySec = DEFAULT_RADAR_OFF_DELAY_SEC; // 5 .. 300 giây
  uint8_t  nightModeBr      = DEFAULT_NIGHT_MODE_BR;       // 5 .. 200 (0..255)
  uint8_t  eveningHour      = DEFAULT_GIO_BAT_DEN_TOI;     // 15 .. 20h
  uint8_t  nightHour        = DEFAULT_GIO_BAT_DEN_NGU;     // 20 .. 23h
  uint8_t  curfewHour       = DEFAULT_GIO_TAT_HET;         // 0 .. 4h
  uint8_t  wakeHour         = DEFAULT_GIO_THUC_DAY;        // 5 .. 9h
};

// =============================================================================
// --- 5. MÃ REMOTE HỒNG NGOẠI (IR) ---
// =============================================================================
inline const unsigned long CODE_POWER_BTN = 0xFD020707; // Toggle Bật / Tắt Đèn
inline const unsigned long CODE_TANG      = 0xF8070707; // Tăng sáng
inline const unsigned long CODE_GIAM      = 0xF40B0707; // Giảm sáng
inline const unsigned long CODE_NGU       = 0xF00F0707; // Chế độ ngủ dịu
inline const unsigned long CODE_QUAT_0    = 0x47B80707; // Phím Quạt 0: Toggle Bật / Tắt Quạt
inline const unsigned long CODE_QUAT_1    = 0xFB040707; // Phím Quạt 1: Bật Quạt
inline const unsigned long CODE_EXIT      = 0xFE010707; // Tắt tất cả (Đèn + Quạt)

// =============================================================================
// --- 6. CẤU HÌNH API THỜI TIẾT OPEN-METEO ---
// =============================================================================
#define WEATHER_LAT         "10.82"
#define WEATHER_LON         "106.63"
#define WEATHER_TIMEZONE    "Asia%2FBangkok"
#define WEATHER_INTERVAL_MS (15 * 60 * 1000)

struct WeatherInfo {
  float temp = 0.0f;
  int humidity = 0;
  int rainProb = 0;
  float rainMm = 0.0f;
  int weatherCode = 0;
  bool valid = false;
  unsigned long lastUpdate = 0;
};

#endif