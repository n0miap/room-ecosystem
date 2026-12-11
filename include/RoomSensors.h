#ifndef ROOM_SENSORS_H
#define ROOM_SENSORS_H

#include <Arduino.h>
#include <Wire.h>
#include <sys/time.h>
#include <time.h>

#define I2C_ADDR_SHT45   0x44
#define I2C_ADDR_SCD40   0x62
#define I2C_ADDR_DS3231  0x68
#define I2C_ADDR_PAJ7620 0x73

// =============================================================================
// --- CRC-8 SENSIRION (x^8 + x^5 + x^4 + 1 = 0x31, INIT 0xFF) & THỜI GIAN UTC ---
// =============================================================================
inline uint8_t sensirionCrc8(const uint8_t* data, size_t len) {
  uint8_t crc = 0xFF;
  for (size_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (uint8_t bit = 0; bit < 8; bit++) {
      if (crc & 0x80) crc = (uint8_t)((crc << 1) ^ 0x31);
      else crc <<= 1;
    }
  }
  return crc;
}

inline uint8_t bcd2dec(uint8_t val) {
  return (uint8_t)((val >> 4) * 10 + (val & 0x0F));
}

inline uint8_t dec2bcd(uint8_t val) {
  return (uint8_t)(((val / 10) << 4) | (val % 10));
}

// Chuyển ngày giờ UTC sang Unix epoch thuần toán học (không phụ thuộc biến TZ của mktime)
inline uint32_t civilUtcToEpoch(int year, int month, int day, int hour, int minute, int second) {
  int64_t y = year;
  y -= (month <= 2) ? 1 : 0;
  const int64_t era = (y >= 0 ? y : y - 399) / 400;
  const uint64_t yoe = (uint64_t)(y - era * 400);
  const uint64_t doy = (153ULL * (uint64_t)(month + (month > 2 ? -3 : 9)) + 2ULL) / 5ULL + (uint64_t)day - 1ULL;
  const uint64_t doe = yoe * 365ULL + yoe / 4ULL - yoe / 100ULL + doy;
  const int64_t daysSinceEpoch = era * 146097LL + (int64_t)doe - 719468LL;
  const int64_t secs = daysSinceEpoch * 86400LL + (int64_t)hour * 3600LL + (int64_t)minute * 60LL + (int64_t)second;
  return (secs > 0) ? (uint32_t)secs : 0;
}

inline void applySystemEpochUtc(uint32_t epoch) {
  if (epoch < 1700000000UL) return;
  setenv("TZ", "ICT-7", 1);
  tzset();
  struct timeval tv = {};
  tv.tv_sec = (time_t)epoch;
  tv.tv_usec = 0;
  settimeofday(&tv, nullptr);
}

inline bool probeI2cAddress(uint8_t addr) {
  Wire.beginTransmission(addr);
  return (Wire.endTransmission() == 0);
}

inline void i2cRecoverBus(int sdaPin, int sclPin) {
  pinMode(sdaPin, INPUT_PULLUP);
  pinMode(sclPin, INPUT_PULLUP);
  delayMicroseconds(10);
  if (digitalRead(sdaPin) == LOW) {
    for (int i = 0; i < 9; i++) {
      pinMode(sclPin, OUTPUT);
      digitalWrite(sclPin, LOW);
      delayMicroseconds(10);
      pinMode(sclPin, INPUT_PULLUP);
      delayMicroseconds(10);
    }
    pinMode(sdaPin, OUTPUT);
    digitalWrite(sdaPin, LOW);
    delayMicroseconds(10);
    pinMode(sclPin, INPUT_PULLUP);
    delayMicroseconds(10);
    pinMode(sdaPin, INPUT_PULLUP);
    delayMicroseconds(10);
  }
}

inline void scanI2cBusInto(char* outBuf, size_t outSz) {
  if (!outBuf || outSz == 0) return;
  outBuf[0] = '\0';
  size_t pos = 0;
  for (uint8_t addr = 0x08; addr <= 0x77; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      int n = snprintf(outBuf + pos, outSz - pos, "%s0x%02X", (pos > 0) ? "," : "", addr);
      if (n <= 0 || (size_t)n >= outSz - pos) break;
      pos += (size_t)n;
    }
  }
}

