# Bedlight Hub — Codebase Table of Contents (`AGENTS.md`)

> Consult this map & the **Cross-Repo Feature Wiring Maps** first; read target blocks in 1 shot instead of tiny 15–50L probes. Lines inside `AUTO-TOC` are auto-synced by `toc-guard`.

## Hardware & Runtime Overview
- **MCU / Board**: ESP32-S3 N16R8 (`qio_opi`, 16MB Flash, OPI PSRAM), LCDWiki ES3C28P 2.8" ILI9341V + FT6336G (`LovyanGFX`), OTA host `esp32-s3-bedlight.local`.
- **Pinout**: MOSFET PWM 24kHz 10-bit `IO2` (LEDC ch2), IR `IO3`, Radar HLK-LD2410C UART `RX=44`/`TX=43` (`HLK_OUT=IO14`), Fan SSR `IO21`, Voice DF2301Q I2C `0x64` (`SDA=16`, `SCL=15`), SD_MMC 4-bit (`38,40,39,41,48,47`), WS2812 `IO42`, LCD BL `IO45` (LEDC ch6).
- **Cores & Layout**: Core 0 = network/Weather/Firebase (`FirebaseBridge.h`, `networkBackgroundWorker`); Core 1 = UI/Touch/Radar/IR/SD/PWM (`loop`). `src/main.cpp` + flat headers in `include/` (zero cycles). Keep `#pragma pack()` right after `#include <DFRobot_DF2301Q.h>` in `include/Config.h`.

## Cross-Repo Feature Wiring Maps (Read Before Cross-Repo Edits)
| Flow | Exact Touchpoints Across `bedlight` ↔ `esp32s3 fft` ↔ `vui vui` |
| :--- | :--- |
| **Add / Edit Setting** | `bedlight/include/Config.h` (`SystemSettings`) → `DeviceCore.h` (NVS load/save/reset/`adjustSettingRow`) → `EspNowLink.h` (both repos, if FFT-synced) → `Device.h` (`sendFftConfig`) → `DisplayTabs.h` (Tab 1/2) → `WebDashboard.h` (`buildStatusJson` + `handleWebSettings`) → `WebDashboardHtml.h` (Tab 1/5 HTML + `applyStatus` + `save*Settings`) → `FirebaseBridge.h` (`processPendingFirebaseCommands`) → `vui vui/js/bedlight.js` (`buildBedlightUI` Sub-Tab 1/5 + `blApplyStatus`) & `bedlight_tools.js` (`blSave*Settings`). |
| **Add / Edit FFT Telemetry or Sensor** | `esp32s3 fft/include/Config.h` + `EspNowLink.h` (both repos) → `esp32s3 fft/src/main.cpp` (`sendHealthPacket`/`sendEnvPacket`/`sendTelemetryPacket`) → `bedlight/src/main.cpp` (`onFftTelemetryRecv` + `processPendingFftTelemetry`) → `bedlight/include/WebDashboard.h` (`buildStatusJson`/`buildHealthJson`) → `WebDashboardHtml.h` (`applyStatus`) → `vui vui/js/bedlight.js` (`blApplyStatus`) & `bedlight_tools.js` (`blRenderHealth`). |
| **Add Button Action / Scene / IR** | `bedlight/include/Config.h` (`ButtonActionId`) → `DisplayDriver.h` (`getActionDesc`) → `Device.h` (`executeAction`) → `WebDashboardHtml.h` (`ACTIONS`) → `vui vui/js/bedlight.js` (`BL_ACTIONS`). |
| **Add Sleep / Env CSV Col or Chart** | `bedlight/include/SleepLogger.h` (`/logs/sleep.csv` 13-col, `/logs/sleep_sessions.csv` 10-col) → `WebDashboard.h` (CSV endpoints) → `WebDashboardHtml.h` (Logs JS) → `vui vui/js/bedlight_logs.js` (CSV parse + 3 canvases + KPI). |
| **Protocol & PWA Cache Invariants** | `EspNowLink.h` must match byte-for-byte across `bedlight` & `esp32s3 fft`; any edit in `vui vui` JS/HTML requires bumping `CACHE_NAME` in `sw.js` and `?v=` in `index.html`. |

