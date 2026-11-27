#include "Config.h"
#include "AudioFFT.h"
#include "APIFetch.h"
#include "GestureControl.h"
#include "Effects.h"
#include <esp_now.h>

unsigned long lastTelemetrySendMs = 0;

void sendTelemetryPacket() {
  EspNowTelemetryPacket telem = {};
  telem.magic = ESPNOW_TELEM_MAGIC;
  
  uint8_t curHwBr = checkAutoBrightness();
  telem.isMatrixOn = (curHwBr > 0 && currentPowerMode != PWR_OFF);
  telem.powerMode = currentPowerMode;
  telem.brightness255 = currentLogicBrightness;
  telem.speedPercent = currentSpeedPercent;
  telem.activeTheme = (uint8_t)standbyTheme;
  telem.isVisualizerActive = (currentState == STATE_VISUALIZER);
  telem.f1Page = (uint8_t)topPage;

  if (currentState == STATE_VISUALIZER) {
    if (currentTrack.length() > 0) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%s", currentTrack.c_str());
    } else {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "Nhac UDP Audio 44.1kHz");
    }
    snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Visualizer 16-Band Realtime");
  } else {
    if (isNightClockModeActive()) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "CHE DO DEM: DONG HO AM");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Minimal Red/Amber Clock");
    } else if (standbyTheme == 0) {
      if (topPage == 0) {
        struct tm timeinfo;
        if (getFastLocalTime(&timeinfo)) {
          snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%02d:%02d - %dC (Mua %d%%)", 
                   timeinfo.tm_hour, timeinfo.tm_min, currentTemp, rainChance);
        } else {
          snprintf(telem.infoLine1, sizeof(telem.infoLine1), "F1 & Thoi tiet Live");
        }
      } else if (topPage == 1) {
        snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%s", f1LastWinText.c_str());
      } else if (topPage == 2) {
        snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%s", f1CountdownText.c_str());
      } else if (topPage == 3) {
        snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%s", f1WdcText.c_str());
      } else {
        snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%s", f1WccText.c_str());
      }
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "%s", f1CountdownText.c_str());
    } else if (standbyTheme == 1) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 1: HIEU UNG LUA");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Fireplace Heat Matrix");
    } else if (standbyTheme == 2) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 2: MUA DIGITAL");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Digital Rain Waterfall");
    } else if (standbyTheme == 3) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 3: SONG BIEN");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Ocean Sine Waves Flow");
    } else if (standbyTheme == 4) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 4: NYAN CAT");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Rainbow Nyan Space");
    } else if (standbyTheme == 5) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 5: BANH KEM 19");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "19 Candles Birthday Cake");
    } else if (standbyTheme == 6) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 6: GIO + THOI TIET");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Q.6: %dC | Mua %d%%", currentTemp, rainChance);
    } else if (standbyTheme == 7) {
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 7: SAO BANG");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Meteor & Soft Snowfall");
    }
  }

  const uint8_t* targetMac = bedlightPeerAdded ? bedlightMac : ESPNOW_BROADCAST_MAC;
  esp_now_send(targetMac, (const uint8_t*)&telem, sizeof(telem));
}

void onEspNowDataRecv(const uint8_t *mac_addr, const uint8_t *data, int data_len) {
  if (data_len < (int)sizeof(EspNowCommandPacket)) return;
  const EspNowCommandPacket* cmd = (const EspNowCommandPacket*)data;
  if (cmd->magic != ESPNOW_CMD_MAGIC) return;

  // Auto-Pairing: Tự động lưu MAC của Bedlight nếu chưa có hoặc thay đổi
  if (!bedlightPeerAdded || memcmp(bedlightMac, mac_addr, 6) != 0) {
    memcpy(bedlightMac, mac_addr, 6);
    esp_now_peer_info_t peerInfo = {};
    memcpy(peerInfo.peer_addr, mac_addr, 6);
    peerInfo.channel = 0;
    peerInfo.encrypt = false;
    if (esp_now_is_peer_exist(mac_addr)) {
      esp_now_del_peer(mac_addr);
    }
    esp_now_add_peer(&peerInfo);
    bedlightPeerAdded = true;
    Serial.printf("✨ [ESP-NOW] Auto-Paired voi Bedlight MAC: %02X:%02X:%02X:%02X:%02X:%02X\n",
                  mac_addr[0], mac_addr[1], mac_addr[2], mac_addr[3], mac_addr[4], mac_addr[5]);
  }

  lastBedlightPacketMs = millis();
  bedlightAutoTargetOn = cmd->autoTargetOn;
  bedlightAutoBrightness255 = cmd->autoBrightness255;

  switch (cmd->cmdType) {
    case CMD_SYNC_HEARTBEAT:
      // Nhịp tim định kỳ, không thay đổi powerMode thủ công
      break;

    case CMD_SET_POWER_MODE:
      currentPowerMode = cmd->powerMode;
      if (currentPowerMode == PWR_FORCE_ON) isScreenOffByGesture = false;
      else if (currentPowerMode == PWR_OFF) isScreenOffByGesture = true;
      markFftNvsDirty();
      Serial.printf("[ESP-NOW] Cmd: Set PowerMode = %d\n", currentPowerMode);
      break;

    case CMD_SET_BRIGHTNESS:
      currentLogicBrightness = cmd->manualBrightness255;
      currentPowerMode = PWR_FORCE_ON;
      isScreenOffByGesture = false;
      markFftNvsDirty();
      Serial.printf("[ESP-NOW] Cmd: Set Brightness = %d\n", currentLogicBrightness);
      break;

    case CMD_SET_SPEED:
      currentSpeedPercent = constrain((int)cmd->speedPercent, 10, 200);
      speedFactor = currentSpeedPercent / 100.0f;
      markFftNvsDirty();
      Serial.printf("[ESP-NOW] Cmd: Set Speed = %d%% (factor: %.2f)\n", currentSpeedPercent, speedFactor);
      break;

    case CMD_SET_THEME:
      standbyTheme = constrain((int)cmd->themeIndex, 0, 7);
      if (currentPowerMode == PWR_OFF) {
        currentPowerMode = PWR_FORCE_ON;
        isScreenOffByGesture = false;
      }
      markFftNvsDirty();
      Serial.printf("[ESP-NOW] Cmd: Set Theme = %d (PowerMode=%d)\n", standbyTheme, currentPowerMode);
      break;

    case CMD_STEP_THEME:
      standbyTheme = (standbyTheme + cmd->themeIndex + 8) % 8;
      if (currentPowerMode == PWR_OFF) {
        currentPowerMode = PWR_FORCE_ON;
        isScreenOffByGesture = false;
      }
      markFftNvsDirty();
      Serial.printf("[ESP-NOW] Cmd: Step Theme (%+d) -> %d (PowerMode=%d)\n", cmd->themeIndex, standbyTheme, currentPowerMode);
      break;
  }

  // Phản hồi Telemetry ngay
  sendTelemetryPacket();
}