// =============================================================================
// --- DRIVER SHT45 (0x44): ĐỌC NHIỆT ĐỘ & ĐỘ ẨM ĐỘ CHÍNH XÁC CAO ---
// =============================================================================
inline bool readSht45(float& outTempC, float& outHumPct) {
  Wire.beginTransmission(I2C_ADDR_SHT45);
  Wire.write(0xFD); // Đo độ chính xác cao không bật heater
  if (Wire.endTransmission() != 0) return false;

  vTaskDelay(pdMS_TO_TICKS(10));

  if (Wire.requestFrom((uint8_t)I2C_ADDR_SHT45, (uint8_t)6) != 6) return false;
  uint8_t buf[6];
  for (int i = 0; i < 6; i++) buf[i] = Wire.read();

  if (sensirionCrc8(&buf[0], 2) != buf[2]) return false;
  if (sensirionCrc8(&buf[3], 2) != buf[5]) return false;

  uint16_t rawT = ((uint16_t)buf[0] << 8) | buf[1];
  uint16_t rawH = ((uint16_t)buf[3] << 8) | buf[4];

  outTempC = -45.0f + 175.0f * ((float)rawT / 65535.0f);
  outHumPct = constrain(-6.0f + 125.0f * ((float)rawH / 65535.0f), 0.0f, 100.0f);
  return true;
}

// =============================================================================
// --- DRIVER SCD40 (0x62): ĐỌC CO2 QUANG ÂM NDIR THẬT ---
// =============================================================================
inline bool scd40SendCmd(uint16_t cmd) {
  Wire.beginTransmission(I2C_ADDR_SCD40);
  Wire.write((uint8_t)(cmd >> 8));
  Wire.write((uint8_t)(cmd & 0xFF));
  return (Wire.endTransmission() == 0);
}

inline bool initScd40() {
  // Quy trình phục hồi chuẩn Sensirion: wake_up -> stop (550ms) -> reinit (30ms) -> start_periodic
  scd40SendCmd(0x36F6); // wake_up (bỏ qua NACK nếu đã thức)
  vTaskDelay(pdMS_TO_TICKS(25));
  scd40SendCmd(0x3F86); // stop_periodic_measurement
  vTaskDelay(pdMS_TO_TICKS(550));
  scd40SendCmd(0x3646); // reinit từ EEPROM
  vTaskDelay(pdMS_TO_TICKS(30));
  if (!scd40SendCmd(0x21B1)) return false; // Start periodic measurement (5s/mẫu)
  vTaskDelay(pdMS_TO_TICKS(10));
  return true;
}

inline bool scd40DataReady(bool& outReady, uint16_t* outRawWord = nullptr) {
  outReady = false;
  if (!scd40SendCmd(0xE4B8)) return false;
  vTaskDelay(pdMS_TO_TICKS(2));
  if (Wire.requestFrom((uint8_t)I2C_ADDR_SCD40, (uint8_t)3) != 3) return false;
  uint8_t buf[3];
  for (int i = 0; i < 3; i++) buf[i] = Wire.read();
  if (sensirionCrc8(buf, 2) != buf[2]) return false;
  uint16_t word = ((uint16_t)buf[0] << 8) | buf[1];
  if (outRawWord) *outRawWord = word;
  outReady = ((word & 0x07FF) != 0);
  return true;
}

