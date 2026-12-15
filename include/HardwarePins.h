#ifndef HARDWARE_PINS_H
#define HARDWARE_PINS_H

// =============================================================================
// --- 1. THÔNG TIN WIFI, OTA & ĐỒNG BỘ GIỜ NTP ---
// =============================================================================
#define OTA_HOSTNAME        "esp32-s3-bedlight"
#define WIFI_RETRY_MS       60000

// =============================================================================
// --- 2. SƠ ĐỒ CHÂN (PINOUT) BO MẠCH 2.8" ESP32-S3 DISPLAY (LCDWiki ES3C28P) ---
// =============================================================================
#define MOSFET_PIN          2    // IO2: MOSFET độ sáng đèn ngủ (PWM 10-bit 24kHz)
#define IR_RECEIVE_PIN      3    // IO3: Mắt nhận tín hiệu hồng ngoại (IR Remote)
#define HLK_OUT_PIN         14   // IO14: Chân OUT dự phòng của Radar
#define FAN_PIN             21   // IO21: Rơ-le / MOSFET Bật-Tắt Quạt
#define RELAY_ON            HIGH
#define RELAY_OFF           LOW

// Cảm biến Giọng nói DFRobot SEN0539-EN (DF2301Q) trên I2C (0x64)
#define VOICE_I2C_ADDR      0x64

// Cảm biến Radar HLK-LD2410C UART1
#define RADAR_RX_PIN        44
#define RADAR_TX_PIN        43
#define RADAR_BAUD          256000

// Khe thẻ nhớ microSD trên bo ES3C28P (SDIO)
#define SD_MMC_CLK_PIN      38
#define SD_MMC_CMD_PIN      40
#define SD_MMC_D0_PIN       39
#define SD_MMC_D1_PIN       41
#define SD_MMC_D2_PIN       48
#define SD_MMC_D3_PIN       47

// Đèn LED RGB WS2812 onboard & Đèn nền LCD
#define RGB_LED_PIN         42
#define NUM_LEDS            1
#define LCD_BL_PIN          45

// =============================================================================
// --- 3. CẤU HÌNH PWM 10-BIT SIÊU ÂM (24kHz, 0..1023) + BÙ GAMMA ---
// =============================================================================
#define PWM_FREQ            24000
#define PWM_CHANNEL         2
#define PWM_RESOLUTION      10
#define PWM_MAX_DUTY        1023
#define PWM_MIN_DUTY        18
#define GAMMA_VALUE         1.85f

#define MAX_BRIGHTNESS      255
#define STEP_VOICE          40
#define STEP_IR             25
#define FADE_INTERVAL_MS    8

// =============================================================================
// --- 4. MÀN HÌNH LCD, GIF, RADAR, GIẤC NGỦ & CLOUD ---
// =============================================================================
#define LCD_BRIGHT_ACTIVE   220
#define LCD_BRIGHT_DIMMED   15
#define LCD_DIM_TIMEOUT_MS  25000
#define GIF_MIN_PLAY_MS     5000
#define GIF_MAX_PLAY_MS     30000

#define SLEEP_LOG_INTERVAL_MS     (60 * 1000UL)
#define DEFAULT_SLEEP_MIN_DIST_CM   0
#define DEFAULT_SLEEP_MAX_DIST_CM   0
#define DEFAULT_SLEEP_MOVE_ENG_MAX  20
#define DEFAULT_SLEEP_MAX_LAMP_BR   12
#define DEFAULT_SLEEP_MIN_DUR_MIN   30
#define DEFAULT_SLEEP_ALLOW_DAY_NAP true

#define DEFAULT_RADAR_MAX_DIST_CM   250
#define DEFAULT_RADAR_OFF_DELAY_SEC 30
#define RADAR_HYSTERESIS_CM         40
#define RADAR_GLITCH_DROP_MS        3500UL
#define RADAR_UART_TIMEOUT_MS       5000UL
#define AUTO_REENABLE_AWAY_MS       (60UL * 60UL * 1000UL)
#define FALLBACK_NO_NTP_BR          80
#define DEFAULT_NIGHT_MODE_BR       25

#define DEFAULT_FFT_DAY_BR          80
#define DEFAULT_FFT_EVE_BR          80
#define DEFAULT_FFT_NIGHT_BR        8
#define DEFAULT_FFT_MAX_MA          1800
#define FFT_LOCKED_MAX_HW           80
#define FFT_NIGHT_LOGIC_BR          60
#define FFT_NIGHT_AUTO_BR           160

#define DEFAULT_GIO_BAT_DEN_TOI     17
#define DEFAULT_GIO_BAT_DEN_NGU     21
#define DEFAULT_GIO_TAT_HET         0
#define DEFAULT_GIO_THUC_DAY        6

