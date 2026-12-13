#include "Config.h"
#include "DisplayDriver.h"
#include "Storage.h"
#include <WebServer.h>
#include <WebSocketsServer.h>
#include <DFRobot_DF2301Q.h>
#pragma pack() // BẮT BUỘC: Vá lỗi thư viện DFRobot_DF2301Q để sót #pragma pack(1)

// Hardware & network singletons (khai báo extern tại headers)
LGFX lcd;
Adafruit_NeoPixel rgbLed(NUM_LEDS, RGB_LED_PIN, NEO_GRB + NEO_KHZ800);
DFRobot_DF2301Q_I2C asr(&Wire, VOICE_I2C_ADDR);
HardwareSerial radarSerial(1);
Preferences prefs;
WebServer webServer(80);
WebSocketsServer webSocket(81);
AnimatedGIF gif;

SystemSettings settings = {};
unsigned long lastTouchOrActivity = 0;
bool screenDimmed = false;
bool screenBlanked = false;
bool touchAvailable = false;

uint8_t dashboardSlots[5] = {
  ACT_ID_LAMP_TOGGLE,
  ACT_ID_FAN_TOGGLE,
  ACT_ID_NIGHT_MODE,
  ACT_ID_LAMP_MINUS,
  ACT_ID_LAMP_PLUS
};

IrKeyItem irKeys[TOTAL_IR_KEYS] = {
  {"1. Bật/Tắt Đèn",      CODE_POWER_BTN, CODE_POWER_BTN, ACT_ID_LAMP_TOGGLE},
  {"2. Tăng Sáng (+)",    CODE_TANG,      CODE_TANG,      ACT_ID_LAMP_PLUS},
  {"3. Giảm Sáng (-)",    CODE_GIAM,      CODE_GIAM,      ACT_ID_LAMP_MINUS},
  {"4. Ngủ/Max Toggle",   CODE_NGU,       CODE_NGU,       ACT_ID_LAMP_NIGHT_MAX},
  {"5. Bật/Tắt Quạt",     CODE_QUAT_0,    CODE_QUAT_0,    ACT_ID_FAN_TOGGLE},
  {"6. Bật Quạt ON",      CODE_QUAT_1,    CODE_QUAT_1,    ACT_ID_FAN_ON},
  {"7. Tắt Tất Cả",       CODE_EXIT,      CODE_EXIT,      ACT_ID_OFF_ALL},
  {"8. Màn Hình GIF",     0x00000000,     0x00000000,     ACT_ID_OPEN_GIF},
  {"9. Thẻ Nhớ SD",       0x00000000,     0x00000000,     ACT_ID_SD_TOGGLE},
  {"10. Tự Động Đèn",     0x00000000,     0x00000000,     ACT_ID_AUTO_TOGGLE},
  {"11. Màn Hình <",      0x00000000,     0x00000000,     ACT_ID_SCREEN_LEFT},
  {"12. Màn Hình >",      0x00000000,     0x00000000,     ACT_ID_SCREEN_RIGHT},
  {"13. Trạng Thái",      0x00000000,     0x00000000,     ACT_ID_TOGGLE_HEALTH},

  {"FFT Bật/Tắt",       0x00000000,     0x00000000,     ACT_ID_FFT_POWER},
  {"FFT Tự Động",       0x00000000,     0x00000000,     ACT_ID_FFT_AUTO},
  {"FFT Ngủ/Max Tog",   0x00000000,     0x00000000,     ACT_ID_FFT_NIGHT},
  {"FFT Tăng Sáng",     0x00000000,     0x00000000,     ACT_ID_FFT_BR_UP},
  {"FFT Giảm Sáng",     0x00000000,     0x00000000,     ACT_ID_FFT_BR_DOWN},
  {"FFT Theme Trước",   0x00000000,     0x00000000,     ACT_ID_FFT_THEME_PREV},
  {"FFT Tăng Tốc",      0x00000000,     0x00000000,     ACT_ID_FFT_SPD_UP},
  {"FFT Giảm Tốc",      0x00000000,     0x00000000,     ACT_ID_FFT_SPD_DOWN},
  {"FFT Theme Sau",     0x00000000,     0x00000000,     ACT_ID_FFT_THEME_NEXT},
  {"Theme 0: F1",       0x00000000,     0x00000000,     ACT_ID_FFT_THEME_0},
  {"Theme 1: Lửa",      0x00000000,     0x00000000,     ACT_ID_FFT_THEME_1},
  {"Theme 2: Mưa",      0x00000000,     0x00000000,     ACT_ID_FFT_THEME_2},
  {"Theme 3: Sóng",     0x00000000,     0x00000000,     ACT_ID_FFT_THEME_3},
  {"Theme 4: Nyan",     0x00000000,     0x00000000,     ACT_ID_FFT_THEME_4},
  {"Theme 5: Bánh Kem", 0x00000000,     0x00000000,     ACT_ID_FFT_THEME_5},
  {"Theme 6: Sao Băng",  0x00000000,     0x00000000,     ACT_ID_FFT_THEME_6},
  {"Theme 7: Phòng Ngủ", 0x00000000,     0x00000000,     ACT_ID_FFT_THEME_7}
};