inline bool scd40SelfTest(uint16_t& outResult, volatile bool* abortFlag = nullptr) {
  outResult = 0xFFFF;
  scd40SendCmd(0x36F6);
  vTaskDelay(pdMS_TO_TICKS(25));
  scd40SendCmd(0x3F86);
  vTaskDelay(pdMS_TO_TICKS(550));
  if (!scd40SendCmd(0x3639)) {
    scd40SendCmd(0x21B1);
    return false;
  }
  for (int i = 0; i < 51; i++) {
    if (abortFlag && *abortFlag) {
      scd40SendCmd(0x21B1);
      return false;
    }
    vTaskDelay(pdMS_TO_TICKS(200));
  }
  bool ok = false;
  if (Wire.requestFrom((uint8_t)I2C_ADDR_SCD40, (uint8_t)3) == 3) {
    uint8_t buf[3];
    for (int i = 0; i < 3; i++) buf[i] = Wire.read();
    if (sensirionCrc8(buf, 2) == buf[2]) {
      outResult = ((uint16_t)buf[0] << 8) | buf[1];
      ok = true;
    }
  }
  scd40SendCmd(0x21B1);
  vTaskDelay(pdMS_TO_TICKS(10));
  return ok;
}

inline bool readScd40(uint16_t& outCo2, float& outTempC, float& outHumPct) {
  if (!scd40SendCmd(0xEC05)) return false;
  vTaskDelay(pdMS_TO_TICKS(2));
  if (Wire.requestFrom((uint8_t)I2C_ADDR_SCD40, (uint8_t)9) != 9) return false;
  uint8_t buf[9];
  for (int i = 0; i < 9; i++) buf[i] = Wire.read();

  if (sensirionCrc8(&buf[0], 2) != buf[2]) return false;
  if (sensirionCrc8(&buf[3], 2) != buf[5]) return false;
  if (sensirionCrc8(&buf[6], 2) != buf[8]) return false;

  uint16_t co2 = ((uint16_t)buf[0] << 8) | buf[1];
  uint16_t rawT = ((uint16_t)buf[3] << 8) | buf[4];
  uint16_t rawH = ((uint16_t)buf[6] << 8) | buf[7];

  outCo2 = co2;
  outTempC = -45.0f + 175.0f * ((float)rawT / 65536.0f);
  outHumPct = constrain(100.0f * ((float)rawH / 65536.0f), 0.0f, 100.0f);
  return true;
}

// Hiệu chuẩn cưỡng bức (FRC) ở môi trường thoáng ngoài trời (targetPpm = 400).
// Chỉ gọi từ task sở hữu bus Wire. Tự dừng đo định kỳ và bật lại trước khi trả về.
inline bool scd40ForcedRecalibrate(uint16_t targetPpm, int16_t& outCorrection) {
  outCorrection = 0;
  if (!probeI2cAddress(I2C_ADDR_SCD40)) return false;

  scd40SendCmd(0x3F86); // stop_periodic_measurement
  vTaskDelay(pdMS_TO_TICKS(500));

  uint8_t arg[2] = {(uint8_t)(targetPpm >> 8), (uint8_t)(targetPpm & 0xFF)};
  uint8_t crc = sensirionCrc8(arg, 2);
  Wire.beginTransmission(I2C_ADDR_SCD40);
  Wire.write((uint8_t)0x36);
  Wire.write((uint8_t)0x2F);
  Wire.write(arg[0]);
  Wire.write(arg[1]);
  Wire.write(crc);
  if (Wire.endTransmission() != 0) {
    scd40SendCmd(0x21B1);
    return false;
  }

  vTaskDelay(pdMS_TO_TICKS(420)); // Datasheet: 400ms max cho FRC
  bool ok = false;
  if (Wire.requestFrom((uint8_t)I2C_ADDR_SCD40, (uint8_t)3) == 3) {
    uint8_t buf[3];
    for (int i = 0; i < 3; i++) buf[i] = Wire.read();
    if (sensirionCrc8(buf, 2) == buf[2]) {
      uint16_t raw = ((uint16_t)buf[0] << 8) | buf[1];
      if (raw != 0xFFFF) {
        outCorrection = (int16_t)((int32_t)raw - 0x8000);
        ok = true;
      }
    }
  }

  scd40SendCmd(0x21B1); // Khởi động lại đo định kỳ 5s/mẫu
  vTaskDelay(pdMS_TO_TICKS(5));
  return ok;
}

