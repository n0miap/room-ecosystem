#ifndef GESTURE_CONTROL_H
#define GESTURE_CONTROL_H

#include "Config.h"

inline bool probeAndInitGesture(bool reinitWire) {
  if (reinitWire) {
    Wire.end();
    delay(10);
    Wire.begin(SDA_PIN, SCL_PIN);
    Wire.setTimeOut(50);
  }
  Wire.beginTransmission(0x73);
  if (Wire.endTransmission() != 0) {
    return false;
  }
  return gestureSensor.init();
}

inline void gestureTask(void * pvParameters) {
#if !USE_GESTURE_SENSOR
  Serial.println("ℹ️ Cảm biến cử chỉ PAJ7620 đã được tắt trong Config.h.");
  vTaskDelete(NULL);
  return;
#endif

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setTimeOut(50);
  isPajOK = probeAndInitGesture(false);
  if (isPajOK) {
    Serial.println("✅ PAJ7620U2 Đã Sẵn Sàng!");
  } else {
    Serial.println("⚠️ Chưa thấy PAJ7620U2 — sẽ tự dò lại định kỳ mỗi 4 giây.");
  }

  int errorCount = 0;
  const int MAX_I2C_ERRORS = 3;
  bool needWireReinit = false;
  unsigned long lastReprobeMs = millis();

  for (;;) {
    if (isOtaUpdating) {
      vTaskDelay(pdMS_TO_TICKS(200));
      continue;
    }

    if (!isPajOK) {
      unsigned long nowMs = millis();
      if (nowMs - lastReprobeMs >= 4000) {
        lastReprobeMs = nowMs;
        if (probeAndInitGesture(needWireReinit)) {
          isPajOK = true;
          needWireReinit = false;
          errorCount = 0;
          Serial.println("✅ [PAJ7620] Đã phục hồi kết nối I2C!");
        } else {
          needWireReinit = false;
        }
      }
      vTaskDelay(pdMS_TO_TICKS(250));
      continue;
    }

    // Ping nhanh kiểm tra đường truyền I2C trước khi đọc thanh ghi
    Wire.beginTransmission(0x73);
    if (Wire.endTransmission() != 0) {
      errorCount++;
      if (errorCount >= MAX_I2C_ERRORS) {
        fftI2cRecoveries++;
        Serial.println("⚠️ [PAJ7620] Lỗi I2C tạm thời -> chuyển sang chờ phục hồi.");
        isPajOK = false;
        needWireReinit = true;
        lastReprobeMs = millis();
      }
    } else {
      errorCount = 0;
      paj7620_gesture_t result;
      if (gestureSensor.getResult(result)) {
        switch (result) {
          case UP:
            portENTER_CRITICAL(&fftStateMux);
            standbyTheme = (standbyTheme - 1 + 8) % 8;
            if (screenPowerMode == SCREEN_FORCE_OFF) {
              screenPowerMode = SCREEN_FORCE_ON;
              isScreenOffByGesture = false;
            }
            markFftNvsDirty();
            fftTelemetryImmediate = true;
            portEXIT_CRITICAL(&fftStateMux);
            Serial.println("👆 [Gesture] Đổi Theme trước!");
            break;
          case DOWN:
            portENTER_CRITICAL(&fftStateMux);
            standbyTheme = (standbyTheme + 1) % 8;
            if (screenPowerMode == SCREEN_FORCE_OFF) {
              screenPowerMode = SCREEN_FORCE_ON;
              isScreenOffByGesture = false;
            }
            markFftNvsDirty();
            fftTelemetryImmediate = true;
            portEXIT_CRITICAL(&fftStateMux);
            Serial.println("👇 [Gesture] Đổi Theme sau!");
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
    vTaskDelay(pdMS_TO_TICKS(GES_REACTION_TIME));
  }
}

#endif
