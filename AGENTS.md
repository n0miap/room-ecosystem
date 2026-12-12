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
| `platformio.ini` | ~32 | Env esp32-s3-n16r8, lib_deps, espota esp32-s3-bedlight.local |
| `include/Secrets.example.h` | ~4 | Template for local untracked include/Secrets.h |
| `include/Config.h` | ~545 | `SleepDetectState`/`noteUserAwakeInteraction`..`WeatherInfo` (`L126-L268`), `getUpcomingRainAlertPct`/`RuntimeNetConfig`..`appendHealthEvent` (`L269-L448`), `ButtonActionId`..`IrKeyItem` (`L449-L545`) |
| `include/EspNowLink.h` | ~142 | Shared binary protocol with esp32s3 fft (#pragma pack(push,1)): `EspNowCmdType`/`EspNowPowerMode`..`EspNowEnvPacket` (`L34-L142`) |
| `include/VietnameseFont.h` | ~1326 | Embedded GFXfont bitmap data for Vietnamese UI text (no logic) |
| `include/DisplayDriver.h` | ~591 | `initBacklight`/`setBacklight`..`getTouch` (`L64-L231`), `getWeatherDesc`/`getDayPeriod`..`drawWeatherConditionIcon` (`L232-L374`), `DashboardCache`/`ActionDesc`..`resetDashboardCache` (`L375-L514`), `drawRstButton`..`drawDashboardSlot` (`L515-L591`) |
| `include/DisplayTabs.h` | ~1819 | `drawSettingsTab`..`drawFftControlTab` (`L469-L922`), `drawRemoteSetupTab`..`drawMiniWeatherIcon` (`L923-L1148`), `getShortWeatherText`..`drawWeatherForecastTab` (`L1149-L1372`), `drawHealthMonitorTab`..`TouchAction` (`L1373-L1650`), `checkTouchAction` (`L1651-L1819`) |
| `include/Storage.h` | ~555 | `GIFOpenFile`/`GIFCloseFile`..`loadConfigFromSD` (`L31-L269`), `initSDCard`/`stopGifPlayer`..`startGifAtIndex` (`L270-L418`), `startRandomGif`/`startSpecificGifPath`..`updateGifScreen` (`L419-L555`) |
| `include/SleepLogger.h` | ~672 | `SleepRadarWindow`/`isDistInSleepZone`..`SleepSessionTracker` (`L78-L233`), `persistSleepSessionRecord`..`deleteSleepSessionFromCsv` (`L234-L600`), `processPendingHealthLogWrites`..`clearHealthLogsAll` (`L601-L672`) |
| `include/BackupManager.h` | ~424 | `setCloudBackupStatus`/`getCloudBackupStatus`..`saveBackupMetaDoc` (`L21-L171`), `hasBackupForDateSlot`..`processPendingCloudBackupWrite` (`L172-L424`) |
| `include/DeviceCore.h` | ~566 | `loadIrCodesFromPrefsSafely`..`saveAutoModeToNVS` (`L102-L242`), `saveWeatherLocToNVS`/`saveBedWifiChannelIfChanged`..`adjustSettingRow` (`L243-L450`), `cieLstarToLuminance`/`ciePerceptualToDuty10`..`toggleFan` (`L451-L566`) |
| `include/WeatherClient.h` | ~790 | `calcDayOfWeek`/`wxDaysFromCivil`..`fetchMetNorwayForCoords` (`L9-L235`), `fetchWeatherForCoords`..`fetchWeather` (`L236-L377`), `WeatherCacheFile`/`saveWeatherCacheOnCore1`..`fetchFavWeather` (`L378-L518`), `getWeatherSnapshot`/`getFavWeatherSnapshot`..`applyFavoritesJson` (`L519-L766`), `loadFavoritesFromNVS`..`loadFavoritesFromSDIfEmpty` (`L767-L790`) |
| `include/Device.h` | ~696 | `syncNTPTime`/`fetchCurrentTime`..`updateLightFade` (`L10-L193`), `turnOnLightOnly`/`systemTurnON`..`sendFftCommand` (`L194-L394`), `setAutoModeEnabled`/`toggleAutoMode`..`stepScreenTab` (`L395-L541`), `executeAction` (`L542-L696`) |
| `include/RadarControl.h` | ~669 | `pollRadarUART`..`processRadarPresenceAndCountdown` (`L9-L295`), `processScheduleTransitions`..`processClimateFanAutomation` (`L296-L516`), `setSleepTimerMinutes`/`processSleepTimer`..`updateRainAlertRgbPulse` (`L517-L669`) |
| `include/WebDashboardHtml.h` | ~1559 | `Tab 0: ĐIỀU KHIỂN`/`Tab 1: CÀI ĐẶT`..`Tab 4: NHẬT KÝ & BIỂU ĐỒ` (`L73-L336`), `Tab 5: CÀI ĐẶT FFT`..`Tab 6: THỜI TIẾT (2 NHÁNH)` (`L337-L664`), `refreshStatus`..`saveFavLocs` (`L665-L886`), `renderFavCards`..`importIr` (`L887-L1108`), `loadGifs`..`renderChartsOnly` (`L1109-L1373`), `renderLogKpiCards`..`clearSleepSessions` (`L1374-L1559`) |
| `include/WebDashboard.h` | ~1662 | `sanitizeGifFilename`..`buildHealthJson` (`L39-L311`), `handleWebStatus`/`buildWeatherJson`..`applyScreenCmd` (`L312-L532`), `handleWebScreen`/`handleWebSettings`..`handleWebGifRaw` (`L533-L768`), `handleWebGifUploadData`/`handleWebGifDelete`..`handleWebBackupRunCloud` (`L769-L988`), `handleWebBackupDownload`/`handleWebBackupUploadData`..`handleWebIrImport` (`L989-L1224`), `wdJsonInt`/`handleWebSocketEvent`..`handleWebWwwUploadData` (`L1225-L1446`), `handleWebOtaUploadData`..`initWebDashboard` (`L1447-L1662`) |
| `include/FirebaseBridge.h` | ~1135 | `fbJsonInt`/`fbEnqueueCmd`..`performCloudBackupToPsram` (`L21-L295`), `firebaseBridgeTask` (`L296-L610`), `processPendingFirebaseCommands` (`L611-L849`), `syncFirebaseOutgoingSnapshots` (`L850-L1135`) |
| `src/main.cpp` | ~1482 | `onFftTelemetryRecv`/`onBedlightEspNowSend`..`processPendingFftTelemetry` (`L39-L313`), `isRepeatableButtonAction`/`isRepeatableTouchAction`..`setup` (`L314-L536`), `loop` (`L537-L1220`), `3. Xử lý Remote IR`..`7. Cập nhật Màn hình theo Tab hiện …` (`L1221-L1452`), `8. Lưu cache thời tiết & ghi log gi…`..`9. Xử lý Sleep Timer & Tự động chuy…` (`L1453-L1482`) |
<!-- AUTO-TOC:END -->
