#include "GestureControl.h"
#include "Config.h"
#include "RoomSensors.h"
#include <Gesture.h>

extern paj7620 gestureSensor;

bool probeAndInitGesture() {
  if (!probeI2cAddress(I2C_ADDR_PAJ7620)) return false;
  return gestureSensor.init();
}

void gestureTask(void * pvParameters) {
  (void)pvParameters;
  i2cRecoverBus(SDA_PIN, SCL_PIN);
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);
  Wire.setTimeOut(50);

  char scanBuf[64] = "";
  scanI2cBusInto(scanBuf, sizeof(scanBuf));
  portENTER_CRITICAL(&fftEnvMux);
  strlcpy(fftI2cScanStr, scanBuf, sizeof(fftI2cScanStr));
  portEXIT_CRITICAL(&fftEnvMux);
  Serial.printf("🔍 [I2C Scan] Tim thay: %s\n", strlen(scanBuf) ? scanBuf : "(khong co thiet bi)");

  // 1. Đọc DS3231 ngay khi khởi động để có giờ đúng kể cả khi chưa có Wi-Fi/NTP
  bool rtcOk = probeI2cAddress(I2C_ADDR_DS3231);
  if (rtcOk) {
    uint32_t epoch = 0;
    bool oscStopped = true;
    if (readDs3231Epoch(epoch, oscStopped)) {
      bool rtcValid = (!oscStopped && epoch >= 1700000000UL);
      portENTER_CRITICAL(&fftEnvMux);
      ds3231Epoch = epoch;
      envSensorFlags |= ENV_FLAG_DS3231_OK;
      if (rtcValid) envSensorFlags |= ENV_FLAG_RTC_VALID;
      else envSensorFlags &= ~ENV_FLAG_RTC_VALID;
      portEXIT_CRITICAL(&fftEnvMux);
      if (rtcValid && (uint32_t)time(nullptr) < 1700000000UL) {
        applySystemEpochUtc(epoch);
        Serial.printf("🕒 [DS3231] Khoi phuc gio he thong tu RTC: epoch=%lu\n", (unsigned long)epoch);
      } else {
        Serial.printf("🕒 [DS3231] Phat hien (OSF=%d, epoch=%lu)\n", oscStopped ? 1 : 0, (unsigned long)epoch);
      }
    }
  } else {
    Serial.println("⚠️ Chua thay DS3231 (0x68)");
  }

  // 2. Dò SHT45 (0x44)
  bool shtOk = probeI2cAddress(I2C_ADDR_SHT45);
  if (shtOk) {
    float t = 0.0f, h = 0.0f;
    if (readSht45(t, h)) {
      portENTER_CRITICAL(&fftEnvMux);
      roomTempX10 = (int16_t)roundf(t * 10.0f);
      roomHumX10 = (uint16_t)roundf(h * 10.0f);
      envSensorFlags |= ENV_FLAG_SHT45_OK;
      envTempSource = 1;
      portEXIT_CRITICAL(&fftEnvMux);
      Serial.printf("🌡️ [SHT45] San sang: %.1fC | %.1f%%\n", t, h);
    }
  } else {
    Serial.println("⚠️ Chua thay SHT45 (0x44)");
  }

  // 3. Khởi tạo SCD40 (0x62)
  bool scdOk = initScd40();
  if (scdOk) {
    portENTER_CRITICAL(&fftEnvMux);
    envSensorFlags |= ENV_FLAG_SCD40_OK;
    portEXIT_CRITICAL(&fftEnvMux);
    Serial.println("🫁 [SCD40] Khoi dong do dinh ky 5s/lan thanh cong!");
  } else {
    Serial.println("⚠️ Chua thay SCD40 (0x62)");
  }

  // 4. Khởi tạo PAJ7620 (0x73)
