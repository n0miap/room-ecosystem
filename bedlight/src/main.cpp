#include "Config.h"
#include "DeviceCore.h"
#include "Device.h"
#include "DisplayDriver.h"
#include "DisplayTabs.h"
#include "Storage.h"
#include "SleepLogger.h"
#include "BackupManager.h"
#include "WeatherClient.h"
#include "RadarControl.h"
#include "CommandRouter.h"
#include "WebDashboard.h"
#include "FirebaseBridge.h"
#include <ArduinoOTA.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <esp_task_wdt.h>
#include <IRremote.hpp>
#include <DFRobot_DF2301Q.h>
#pragma pack() // Vá lỗi thư viện DFRobot_DF2301Q để sót #pragma pack(1)

extern DFRobot_DF2301Q_I2C asr;
void setupOTA();

unsigned long lastTouchProcessed = 0;
unsigned long lastIrProcessed = 0;
unsigned long rstHoldStartMs = 0;
uint8_t lastRstHoldPct = 0;
unsigned long fftRstHoldStartMs = 0;
uint8_t lastFftRstHoldPct = 0;
bool otaInitialized = false;

#define TOUCH_RELEASE_DEBOUNCE_MS    100UL
#define TOUCH_TAP_DEBOUNCE_MS        200UL
#define TOUCH_HOLD_INITIAL_DELAY_MS  350UL
#define TOUCH_HOLD_REPEAT_MS         130UL

#define IR_RELEASE_TIMEOUT_MS        280UL
#define IR_NEW_PRESS_DEBOUNCE_MS     120UL
#define IR_HOLD_INITIAL_DELAY_MS     280UL
#define IR_HOLD_REPEAT_MS            140UL

inline portMUX_TYPE fftRxMux = portMUX_INITIALIZER_UNLOCKED;
inline volatile bool fftRxPending = false;
inline EspNowTelemetryPacket fftRxStage = {};
inline uint8_t fftRxMac[6] = {0};
inline volatile bool fftHealthRxPending = false;
inline EspNowHealthPacket fftHealthStage = {};
inline uint8_t fftHealthRxMac[6] = {0};
inline volatile bool fftEnvRxPending = false;
inline EspNowEnvPacket fftEnvStage = {};
inline uint8_t fftEnvRxMac[6] = {0};
inline bool fftEverOnline = false;

// Callback nhận Telemetry & Health ESP-NOW từ ESP32-S3 FFT (chỉ copy POD vào staging buffer)
void onFftTelemetryRecv(const uint8_t* mac_addr, const uint8_t* data, int data_len) {
  if (!mac_addr || !data || data_len < 4) return;
  uint32_t magic = 0;
  memcpy(&magic, data, sizeof(magic));

  if (magic == ESPNOW_TELEM_MAGIC && data_len >= (int)sizeof(EspNowTelemetryPacket)) {
    portENTER_CRITICAL(&fftRxMux);
    memcpy(fftRxMac, mac_addr, 6);
    memcpy(&fftRxStage, data, sizeof(EspNowTelemetryPacket));
    fftRxPending = true;
    portEXIT_CRITICAL(&fftRxMux);
  } else if (magic == ESPNOW_HEALTH_MAGIC && data_len >= (int)sizeof(EspNowHealthPacket)) {
    portENTER_CRITICAL(&fftRxMux);
    memcpy(fftHealthRxMac, mac_addr, 6);
    memcpy(&fftHealthStage, data, sizeof(EspNowHealthPacket));
    fftHealthRxPending = true;
    portEXIT_CRITICAL(&fftRxMux);
  } else if (magic == ESPNOW_ENV_MAGIC && data_len >= 18) {
    portENTER_CRITICAL(&fftRxMux);
    memcpy(fftEnvRxMac, mac_addr, 6);
    memset(&fftEnvStage, 0, sizeof(EspNowEnvPacket));
    fftEnvStage.roomLuxX10 = ROOM_LUX_INVALID;
    int copyLen = min(data_len, (int)sizeof(EspNowEnvPacket));
    memcpy(&fftEnvStage, data, copyLen);
    fftEnvRxPending = true;
    portEXIT_CRITICAL(&fftRxMux);
  }
}

void onBedlightEspNowSend(const uint8_t* mac_addr, esp_now_send_status_t status) {
  if (status == ESP_NOW_SEND_SUCCESS) {
    if (mac_addr && memcmp(mac_addr, ESPNOW_BROADCAST_MAC, 6) != 0) {
      bedEspNowConsecFails = 0;
    }
  } else {
    bedEspNowFails.fetch_add(1, std::memory_order_relaxed);
    uint8_t cur = bedEspNowConsecFails.load(std::memory_order_relaxed);
    if (cur < 255) bedEspNowConsecFails.store(cur + 1, std::memory_order_relaxed);
  }
}

inline void ensureFftPeerPaired(const uint8_t* macCopy) {
  if (!fftPeerAdded || memcmp(fftMac, macCopy, 6) != 0) {
    memcpy(fftMac, macCopy, 6);
    esp_now_peer_info_t peerInfo = {};
    memcpy(peerInfo.peer_addr, macCopy, 6);
    peerInfo.channel = 0;
    peerInfo.encrypt = false;

    if (esp_now_is_peer_exist(macCopy)) {
      esp_now_del_peer(macCopy);
    }
    if (esp_now_add_peer(&peerInfo) == ESP_OK) {
      fftPeerAdded = true;
      Serial.printf("[ESP-NOW] Da tu dong ket noi Node FFT: %02X:%02X:%02X:%02X:%02X:%02X\n",
                    macCopy[0], macCopy[1], macCopy[2], macCopy[3], macCopy[4], macCopy[5]);
    }
  }
}

