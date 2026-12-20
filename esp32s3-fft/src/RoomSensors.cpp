#include "RoomSensors.h"

uint8_t sensirionCrc8(const uint8_t* data,  size_t len) {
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

uint8_t bcd2dec(uint8_t val) {
  return (uint8_t)((val >> 4) * 10 + (val & 0x0F));
}

uint8_t dec2bcd(uint8_t val) {
  return (uint8_t)(((val / 10) << 4) | (val % 10));
}

uint32_t civilUtcToEpoch(int year,  int month,  int day,  int hour,  int minute,  int second) {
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

void applySystemEpochUtc(uint32_t epoch) {
  if (epoch < 1700000000UL) return;
  setenv("TZ", "ICT-7", 1);
  tzset();
  struct timeval tv = {};
  tv.tv_sec = (time_t)epoch;
  tv.tv_usec = 0;
  settimeofday(&tv, nullptr);
}

bool probeI2cAddress(uint8_t addr) {
  Wire.beginTransmission(addr);
  return (Wire.endTransmission() == 0);
}

void i2cRecoverBus(int sdaPin,  int sclPin) {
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

void scanI2cBusInto(char* outBuf,  size_t outSz) {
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

bool readSht45(float& outTempC,  float& outHumPct) {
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

bool scd40SendCmd(uint16_t cmd) {
  Wire.beginTransmission(I2C_ADDR_SCD40);
  Wire.write((uint8_t)(cmd >> 8));
  Wire.write((uint8_t)(cmd & 0xFF));
  return (Wire.endTransmission() == 0);
}

bool initScd40() {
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

bool scd40DataReady(bool& outReady,  uint16_t* outRawWord) {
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

bool scd40SelfTest(uint16_t& outResult,  volatile bool* abortFlag) {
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

bool readScd40(uint16_t& outCo2,  float& outTempC,  float& outHumPct) {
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

bool scd40ForcedRecalibrate(uint16_t targetPpm,  int16_t& outCorrection) {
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

bool readDs3231Epoch(uint32_t& outEpoch,  bool& outOscStopped) {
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

bool writeDs3231Epoch(uint32_t utcEpoch) {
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

namespace {
struct VemlGainCfg { uint16_t bits; float mult; };
struct VemlItCfg { uint16_t bits; uint16_t ms; };
constexpr VemlGainCfg VEML_GAINS[4] = {
  { 0x1000, 0.125f }, // Gain 1/8
  { 0x1800, 0.25f  }, // Gain 1/4
  { 0x0000, 1.0f   }, // Gain 1x
  { 0x0800, 2.0f   }  // Gain 2x
};
constexpr VemlItCfg VEML_ITS[5] = {
  { 0x0300, 25  },
  { 0x0200, 50  },
  { 0x0000, 100 },
  { 0x0040, 200 },
  { 0x0080, 400 }
};

uint8_t sVemlGainIdx = 2; // 1x
uint8_t sVemlItIdx = 2;   // 100ms
unsigned long sVemlSettleUntilMs = 0;
float sVemlLastLux = 0.0f;
bool sVemlHasSample = false;

bool vemlWriteReg16(uint8_t reg, uint16_t val) {
  Wire.beginTransmission(I2C_ADDR_VEML7700);
  Wire.write(reg);
  Wire.write((uint8_t)(val & 0xFF));
  Wire.write((uint8_t)(val >> 8));
  return (Wire.endTransmission() == 0);
}

bool vemlReadReg16(uint8_t reg, uint16_t& outVal) {
  Wire.beginTransmission(I2C_ADDR_VEML7700);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false; // VEML7700 bat buoc repeated START
  if (Wire.requestFrom((uint8_t)I2C_ADDR_VEML7700, (uint8_t)2) != 2) return false;
  uint8_t lo = Wire.read();
  uint8_t hi = Wire.read();
  outVal = (uint16_t)lo | ((uint16_t)hi << 8);
  return true;
}

bool vemlApplyConfig(uint8_t gIdx, uint8_t itIdx) {
  uint16_t conf = VEML_GAINS[gIdx].bits | VEML_ITS[itIdx].bits;
  // Bat ALS_SD (bit 0) truoc khi doi Gain/IT de reset bo tich phan, tranh lech frame ke tiep
  (void)vemlWriteReg16(0x00, (uint16_t)(conf | 0x0001U));
  if (!vemlWriteReg16(0x00, conf)) return false;
  sVemlGainIdx = gIdx;
  sVemlItIdx = itIdx;
  sVemlSettleUntilMs = millis() + (unsigned long)VEML_ITS[itIdx].ms + 100UL;
  return true;
}
} // namespace

bool initVeml7700() {
  if (!probeI2cAddress(I2C_ADDR_VEML7700)) return false;
  sVemlHasSample = false;
  sVemlLastLux = 0.0f;
  // Tat power saving (reg 0x03 = 0) va khoi dong o Gain 1x, IT 100ms
  (void)vemlWriteReg16(0x03, 0x0000);
  return vemlApplyConfig(2, 2);
}

bool readVeml7700Lux(float& outLux) {
  unsigned long nowMs = millis();
  if (sVemlHasSample && (int32_t)(nowMs - sVemlSettleUntilMs) < 0) {
    outLux = sVemlLastLux;
    return true;
  }

  uint16_t rawAls = 0;
  if (!vemlReadReg16(0x04, rawAls)) return false;

  float res = 0.0042f * (2.0f / VEML_GAINS[sVemlGainIdx].mult) * (800.0f / (float)VEML_ITS[sVemlItIdx].ms);
  float lux = (float)rawAls * res;
  if (sVemlGainIdx <= 1 && lux > 1000.0f) {
    lux = (((6.0135e-13f * lux - 9.3924e-9f) * lux + 8.1488e-5f) * lux + 1.0023f) * lux;
  }
  if (!isfinite(lux) || lux < 0.0f) lux = 0.0f;
  if (lux > 200000.0f) lux = 200000.0f;

  // Auto-ranging cho chu ky do ke tiep
  uint8_t nextG = sVemlGainIdx;
  uint8_t nextIt = sVemlItIdx;
  if (rawAls < 100U) {
    if (nextG < 3) nextG++;
    else if (nextIt < 4) nextIt++;
  } else if (rawAls > 10000U) {
    if (nextIt > 2) nextIt = 2; // Ha nhanh IT 400/200ms -> 100ms khi sang tang dot ngot
    else if (nextG > 0) nextG--;
    else if (nextIt > 0) nextIt--;
  }

  if (nextG != sVemlGainIdx || nextIt != sVemlItIdx) {
    if (vemlApplyConfig(nextG, nextIt)) {
      if (rawAls >= 65500U && sVemlHasSample) {
        outLux = sVemlLastLux;
        return true;
      }
    }
  }

  sVemlLastLux = lux;
  sVemlHasSample = true;
  outLux = lux;
  return true;
}

