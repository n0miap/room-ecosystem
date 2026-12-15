#ifndef FIREBASE_BRIDGE_H
#define FIREBASE_BRIDGE_H

#include "Config.h"
class WiFiClientSecure;
class HTTPClient;

// =============================================================================
// --- FIREBASE REALTIME DB CLOUD BRIDGE (CHẠY TRỰC TIẾP TRÊN ESP32-S3) ---
// Tách biệt hoàn toàn: Core 0 chỉ chạy mạng HTTPS; Core 1 build JSON & đọc SD/IR
// =============================================================================
inline SemaphoreHandle_t fbMutex = nullptr;
inline portMUX_TYPE fbQueueMux = portMUX_INITIALIZER_UNLOCKED;

#define FB_CMD_QUEUE_SIZE 12
inline char fbCmdSlots[FB_CMD_QUEUE_SIZE][1024];
inline int  fbCmdHead = 0;
inline int  fbCmdTail = 0;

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

bool fbEnqueueCmd(const char* rawJson);

bool fbDequeueCmd(char* outBuf, size_t bufSize);

void performCloudBackupToPsram(WiFiClientSecure& fbClient, HTTPClient& fbHttp);

void unifiedNetworkTask(void* pvParameters);

// Chạy trên Core 1 (loop) để thực thi lệnh từ Firebase an toàn 100%
void processPendingFirebaseCommands();

// Chạy trên Core 1 để build JSON gửi lên Firebase khi trạng thái thay đổi
void syncFirebaseOutgoingSnapshots();

#endif
