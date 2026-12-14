#include "Config.h"
#include "RoomSensors.h"
#include "AudioFFT.h"
#include "APIFetch.h"
#include "GestureControl.h"
#include "Effects.h"
#include <esp_now.h>
#include <esp_sntp.h>
#include <ESPmDNS.h>

WebServer fftWebServer(80);
bool fftWebOtaOk = false;
String fftWebOtaErr = "";
bool fftWebOtaRebootPending = false;
bool fftWebOtaAuthFail = false;
unsigned long lastTelemetrySendMs = 0;
unsigned long lastHealthSendMs = 0;
unsigned long lastEnvSendMs = 0;
unsigned long lastWifiReconnectMs = 0;
bool prevWifiConnected = false;
bool wasMatrixOff = false;

void readdBedlightPeer() {
  if (!bedlightPeerAdded) return;
  esp_now_peer_info_t peerInfo = {};
  memcpy(peerInfo.peer_addr, bedlightMac, 6);
  peerInfo.channel = 0;
  peerInfo.encrypt = false;
  if (esp_now_is_peer_exist(bedlightMac)) esp_now_del_peer(bedlightMac);
  esp_now_add_peer(&peerInfo);
}

void onFftEspNowSend(const uint8_t *mac_addr, esp_now_send_status_t status) {
  if (status == ESP_NOW_SEND_SUCCESS) {
    if (mac_addr && memcmp(mac_addr, ESPNOW_BROADCAST_MAC, 6) != 0) {
      fftEspNowConsecFails.store(0, std::memory_order_relaxed);
    }
  } else {
    fftEspNowTotalFails.fetch_add(1, std::memory_order_relaxed);
    uint8_t cur = fftEspNowConsecFails.load(std::memory_order_relaxed);
    if (cur < 255) fftEspNowConsecFails.store(cur + 1, std::memory_order_relaxed);
  }
}

const char* getFftResetReasonName(uint8_t r) {
  switch (r) {
    case 1:  return "POWERON";
    case 3:  return "SW";
    case 4:  return "PANIC";
    case 5:  return "INT_WDT";
    case 6:  return "TASK_WDT";
    case 7:  return "WDT";
    case 8:  return "DEEPSLEEP";
    case 9:  return "BROWNOUT";
    case 10: return "SDIO";
    default: return "OTHER";
  }
}

void sendHealthPacket() {
  EspNowHealthPacket hp = {};
  hp.magic = ESPNOW_HEALTH_MAGIC;
  hp.bootCount = fftBootCount;
  hp.uptimeSec = (uint32_t)(millis() / 1000UL);
  hp.freeHeapKb = (uint16_t)(ESP.getFreeHeap() / 1024UL);
  hp.minFreeHeapKb = (uint16_t)(ESP.getMinFreeHeap() / 1024UL);
  hp.chipTempX10 = (int16_t)roundf(temperatureRead() * 10.0f);
  hp.rssi = (WiFi.status() == WL_CONNECTED) ? (int8_t)constrain((int)WiFi.RSSI(), -127, 0) : -127;
  hp.resetReason = fftResetReason;
  hp.powerScalePct = fftPowerScalePct;
  hp.estCurrentMa = fftEstCurrentMa;
  hp.wifiDrops = fftWifiDrops.load();
  hp.espNowFails = fftEspNowTotalFails.load();
  hp.i2cRecoveries = fftI2cRecoveries.load();
  hp.maxFrameMs = fftMaxFrameMs;
  hp.activeTheme = (uint8_t)standbyTheme;
  hp.hwBrightness = fftLastHwBr;
  hp.pajOk = isPajOK ? 1 : 0;

  bool useBroadcast = (!bedlightPeerAdded || fftEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : bedlightMac;
  if (esp_now_send(targetMac, (const uint8_t*)&hp, sizeof(hp)) != ESP_OK) {
    fftEspNowTotalFails.fetch_add(1, std::memory_order_relaxed);
    uint8_t curFail = fftEspNowConsecFails.load(std::memory_order_relaxed);
    if (curFail < 255) fftEspNowConsecFails.store(curFail + 1, std::memory_order_relaxed);
  }
}

void sendEnvPacket() {
  EspNowEnvPacket env = {};
  env.magic = ESPNOW_ENV_MAGIC;
  portENTER_CRITICAL(&fftEnvMux);
  env.roomTempX10  = roomTempX10;
  env.roomHumX10   = roomHumX10;
  env.co2Ppm       = roomCo2Ppm;
  env.rtcEpoch     = ds3231Epoch;
  env.sensorFlags  = envSensorFlags;
  env.tempSource   = envTempSource;
  env.seq          = ++envPacketSeq;
  env.roomLuxX10   = roomLuxX10;
  env.sensorFlags2 = envSensorFlags2;
  portEXIT_CRITICAL(&fftEnvMux);

  bool useBroadcast = (!bedlightPeerAdded || fftEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : bedlightMac;
  if (esp_now_send(targetMac, (const uint8_t*)&env, sizeof(env)) != ESP_OK) {
    fftEspNowTotalFails.fetch_add(1, std::memory_order_relaxed);
    uint8_t curFail = fftEspNowConsecFails.load(std::memory_order_relaxed);
    if (curFail < 255) fftEspNowConsecFails.store(curFail + 1, std::memory_order_relaxed);
  }
}

void sendTelemetryPacket() {
  EspNowTelemetryPacket telem = {};
  telem.magic = ESPNOW_TELEM_MAGIC;

  uint8_t curHwBr = checkAutoBrightness(false);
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
    if (standbyTheme == 0) {
      if (topPage == 0) {
        struct tm timeinfo;
        if (getFastLocalTime(&timeinfo)) {
          snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%02d:%02d - %dC (Mua %d%%)",
                   timeinfo.tm_hour, timeinfo.tm_min, currentTemp, rainChance);
        } else {
          snprintf(telem.infoLine1, sizeof(telem.infoLine1), "F1 & Thoi tiet Live");
        }
      } else if (topPage == 5) {
        String favTxt = buildFftFavoritesTickerLine();
        snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%s", favTxt.c_str());
      } else {
        String f1Txt = getF1Line(topPage);
        snprintf(telem.infoLine1, sizeof(telem.infoLine1), "%s", f1Txt.c_str());
      }
      String cdTxt = getF1Line(2);
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "%s", cdTxt.c_str());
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
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 6: SAO BANG");
      snprintf(telem.infoLine2, sizeof(telem.infoLine2), "Meteor & Soft Snowfall");
    } else if (standbyTheme == 7) {
      int16_t tX10; uint16_t hX10; uint16_t co2; uint32_t lx10; uint8_t fl2;
      portENTER_CRITICAL(&fftEnvMux);
      tX10 = roomTempX10; hX10 = roomHumX10; co2 = roomCo2Ppm; lx10 = roomLuxX10; fl2 = envSensorFlags2;
      portEXIT_CRITICAL(&fftEnvMux);
      snprintf(telem.infoLine1, sizeof(telem.infoLine1), "THEME 7: PHONG NGU");
      bool hasLx = (fl2 & ENV_FLAG2_VEML_OK) && (lx10 != ROOM_LUX_INVALID);
      char lxBuf[16] = "";
      if (hasLx) snprintf(lxBuf, sizeof(lxBuf), " | %.0fLx", lx10 / 10.0f);
      if (tX10 != -32768) {
        snprintf(telem.infoLine2, sizeof(telem.infoLine2), "%.1fC | %d%% | CO2:%u%s",
                 tX10 / 10.0f, (hX10 != 0xFFFF) ? (int)roundf(hX10 / 10.0f) : 0, (unsigned int)co2, lxBuf);
      } else {
        snprintf(telem.infoLine2, sizeof(telem.infoLine2), "CO2:%u%s | Cho SHT45...", (unsigned int)co2, lxBuf);
      }
    }
  }

  bool useBroadcast = (!bedlightPeerAdded || fftEspNowConsecFails >= ESPNOW_FALLBACK_FAIL_TH);
  const uint8_t* targetMac = useBroadcast ? ESPNOW_BROADCAST_MAC : bedlightMac;
  if (useBroadcast && bedlightPeerAdded) {
    readdBedlightPeer();
  }
  esp_err_t err = esp_now_send(targetMac, (const uint8_t*)&telem, sizeof(telem));
  if (err != ESP_OK) {
    fftEspNowTotalFails.fetch_add(1, std::memory_order_relaxed);
    uint8_t curFail = fftEspNowConsecFails.load(std::memory_order_relaxed);
    if (curFail < 255) fftEspNowConsecFails.store(curFail + 1, std::memory_order_relaxed);
    readdBedlightPeer();
  }
}