void processPendingFftTelemetry() {
  if (fftRxPending) {
    EspNowTelemetryPacket telemCopy;
    uint8_t macCopy[6];
    portENTER_CRITICAL(&fftRxMux);
    bool hasTelem = fftRxPending;
    if (hasTelem) {
      memcpy(macCopy, fftRxMac, 6);
      memcpy(&telemCopy, &fftRxStage, sizeof(EspNowTelemetryPacket));
      fftRxPending = false;
    }
    portEXIT_CRITICAL(&fftRxMux);

    if (hasTelem) {
      ensureFftPeerPaired(macCopy);
      bool wasOffline = !fftNodeOnline;
      lastFftTelemetry = telemCopy;
      lastFftTelemetryMs = millis();
      fftNodeOnline = true;
      bedEspNowConsecFails = 0;
      if (wasOffline && fftEverOnline) {
        appendHealthEvent("FFT", "INFO", "FFT ket noi lai ESP-NOW");
      }
      fftEverOnline = true;

      // Đồng bộ trạng thái khi mới kết nối lại hoặc khi FFT đổi chế độ bằng cử chỉ PAJ7620 (luôn giữ công tắc fftAutoEnabled)
      bool canSyncFromNode = (lastFftCmdSentMs == 0) || (millis() - lastFftCmdSentMs > 1500UL);
      bool stateChanged = false;
      if (wasOffline) {
        fftThemeIndex = (int8_t)telemCopy.activeTheme;
        fftSpeedPercent = constrain((int)telemCopy.speedPercent, 10, 200);
        if (!fftManualOverride && telemCopy.brightness255 >= 10) {
          fftManualBrightness = constrain((int)telemCopy.brightness255, 10, 255);
        }
        if (manualFftLuxFollow && settings.luxFftAuto && roomLuxValid) {
          fftPowerMode = PWR_AUTO_SYNC;
          if (telemCopy.powerMode != PWR_AUTO_SYNC) {
            lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
            sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
          }
        } else if (fftAutoEnabled && !fftManualOverride) {
          fftPowerMode = PWR_AUTO_SYNC;
          if (telemCopy.powerMode != PWR_AUTO_SYNC) {
            lastFftTelemetry.powerMode = PWR_AUTO_SYNC;
            sendFftCommand(CMD_SET_POWER_MODE, PWR_AUTO_SYNC);
          }
        } else if (fftAutoEnabled && fftManualOverride) {
          fftPowerMode = PWR_FORCE_ON;
          if (telemCopy.powerMode != PWR_FORCE_ON) {
            sendFftCommand(CMD_SET_BRIGHTNESS, fftManualBrightness);
          }
        } else {
          if (telemCopy.powerMode == PWR_AUTO_SYNC) {
            fftPowerMode = telemCopy.isMatrixOn ? PWR_FORCE_ON : PWR_OFF;
            lastFftTelemetry.powerMode = fftPowerMode;
            sendFftCommand(CMD_SET_POWER_MODE, fftPowerMode);
          } else {
            fftPowerMode = telemCopy.powerMode;
          }
        }
        stateChanged = true;
      } else if (canSyncFromNode) {
        if (telemCopy.powerMode == PWR_OFF && fftPowerMode != PWR_OFF) {
          setFftManualPower(false);
          stateChanged = true;
        } else if (telemCopy.powerMode == PWR_FORCE_ON && fftPowerMode != PWR_FORCE_ON) {
          manualFftLuxFollow = false;
          fftManualOverride = true;
          fftHoldEmpty = !radarOccupied;
          fftManualSleep = false;
          fftPowerMode = PWR_FORCE_ON;
          stateChanged = true;
        } else if (telemCopy.powerMode == PWR_AUTO_SYNC && fftPowerMode != PWR_AUTO_SYNC) {
          if (fftAutoEnabled) {
            manualFftLuxFollow = false;
            fftPowerMode = PWR_AUTO_SYNC;
            fftManualOverride = false;
            fftHoldEmpty = false;
            stateChanged = true;
          } else if (!manualFftLuxFollow) {
            fftPowerMode = telemCopy.isMatrixOn ? PWR_FORCE_ON : PWR_OFF;
            lastFftTelemetry.powerMode = fftPowerMode;
            sendFftCommand(CMD_SET_POWER_MODE, fftPowerMode);
            stateChanged = true;
          }
        }
        fftThemeIndex = (int8_t)telemCopy.activeTheme;
        fftSpeedPercent = constrain((int)telemCopy.speedPercent, 10, 200);
        if (telemCopy.brightness255 >= 10) {
          fftManualBrightness = constrain((int)telemCopy.brightness255, 10, 255);
        }
      }
      if (stateChanged) {
        webStatusDirty = true;
        resetDashboardCache();
      }
    }
  }

  if (fftHealthRxPending) {
    EspNowHealthPacket hp;
    uint8_t hMac[6];
    portENTER_CRITICAL(&fftRxMux);
    bool hasHealth = fftHealthRxPending;
    if (hasHealth) {
      memcpy(hMac, fftHealthRxMac, 6);
      memcpy(&hp, &fftHealthStage, sizeof(EspNowHealthPacket));
      fftHealthRxPending = false;
    }
    portEXIT_CRITICAL(&fftRxMux);

    if (hasHealth) {
      ensureFftPeerPaired(hMac);
      static uint32_t lastSeenFftBoot = 0;
      static uint32_t lastSeenFftWifiDrops = 0;
      static uint32_t lastSeenFftI2cRec = 0;
      static unsigned long lastPowWarnMs = 0;
      unsigned long now = millis();
      char evMsg[64];

      if (lastSeenFftBoot == 0) {
        snprintf(evMsg, sizeof(evMsg), "Ket noi FFT (%s, boot #%lu)",
                 getResetReasonName(hp.resetReason), (unsigned long)hp.bootCount);
        appendHealthEvent("FFT", isCrashResetCode(hp.resetReason) ? "CRIT" : "INFO", evMsg);
        lastSeenFftWifiDrops = hp.wifiDrops;
        lastSeenFftI2cRec = hp.i2cRecoveries;
      } else {
        if (hp.bootCount != lastSeenFftBoot) {
          snprintf(evMsg, sizeof(evMsg), "FFT vua khoi dong lai (%s, boot #%lu)",
                   getResetReasonName(hp.resetReason), (unsigned long)hp.bootCount);
          appendHealthEvent("FFT", isCrashResetCode(hp.resetReason) ? "CRIT" : "WARN", evMsg);
        }
        if (hp.wifiDrops > lastSeenFftWifiDrops) {
          snprintf(evMsg, sizeof(evMsg), "FFT rot Wi-Fi (tong %lu lan)", (unsigned long)hp.wifiDrops);
          appendHealthEvent("FFT", "WARN", evMsg);
        }
        if (hp.i2cRecoveries > lastSeenFftI2cRec) {
          snprintf(evMsg, sizeof(evMsg), "PAJ7620 reset I2C (%lu lan)", (unsigned long)hp.i2cRecoveries);
          appendHealthEvent("FFT", "WARN", evMsg);
        }
        lastSeenFftWifiDrops = hp.wifiDrops;
        lastSeenFftI2cRec = hp.i2cRecoveries;
      }
      lastSeenFftBoot = hp.bootCount;

      if (hp.powerScalePct > 0 && hp.powerScalePct < 85 && (now - lastPowWarnMs >= 30000UL || lastPowWarnMs == 0)) {
        lastPowWarnMs = now;
        snprintf(evMsg, sizeof(evMsg), "Gioi han dong LED: %u%% (%umA)", hp.powerScalePct, hp.estCurrentMa);
        appendHealthEvent("FFT", "WARN", evMsg);
      }

      lastFftHealth = hp;
      lastFftHealthMs = now;
      fftHealthOnline = true;
      bedEspNowConsecFails = 0;
      if (fftEverOnline) {
        lastFftTelemetryMs = now;
        if (!fftNodeOnline) {
          fftNodeOnline = true;
          appendHealthEvent("FFT", "INFO", "FFT ket noi lai ESP-NOW");
        }
      }
      healthTabDataDirty = true;
    }
  }

  if (fftEnvRxPending) {
    EspNowEnvPacket envCopy;
    uint8_t eMac[6];
    portENTER_CRITICAL(&fftRxMux);
    bool hasEnv = fftEnvRxPending;
    if (hasEnv) {
      memcpy(eMac, fftEnvRxMac, 6);
      memcpy(&envCopy, &fftEnvStage, sizeof(EspNowEnvPacket));
      fftEnvRxPending = false;
    }
    portEXIT_CRITICAL(&fftRxMux);

    if (hasEnv) {
      ensureFftPeerPaired(eMac);
      unsigned long now = millis();
      uint32_t prevLux = lastFftEnv.roomLuxX10;
      uint8_t prevFl2 = lastFftEnv.sensorFlags2;
      bool luxChanged = (envCopy.sensorFlags2 != prevFl2) ||
                        ((prevLux == ROOM_LUX_INVALID) != (envCopy.roomLuxX10 == ROOM_LUX_INVALID)) ||
                        (envCopy.roomLuxX10 != ROOM_LUX_INVALID && prevLux != ROOM_LUX_INVALID &&
                         labs((long)envCopy.roomLuxX10 - (long)prevLux) >= max(10L, (long)(prevLux / 20UL)));
      bool changed = (!fftEnvOnline) || luxChanged ||
                     (abs((int)envCopy.roomTempX10 - (int)lastFftEnv.roomTempX10) >= 1) ||
                     (abs((int)envCopy.roomHumX10 - (int)lastFftEnv.roomHumX10) >= 5) ||
                     (abs((int)envCopy.co2Ppm - (int)lastFftEnv.co2Ppm) >= 2) ||
                     (envCopy.sensorFlags != lastFftEnv.sensorFlags);
      lastFftEnv = envCopy;
      lastFftEnvMs = now;
      fftEnvOnline = true;
      bedEspNowConsecFails = 0;
      updateRoomLuxFromEnvPacket(now);

      // Nếu Bedlight chưa sync NTP khi mới boot/mất Wi-Fi, nhận giờ dự phòng từ DS3231 bên FFT
      if (envCopy.rtcEpoch >= 1700000000UL && (envCopy.sensorFlags & ENV_FLAG_RTC_VALID) &&
          (uint32_t)time(nullptr) < 1700000000UL) {
        setenv("TZ", "ICT-7", 1);
        tzset();
        struct timeval tv = {};
        tv.tv_sec = (time_t)envCopy.rtcEpoch;
        tv.tv_usec = 0;
        settimeofday(&tv, nullptr);
        Serial.printf("[RTC] Dong bo gio du phong tu DS3231 FFT: epoch=%lu\n", (unsigned long)envCopy.rtcEpoch);
      }

      if (changed) {
        webStatusDirty = true;
        healthTabDataDirty = true;
      }
    }
  }
}

// Biến theo dõi cử chỉ Vuốt ngang (Swipe Left / Right) & Debounce / Hold-Repeat
bool touchTracking = false;
uint16_t swipeStartX = 0;
uint16_t swipeStartY = 0;
uint16_t lastTouchX = 0;
uint16_t lastTouchY = 0;
bool pendingWeatherTap = false;
unsigned long lastTouchSeenMs = 0;
bool swipeHandledThisGesture = false;
unsigned long swipeCooldownUntilMs = 0;
bool touchActionConsumed = false;
bool touchRepeatActive = false;
TouchAction touchRepeatAction = ACT_NONE;
int touchRepeatParam = -1;
unsigned long touchHoldStartMs = 0;

