#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <WiFi.h>
#include <time.h>
#include <IRremote.hpp>
#include <DFRobot_DF2301Q.h>

// --- 1. THÔNG TIN WIFI ĐỒNG BỘ GIỜ NTP ---
const char* ssid = "Vinh Phu";
const char* pass = "apua2007";

// --- 2. PINOUT CHO ESP32-S3 ---
#define MOSFET_PIN      1   // Điều khiển MOSFET độ sáng đèn (PWM)
#define IR_RECEIVE_PIN  2   // Mắt nhận hồng ngoại
#define HLK_OUT_PIN     8   // Chân OUT cảm biến Radar HLK-LD2410C
#define VOICE_RX_PIN    15  // UART RX cho module giọng nói DF2301Q
#define VOICE_TX_PIN    16  // UART TX cho module giọng nói DF2301Q

// --- 3. CẤU HÌNH PWM CHO ĐÈN ---
#define PWM_FREQ        20000 
#define PWM_CHANNEL     0      
#define PWM_RESOLUTION  8     

// --- 4. THÔNG SỐ ĐỘ SÁNG & HIỆU ỨNG ---
#define MAX_BRIGHTNESS      255
#define NIGHT_MODE          25
#define STEP_VOICE          40
#define STEP_IR             25
#define FADE_INTERVAL_MS    4   // Thời gian trễ giữa mỗi nấc sáng (non-blocking)

// --- 5. MỐC THỜI GIAN KỊCH BẢN (GIỜ) ---
#define GIO_BAT_DEN_TOI     17  // 17h: Chiều tối (bật sáng tối đa)
#define GIO_BAT_DEN_NGU     21  // 21h: Ban đêm (bật sáng dịu NIGHT_MODE)
#define GIO_TAT_HET         1   // 01h: Giờ giới nghiêm & ngủ sâu
#define GIO_THUC_DAY        6   // 06h: Sáng thức dậy

// --- 6. MÃ REMOTE HỒNG NGOẠI (IR) ---
const unsigned long CODE_POWER_BTN = 0xFD020707;
const unsigned long CODE_TANG      = 0xF8070707;
const unsigned long CODE_GIAM      = 0xF40B0707;
const unsigned long CODE_NGU       = 0xF00F0707;
const unsigned long CODE_EXIT      = 0xFE010707;

#endif