#ifndef GESTURE_CONTROL_H
#define GESTURE_CONTROL_H

#include "Config.h"

inline void gestureTask(void * pvParameters) {
#if !USE_GESTURE_SENSOR
  Serial.println("ℹ️ Cảm biến cử chỉ PAJ7620 đã được tắt trong Config.h.");
  vTaskDelete(NULL);
  return;
#endif

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setTimeOut(50); // Timeout ngắn 50ms tránh treo I2C

  // 1. Thử ping địa chỉ 0x73 của chip PAJ7620
  Wire.beginTransmission(0x73);
  uint8_t pingErr = Wire.endTransmission();
  if (pingErr != 0) {
    Serial.println("❌ Không tìm thấy cảm biến PAJ7620U2 trên I2C (ping 0x73 thất bại).");
    Serial.println("ℹ️ Đã tự động tắt tính năng cử chỉ & giải phóng I2C để tránh spam lỗi.");
    isPajOK = false;
    vTaskDelete(NULL); // Hủy task ngay lập tức, triệt tiêu lỗi spam
    return;
  }

  // 2. Khởi tạo chip PAJ7620
  if (!gestureSensor.init()) { 
    Serial.println("❌ PAJ7620U2 Init Thất Bại (ID không khớp hoặc lỗi giao tiếp)."); 
    Serial.println("ℹ️ Đã tự động tắt tính năng cử chỉ & giải phóng I2C.");
    isPajOK = false; 
    vTaskDelete(NULL);
    return;
  } 

  Serial.println("✅ PAJ7620U2 Đã Sẵn Sàng!"); 
  isPajOK = true;

  int errorCount = 0;
  const int MAX_I2C_ERRORS = 3;

  for (;;) {
    if (isPajOK) {
      // 3. Ping nhanh kiểm tra đường truyền I2C trước khi gọi hàm đọc thanh ghi
      Wire.beginTransmission(0x73);
      if (Wire.endTransmission() != 0) {
        errorCount++;
        if (errorCount >= MAX_I2C_ERRORS) {
          Serial.println("⚠️ Mất kết nối I2C với PAJ7620U2! Đã tự động dừng tính năng cử chỉ để tránh spam lỗi.");
          isPajOK = false;
          vTaskDelete(NULL); // Dừng hẳn task nếu mất dây/rút cảm biến
          return;
        }
      } else {
        errorCount = 0; // Kết nối tốt -> reset bộ đếm lỗi
        paj7620_gesture_t result;
        if (gestureSensor.getResult(result)) {
          switch (result) {
            case UP:    
              standbyTheme = (standbyTheme - 1 + 8) % 8; 
              if (screenPowerMode == SCREEN_FORCE_OFF) {
                screenPowerMode = SCREEN_FORCE_ON; // Chỉ bật lại nếu đang bị ép tắt; giữ nguyên SCREEN_AUTO nếu đang Auto
                isScreenOffByGesture = false;
              }
              markFftNvsDirty();
              Serial.println("👆 [Gesture] Đổi Theme!");
              break;
            case DOWN:  
              standbyTheme = (standbyTheme + 1) % 8; 
              if (screenPowerMode == SCREEN_FORCE_OFF) {
                screenPowerMode = SCREEN_FORCE_ON;
                isScreenOffByGesture = false;
              }
              markFftNvsDirty();
              Serial.println("👇 [Gesture] Đổi Theme!");
              break;
            case RIGHT: 
              screenPowerMode = SCREEN_FORCE_ON; // Vuốt BẬT -> Có quyền tối cao, ép bật ghi đè AutoSleep!
              isScreenOffByGesture = false;
              markFftNvsDirty();
              Serial.println("👉 [Gesture] BẬT màn hình (Ghi đè AutoSleep)!");
              break;
            case LEFT:  
              screenPowerMode = SCREEN_FORCE_OFF; // Vuốt TẮT -> Ép tắt màn hình
              isScreenOffByGesture = true;
              markFftNvsDirty();
              Serial.println("👈 [Gesture] TẮT màn hình!");
              break;
            default: break;
          }
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(GES_REACTION_TIME));
  }
}

#endif