inline bool isRepeatableButtonAction(uint8_t actionId) {
  return (actionId == ACT_ID_LAMP_PLUS ||
          actionId == ACT_ID_LAMP_MINUS ||
          actionId == ACT_ID_FFT_BR_UP ||
          actionId == ACT_ID_FFT_BR_DOWN ||
          actionId == ACT_ID_FFT_SPD_UP ||
          actionId == ACT_ID_FFT_SPD_DOWN);
}

inline bool isRepeatableTouchAction(TouchAction act, int param) {
  if (act == ACT_FFT_BTN_BR_MINUS ||
      act == ACT_FFT_BTN_BR_PLUS ||
      act == ACT_FFT_BTN_SPD_MINUS ||
      act == ACT_FFT_BTN_SPD_PLUS) {
    return true;
  }
  if (act == ACT_EXECUTE_DASH_SLOT && param >= 0 && param < 5) {
    return isRepeatableButtonAction(dashboardSlots[param]);
  }
  return false;
}

inline uint8_t resolveIrActionId(uint32_t irCode) {
  if (irCode == 0) return ACT_ID_NONE;
  for (int i = 0; i < TOTAL_IR_KEYS; i++) {
    if (irKeys[i].code != 0 && irKeys[i].code == irCode) {
      return irKeys[i].actionId;
    }
  }
  if (irCode == CODE_POWER_BTN) return ACT_ID_LAMP_TOGGLE;
  if (irCode == CODE_QUAT_0)    return ACT_ID_FAN_TOGGLE;
  if (irCode == CODE_QUAT_1)    return ACT_ID_FAN_ON;
  if (irCode == CODE_NGU)       return ACT_ID_NIGHT_MODE;
  if (irCode == CODE_TANG)      return ACT_ID_LAMP_PLUS;
  if (irCode == CODE_GIAM)      return ACT_ID_LAMP_MINUS;
  if (irCode == CODE_EXIT)      return ACT_ID_OFF_ALL;
  return ACT_ID_NONE;
}

int bedOtaLastPct = -1;

void setupOTA() {
  if (otaInitialized) return;
  ArduinoOTA.setHostname(OTA_HOSTNAME);
  if (strlen(OTA_PASSWORD) > 0) {
    ArduinoOTA.setPassword(OTA_PASSWORD);
  }

  ArduinoOTA.onStart([]() {
    isOtaUpdating = true;
    bedOtaLastPct = -1;
    stopGifPlayer();
    WiFi.setSleep(false);
    wakeScreen();
    lcd.fillScreen(TFT_BLACK);
    lcd.setTextSize(2);
    lcd.setTextColor(TFT_CYAN, TFT_BLACK);
    lcd.drawCenterString("DANG CAP NHAT OTA...", 160, 80);
    lcd.fillRect(40, 120, 240, 24, lcd.color565(20, 25, 35));
  });

  ArduinoOTA.onProgress([](unsigned int progress, unsigned int total) {
    if (total == 0) return;
    int pct = (progress * 100) / total;
    if (pct - bedOtaLastPct >= 5 || pct == 100) {
      bedOtaLastPct = pct;
      esp_task_wdt_reset();
      lcd.fillRect(42, 122, map(pct, 0, 100, 0, 236), 20, TFT_GREEN);
    }
  });

  ArduinoOTA.onEnd([]() {
    isOtaUpdating = false;
    lcd.fillScreen(TFT_BLACK);
    lcd.setTextColor(TFT_GREEN, TFT_BLACK);
    lcd.drawCenterString("OTA HOAN TAT! KHOI DONG LAI", 160, 110);
  });

  ArduinoOTA.onError([](ota_error_t error) {
    isOtaUpdating = false;
    resetDashboardCache();
  });

  ArduinoOTA.begin();
  otaInitialized = true;
  Serial.printf("[OTA] San sang tai IP: %s (%s.local)\n",
                WiFi.localIP().toString().c_str(), OTA_HOSTNAME);
  initWebDashboard();
}

void setup() {
  Serial.begin(115200);
  uint32_t startSerial = millis();
  while (!Serial && (millis() - startSerial < 1200)) {
    delay(10);
  }
  esp_task_wdt_reset();

  Serial.println("\n=======================================================");
  Serial.println("  SMART BEDLIGHT & FAN PRO - ESP32-S3 2.8\" + SD GIF");
  Serial.println("=======================================================");

  weatherMutex = xSemaphoreCreateMutex();
  fbMutex = xSemaphoreCreateMutex();
  backupHandoffMutex = xSemaphoreCreateMutex();
  netCfgMutex = xSemaphoreCreateMutex();
  healthMutex = xSemaphoreCreateMutex();
  bedResetReason = (uint8_t)esp_reset_reason();
  randomSeed(esp_random());

  // 1. Tải cấu hình từ NVS Flash
  loadSettingsFromNVS();
  loadFavoritesFromNVS();

  // 2. Khởi tạo đèn LED RGB Onboard (WS2812 - IO42)
  rgbLed.begin();
  setRgb(20, 10, 0);
  rgbLed.show();
  esp_task_wdt_reset();

  // 3. Khởi tạo màn hình 2.8" LCD và Cảm ứng FT6336G (I2C IO16/IO15)
  initDisplayAndTouch();
  esp_task_wdt_reset();

  // 4. Khởi tạo thẻ nhớ microSD (đọc /config.txt và quét /gifs, /icons)
  initSDCard();
  loadFavoritesFromSDIfEmpty();
  loadWeatherCacheOnCore1();
  esp_task_wdt_reset();

  {
    char bootMsg[64];
    snprintf(bootMsg, sizeof(bootMsg), "Bedlight khoi dong (%s, boot #%lu)",
             getResetReasonName(bedResetReason), (unsigned long)bedBootCount);
    appendHealthEvent("BED", isCrashResetCode(bedResetReason) ? "CRIT" : "INFO", bootMsg);
  }

  lcd.fillScreen(TFT_BLACK);
  lcd.setTextColor(TFT_CYAN, TFT_BLACK);
  useMonoFont(2);
  lcd.drawCenterString("SMART BEDLIGHT PRO", 160, 45);
  useVnFont();
  lcd.setTextColor(TFT_WHITE, TFT_BLACK);
  lcd.drawCenterString("PWM 24kHz | Radar UART | Thẻ SD GIF & Icon", 160, 80);

  char sdMsg[60];
  if (sdCardMounted) {
    snprintf(sdMsg, sizeof(sdMsg), "Thẻ microSD: OK (%u tệp GIF)", (unsigned int)gifFileList.size());
    lcd.setTextColor(TFT_GREEN, TFT_BLACK);
  } else {
    snprintf(sdMsg, sizeof(sdMsg), "Thẻ microSD: Chưa cắm (Icon Vector)");
    lcd.setTextColor(TFT_ORANGE, TFT_BLACK);
  }
  lcd.drawCenterString(sdMsg, 160, 105);

  // 5. Cấu hình MOSFET PWM 10-bit 24kHz điều khiển đèn ngủ (IO2)
  ledcSetup(PWM_CHANNEL, PWM_FREQ, PWM_RESOLUTION);
  ledcAttachPin(MOSFET_PIN, PWM_CHANNEL);
  ledcWrite(PWM_CHANNEL, 0);

  // 6. Cấu hình Rơ-le điều khiển Quạt (IO21)
  pinMode(FAN_PIN, OUTPUT);
  digitalWrite(FAN_PIN, RELAY_OFF);

  // 7. Khởi tạo Radar HLK-LD2410C qua 2 chân UART (IO44 RX, IO43 TX)
  pinMode(HLK_OUT_PIN, INPUT_PULLDOWN);
  radarSerial.setRxBufferSize(2048);
  radarSerial.begin(RADAR_BAUD, SERIAL_8N1, RADAR_RX_PIN, RADAR_TX_PIN);

  // 8. Khởi tạo mắt nhận Remote hồng ngoại (IO3)
  IrReceiver.begin(IR_RECEIVE_PIN, DISABLE_LED_FEEDBACK);
  esp_task_wdt_reset();

  // 9. Khởi tạo Module giọng nói SEN0539-EN (DF2301Q) qua I2C (0x64)
  Wire.beginTransmission(VOICE_I2C_ADDR);
  if (Wire.endTransmission() == 0) {
    if (asr.begin()) {
      Serial.println("[VOICE] SEN0539-EN / DF2301Q (I2C 0x64): San sang");
      voiceReady = true;
    }
  } else {
    voiceReady = false;
  }
  esp_task_wdt_reset();

  // 10. Kết nối WiFi (Ưu tiên thông tin từ /config.txt trên thẻ SD nếu có)
  lcd.setTextColor(TFT_YELLOW, TFT_BLACK);
  lcd.drawCenterString("Ket noi WiFi, NTP & ArduinoOTA...", 160, 145);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  esp_wifi_set_ps(WIFI_PS_NONE);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  WiFi.begin(netCfg.wifiSsid.c_str(), netCfg.wifiPass.c_str());

  unsigned long startWifi = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startWifi < 5000) {
    delay(200);
    esp_task_wdt_reset();
  }

  if (WiFi.status() == WL_CONNECTED) {
    wifiConnected = true;
    saveBedWifiChannelIfChanged((uint8_t)WiFi.channel());
    syncNTPTime();
    setupOTA();
    weatherForceRefresh = true;
  } else {
    wifiConnected = false;
    WiFi.disconnect(false);
    if (bedSavedWifiChannel >= 1 && bedSavedWifiChannel <= 13) {
      esp_wifi_set_channel(bedSavedWifiChannel, WIFI_SECOND_CHAN_NONE);
    }
  }

  // 10B. Khởi tạo ESP-NOW điều khiển Node phụ ESP32-S3 FFT
  if (esp_now_init() == ESP_OK) {
    Serial.println("[ESP-NOW] Khoi tao thanh cong!");
    esp_now_register_recv_cb(onFftTelemetryRecv);
    esp_now_register_send_cb(onBedlightEspNowSend);

    esp_now_peer_info_t bcastPeer = {};
    memcpy(bcastPeer.peer_addr, ESPNOW_BROADCAST_MAC, 6);
    bcastPeer.channel = 0;
    bcastPeer.encrypt = false;
    esp_now_add_peer(&bcastPeer);
  } else {
    Serial.println("[ESP-NOW] Khoi tao that bai!");
  }

  xTaskCreatePinnedToCore(
    unifiedNetworkTask,
    "NetUnified",
    10240,
    NULL,
    1,
    NULL,
    0
  );

  updateRgbIndicator();
  lastFftHeartbeatMs = millis();
  delay(400);
  resetDashboardCache();
  Serial.println("--- HE THONG DA SAN SANG HOAT DONG ---\n");
}

