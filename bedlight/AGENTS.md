# Bedlight Hub — Codebase Table of Contents (`AGENTS.md`)

> Consult this map & the **Cross-Repo Feature Wiring Maps** first; read target blocks in 1 shot instead of tiny 15–50L probes. Lines inside `AUTO-TOC` are auto-synced by `toc-guard`.

## Hardware & Runtime Overview
- **MCU / Board**: ESP32-S3 N16R8 (`qio_opi`, 16MB Flash, OPI PSRAM), LCDWiki ES3C28P 2.8" ILI9341V + FT6336G (`LovyanGFX`), OTA host `esp32-s3-bedlight.local`.
- **Pinout**: MOSFET PWM 24kHz 10-bit `IO2` (LEDC ch2), IR `IO3`, Radar HLK-LD2410C UART `RX=44`/`TX=43` (`HLK_OUT=IO14`), Fan SSR `IO21`, Voice DF2301Q I2C `0x64` (`SDA=16`, `SCL=15`), SD_MMC 4-bit (`38,40,39,41,48,47`), WS2812 `IO42`, LCD BL `IO45` (LEDC ch6).
- **Cores & Layout**: Core 0 = network/Weather/Firebase (`FirebaseBridge.h`, `networkBackgroundWorker`); Core 1 = UI/Touch/Radar/IR/SD/PWM (`loop`). `src/main.cpp` + flat headers in `include/` (zero cycles). Keep `#pragma pack()` right after `#include <DFRobot_DF2301Q.h>` in `include/Config.h`.

