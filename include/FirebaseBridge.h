#ifndef FIREBASE_BRIDGE_H
#define FIREBASE_BRIDGE_H

#include "Config.h"
#include "RadarControl.h"
#include "BackupManager.h"
#include "WebDashboard.h"

// =============================================================================
// --- FIREBASE REALTIME DB CLOUD BRIDGE (CHẠY TRỰC TIẾP TRÊN ESP32-S3) ---
// Tách biệt hoàn toàn: Core 0 chỉ chạy mạng HTTPS; Core 1 build JSON & đọc SD/IR
// =============================================================================
inline SemaphoreHandle_t fbMutex = nullptr;
inline portMUX_TYPE fbQueueMux = portMUX_INITIALIZER_UNLOCKED;

#define FB_CMD_QUEUE_SIZE 12
inline char fbCmdSlots[FB_CMD_QUEUE_SIZE][640];
inline int  fbCmdHead = 0;
inline int  fbCmdTail = 0;

inline int fbJsonInt(JsonVariantConst v, int defVal = 0) {
  if (v.isNull()) return defVal;
  if (v.is<const char*>()) {
    const char* s = v.as<const char*>();
    return (s && s[0] != '\0') ? atoi(s) : defVal;
  }
  return v.as<int>();
}

inline String fbOutStatus   = "";
inline String fbOutWeather  = "";
inline String fbOutIr       = "";
inline String fbOutGifs     = "";
inline uint8_t* fbOutLogsBuf = nullptr;
inline size_t   fbOutLogsLen = 0;
inline String fbOutBackups  = "";
inline String fbOutHealth   = "";
inline String fbOutFavorites = "";
inline String fbInFavorites  = "";

inline bool fbDirtyStatus  = false;
inline bool fbDirtyWeather = false;
inline bool fbDirtyIr      = false;
inline bool fbDirtyGifs    = false;
inline bool fbDirtyLogs    = false;
inline bool fbDirtyBackups = false;
inline bool fbDirtyHealth  = false;
inline bool fbDirtyFavorites = false;
inline bool fbHasInFavorites = false;

inline volatile unsigned long fbForceFastPollUntilMs = 0;

inline bool fbEnqueueCmd(const char* rawJson) {
  if (!rawJson || rawJson[0] != '{') return false;
  bool pushed = false;
  portENTER_CRITICAL(&fbQueueMux);
  int nextHead = (fbCmdHead + 1) % FB_CMD_QUEUE_SIZE;
  if (nextHead != fbCmdTail) {
    strlcpy(fbCmdSlots[fbCmdHead], rawJson, sizeof(fbCmdSlots[0]));
    fbCmdHead = nextHead;
    pushed = true;
  }
  portEXIT_CRITICAL(&fbQueueMux);
  return pushed;
}

inline bool fbDequeueCmd(char* outBuf, size_t bufSize) {
  bool has = false;
  portENTER_CRITICAL(&fbQueueMux);
  if (fbCmdTail != fbCmdHead) {
    strlcpy(outBuf, fbCmdSlots[fbCmdTail], bufSize);
    fbCmdTail = (fbCmdTail + 1) % FB_CMD_QUEUE_SIZE;
    has = true;
  }
  portEXIT_CRITICAL(&fbQueueMux);
  return has;
}