unsigned long lastUserAwakeInteractMs = 0;

void fbNoteActiveWindow(uint32_t durationMs) {
  uint32_t until = (uint32_t)millis() + durationMs;
  fbFastWindowUntilMs.store(until == 0 ? 1UL : until, std::memory_order_relaxed);
}

void noteUserAwakeInteraction() {
  unsigned long n = millis();
  lastUserAwakeInteractMs = n ? n : 1;
  fbNoteActiveWindow();
}

String sanitizeWeatherLocName(String raw) {
  raw.replace("\r", " ");
  raw.replace("\n", " ");
  raw.replace("=", "-");
  raw.trim();
  if (raw.length() > 48) {
    int cut = 48;
    while (cut > 0 && (((uint8_t)raw[cut] & 0xC0) == 0x80)) cut--;
    raw = raw.substring(0, cut);
    raw.trim();
  }
  return raw;
}

bool parseValidLatLon(const String& latStr, const String& lonStr) {
  if (latStr.length() == 0 || lonStr.length() == 0) return false;
  char* endLat = nullptr;
  char* endLon = nullptr;
  double latVal = strtod(latStr.c_str(), &endLat);
  double lonVal = strtod(lonStr.c_str(), &endLon);
  if (!endLat || *endLat != '\0' || !endLon || *endLon != '\0') return false;
  if (!isfinite(latVal) || !isfinite(lonVal)) return false;
  if (latVal < -90.0 || latVal > 90.0 || lonVal < -180.0 || lonVal > 180.0) return false;
  return true;
}

String sanitizeFavId(String raw) {
  raw.trim();
  String out = "";
  for (size_t i = 0; i < raw.length() && out.length() < 32; i++) {
    char c = raw[i];
    if (isalnum((unsigned char)c) || c == '_' || c == '-') out += c;
  }
  return out;
}

void appendHealthEvent(const char* dev, const char* lvl, const char* msg) {
  if (!dev || !lvl || !msg) return;
  HealthLogEntry e = {};
  struct tm ti;
  time_t nowT = time(nullptr);
  localtime_r(&nowT, &ti);
  if (ti.tm_year + 1900 >= 2020) {
    snprintf(e.ts, sizeof(e.ts), "%02d/%02d %02d:%02d:%02d",
             ti.tm_mday, ti.tm_mon + 1, ti.tm_hour, ti.tm_min, ti.tm_sec);
  } else {
    snprintf(e.ts, sizeof(e.ts), "+%lus", millis() / 1000UL);
  }
  strlcpy(e.dev, dev, sizeof(e.dev));
  strlcpy(e.lvl, lvl, sizeof(e.lvl));
  strlcpy(e.msg, msg, sizeof(e.msg));

  auto pushIntoBuffers = [&]() {
    int idx = healthLogHead;
    healthLogBuf[idx] = e;
    healthLogHead = (healthLogHead + 1) % HEALTH_LOG_CAP;
    if (healthLogCount < HEALTH_LOG_CAP) healthLogCount++;

    int nextSd = (healthSdHead + 1) % HEALTH_SD_Q_CAP;
    if (nextSd != healthSdTail) {
      healthSdQueue[healthSdHead] = e;
      healthSdHead = nextSd;
    }
  };

  bool appended = false;
  if (!healthMutex) {
    pushIntoBuffers();
    appended = true;
  } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    pushIntoBuffers();
    xSemaphoreGive(healthMutex);
    appended = true;
  }
  if (!appended) {
    Serial.printf("[HEALTH][%s][%s] (mutex busy) %s\n", e.dev, e.lvl, e.msg);
    return;
  }
  firebaseHealthDirtyFlag = true;
  healthTabDataDirty = true;
  Serial.printf("[HEALTH][%s][%s] %s\n", e.dev, e.lvl, e.msg);
}
