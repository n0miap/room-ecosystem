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
| `include/Config.h` | ~480 | Pinout, PWM/Radar/Climate defaults (`L1-L127`), `SystemSettings` (`L128-L150`), `WeatherInfo`/`FavLocationItem` (`L172-L269`), `appendHealthEvent` (`L295-L376`), `ButtonActionId` enum (`L384-L421`), `IrKeyItem` (`L437-L442`). *Keep `#pragma pack()` right after `<DFRobot_DF2301Q.h>` (`L19-L20`).* |
| `include/EspNowLink.h` | ~155 | Shared binary protocol with `esp32s3 fft`: `ENV_FLAG_*`, `EspNowCmdType`, `EspNowPowerMode`, `EspNowCommandPacket`, `EspNowTelemetryPacket`, `EspNowConfigPacket`, `EspNowHealthPacket`, `EspNowEnvPacket` (`#pragma pack(push,1)`). |
| `include/VietnameseFont.h` | ~1326 | Embedded GFXfont bitmap data for Vietnamese UI text (no logic). |
| `include/DisplayDriver.h` | ~589 | `LGFX` SPI/ILI9341V config (`L12-L53`), BL LEDC ch6 1kHz 10-bit (`L54-L84`), FT6336G touch (`L85-L242`), Day/Weather icons (`L243-L371`), Caches, `getActionDesc`, `drawRstButton`, `drawDashboardSlot` (`L372-L589`). |
| `include/DisplayTabs.h` | ~1806 | Tab 0 Dashboard (`L7-L458`), Tab 1 Settings (`L461-L658`), Tab 2 FFT Control (`L661-L912`), Tab 3 IR/Button Editor (`L915-L1095`), Tab 4 Weather 7-day (`L1098-L1362`), Health Monitor tab (`L1365-L1562`), `TouchAction` & touch hit-testing (`L1563-L1806`). |
| `include/Storage.h` | ~554 | GIF state & `AnimatedGIF` callbacks (`L11-L129`), SD mount & `/config.txt` (`L130-L309`), GIF screensaver + HUD (`L310-L554`). |
| `include/SleepLogger.h` | ~530 | `/logs/sleep.csv` 13-col 1-min logger, 4-state 24/7 `SleepSessionTracker` -> `/logs/sleep_sessions.csv` (10-col), session delete, `/logs/health.csv` flush & clear. |
| `include/BackupManager.h` | ~424 | Rotating 7-slot `/backups/` manager, `buildBackupListJson`, Cloud Vault PSRAM-to-SD write handoff (`L6-L424`). |
| `include/DeviceCore.h` | ~533 | Hardware objects (`lcd`, `rgbLed`, `asr`, `radarSerial`) & state (`L15-L105`), NVS load/save/reset/settings rows (`L106-L420`), CIE 1931 gamma LUT (`L421-L476`), RGB WS2812 (`L477-L497`), Fan SSR control (`L498-L533`). |
| `include/WeatherClient.h` | ~787 | Thread-safe weather snapshots, MET Norway / Open-Meteo fetchers, favorites JSON sync & SD cache (`L6-L787`). |
| `include/Device.h` | ~694 | NTP & schedule windows (`L7-L95`), 10-bit non-blocking lamp fade (`L96-L190`), Scene logic (`L191-L254`), ESP-NOW TX & 31 `executeAction` handlers (`L255-L694`). |
| `include/RadarControl.h` | ~662 | HLK-LD2410C UART parser & countdown (`L6-L408`), Auto Fan by SHT45 Temp + SCD40 CO2 (`L409-L662`). |
| `include/WebDashboardHtml.h` | ~1371 | Embedded `WEB_INDEX_HTML[] PROGMEM`: Tabs 0..6 (`L74-L418`), WS/Weather/Control JS (`L419-L1002`), Sleep/Chart Canvas JS + 60s auto-refresh (`L1003-L1371`). |
| `include/WebDashboard.h` | ~1527 | HTTP API handlers (`/api/status`, `/weather`, `/control`, `/settings`, `/ir/*`, `/gifs/*`, `/logs*`, `/backup/*`, `/location`, `/favorites`, `L39-L1175`), WebSocket (`L1176-L1332`), Web OTA/WWW upload (`L1333-L1527`). |
| `include/FirebaseBridge.h` | ~942 | Command queue (`L52-L76`), Cloud Vault backup fetch to PSRAM (`L78-L293`), Core 0 `firebaseBridgeTask` polling `/cmds.json` & PUT `/status`, `/weather`, `/ir`, `/gifs`, `/logs` (112KB tail), `/backups`, `/health`, `/favorites` (`L295-L577`), Core 1 `processPendingFirebaseCommands` (`L580-L774`), `syncFirebaseOutgoingSnapshots` (`L777-L940`). |
| `src/main.cpp` | ~1463 | ESP-NOW RX callback & telemetry processor (`L39-L296`), IR/button repeat helpers (`L314-L351`), OTA (`L355-L399`), Core 0 `networkBackgroundWorker` (`L401-L470`), `setup` (`L472-L637`), `loop` (`L639-L1463`). |

## Cross-Repo Contracts
- **ESP-NOW (`EspNowLink.h`)**: `include/EspNowLink.h` must match `../esp32s3 fft/include/EspNowLink.h` byte-for-byte (`#pragma pack(push,1)`, structs, enums, magics).
- **Web <-> Firmware (`WebDashboard.h`, `FirebaseBridge.h`)**: Action IDs (`ButtonActionId`), `/api/*` payloads, and RTDB keys under `/ee_lab_v2/bedlight` must stay synced with `vui vui/js/bedlight*.js`.
- **SD Log Cadence**: `SLEEP_LOG_INTERVAL_MS` (60s), `/logs/sleep.csv` (13-col backward-compatible) & `/logs/sleep_sessions.csv` (10-col) match `vui vui/js/bedlight_logs.js` chart parser.
