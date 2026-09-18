#ifndef DEVICE_H
#define DEVICE_H

#include "Config.h"

// --- 1. KHỞI TẠO ĐỐI TƯỢNG PHẦN CỨNG ---
HardwareSerial voiceSerial(2);
DFRobot_DF2301Q_UART asr(&voiceSerial);

// --- 2. BIẾN TRẠNG THÁI HỆ THỐNG ---
int currentBrightness = 0;
int targetBrightness = 0;
unsigned long lastFadeTime = 0;

bool systemActive = false;     // Đèn đang bật / mục tiêu bật
bool manualSleep = false;      // Đã tắt thủ công khi radar vẫn còn HIGH (chống tự bật lại)
bool manualOverride = false;   // Được bật bằng Remote IR / Giọng nói (quyền ưu tiên cao nhất, bypass giờ giới nghiêm)
bool voiceReady = false;
bool lastHlkState = false;

// --- 3. ĐỒNG BỘ THỜI GIAN NTP & PHÂN LOẠI KHUNG GIỜ ---
inline void syncNTPTime() {
  configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
  Serial.println("NTP: Dang dong bo gio GMT+7...");
}

inline int getHour() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo)) return -1;
  return timeinfo.tm_hour;
}

inline int getMinute() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo)) return -1;
  return timeinfo.tm_min;
}

// Chiều tối: 17h -> 21h (Bật sáng tối đa)
inline bool isEveningTime() {
  int h = getHour();
  if (h == -1) return false;
  return (h >= GIO_BAT_DEN_TOI && h < GIO_BAT_DEN_NGU);
}

// Ban đêm: 21h -> 01h (Bật sáng dịu NIGHT_MODE)
inline bool isNightTime() {
  int h = getHour();
  if (h == -1) return false;
  return (h >= GIO_BAT_DEN_NGU || h < GIO_TAT_HET);
}

// Giờ ngủ sâu: 01h -> 06h (Radar không tự động bật đèn)
inline bool isDeepSleepTime() {
  int h = getHour();
  if (h == -1) return false;
  return (h >= GIO_TAT_HET && h < GIO_THUC_DAY);
}

// --- 4. LOGIC ĐIỀU KHIỂN ĐÈN NON-BLOCKING FADE ---
inline void setTargetBrightness(int target, bool isManual = false) {
  if (target < 0) target = 0;
  if (target > MAX_BRIGHTNESS) target = MAX_BRIGHTNESS;
  targetBrightness = target;

  if (isManual) {
    if (target > 0) {
      systemActive = true;
      manualOverride = true;  // Người dùng chủ động bật -> Ghi đè ưu tiên cao nhất
      manualSleep = false;    // Hủy cờ tắt tay
      Serial.printf("[MANUAL] Bat den / Chinh do sang: %d (Override active)\n", target);
    } else {
      systemActive = false;
      manualOverride = false;
      // Nếu tắt bằng tay khi radar vẫn đang thấy người -> khóa radar không cho tự bật lại
      if (digitalRead(HLK_OUT_PIN) == HIGH) {
        manualSleep = true;
        Serial.println("[MANUAL] Tat den trong phong (ManualSleep = TRUE)");
      } else {
        Serial.println("[MANUAL] Tat den");
      }
    }
  } else {
    // Kích hoạt tự động từ Radar
    if (target > 0) {
      systemActive = true;
      Serial.printf("[AUTO] Radar kich hoat bat den: %d\n", target);
    } else {
      systemActive = false;
      Serial.println("[AUTO] Radar tat den (het nguoi)");
    }
  }
}

inline void changeBrightness(int amount) {
  int newBr = targetBrightness + amount;
  if (newBr > MAX_BRIGHTNESS) newBr = MAX_BRIGHTNESS;
  if (newBr < 5) newBr = 5;
  setTargetBrightness(newBr, true);
}

inline void updateLightFade() {
  if (currentBrightness != targetBrightness) {
    unsigned long now = millis();
    if (now - lastFadeTime >= FADE_INTERVAL_MS) {
      lastFadeTime = now;
      currentBrightness += (targetBrightness > currentBrightness) ? 1 : -1;
      ledcWrite(PWM_CHANNEL, currentBrightness);
    }
  }
}

// --- 5. LOGIC BẬT / TẮT THEO KỊCH BẢN ---
inline void systemTurnON(bool isManual = false) {
  int targetLight = 0;
  
  if (isNightTime()) {
    targetLight = NIGHT_MODE;
  } else if (isEveningTime()) {
    targetLight = MAX_BRIGHTNESS;
  } else if (isDeepSleepTime()) {
    // Trong giờ ngủ sâu (1h - 6h):
    // - Nếu bấm bằng tay (IR / Voice): Cho phép bật dịu NIGHT_MODE (Bypass 1h sáng)
    // - Nếu là Radar tự động: KHÔNG tự bật để không phá giấc ngủ
    if (isManual) {
      targetLight = NIGHT_MODE;
    } else {
      return;
    }
  } else {
    // Ban ngày (6h - 17h): Bấm tay thì bật MAX, tự động thì không bật
    if (isManual) targetLight = MAX_BRIGHTNESS;
    else return;
  }

  setTargetBrightness(targetLight, isManual);
}

inline void systemTurnOFF(bool isManual = false) {
  setTargetBrightness(0, isManual);
}

#endif