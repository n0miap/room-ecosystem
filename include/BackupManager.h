#ifndef BACKUP_MANAGER_H
#define BACKUP_MANAGER_H

#include "Storage.h"

// =============================================================================
// --- 6. HỆ THỐNG SAO LƯU KHO XOAY VÒNG 7 KHUNG GIỜ TRÊN THẺ SD (/backups/) ---
// =============================================================================
inline volatile bool firebaseBackupsDirtyFlag = false;
inline SemaphoreHandle_t backupHandoffMutex = nullptr;
inline uint8_t* pendingCloudBackupBuf = nullptr;
inline size_t   pendingCloudBackupLen = 0;
inline String   pendingCloudBackupSlot = "";
inline String   pendingCloudBackupIso = "";
inline uint32_t pendingCloudBackupEpoch = 0;
inline volatile bool pendingCloudBackupReady = false;
inline std::atomic<bool> cloudBackupRequestNow{false};
inline String   cloudBackupLastStatus = "Chưa chạy";
inline String   lastAutoCloudSlotStamp = "";

inline void setCloudBackupStatus(const String& status) {
  if (!backupHandoffMutex) {
    cloudBackupLastStatus = status;
  } else if (xSemaphoreTake(backupHandoffMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    cloudBackupLastStatus = status;
    xSemaphoreGive(backupHandoffMutex);
  }
}

inline String getCloudBackupStatus() {
  String out = "Đang bận...";
  if (!backupHandoffMutex) {
    out = cloudBackupLastStatus;
  } else if (xSemaphoreTake(backupHandoffMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    out = cloudBackupLastStatus;
    xSemaphoreGive(backupHandoffMutex);
  }
  return out;
}

inline String getBackupSlotForHour(int hour) {
  if (hour >= 6 && hour < 12)  return "slot_sang";
  if (hour >= 12 && hour < 18) return "slot_trua";
  if (hour >= 18 && hour < 24) return "slot_toi";
  return "slot_dem";
}

inline String sanitizeBackupSlot(String raw) {
  raw.trim();
  if (raw == "slot_sang" || raw == "slot_trua" || raw == "slot_toi" || raw == "slot_dem" ||
      raw == "daily_chan" || raw == "daily_le" || raw == "weekly") {
    return raw;
  }
  return "";
}

inline String sanitizeBackupType(String raw) {
  raw.trim();
  if (raw == "plain" || raw == "cloud") return raw;
  return "";
}

inline bool formatBackupIsoAndEpoch(String& outIso, uint32_t& outEpoch, struct tm& outTi) {
  time_t nowT = time(nullptr);
  localtime_r(&nowT, &outTi);
  if (outTi.tm_year + 1900 >= 2020) {
    outEpoch = (uint32_t)nowT;
    char buf[32];
    snprintf(buf, sizeof(buf), "%04d-%02d-%02dT%02d:%02d:%02d+07:00",
             outTi.tm_year + 1900, outTi.tm_mon + 1, outTi.tm_mday,
             outTi.tm_hour, outTi.tm_min, outTi.tm_sec);
    outIso = String(buf);
    return true;
  }
  outEpoch = 0;
  outIso = "";
  return false;
}

inline void ensureBackupDirsOnSD() {
  if (!sdCardMounted) return;
  if (!SD_MMC.exists("/backups"))       SD_MMC.mkdir("/backups");
  if (!SD_MMC.exists("/backups/plain")) SD_MMC.mkdir("/backups/plain");
  if (!SD_MMC.exists("/backups/cloud")) SD_MMC.mkdir("/backups/cloud");
}

inline bool atomicRenameOnSD(const String& tmpPath, const String& finalPath) {
  if (!sdCardMounted || !SD_MMC.exists(tmpPath)) return false;
  if (SD_MMC.exists(finalPath)) SD_MMC.remove(finalPath);
  if (SD_MMC.rename(tmpPath, finalPath)) return true;
  return false;
}

inline bool copyFileAtomicOnSD(const String& srcPath, const String& dstPath) {
  if (!sdCardMounted || !SD_MMC.exists(srcPath)) return false;
  File src = SD_MMC.open(srcPath, FILE_READ);
  if (!src || src.isDirectory()) {
    if (src) src.close();
    return false;
  }
  size_t expectedSz = src.size();
  String tmpPath = dstPath + ".tmp";
  if (SD_MMC.exists(tmpPath)) SD_MMC.remove(tmpPath);
  File dst = SD_MMC.open(tmpPath, FILE_WRITE);
  if (!dst) {
    src.close();
    return false;
  }
  uint8_t buf[2048];
  size_t copied = 0;
  while (src.available()) {
    int n = src.read(buf, sizeof(buf));
    if (n <= 0) break;
    size_t w = dst.write(buf, (size_t)n);
    if (w != (size_t)n) {
      src.close();
      dst.close();
      SD_MMC.remove(tmpPath);
      return false;
    }
    copied += w;
    esp_task_wdt_reset();
  }
  src.close();
  dst.close();
  if (copied != expectedSz) {
    SD_MMC.remove(tmpPath);
    return false;
  }
  return atomicRenameOnSD(tmpPath, dstPath);
}

inline void loadBackupMetaDoc(JsonDocument& doc) {
  doc.clear();
  if (!sdCardMounted || !SD_MMC.exists("/backups/meta.json")) return;
  File f = SD_MMC.open("/backups/meta.json", FILE_READ);
  if (!f) return;
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) doc.clear();
}

inline bool saveBackupMetaDoc(JsonDocument& doc) {
  ensureBackupDirsOnSD();
  File f = SD_MMC.open("/backups/meta.tmp", FILE_WRITE);
  if (!f) return false;
  size_t w = serializeJson(doc, f);
  f.close();
  if (w == 0) {
    SD_MMC.remove("/backups/meta.tmp");
    return false;
  }
  return atomicRenameOnSD("/backups/meta.tmp", "/backups/meta.json");
}

inline void recordBackupSlotMeta(const char* type, const char* slot, uint32_t sizeBytes,
                                 int partsCount, int boxesCount,
                                 const String& isoStr, uint32_t epoch) {
  if (!sdCardMounted) return;
  JsonDocument doc;
  loadBackupMetaDoc(doc);
  JsonObject typeObj = doc[type].is<JsonObject>() ? doc[type].as<JsonObject>() : doc[type].to<JsonObject>();
  JsonObject slotObj = typeObj[slot].is<JsonObject>() ? typeObj[slot].as<JsonObject>() : typeObj[slot].to<JsonObject>();
  slotObj["size"] = sizeBytes;
  if (partsCount >= 0) slotObj["partsCount"] = partsCount;
  if (boxesCount >= 0) slotObj["boxesCount"] = boxesCount;
  slotObj["savedAt"] = isoStr;
  slotObj["epoch"] = epoch;
  saveBackupMetaDoc(doc);
}

inline bool hasBackupForDateSlot(const char* type, const String& datePrefix, const String& slot) {
  if (!sdCardMounted) return false;
  String fp = String("/backups/") + type + "/" + slot + ".json";
  if (!SD_MMC.exists(fp)) return false;
  JsonDocument doc;
  loadBackupMetaDoc(doc);
  if (!doc[type].is<JsonObject>()) return false;
  JsonObject tObj = doc[type].as<JsonObject>();
  if (!tObj[slot].is<JsonObject>()) return false;
  String savedAt = tObj[slot]["savedAt"] | "";
  return datePrefix.length() >= 10 && savedAt.startsWith(datePrefix);
}

inline void rotateLongTermBackupsOnSD(const char* type, const String& slotFilePath,
                                      uint32_t sizeBytes, const struct tm& ti, uint32_t epoch,
                                      int partsCount, int boxesCount, const String& isoStr) {
  if (!sdCardMounted || !SD_MMC.exists(slotFilePath)) return;
  if (ti.tm_year + 1900 < 2020) return;

  char dateBuf[16];
  snprintf(dateBuf, sizeof(dateBuf), "%04d-%02d-%02d",
           ti.tm_year + 1900, ti.tm_mon + 1, ti.tm_mday);
  String todayPrefix(dateBuf);

  JsonDocument meta;
  loadBackupMetaDoc(meta);
  JsonObject tObj = meta[type].is<JsonObject>() ? meta[type].as<JsonObject>() : meta[type].to<JsonObject>();

  // 1. Snapshot theo ngày chẵn / lẻ (cập nhật 1 lần/ngày)
  const char* dailySlot = (ti.tm_mday % 2 == 0) ? "daily_chan" : "daily_le";
  String dailyPath = String("/backups/") + type + "/" + dailySlot + ".json";
  String dailySavedAt = tObj[dailySlot]["savedAt"] | "";
  if (!SD_MMC.exists(dailyPath) || !dailySavedAt.startsWith(todayPrefix)) {
    if (copyFileAtomicOnSD(slotFilePath, dailyPath)) {
      recordBackupSlotMeta(type, dailySlot, sizeBytes, partsCount, boxesCount, isoStr, epoch);
    }
  }

  // 2. Snapshot hàng tuần (Chủ nhật hoặc quá 6.5 ngày / chưa có)
  String weeklyPath = String("/backups/") + type + "/weekly.json";
  String weeklySavedAt = tObj["weekly"]["savedAt"] | "";
  uint32_t weeklyEpoch = tObj["weekly"]["epoch"] | 0;
  bool needWeekly = !SD_MMC.exists(weeklyPath) || weeklyEpoch == 0;
  if (!needWeekly && ti.tm_wday == 0 && !weeklySavedAt.startsWith(todayPrefix)) {
    needWeekly = true;
  }
  if (!needWeekly && epoch > weeklyEpoch && (epoch - weeklyEpoch >= 561600UL)) {
    needWeekly = true;
  }
  if (needWeekly) {
    if (copyFileAtomicOnSD(slotFilePath, weeklyPath)) {
      recordBackupSlotMeta(type, "weekly", sizeBytes, partsCount, boxesCount, isoStr, epoch);
    }
  }
}

inline String buildBackupListJson() {
  JsonDocument meta;
  loadBackupMetaDoc(meta);

  JsonDocument out;
  out["sdMounted"] = sdCardMounted.load();
  out["sdUsedMb"] = sdCardMounted ? (uint32_t)(SD_MMC.usedBytes() / (1024ULL * 1024ULL)) : 0;
  out["sdTotalMb"] = sdCardMounted ? (uint32_t)(SD_MMC.totalBytes() / (1024ULL * 1024ULL)) : 0;

  String isoNow;
  uint32_t epNow = 0;
  struct tm tiNow;
  bool hasTm = formatBackupIsoAndEpoch(isoNow, epNow, tiNow);
  out["updatedAt"] = hasTm ? isoNow : "";
  out["epoch"] = epNow;
  out["currentSlot"] = hasTm ? getBackupSlotForHour(tiNow.tm_hour) : "slot_sang";
  out["cloudInProgress"] = (bool)cloudBackupInProgress;
  out["lastCloudStatus"] = getCloudBackupStatus();

  const char* slotNames[7] = {"slot_sang", "slot_trua", "slot_toi", "slot_dem", "daily_chan", "daily_le", "weekly"};
  const char* typeNames[2] = {"plain", "cloud"};

  for (int ti = 0; ti < 2; ti++) {
    const char* tp = typeNames[ti];
    JsonObject dstType = out[tp].to<JsonObject>();
    JsonObject srcType = meta[tp].is<JsonObject>() ? meta[tp].as<JsonObject>() : JsonObject();
    for (int si = 0; si < 7; si++) {
      const char* sl = slotNames[si];
      String fp = String("/backups/") + tp + "/" + sl + ".json";
      bool exists = sdCardMounted && SD_MMC.exists(fp);
      uint32_t fsz = 0;
      if (exists) {
        File f = SD_MMC.open(fp, FILE_READ);
        if (f) { fsz = (uint32_t)f.size(); f.close(); }
      }
      if (!exists && srcType.isNull()) continue;
      if (!exists) continue;
      JsonObject slotObj = dstType[sl].to<JsonObject>();
      slotObj["exists"] = true;
      slotObj["size"] = fsz;
      if (!srcType.isNull() && srcType[sl].is<JsonObject>()) {
        JsonObject m = srcType[sl].as<JsonObject>();
        slotObj["savedAt"] = m["savedAt"] | "";
        slotObj["epoch"] = m["epoch"] | 0;
        if (!m["partsCount"].isNull()) slotObj["partsCount"] = m["partsCount"] | 0;
        if (!m["boxesCount"].isNull()) slotObj["boxesCount"] = m["boxesCount"] | 0;
      } else {
        slotObj["savedAt"] = "";
        slotObj["epoch"] = 0;
      }
    }
  }

  String res;
  serializeJson(out, res);
  return res;
}

inline void processPendingCloudBackupWrite() {
  // Kiểm tra lịch tự động kéo Cloud -> SD trên Core 1 (để không đụng SD_MMC từ Core 0)
  static unsigned long lastScheduleCheckMs = 0;
  static unsigned long lastAutoTriggerMs = 0;
  static const unsigned long startupMs = millis();
  unsigned long now = millis();
  if (sdCardMounted && !isOtaUpdating && !pendingCloudBackupReady && !cloudBackupInProgress && !cloudBackupRequestNow) {
    if ((now - startupMs >= 45000UL) && (now - lastScheduleCheckMs >= 30000UL)) {
      lastScheduleCheckMs = now;
      if (lastAutoTriggerMs == 0 || (now - lastAutoTriggerMs >= 180000UL)) {
        String isoChk;
        uint32_t epChk = 0;
        struct tm tiChk;
        if (formatBackupIsoAndEpoch(isoChk, epChk, tiChk)) {
          char dBuf[16];
          snprintf(dBuf, sizeof(dBuf), "%04d-%02d-%02d",
                   tiChk.tm_year + 1900, tiChk.tm_mon + 1, tiChk.tm_mday);
          String datePref(dBuf);
          String curSlot = getBackupSlotForHour(tiChk.tm_hour);
          String curStamp = datePref + "_" + curSlot;
          if (curStamp != lastAutoCloudSlotStamp) {
            if (hasBackupForDateSlot("cloud", datePref, curSlot)) {
              lastAutoCloudSlotStamp = curStamp;
            } else {
              lastAutoTriggerMs = now;
              cloudBackupRequestNow = true;
            }
          }
        }
      }
    }
  }

  if (!pendingCloudBackupReady) return;

  uint8_t* buf = nullptr;
  size_t len = 0;
  String slot, isoStr;
  uint32_t epoch = 0;

  if (!backupHandoffMutex) {
    if (pendingCloudBackupReady) {
      buf = pendingCloudBackupBuf;
      len = pendingCloudBackupLen;
      slot = pendingCloudBackupSlot;
      isoStr = pendingCloudBackupIso;
      epoch = pendingCloudBackupEpoch;
      pendingCloudBackupBuf = nullptr;
      pendingCloudBackupLen = 0;
      pendingCloudBackupReady = false;
    }
  } else if (xSemaphoreTake(backupHandoffMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    if (pendingCloudBackupReady) {
      buf = pendingCloudBackupBuf;
      len = pendingCloudBackupLen;
      slot = pendingCloudBackupSlot;
      isoStr = pendingCloudBackupIso;
      epoch = pendingCloudBackupEpoch;
      pendingCloudBackupBuf = nullptr;
      pendingCloudBackupLen = 0;
      pendingCloudBackupReady = false;
    }
    xSemaphoreGive(backupHandoffMutex);
  } else {
    return;
  }

  if (!buf || len == 0 || !sdCardMounted) {
    if (buf) free(buf);
    setCloudBackupStatus("Lỗi: Thẻ SD không sẵn sàng");
    cloudBackupInProgress = false;
    firebaseBackupsDirtyFlag = true;
    return;
  }

  uint64_t totalB = SD_MMC.totalBytes();
  uint64_t usedB = SD_MMC.usedBytes();
  if (totalB > 0 && (totalB <= usedB || (totalB - usedB) < (uint64_t)len + 65536ULL)) {
    free(buf);
    setCloudBackupStatus("Lỗi: Thẻ SD không đủ dung lượng");
    cloudBackupInProgress = false;
    firebaseBackupsDirtyFlag = true;
    return;
  }

  stopGifPlayer();
  ensureBackupDirsOnSD();

  String tmpPath = "/backups/cloud/" + slot + ".tmp";
  String finalPath = "/backups/cloud/" + slot + ".json";
  if (SD_MMC.exists(tmpPath)) SD_MMC.remove(tmpPath);

  bool ok = false;
  File f = SD_MMC.open(tmpPath, FILE_WRITE);
  if (f) {
    size_t written = 0;
    const size_t chunkSz = 4096;
    ok = true;
    while (written < len) {
      size_t n = (len - written > chunkSz) ? chunkSz : (len - written);
      size_t w = f.write(buf + written, n);
      if (w != n) {
        ok = false;
        break;
      }
      written += w;
      esp_task_wdt_reset();
    }
    f.close();
  }
  free(buf);

  if (ok && atomicRenameOnSD(tmpPath, finalPath)) {
    struct tm ti;
    String curIso;
    uint32_t curEp = 0;
    formatBackupIsoAndEpoch(curIso, curEp, ti);
    if (isoStr.length() == 0) isoStr = curIso;
    if (epoch == 0) epoch = curEp;

    recordBackupSlotMeta("cloud", slot.c_str(), (uint32_t)len, -1, -1, isoStr, epoch);
    rotateLongTermBackupsOnSD("cloud", finalPath, (uint32_t)len, ti, epoch, -1, -1, isoStr);
    if (isoStr.length() >= 10) {
      lastAutoCloudSlotStamp = isoStr.substring(0, 10) + "_" + slot;
    }
    setCloudBackupStatus("OK (" + slot + ", " + String((unsigned long)(len / 1024)) + " KB)");
    Serial.printf("[SD-BACKUP] Da luu Cloud backup %s (%u bytes)\n", finalPath.c_str(), (unsigned int)len);
  } else {
    SD_MMC.remove(tmpPath);
    setCloudBackupStatus("Lỗi ghi thẻ SD");
    Serial.println("[SD-BACKUP] Loi ghi file Cloud backup vao SD!");
  }

  cloudBackupInProgress = false;
  firebaseBackupsDirtyFlag = true;
}


#endif // BACKUP_MANAGER_H