void onEspNowDataRecv(const uint8_t *mac_addr, const uint8_t *data, int data_len) {
  if (!mac_addr || !data) return;
  if (data_len >= (int)sizeof(EspNowCommandPacket)) {
    const EspNowCommandPacket* cmd = (const EspNowCommandPacket*)data;
    if (cmd->magic == ESPNOW_CMD_MAGIC) {
      portENTER_CRITICAL(&fftRxMux);
      int nextHead = (fftCmdHead + 1) % FFT_CMD_Q_SIZE;
      if (nextHead != fftCmdTail) {
        memcpy(fftCmdQueue[fftCmdHead].mac, mac_addr, 6);
        memcpy(&fftCmdQueue[fftCmdHead].pkt, cmd, sizeof(EspNowCommandPacket));
        fftCmdHead = nextHead;
      }
      portEXIT_CRITICAL(&fftRxMux);
      return;
    }
  }
  if (data_len >= 12) {
    uint32_t magic = 0;
    memcpy(&magic, data, sizeof(magic));
    if (magic == ESPNOW_CFG_MAGIC) {
      portENTER_CRITICAL(&fftRxMux);
      int copyLen = min(data_len, (int)sizeof(EspNowConfigPacket));
      memset(&pendingCfgPkt, 0, sizeof(EspNowConfigPacket));
      memcpy(&pendingCfgPkt, data, copyLen);
      pendingCfgLen = copyLen;
      pendingCfgReady = true;
      portEXIT_CRITICAL(&fftRxMux);
    }
  }
}

