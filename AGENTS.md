# Bedlight Hub — Codebase Table of Contents (`AGENTS.md`)

> Read this map first to jump straight to `read_file(StartLine, EndLine)` instead of scanning the repo. Keep line ranges approximate (~±30 lines); update this file when adding/removing files, changing APIs/packets/features, or shifting major sections by >40 lines.

## Hardware & Runtime Overview
- **MCU / Board**: ESP32-S3 N16R8 (`qio_opi`, 16MB Flash, OPI PSRAM), LCDWiki ES3C28P 2.8" ILI9341V + FT6336G (`LovyanGFX`), OTA host `esp32-s3-bedlight.local`.
- **Pinout**: MOSFET PWM 24kHz 10-bit `IO2` (LEDC ch2), IR `IO3`, Radar HLK-LD2410C UART `RX=44`/`TX=43` (`HLK_OUT=IO14`), Fan SSR `IO21`, Voice DF2301Q I2C `0x64` (`SDA=16`, `SCL=15`), SD_MMC 4-bit (`38,40,39,41,48,47`), WS2812 `IO42`, LCD BL `IO45` (LEDC ch6).
- **Cores**: Core 0 = network/Weather/Firebase (`FirebaseBridge.h`, `networkBackgroundWorker`); Core 1 = UI/Touch/Radar/IR/SD/PWM (`loop`).
- **Layout**: `src/main.cpp` is the sole file in `src/`; all headers live flat in `include/` (strict top-down DAG, zero cycles).