// =============================================================================
// --- DRIVER DS3231 RTC (0x68): GIỮ GIỜ CHUẨN UTC ---
// =============================================================================
inline bool readDs3231Epoch(uint32_t& outEpoch, bool& outOscStopped) {
  outEpoch = 0;
  outOscStopped = true;

  Wire.beginTransmission(I2C_ADDR_DS3231);
  Wire.write(0x0F); // Status register
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)I2C_ADDR_DS3231, (uint8_t)1) != 1) return false;
  uint8_t statusReg = Wire.read();
  outOscStopped = ((statusReg & 0x80) != 0);

  Wire.beginTransmission(I2C_ADDR_DS3231);
  Wire.write(0x00); // Seconds register
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)I2C_ADDR_DS3231, (uint8_t)7) != 7) return false;

  uint8_t r[7];
  for (int i = 0; i < 7; i++) r[i] = Wire.read();

  int ss = bcd2dec(r[0] & 0x7F);
  int mm = bcd2dec(r[1] & 0x7F);
  int hh = 0;
  if (r[2] & 0x40) {
    // 12-hour mode fallback
    hh = bcd2dec(r[2] & 0x1F);
    bool pm = (r[2] & 0x20) != 0;
    if (hh == 12) hh = pm ? 12 : 0;
    else if (pm) hh += 12;
  } else {
    hh = bcd2dec(r[2] & 0x3F);
  }
  int day = bcd2dec(r[4] & 0x3F);
  int month = bcd2dec(r[5] & 0x1F);
  int year = 2000 + bcd2dec(r[6]) + ((r[5] & 0x80) ? 100 : 0);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hh > 23 || mm > 59 || ss > 59) {
    return true; // Chip phản hồi nhưng thanh ghi giờ chưa hợp lệ
  }

  outEpoch = civilUtcToEpoch(year, month, day, hh, mm, ss);
  return true;
}

inline bool writeDs3231Epoch(uint32_t utcEpoch) {
  if (utcEpoch < 1700000000UL) return false;
  time_t t = (time_t)utcEpoch;
  struct tm utcTm = {};
  if (!gmtime_r(&t, &utcTm)) return false;

  int year = utcTm.tm_year + 1900;
  if (year < 2000 || year > 2199) return false;

  uint8_t secBcd  = dec2bcd((uint8_t)utcTm.tm_sec);
  uint8_t minBcd  = dec2bcd((uint8_t)utcTm.tm_min);
  uint8_t hourBcd = dec2bcd((uint8_t)utcTm.tm_hour); // Bit 6 = 0 -> chế độ 24h
  uint8_t dow     = (uint8_t)(utcTm.tm_wday == 0 ? 7 : utcTm.tm_wday);
  uint8_t dayBcd  = dec2bcd((uint8_t)utcTm.tm_mday);
  uint8_t monBcd  = dec2bcd((uint8_t)(utcTm.tm_mon + 1));
  if (year >= 2100) {
    monBcd |= 0x80;
    year -= 2100;
  } else {
    year -= 2000;
  }
  uint8_t yrBcd = dec2bcd((uint8_t)year);

  Wire.beginTransmission(I2C_ADDR_DS3231);
  Wire.write(0x00);
  Wire.write(secBcd);
  Wire.write(minBcd);
  Wire.write(hourBcd);
  Wire.write(dow);
  Wire.write(dayBcd);
  Wire.write(monBcd);
  Wire.write(yrBcd);
  if (Wire.endTransmission() != 0) return false;

  // Đọc Status reg 0x0F và xóa cờ Oscillator Stop Flag (OSF bit 7)
  Wire.beginTransmission(I2C_ADDR_DS3231);
  Wire.write(0x0F);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)I2C_ADDR_DS3231, (uint8_t)1) != 1) return false;
  uint8_t statusReg = Wire.read();

  Wire.beginTransmission(I2C_ADDR_DS3231);
  Wire.write(0x0F);
  Wire.write((uint8_t)(statusReg & ~0x80));
  return (Wire.endTransmission() == 0);
}

#endif // ROOM_SENSORS_H