void processPendingEspNow() {
  // 1. Xử lý gói đồng bộ thời tiết & lịch ngủ từ Bedlight
  EspNowConfigPacket cfgCopy = {};
  int cfgLen = 0;
  bool hasCfg = false;
  portENTER_CRITICAL(&fftRxMux);
  if (pendingCfgReady) {
    memcpy(&cfgCopy, &pendingCfgPkt, sizeof(EspNowConfigPacket));
    cfgLen = pendingCfgLen;
    pendingCfgReady = false;
    hasCfg = true;
  }
  portEXIT_CRITICAL(&fftRxMux);

  if (hasCfg) {
    fftEspNowConsecFails = 0;
    if (cfgCopy.wxValid) {
      currentTemp = cfgCopy.tempC;
      rainChance = constrain((int)cfgCopy.rainProb, 0, 100);
      bedlightWxValid = true;
      bedlightWxLastMs = millis();
    }
    if (cfgCopy.nightHour <= 23) bedlightNightHour = cfgCopy.nightHour;
    if (cfgCopy.curfewHour <= 23) bedlightCurfewHour = cfgCopy.curfewHour;
    if (cfgCopy.wakeHour <= 23) bedlightWakeHour = cfgCopy.wakeHour;
    if (cfgLen >= 15) {
      if (cfgCopy.nightMin <= 59) bedlightNightMin = cfgCopy.nightMin;
      if (cfgCopy.curfewMin <= 59) bedlightCurfewMin = cfgCopy.curfewMin;
      if (cfgCopy.wakeMin <= 59) bedlightWakeMin = cfgCopy.wakeMin;
    }
    if (cfgLen >= 19) {
      if (cfgCopy.eveningHour <= 23) bedlightEveningHour = cfgCopy.eveningHour;
      if (cfgCopy.eveningMin <= 59) bedlightEveningMin = cfgCopy.eveningMin;
    }
    // Trần độ sáng thật + trần dòng mA + mức mở khóa (phần mở rộng của gói cấu hình)
    if (cfgLen >= 27) {
      uint8_t lvl = cfgCopy.fftUnlockLvl > 2 ? 2 : cfgCopy.fftUnlockLvl;
      uint8_t d = fftClampHw(cfgCopy.fftDayBr, lvl), e = fftClampHw(cfgCopy.fftEveBr, lvl), n = fftClampHw(cfgCopy.fftNightBr, lvl);
      uint16_t ma = fftClampMa(cfgCopy.fftMaxMa, lvl);
      if (lvl != fftUnlockLvl || d != bedlightFftDayBr || e != bedlightFftEveBr || n != bedlightFftNightBr || ma != fftMaxLedMa) {
        fftUnlockLvl = lvl;
        bedlightFftDayBr = d; bedlightFftEveBr = e; bedlightFftNightBr = n;
        fftMaxLedMa = ma;
        markFftNvsDirty();
      }
      if (cfgCopy.ntpEpoch >= 1700000000UL) {
        if ((uint32_t)time(nullptr) < 1700000000UL) {
          applySystemEpochUtc(cfgCopy.ntpEpoch);
        }
        portENTER_CRITICAL(&fftEnvMux);
        pendingRtcSyncEpoch = cfgCopy.ntpEpoch;
        pendingRtcSyncAtMs = millis();
        portEXIT_CRITICAL(&fftEnvMux);
      }
    }
    if (cfgLen >= 45) {
      bool lxEn = (cfgCopy.luxFftAuto != 0);
      uint16_t lxK = (uint16_t)constrain((int)cfgCopy.luxFftK10, 0, 60000);
      uint8_t c = LUX_CURVE_POINTS;
      uint16_t cx[LUX_CURVE_MAX_POINTS] = {0};
      uint8_t  cy[LUX_CURVE_MAX_POINTS] = {0};
      memcpy(cx, cfgCopy.fftCurveLux, sizeof(cfgCopy.fftCurveLux));
      memcpy(cy, cfgCopy.fftCurvePct, sizeof(cfgCopy.fftCurvePct));
      if (cfgLen >= 55) {
        c = (uint8_t)constrain((int)cfgCopy.fftCurveCount, 2, LUX_CURVE_MAX_POINTS);
        for (int i = 0; i < LUX_CURVE_EXT_POINTS; i++) {
          cx[LUX_CURVE_POINTS + i] = cfgCopy.fftCurveLuxExt[i];
          cy[LUX_CURVE_POINTS + i] = cfgCopy.fftCurvePctExt[i];
        }
      }
      sanitizeFftLuxCurve(cx, cy, c);
      if (lxEn != fftLuxAutoEn || lxK != fftLuxK10 || c != fftLuxCurveCnt ||
          memcmp(cx, fftLuxCurveLux, sizeof(cx)) != 0 ||
          memcmp(cy, fftLuxCurvePct, sizeof(cy)) != 0) {
        fftLuxAutoEn = lxEn;
        fftLuxK10 = lxK;
        fftLuxCurveCnt = c;
        memcpy(fftLuxCurveLux, cx, sizeof(cx));
        memcpy(fftLuxCurvePct, cy, sizeof(cy));
        markFftNvsDirty();
      }
      if (cfgLen >= (int)sizeof(EspNowConfigPacket)) {
        uint8_t nc = (uint8_t)constrain((int)cfgCopy.fftNightCurveCount, 2, LUX_CURVE_MAX_POINTS);
        uint16_t ncx[LUX_CURVE_MAX_POINTS] = {0};
        uint8_t  ncy[LUX_CURVE_MAX_POINTS] = {0};
        memcpy(ncx, cfgCopy.fftNightCurveLux, sizeof(ncx));
        memcpy(ncy, cfgCopy.fftNightCurvePct, sizeof(ncy));
        sanitizeFftLuxCurve(ncx, ncy, nc);
        if (nc != fftLuxNightCurveCnt ||
            memcmp(ncx, fftLuxNightCurveLux, sizeof(ncx)) != 0 ||
            memcmp(ncy, fftLuxNightCurvePct, sizeof(ncy)) != 0) {
          fftLuxNightCurveCnt = nc;
          memcpy(fftLuxNightCurveLux, ncx, sizeof(ncx));
          memcpy(fftLuxNightCurvePct, ncy, sizeof(ncy));
          markFftNvsDirty();
        }
      }
    }
  }

  // 2. Xử lý hàng đợi lệnh điều khiển từ Bedlight trên Core 1
  while (true) {
    FftQueuedCmd item;
    bool hasCmd = false;
    portENTER_CRITICAL(&fftRxMux);
    if (fftCmdTail != fftCmdHead) {
      memcpy(&item, &fftCmdQueue[fftCmdTail], sizeof(FftQueuedCmd));
      fftCmdTail = (fftCmdTail + 1) % FFT_CMD_Q_SIZE;
      hasCmd = true;
    }
    portEXIT_CRITICAL(&fftRxMux);
    if (!hasCmd) break;

    if (!bedlightPeerAdded || memcmp(bedlightMac, item.mac, 6) != 0) {
      memcpy(bedlightMac, item.mac, 6);
      esp_now_peer_info_t peerInfo = {};
      memcpy(peerInfo.peer_addr, item.mac, 6);
      peerInfo.channel = 0;
      peerInfo.encrypt = false;
      if (esp_now_is_peer_exist(item.mac)) esp_now_del_peer(item.mac);
      if (esp_now_add_peer(&peerInfo) == ESP_OK) {
        bedlightPeerAdded = true;
        Serial.printf("✨ [ESP-NOW] Auto-Paired voi Bedlight MAC: %02X:%02X:%02X:%02X:%02X:%02X\n",
                      item.mac[0], item.mac[1], item.mac[2], item.mac[3], item.mac[4], item.mac[5]);
      }
    }

    lastBedlightPacketMs = millis();
    fftEspNowConsecFails = 0;
    bedlightAutoTargetOn = item.pkt.autoTargetOn;
    bedlightAutoBrightness255 = item.pkt.autoBrightness255;

    bool shouldReply = (item.pkt.cmdType != CMD_SYNC_HEARTBEAT);

    switch (item.pkt.cmdType) {
      case CMD_SYNC_HEARTBEAT:
        break;

      case CMD_SET_POWER_MODE:
        portENTER_CRITICAL(&fftStateMux);
        currentPowerMode = (item.pkt.powerMode <= PWR_AUTO_SYNC) ? item.pkt.powerMode : PWR_AUTO_SYNC;
        if (currentPowerMode == PWR_FORCE_ON) isScreenOffByGesture = false;
        else if (currentPowerMode == PWR_OFF) isScreenOffByGesture = true;
        markFftNvsDirty();
        portEXIT_CRITICAL(&fftStateMux);
        Serial.printf("[ESP-NOW] Cmd: Set PowerMode = %d\n", currentPowerMode);
        break;

      case CMD_SET_BRIGHTNESS:
        portENTER_CRITICAL(&fftStateMux);
        currentLogicBrightness = constrain((int)item.pkt.manualBrightness255, 10, 255);
        currentPowerMode = PWR_FORCE_ON;
        isScreenOffByGesture = false;
        markFftNvsDirty();
        portEXIT_CRITICAL(&fftStateMux);
        Serial.printf("[ESP-NOW] Cmd: Set Brightness = %d\n", currentLogicBrightness);
        break;

      case CMD_SET_SPEED:
        portENTER_CRITICAL(&fftStateMux);
        currentSpeedPercent = constrain((int)item.pkt.speedPercent, 10, 200);
        speedFactor = currentSpeedPercent / 100.0f;
        markFftNvsDirty();
        portEXIT_CRITICAL(&fftStateMux);
        Serial.printf("[ESP-NOW] Cmd: Set Speed = %d%% (factor: %.2f)\n", currentSpeedPercent, speedFactor);
        break;

      case CMD_SET_THEME:
        portENTER_CRITICAL(&fftStateMux);
        standbyTheme = constrain((int)item.pkt.themeIndex, 0, FFT_THEME_COUNT - 1);
        if (currentPowerMode == PWR_OFF) {
          currentPowerMode = PWR_FORCE_ON;
          isScreenOffByGesture = false;
        }
        markFftNvsDirty();
        portEXIT_CRITICAL(&fftStateMux);
        Serial.printf("[ESP-NOW] Cmd: Set Theme = %d (PowerMode=%d)\n", standbyTheme, currentPowerMode);
        break;

      case CMD_STEP_THEME:
        portENTER_CRITICAL(&fftStateMux);
        standbyTheme = (standbyTheme + item.pkt.themeIndex + FFT_THEME_COUNT) % FFT_THEME_COUNT;
        if (currentPowerMode == PWR_OFF) {
          currentPowerMode = PWR_FORCE_ON;
          isScreenOffByGesture = false;
        }
        markFftNvsDirty();
        portEXIT_CRITICAL(&fftStateMux);
        Serial.printf("[ESP-NOW] Cmd: Step Theme (%+d) -> %d (PowerMode=%d)\n", item.pkt.themeIndex, standbyTheme, currentPowerMode);
        break;

      case CMD_SCD40_FRC:
        lastScd40FrcStatus = 1;
        pendingScd40Frc = true;
        shouldReply = false;
        Serial.println("[ESP-NOW] Cmd: SCD40 Forced Recalibration (400 ppm)");
        break;

      case CMD_SCD40_REINIT:
        pendingScd40Reinit = true;
        shouldReply = false;
        Serial.println("[ESP-NOW] Cmd: SCD40 Reinit");
        break;

      case CMD_SCD40_SELFTEST:
        lastScd40SelfTestStatus = 1;
        pendingScd40SelfTest = true;
        shouldReply = false;
        Serial.println("[ESP-NOW] Cmd: SCD40 Self-Test");
        break;

      case CMD_REBOOT_FFT: {
        if (isOtaUpdating) {
          shouldReply = false;
          Serial.println("[ESP-NOW] Bo qua CMD_REBOOT_FFT vi dang OTA!");
          break;
        }
        Serial.println("[ESP-NOW] Cmd: Reboot ESP32-S3 FFT!");
        bool needSave = false;
        portENTER_CRITICAL(&fftStateMux);
        needSave = fftNvsDirty;
        fftNvsDirty = false;
        portEXIT_CRITICAL(&fftStateMux);
        if (needSave) saveFftStateToNVS();
        matrix.fillScreen(0);
        matrix.setBrightness(0);
        matrix.show();
        delay(120);
        ESP.restart();
        break;
      }
    }

    if (shouldReply) fftTelemetryImmediate = true;
  }
}