static void handleFftLinkTimeout(unsigned long now) {
  // Kiểm tra timeout kết nối ESP-NOW Node FFT (chống underflow & nới ngưỡng 8s / 12s)
  if (fftNodeOnline && lastFftTelemetryMs > 0 &&
      (int32_t)(now - lastFftTelemetryMs) > (int32_t)ESPNOW_TELEM_TIMEOUT_MS) {
    fftNodeOnline = false;
    appendHealthEvent("FFT", "WARN", "Mat tin hieu ESP-NOW (>8s)");
  }
  if (fftHealthOnline && lastFftHealthMs > 0 &&
      (int32_t)(now - lastFftHealthMs) > (int32_t)ESPNOW_HEALTH_TIMEOUT_MS) {
    fftHealthOnline = false;
    healthTabDataDirty = true;
  }
  if (fftEnvOnline && lastFftEnvMs > 0 &&
      (int32_t)(now - lastFftEnvMs) > (int32_t)ESPNOW_ENV_TIMEOUT_MS) {
    fftEnvOnline = false;
    roomLuxValid = false;
    luxFftAdaptiveActive = false;
    if (luxCalState == 1) abortLuxCalibration("Mat ket noi FFT khi hieu chuan");
    webStatusDirty = true;
    healthTabDataDirty = true;
  }

  // Gửi Heartbeat đồng bộ định kỳ 1000ms sang Node FFT
  if (now - lastFftHeartbeatMs >= 1000) {
    lastFftHeartbeatMs = now;
    sendFftCommand(CMD_SYNC_HEARTBEAT);
  }
}