inline void performCloudBackupToPsram(WiFiClientSecure& fbClient, HTTPClient& fbHttp) {
  if (!sdCardMounted || isOtaUpdating || pendingCloudBackupReady || cloudBackupInProgress) {
    cloudBackupRequestNow = false;
    return;
  }

  String isoNow;
  uint32_t epochNow = 0;
  struct tm tiNow;
  if (!formatBackupIsoAndEpoch(isoNow, epochNow, tiNow)) {
    cloudBackupRequestNow = false;
    setCloudBackupStatus("Chờ đồng bộ giờ NTP");
    return;
  }

  cloudBackupInProgress = true;
  cloudBackupRequestNow = false;
  setCloudBackupStatus("Đang tải Cloud vault...");
  firebaseBackupsDirtyFlag = true;

  fbHttp.end();
  fbHttp.setReuse(false);
  fbHttp.setTimeout(15000);

  String slot = getBackupSlotForHour(tiNow.tm_hour);

  auto failBackup = [&](const String& reason) {
    setCloudBackupStatus(reason);
    cloudBackupInProgress = false;
    firebaseBackupsDirtyFlag = true;
    fbHttp.setTimeout(5000);
    fbHttp.setReuse(true);
    Serial.printf("[SD-BACKUP] %s\n", reason.c_str());
  };

  // 1. Lấy ownerId từ /ee_lab_v2/auth/meta.json
  String ownerId = "";
  String ownerName = "";
  if (!fbHttp.begin(fbClient, String(FIREBASE_INVENTORY_ROOT) + "/auth/meta.json")) {
    failBackup("Lỗi kết nối meta.json");
    return;
  }
  int code = fbHttp.GET();
  if (code == HTTP_CODE_OK) {
    JsonDocument mDoc;
    if (!deserializeJson(mDoc, fbHttp.getString())) {
      ownerId = String(mDoc["ownerId"] | "");
      ownerName = String(mDoc["ownerDisplayName"] | "");
    }
  }
  fbHttp.end();
  ownerId.trim();
  if (ownerId.length() == 0) {
    failBackup("Chưa có tài khoản Chủ kho trên Cloud");
    return;
  }

  // 2. Lấy metadata tài khoản /users/<ownerId>/account.json
  String accountJson = "null";
  if (fbHttp.begin(fbClient, String(FIREBASE_INVENTORY_ROOT) + "/users/" + ownerId + "/account.json")) {
    int c2 = fbHttp.GET();
    if (c2 == HTTP_CODE_OK) {
      String tmp = fbHttp.getString();
      tmp.trim();
      if (tmp.length() > 2 && tmp != "null") accountJson = tmp;
    }
    fbHttp.end();
  }

  // 3. Stream tải /users/<ownerId>/vault.json vào PSRAM
  String vaultUrl = String(FIREBASE_INVENTORY_ROOT) + "/users/" + ownerId + "/vault.json";
  if (!fbHttp.begin(fbClient, vaultUrl)) {
    failBackup("Lỗi mở kết nối vault.json");
    return;
  }
  int vCode = fbHttp.GET();
  if (vCode != HTTP_CODE_OK) {
    fbHttp.end();
    failBackup("Lỗi HTTP vault.json: " + String(vCode));
    return;
  }

  int contentLen = fbHttp.getSize();
  const size_t maxCap = 4194304UL; // Giới hạn an toàn 4 MB trong PSRAM 8MB
  size_t initCap = (contentLen > 0) ? (size_t)contentLen + 4096 : 2621440UL;
  if (initCap > maxCap) initCap = maxCap;

  struct PsramWriteStream : public Stream {
    uint8_t* buf = nullptr;
    size_t cap = 0;
    size_t used = 0;
    size_t maxCap = 4194304UL;
    bool overflow = false;
    uint32_t chunks = 0;

    bool ensure(size_t extra) {
      if (overflow) return false;
      if (used + extra + 8 <= cap) return true;
      size_t step = (extra + 65536UL > 524288UL) ? (extra + 65536UL) : 524288UL;
      size_t newCap = cap + step;
      if (newCap > maxCap) newCap = maxCap;
      if (used + extra + 8 > newCap) {
        overflow = true;
        return false;
      }
      uint8_t* grown = (uint8_t*)ps_realloc(buf, newCap);
      if (!grown) {
        overflow = true;
        return false;
      }
      buf = grown;
      cap = newCap;
      return true;
    }

    size_t write(uint8_t b) override {
      if (!ensure(1)) return 0;
      buf[used++] = b;
      return 1;
    }

    size_t write(const uint8_t* data, size_t len) override {
      if (!data || len == 0) return 0;
      if (!ensure(len)) return 0;
      memcpy(buf + used, data, len);
      used += len;
      if ((++chunks & 0x0F) == 0) vTaskDelay(1);
      return len;
    }

    int available() override { return 0; }
    int read() override { return -1; }
    int peek() override { return -1; }
    void flush() override {}
  };

  PsramWriteStream psStream;
  psStream.maxCap = maxCap;
  psStream.buf = (uint8_t*)ps_malloc(initCap);
  if (!psStream.buf) {
    fbHttp.end();
    failBackup("Không đủ PSRAM để đệm Cloud vault");
    return;
  }
  psStream.cap = initCap;

  JsonDocument hdrDoc;
  hdrDoc["version"] = 3;
  hdrDoc["backupType"] = "sd_cloud_encrypted";
  hdrDoc["slot"] = slot;
  hdrDoc["savedAt"] = isoNow;
  hdrDoc["ownerId"] = ownerId;
  hdrDoc["ownerDisplayName"] = ownerName;
  String hdrPrefix;
  serializeJson(hdrDoc, hdrPrefix);
  // Bỏ dấu '}' cuối để nối trực tiếp "account" & "vault"
  if (hdrPrefix.endsWith("}")) hdrPrefix.remove(hdrPrefix.length() - 1);
  hdrPrefix += ",\"account\":" + accountJson + ",\"vault\":";

  if (hdrPrefix.length() + 16 >= psStream.cap) {
    free(psStream.buf);
    fbHttp.end();
    failBackup("Header vượt kích thước đệm");
    return;
  }
  memcpy(psStream.buf, hdrPrefix.c_str(), hdrPrefix.length());
  psStream.used = hdrPrefix.length();

  // writeToStream() tự động giải mã cả Transfer-Encoding: chunked lẫn Content-Length
  int writtenRes = fbHttp.writeToStream(&psStream);
  fbHttp.end();
  fbHttp.setTimeout(5000);
  fbHttp.setReuse(true);

  uint8_t* buf = psStream.buf;
  size_t used = psStream.used;
  size_t vaultBytes = (used >= hdrPrefix.length()) ? (used - hdrPrefix.length()) : 0;

  while (used > hdrPrefix.length() &&
         (buf[used - 1] == '\n' || buf[used - 1] == '\r' || buf[used - 1] == ' ' || buf[used - 1] == '\t')) {
    used--;
  }
  bool jsonLooksComplete = (used > hdrPrefix.length() + 10) && (buf[used - 1] == '}');

  if (psStream.overflow || writtenRes < 20 || vaultBytes < 20 || (contentLen > 0 && (int)vaultBytes < contentLen) || !jsonLooksComplete) {
    free(buf);
    failBackup(psStream.overflow ? "Vault > 4MB" : "Tải vault bị gián đoạn");
    return;
  }

  buf[used++] = '}';
  buf[used] = 0;

  if (!backupHandoffMutex) {
    pendingCloudBackupBuf = buf;
    pendingCloudBackupLen = used;
    pendingCloudBackupSlot = slot;
    pendingCloudBackupIso = isoNow;
    pendingCloudBackupEpoch = epochNow;
    pendingCloudBackupReady = true;
  } else if (xSemaphoreTake(backupHandoffMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    pendingCloudBackupBuf = buf;
    pendingCloudBackupLen = used;
    pendingCloudBackupSlot = slot;
    pendingCloudBackupIso = isoNow;
    pendingCloudBackupEpoch = epochNow;
    pendingCloudBackupReady = true;
    xSemaphoreGive(backupHandoffMutex);
  } else {
    free(buf);
    failBackup("Hệ thống đang bận");
    return;
  }

  Serial.printf("[SD-BACKUP] Da tai xong Cloud vault (%u bytes) -> Cho Core 1 ghi SD...\n", (unsigned int)used);
}

inline void firebaseBridgeTask(void* pvParameters) {
  (void)pvParameters;
  WiFiClientSecure fbClient;
  fbClient.setInsecure();
  fbClient.setTimeout(5);

  HTTPClient fbHttp;
  fbHttp.setReuse(true);
  fbHttp.setTimeout(5000);

  String recentCmdIds[8];
  int recentCmdPos = 0;
  auto seenCmdId = [&](const String& id) -> bool {
    if (id.length() == 0) return false;
    for (int i = 0; i < 8; i++) {
      if (recentCmdIds[i] == id) return true;
    }
    return false;
  };
  auto rememberCmdId = [&](const String& id) {
    if (id.length() == 0) return;
    recentCmdIds[recentCmdPos] = id;
    recentCmdPos = (recentCmdPos + 1) % 8;
  };

  unsigned long lastCmdPollMs = 0;
  unsigned long lastLegacyCmdPollMs = 0;
  unsigned long lastStatusPushMs = 0;
  unsigned long lastHealthPushMs = 0;
  unsigned long lastFavPullMs = 0;
  unsigned long lastPutFailMs = 0;
  String lastPulledFavPayload = "";

  // Chờ kết nối WiFi ổn định lúc boot
  vTaskDelay(pdMS_TO_TICKS(2500));

  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(80));
    if (isOtaUpdating || WiFi.status() != WL_CONNECTED) {
      vTaskDelay(pdMS_TO_TICKS(500));
      continue;
    }

    unsigned long now = millis();
    bool fastWindow = (fbForceFastPollUntilMs != 0 && (int32_t)(fbForceFastPollUntilMs - now) > 0);
    if (!fastWindow) fbForceFastPollUntilMs = 0;
    unsigned long pollInterval = fastWindow ? 450UL : 1400UL;

    // 1. Poll lệnh điều khiển từ Firebase: GET /cmd.json
    if (now - lastCmdPollMs >= pollInterval) {
      lastCmdPollMs = now;
      // 1A. Hàng đợi push /cmds.json (không ghi đè nhau khi kéo slider hoặc bấm liên tiếp)
      String cmdsUrl = String(FIREBASE_RTDB_BASE) + "/cmds.json";
      if (fbHttp.begin(fbClient, cmdsUrl)) {
        int code = fbHttp.GET();
        if (code == HTTP_CODE_OK) {
          String payload = fbHttp.getString();
          payload.trim();
          fbHttp.end();
          if (payload.length() > 2 && payload != "null" && payload[0] == '{') {
            JsonDocument cmdsDoc;
            if (!deserializeJson(cmdsDoc, payload) && cmdsDoc.is<JsonObject>()) {
              for (JsonPair kv : cmdsDoc.as<JsonObject>()) {
                String kName = kv.key().c_str();
                bool deleteKey = true;
                if (kv.value().is<JsonObject>()) {
                  String itemJson;
                  serializeJson(kv.value(), itemJson);
                  JsonObject itemObj = kv.value().as<JsonObject>();
                  String idStr = String(itemObj["id"] | "");
                  if (!seenCmdId(idStr)) {
                    if (!fbEnqueueCmd(itemJson.c_str())) {
                      deleteKey = false;
                      Serial.println("[FIREBASE] Queue full, deferring remaining /cmds");
                      break;
                    }
                    rememberCmdId(idStr);
                    unsigned long fastUntil = millis() + 20000UL;
                    fbForceFastPollUntilMs = (fastUntil == 0) ? 1UL : fastUntil;
                    Serial.printf("[FIREBASE] Queue cmd op=%s (key=%s)\n",
                                  (const char*)(itemObj["op"] | "?"), kName.c_str());
                  }
                }
                if (deleteKey) {
                  // Chỉ xóa đúng key đã đọc để không làm rơi lệnh vừa POST sau đó
                  String delUrl = String(FIREBASE_RTDB_BASE) + "/cmds/" + kName + ".json";
                  if (fbHttp.begin(fbClient, delUrl)) {
                    fbHttp.sendRequest("DELETE");
                    fbHttp.end();
                  }
                }
              }
            }
          }
        } else {
          if (code != HTTP_CODE_NOT_FOUND) bedFbFails++;
          fbHttp.end();
        }
      } else {
        bedFbFails++;
      }

      // 1B. Tương thích ngược với /cmd.json đơn lẻ (giãn 12s để giảm nửa số request HTTPS)
      if (now - lastLegacyCmdPollMs >= 12000UL) {
        lastLegacyCmdPollMs = now;
        String cmdUrl = String(FIREBASE_RTDB_BASE) + "/cmd.json";
        if (fbHttp.begin(fbClient, cmdUrl)) {
          int code = fbHttp.GET();
          if (code == HTTP_CODE_OK) {
            String payload = fbHttp.getString();
            payload.trim();
            if (payload.length() > 2 && payload != "null" && payload[0] == '{') {
              fbHttp.end();
              bool deleteLegacy = true;
              JsonDocument cmdDoc;
              if (!deserializeJson(cmdDoc, payload)) {
                String idStr = String(cmdDoc["id"] | "");
                if (!seenCmdId(idStr)) {
                  if (fbEnqueueCmd(payload.c_str())) {
                    rememberCmdId(idStr);
                    unsigned long fastUntil = millis() + 20000UL;
                    fbForceFastPollUntilMs = (fastUntil == 0) ? 1UL : fastUntil;
                    Serial.printf("[FIREBASE] Nhan lenh op=%s (id=%s)\n",
                                  (const char*)(cmdDoc["op"] | "?"), idStr.c_str());
                  } else {
                    deleteLegacy = false;
                  }
                }
              }
              if (deleteLegacy && fbHttp.begin(fbClient, cmdUrl)) {
                fbHttp.sendRequest("DELETE");
                fbHttp.end();
              }
            } else {
              fbHttp.end();
            }
          } else {
            if (code != HTTP_CODE_NOT_FOUND) bedFbFails++;
            fbHttp.end();
          }
        } else {
          bedFbFails++;
        }
      }
    }

    // 1C. Đồng bộ danh sách Vị trí ưa thích từ Firebase (/favorites.json)
    if (firebaseFavoritesPullNow || (now - lastFavPullMs >= 60000UL)) {
      bool wasForced = firebaseFavoritesPullNow;
      firebaseFavoritesPullNow = false;
      lastFavPullMs = now;
      String favUrl = String(FIREBASE_RTDB_BASE) + "/favorites.json";
      if (fbHttp.begin(fbClient, favUrl)) {
        int code = fbHttp.GET();
        if (code == HTTP_CODE_OK) {
          String payload = fbHttp.getString();
          payload.trim();
          fbHttp.end();
          if (payload.length() > 2 && payload != "null" && (payload[0] == '{' || payload[0] == '[')) {
            if (wasForced || payload != lastPulledFavPayload) {
              if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
                lastPulledFavPayload = payload;
                fbInFavorites = payload;
                fbHasInFavorites = true;
                xSemaphoreGive(fbMutex);
              }
            }
          }
        } else {
          if (code != HTTP_CODE_NOT_FOUND) bedFbFails++;
          fbHttp.end();
        }
      } else {
        bedFbFails++;
      }
    }

    // 2. Lấy các gói JSON cần đẩy lên Firebase do Core 1 chuẩn bị
    String pStatus, pWeather, pIr, pGifs, pBackups, pHealth, pFavorites;
    uint8_t* pLogsBuf = nullptr;
    size_t   pLogsLen = 0;
    bool pushStatus = false, pushWeather = false, pushIr = false, pushGifs = false, pushLogs = false, pushBackups = false, pushHealth = false, pushFavorites = false;
    bool canPushDirty = (lastPutFailMs == 0 || (uint32_t)(now - lastPutFailMs) >= 8000UL);

    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      if (fbOutStatus.length() > 0 && (fbDirtyStatus || (now - lastStatusPushMs >= 10000UL))) {
        pStatus = fbOutStatus;
        fbDirtyStatus = false;
        pushStatus = true;
      }
      if (canPushDirty && fbDirtyWeather && fbOutWeather.length() > 0) {
        pWeather = fbOutWeather;
        fbDirtyWeather = false;
        pushWeather = true;
      }
      if (canPushDirty && fbDirtyIr && fbOutIr.length() > 0) {
        pIr = fbOutIr;
        fbDirtyIr = false;
        pushIr = true;
      }
      if (canPushDirty && fbDirtyGifs && fbOutGifs.length() > 0) {
        pGifs = fbOutGifs;
        fbDirtyGifs = false;
        pushGifs = true;
      }
      if (canPushDirty && fbDirtyLogs && fbOutLogsBuf != nullptr && fbOutLogsLen > 0) {
        pLogsBuf = fbOutLogsBuf;
        pLogsLen = fbOutLogsLen;
        fbOutLogsBuf = nullptr;
        fbOutLogsLen = 0;
        fbDirtyLogs = false;
        pushLogs = true;
      }
      if (canPushDirty && fbDirtyBackups && fbOutBackups.length() > 0) {
        pBackups = fbOutBackups;
        fbDirtyBackups = false;
        pushBackups = true;
      }
      if (fbOutHealth.length() > 0 && (fbDirtyHealth || (now - lastHealthPushMs >= 10000UL))) {
        pHealth = fbOutHealth;
        fbDirtyHealth = false;
        pushHealth = true;
      }
      if (canPushDirty && fbDirtyFavorites && fbOutFavorites.length() > 0) {
        pFavorites = fbOutFavorites;
        fbDirtyFavorites = false;
        pushFavorites = true;
      }
      xSemaphoreGive(fbMutex);
    }

    auto putJsonBuf = [&](const char* suffix, uint8_t* data, size_t len) -> bool {
      if (!data || len == 0) { bedFbFails++; return false; }
      String url = String(FIREBASE_RTDB_BASE) + suffix;
      if (!fbHttp.begin(fbClient, url)) { bedFbFails++; return false; }
      bool longPayload = (len > 20000);
      if (longPayload) fbHttp.setTimeout(15000);
      fbHttp.addHeader("Content-Type", "application/json");
      int c = fbHttp.PUT(data, len);
      fbHttp.end();
      if (longPayload) fbHttp.setTimeout(5000);
      bool ok = (c >= 200 && c < 300);
      if (!ok) bedFbFails++;
      return ok;
    };
    auto putJson = [&](const char* suffix, const String& body) -> bool {
      return putJsonBuf(suffix, (uint8_t*)body.c_str(), body.length());
    };

    bool failWeather = false, failIr = false, failGifs = false, failLogs = false, failBackups = false, failFavorites = false;
    if (pushStatus) {
      if (putJson("/status.json", pStatus)) {
        lastStatusPushMs = millis();
      } else {
        lastPutFailMs = millis();
      }
    }
    if (pushWeather && !putJson("/weather.json", pWeather)) failWeather = true;
    if (pushIr      && !putJson("/ir.json", pIr))           failIr = true;
    if (pushGifs    && !putJson("/gifs.json", pGifs))       failGifs = true;
    if (pushLogs) {
      if (putJsonBuf("/logs.json", pLogsBuf, pLogsLen)) {
        free(pLogsBuf);
        pLogsBuf = nullptr;
      } else {
        failLogs = true;
      }
    }
    if (pushBackups && !putJson("/backups.json", pBackups)) failBackups = true;
    if (pushHealth) {
      if (putJson("/health.json", pHealth)) {
        lastHealthPushMs = millis();
      } else {
        lastPutFailMs = millis();
      }
    }
    if (pushFavorites) {
      if (putJson("/favorites.json", pFavorites)) {
        lastPulledFavPayload = pFavorites;
      } else {
        failFavorites = true;
      }
    }
    if (failWeather || failIr || failGifs || failLogs || failBackups || failFavorites) {
      lastPutFailMs = millis();
      if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
        if (failWeather)   fbDirtyWeather = true;
        if (failIr)        fbDirtyIr = true;
        if (failGifs)      fbDirtyGifs = true;
        if (failLogs && pLogsBuf) {
          if (fbOutLogsBuf == nullptr) {
            fbOutLogsBuf = pLogsBuf;
            fbOutLogsLen = pLogsLen;
            fbDirtyLogs = true;
            pLogsBuf = nullptr;
          }
        }
        if (failBackups)   fbDirtyBackups = true;
        if (failFavorites) fbDirtyFavorites = true;
        xSemaphoreGive(fbMutex);
      }
    }
    if (pLogsBuf) {
      free(pLogsBuf);
      pLogsBuf = nullptr;
    }

    // 3. Kéo bản sao lưu Cloud vào PSRAM theo lệnh từ Core 1 (chạy hoàn toàn trên Core 0, không đụng SD_MMC)
    if (cloudBackupRequestNow && sdCardMounted && !pendingCloudBackupReady && !cloudBackupInProgress) {
      performCloudBackupToPsram(fbClient, fbHttp);
    }
  }
}