bool constantTimeFftStrEq(const char* a, const char* b) {
  if (!a || !b) return false;
  size_t la = strlen(a), lb = strlen(b);
  size_t maxLen = (la > lb) ? la : lb;
  uint8_t diff = (uint8_t)(la ^ lb);
  for (size_t i = 0; i < maxLen; i++) {
    uint8_t ca = (i < la) ? (uint8_t)a[i] : 0;
    uint8_t cb = (i < lb) ? (uint8_t)b[i] : 0;
    diff |= (uint8_t)(ca ^ cb);
  }
  return diff == 0;
}

bool isFftDeviceTokenValid() {
  if (DEVICE_API_TOKEN[0] == '\0') return true;
  if (fftWebServer.hasHeader("X-Device-Token")) {
    String tok = fftWebServer.header("X-Device-Token");
    tok.trim();
    if (constantTimeFftStrEq(tok.c_str(), DEVICE_API_TOKEN)) return true;
  }
  if (fftWebServer.hasArg("token")) {
    String tok = fftWebServer.arg("token");
    tok.trim();
    if (constantTimeFftStrEq(tok.c_str(), DEVICE_API_TOKEN)) return true;
  }
  return false;
}

bool checkFftDeviceAuth() {
  if (isFftDeviceTokenValid()) return true;
  fftWebServer.send(401, "application/json", "{\"ok\":false,\"error\":\"Unauthorized: missing or invalid X-Device-Token\"}");
  return false;
}