static void handleTouchInput(unsigned long now) {
  // 2. Xử lý Cảm ứng: Vuốt ngang chuyển trang (Swipe), Slider, Nút bấm & Nhấn giữ RST
  uint16_t touchX, touchY;
  if (getTouch(&touchX, &touchY)) {
    if (!touchTracking || (now - lastTouchSeenMs > TOUCH_RELEASE_DEBOUNCE_MS)) {
      touchTracking = true;
      swipeStartX = touchX;
      swipeStartY = touchY;
      swipeHandledThisGesture = false;
      pendingWeatherTap = false;
      touchActionConsumed = false;
      touchRepeatActive = false;
      touchRepeatAction = ACT_NONE;
      touchRepeatParam = -1;
      touchHoldStartMs = 0;
    }
    lastTouchX = touchX;
    lastTouchY = touchY;
    lastTouchSeenMs = now;

    // Kiểm tra có phải đang kéo thanh Slider trên Tab 0 hoặc Tab 3 hay không
    bool startedInSlider = (currentTab == 0 &&
                            swipeStartY >= 50 && swipeStartY <= 78 &&
                            swipeStartX >= 8  && swipeStartX <= 174) ||
                           (currentTab == 3 &&
                            swipeStartY >= 94 && swipeStartY <= 152 &&
                            swipeStartX >= 36 && swipeStartX <= 284);

    int dx = (int)touchX - (int)swipeStartX;
    int dy = (int)touchY - (int)swipeStartY;

    // Nhận diện cử chỉ Vuốt ngang (Swipe Right / Swipe Left) khi dịch ngón tay đủ dài >= 100px
    if (!startedInSlider && !swipeHandledThisGesture &&
        abs(dx) >= 100 && abs(dx) >= (abs(dy) * 2)) 
    {
      swipeHandledThisGesture = true;
      pendingWeatherTap = false;
      touchActionConsumed = true;
      touchRepeatActive = false;
      swipeCooldownUntilMs = now + 260;
      lastTouchProcessed = now;
      if (rstHoldStartMs != 0) {
        rstHoldStartMs = 0;
        lastRstHoldPct = 0;
        if (currentTab == 1 && settingsSubTab == 3) drawRstButton(0);
      }
      if (fftRstHoldStartMs != 0) {
        fftRstHoldStartMs = 0;
        lastFftRstHoldPct = 0;
        if (currentTab == 1 && settingsSubTab == 3) drawFftRstButton(0);
      }

      if (currentTab == 0) {
        if (dx > 0) {
          // VUỐT TỪ TRÁI SANG PHẢI (---->) : Chuyển từ Dashboard sang Tab 5 (Dự báo Thời tiết)
          Serial.println("[SWIPE] Vuot sang PHAI -> Mo Tab 5 (Du bao Thoi tiet)!");
          currentTab = 5;
          weatherTabDirtyRedraw = true;
        } else if (dx < 0) {
          // VUỐT SANG TRÁI (<----) : Chuyển từ Dashboard sang Tab 3 (Điều khiển LED FFT)
          Serial.println("[SWIPE] Vuot sang TRAI -> Mo Tab 3 (FFT Control)!");
          currentTab = 3;
          fftTabDirtyRedraw = true;
        }
      } else if (currentTab == 5) {
        if (dx < 0) {
          // VUỐT TỪ PHẢI SANG TRÁI (<----) : Quay về Dashboard từ Tab 5 Thời tiết
          Serial.println("[SWIPE] Vuot sang TRAI -> Quay ve Dashboard!");
          currentTab = 0;
          resetDashboardCache();
          lastUIDrawTime = 0;
        } else if (dx > 0) {
          // VUỐT TIẾP SANG PHẢI (---->) : Mở GIF Screensaver
          Serial.println("[SWIPE] Vuot sang PHAI -> Mo GIF Screensaver!");
          currentTab = 2;
          startRandomGif(true);
        }
      } else if (currentTab == 2) {
        if (dx < 0) {
          // VUỐT SANG TRÁI (<----) : Quay về Dashboard từ GIF
          Serial.println("[SWIPE] Vuot sang TRAI -> Quay ve Dashboard!");
          stopGifPlayer();
          currentTab = 0;
          resetDashboardCache();
          lastUIDrawTime = 0;
        }
      } else if (currentTab == 3) {
        if (dx > 0) {
          // VUỐT SANG PHẢI (---->) : Quay về Dashboard từ Tab 3 FFT
          Serial.println("[SWIPE] Vuot sang PHAI -> Quay ve Dashboard!");
          currentTab = 0;
          resetDashboardCache();
          lastUIDrawTime = 0;
        }
      } else if (currentTab == 6) {
        if (dx > 0) {
          // VUỐT SANG PHẢI (---->) : Quay về Dashboard từ Tab 6 Giám sát
          currentTab = 0;
          resetDashboardCache();
          lastUIDrawTime = 0;
        }
      }
    }

    if (!swipeHandledThisGesture && ((int32_t)(now - swipeCooldownUntilMs) >= 0)) {
      int param = 0;
      TouchAction act = checkTouchAction(touchX, touchY, &param);

      if (act == ACT_OPEN_WEATHER_TAB) {
        if (!touchActionConsumed && !startedInSlider && abs(dx) < 25 && abs(dy) < 25) {
          pendingWeatherTap = true;
        } else {
          pendingWeatherTap = false;
        }
      } else if (act == ACT_HARD_RESET && (!touchActionConsumed || rstHoldStartMs != 0)) {
        if (fftRstHoldStartMs != 0) {
          fftRstHoldStartMs = 0;
          lastFftRstHoldPct = 0;
          if (currentTab == 1 && settingsSubTab == 3) drawFftRstButton(0);
        }
        if (rstHoldStartMs == 0) {
          rstHoldStartMs = now;
          lastRstHoldPct = 0;
          touchActionConsumed = true;
        }
        unsigned long heldMs = now - rstHoldStartMs;
        uint8_t pct = (uint8_t)min(100UL, (heldMs * 100UL) / 1000UL);

        if (pct >= lastRstHoldPct + 10 || pct == 100) {
          lastRstHoldPct = pct;
          drawRstButton(pct);
        }

        if (heldMs >= 1000) {
          Serial.println("[SYSTEM] Hard Reset (da giu du 1 giay)!");
          stopGifPlayer();
          ledcWrite(PWM_CHANNEL, 0);
          digitalWrite(FAN_PIN, RELAY_OFF);
          setRgb(40, 0, 0);
          lcd.fillScreen(TFT_BLACK);
          useVnFont();
          lcd.setTextColor(TFT_RED, TFT_BLACK);
          lcd.drawCenterString("ĐANG KHỞI ĐỘNG LẠI...", 160, 108);
          delay(350);
          ESP.restart();
        }
      } else if (act == ACT_FFT_REBOOT && (!touchActionConsumed || fftRstHoldStartMs != 0)) {
        if (rstHoldStartMs != 0) {
          rstHoldStartMs = 0;
          lastRstHoldPct = 0;
          if (currentTab == 1 && settingsSubTab == 3) drawRstButton(0);
        }
        if (fftRstHoldStartMs == 0) {
          fftRstHoldStartMs = now;
          lastFftRstHoldPct = 0;
          touchActionConsumed = true;
        }
        unsigned long heldMs = now - fftRstHoldStartMs;
        uint8_t pct = (uint8_t)min(100UL, (heldMs * 100UL) / 1000UL);

        if (pct >= lastFftRstHoldPct + 10 || pct == 100) {
          lastFftRstHoldPct = pct;
          drawFftRstButton(pct);
        }

        if (heldMs >= 1000) {
          Serial.println("[SYSTEM] Reboot LED Matrix FFT qua ESP-NOW (da giu du 1 giay)!");
          appendHealthEvent("FFT", "INFO", "Lenh reboot FFT tu LCD");
          sendFftCommand(CMD_REBOOT_FFT);
          saveBannerUntilMs = now + 2500;
          fftRstHoldStartMs = 0;
          lastFftRstHoldPct = 0;
          touchActionConsumed = true;
          lastTouchProcessed = now;
          settingsCache.initialized = false;
          if (currentTab == 1 && settingsSubTab == 3) drawFftRstButton(0);
        }
      } else {
        if (rstHoldStartMs != 0) {
          rstHoldStartMs = 0;
          lastRstHoldPct = 0;
          if (currentTab == 1 && settingsSubTab == 3) drawRstButton(0);
        }
        if (fftRstHoldStartMs != 0) {
          fftRstHoldStartMs = 0;
          lastFftRstHoldPct = 0;
          if (currentTab == 1 && settingsSubTab == 3) drawFftRstButton(0);
        }

        if (act == ACT_SLIDER_BRIGHTNESS && startedInSlider) {
          touchActionConsumed = true;
          touchRepeatActive = false;
          if (now - lastTouchProcessed > 30) {
            lastTouchProcessed = now;
            setTargetBrightness(param, true);
          }
        } else if (act == ACT_FFT_SLIDER_BRIGHTNESS && startedInSlider) {
          touchActionConsumed = true;
          touchRepeatActive = false;
          if (now - lastTouchProcessed > 30) {
            lastTouchProcessed = now;
            setFftManualBrightness((uint8_t)param);
            drawFftControlTab(fftAutoEnabled);
          }
        } else if (act == ACT_FFT_SLIDER_SPEED && startedInSlider) {
          touchActionConsumed = true;
          touchRepeatActive = false;
          if (now - lastTouchProcessed > 30) {
            lastTouchProcessed = now;
            fftSpeedPercent = (uint8_t)param;
            lastFftTelemetry.speedPercent = fftSpeedPercent;
            sendFftCommand(CMD_SET_SPEED, param);
            drawFftControlTab(fftAutoEnabled);
          }
        } else if (act != ACT_NONE) {
          bool repeatable = isRepeatableTouchAction(act, param);
          bool shouldFire = false;

          if (!touchActionConsumed) {
            unsigned long minGap = repeatable ? TOUCH_HOLD_REPEAT_MS : TOUCH_TAP_DEBOUNCE_MS;
            if (now - lastTouchProcessed >= minGap) {
              shouldFire = true;
              touchActionConsumed = true;
              if (repeatable) {
                touchRepeatActive = true;
                touchRepeatAction = act;
                touchRepeatParam = param;
                touchHoldStartMs = now;
              } else {
                touchRepeatActive = false;
              }
            }
          } else if (touchRepeatActive) {
            if (repeatable && act == touchRepeatAction && param == touchRepeatParam) {
              if ((now - touchHoldStartMs >= TOUCH_HOLD_INITIAL_DELAY_MS) &&
                  (now - lastTouchProcessed >= TOUCH_HOLD_REPEAT_MS)) {
                shouldFire = true;
              }
            } else {
              touchRepeatActive = false;
            }
          }

          if (shouldFire) {
            lastTouchProcessed = now;
            lastUIDrawTime = 0;
            setRgb(0, 40, 0);

            switch (act) {
            case ACT_OPEN_SETTINGS:
              currentTab = 1;
              settingsDirtyRedraw = true;
              break;

            case ACT_OPEN_BUTTON_EDITOR:
              currentTab = 4;
              editorTabDirtyRedraw = true;
              break;

            case ACT_EXECUTE_DASH_SLOT:
              if (param >= 0 && param < 5) {
                executeAction(dashboardSlots[param]);
              }
              break;

            case ACT_BTN_FAN:
              executeAction(ACT_ID_FAN_TOGGLE);
              break;

            case ACT_TOGGLE_AUTO_MODE:
              toggleAutoMode();
              break;

            case ACT_CFG_SUBTAB_BEDLIGHT:
              settingsSubTab = 0;
              selectedSettingRow = 0;
              settingsDirtyRedraw = true;
              break;

            case ACT_CFG_SUBTAB_FFT:
              settingsSubTab = 1;
              selectedSettingRow = 0;
              settingsDirtyRedraw = true;
              break;

            case ACT_CFG_SUBTAB_AUTO:
              settingsSubTab = 2;
              selectedSettingRow = 0;
              settingsDirtyRedraw = true;
              break;

            case ACT_CFG_SUBTAB_SYSTEM:
              settingsSubTab = 3;
              selectedSettingRow = 0;
              settingsDirtyRedraw = true;
              break;

            case ACT_CFG_SELECT_ROW:
              selectedSettingRow = param;
              settingsDirtyRedraw = true;
              break;

            case ACT_CFG_MINUS:
              adjustSettingRow(selectedSettingRow, -1);
              break;

            case ACT_CFG_PLUS:
              adjustSettingRow(selectedSettingRow, +1);
              break;

            case ACT_CFG_SAVE:
              saveSettingsToNVS();
              sendFftConfigSyncPacket(true);
              sendFftCommand(CMD_SYNC_HEARTBEAT);
              saveBannerUntilMs = now + 2500;
              settingsDirtyRedraw = true;
              break;

            case ACT_CFG_DEFAULTS:
              if (settingsSubTab == 1) resetFftSettingsToDefault();
              else if (settingsSubTab == 2) {
                resetClimateSettingsToDefault();
                resetLuxSettingsToDefault(false);
              }
              else resetSettingsToDefault();
              settingsDirtyRedraw = true;
              break;

            case ACT_CFG_BACK:
              currentTab = 0;
              resetDashboardCache();
              break;

            case ACT_GIF_NEXT:
              startRandomGif(true);
              break;

            case ACT_GIF_TOGGLE_PIN:
              gifPinned = !gifPinned;
              lastHudDrawMs = 0;
              break;

            case ACT_GIF_TOGGLE_HUD:
              gifShowHud = !gifShowHud;
              lcd.fillScreen(TFT_BLACK);
              if (gifIsPlaying) gif.reset();
              lastHudDrawMs = 0;
              break;

            case ACT_TOGGLE_SD_EJECT:
              if (sdCardMounted) {
                ejectSDCard();
              } else {
                remountSDCard();
              }
              resetDashboardCache();
              break;

            // --- TAB 3: ĐIỀU KHIỂN FFT MATRIX ---
            case ACT_FFT_BACK:
              currentTab = 0;
              resetDashboardCache();
              break;

            case ACT_FFT_BTN_BR_MINUS:
              setFftManualBrightness((uint8_t)constrain((int)fftManualBrightness - 20, 10, 255));
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_BTN_BR_PLUS:
              setFftManualBrightness((uint8_t)constrain((int)fftManualBrightness + 20, 10, 255));
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_BTN_SPD_MINUS:
              fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent - 15, 10, 200);
              lastFftTelemetry.speedPercent = fftSpeedPercent;
              sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_BTN_SPD_PLUS:
              fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent + 15, 10, 200);
              lastFftTelemetry.speedPercent = fftSpeedPercent;
              sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_POWER_TOGGLE:
              executeAction(ACT_ID_FFT_POWER);
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_AUTO_SYNC:
              executeAction(ACT_ID_FFT_AUTO);
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_THEME_PREV:
              executeAction(ACT_ID_FFT_THEME_PREV);
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_THEME_NEXT:
              executeAction(ACT_ID_FFT_THEME_NEXT);
              drawFftControlTab(fftAutoEnabled);
              break;

            case ACT_FFT_SELECT_THEME:
              fftThemeIndex = (int8_t)param;
              lastFftTelemetry.activeTheme = (uint8_t)param;
              if (fftPowerMode == PWR_OFF) {
                fftPowerMode = PWR_FORCE_ON;
                lastFftTelemetry.powerMode = PWR_FORCE_ON;
                lastFftTelemetry.isMatrixOn = true;
              }
              sendFftCommand(CMD_SET_THEME, param);
              drawFftControlTab(fftAutoEnabled);
              break;

            // --- TAB 4: CÀI ĐẶT & HỌC MÃ PHÍM REMOTE IR (2 SUB-TAB: BEDLIGHT & FFT) ---
            case ACT_IR_BACK:
              if (irHasUnsavedChanges) {
                reloadIrKeysFromNVS();
                irHasUnsavedChanges = false;
              }
              currentTab = 0;
              resetDashboardCache();
              break;

            case ACT_IR_SUBTAB_BEDLIGHT:
              irSubTab = 0;
              if (selectedIrKeyIndex >= 13) selectedIrKeyIndex = 0;
              editorTabDirtyRedraw = true;
              drawRemoteSetupTab();
              break;

            case ACT_IR_SUBTAB_FFT:
              irSubTab = 1;
              if (selectedIrKeyIndex < 13) selectedIrKeyIndex = 13;
              editorTabDirtyRedraw = true;
              drawRemoteSetupTab();
              break;

            case ACT_IR_RESET:
              resetIrKeysToDefault();
              irHasUnsavedChanges = true;
              editorSaveBannerUntilMs = 0;
              lastLearnFeedbackMs = 0;
              editorTabDirtyRedraw = true;
              drawRemoteSetupTab();
              break;

            case ACT_IR_SAVE:
              saveIrKeysToNVS();
              irHasUnsavedChanges = false;
              editorSaveBannerUntilMs = now + 2500;
              editorTabDirtyRedraw = true;
              drawRemoteSetupTab();
              break;

            case ACT_IR_CLEAR_KEY:
              if (selectedIrKeyIndex >= 0 && selectedIrKeyIndex < TOTAL_IR_KEYS) {
                irKeys[selectedIrKeyIndex].code = 0x00000000;
                irHasUnsavedChanges = true;
                lastLearnedCode = 0;
                lastLearnedKeyIndex = selectedIrKeyIndex;
                lastLearnFeedbackMs = now;
                editorSaveBannerUntilMs = 0;
                setRgb(40, 20, 0); // Nháy cam xác nhận
                editorTabDirtyRedraw = true;
                drawRemoteSetupTab();
                Serial.printf("[IR CLEAR] Da xoa ma phim %d (%s) ve 0x00000000 (Chua luu Flash)\n",
                              selectedIrKeyIndex + 1, irKeys[selectedIrKeyIndex].label);
              }
              break;

            case ACT_IR_SELECT_KEY:
              if (param >= 0 && param < TOTAL_IR_KEYS) {
                selectedIrKeyIndex = param;
                irSubTab = (param < 13) ? 0 : 1;
                editorTabDirtyRedraw = true;
                drawRemoteSetupTab();
              }
              break;

            // --- TAB 5: DỰ BÁO THỜI TIẾT ---
            case ACT_OPEN_WEATHER_TAB:
              currentTab = 5;
              weatherTabDirtyRedraw = true;
              break;

            case ACT_WEATHER_BACK:
              currentTab = 0;
              resetDashboardCache();
              lastUIDrawTime = 0;
              break;

            case ACT_WEATHER_REFRESH:
              weatherRefreshingBadge = true;
              if (weatherViewIndex <= 0) weatherForceRefresh = true;
              else favWeatherForceIdx = weatherViewIndex - 1;
              weatherTabDirtyRedraw = true;
              break;

            case ACT_WEATHER_LOC_PREV:
            case ACT_WEATHER_LOC_NEXT: {
              int totalLocs = favLocCount + 1;
              if (totalLocs > 1) {
                if (act == ACT_WEATHER_LOC_PREV) {
                  weatherViewIndex = (weatherViewIndex - 1 + totalLocs) % totalLocs;
                } else {
                  weatherViewIndex = (weatherViewIndex + 1) % totalLocs;
                }
                if (weatherViewIndex > 0 && !getFavWeatherSnapshot(weatherViewIndex - 1).valid) {
                  weatherRefreshingBadge = true;
                  favWeatherForceIdx = weatherViewIndex - 1;
                }
                weatherTabDirtyRedraw = true;
                webStatusDirty = true;
              }
              break;
            }

            // --- TAB 6: GIÁM SÁT 2 ESP32 ---
            case ACT_OPEN_HEALTH_TAB:
              currentTab = 6;
              healthTabDirtyRedraw = true;
              break;

            case ACT_HEALTH_BACK:
              currentTab = 0;
              resetDashboardCache();
              lastUIDrawTime = 0;
              break;

            case ACT_HEALTH_CLEAR:
              clearHealthLogsAll();
              drawHealthMonitorTab();
              break;

            case ACT_TOGGLE_BED_TEMP_MANUAL:
              setBedTempManual(!bedTempManual);
              break;

            case ACT_TOGGLE_FFT_TEMP_MANUAL:
              setFftTempManual(!fftTempManual);
              drawFftControlTab(fftAutoEnabled);
              break;

            default:
              break;
          }
          unsigned long afterActMs = millis();
          lastTouchSeenMs = afterActMs;
          lastTouchProcessed = afterActMs;
          }
        }
      }
    }
  } else {
    if (touchTracking && (now - lastTouchSeenMs > TOUCH_RELEASE_DEBOUNCE_MS)) {
      if (pendingWeatherTap && !touchActionConsumed && !swipeHandledThisGesture && currentTab == 0 && (int32_t)(now - swipeCooldownUntilMs) >= 0) {
        if (abs((int)lastTouchX - (int)swipeStartX) < 25 && abs((int)lastTouchY - (int)swipeStartY) < 25) {
          currentTab = 5;
          weatherTabDirtyRedraw = true;
          lastTouchProcessed = now;
        }
      }
      pendingWeatherTap = false;
      touchTracking = false;
      swipeHandledThisGesture = false;
      touchActionConsumed = false;
      touchRepeatActive = false;
      touchRepeatAction = ACT_NONE;
      touchRepeatParam = -1;
      touchHoldStartMs = 0;
    }
    if (rstHoldStartMs != 0) {
      rstHoldStartMs = 0;
      lastRstHoldPct = 0;
      if (currentTab == 1 && settingsSubTab == 3) drawRstButton(0);
    }
    if (fftRstHoldStartMs != 0) {
      fftRstHoldStartMs = 0;
      lastFftRstHoldPct = 0;
      if (currentTab == 1 && settingsSubTab == 3) drawFftRstButton(0);
    }
  }
}

