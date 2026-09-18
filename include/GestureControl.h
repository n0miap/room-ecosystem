#ifndef GESTURE_CONTROL_H
#define GESTURE_CONTROL_H

#include "Config.h"

inline void gestureTask(void * pvParameters) {
  Wire.begin(SDA_PIN, SCL_PIN);
  if (!gestureSensor.init()) { Serial.println("❌ PAJ7620U2 Init Thất Bại."); isPajOK = false; } 
  else { Serial.println("✅ PAJ7620U2 Đã Sẵn Sàng!"); isPajOK = true; }

  for (;;) {
    if (isPajOK) {
      paj7620_gesture_t result;
      if (gestureSensor.getResult(result)) {
        switch (result) {
          case UP:    standbyTheme = (standbyTheme - 1 + 5) % 5; break; // Vuốt Trái
          case DOWN:  standbyTheme = (standbyTheme + 1) % 5; break;   // Vuốt Phải
          case RIGHT: isScreenOffByGesture = false; break;           // Vuốt Lên -> Bật
          case LEFT:  isScreenOffByGesture = true; break;            // Vuốt Xuống -> Tắt
          default: break;
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(GES_REACTION_TIME));
  }
}

#endif