void initFftWebServer() {
  const char* collectHdrs[] = {"Content-Length", "X-Device-Token", "Origin"};
  fftWebServer.collectHeaders(collectHdrs, 3);
  fftWebServer.enableCORS(true);

  fftWebServer.on("/api/status", HTTP_GET, []() {
    JsonDocument doc;
    doc["host"] = "ESP32-LED-Dashboard";
    doc["ip"] = WiFi.localIP().toString();
    doc["bootCount"] = fftBootCount;
    doc["resetCode"] = fftResetReason;
    doc["resetReason"] = getFftResetReasonName(fftResetReason);
    doc["uptimeSec"] = (uint32_t)(millis() / 1000UL);
    doc["freeHeapKb"] = (uint32_t)(ESP.getFreeHeap() / 1024UL);
    doc["minFreeHeapKb"] = (uint32_t)(ESP.getMinFreeHeap() / 1024UL);
    doc["chipTemp"] = roundf(temperatureRead() * 10.0f) / 10.0f;
    doc["rssi"] = WiFi.RSSI();
    doc["powerMode"] = (uint8_t)currentPowerMode;
    doc["brightness"] = (uint8_t)currentLogicBrightness;
    doc["hwBrightness"] = fftLastHwBr;
    doc["powerScalePct"] = fftPowerScalePct;
    doc["estCurrentMa"] = fftEstCurrentMa;
    doc["maxLedMa"] = fftMaxLedMa;
    doc["unlockLvl"] = fftUnlockLvl;
    doc["wifiDrops"] = fftWifiDrops.load();
    doc["espNowFails"] = fftEspNowTotalFails.load();
    doc["i2cRecoveries"] = fftI2cRecoveries.load();
    doc["maxFrameMs"] = fftMaxFrameMs;
    doc["speed"] = (uint8_t)currentSpeedPercent;
    doc["theme"] = (int)standbyTheme;
    doc["pajOk"] = (bool)isPajOK;
    doc["bedlightLinked"] = (bool)(lastBedlightPacketMs > 0 && (millis() - lastBedlightPacketMs < 10000));
    doc["tempC"] = (int)currentTemp;
    doc["rainProb"] = (int)rainChance;
    {
      int16_t tX10; uint16_t hX10; uint16_t co2; uint32_t rtcEp; uint32_t lx10; uint8_t flags; uint8_t flags2; int8_t src; char scanCopy[64];
      uint32_t scdAge; uint32_t scdReinits; uint16_t scdRfStreak; uint16_t scdZStreak; uint16_t scdWord;
      portENTER_CRITICAL(&fftEnvMux);
      tX10 = roomTempX10; hX10 = roomHumX10; co2 = roomCo2Ppm; rtcEp = ds3231Epoch; lx10 = roomLuxX10;
      flags = envSensorFlags; flags2 = envSensorFlags2; src = envTempSource;
      strlcpy(scanCopy, fftI2cScanStr, sizeof(scanCopy));
      scdAge = scdLastSampleAgeSec; scdReinits = scdReinitCount;
      scdRfStreak = scdReadyFalseStreak; scdZStreak = scdZeroStreak; scdWord = scdLastReadyWord;
      portEXIT_CRITICAL(&fftEnvMux);
      doc["roomValid"] = (tX10 != -32768 || co2 > 0 || (flags2 & ENV_FLAG2_VEML_OK));
      doc["roomTemp"] = (tX10 != -32768) ? (tX10 / 10.0f) : 0.0f;
      doc["roomHum"] = (hX10 != 0xFFFF) ? (hX10 / 10.0f) : 0.0f;
      doc["co2Ppm"] = co2;
      bool vOk = (bool)(flags2 & ENV_FLAG2_VEML_OK) && (lx10 != ROOM_LUX_INVALID);
      doc["vemlOk"] = (bool)(flags2 & ENV_FLAG2_VEML_OK);
      if (vOk) doc["roomLux"] = lx10 / 10.0f;
      else doc["roomLux"] = nullptr;
      doc["shtOk"] = (bool)(flags & ENV_FLAG_SHT45_OK);
      doc["scdOk"] = (bool)(flags & ENV_FLAG_SCD40_OK);
      doc["scdStale"] = (bool)(flags & ENV_FLAG_SCD40_STALE);
      doc["scdZero"] = (bool)(flags & ENV_FLAG_SCD40_ZERO);
      doc["scdFail"] = (bool)(flags & ENV_FLAG_SCD40_ST_FAIL);
      doc["scdAgeSec"] = scdAge;
      doc["scdReinitCnt"] = scdReinits;
      doc["scdReadyFalse"] = scdRfStreak;
      doc["scdZeroCnt"] = scdZStreak;
      doc["scdReadyWord"] = scdWord;
      doc["scdSelfTestStatus"] = (int)lastScd40SelfTestStatus;
      doc["scdSelfTestCode"] = (int)lastScd40SelfTestCode;
      doc["rtcOk"] = (bool)(flags & ENV_FLAG_DS3231_OK);
      doc["rtcValid"] = (bool)(flags & ENV_FLAG_RTC_VALID);
      doc["rtcEpoch"] = rtcEp;
      doc["tempSource"] = src;
      doc["i2cScan"] = scanCopy;
      doc["scdFrcStatus"] = (int)lastScd40FrcStatus;
      doc["scdFrcCorr"] = (int)lastScd40FrcCorr;
    }
    if (fftWxMutex && xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
      doc["fftWxMode"] = fftWxMode;
      doc["fftFavCount"] = fftFavLocCount;
      doc["fftWxActiveTag"] = fftWxActiveTag;
      doc["fftWxActiveTemp"] = (int)fftWxActiveTemp;
      doc["fftWxActiveRain"] = (int)fftWxActiveRain;
      xSemaphoreGive(fftWxMutex);
    }
    String out;
    serializeJson(doc, out);
    fftWebServer.send(200, "application/json", out);
  });

  fftWebServer.on("/api/weather/refresh", HTTP_POST, []() {
    if (!checkFftDeviceAuth()) return;
    fftFavForceRefresh = true;
    fftWebServer.send(200, "application/json", "{\"ok\":true}");
  });

  fftWebServer.on("/api/scd40/calibrate", HTTP_POST, []() {
    if (!checkFftDeviceAuth()) return;
    lastScd40FrcStatus = 1;
    pendingScd40Frc = true;
    fftWebServer.send(200, "application/json", "{\"ok\":true}");
  });

  fftWebServer.on("/api/scd40/reinit", HTTP_POST, []() {
    if (!checkFftDeviceAuth()) return;
    pendingScd40Reinit = true;
    fftWebServer.send(200, "application/json", "{\"ok\":true}");
  });

  fftWebServer.on("/api/scd40/selftest", HTTP_POST, []() {
    if (!checkFftDeviceAuth()) return;
    lastScd40SelfTestStatus = 1;
    pendingScd40SelfTest = true;
    fftWebServer.send(200, "application/json", "{\"ok\":true}");
  });

  fftWebServer.on("/api/ota/firmware", HTTP_POST, []() {
    if (fftWebOtaAuthFail || (!fftWebOtaOk && !isFftDeviceTokenValid())) {
      fftWebServer.send(401, "application/json", "{\"ok\":false,\"error\":\"Unauthorized\"}");
      return;
    }
    if (fftWebOtaOk) {
      fftWebServer.send(200, "application/json", "{\"ok\":true,\"msg\":\"OTA OK! Rebooting...\"}");
    } else {
      JsonDocument errDoc;
      errDoc["ok"] = false;
      errDoc["error"] = fftWebOtaErr.length() ? fftWebOtaErr : String("OTA failed");
      String out;
      serializeJson(errDoc, out);
      fftWebServer.send(400, "application/json", out);
    }
    if (fftWebOtaRebootPending) {
      delay(350);
      ESP.restart();
    }
  }, []() {
    HTTPUpload& upload = fftWebServer.upload();
    if (upload.status == UPLOAD_FILE_START) {
      fftWebOtaOk = false;
      fftWebOtaErr = "";
      fftWebOtaRebootPending = false;
      fftWebOtaAuthFail = !isFftDeviceTokenValid();
      if (fftWebOtaAuthFail) {
        fftWebOtaErr = "Unauthorized";
        return;
      }
      String fn = upload.filename;
      fn.toLowerCase();
      if (!fn.endsWith(".bin")) {
        fftWebOtaErr = "Only .bin firmware files are allowed";
        return;
      }
      isOtaUpdating = true;
      WiFi.setSleep(false);
      matrix.setBrightness(20);
      matrix.fillScreen(0);
      matrix.setCursor(1, 0);
      matrix.setTextColor(matrix.Color(0, 220, 255));
      matrix.print("OTA..");
      matrix.show();
      if (!Update.begin(UPDATE_SIZE_UNKNOWN)) {
        fftWebOtaErr = Update.errorString();
        isOtaUpdating = false;
        wasMatrixOff = false;
      }
    } else if (upload.status == UPLOAD_FILE_WRITE) {
      if (fftWebOtaErr.length() == 0 && isOtaUpdating) {
        if (Update.write(upload.buf, upload.currentSize) != upload.currentSize) {
          fftWebOtaErr = Update.errorString();
          Update.abort();
          isOtaUpdating = false;
          wasMatrixOff = false;
        }
      }
    } else if (upload.status == UPLOAD_FILE_END) {
      if (fftWebOtaErr.length() == 0 && isOtaUpdating) {
        if (Update.end(true)) {
          fftWebOtaOk = true;
          fftWebOtaRebootPending = true;
        } else {
          fftWebOtaErr = Update.errorString();
          Update.abort();
        }
      } else if (isOtaUpdating) {
        Update.abort();
      }
      if (!fftWebOtaOk) {
        isOtaUpdating = false;
        wasMatrixOff = false;
      }
    } else if (upload.status == UPLOAD_FILE_ABORTED) {
      Update.abort();
      fftWebOtaErr = "Upload aborted";
      isOtaUpdating = false;
      wasMatrixOff = false;
    }
  });

  fftWebServer.onNotFound([]() {
    if (fftWebServer.method() == HTTP_OPTIONS) {
      fftWebServer.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      fftWebServer.sendHeader("Access-Control-Allow-Headers", "Content-Type, X-Device-Token");
      fftWebServer.sendHeader("Access-Control-Max-Age", "600");
      fftWebServer.send(204);
      return;
    }
    fftWebServer.send(404, "text/plain", "Not found");
  });

  MDNS.addService("http", "tcp", 80);
  fftWebServer.begin();
}