static void handleIrInput(unsigned long now) {
  // 3. Xử lý Remote IR (Học mã khi ở Tab 4, Thực thi hành động khi ở các Tab khác)
  if (IrReceiver.decode()) {
    static uint32_t lastValidIrCode = 0;
    static unsigned long lastIrFrameMs = 0;
    static unsigned long irHoldStartMs = 0;
    uint32_t rawCode = (uint32_t)IrReceiver.decodedIRData.decodedRawData;
    bool flagRepeat = (IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT) != 0;

    if (rawCode != 0 || flagRepeat) {
      uint32_t effCode = 0;
      bool isSameHold = false;
      bool ignoreFrame = false;

      if (flagRepeat) {
        if (lastValidIrCode == 0 ||
            (rawCode != 0 && rawCode != lastValidIrCode) ||
            (now - lastIrFrameMs > 450UL)) {
          ignoreFrame = true;
        } else {
          effCode = (rawCode != 0) ? rawCode : lastValidIrCode;
          isSameHold = true;
        }
      } else {
        effCode = rawCode;
        isSameHold = (lastValidIrCode != 0 &&
                      rawCode == lastValidIrCode &&
                      (now - lastIrFrameMs <= IR_RELEASE_TIMEOUT_MS));
      }

      if (!ignoreFrame && effCode != 0) {
        if (isSameHold) {
          // Luôn gia hạn thời gian giữ phím để nút toggle không bị bounce khi giữ lâu
          lastIrFrameMs = now;
          if (webIrLearnIndex < 0 && currentTab != 4) {
            uint8_t repAct = resolveIrActionId(effCode);
            if (isRepeatableButtonAction(repAct) &&
                (now - irHoldStartMs >= IR_HOLD_INITIAL_DELAY_MS) &&
                (now - lastIrProcessed >= IR_HOLD_REPEAT_MS)) {
              lastIrProcessed = now;
              wakeScreen();
              setRgb(0, 40, 0);
              if (repAct != ACT_ID_NONE && repAct != ACT_ID_OFF_ALL &&
                  repAct != ACT_ID_NIGHT_MODE && repAct != ACT_ID_FFT_NIGHT) {
                noteUserAwakeInteraction();
              }
              executeAction(repAct);
              lastIrFrameMs = millis();
            }
          }
        } else if (now - lastIrProcessed >= IR_NEW_PRESS_DEBOUNCE_MS) {
          lastIrProcessed = now;
          lastValidIrCode = effCode;
          lastIrFrameMs = now;
          irHoldStartMs = now;
          lastIrAnyCode = effCode;
          lastIrAnyMs = now;
          wakeScreen();

          if (webIrLearnIndex >= 0 && webIrLearnIndex < TOTAL_IR_KEYS) {
            noteUserAwakeInteraction();
            // --- CHẾ ĐỘ HỌC PHÍM REMOTE TỪ WEB DASHBOARD ---
            irKeys[webIrLearnIndex].code = effCode;
            irHasUnsavedChanges = true;
            lastLearnedCode = effCode;
            lastLearnedKeyIndex = webIrLearnIndex;
            lastLearnFeedbackMs = now;
            Serial.printf("[WEB IR LEARN] Phim %d (%s) -> Ma: 0x%08X\n",
                          webIrLearnIndex + 1, irKeys[webIrLearnIndex].label, (unsigned int)effCode);
            webIrLearnIndex = -1;
            setRgb(0, 80, 20);
            editorTabDirtyRedraw = true;
          } else if (currentTab == 4) {
            noteUserAwakeInteraction();
            // --- CHẾ ĐỘ HỌC PHÍM REMOTE TẠI TAB 4 ---
            // Lưu trên RAM, KHÔNG ghi Flash NVS ngay để tránh nhầm lẫn (chỉ ghi khi bấm [LUU])
            irKeys[selectedIrKeyIndex].code = effCode;
            irHasUnsavedChanges = true;
            lastLearnedCode = effCode;
            lastLearnedKeyIndex = selectedIrKeyIndex;
            lastLearnFeedbackMs = now;
            Serial.printf("[IR LEARN] Phim %d (%s) -> Ma: 0x%08X (Chua luu Flash, hay bam [LUU])\n",
                          selectedIrKeyIndex + 1, irKeys[selectedIrKeyIndex].label, (unsigned int)effCode);

            // Nháy LED RGB onboard xanh lá báo hiệu đã nhận mã
            setRgb(0, 80, 20);

            // Tự động chuyển con trỏ sang phím tiếp theo trong cùng Sub-tab để học liên tục cực nhanh
            if (irSubTab == 0) {
              selectedIrKeyIndex = (selectedIrKeyIndex < 12) ? (selectedIrKeyIndex + 1) : 0;
            } else {
              selectedIrKeyIndex = (selectedIrKeyIndex < TOTAL_IR_KEYS - 1) ? (selectedIrKeyIndex + 1) : 13;
            }
            editorTabDirtyRedraw = true;
            drawRemoteSetupTab();
          } else {
            // --- CHẾ ĐỘ ĐIỀU KHIỂN BÌNH THƯỜNG ---
            setRgb(0, 40, 0);
            uint8_t actId = resolveIrActionId(effCode);
            if (actId != ACT_ID_NONE) {
              if (actId != ACT_ID_OFF_ALL && actId != ACT_ID_NIGHT_MODE && actId != ACT_ID_FFT_NIGHT) {
                noteUserAwakeInteraction();
              }
              executeAction(actId);
            }
          }
          lastIrFrameMs = millis();
        }
      }
    }
    IrReceiver.resume();
  }
}

