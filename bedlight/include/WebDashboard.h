#ifndef WEB_DASHBOARD_H
#define WEB_DASHBOARD_H

#include <FS.h>
#include <SD_MMC.h>
#include <WebServer.h>
#include <WebSocketsServer.h>
#include "Config.h"

extern WebServer webServer;
extern WebSocketsServer webSocket;
inline bool webServerStarted = false;
inline unsigned long lastWsBroadcastMs = 0;
inline bool wsAuthed[WEBSOCKETS_SERVER_CLIENT_MAX] = {};
inline File webUploadFile;
inline String webUploadPath;
inline bool webUploadValid = false;
inline bool webUploadAuthFail = false;
inline File wwwUploadFile;
inline String wwwUploadPath;
inline bool wwwUploadValid = false;
inline bool wwwUploadAuthFail = false;
inline File backupUploadFile;
inline String backupUploadTmpPath = "";
inline String backupUploadFinalPath = "";
inline String backupUploadSlot = "";
inline int backupUploadParts = -1;
inline int backupUploadBoxes = -1;
inline bool backupUploadValid = false;
inline bool backupUploadAuthFail = false;
inline size_t backupUploadBytes = 0;
inline bool otaUploadOk = false;
inline String otaUploadErr = "";
inline bool otaRestartPending = false;
inline bool otaUploadAuthFail = false;

bool constantTimeStrEq(const char* a, const char* b);

bool isDeviceTokenStringValid(const char* provided);

bool isDeviceTokenValid();

bool checkDeviceAuth();

String sanitizeGifFilename(String rawName);

String buildStatusJson();

String buildHealthJson();

void handleWebStatus();

String buildWeatherJson();

void handleWebWeather();

void handleWebControl();

void handleWebScene();

void handleWebSleepTimer();

void handleWebScreen();

void handleWebSettings();

void handleWebSlots();

String buildIrListJson();

void handleWebIrList();

void handleWebIrAction();

String buildGifListJson();

void handleWebGifList();

void handleWebGifRaw();

void handleWebGifUploadData();

void handleWebGifDelete();

void handleWebGifPlay();

void streamCsvTailResponse(const char* path, const char* header, size_t maxTail);

void handleWebLogs();

void handleWebSleepSessions();

void handleWebLogsClear();

void handleWebSleepDismiss();

void handleWebSleepSessionDelete();

void handleWebBackupList();

void handleWebBackupRunCloud();

void handleWebBackupDownload();

void handleWebBackupUploadData();

void handleWebLocation();

void handleWebFavoritesGet();

void handleWebFavoritesPost();

void handleWebIrExport();

void handleWebIrImport();

void handleWebSocketEvent(uint8_t num, WStype_t type, uint8_t* payload, size_t length);

void broadcastWebStatus();

String sanitizeWwwRelPath(String rawPath);

void ensureParentDirsOnSD(const String& fullPath);

String getMimeType(const String& path);

bool serveStaticFromSD(String uriPath);

void handleWebWwwUploadData();

void handleWebOtaUploadData();

void initWebDashboard();

#endif // WEB_DASHBOARD_H