void setup() {
  Serial.begin(115200);
  randomSeed(esp_random());
  fftResetReason = (uint8_t)esp_reset_reason();
  f1TextMutex = xSemaphoreCreateMutex();
  fftWxMutex = xSemaphoreCreateMutex();
  loadFftStateFromNVS();
  Serial.printf("[BOOT] Reset reason: %u (%s)\n", fftResetReason, getFftResetReasonName(fftResetReason));

  matrix.begin();
  matrix.setRotation(2);
  matrix.setTextWrap(false);
  matrix.setBrightness(30);
  matrix.fillScreen(0);

  matrix.setCursor(0, 0);
  matrix.setTextColor(matrix.Color(0, 255, 255));
  matrix.print("WiFi");
  matrix.show();

  if (strlen(FFT_LAN_IP) > 0) {
    local_IP.fromString(FFT_LAN_IP);
  }
  if (!WiFi.config(local_IP, gateway, subnet, primaryDNS, secondaryDNS)) {
    Serial.println("❌ Static IP Failed!");
  }
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  esp_wifi_set_ps(WIFI_PS_NONE);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  WiFi.begin(ssid, password);

  unsigned long wifiStart = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - wifiStart < 8000)) {
    delay(250);
  }
  if (WiFi.status() == WL_CONNECTED) {
    prevWifiConnected = true;
    saveFftWifiChannelIfChanged((uint8_t)WiFi.channel());
    Serial.print("ESP32 IP: "); Serial.println(WiFi.localIP());
    configTime(gmtOffset_sec, daylightOffset_sec, ntpServer, "time.nist.gov");
    ntpConfigured = true;
  } else {
    Serial.println("⚠️ WiFi timeout at boot -> Running offline + ESP-NOW mode");
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false);
    if (fftSavedWifiChannel >= 1 && fftSavedWifiChannel <= 13) {
      esp_wifi_set_channel(fftSavedWifiChannel, WIFI_SECOND_CHAN_NONE);
    }
  }

  // Khởi tạo ESP-NOW song song WiFi
  if (esp_now_init() == ESP_OK) {
    Serial.println("✅ [ESP-NOW] Khoi tao thanh cong!");
    esp_now_register_recv_cb(onEspNowDataRecv);
    esp_now_register_send_cb(onFftEspNowSend);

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
  matrix.setTextColor(WiFi.status() == WL_CONNECTED ? matrix.Color(0, 255, 0) : matrix.Color(255, 180, 0));
  matrix.print(WiFi.status() == WL_CONNECTED ? "OK!" : "NOW");
  matrix.show();
  delay(600);

  udp.begin(localPort);
  static int fftOtaLastW = -1;
  ArduinoOTA.setHostname("ESP32-LED-Dashboard");
  if (strlen(OTA_PASSWORD) > 0) {
    ArduinoOTA.setPassword(OTA_PASSWORD);
  }
  ArduinoOTA.onStart([]() {
    isOtaUpdating = true;
    fftOtaLastW = -1;
    WiFi.setSleep(false);
    matrix.setBrightness(20);
    matrix.fillScreen(0);
    matrix.setCursor(1, 0);
    matrix.setTextColor(matrix.Color(0, 220, 255));
    matrix.print("OTA..");
    matrix.show();
  });
  ArduinoOTA.onProgress([](unsigned int progress, unsigned int total) {
    if (total == 0) return;
    int w = (int)((progress * 32ULL) / total);
    if (w != fftOtaLastW) {
      fftOtaLastW = w;
      matrix.fillRect(0, 12, 32, 4, matrix.Color(15, 25, 40));
      if (w > 0) matrix.fillRect(0, 12, min(32, w), 4, matrix.Color(0, 255, 120));
      matrix.show();
    }
  });
  ArduinoOTA.onEnd([]() {
    isOtaUpdating = false;
    matrix.fillScreen(0);
    matrix.setCursor(2, 4);
    matrix.setTextColor(matrix.Color(0, 255, 0));
    matrix.print("DONE!");
    matrix.show();
  });
  ArduinoOTA.onError([](ota_error_t error) {
    (void)error;
    isOtaUpdating = false;
    wasMatrixOff = false;
  });
  ArduinoOTA.begin();
  initFftWebServer();

  // KHỞI TẠO CÁC TASK CHẠY NGẦM TRÊN CORE 0
  xTaskCreatePinnedToCore(f1FetchTask, "F1FetchTask", 12288, NULL, 1, NULL, 0);
  xTaskCreatePinnedToCore(gestureTask, "GestureTask", 6144, NULL, 1, NULL, 0);

  sendTelemetryPacket();
  sendHealthPacket();
  sendEnvPacket();
}

