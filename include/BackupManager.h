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

void setCloudBackupStatus(const String& status);

String getCloudBackupStatus();

String getBackupSlotForHour(int hour);

String sanitizeBackupSlot(String raw);

String sanitizeBackupType(String raw);

bool formatBackupIsoAndEpoch(String& outIso, uint32_t& outEpoch, struct tm& outTi);

void ensureBackupDirsOnSD();

bool atomicRenameOnSD(const String& tmpPath, const String& finalPath);

bool copyFileAtomicOnSD(const String& srcPath, const String& dstPath);

void loadBackupMetaDoc(JsonDocument& doc);

bool saveBackupMetaDoc(JsonDocument& doc);

void recordBackupSlotMeta(const char* type, const char* slot, uint32_t sizeBytes,
                                 int partsCount, int boxesCount,
                                 const String& isoStr, uint32_t epoch);

bool hasBackupForDateSlot(const char* type, const String& datePrefix, const String& slot);

void rotateLongTermBackupsOnSD(const char* type, const String& slotFilePath,
                                      uint32_t sizeBytes, const struct tm& ti, uint32_t epoch,
                                      int partsCount, int boxesCount, const String& isoStr);

String buildBackupListJson();

void processPendingCloudBackupWrite();


#endif // BACKUP_MANAGER_H
