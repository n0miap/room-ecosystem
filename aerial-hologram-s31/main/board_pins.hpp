#pragma once

// ============================================================================
// Verified Pin Assignment for ESP32-S31-Function-CoreBoard-1 (Header J2)
// Source: Espressif User Guide (esp32-s31-function-coreboard-1) & IDF v6.1 soc_caps
// Note: GPIO29 and GPIO41 do NOT exist on ESP32-S31.
//       GPIO50..57 are hard-wired onboard to ES8311 + NS4150B 3W Audio Amp.
//       GPIO58..59 (UART0), GPIO60 (Onboard RGB LED), GPIO61 (BOOT) are reserved.
// ============================================================================

// Select display bus option (1 = QSPI 4-lane NV3041A [Recommended], 2 = I8080 8-bit)
#define HOLO_DISPLAY_IFACE_QSPI  1
#define HOLO_DISPLAY_IFACE_I8080 2
#ifndef HOLO_DISPLAY_IFACE
#define HOLO_DISPLAY_IFACE HOLO_DISPLAY_IFACE_QSPI
#endif

// Polarized AIRR optical mirror inversion flags (adjust after 2-min alignment check)
#ifndef HOLO_OPTICAL_FLIP_X
#define HOLO_OPTICAL_FLIP_X 1
#endif
#ifndef HOLO_OPTICAL_FLIP_Y
#define HOLO_OPTICAL_FLIP_Y 0
#endif

namespace board_pins {

// --- Onboard Audio Subsystem (ES8311 Codec + NS4150B 3W Speaker Amp, 0 J2 pins) ---
inline constexpr int AUDIO_I2C_SCL = 50;
inline constexpr int AUDIO_I2C_SDA = 51;
inline constexpr int AUDIO_I2S_MCLK = 52;
inline constexpr int AUDIO_I2S_BCLK = 53;
inline constexpr int AUDIO_I2S_ASDOUT = 54;
inline constexpr int AUDIO_I2S_LRCK = 55;
inline constexpr int AUDIO_I2S_DSDIN = 56;
inline constexpr int AUDIO_PA_CTRL = 57;

// --- Reserved Board Pins (Do Not Reassign) ---
inline constexpr int RESERVED_UART0_TX = 58;     // J2 Pin 3
inline constexpr int RESERVED_UART0_RX = 59;     // J2 Pin 4
inline constexpr int RESERVED_BOOT = 61;         // J2 Pin 5
inline constexpr int RESERVED_ONBOARD_RGB = 60;  // J2 Pin 6

#if HOLO_DISPLAY_IFACE == HOLO_DISPLAY_IFACE_QSPI
// --- Option 1 (Recommended): 4.3" IPS QSPI 4-lane (NV3041A, 480x272 @ 80MHz) ---
inline constexpr int LCD_CS = 35;    // J2 Pin 25
inline constexpr int LCD_CLK = 36;   // J2 Pin 24
inline constexpr int LCD_D0 = 37;    // J2 Pin 23
inline constexpr int LCD_D1 = 38;    // J2 Pin 22
inline constexpr int LCD_D2 = 39;    // J2 Pin 21
inline constexpr int LCD_D3 = 40;    // J2 Pin 19
inline constexpr int LCD_RST = 42;   // J2 Pin 20
inline constexpr int LCD_BL = 43;    // J2 Pin 17
inline constexpr int LCD_TE = 44;    // J2 Pin 18

// --- VL53L5CX (I2C1 DMA + INT + LPn) ---
inline constexpr int TOF_I2C_SCL = 45;  // J2 Pin 15
inline constexpr int TOF_I2C_SDA = 46;  // J2 Pin 16
inline constexpr int TOF_INT = 47;      // J2 Pin 13
inline constexpr int TOF_LPN = 48;      // J2 Pin 14

// --- PAJ7620U2 (Dedicated I2C2 @ 400kHz) ---
inline constexpr int GESTURE_I2C_SCL = 49;  // J2 Pin 11
inline constexpr int GESTURE_I2C_SDA = 4;   // J2 Pin 32

#else
// --- Option 2 (Fallback): 4.3" IPS I8080 8-bit (SSD1963 / ST7796, 480x272) ---
inline constexpr int LCD_CS = 35;    // J2 Pin 25
inline constexpr int LCD_WR = 36;    // J2 Pin 24
inline constexpr int LCD_RD = 37;    // J2 Pin 23
inline constexpr int LCD_DC = 38;    // J2 Pin 22
inline constexpr int LCD_RST = 42;   // J2 Pin 20
inline constexpr int LCD_BL = 43;    // J2 Pin 17
inline constexpr int LCD_TE = 44;    // J2 Pin 18
inline constexpr int LCD_D0 = 39;    // J2 Pin 21
inline constexpr int LCD_D1 = 40;    // J2 Pin 19
inline constexpr int LCD_D2 = 20;    // J2 Pin 26 (SDIO_D0)
inline constexpr int LCD_D3 = 21;    // J2 Pin 27 (SDIO_D1)
inline constexpr int LCD_D4 = 22;    // J2 Pin 28 (SDIO_D2)
inline constexpr int LCD_D5 = 23;    // J2 Pin 29 (SDIO_D3)
inline constexpr int LCD_D6 = 24;    // J2 Pin 30 (SDIO_CLK)
inline constexpr int LCD_D7 = 25;    // J2 Pin 31 (SDIO_CMD)

// --- Shared I2C1 Bus: VL53L5CX (0x29) + PAJ7620U2 (0x73) ---
inline constexpr int TOF_I2C_SCL = 45;      // J2 Pin 15
inline constexpr int TOF_I2C_SDA = 46;      // J2 Pin 16
inline constexpr int TOF_INT = 47;          // J2 Pin 13
inline constexpr int TOF_LPN = 48;          // J2 Pin 14
inline constexpr int GESTURE_I2C_SCL = 45;  // Shared I2C1
inline constexpr int GESTURE_I2C_SDA = 46;  // Shared I2C1
#endif

// --- EC11 Rotary Encoder + Push Switch (PCNT) ---
inline constexpr int EC11_A = 1;    // J2 Pin 12
inline constexpr int EC11_B = 2;    // J2 Pin 7
inline constexpr int EC11_SW = 3;   // J2 Pin 10

// --- Spare Free GPIO ---
inline constexpr int SPARE_GPIO0 = 0;  // J2 Pin 9

}  // namespace board_pins