static void handleVoiceInput(unsigned long now) {
  // 4. Xử lý Cảm biến giọng nói SEN0539-EN (DF2301Q) qua I2C (giãn 40ms tránh nghẽn bus chung với Touch)
  static unsigned long lastVoicePollMs = 0;
  if (voiceReady && (now - lastVoicePollMs >= 40)) {
    lastVoicePollMs = now;
    uint8_t CMDID = asr.getCMDID();
    if (CMDID != 0) {
      wakeScreen();
      if (CMDID != 104 && CMDID != 6) {
        noteUserAwakeInteraction();
      }
      setRgb(0, 50, 20);

      switch (CMDID) {
        case 103:
        case 5:
          turnOnLightOnly(true);
          break;
        case 104:
        case 6:
          systemTurnOFF(true);
          break;
        case 7:
          setTargetBrightness(settings.nightModeBr, true);
          break;
        case 105:
        case 8:
          changeBrightness(STEP_VOICE);
          break;
        case 106:
        case 9:
          changeBrightness(-STEP_VOICE);
          break;
        case 77:
        case 10:
          setFan(true, true);
          break;
        case 76:
        case 13:
          setFan(false, true);
          break;
      }
    }
  }
}

static void handleAutomationTick(int currentMinOfDay) {
  // 4B. Chạy state machine tự hiệu chuẩn VEML7700 (nếu đang chạy)
  processLuxCalibration();

  // 5. Đọc UART Radar HLK-LD2410C, kiểm tra ngưỡng khoảng cách và chạy Countdown tắt
  processRadarPresenceAndCountdown(currentMinOfDay);

  // 6. Kiểm tra chuyển đổi khung giờ (Chiều tối / Ban đêm / Ngủ sâu / Thức dậy)
  processScheduleTransitions(currentMinOfDay);

  // 6A. Điều chỉnh sáng Đèn & FFT mượt theo cảm biến ánh sáng VEML7700
  processLuxAdaptiveAutomation(currentMinOfDay);

  // 6A-2. Tự học thói quen chỉnh tay (Hybrid Lux Learning)
  processLuxLearning(currentMinOfDay);

  // 6B. Tự động bật/tắt Quạt theo Nhiệt độ (SHT45) & CO2 (SCD40)
  processClimateFanAutomation(currentMinOfDay);
}