#if USE_GESTURE_SENSOR
  isPajOK = probeAndInitGesture();
  portENTER_CRITICAL(&fftEnvMux);
  if (isPajOK) envSensorFlags |= ENV_FLAG_PAJ_OK;
  else envSensorFlags &= ~ENV_FLAG_PAJ_OK;
  portEXIT_CRITICAL(&fftEnvMux);
  Serial.println(isPajOK ? "✅ PAJ7620U2 Đã Sẵn Sàng (Flip 180)!" : "⚠️ Chưa thấy PAJ7620U2 (0x73)");
#else
  isPajOK = false;
#endif

  // 5. Khởi tạo VEML7700 (0x10)
  bool vemlOk = initVeml7700();
  portENTER_CRITICAL(&fftEnvMux);
  if (vemlOk) {
    envSensorFlags2 |= ENV_FLAG2_VEML_OK;
  } else {
    envSensorFlags2 &= ~ENV_FLAG2_VEML_OK;
    roomLuxX10 = ROOM_LUX_INVALID;
  }
  portEXIT_CRITICAL(&fftEnvMux);
  Serial.println(vemlOk ? "☀️ [VEML7700] Da san sang (0x10)!" : "⚠️ Chua thay VEML7700 (0x10)");

  int pajErrCount = 0;
  int shtErrCount = 0;
  int scdErrCount = 0;
  int rtcErrCount = 0;
  int vemlErrCount = 0;
  int allBusFailCount = 0;

  unsigned long lastPajReprobeMs = millis();
  unsigned long lastShtMs = 0;
  unsigned long lastShtReprobeMs = millis();
  unsigned long lastScdPollMs = 0;
  unsigned long lastScdReprobeMs = millis();
  unsigned long scdFirstWaitMs = millis();
  unsigned long lastScdValidSampleMs = 0;
  unsigned long lastScdReinitMs = 0;
  uint16_t scdReadyFalseStreakLocal = 0;
  uint16_t scdZeroStreakLocal = 0;
  uint16_t scdLastWordLocal = 0;
  unsigned long lastRtcReadMs = millis();
  unsigned long lastRtcReprobeMs = millis();
  unsigned long lastRtcWriteMs = 0;
  unsigned long lastVemlPollMs = millis();
  unsigned long lastVemlReprobeMs = millis();
  unsigned long lastVemlFastEmitMs = 0;
  uint32_t lastEmittedLuxX10 = ROOM_LUX_INVALID;
  unsigned long lastScanMs = millis();

  for (;;) {
    if (isOtaUpdating) {
      vTaskDelay(pdMS_TO_TICKS(200));
      continue;
    }

    unsigned long nowMs = millis();

    // --- A. ĐỌC CỬ CHỈ PAJ7620 (MỖI ~55ms) ---
#if USE_GESTURE_SENSOR
    if (!isPajOK) {
      if (nowMs - lastPajReprobeMs >= 5000UL) {
        lastPajReprobeMs = nowMs;
        if (probeAndInitGesture()) {
          isPajOK = true;
          pajErrCount = 0;
          portENTER_CRITICAL(&fftEnvMux);
          envSensorFlags |= ENV_FLAG_PAJ_OK;
          portEXIT_CRITICAL(&fftEnvMux);
          Serial.println("✅ [PAJ7620] Đã phục hồi kết nối I2C!");
        }
      }
    } else {
      if (!probeI2cAddress(I2C_ADDR_PAJ7620)) {
        pajErrCount++;
        if (pajErrCount >= 3) {
          fftI2cRecoveries++;
          isPajOK = false;
          lastPajReprobeMs = nowMs;
          portENTER_CRITICAL(&fftEnvMux);
          envSensorFlags &= ~ENV_FLAG_PAJ_OK;
          portEXIT_CRITICAL(&fftEnvMux);
          Serial.println("⚠️ [PAJ7620] Mat phan hoi I2C -> cho do lai.");
        }
      } else {
        pajErrCount = 0;
        paj7620_gesture_t result;
        if (gestureSensor.getResult(result)) {
#if PAJ7620_ROTATE_180
          if (result == UP) result = DOWN;
          else if (result == DOWN) result = UP;
          else if (result == LEFT) result = RIGHT;
          else if (result == RIGHT) result = LEFT;
#endif
          switch (result) {
            case UP:
              portENTER_CRITICAL(&fftStateMux);
              standbyTheme = (standbyTheme - 1 + FFT_THEME_COUNT) % FFT_THEME_COUNT;
              if (screenPowerMode == SCREEN_FORCE_OFF) {
                screenPowerMode = SCREEN_FORCE_ON;
                isScreenOffByGesture = false;
              }
              markFftNvsDirty();
              fftTelemetryImmediate = true;
              portEXIT_CRITICAL(&fftStateMux);
              Serial.printf("👆 [Gesture] Theme truoc -> %d\n", standbyTheme);
              break;
            case DOWN:
              portENTER_CRITICAL(&fftStateMux);
              standbyTheme = (standbyTheme + 1) % FFT_THEME_COUNT;
              if (screenPowerMode == SCREEN_FORCE_OFF) {
                screenPowerMode = SCREEN_FORCE_ON;
                isScreenOffByGesture = false;
              }
              markFftNvsDirty();
              fftTelemetryImmediate = true;
              portEXIT_CRITICAL(&fftStateMux);
              Serial.printf("👇 [Gesture] Theme sau -> %d\n", standbyTheme);
              break;
            case RIGHT:
              portENTER_CRITICAL(&fftStateMux);
              screenPowerMode = SCREEN_FORCE_ON;
              isScreenOffByGesture = false;
              markFftNvsDirty();
              fftTelemetryImmediate = true;
              portEXIT_CRITICAL(&fftStateMux);
              Serial.println("👉 [Gesture] BẬT màn hình (Ghi đè AutoSleep)!");
              break;
            case LEFT:
              portENTER_CRITICAL(&fftStateMux);
              screenPowerMode = SCREEN_FORCE_OFF;
              isScreenOffByGesture = true;
              markFftNvsDirty();
              fftTelemetryImmediate = true;
              portEXIT_CRITICAL(&fftStateMux);
              Serial.println("👈 [Gesture] TẮT màn hình!");
              break;
            case CLOCKWISE:
              portENTER_CRITICAL(&fftStateMux);
              currentLogicBrightness = (uint8_t)constrain((int)currentLogicBrightness + 25, 10, 255);
              screenPowerMode = SCREEN_FORCE_ON;
              isScreenOffByGesture = false;
              markFftNvsDirty();
              fftTelemetryImmediate = true;
              portEXIT_CRITICAL(&fftStateMux);
              Serial.printf("🔄 [Gesture] Tăng sáng = %u\n", currentLogicBrightness);
              break;
            case ANTI_CLOCKWISE:
              portENTER_CRITICAL(&fftStateMux);
              currentLogicBrightness = (uint8_t)constrain((int)currentLogicBrightness - 25, 10, 255);
              screenPowerMode = SCREEN_FORCE_ON;
              isScreenOffByGesture = false;
              markFftNvsDirty();
              fftTelemetryImmediate = true;
              portEXIT_CRITICAL(&fftStateMux);
              Serial.printf("🔄 [Gesture] Giảm sáng = %u\n", currentLogicBrightness);
              break;
            default: break;
          }
        }
      }
    }
#endif

    // --- B. ĐỌC SHT45 (MỖI 2 GIÂY) ---
    if (!shtOk) {
      if (nowMs - lastShtReprobeMs >= 5000UL) {
        lastShtReprobeMs = nowMs;
        if (probeI2cAddress(I2C_ADDR_SHT45)) {
          shtOk = true;
          shtErrCount = 0;
          lastShtMs = 0;
          Serial.println("✅ [SHT45] Da ket noi lai I2C!");
        }
      }
    } else if (nowMs - lastShtMs >= 2000UL) {
      lastShtMs = nowMs;
      float t = 0.0f, h = 0.0f;
      if (readSht45(t, h)) {
        shtErrCount = 0;
        int16_t nextT = (int16_t)roundf(t * 10.0f);
        uint16_t nextH = (uint16_t)roundf(h * 10.0f);
        bool shtChanged = false;
        portENTER_CRITICAL(&fftEnvMux);
        if (roomTempX10 != nextT || roomHumX10 != nextH || !(envSensorFlags & ENV_FLAG_SHT45_OK)) {
          shtChanged = true;
        }
        roomTempX10 = nextT;
        roomHumX10 = nextH;
        envSensorFlags |= ENV_FLAG_SHT45_OK;
        envTempSource = 1;
        portEXIT_CRITICAL(&fftEnvMux);
        if (shtChanged) fftEnvImmediate = true;
      } else {
        shtErrCount++;
        if (shtErrCount >= 3) {
          shtOk = false;
          lastShtReprobeMs = nowMs;
          portENTER_CRITICAL(&fftEnvMux);
          envSensorFlags &= ~ENV_FLAG_SHT45_OK;
          if (scdTempX10 != -32768 && (envSensorFlags & ENV_FLAG_SCD40_OK)) {
            roomTempX10 = scdTempX10;
            roomHumX10 = scdHumX10;
            envTempSource = 2;
          } else {
            roomTempX10 = -32768;
            roomHumX10 = 0xFFFF;
            envTempSource = 0;
          }
          portEXIT_CRITICAL(&fftEnvMux);
          Serial.println("⚠️ [SHT45] Loi doc I2C 3 lan -> cho do lai.");
        }
      }
    }

    // --- C. ĐỌC SCD40 CO2 (KIỂM TRA DATA READY MỖI 1.5 GIÂY + WATCHDOG PHỤC HỒI) ---
    if (pendingScd40Frc) {
      pendingScd40Frc = false;
      int16_t corr = 0;
      bool frcOk = scd40ForcedRecalibrate(400, corr);
      lastScd40FrcCorr = corr;
      lastScd40FrcStatus = frcOk ? 2 : -1;
      if (frcOk) {
        scdOk = true;
        scdErrCount = 0;
        lastScdValidSampleMs = 0;
        scdFirstWaitMs = millis();
        lastScdReinitMs = scdFirstWaitMs;
        scdReadyFalseStreakLocal = 0;
        scdZeroStreakLocal = 0;
        portENTER_CRITICAL(&fftEnvMux);
        envSensorFlags |= ENV_FLAG_SCD40_OK;
        envSensorFlags &= ~(ENV_FLAG_SCD40_STALE | ENV_FLAG_SCD40_ZERO);
        portEXIT_CRITICAL(&fftEnvMux);
        fftEnvImmediate = true;
      }
      lastScdPollMs = millis();
      Serial.printf("🔧 [SCD40] FRC 400ppm %s (corr=%d)\n", frcOk ? "OK" : "FAIL", (int)corr);
    }

    if (pendingScd40Reinit) {
      pendingScd40Reinit = false;
      bool reOk = initScd40();
      unsigned long curMs = millis();
      scdOk = reOk;
      scdErrCount = 0;
      if (reOk) {
        lastScdValidSampleMs = 0;
      } else {
        lastScdReprobeMs = curMs;
      }
      scdFirstWaitMs = curMs;
      lastScdReinitMs = curMs;
      scdReadyFalseStreakLocal = 0;
      scdZeroStreakLocal = 0;
      portENTER_CRITICAL(&fftEnvMux);
      scdReinitCount++;
      if (reOk) envSensorFlags |= ENV_FLAG_SCD40_OK;
      else envSensorFlags &= ~ENV_FLAG_SCD40_OK;
      envSensorFlags &= ~(ENV_FLAG_SCD40_STALE | ENV_FLAG_SCD40_ZERO);
      portEXIT_CRITICAL(&fftEnvMux);
      fftEnvImmediate = true;
      lastScdPollMs = curMs;
      Serial.printf("🔄 [SCD40] Manual Reinit %s\n", reOk ? "OK" : "FAIL");
    }

    if (pendingScd40SelfTest) {
      pendingScd40SelfTest = false;
      uint16_t stCode = 0xFFFF;
      bool stCommOk = scd40SelfTest(stCode, &isOtaUpdating);
      bool stPass = stCommOk && (stCode == 0);
      unsigned long curMs = millis();
      lastScd40SelfTestCode = stCode;
      if (isOtaUpdating) {
        lastScd40SelfTestStatus = 0;
      } else if (!stCommOk) {
        lastScd40SelfTestStatus = -1;
        scdOk = false;
        lastScdReprobeMs = curMs;
        portENTER_CRITICAL(&fftEnvMux);
        envSensorFlags &= ~ENV_FLAG_SCD40_OK;
        envSensorFlags |= ENV_FLAG_SCD40_ST_FAIL;
        portEXIT_CRITICAL(&fftEnvMux);
        fftEnvImmediate = true;
      } else {
        lastScd40SelfTestStatus = stPass ? 2 : -1;
        scdOk = true;
        scdErrCount = 0;
        lastScdValidSampleMs = 0;
        scdFirstWaitMs = curMs;
        lastScdReinitMs = curMs;
        scdReadyFalseStreakLocal = 0;
        scdZeroStreakLocal = 0;
        portENTER_CRITICAL(&fftEnvMux);
        envSensorFlags |= ENV_FLAG_SCD40_OK;
        envSensorFlags &= ~(ENV_FLAG_SCD40_STALE | ENV_FLAG_SCD40_ZERO);
        if (stPass) envSensorFlags &= ~ENV_FLAG_SCD40_ST_FAIL;
        else envSensorFlags |= ENV_FLAG_SCD40_ST_FAIL;
        portEXIT_CRITICAL(&fftEnvMux);
        fftEnvImmediate = true;
      }
      lastScdPollMs = curMs;
      Serial.printf("🧪 [SCD40] Self-Test %s (comm=%d, code=0x%04X)\n",
                    isOtaUpdating ? "ABORTED" : (stPass ? "PASS" : "FAIL"),
                    stCommOk ? 1 : 0, (unsigned int)stCode);
    }

    if (!scdOk) {
      if (nowMs - lastScdReprobeMs >= 10000UL) {
        lastScdReprobeMs = nowMs;
        if (initScd40()) {
          scdOk = true;
          scdErrCount = 0;
          lastScdValidSampleMs = 0;
          scdFirstWaitMs = nowMs;
          lastScdReinitMs = nowMs;
          scdReadyFalseStreakLocal = 0;
          scdZeroStreakLocal = 0;
          portENTER_CRITICAL(&fftEnvMux);
          scdReinitCount++;
          envSensorFlags |= ENV_FLAG_SCD40_OK;
          envSensorFlags &= ~(ENV_FLAG_SCD40_STALE | ENV_FLAG_SCD40_ZERO);
          portEXIT_CRITICAL(&fftEnvMux);
          fftEnvImmediate = true;
          Serial.println("✅ [SCD40] Da phuc hoi ket noi I2C!");
        }
      }
    } else if (nowMs - lastScdPollMs >= 1500UL) {
      lastScdPollMs = nowMs;
      bool ready = false;
      bool scdCommOk = false;
      uint16_t rawWord = 0;
      if (scd40DataReady(ready, &rawWord)) {
        scdLastWordLocal = rawWord;
        if (!ready) {
          scdCommOk = true;
          if (scdReadyFalseStreakLocal < 65000U) scdReadyFalseStreakLocal++;
        } else {
          scdReadyFalseStreakLocal = 0;
          uint16_t co2 = 0;
          float t = 0.0f, h = 0.0f;
          if (readScd40(co2, t, h)) {
            scdCommOk = true;
            if (co2 > 0) {
              scdZeroStreakLocal = 0;
              lastScdValidSampleMs = nowMs;
              portENTER_CRITICAL(&fftEnvMux);
              roomCo2Ppm = co2;
              scdTempX10 = (int16_t)roundf(t * 10.0f);
              scdHumX10 = (uint16_t)roundf(constrain(h, 0.0f, 100.0f) * 10.0f);
              envSensorFlags |= ENV_FLAG_SCD40_OK;
              envSensorFlags &= ~(ENV_FLAG_SCD40_STALE | ENV_FLAG_SCD40_ZERO);
              scdLastSampleAgeSec = 0;
              scdReadyFalseStreak = 0;
              scdZeroStreak = 0;
              scdLastReadyWord = scdLastWordLocal;
              if (!shtOk) {
                roomTempX10 = scdTempX10;
                roomHumX10 = scdHumX10;
                envTempSource = 2;
              }
              portEXIT_CRITICAL(&fftEnvMux);
              fftEnvImmediate = true;
            } else {
              if (scdZeroStreakLocal < 65000U) scdZeroStreakLocal++;
              portENTER_CRITICAL(&fftEnvMux);
              envSensorFlags |= (ENV_FLAG_SCD40_OK | ENV_FLAG_SCD40_ZERO);
              scdZeroStreak = scdZeroStreakLocal;
              scdLastReadyWord = scdLastWordLocal;
              portEXIT_CRITICAL(&fftEnvMux);
            }
          }
        }
      }
      if (scdCommOk) {
        scdErrCount = 0;
      } else {
        scdErrCount++;
        if (scdErrCount >= 4) {
          scdOk = false;
          lastScdReprobeMs = nowMs;
          portENTER_CRITICAL(&fftEnvMux);
          envSensorFlags &= ~ENV_FLAG_SCD40_OK;
          roomCo2Ppm = 0;
          scdTempX10 = -32768;
          scdHumX10 = 0xFFFF;
          if (envTempSource == 2) {
            roomTempX10 = -32768;
            roomHumX10 = 0xFFFF;
            envTempSource = 0;
          }
          portEXIT_CRITICAL(&fftEnvMux);
          fftEnvImmediate = true;
          Serial.println("⚠️ [SCD40] Loi giao tiep I2C -> cho khoi tao lai.");
        }
      }

      if (scdOk) {
        unsigned long refMs = (lastScdValidSampleMs > 0) ? lastScdValidSampleMs : scdFirstWaitMs;
        unsigned long ageMs = nowMs - refMs;
        portENTER_CRITICAL(&fftEnvMux);
        scdLastSampleAgeSec = (uint32_t)(ageMs / 1000UL);
        scdReadyFalseStreak = scdReadyFalseStreakLocal;
        scdZeroStreak = scdZeroStreakLocal;
        scdLastReadyWord = scdLastWordLocal;
        portEXIT_CRITICAL(&fftEnvMux);

        if (ageMs >= 25000UL) {
          bool flagChanged = false;
          portENTER_CRITICAL(&fftEnvMux);
          uint8_t prevF = envSensorFlags;
          envSensorFlags |= ENV_FLAG_SCD40_STALE;
          if (scdZeroStreakLocal > 0) envSensorFlags |= ENV_FLAG_SCD40_ZERO;
          if (ageMs >= 60000UL && roomCo2Ppm != 0) {
            roomCo2Ppm = 0;
            flagChanged = true;
          }
          if (envSensorFlags != prevF) flagChanged = true;
          portEXIT_CRITICAL(&fftEnvMux);
          if (flagChanged) fftEnvImmediate = true;

          if (lastScdReinitMs == 0 || (nowMs - lastScdReinitMs >= 25000UL)) {
            lastScdReinitMs = nowMs;
            Serial.printf("🔄 [SCD40] Qua han %lus khong co mau moi (readyFalse=%u, zero=%u, word=0x%04X) -> Reinit...\n",
                          (unsigned long)(ageMs / 1000UL), (unsigned int)scdReadyFalseStreakLocal,
                          (unsigned int)scdZeroStreakLocal, (unsigned int)scdLastWordLocal);
            bool reOk = initScd40();
            portENTER_CRITICAL(&fftEnvMux);
            scdReinitCount++;
            if (reOk) envSensorFlags |= ENV_FLAG_SCD40_OK;
            else envSensorFlags &= ~ENV_FLAG_SCD40_OK;
            portEXIT_CRITICAL(&fftEnvMux);
            fftEnvImmediate = true;
            if (!reOk) {
              scdOk = false;
              lastScdReprobeMs = nowMs;
            }
          }
        }
      }
    }

    // --- D. ĐỌC & ĐỒNG BỘ DS3231 RTC (MỖI 30 GIÂY HOẶC KHI CÓ YÊU CẦU NTP) ---
    uint32_t reqSyncEpoch = 0;
    unsigned long reqAtMs = 0;
    portENTER_CRITICAL(&fftEnvMux);
    reqSyncEpoch = pendingRtcSyncEpoch;
    reqAtMs = pendingRtcSyncAtMs;
    pendingRtcSyncEpoch = 0;
    pendingRtcSyncAtMs = 0;
    portEXIT_CRITICAL(&fftEnvMux);

    unsigned long rtcNowMs = millis();
    int32_t rtcReqAgeMs = (int32_t)(rtcNowMs - reqAtMs);
    if (rtcReqAgeMs < 0) rtcReqAgeMs = 0;

    if (reqSyncEpoch >= 1700000000UL && rtcOk &&
        rtcReqAgeMs <= 5000 &&
        (lastRtcWriteMs == 0 || (rtcNowMs - lastRtcWriteMs >= 12UL * 3600UL * 1000UL))) {
      uint32_t adjEpoch = reqSyncEpoch + (uint32_t)(rtcReqAgeMs / 1000);
      uint32_t curRtc = 0;
      bool osc = true;
      bool readOk = readDs3231Epoch(curRtc, osc);
      int64_t drift = (int64_t)adjEpoch - (int64_t)curRtc;
      if (!readOk || osc || curRtc < 1700000000UL || llabs(drift) > 3) {
        if (writeDs3231Epoch(adjEpoch)) {
          lastRtcWriteMs = rtcNowMs;
          portENTER_CRITICAL(&fftEnvMux);
          ds3231Epoch = adjEpoch;
          envSensorFlags |= (ENV_FLAG_DS3231_OK | ENV_FLAG_RTC_VALID);
          portEXIT_CRITICAL(&fftEnvMux);
          Serial.printf("🕒 [DS3231] Da dong bo chuan NTP -> RTC (epoch=%lu, lech=%llds)\n",
                        (unsigned long)adjEpoch, (long long)drift);
        }
      }
    } else if (!rtcOk) {
      if (nowMs - lastRtcReprobeMs >= 10000UL) {
        lastRtcReprobeMs = nowMs;
        if (probeI2cAddress(I2C_ADDR_DS3231)) {
          rtcOk = true;
          rtcErrCount = 0;
          lastRtcReadMs = 0;
        }
      }
    } else if (nowMs - lastRtcReadMs >= 30000UL) {
      lastRtcReadMs = nowMs;
      uint32_t curRtc = 0;
      bool osc = true;
      if (readDs3231Epoch(curRtc, osc)) {
        rtcErrCount = 0;
        bool valid = (!osc && curRtc >= 1700000000UL);
        portENTER_CRITICAL(&fftEnvMux);
        ds3231Epoch = curRtc;
        envSensorFlags |= ENV_FLAG_DS3231_OK;
        if (valid) envSensorFlags |= ENV_FLAG_RTC_VALID;
        else envSensorFlags &= ~ENV_FLAG_RTC_VALID;
        portEXIT_CRITICAL(&fftEnvMux);
        if (valid && (uint32_t)time(nullptr) < 1700000000UL) {
          applySystemEpochUtc(curRtc);
        }
      } else {
        rtcErrCount++;
        if (rtcErrCount >= 3) {
          rtcOk = false;
          lastRtcReprobeMs = nowMs;
          portENTER_CRITICAL(&fftEnvMux);
          envSensorFlags &= ~(ENV_FLAG_DS3231_OK | ENV_FLAG_RTC_VALID);
          portEXIT_CRITICAL(&fftEnvMux);
        }
      }
    }

    // --- D2. ĐỌC ÁNH SÁNG VEML7700 (MỖI 500ms) ---
    if (!vemlOk) {
      if (nowMs - lastVemlReprobeMs >= 10000UL) {
        lastVemlReprobeMs = nowMs;
        if (initVeml7700()) {
          vemlOk = true;
          vemlErrCount = 0;
          lastVemlPollMs = 0;
          scanI2cBusInto(scanBuf, sizeof(scanBuf));
          portENTER_CRITICAL(&fftEnvMux);
          strlcpy(fftI2cScanStr, scanBuf, sizeof(fftI2cScanStr));
          envSensorFlags2 |= ENV_FLAG2_VEML_OK;
          portEXIT_CRITICAL(&fftEnvMux);
          fftEnvImmediate = true;
          Serial.println("✅ [VEML7700] Da phuc hoi ket noi I2C (0x10)!");
        }
      }
    } else if (nowMs - lastVemlPollMs >= 500UL) {
      lastVemlPollMs = nowMs;
      float lux = 0.0f;
      if (readVeml7700Lux(lux)) {
        vemlErrCount = 0;
        uint32_t lx10 = (uint32_t)lroundf(constrain(lux, 0.0f, 200000.0f) * 10.0f);
        portENTER_CRITICAL(&fftEnvMux);
        roomLuxX10 = lx10;
        envSensorFlags2 |= ENV_FLAG2_VEML_OK;
        portEXIT_CRITICAL(&fftEnvMux);
        uint32_t diffLx = (lastEmittedLuxX10 == ROOM_LUX_INVALID) ? 99999UL
                        : (lx10 >= lastEmittedLuxX10 ? (lx10 - lastEmittedLuxX10) : (lastEmittedLuxX10 - lx10));
        uint32_t thLx = (lastEmittedLuxX10 == ROOM_LUX_INVALID) ? 0UL : (uint32_t)max((uint32_t)20, (uint32_t)(lastEmittedLuxX10 / 20));
        if (diffLx >= thLx && (nowMs - lastVemlFastEmitMs >= 600UL || lastEmittedLuxX10 == ROOM_LUX_INVALID)) {
          lastEmittedLuxX10 = lx10;
          lastVemlFastEmitMs = nowMs;
          fftEnvImmediate = true;
        }
      } else {
        vemlErrCount++;
        if (vemlErrCount >= 3) {
          vemlOk = false;
          lastVemlReprobeMs = nowMs;
          lastEmittedLuxX10 = ROOM_LUX_INVALID;
          portENTER_CRITICAL(&fftEnvMux);
          roomLuxX10 = ROOM_LUX_INVALID;
          envSensorFlags2 &= ~ENV_FLAG2_VEML_OK;
          portEXIT_CRITICAL(&fftEnvMux);
          fftEnvImmediate = true;
          Serial.println("⚠️ [VEML7700] Mat ket noi I2C (0x10)!");
        }
      }
    }

    // --- E. PHỤC HỒI TOÀN BUS CHỈ KHI TẤT CẢ CẢM BIẾN ĐỀU MẤT KẾT NỐI ---
    if (!isPajOK && !shtOk && !scdOk && !rtcOk && !vemlOk) {
      if (nowMs - lastScanMs >= 15000UL) {
        lastScanMs = nowMs;
        allBusFailCount++;
        if (allBusFailCount >= 2) {
          allBusFailCount = 0;
          fftI2cRecoveries++;
          Serial.println("🔄 [I2C] Khoi dong lai bus Wire (tat ca thiet bi im lang)...");
          Wire.end();
          vTaskDelay(pdMS_TO_TICKS(15));
          i2cRecoverBus(SDA_PIN, SCL_PIN);
          Wire.begin(SDA_PIN, SCL_PIN);
          Wire.setClock(100000);
          Wire.setTimeOut(50);
          scanI2cBusInto(scanBuf, sizeof(scanBuf));
          portENTER_CRITICAL(&fftEnvMux);
          strlcpy(fftI2cScanStr, scanBuf, sizeof(fftI2cScanStr));
          portEXIT_CRITICAL(&fftEnvMux);
        }
      }
    } else {
      allBusFailCount = 0;
    }

    vTaskDelay(pdMS_TO_TICKS(GES_REACTION_TIME));
  }
}