void loop() {
  ArduinoOTA.handle();
  fftWebServer.handleClient();
  if (isOtaUpdating) {
    delay(5);
    return;
  }

  unsigned long now = millis();

  // Theo dõi sự kiện mất/có lại Wi-Fi & tự reconnect + đồng bộ NTP nếu mất lúc boot
  static bool wifiReconnecting = false;
  static unsigned long wifiReconnectStartMs = 0;
  bool wifiNow = (WiFi.status() == WL_CONNECTED);
  if (wifiNow) {
    if (wifiReconnecting || !prevWifiConnected) {
      WiFi.setAutoReconnect(true);
      wifiReconnecting = false;
    }
    if (!ntpConfigured) {
      configTime(gmtOffset_sec, daylightOffset_sec, ntpServer, "time.nist.gov");
      ntpConfigured = true;
    }
    static uint8_t lastFftWifiCh = 0;
    uint8_t curCh = (uint8_t)WiFi.channel();
    if (curCh >= 1 && curCh <= 13 && curCh != lastFftWifiCh) {
      lastFftWifiCh = curCh;
      saveFftWifiChannelIfChanged(curCh);
      readdBedlightPeer();
      fftEspNowConsecFails = 0;
      fftTelemetryImmediate = true;
    }
    if (!prevWifiConnected) {
      fftTelemetryImmediate = true;
    }
    static unsigned long lastNtpToRtcRequestMs = 0;
    if (sntp_get_sync_status() == SNTP_SYNC_STATUS_COMPLETED &&
        (lastNtpToRtcRequestMs == 0 || (now - lastNtpToRtcRequestMs >= 12UL * 3600UL * 1000UL))) {
      uint32_t sysNow = (uint32_t)time(nullptr);
      if (sysNow >= 1700000000UL) {
        lastNtpToRtcRequestMs = now;
        portENTER_CRITICAL(&fftEnvMux);
        pendingRtcSyncEpoch = sysNow;
        pendingRtcSyncAtMs = now;
        portEXIT_CRITICAL(&fftEnvMux);
      }
    }
  }
  if (prevWifiConnected && !wifiNow) {
    fftWifiDrops++;
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false);
    if (fftSavedWifiChannel >= 1 && fftSavedWifiChannel <= 13) {
      esp_wifi_set_channel(fftSavedWifiChannel, WIFI_SECOND_CHAN_NONE);
    }
  }
  prevWifiConnected = wifiNow;
  if (!wifiNow) {
    if (wifiReconnecting && (now - wifiReconnectStartMs >= 8000UL)) {
      wifiReconnecting = false;
      WiFi.setAutoReconnect(false);
      WiFi.disconnect(false);
      if (fftSavedWifiChannel >= 1 && fftSavedWifiChannel <= 13) {
        esp_wifi_set_channel(fftSavedWifiChannel, WIFI_SECOND_CHAN_NONE);
      }
    } else if (!wifiReconnecting && (now - lastWifiReconnectMs >= 60000UL)) {
      lastWifiReconnectMs = now;
      wifiReconnectStartMs = now;
      wifiReconnecting = true;
      WiFi.reconnect();
    }
  }

  // Xử lý toàn bộ gói ESP-NOW nhận được trên Core 1 (thread-safe)
  processPendingEspNow();

  // Lưu cấu hình FFT xuống Flash NVS (debounced 2s sau thao tác cuối)
  bool doSaveNvs = false;
  unsigned long nvsNow = millis();
  portENTER_CRITICAL(&fftNvsMux);
  bool dirtySnap = fftNvsDirty;
  unsigned long dirtyAtSnap = fftNvsDirtyAtMs;
  if (dirtySnap && ((int32_t)(nvsNow - dirtyAtSnap) >= 2000)) {
    fftNvsDirty = false;
    doSaveNvs = true;
  }
  portEXIT_CRITICAL(&fftNvsMux);
  if (doSaveNvs) {
    saveFftStateToNVS();
  }

  // 1. Xả hết hàng đợi UDP Audio FFT để luôn lấy frame mới nhất (chống trễ nhịp)
  bool newAudioFrame = false;
  int packetSize = 0;
  int drained = 0;
  while (drained < 8 && (packetSize = udp.parsePacket()) > 0) {
    drained++;
    if (packetSize >= (int)(SAMPLES * sizeof(float))) {
      udp.read((char*)vReal, SAMPLES * sizeof(float));
      int extraBytes = packetSize - (int)(SAMPLES * sizeof(float));
      if (extraBytes > 0 && extraBytes < 256) {
        char buf[256];
        int readLen = udp.read(buf, extraBytes);
        if (readLen >= 0) {
          buf[readLen] = '\0';
          currentTrack = String(buf);
        }
      } else {
        if (extraBytes == 0) currentTrack = "";
        while (udp.available() > 0) udp.read();
      }

      float maxAmp = 0.0f;
      for (int i = 0; i < SAMPLES; i++) {
        float v = vReal[i];
        if (isfinite(v)) {
          float amp = fabsf(v);
          if (amp > maxAmp) maxAmp = amp;
        }
      }
      if (maxAmp > 0.003f) {
        newAudioFrame = true;
        hasAudioSignal = true;
        lastAudioTime = millis();
      }
    } else {
      while (udp.available() > 0) udp.read();
    }
  }

  if (hasAudioSignal && (millis() - lastAudioTime <= IDLE_TIMEOUT_MS)) {
    currentState = STATE_VISUALIZER;
    if (newAudioFrame) processAudioFFT();
  } else {
    hasAudioSignal = false;
    currentState = STATE_STANDBY;
  }

  // 2. Gửi gói Telemetry (500ms) & gói Health (2000ms)
  now = millis();
  if (fftTelemetryImmediate || (now - lastTelemetrySendMs >= 500)) {
    fftTelemetryImmediate = false;
    lastTelemetrySendMs = now;
    sendTelemetryPacket();
  }
  if (now - lastHealthSendMs >= 2000) {
    lastHealthSendMs = now;
    sendHealthPacket();
  }
  unsigned long envPeriodicMs = (envSensorFlags2 & ENV_FLAG2_VEML_OK) ? 1000UL : 2000UL;
  if ((fftEnvImmediate && (now - lastEnvSendMs >= 300)) || (now - lastEnvSendMs >= envPeriodicMs)) {
    fftEnvImmediate = false;
    lastEnvSendMs = now;
    sendEnvPacket();
  }

  // 3. Render hiệu ứng hiển thị + đo thời gian frame
  if (now - lastRenderTime >= FRAME_INTERVAL) {
    lastRenderTime = now;
    unsigned long frameT0 = millis();
    uint8_t currentHwBr = checkAutoBrightness(true);

    if (currentHwBr == 0) {
      if (!wasMatrixOff) {
        matrix.fillScreen(0);
        matrix.show();
        wasMatrixOff = true;
      }
      fftEstCurrentMa = 100;
      fftPowerScalePct = 100;
    } else {
      wasMatrixOff = false;
      if (currentState == STATE_VISUALIZER) renderVisualizerFrame();
      else renderStandbyThemeManager();

      unsigned long fMs = millis() - frameT0;
      if (fMs > fftMaxFrameMs && fMs < 60000) fftMaxFrameMs = (uint16_t)fMs;
    }
  }
}