void setup() {
  Serial.begin(115200);
  loadFftStateFromNVS();

  matrix.begin();
  matrix.setRotation(2);
  matrix.setTextWrap(false);
  matrix.setBrightness(30); 
  matrix.fillScreen(0);

  matrix.setCursor(0, 0); 
  matrix.setTextColor(matrix.Color(0, 255, 255)); 
  matrix.print("WiFi"); 
  matrix.show();

  // Ép ESP32 dùng IP Tĩnh 192.168.100.145 TRƯỚC KHI kết nối
  if (!WiFi.config(local_IP, gateway, subnet, primaryDNS, secondaryDNS)) {
    Serial.println("❌ Static IP Failed!");
  }
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) { delay(300); }
  Serial.print("ESP32 IP: "); Serial.println(WiFi.localIP());

  configTime(gmtOffset_sec, daylightOffset_sec, ntpServer);

  // Khởi tạo ESP-NOW song song WiFi
  if (esp_now_init() == ESP_OK) {
    Serial.println("✅ [ESP-NOW] Khoi tao thanh cong!");
    esp_now_register_recv_cb(onEspNowDataRecv);

    esp_now_peer_info_t bPeer = {};
    memcpy(bPeer.peer_addr, ESPNOW_BROADCAST_MAC, 6);
    bPeer.channel = 0;
    bPeer.encrypt = false;
    esp_now_add_peer(&bPeer);
  } else {
    Serial.println("❌ [ESP-NOW] Khoi tao that bai!");
  }

  matrix.fillScreen(0); 
  matrix.setCursor(0, 4); 
  matrix.setTextColor(matrix.Color(0, 255, 0)); 
  matrix.print("OK!"); 
  matrix.show();
  delay(800);

  udp.begin(localPort);
  ArduinoOTA.setHostname("ESP32-LED-Dashboard");
  ArduinoOTA.begin();

  // KHỞI TẠO CÁC TASK CHẠY NGẦM TRÊN CORE 0
  xTaskCreatePinnedToCore(f1FetchTask, "F1FetchTask", 8192, NULL, 1, NULL, 0);
  xTaskCreatePinnedToCore(gestureTask, "GestureTask", 4096, NULL, 1, NULL, 0);
}

void loop() {
  ArduinoOTA.handle();

  // Lưu cấu hình FFT xuống Flash NVS (debounced 2s sau thao tác cuối)
  if (fftNvsDirty && (millis() - fftNvsDirtyAtMs >= 2000)) {
    fftNvsDirty = false;
    saveFftStateToNVS();
  }

  // 1. Nhận gói UDP Audio FFT
  int packetSize = udp.parsePacket();
  bool newAudioFrame = false;

  if (packetSize >= SAMPLES * sizeof(float)) {
    udp.read((char*)vReal, SAMPLES * sizeof(float));
    int extraBytes = packetSize - (SAMPLES * sizeof(float));
    if (extraBytes > 0 && extraBytes < 256) {
      char buf[256]; 
      int readLen = udp.read(buf, extraBytes); 
      buf[readLen] = '\0'; 
      currentTrack = String(buf);
    } else { 
      while (udp.available() > 0) udp.read(); 
    }

    float maxAmp = 0;
    for (int i = 0; i < SAMPLES; i++) { 
      float amp = fabs(vReal[i]); 
      if (amp > maxAmp) maxAmp = amp; 
    }
    if (maxAmp > 0.005f) { 
      newAudioFrame = true; 
      lastAudioTime = millis(); 
    }
  }

  if (millis() - lastAudioTime <= IDLE_TIMEOUT_MS) {
    currentState = STATE_VISUALIZER;
    if (newAudioFrame) processAudioFFT();
  } else {
    currentState = STATE_STANDBY;
  }

  // 2. Gửi gói Telemetry định kỳ mỗi 500ms
  unsigned long now = millis();
  if (now - lastTelemetrySendMs >= 500) {
    lastTelemetrySendMs = now;
    sendTelemetryPacket();
  }

  // 3. Render hiệu ứng hiển thị
  if (now - lastRenderTime >= FRAME_INTERVAL) {
    lastRenderTime = now;
    uint8_t currentHwBr = checkAutoBrightness();

    // Nếu màn hình đang tắt (độ sáng = 0)
    if (currentHwBr == 0 || currentPowerMode == PWR_OFF) {
      matrix.fillScreen(0);
      matrix.show();
      return;
    }

    if (currentState == STATE_VISUALIZER) renderVisualizerFrame();
    else renderStandbyThemeManager();
  }
}