// Chạy trên Core 1 (loop) để thực thi lệnh từ Firebase an toàn 100%
inline void processPendingFirebaseCommands() {
  String pendingFavJson = "";
  if (fbHasInFavorites && fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(30)) == pdTRUE) {
    if (fbHasInFavorites) {
      pendingFavJson = fbInFavorites;
      fbInFavorites = "";
      fbHasInFavorites = false;
    }
    xSemaphoreGive(fbMutex);
  }
  if (pendingFavJson.length() > 2) {
    applyFavoritesJson(pendingFavJson, true, false, false);
  }

  char rawBuf[640];
  while (fbDequeueCmd(rawBuf, sizeof(rawBuf))) {
    JsonDocument doc;
    if (deserializeJson(doc, rawBuf)) continue;
    const char* op = doc["op"] | "";
    bool needReboot = false;

    if (strcmp(op, "control") == 0) {
      String fftPwr = doc["fft_power"].is<const char*>() ? String(doc["fft_power"].as<const char*>())
                    : (doc["fft_power"].is<int>() ? String(doc["fft_power"].as<int>()) : "");
      applyControlArgs(
        !doc["lamp"].isNull(), fbJsonInt(doc["lamp"], 0),
        !doc["fan"].isNull(), fbJsonInt(doc["fan"], 0),
        !doc["action"].isNull(), fbJsonInt(doc["action"], 0),
        !doc["fft_power"].isNull() ? &fftPwr : nullptr,
        !doc["fft_br"].isNull(), fbJsonInt(doc["fft_br"], 180),
        !doc["fft_spd"].isNull(), fbJsonInt(doc["fft_spd"], 100),
        !doc["fft_theme"].isNull(), fbJsonInt(doc["fft_theme"], 0)
      );
    } else if (strcmp(op, "scene") == 0) {
      applySceneCmd(String(doc["scene"] | ""));
    } else if (strcmp(op, "sleeptimer") == 0) {
      setSleepTimerMinutes(constrain(fbJsonInt(doc["min"], 0), 0, 180));
    } else if (strcmp(op, "screen") == 0) {
      String cmd = doc["cmd"] | "";
      int val = fbJsonInt(doc["val"], 0);
      needReboot = applyScreenCmd(cmd, val);
    } else if (strcmp(op, "settings") == 0) {
      int rstVal = fbJsonInt(doc["reset"], 0);
      if (rstVal == 2 || strcmp(doc["reset"] | "", "fft") == 0) {
        resetFftSettingsToDefault();
      } else if (rstVal == 3 || strcmp(doc["reset"] | "", "auto") == 0) {
        resetClimateSettingsToDefault();
      } else if (rstVal == 4 || strcmp(doc["reset"] | "", "sleep") == 0) {
        resetSleepSettingsToDefault();
      } else if (rstVal != 0) {
        resetSettingsToDefault();
      } else {
        if (!doc["maxDist"].isNull())   settings.radarMaxDistCm   = (uint16_t)constrain(fbJsonInt(doc["maxDist"], 250), 0, 1000);
        if (!doc["offDelay"].isNull())  settings.radarOffDelaySec = (uint16_t)constrain(fbJsonInt(doc["offDelay"], 30), 0, 3600);
        if (!doc["nightBr"].isNull())   settings.nightModeBr      = (uint8_t)constrain(fbJsonInt(doc["nightBr"], 25), 0, 255);
        if (!doc["fftUnlockLvl"].isNull()) settings.fftUnlockLvl = (uint8_t)constrain(fbJsonInt(doc["fftUnlockLvl"], 0), 0, 2);
        if (!doc["fftDayBr"].isNull())  settings.fftDayBr         = (uint8_t)constrain(fbJsonInt(doc["fftDayBr"], DEFAULT_FFT_DAY_BR), 0, 255);
        if (!doc["fftEveBr"].isNull())  settings.fftEveBr         = (uint8_t)constrain(fbJsonInt(doc["fftEveBr"], DEFAULT_FFT_EVE_BR), 0, 255);
        if (!doc["fftNightBr"].isNull()) settings.fftNightBr      = (uint8_t)constrain(fbJsonInt(doc["fftNightBr"], DEFAULT_FFT_NIGHT_BR), 0, 255);
        if (!doc["fftMaxMa"].isNull())  settings.fftMaxMa         = (uint16_t)constrain(fbJsonInt(doc["fftMaxMa"], DEFAULT_FFT_MAX_MA), 0, 20000);
        sanitizeFftPower(settings);
        if (!doc["eveHour"].isNull())   settings.eveningHour      = (uint8_t)constrain(fbJsonInt(doc["eveHour"], 17), 0, 23);
        if (!doc["nigHour"].isNull())   settings.nightHour        = (uint8_t)constrain(fbJsonInt(doc["nigHour"], 21), 0, 23);
        if (!doc["curHour"].isNull())   settings.curfewHour       = (uint8_t)constrain(fbJsonInt(doc["curHour"], 0), 0, 23);
        if (!doc["wakHour"].isNull())   settings.wakeHour         = (uint8_t)constrain(fbJsonInt(doc["wakHour"], 6), 0, 23);
        if (!doc["eveMin"].isNull())    settings.eveningMin       = (uint8_t)constrain(fbJsonInt(doc["eveMin"], 0), 0, 59);
        if (!doc["nigMin"].isNull())    settings.nightMin         = (uint8_t)constrain(fbJsonInt(doc["nigMin"], 0), 0, 59);
        if (!doc["curMin"].isNull())    settings.curfewMin        = (uint8_t)constrain(fbJsonInt(doc["curMin"], 0), 0, 59);
        if (!doc["wakMin"].isNull())    settings.wakeMin          = (uint8_t)constrain(fbJsonInt(doc["wakMin"], 0), 0, 59);
        if (!doc["lcdBrAct"].isNull())  settings.lcdBrightActive  = (uint8_t)constrain(fbJsonInt(doc["lcdBrAct"], 220), 0, 255);
        if (!doc["lcdBrDim"].isNull())  settings.lcdBrightDimmed  = (uint8_t)constrain(fbJsonInt(doc["lcdBrDim"], 15), 0, 255);
        if (!doc["lcdDimSec"].isNull()) settings.lcdDimTimeoutSec = (uint16_t)constrain(fbJsonInt(doc["lcdDimSec"], 25), 0, 3600);
        if (!doc["fanCliEn"].isNull()) {
          settings.fanClimateAuto = (fbJsonInt(doc["fanCliEn"], 1) != 0);
          lastClimateFanChangeMs = 0;
        }
        if (!doc["fanTempOnX10"].isNull()) {
          settings.fanTempOnX10 = (uint16_t)constrain(fbJsonInt(doc["fanTempOnX10"], DEFAULT_FAN_TEMP_ON_X10), 200, 380);
          lastClimateFanChangeMs = 0;
        } else if (!doc["fanTempOn"].isNull()) {
          float fv = doc["fanTempOn"].as<float>();
          if (fv > 0.0f) {
            settings.fanTempOnX10 = (uint16_t)constrain((int)roundf(fv * 10.0f), 200, 380);
            lastClimateFanChangeMs = 0;
          }
        }
        if (!doc["fanCo2On"].isNull()) {
          settings.fanCo2OnPpm = (uint16_t)constrain(fbJsonInt(doc["fanCo2On"], DEFAULT_FAN_CO2_ON_PPM), 600, 2500);
          lastClimateFanChangeMs = 0;
        }
        if (!doc["fanSlpEn"].isNull()) {
          settings.fanAllowDeepSleep = (fbJsonInt(doc["fanSlpEn"], 0) != 0);
          lastClimateFanChangeMs = 0;
        }
        if (!doc["sleepMinDist"].isNull()) {
          settings.sleepMinDistCm = (uint16_t)constrain(fbJsonInt(doc["sleepMinDist"], DEFAULT_SLEEP_MIN_DIST_CM), 0, 600);
        }
        if (!doc["sleepMaxDist"].isNull()) {
          settings.sleepMaxDistCm = (uint16_t)constrain(fbJsonInt(doc["sleepMaxDist"], DEFAULT_SLEEP_MAX_DIST_CM), 0, 600);
        }
        if (settings.sleepMaxDistCm > 0 && settings.sleepMinDistCm > settings.sleepMaxDistCm) {
          settings.sleepMinDistCm = 0;
        }
        if (!doc["sleepMoveMax"].isNull()) {
          settings.sleepMoveEngMax = (uint8_t)constrain(fbJsonInt(doc["sleepMoveMax"], DEFAULT_SLEEP_MOVE_ENG_MAX), 1, 100);
        }
        if (!doc["sleepMaxLampBr"].isNull()) {
          settings.sleepMaxLampBr = (uint8_t)constrain(fbJsonInt(doc["sleepMaxLampBr"], DEFAULT_SLEEP_MAX_LAMP_BR), 0, 100);
        }
        if (!doc["sleepMinDur"].isNull()) {
          settings.sleepMinDurMin = (uint16_t)constrain(fbJsonInt(doc["sleepMinDur"], DEFAULT_SLEEP_MIN_DUR_MIN), 15, 180);
        }
        if (!doc["sleepDayNap"].isNull()) {
          settings.sleepAllowDayNap = (fbJsonInt(doc["sleepDayNap"], 1) != 0);
        }
      }
      saveSettingsToNVS();
      sendFftConfigSyncPacket(true);
      sendFftCommand(CMD_SYNC_HEARTBEAT);
      if (!screenBlanked) {
        setBacklight(screenDimmed ? settings.lcdBrightDimmed : settings.lcdBrightActive);
      }
      settingsDirtyRedraw = true;
      resetDashboardCache();
    } else if (strcmp(op, "slots") == 0) {
      const char* keys[5] = {"s0", "s1", "s2", "s3", "s4"};
      for (int i = 0; i < 5; i++) {
        if (!doc[keys[i]].isNull()) {
          int v = fbJsonInt(doc[keys[i]], 0);
          if (v == 32) v = ACT_ID_FFT_THEME_7;
          if (v >= 1 && v <= ACT_ID_TOGGLE_HEALTH) dashboardSlots[i] = (uint8_t)v;
        }
      }
      saveButtonSlotsToNVS();
      resetDashboardCache();
    } else if (strcmp(op, "location") == 0) {
      String lat = doc["lat"] | "";
      String lon = doc["lon"] | "";
      String locName = doc["name"] | "";
      lat.trim(); lon.trim();
      if (lat.length() > 0 && lon.length() > 0) {
        saveLocationConfigToSD(lat, lon, locName);
      }
    } else if (strcmp(op, "ir_action") == 0) {
      String irOp = doc["op2"] | "";
      int idx = doc["idx"].isNull() ? -1 : fbJsonInt(doc["idx"], -1);
      if (irOp == "learn" && idx >= 0 && idx < TOTAL_IR_KEYS) {
        webIrLearnIndex = (webIrLearnIndex == idx) ? -1 : idx;
      } else if (irOp == "set" && idx >= 0 && idx < TOTAL_IR_KEYS && !doc["hex"].isNull()) {
        irKeys[idx].code = (uint32_t)strtoul(doc["hex"] | "0", nullptr, 16);
        irHasUnsavedChanges = true;
        editorTabDirtyRedraw = true;
      } else if (irOp == "clear" && idx >= 0 && idx < TOTAL_IR_KEYS) {
        irKeys[idx].code = 0;
        irHasUnsavedChanges = true;
        editorTabDirtyRedraw = true;
      } else if (irOp == "test" && idx >= 0 && idx < TOTAL_IR_KEYS) {
        executeAction(irKeys[idx].actionId);
        resetDashboardCache();
      } else if (irOp == "save") {
        saveIrKeysToNVS();
        irHasUnsavedChanges = false;
        webIrLearnIndex = -1;
        editorTabDirtyRedraw = true;
      } else if (irOp == "reset") {
        resetIrKeysToDefault();
        irHasUnsavedChanges = true;
        webIrLearnIndex = -1;
        editorTabDirtyRedraw = true;
      }
      firebaseIrDirtyFlag = true;
    } else if (strcmp(op, "gif_play") == 0) {
      String clean = sanitizeGifFilename(String(doc["name"] | ""));
      if (clean.length() > 0 && sdCardMounted) {
        currentTab = 2;
        wakeScreen();
        startSpecificGifPath("/gifs/" + clean);
      }
    } else if (strcmp(op, "logs_clear") == 0) {
      const char* scope = doc["scope"] | "raw";
      if (sdCardMounted) {
        if (strcmp(scope, "sessions") == 0) {
          if (SD_MMC.exists("/logs/sleep_sessions.csv")) SD_MMC.remove("/logs/sleep_sessions.csv");
        } else if (strcmp(scope, "all") == 0) {
          if (SD_MMC.exists("/logs/sleep.csv")) SD_MMC.remove("/logs/sleep.csv");
          if (SD_MMC.exists("/logs/sleep_sessions.csv")) SD_MMC.remove("/logs/sleep_sessions.csv");
        } else {
          if (SD_MMC.exists("/logs/sleep.csv")) SD_MMC.remove("/logs/sleep.csv");
        }
      }
      firebaseLogsDirtyFlag = true;
    } else if (strcmp(op, "scd40_frc") == 0) {
      sendFftCommand(CMD_SCD40_FRC, 0);
      appendHealthEvent("BED", "INFO", "Gui lenh hieu chuan SCD40 400ppm");
    } else if (strcmp(op, "scd40_reinit") == 0) {
      sendFftCommand(CMD_SCD40_REINIT, 0);
      appendHealthEvent("BED", "INFO", "Gui lenh Reset/Reinit SCD40");
    } else if (strcmp(op, "scd40_selftest") == 0) {
      sendFftCommand(CMD_SCD40_SELFTEST, 0);
      appendHealthEvent("BED", "INFO", "Gui lenh Self-Test SCD40 (~10s)");
    } else if (strcmp(op, "logs_refresh") == 0) {
      firebaseLogsDirtyFlag = true;
    } else if (strcmp(op, "backup_cloud") == 0) {
      cloudBackupRequestNow = true;
      firebaseBackupsDirtyFlag = true;
    } else if (strcmp(op, "backup_refresh") == 0) {
      firebaseBackupsDirtyFlag = true;
    } else if (strcmp(op, "health_clear") == 0) {
      clearHealthLogsAll();
    } else if (strcmp(op, "fav_sync") == 0) {
      firebaseFavoritesPullNow = true;
    } else if (strcmp(op, "sleep_dismiss") == 0) {
      dismissActiveSleepSession(30);
    } else if (strcmp(op, "sleep_session_delete") == 0) {
      String st = doc["startTS"] | "";
      String en = doc["endTS"] | "";
      st.trim();
      en.trim();
      if (deleteSleepSessionFromCsv(st, en)) {
        firebaseLogsDirtyFlag = true;
      }
    }

    String snapNow = buildStatusJson();
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutStatus = snapNow;
      fbDirtyStatus = true;
      xSemaphoreGive(fbMutex);
    }
    webStatusDirty = true;

    if (needReboot) {
      delay(250);
      ESP.restart();
    }
  }
}