## Cross-Repo Feature Wiring Maps (Read Before Cross-Repo Edits)
| Flow | Exact Touchpoints Across `bedlight` ↔ `esp32s3-fft` ↔ `ee-lab-pwa` |
| :--- | :--- |
| **Add / Edit Setting** | `bedlight/include/Config.h` (`SystemSettings`) → `DeviceCore.h` (NVS load/save/reset/`adjustSettingRow`) → `EspNowLink.h` (both repos, if FFT-synced) → `Device.h` (`sendFftConfig`) → `DisplayTabs.h` (Tab 1/2) → `WebDashboard.h` (`buildStatusJson` + `handleWebSettings`) → `WebDashboardHtml.h` (Tab 1/5 HTML + `applyStatus` + `save*Settings`) → `FirebaseBridge.h` (`processPendingFirebaseCommands`) → `ee-lab-pwa/js/bedlight.js` (`buildBedlightUI` Sub-Tab 1/5 + `blApplyStatus`) & `bedlight_tools.js` (`blSave*Settings`). |
| **Add / Edit FFT Telemetry or Sensor** | `esp32s3-fft/include/Config.h` + `EspNowLink.h` (both repos) → `esp32s3-fft/src/main.cpp` (`sendHealthPacket`/`sendEnvPacket`/`sendTelemetryPacket`) → `bedlight/src/main.cpp` (`onFftTelemetryRecv` + `processPendingFftTelemetry`) → `bedlight/include/WebDashboard.h` (`buildStatusJson`/`buildHealthJson`) → `WebDashboardHtml.h` (`applyStatus`) → `ee-lab-pwa/js/bedlight.js` (`blApplyStatus`) & `bedlight_tools.js` (`blRenderHealth`). |
| **Add Button Action / Scene / IR** | `bedlight/include/Config.h` (`ButtonActionId`) → `DisplayDriver.h` (`getActionDesc`) → `Device.h` (`executeAction`) → `WebDashboardHtml.h` (`ACTIONS`) → `ee-lab-pwa/js/bedlight.js` (`BL_ACTIONS`). |
| **Add Sleep / Env CSV Col or Chart** | `bedlight/include/SleepLogger.h` (`/logs/sleep.csv` 13-col, `/logs/sleep_sessions.csv` 10-col) → `WebDashboard.h` (CSV endpoints) → `WebDashboardHtml.h` (Logs JS) → `ee-lab-pwa/js/bedlight_logs.js` (CSV parse + 3 canvases + KPI). |
| **Protocol & PWA Cache Invariants** | `EspNowLink.h` must match byte-for-byte across `bedlight` & `esp32s3-fft`; any edit in `ee-lab-pwa` JS/HTML requires bumping `CACHE_NAME` in `sw.js` and `?v=` in `index.html`. |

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
| `include/Config.h` | ~160 | Module (160 lines) |
| `include/EspNowLink.h` | ~161 | Shared binary protocol with esp32s3 fft (#pragma pack(push,1)): `EspNowCmdType`/`EspNowPowerMode`..`EspNowEnvPacket` (`L40-L161`) |
| `include/VietnameseFont.h` | ~1326 | Embedded GFXfont bitmap data for Vietnamese UI text (no logic) |
| `include/DisplayDriver.h` | ~265 | `uiRgb` (`L12`), `DashboardCache` (`L150`), `ActionDesc` (`L215`), `SettingsLiveCache` (`L224`), `FftTabCache` (`L232`) |
| `include/DisplayTabs.h` | ~133 | `TouchAction` (`L52`) |
| `include/Storage.h` | ~78 | Module (78 lines) |
| `include/SleepLogger.h` | ~134 | `SleepRadarWindow` (`L22`), `SleepSessionTracker` (`L55`) |
| `include/BackupManager.h` | ~58 | Config/data (58 lines) |
| `include/DeviceCore.h` | ~160 | Module (160 lines) |
| `include/WeatherClient.h` | ~66 | `WeatherCacheFile` (`L36`) |
| `include/Device.h` | ~95 | `TimePeriod` (`L29`) |
| `include/RadarControl.h` | ~66 | Module (66 lines) |
| `include/WebDashboardHtml.h` | ~186 | `swTab`..`upOta` (`L120-L186`) |
| `include/WebDashboard.h` | ~135 | Module (135 lines) |
| `include/FirebaseBridge.h` | ~55 | Config/data (55 lines) |
| `src/main.cpp` | ~1552 | `onFftTelemetryRecv`/`onBedlightEspNowSend`..`processPendingFftTelemetry` (`L56-L349`), `isRepeatableButtonAction`/`isRepeatableTouchAction`..`setup` (`L350-L596`), `handleFftLinkTimeout`..`handleTouchInput` (`L597-L1216`), `handleIrInput`/`handleVoiceInput`..`renderActiveScreenTab` (`L1217-L1465`), `handlePeriodicSdAndCacheFlush`..`loop` (`L1466-L1552`) |
| `include/AppTypes.h` | ~341 | `SleepDetectState`/`SystemSettings`..`LuxLearnGapCluster` (`L9-L148`), `LuxLearnSamplePt`/`LuxLearnPeriodData`..`ButtonActionId` (`L149-L314`), `IrKeyItem`..`isCrashResetCode` (`L315-L341`) |
| `include/CommandRouter.h` | ~36 | Config/data (36 lines) |
| `include/HardwarePins.h` | ~179 | Module (179 lines) |
| `src/AppState.cpp` | ~161 | `fbNoteActiveWindow`/`noteUserAwakeInteraction`..`appendHealthEvent` (`L69-L161`) |
| `src/BackupManager.cpp` | ~421 | `setCloudBackupStatus`/`getCloudBackupStatus`..`saveBackupMetaDoc` (`L5-L167`), `hasBackupForDateSlot`..`processPendingCloudBackupWrite` (`L168-L421`) |
| `src/CommandRouter.cpp` | ~560 | `cmdJsonInt`/`cmdParseBool`..`applySceneCmd` (`L13-L162`), `applyScreenCmd`..`cmdApplySettingsPatch` (`L163-L430`), `cmdApplySlotsPatch`/`cmdApplyIrAction`..`saveLocationConfigToSD` (`L431-L560`) |
| `src/Device.cpp` | ~913 | `syncNTPTime`/`fetchCurrentTime`..`updateLightFade` (`L10-L238`), `turnOnLightOnly`/`systemTurnON`..`sendFftCommand` (`L239-L471`), `setAutoModeEnabled`/`toggleAutoMode`..`setFftTempManual` (`L472-L650`), `setFftManualPower`/`setFftManualBrightness`..`executeAction` (`L651-L913`) |
| `src/DeviceCore.cpp` | ~623 | `loadIrCodesFromPrefsSafely`..`loadSettingsFromNVS` (`L5-L200`), `saveAutoModeToNVS`/`saveWeatherLocToNVS`..`resetFftSettingsToDefault` (`L201-L346`), `resetClimateSettingsToDefault`/`resetSleepSettingsToDefault`..`loadLuxLearnFromNVS` (`L347-L486`), `saveLuxLearnToNVS`/`stepScheduleTime15m`..`toggleFan` (`L487-L623`) |
| `src/DisplayDriver.cpp` | ~539 | `initBacklight`/`setBacklight`..`getTouch` (`L6-L161`), `getWeatherDesc`/`getDayPeriod`..`getActionDesc` (`L162-L340`), `resetDashboardCache`/`isStepActionId`..`drawDashboardSlot` (`L341-L539`) |
| `src/DisplayTabs.cpp` | ~1923 | `drawSettingsTab` (`L466-L706`), `drawFftControlTab` (`L707-L998`), `drawRemoteSetupTab`/`drawButtonEditorTab`..`getShortWeatherText` (`L999-L1220`), `drawWeatherForecastTab` (`L1221-L1440`), `drawHealthMonitorTab`..`checkTouchAction` (`L1441-L1835`), `adjustSettingRow` (`L1836-L1923`) |
| `src/FirebaseBridge.cpp` | ~1069 | `fbEnqueueCmd`..`performCloudBackupToPsram` (`L16-L265`), `unifiedNetworkTask` (`L266-L646`), `processPendingFirebaseCommands`..`syncFirebaseOutgoingSnapshots` (`L647-L1069`) |
| `src/RadarControl.cpp` | ~2032 | `pollRadarUART`..`processRadarPresenceAndCountdown` (`L10-L313`), `getLampOffCutoffLux`..`processClimateFanAutomation` (`L314-L571`), `setSleepTimerMinutes`/`processSleepTimer`..`evalLampSelfLux` (`L572-L817`), `enforceMonotonicPct`/`getNightCurveBlend`..`processLuxCalibration` (`L818-L1120`), `computeAdaptiveLampTarget`/`computeAdaptiveFftHw`..`luminanceToCieLstarPct` (`L1121-L1434`), `recordLuxLearnSample` (`L1435-L1689`), `processLuxLearning`..`applyLuxLearnAction` (`L1690-L2032`) |
| `src/SleepLogger.cpp` | ~604 | `isDistInSleepZone`/`isNightSleepWindow`..`persistSleepSessionRecord` (`L77-L216`), `dismissActiveSleepSession`..`deleteSleepSessionFromCsv` (`L217-L533`), `processPendingHealthLogWrites`..`clearHealthLogsAll` (`L534-L604`) |
| `src/Storage.cpp` | ~533 | `GIFOpenFile`/`GIFCloseFile`..`loadConfigFromSD` (`L6-L247`), `initSDCard`/`stopGifPlayer`..`startGifAtIndex` (`L248-L397`), `startRandomGif`/`startSpecificGifPath`..`updateGifScreen` (`L398-L533`) |
| `src/WeatherClient.cpp` | ~801 | `calcDayOfWeek`/`wxDaysFromCivil`..`fetchMetNorwayForCoords` (`L8-L243`), `fetchWeatherForCoords`/`getFavLocCountSafe`..`saveWeatherCacheOnCore1` (`L244-L430`), `loadWeatherCacheOnCore1`/`fetchFavWeather`..`buildFavoritesJson` (`L431-L615`), `saveFavoritesToNVSAndSD`/`applyFavoritesJson`..`loadFavoritesFromSDIfEmpty` (`L616-L801`) |
| `src/WebDashboard.cpp` | ~1684 | `constantTimeStrEq`/`isDeviceTokenStringValid`..`buildStatusJson` (`L17-L419`), `buildHealthJson`/`handleWebStatus`..`buildIrListJson` (`L420-L657`), `handleWebIrList`/`handleWebIrAction`..`streamCsvTailResponse` (`L658-L878`), `handleWebLogs`/`handleWebSleepSessions`..`handleWebFavoritesPost` (`L879-L1104`), `handleWebIrExport`/`handleWebIrImport`..`ensureParentDirsOnSD` (`L1105-L1331`), `getMimeType`/`serveStaticFromSD`..`initWebDashboard` (`L1332-L1684`) |

> **Graphify (AST)**: 490 nodes · 1341 edges · 21 communities | Top hubs: `handleTouchInput()` (37), `DashboardCache` (36), `sendFftCommand()` (31), `LuxCalSession` (26), `processPendingFirebaseCommands()` (26)
<!-- AUTO-TOC:END -->