#define DEFAULT_FAN_CLIMATE_AUTO     true
#define DEFAULT_FAN_TEMP_ON_X10      285
#define DEFAULT_FAN_CO2_ON_PPM       1000
#define DEFAULT_FAN_ALLOW_DEEP_SLEEP false
#define FAN_TEMP_HYST_X10            10
#define FAN_CO2_HYST_PPM             150
#define FAN_CLIMATE_MIN_HOLD_MS      180000UL

#define DEFAULT_LUX_LAMP_AUTO         true
#define DEFAULT_LUX_FFT_AUTO          true
#define DEFAULT_LUX_SLEEP_ASSIST      true
#define DEFAULT_LUX_DARK_TH           15
#define DEFAULT_LUX_BRIGHT_TH         100
#define DEFAULT_LUX_SLEEP_BRIGHT_VETO 80
#define DEFAULT_LUX_LAMP_K10          0
#define DEFAULT_LUX_FFT_K10           0

#define DEFAULT_LUX_LAMP_C0_X  0
#define DEFAULT_LUX_LAMP_C1_X  5
#define DEFAULT_LUX_LAMP_C2_X  20
#define DEFAULT_LUX_LAMP_C3_X  60
#define DEFAULT_LUX_LAMP_C4_X  120
#define DEFAULT_LUX_LAMP_C0_Y  100
#define DEFAULT_LUX_LAMP_C1_Y  92
#define DEFAULT_LUX_LAMP_C2_Y  68
#define DEFAULT_LUX_LAMP_C3_Y  30
#define DEFAULT_LUX_LAMP_C4_Y  0

#define DEFAULT_LUX_FFT_C0_X   0
#define DEFAULT_LUX_FFT_C1_X   5
#define DEFAULT_LUX_FFT_C2_X   30
#define DEFAULT_LUX_FFT_C3_X   150
#define DEFAULT_LUX_FFT_C4_X   600
#define DEFAULT_LUX_FFT_C0_Y   12
#define DEFAULT_LUX_FFT_C1_Y   28
#define DEFAULT_LUX_FFT_C2_Y   55
#define DEFAULT_LUX_FFT_C3_Y   82
#define DEFAULT_LUX_FFT_C4_Y   100

// Đường cong mặc định cho Giờ Đêm (Night -> Wake, độc lập hoàn toàn với Ngày & Tối)
#define DEFAULT_LUX_LAMP_N0_X  0
#define DEFAULT_LUX_LAMP_N1_X  5
#define DEFAULT_LUX_LAMP_N2_X  20
#define DEFAULT_LUX_LAMP_N3_X  60
#define DEFAULT_LUX_LAMP_N4_X  120
#define DEFAULT_LUX_LAMP_N0_Y  38
#define DEFAULT_LUX_LAMP_N1_Y  32
#define DEFAULT_LUX_LAMP_N2_Y  20
#define DEFAULT_LUX_LAMP_N3_Y  8
#define DEFAULT_LUX_LAMP_N4_Y  0

#define DEFAULT_LUX_FFT_N0_X   0
#define DEFAULT_LUX_FFT_N1_X   5
#define DEFAULT_LUX_FFT_N2_X   30
#define DEFAULT_LUX_FFT_N3_X   150
#define DEFAULT_LUX_FFT_N4_X   600
#define DEFAULT_LUX_FFT_N0_Y   10
#define DEFAULT_LUX_FFT_N1_Y   20
#define DEFAULT_LUX_FFT_N2_Y   34
#define DEFAULT_LUX_FFT_N3_Y   50
#define DEFAULT_LUX_FFT_N4_Y   65

#define DEFAULT_LUX_LEARN_MODE      1
#define DEFAULT_LUX_LEARN_DWELL_SEC 180
#define DEFAULT_LUX_CROSSFADE_MIN   0
#define DEFAULT_LUX_RESP_SPEED      1
#define DEFAULT_LUX_FFT_USE_AMB_LUX false
#define LUX_LEARN_DWELL_MS          (180UL * 1000UL)
#define LUX_LEARN_COOLDOWN_MS       (600UL * 1000UL)
#define LUX_LEARN_MIN_SAMPLES       3
#define LUX_LEARN_HIST_CAP          24

#define WEATHER_TIMEZONE    "Asia%2FBangkok"
#define WEATHER_INTERVAL_MS (15 * 60 * 1000)
#define MAX_FAV_LOCATIONS   8

#define HEALTH_LOG_CAP      24
#define HEALTH_SD_Q_CAP     8
#define FB_CMD_QUEUE_SIZE   12
#define TOTAL_IR_KEYS       30

#define FIREBASE_RTDB_BASE      "https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/bedlight"
#define FIREBASE_INVENTORY_ROOT "https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2"

#endif // HARDWARE_PINS_H