static void renderActiveScreenTab(unsigned long now, bool hasTime, int currentHour, int currentMin, int currentSec, int currentMinOfDay) {
  // 7. Cập nhật Màn hình theo Tab hiện tại
  if (currentTab == 2) {
    // Tab 2: Chạy GIF non-blocking theo tốc độ frame thực tế
    WeatherInfo weatherSnap = getWeatherSnapshot();
    updateGifScreen(currentHour, currentMin, currentSec, weatherSnap);
  } else if (currentTab == 3) {
    // Tab 3: Điều khiển LED Matrix FFT (chỉ vẽ phần thay đổi để chống nhấp nháy)
    if (fftTabDirtyRedraw || (now - lastUIDrawTime >= 120)) {
      lastUIDrawTime = now;
      drawFftControlTab(fftAutoEnabled);
    }
  } else if (currentTab == 4) {
    // Tab 4: Cài đặt phím Remote IR (vẽ lại 1 lần khi banner lưu / học phím hết hạn)
    static bool prevEditorTimedActive = false;
    bool saveBannerOn = (editorSaveBannerUntilMs > 0 && (int32_t)(now - editorSaveBannerUntilMs) < 0);
    bool learnBannerOn = (lastLearnFeedbackMs > 0 && (uint32_t)(now - lastLearnFeedbackMs) < 2200);
    bool timedActive = saveBannerOn || learnBannerOn;
    if (prevEditorTimedActive && !timedActive) {
      if (!saveBannerOn) editorSaveBannerUntilMs = 0;
      editorTabDirtyRedraw = true;
    }
    prevEditorTimedActive = timedActive;
    if (editorTabDirtyRedraw) {
      lastUIDrawTime = now;
      drawRemoteSetupTab();
    }
  } else if (currentTab == 5) {
    // Tab 5: Dự báo Thời tiết Trong ngày & Trong tuần (Ở nhà + Vị trí ưa thích)
    if (weatherTabDirtyRedraw || (now - lastUIDrawTime >= 500)) {
      lastUIDrawTime = now;
      String wxName;
      bool wxIsHome = true;
      int wxIdx = 0, wxTotal = 1;
      WeatherInfo weatherSnap = getActiveWeatherTabSnapshot(wxName, wxIsHome, wxIdx, wxTotal);
      drawWeatherForecastTab(weatherSnap, wxName, wxIsHome, wxIdx, wxTotal);
    }
  } else if (currentTab == 6) {
    // Tab 6: Giám sát sức khỏe & log 2 ESP32 (chỉ vẽ dòng thay đổi, chống giật)
    if (healthTabDirtyRedraw || healthTabDataDirty || (now - lastUIDrawTime >= 1000)) {
      lastUIDrawTime = now;
      drawHealthMonitorTab();
    }
  } else if (now - lastUIDrawTime >= 150) {
    lastUIDrawTime = now;
    wifiConnected = (WiFi.status() == WL_CONNECTED);

    if (currentTab == 0) {
      WeatherInfo weatherSnap = getWeatherSnapshot();
      bool curSleeping = (sleepTracker.state == SLEEP_ST_SLEEPING || sleepTracker.state == SLEEP_ST_WAKE_GRACE);
      drawDashboard(
        currentHour, currentMin, currentSec,
        wifiConnected,
        radarOccupied, radarLiveDistCm, radarCountdownSec,
        currentBrightness, targetBrightness,
        fanState,
        weatherSnap,
        getActiveModeName(currentMinOfDay), (manualOverride || manualFanOverride),
        autoModeEnabled,
        settings,
        fftAutoEnabled,
        curSleeping
      );
    } else if (currentTab == 1) {
      drawSettingsTab(settings, radarLiveDistCm, radarOccupied, fftAutoEnabled, fanState, fanAutoReason);
    }
  }
}

static void handlePeriodicSdAndCacheFlush(unsigned long now, bool hasTime, const struct tm& timeinfo, int currentMinOfDay) {
  // 8. Lưu cache thời tiết & ghi log giấc ngủ vào thẻ SD
  if (weatherCacheSavePending.exchange(false)) {
    saveWeatherCacheOnCore1();
  }
  WeatherInfo wLog = getWeatherSnapshot();
  bool roomEnvOk = fftEnvOnline && lastFftEnvMs > 0 &&
                   (int32_t)(now - lastFftEnvMs) < (int32_t)ESPNOW_ENV_TIMEOUT_MS &&
                   (lastFftEnv.roomTempX10 != -32768 || lastFftEnv.co2Ppm > 0);
  float rTemp = (roomEnvOk && lastFftEnv.roomTempX10 != -32768) ? (lastFftEnv.roomTempX10 / 10.0f) : -100.0f;
  float rHum  = (roomEnvOk && lastFftEnv.roomHumX10 != 0xFFFF) ? (lastFftEnv.roomHumX10 / 10.0f) : 0.0f;
  uint16_t rCo2 = roomEnvOk ? lastFftEnv.co2Ppm : 0;
  if (updateSleepSessionTracker(hasTime, timeinfo, currentMinOfDay,
                                radarOccupied, radarUartActive, radarTargetType, radarLiveDistCm, radarMoveEnergy,
                                targetBrightness, fanState, manualSleep, isDeepSleepTime(currentMinOfDay),
                                fftNodeOnline, lastFftTelemetry.isVisualizerActive, settings,
                                wLog, roomEnvOk, rTemp, rHum, rCo2,
                                roomLuxValid, roomAmbientLux)) {
    firebaseLogsDirtyFlag = true;
    appendHealthEvent("BED", "INFO", "Luu phien giac ngu (24/7) vao SD");
  }
  uint8_t rMove = (now >= 75000UL) ? sleepTracker.lastMoveEngAvg : radarMoveEnergy;
  logSleepAndEnvironmentCSV(hasTime, timeinfo, wLog, radarTargetType, radarLiveDistCm,
                            currentBrightness, fanState, roomEnvOk, rTemp, rHum, rCo2,
                            rMove, (uint8_t)sleepTracker.state,
                            roomLuxValid, roomAmbientLux);
  updateRainAlertRgbPulse(currentMinOfDay, wLog);

  // 9. Xử lý Sleep Timer & Tự động chuyển GIF / giảm sáng / tắt đèn nền LCD
  processSleepTimer();
  updateScreenBrightness(currentMinOfDay);
}

void loop() {
  // Xử lý gói Telemetry ESP-NOW trên Core 1 trước khi lấy now để tránh underflow millis()
  processPendingFftTelemetry();
  unsigned long now = millis();

  handleFftLinkTimeout(now);

  if (WiFi.status() == WL_CONNECTED) {
    wifiConnected = true;
    static uint8_t lastBedWifiCh = 0;
    uint8_t curBedCh = (uint8_t)WiFi.channel();
    if (curBedCh >= 1 && curBedCh <= 13 && curBedCh != lastBedWifiCh) {
      lastBedWifiCh = curBedCh;
      saveBedWifiChannelIfChanged(curBedCh);
      readdFftEspNowPeer();
      bedEspNowConsecFails = 0;
    }
    if (!otaInitialized) setupOTA();
    ArduinoOTA.handle();
    if (webServerStarted) {
      webServer.handleClient();
    }
    if (isOtaUpdating) {
      delay(5);
      return;
    }
    if (webServerStarted) {
      webSocket.loop();
      broadcastWebStatus();
    }
    processPendingFirebaseCommands();
    processPendingHealthLogWrites();
    syncFirebaseOutgoingSnapshots();
  } else {
    wifiConnected = false;
    processPendingHealthLogWrites();
  }
  processPendingCloudBackupWrite();

  struct tm timeinfo;
  bool hasTime = fetchCurrentTime(&timeinfo);
  int currentHour = hasTime ? timeinfo.tm_hour : -1;
  int currentMin  = hasTime ? timeinfo.tm_min  : -1;
  int currentSec  = hasTime ? timeinfo.tm_sec  : -1;
  int currentMinOfDay = hasTime ? (currentHour * 60 + currentMin) : -1;

  updateLightFade();
  handleTouchInput(now);
  handleIrInput(now);
  handleVoiceInput(now);
  handleAutomationTick(currentMinOfDay);
  renderActiveScreenTab(now, hasTime, currentHour, currentMin, currentSec, currentMinOfDay);
  handlePeriodicSdAndCacheFlush(now, hasTime, timeinfo, currentMinOfDay);
}