## File & Section Map
| File | Lines | Role & Key Sections (Approximate Ranges) |
| :--- | :--- | :--- |
| `platformio.ini` | ~32 | Env `esp32-s3-n16r8`, `lib_deps`, `upload_protocol = espota`, `upload_port = esp32-s3-bedlight.local` |
| `include/Secrets.example.h` | ~4 | Template for local untracked `include/Secrets.h` (Wi-Fi & Firebase secrets) |
| `include/Config.h` | ~525 | Pinout & PWM/Radar/Climate defaults (`L1-L125`), `SleepDetectState` (`L126-L138`), `SystemSettings` (`L167-L196`), `WeatherInfo`/`RuntimeNetConfig`/`FavLocationItem` (`L217-L339`), `HealthLogEntry`/`appendHealthEvent` (`L340-L425`), `ButtonActionId` (`L429-L476`), `IrKeyItem` (`L482-L525`). *Keep `#pragma pack()` right after `<DFRobot_DF2301Q.h>` (`L19-L20`).* |
| `include/EspNowLink.h` | ~140 | Shared binary protocol with `esp32s3 fft`: `ENV_FLAG_*`, `EspNowCmdType`, `EspNowPowerMode`, `EspNowCommandPacket`, `EspNowTelemetryPacket`, `EspNowConfigPacket`, `EspNowHealthPacket`, `EspNowEnvPacket` (`#pragma pack(push,1)`). |
| `include/VietnameseFont.h` | ~1326 | Embedded GFXfont bitmap data for Vietnamese UI text (no logic). |
| `include/DisplayDriver.h` | ~591 | `LGFX` SPI/ILI9341V config (`L12-L53`), BL LEDC ch6 (`L54-L84`), FT6336G touch (`L85-L242`), Day/Weather icons (`L243-L371`), Caches, `getActionDesc`, `drawRstButton`, `drawDashboardSlot` (`L372-L591`). |
| `include/DisplayTabs.h` | ~1819 | Tab 0 Dashboard (`L7-L458`), Tab 1 Settings (`L461-L658`), Tab 2 FFT Control (`L661-L912`), Tab 3 IR/Button Editor (`L915-L1095`), Tab 4 Weather 7-day (`L1098-L1362`), Health Monitor tab (`L1365-L1562`), `TouchAction` & touch hit-testing (`L1563-L1819`). |
| `include/Storage.h` | ~555 | GIF state & `AnimatedGIF` callbacks (`L11-L129`), SD mount & `/config.txt` (`L130-L309`), GIF screensaver + HUD (`L310-L555`). |
| `include/SleepLogger.h` | ~672 | `/logs/sleep.csv` 13-col 1-min logger (`L9-L74`), `SleepRadarWindow`/`feedSleepRadarFrame`/`isNightSleepWindow` (`L78-L151`), `SleepSessionTracker`/`accumulateSleepEnvSample`/`persistSleepSessionRecord` (`L152-L290`), `dismissActiveSleepSession`/`deleteSleepSessionFromCsv` (`L291-L360`), 4-state `updateSleepSessionTracker` (`L361-L600`), `/logs/health.csv` flush & clear (`L601-L672`). |
| `include/BackupManager.h` | ~424 | Rotating 7-slot `/backups/` manager, `buildBackupListJson`, Cloud Vault PSRAM-to-SD write handoff (`L6-L424`). |
| `include/DeviceCore.h` | ~557 | Hardware objects & runtime state globals (`L11-L100`), NVS IR/settings load-save (`L102-L319`), defaults reset & `adjustSettingRow` (`L320-L438`), CIE 1931 gamma LUT (`L441-L494`), RGB WS2812 (`L498-L515`), Fan SSR & climate sensor check (`L519-L557`). |
| `include/WeatherClient.h` | ~790 | Thread-safe weather snapshots, MET Norway / Open-Meteo fetchers, favorites JSON sync & SD cache (`L6-L790`). |
| `include/Device.h` | ~694 | NTP & schedule windows (`L7-L95`), 10-bit non-blocking lamp fade (`L96-L190`), Scene logic (`L191-L254`), ESP-NOW TX & `executeAction` handlers (`L255-L694`). |
| `include/RadarControl.h` | ~669 | `pollRadarUART` (`L9-L127`), `processRadarPresenceAndCountdown` (`L128-L295`), `processScheduleTransitions` (`L296-L414`), `processClimateFanAutomation` (`L418-L516`), sleep timer/screen BL/rain RGB pulse (`L517-L669`). |
| `include/WebDashboardHtml.h` | ~1533 | Embedded `WEB_INDEX_HTML[] PROGMEM`: CSS & Tabs 0..6 HTML (`L1-L426`), JS core/WS/control/sliders (`L427-L496`), `applyStatus` & `connectWS` (`L497-L672`), Weather/Phone GPS/Favorites JS (`L673-L964`), Settings/FFT/Climate/SCD40/Sleep/IR/GIF JS (`L965-L1112`), Logs/Canvas charts/KPI/Sleep analysis/Clear (`L1113-L1533`). |
| `include/WebDashboard.h` | ~1651 | Globals & `buildStatusJson` (`L15-L229`), `buildHealthJson`/`buildWeatherJson` (`L230-L363`), control/scene/sleep/screen (`L364-L536`), settings/slots/IR (`L537-L698`), GIFs (`L699-L836`), CSV tail/logs/sleep sessions/dismiss/delete (`L837-L963`), Backups/Location/Favorites/IR import-export (`L964-L1213`), WebSocket events & `broadcastWebStatus` (`L1214-L1318`), Static SD/WWW/OTA upload (`L1319-L1535`), `initWebDashboard` routes (`L1536-L1651`). |
| `include/FirebaseBridge.h` | ~1127 | Buffers/flags & `fbEnqueueCmd`/`fbDequeueCmd` (`L13-L78`), `performCloudBackupToPsram` (`L79-L295`), Core 0 `firebaseBridgeTask` (`L296-L610`), Core 1 `processPendingFirebaseCommands` (`L611-L846`), `syncFirebaseOutgoingSnapshots` (`L847-L1127`). |
| `src/main.cpp` | ~1482 | ESP-NOW RX/TX callbacks & `processPendingFftTelemetry` (`L39-L298`), touch/IR/button state (`L299-L354`), `setupOTA` (`L355-L400`), Core 0 `networkBackgroundWorker` (`L401-L471`), `setup` (`L472-L638`), `loop` (`L639-L1482`). |

## Cross-Repo Contracts
- **ESP-NOW (`EspNowLink.h`)**: `include/EspNowLink.h` must match `../esp32s3 fft/include/EspNowLink.h` byte-for-byte (`#pragma pack(push,1)`, structs, enums, magics).
- **Web <-> Firmware (`WebDashboard.h`, `FirebaseBridge.h`)**: Action IDs (`ButtonActionId`), `/api/*` payloads, and RTDB keys under `/ee_lab_v2/bedlight` must stay synced with `vui vui/js/bedlight*.js`.
- **SD Log Cadence**: `SLEEP_LOG_INTERVAL_MS` (60s), `/logs/sleep.csv` (13-col backward-compatible) & `/logs/sleep_sessions.csv` (10-col) match `vui vui/js/bedlight_logs.js` chart parser.
