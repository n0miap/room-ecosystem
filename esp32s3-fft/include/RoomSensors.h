#ifndef ROOM_SENSORS_H
#define ROOM_SENSORS_H

#include <Arduino.h>
#include <Wire.h>
#include <sys/time.h>
#include <time.h>

#define I2C_ADDR_SHT45   0x44
#define I2C_ADDR_SCD40   0x62
#define I2C_ADDR_DS3231   0x68
#define I2C_ADDR_PAJ7620  0x73
#define I2C_ADDR_VEML7700 0x10

// =============================================================================
// --- CRC-8 SENSIRION (x^8 + x^5 + x^4 + 1 = 0x31, INIT 0xFF) & THỜI GIAN UTC ---
// =============================================================================
uint8_t sensirionCrc8(const uint8_t* data, size_t len);

uint8_t bcd2dec(uint8_t val);

uint8_t dec2bcd(uint8_t val);

// Chuyển ngày giờ UTC sang Unix epoch thuần toán học (không phụ thuộc biến TZ của mktime)
uint32_t civilUtcToEpoch(int year, int month, int day, int hour, int minute, int second);

void applySystemEpochUtc(uint32_t epoch);

bool probeI2cAddress(uint8_t addr);

void i2cRecoverBus(int sdaPin, int sclPin);

void scanI2cBusInto(char* outBuf, size_t outSz);

// =============================================================================
// --- DRIVER SHT45 (0x44): ĐỌC NHIỆT ĐỘ & ĐỘ ẨM ĐỘ CHÍNH XÁC CAO ---
// =============================================================================
bool readSht45(float& outTempC, float& outHumPct);

// =============================================================================
// --- DRIVER SCD40 (0x62): ĐỌC CO2 QUANG ÂM NDIR THẬT ---
// =============================================================================
bool scd40SendCmd(uint16_t cmd);

bool initScd40();

bool scd40DataReady(bool& outReady, uint16_t* outRawWord = nullptr);

bool scd40SelfTest(uint16_t& outResult, volatile bool* abortFlag = nullptr);

bool readScd40(uint16_t& outCo2, float& outTempC, float& outHumPct);

// Hiệu chuẩn cưỡng bức (FRC) ở môi trường thoáng ngoài trời (targetPpm = 400).
// Chỉ gọi từ task sở hữu bus Wire. Tự dừng đo định kỳ và bật lại trước khi trả về.
bool scd40ForcedRecalibrate(uint16_t targetPpm, int16_t& outCorrection);

// =============================================================================
// --- DRIVER DS3231 RTC (0x68): GIỮ GIỜ CHUẨN UTC ---
// =============================================================================
bool readDs3231Epoch(uint32_t& outEpoch, bool& outOscStopped);

bool writeDs3231Epoch(uint32_t utcEpoch);

// =============================================================================
// --- DRIVER VEML7700 (0x10): ĐO ĐỘ RỌI ÁNH SÁNG (LUX) AUTO-RANGING ---
// =============================================================================
bool initVeml7700();

bool readVeml7700Lux(float& outLux);

#endif // ROOM_SENSORS_H