// Chạy trên Core 1 để build JSON gửi lên Firebase khi trạng thái thay đổi
inline void syncFirebaseOutgoingSnapshots() {
  if (WiFi.status() != WL_CONNECTED || isOtaUpdating) return;
  unsigned long now = millis();
  static unsigned long lastCheckMs = 0;
  if (now - lastCheckMs < 250) return;
  lastCheckMs = now;

  // 1. Trạng thái tổng thể (Status)
  static int lastBr = -1, lastFan = -1, lastOcc = -1, lastCd = -99, lastTab = -1;
  static int lastAuto = -1, lastFftAuto = -1, lastFftThm = -1, lastFftPwr = -1, lastFftOn = -1;
  static int lastFftBr = -1, lastFftSpd = -1, lastIrIdx = -99;
  static uint32_t lastIrCode = 0;
  static bool lastSd = false, statusInit = false;
  static unsigned long lastHeartPrepMs = 0;
  static int lastFbTempX10 = -32768, lastFbHumX10 = 0xFFFF, lastFbCo2 = -1;
  static uint8_t lastFbEnvFlags = 0xFF;
  static int lastFbDistCm = -999, lastFbSleepSt = -1;
  static int lastFbFftHw = -1, lastFbFftMa = -1;
  static unsigned long lastEnvFbPushMs = 0;

  bool envOrRadarChanged = (abs((int)lastFftEnv.roomTempX10 - lastFbTempX10) >= 1) ||
                           (abs((int)lastFftEnv.roomHumX10 - lastFbHumX10) >= 5) ||
                           (abs((int)lastFftEnv.co2Ppm - lastFbCo2) >= 2) ||
                           (lastFftEnv.sensorFlags != lastFbEnvFlags) ||
                           (abs((int)radarLiveDistCm - lastFbDistCm) >= 5) ||
                           ((int)sleepTracker.state != lastFbSleepSt) ||
                           ((int)lastFftHealth.hwBrightness != lastFbFftHw) ||
                           (abs((int)lastFftHealth.estCurrentMa - lastFbFftMa) >= 40);

  bool stChanged = !statusInit ||
    targetBrightness != lastBr || (int)fanState != lastFan ||
    (int)autoModeEnabled != lastAuto || (int)fftAutoEnabled != lastFftAuto ||
    (int)radarOccupied != lastOcc || radarCountdownSec != lastCd ||
    currentTab != lastTab || (int)fftManualBrightness != lastFftBr ||
    (int)fftSpeedPercent != lastFftSpd || (int)lastFftTelemetry.activeTheme != lastFftThm ||
    (int)lastFftTelemetry.powerMode != lastFftPwr || (int)lastFftTelemetry.isMatrixOn != lastFftOn ||
    webIrLearnIndex != lastIrIdx || lastIrAnyCode != lastIrCode ||
    sdCardMounted != lastSd ||
    (envOrRadarChanged && (now - lastEnvFbPushMs >= 2500UL)) ||
    (now - lastHeartPrepMs >= 10000UL);

  if (stChanged) {
    statusInit = true;
    lastHeartPrepMs = now;
    lastEnvFbPushMs = now;
    lastBr = targetBrightness;
    lastFan = (int)fanState;
    lastAuto = (int)autoModeEnabled;
    lastFftAuto = (int)fftAutoEnabled;
    lastOcc = (int)radarOccupied;
    lastCd = radarCountdownSec;
    lastTab = currentTab;
    lastFftBr = fftManualBrightness;
    lastFftSpd = fftSpeedPercent;
    lastFftThm = lastFftTelemetry.activeTheme;
    lastFftPwr = lastFftTelemetry.powerMode;
    lastFftOn = lastFftTelemetry.isMatrixOn;
    lastIrIdx = webIrLearnIndex;
    lastIrCode = lastIrAnyCode;
    lastSd = sdCardMounted;
    lastFbTempX10 = (int)lastFftEnv.roomTempX10;
    lastFbHumX10 = (int)lastFftEnv.roomHumX10;
    lastFbCo2 = (int)lastFftEnv.co2Ppm;
    lastFbEnvFlags = lastFftEnv.sensorFlags;
    lastFbDistCm = (int)radarLiveDistCm;
    lastFbSleepSt = (int)sleepTracker.state;
    lastFbFftHw = (int)lastFftHealth.hwBrightness;
    lastFbFftMa = (int)lastFftHealth.estCurrentMa;

    String s = buildStatusJson();
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutStatus = s;
      fbDirtyStatus = true;
      xSemaphoreGive(fbMutex);
    }
  }

  // 2. Thời tiết (Weather)
  static unsigned long lastWxUpd = 0;
  static bool wxSyncedOnce = false;
  WeatherInfo wSnap = getWeatherSnapshot();
  if (wSnap.valid && (!wxSyncedOnce || wSnap.lastUpdate != lastWxUpd)) {
    wxSyncedOnce = true;
    lastWxUpd = wSnap.lastUpdate;
    String wJson = buildWeatherJson();
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutWeather = wJson;
      fbDirtyWeather = true;
      xSemaphoreGive(fbMutex);
    }
  }

  // 3. Danh sách phím IR
  static bool irSyncedOnce = false;
  static int lastIrLearnSent = -99;
  static bool lastIrUnsavedSent = false;
  static uint32_t lastIrAnySent = 0;
  if (!irSyncedOnce || firebaseIrDirtyFlag ||
      webIrLearnIndex != lastIrLearnSent ||
      irHasUnsavedChanges != lastIrUnsavedSent ||
      lastIrAnyCode != lastIrAnySent) {
    irSyncedOnce = true;
    firebaseIrDirtyFlag = false;
    lastIrLearnSent = webIrLearnIndex;
    lastIrUnsavedSent = irHasUnsavedChanges;
    lastIrAnySent = lastIrAnyCode;
    String irJson = buildIrListJson();
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutIr = irJson;
      fbDirtyIr = true;
      xSemaphoreGive(fbMutex);
    }
  }

  // 4. Danh sách GIF trên thẻ SD
  static bool gifsSyncedOnce = false;
  static bool lastSdForGifs = false;
  static size_t lastGifCount = 99999;
  if (!gifsSyncedOnce || sdCardMounted != lastSdForGifs || gifFileList.size() != lastGifCount) {
    gifsSyncedOnce = true;
    lastSdForGifs = sdCardMounted;
    lastGifCount = gifFileList.size();
    String gJson = buildGifListJson();
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutGifs = gJson;
      fbDirtyGifs = true;
      xSemaphoreGive(fbMutex);
    }
  }

  // 5. Nhật ký giấc ngủ (/logs/sleep.csv tail 112KB ~26h & /logs/sleep_sessions.csv 24KB ~1 năm)
  // Build trực tiếp trong PSRAM (tránh OOM/null trên SRAM 132KB của ArduinoJson + String)
  static bool logsSyncedOnce = false;
  static unsigned long lastLogStampSeen = 0;
  if ((sdCardMounted && (!logsSyncedOnce || lastSleepLogMs != lastLogStampSeen)) || firebaseLogsDirtyFlag) {
    struct PsramJsonBuilder {
      uint8_t* buf = nullptr;
      size_t cap = 0;
      size_t len = 0;
      bool err = false;
      bool init(size_t initialCap) {
        cap = initialCap;
        buf = (uint8_t*)ps_malloc(cap);
        if (!buf) buf = (uint8_t*)malloc(cap);
        if (!buf) { err = true; return false; }
        return true;
      }
      bool ensure(size_t extra) {
        if (err) return false;
        if (len + extra + 1 <= cap) return true;
        size_t newCap = cap + (extra > 16384 ? extra + 8192 : 16384);
        uint8_t* grown = (uint8_t*)ps_realloc(buf, newCap);
        if (!grown) { err = true; return false; }
        buf = grown;
        cap = newCap;
        return true;
      }
      void appendRaw(const char* s, size_t n) {
        if (!s || n == 0 || !ensure(n)) return;
        memcpy(buf + len, s, n);
        len += n;
      }
      void appendStr(const char* s) {
        if (s) appendRaw(s, strlen(s));
      }
      void appendJsonEscaped(const char* s, size_t n) {
        if (!s || n == 0) return;
        for (size_t i = 0; i < n && !err; i++) {
          uint8_t c = (uint8_t)s[i];
          if (c == '"' || c == '\\') {
            char esc[2] = {'\\', (char)c};
            appendRaw(esc, 2);
          } else if (c == '\n') {
            appendRaw("\\n", 2);
          } else if (c == '\r') {
            appendRaw("\\r", 2);
          } else if (c == '\t') {
            appendRaw("\\t", 2);
          } else if (c < 0x20) {
            char u[7];
            snprintf(u, sizeof(u), "\\u%04x", (unsigned int)c);
            appendRaw(u, 6);
          } else {
            if (!ensure(1)) return;
            buf[len++] = c;
          }
        }
      }
      void appendCsvTailField(const char* path, const char* header, size_t maxTail) {
        if (!sdCardMounted || !SD_MMC.exists(path)) {
          appendJsonEscaped(header, strlen(header));
          return;
        }
        File f = SD_MMC.open(path, FILE_READ);
        if (!f) {
          appendJsonEscaped(header, strlen(header));
          return;
        }
        size_t sz = f.size();
        if (sz > maxTail) {
          f.seek(sz - maxTail);
          while (f.available()) {
            int ch = f.read();
            if (ch < 0 || ch == '\n') break;
          }
          appendJsonEscaped(header, strlen(header));
        }
        char chunk[512];
        while (f.available() && !err) {
          size_t n = f.read((uint8_t*)chunk, sizeof(chunk));
          if (n == 0) break;
          appendJsonEscaped(chunk, n);
        }
        f.close();
      }
    } jb;

    const char* csvHdr = "Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState\n";
    const char* sessHdr = "StartTS,EndTS,DurMin,Type,AvgTempC,AvgHumPct,AvgCo2Ppm,MaxCo2Ppm,FanPct,StillPct\n";
    if (jb.init(180224)) {
      char headBuf[64];
      snprintf(headBuf, sizeof(headBuf), "{\"updatedAt\":%lu,\"csv\":\"", (unsigned long)time(nullptr));
      jb.appendStr(headBuf);
      jb.appendCsvTailField("/logs/sleep.csv", csvHdr, 114688);
      jb.appendStr("\",\"sessions\":\"");
      jb.appendCsvTailField("/logs/sleep_sessions.csv", sessHdr, 24576);
      jb.appendStr("\"}");
      if (!jb.err && jb.ensure(1)) {
        jb.buf[jb.len] = 0;
        if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
          if (fbOutLogsBuf) { free(fbOutLogsBuf); fbOutLogsBuf = nullptr; }
          fbOutLogsBuf = jb.buf;
          fbOutLogsLen = jb.len;
          fbDirtyLogs = true;
          xSemaphoreGive(fbMutex);
          logsSyncedOnce = true;
          firebaseLogsDirtyFlag = false;
          lastLogStampSeen = lastSleepLogMs;
          jb.buf = nullptr;
        }
      }
      if (jb.buf) free(jb.buf);
    }
  }

  // 6. Danh sách các mốc sao lưu kho trên thẻ SD (/backups/meta.json - chỉ metadata nhẹ)
  static bool backupsSyncedOnce = false;
  static bool lastSdForBkp = false;
  if (!backupsSyncedOnce || firebaseBackupsDirtyFlag || sdCardMounted != lastSdForBkp) {
    backupsSyncedOnce = true;
    firebaseBackupsDirtyFlag = false;
    lastSdForBkp = sdCardMounted;
    String bJson = buildBackupListJson();
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutBackups = bJson;
      fbDirtyBackups = true;
      xSemaphoreGive(fbMutex);
    }
  }

  // 7. Tình trạng sức khỏe & sự kiện của cả 2 ESP32
  static unsigned long lastHealthPrepMs = 0;
  if (firebaseHealthDirtyFlag || (now - lastHealthPrepMs >= 9000UL)) {
    firebaseHealthDirtyFlag = false;
    lastHealthPrepMs = now;
    String hJson = buildHealthJson();
    if (fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutHealth = hJson;
      fbDirtyHealth = true;
      xSemaphoreGive(fbMutex);
    }
  }

  // 8. Danh sách Vị trí ưa thích (đẩy lên khi vừa chỉnh sửa ở LAN Web)
  if (firebaseFavoritesDirtyFlag) {
    String fJson = buildFavoritesJson();
    if (fJson.length() > 2 && fbMutex && xSemaphoreTake(fbMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      fbOutFavorites = fJson;
      fbDirtyFavorites = true;
      firebaseFavoritesDirtyFlag = false;
      xSemaphoreGive(fbMutex);
    }
  }
}

#endif
