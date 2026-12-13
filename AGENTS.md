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
| `include/Config.h` | ~137 | Module (137 lines) |
| `include/EspNowLink.h` | ~142 | Shared binary protocol with esp32s3 fft (#pragma pack(push,1)): `EspNowCmdType`/`EspNowPowerMode`..`EspNowEnvPacket` (`L34-L142`) |
| `include/VietnameseFont.h` | ~1326 | Embedded GFXfont bitmap data for Vietnamese UI text (no logic) |
| `include/DisplayDriver.h` | ~217 | `DashboardCache` (`L115`), `ActionDesc` (`L178`), `SettingsLiveCache` (`L187`), `FftTabCache` (`L195`) |
| `include/DisplayTabs.h` | ~129 | `TouchAction` (`L52`) |
| `include/Storage.h` | ~78 | Module (78 lines) |
| `include/SleepLogger.h` | ~132 | `SleepRadarWindow` (`L21`), `SleepSessionTracker` (`L54`) |
| `include/BackupManager.h` | ~58 | Config/data (58 lines) |
| `include/DeviceCore.h` | ~151 | Module (151 lines) |
| `include/WeatherClient.h` | ~66 | `WeatherCacheFile` (`L36`) |
| `include/Device.h` | ~89 | `TimePeriod` (`L27`) |
| `include/RadarControl.h` | ~31 | Config/data (31 lines) |
| `include/WebDashboardHtml.h` | ~128 | `getTok`..`upOta` (`L79-L128`) |
| `include/WebDashboard.h` | ~135 | Module (135 lines) |
| `include/FirebaseBridge.h` | ~55 | Config/data (55 lines) |
| `src/main.cpp` | ~1440 | `onFftTelemetryRecv`/`onBedlightEspNowSend`..`processPendingFftTelemetry` (`L54-L329`), `isRepeatableButtonAction`/`isRepeatableTouchAction`..`setup` (`L330-L576`), `handleFftLinkTimeout`..`handleTouchInput` (`L577-L1115`), `handleIrInput`/`handleVoiceInput`..`renderActiveScreenTab` (`L1116-L1355`), `handlePeriodicSdAndCacheFlush`..`loop` (`L1356-L1440`) |
| `include/AppTypes.h` | ~190 | `SleepDetectState`/`SystemSettings`..`ButtonActionId` (`L8-L163`), `IrKeyItem`..`isCrashResetCode` (`L164-L190`) |
| `include/CommandRouter.h` | ~36 | Config/data (36 lines) |
| `include/HardwarePins.h` | ~115 | Module (115 lines) |
| `src/AppState.cpp` | ~161 | `fbNoteActiveWindow`/`noteUserAwakeInteraction`..`appendHealthEvent` (`L69-L161`) |
| `src/BackupManager.cpp` | ~421 | `setCloudBackupStatus`/`getCloudBackupStatus`..`saveBackupMetaDoc` (`L5-L167`), `hasBackupForDateSlot`..`processPendingCloudBackupWrite` (`L168-L421`) |
| `src/CommandRouter.cpp` | ~402 | `cmdJsonInt`/`cmdParseBool`..`applyScreenCmd` (`L13-L188`), `cmdApplySettingsPatch`..`cmdApplyIrAction` (`L189-L328`), `cmdApplyLogsClear`..`saveLocationConfigToSD` (`L329-L402`) |
| `src/Device.cpp` | ~697 | `syncNTPTime`/`fetchCurrentTime`..`updateLightFade` (`L9-L189`), `turnOnLightOnly`/`systemTurnON`..`sendFftCommand` (`L190-L390`), `setAutoModeEnabled`/`toggleAutoMode`..`stepScreenTab` (`L391-L544`), `executeAction` (`L545-L697`) |
| `src/DeviceCore.cpp` | ~399 | `loadIrCodesFromPrefsSafely`..`saveAutoModeToNVS` (`L5-L148`), `saveWeatherLocToNVS`/`saveBedWifiChannelIfChanged`..`cieLstarToLuminance` (`L149-L291`), `ciePerceptualToDuty10`/`getCieDutyLut`..`toggleFan` (`L292-L399`) |
| `src/DisplayDriver.cpp` | ~423 | `initBacklight`/`setBacklight`..`getTouch` (`L5-L160`), `getWeatherDesc`/`getDayPeriod`..`getActionDesc` (`L161-L337`), `resetDashboardCache`..`drawDashboardSlot` (`L338-L423`) |
| `src/DisplayTabs.cpp` | ~1816 | `drawSettingsTab`..`drawFftControlTab` (`L466-L915`), `drawRemoteSetupTab`..`drawMiniWeatherIcon` (`L916-L1141`), `getShortWeatherText`..`drawWeatherForecastTab` (`L1142-L1364`), `drawHealthMonitorTab`..`checkTouchAction` (`L1365-L1736`), `adjustSettingRow` (`L1737-L1816`) |
| `src/FirebaseBridge.cpp` | ~1043 | `fbEnqueueCmd`..`performCloudBackupToPsram` (`L16-L261`), `unifiedNetworkTask` (`L262-L642`), `processPendingFirebaseCommands`..`syncFirebaseOutgoingSnapshots` (`L643-L1043`) |
| `src/RadarControl.cpp` | ~669 | `pollRadarUART`..`processRadarPresenceAndCountdown` (`L9-L297`), `processScheduleTransitions`..`processClimateFanAutomation` (`L298-L517`), `setSleepTimerMinutes`/`processSleepTimer`..`updateRainAlertRgbPulse` (`L518-L669`) |
| `src/SleepLogger.cpp` | ~595 | `isDistInSleepZone`/`isNightSleepWindow`..`persistSleepSessionRecord` (`L72-L211`), `dismissActiveSleepSession`..`deleteSleepSessionFromCsv` (`L212-L524`), `processPendingHealthLogWrites`..`clearHealthLogsAll` (`L525-L595`) |
| `src/Storage.cpp` | ~533 | `GIFOpenFile`/`GIFCloseFile`..`loadConfigFromSD` (`L6-L247`), `initSDCard`/`stopGifPlayer`..`startGifAtIndex` (`L248-L397`), `startRandomGif`/`startSpecificGifPath`..`updateGifScreen` (`L398-L533`) |
| `src/WeatherClient.cpp` | ~796 | `calcDayOfWeek`/`wxDaysFromCivil`..`fetchMetNorwayForCoords` (`L8-L240`), `fetchWeatherForCoords`..`fetchWeather` (`L241-L382`), `saveWeatherCacheOnCore1`/`loadWeatherCacheOnCore1`..`getWeatherSnapshot` (`L383-L531`), `getFavWeatherSnapshot`/`getActiveWeatherTabSnapshot`..`applyFavoritesJson` (`L532-L773`), `loadFavoritesFromNVS`..`loadFavoritesFromSDIfEmpty` (`L774-L796`) |
| `src/WebDashboard.cpp` | ~1515 | `constantTimeStrEq`/`isDeviceTokenStringValid`..`buildStatusJson` (`L17-L262`), `buildHealthJson`/`handleWebStatus`..`buildIrListJson` (`L263-L501`), `handleWebIrList`/`handleWebIrAction`..`streamCsvTailResponse` (`L502-L722`), `handleWebLogs`/`handleWebSleepSessions`..`handleWebFavoritesPost` (`L723-L948`), `handleWebIrExport`/`handleWebIrImport`..`ensureParentDirsOnSD` (`L949-L1175`), `getMimeType`/`serveStaticFromSD`..`initWebDashboard` (`L1176-L1515`) |
<!-- AUTO-TOC:END -->
