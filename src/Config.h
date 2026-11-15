#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include <IRremote.hpp>
#include <DFRobot_DF2301Q.h>
#pragma pack() // BẮT BUỘC: Vá lỗi thư viện DFRobot_DF2301Q để sót #pragma pack(1)
#include <Adafruit_NeoPixel.h>

// =============================================================================
// --- 1. THÔNG TIN WIFI ĐỒNG BỘ GIỜ NTP & THỜI TIẾT ---
// =============================================================================
inline const char* ssid = "Vinh Phu";
inline const char* pass = "apua2007";

// =============================================================================
// --- 2. SƠ ĐỒ CHÂN (PINOUT) CHO BO MẠCH 2.8" ESP32-S3 DISPLAY (LCDWiki ES3C28P) ---
// =============================================================================
// Cổng cắm mở rộng (Expand Socket 1.25mm 4-Pin): IO2, IO3, IO14, IO21
#define MOSFET_PIN          2    // IO2: Điều khiển MOSFET độ sáng đèn ngủ (PWM)
#define IR_RECEIVE_PIN      3    // IO3: Mắt nhận tín hiệu hồng ngoại (IR Remote)
#define HLK_OUT_PIN         14   // IO14: Chân tín hiệu OUT cảm biến Radar HLK-LD2410C
#define FAN_PIN             21   // IO21: Điều khiển Rơ-le / MOSFET Bật-Tắt Quạt
#define RELAY_ON            HIGH // Mức kích hoạt bật quạt (HIGH hoặc LOW tùy module relay)
#define RELAY_OFF           LOW

// Cấu hình giao tiếp cho Module Giọng nói DFRobot DF2301Q:
// Dùng I2C cắm vào cổng cắm I2C (1.25mm 4P) có sẵn trên bo mạch (SDA=IO16, SCL=IO15).
#define USE_VOICE_I2C       1    // 1: Dùng I2C (Cổng I2C 4P); 0: Dùng UART (Cổng UART 4P)
#define VOICE_I2C_ADDR      0x64

#if !USE_VOICE_I2C
  #define VOICE_RX_PIN      44  
  #define VOICE_TX_PIN      43  
#endif

// Đèn LED RGB WS2812 onboard (trên bo mạch tại IO42)
#define RGB_LED_PIN         42
#define NUM_LEDS            1

// Màn hình LCD 2.8" ILI9341V & Cảm ứng FT6336G (Đã nối cứng trên mạch):
// - LCD SPI: CS=IO10, DC=IO46, SCK=IO12, MOSI=IO11, MISO=IO13, BL=IO45, RST=EN
// - Touch I2C: SDA=IO16, SCL=IO15, INT=IO17, RST=IO18
#define LCD_BL_PIN          45   // Điều khiển độ sáng đèn nền màn hình

// =============================================================================
// --- 3. CẤU HÌNH PWM CHO ĐÈN NGỦ ---
// =============================================================================
#define PWM_FREQ            20000 
#define PWM_CHANNEL         0      
#define PWM_RESOLUTION      8     

// =============================================================================
// --- 4. THÔNG SỐ ĐỘ SÁNG & HIỆU ỨNG ---
// =============================================================================
#define MAX_BRIGHTNESS      255
#define NIGHT_MODE          25
#define STEP_VOICE          40
#define STEP_IR             25
#define FADE_INTERVAL_MS    4    // Thời gian trễ giữa mỗi nấc sáng (non-blocking)

// Quản lý đèn nền màn hình LCD (Tự động giảm sáng dịu khi ngủ)
#define LCD_BRIGHT_ACTIVE   220  // Độ sáng màn hình khi đang thao tác / có người
#define LCD_BRIGHT_DIMMED   15   // Độ sáng dịu khi không thao tác vào ban đêm
#define LCD_DIM_TIMEOUT_MS  20000 // Sau 20 giây không thao tác sẽ tự giảm sáng

// =============================================================================
// --- 5. MỐC THỜI GIAN KỊCH BẢN (GIỜ) ---
// =============================================================================
#define GIO_BAT_DEN_TOI     17   // 17h: Chiều tối (bật sáng tối đa)
#define GIO_BAT_DEN_NGU     21   // 21h: Ban đêm (bật sáng dịu NIGHT_MODE)
#define GIO_TAT_HET         0    // 00h (12h đêm): Giới nghiêm tự động tắt đèn & quạt, khóa radar
#define GIO_THUC_DAY        6    // 06h: Sáng thức dậy, radar tự động bật lại

// =============================================================================
// --- 6. MÃ REMOTE HỒNG NGOẠI (IR) ---
// =============================================================================
inline const unsigned long CODE_POWER_BTN = 0xFD020707; // Toggle Bật / Tắt Đèn
inline const unsigned long CODE_TANG      = 0xF8070707; // Tăng sáng
inline const unsigned long CODE_GIAM      = 0xF40B0707; // Giảm sáng
inline const unsigned long CODE_NGU       = 0xF00F0707; // Chế độ ngủ dịu
inline const unsigned long CODE_QUAT_0    = 0x47B80707; // Phím Quạt 0: Toggle Bật / Tắt Quạt
inline const unsigned long CODE_QUAT_1    = 0xFB040707; // Phím Quạt 1: Bật Quạt
inline const unsigned long CODE_EXIT      = 0xFE010707; // Tắt tất cả (Đèn + Quạt)

// =============================================================================
// --- 7. CẤU HÌNH API THỜI TIẾT OPEN-METEO (MIỄN PHÍ, KHÔNG CẦN API KEY) ---
// =============================================================================
#define WEATHER_LAT         "10.82"
#define WEATHER_LON         "106.63"
#define WEATHER_TIMEZONE    "Asia%2FBangkok"
#define WEATHER_INTERVAL_MS (15 * 60 * 1000) // Tự động cập nhật mỗi 15 phút

struct WeatherInfo {
  float temp = 0.0f;       // Nhiệt độ °C
  int humidity = 0;        // Độ ẩm %
  int rainProb = 0;        // Xác suất mưa %
  float rainMm = 0.0f;     // Lượng mưa mm
  int weatherCode = 0;     // Mã thời tiết WMO
  bool valid = false;      // Đã có dữ liệu thời tiết hợp lệ hay chưa
  unsigned long lastUpdate = 0;
};

#endif