## File & Section Map
<!-- AUTO-TOC:ORDER platformio.ini, include/Secrets.example.h, include/Config.h, include/EspNowLink.h, include/VietnameseFont.h, include/DisplayDriver.h, include/DisplayTabs.h, include/Storage.h, include/SleepLogger.h, include/BackupManager.h, include/DeviceCore.h, include/WeatherClient.h, include/Device.h, include/RadarControl.h, include/WebDashboardHtml.h, include/WebDashboard.h, include/FirebaseBridge.h, src/main.cpp -->
<!-- AUTO-TOC:DATA include/VietnameseFont.h -->
<!-- AUTO-TOC:DESC platformio.ini | Env esp32-s3-n16r8, lib_deps, espota esp32-s3-bedlight.local -->
<!-- AUTO-TOC:DESC include/Secrets.example.h | Template for local untracked include/Secrets.h -->
<!-- AUTO-TOC:DESC include/EspNowLink.h | Shared binary protocol with esp32s3 fft (#pragma pack(push,1)) -->
<!-- AUTO-TOC:DESC include/VietnameseFont.h | Embedded GFXfont bitmap data for Vietnamese UI text (no logic) -->
<!-- AUTO-TOC:START -->
| File | Lines | Key Symbols & Line Ranges (Auto-Synced) |
| :--- | :--- | :--- |
| `platformio.ini` | ~33 | Env esp32-s3-n16r8, lib_deps, espota esp32-s3-bedlight.local |
| `include/Secrets.example.h` | ~11 | Template for local untracked include/Secrets.h |
| `include/Config.h` | ~149 | Module (149 lines) |
| `include/EspNowLink.h` | ~148 | Shared binary protocol with esp32s3 fft (#pragma pack(push,1)): `EspNowCmdType`/`EspNowPowerMode`..`EspNowEnvPacket` (`L37-L148`) |
| `include/VietnameseFont.h` | ~1326 | Embedded GFXfont bitmap data for Vietnamese UI text (no logic) |
| `include/DisplayDriver.h` | ~261 | `uiRgb` (`L12`), `DashboardCache` (`L150`), `ActionDesc` (`L214`), `SettingsLiveCache` (`L223`), `FftTabCache` (`L231`) |
| `include/DisplayTabs.h` | ~131 | `TouchAction` (`L52`) |
| `include/Storage.h` | ~78 | Module (78 lines) |
| `include/SleepLogger.h` | ~134 | `SleepRadarWindow` (`L22`), `SleepSessionTracker` (`L55`) |
| `include/BackupManager.h` | ~58 | Config/data (58 lines) |
| `include/DeviceCore.h` | ~153 | Module (153 lines) |
| `include/WeatherClient.h` | ~66 | `WeatherCacheFile` (`L36`) |
| `include/Device.h` | ~89 | `TimePeriod` (`L27`) |
| `include/RadarControl.h` | ~46 | Config/data (46 lines) |
| `include/WebDashboardHtml.h` | ~128 | `getTok`..`upOta` (`L79-L128`) |
| `include/WebDashboard.h` | ~135 | Module (135 lines) |
| `include/FirebaseBridge.h` | ~55 | Config/data (55 lines) |
| `src/main.cpp` | ~1522 | `onFftTelemetryRecv`/`onBedlightEspNowSend`..`processPendingFftTelemetry` (`L56-L341`), `isRepeatableButtonAction`/`isRepeatableTouchAction`..`setup` (`L342-L588`), `handleFftLinkTimeout`..`handleTouchInput` (`L589-L1189`), `handleIrInput`/`handleVoiceInput`..`renderActiveScreenTab` (`L1190-L1435`), `handlePeriodicSdAndCacheFlush`..`loop` (`L1436-L1522`) |
| `include/AppTypes.h` | ~198 | `SleepDetectState`/`SystemSettings`..`ButtonActionId` (`L8-L171`), `IrKeyItem`..`isCrashResetCode` (`L172-L198`) |
| `include/CommandRouter.h` | ~36 | Config/data (36 lines) |
| `include/HardwarePins.h` | ~124 | Module (124 lines) |
| `src/AppState.cpp` | ~161 | `fbNoteActiveWindow`/`noteUserAwakeInteraction`..`appendHealthEvent` (`L69-L161`) |
| `src/BackupManager.cpp` | ~421 | `setCloudBackupStatus`/`getCloudBackupStatus`..`saveBackupMetaDoc` (`L5-L167`), `hasBackupForDateSlot`..`processPendingCloudBackupWrite` (`L168-L421`) |
| `src/CommandRouter.cpp` | ~431 | `cmdJsonInt`/`cmdParseBool`..`applyScreenCmd` (`L13-L198`), `cmdApplySettingsPatch`..`cmdApplyIrAction` (`L199-L357`), `cmdApplyLogsClear`..`saveLocationConfigToSD` (`L358-L431`) |
| `src/Device.cpp` | ~725 | `syncNTPTime`/`fetchCurrentTime`..`updateLightFade` (`L10-L199`), `turnOnLightOnly`/`systemTurnON`..`sendFftCommand` (`L200-L409`), `setAutoModeEnabled`/`toggleAutoMode`..`stepScreenTab` (`L410-L572`), `executeAction` (`L573-L725`) |
| `src/DeviceCore.cpp` | ~430 | `loadIrCodesFromPrefsSafely`..`loadSettingsFromNVS` (`L5-L149`), `saveAutoModeToNVS`/`saveWeatherLocToNVS`..`resetSleepSettingsToDefault` (`L150-L290`), `resetLuxSettingsToDefault`/`stepScheduleTime15m`..`toggleFan` (`L291-L430`) |
| `src/DisplayDriver.cpp` | ~517 | `initBacklight`/`setBacklight`..`getTouch` (`L5-L160`), `getWeatherDesc`/`getDayPeriod`..`getActionDesc` (`L161-L337`), `resetDashboardCache`/`isStepActionId`..`drawDashboardSlot` (`L338-L517`) |
| `src/DisplayTabs.cpp` | ~1882 | `drawSettingsTab` (`L450-L687`), `drawFftControlTab` (`L688-L959`), `drawRemoteSetupTab`/`drawButtonEditorTab`..`getShortWeatherText` (`L960-L1181`), `drawWeatherForecastTab` (`L1182-L1401`), `drawHealthMonitorTab`..`checkTouchAction` (`L1402-L1794`), `adjustSettingRow` (`L1795-L1882`) |
| `src/FirebaseBridge.cpp` | ~1057 | `fbEnqueueCmd`..`performCloudBackupToPsram` (`L16-L261`), `unifiedNetworkTask` (`L262-L642`), `processPendingFirebaseCommands`..`syncFirebaseOutgoingSnapshots` (`L643-L1057`) |
| `src/RadarControl.cpp` | ~1030 | `pollRadarUART`..`processRadarPresenceAndCountdown` (`L9-L297`), `processScheduleTransitions`..`processClimateFanAutomation` (`L298-L526`), `setSleepTimerMinutes`/`processSleepTimer`..`LuxCalSession` (`L527-L702`), `restorePreCalibrationState`/`updateRoomLuxFromEnvPacket`..`processLuxCalibration` (`L703-L891`), `computeAdaptiveLampTarget`..`processLuxAdaptiveAutomation` (`L892-L1030`) |
| `src/SleepLogger.cpp` | ~604 | `isDistInSleepZone`/`isNightSleepWindow`..`persistSleepSessionRecord` (`L77-L216`), `dismissActiveSleepSession`..`deleteSleepSessionFromCsv` (`L217-L533`), `processPendingHealthLogWrites`..`clearHealthLogsAll` (`L534-L604`) |
| `src/Storage.cpp` | ~533 | `GIFOpenFile`/`GIFCloseFile`..`loadConfigFromSD` (`L6-L247`), `initSDCard`/`stopGifPlayer`..`startGifAtIndex` (`L248-L397`), `startRandomGif`/`startSpecificGifPath`..`updateGifScreen` (`L398-L533`) |
| `src/WeatherClient.cpp` | ~801 | `calcDayOfWeek`/`wxDaysFromCivil`..`fetchMetNorwayForCoords` (`L8-L243`), `fetchWeatherForCoords`/`getFavLocCountSafe`..`saveWeatherCacheOnCore1` (`L244-L430`), `loadWeatherCacheOnCore1`/`fetchFavWeather`..`buildFavoritesJson` (`L431-L615`), `saveFavoritesToNVSAndSD`/`applyFavoritesJson`..`loadFavoritesFromSDIfEmpty` (`L616-L801`) |
| `src/WebDashboard.cpp` | ~1535 | `constantTimeStrEq`/`isDeviceTokenStringValid`..`buildStatusJson` (`L17-L276`), `buildHealthJson`/`handleWebStatus`..`buildIrListJson` (`L277-L514`), `handleWebIrList`/`handleWebIrAction`..`streamCsvTailResponse` (`L515-L735`), `handleWebLogs`/`handleWebSleepSessions`..`handleWebFavoritesPost` (`L736-L961`), `handleWebIrExport`/`handleWebIrImport`..`ensureParentDirsOnSD` (`L962-L1188`), `getMimeType`/`serveStaticFromSD`..`initWebDashboard` (`L1189-L1535`) |
<!-- AUTO-TOC:END -->
