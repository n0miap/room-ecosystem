# Bedlight Hub — Codebase Table of Contents (`AGENTS.md`)

> Read this map first to jump straight to `read_file(StartLine, EndLine)` instead of scanning the repo. Keep line ranges approximate (~±30 lines); update this file when adding/removing files, changing APIs/packets/features, or shifting major sections by >40 lines.

## Hardware & Runtime Overview
- **MCU / Board**: ESP32-S3 N16R8 (`qio_opi`, 16MB Flash, OPI PSRAM), LCDWiki ES3C28P 2.8" ILI9341V + FT6336G (`LovyanGFX`), OTA host `esp32-s3-bedlight.local`.
- **Pinout**: MOSFET PWM 24kHz 10-bit `IO2` (LEDC ch2), IR `IO3`, Radar HLK-LD2410C UART `RX=44`/`TX=43` (`HLK_OUT=IO14`), Fan SSR `IO21`, Voice DF2301Q I2C `0x64` (`SDA=16`, `SCL=15`), SD_MMC 4-bit (`38,40,39,41,48,47`), WS2812 `IO42`, LCD BL `IO45` (LEDC ch6).
- **Cores**: Core 0 = network/Weather/Firebase (`FirebaseBridge.h`, `networkBackgroundWorker`); Core 1 = UI/Touch/Radar/IR/SD/PWM (`loop`).

## File & Section Map
| File | Lines | Role & Key Sections (Approximate Ranges) |
| :--- | :--- | :--- |
| `platformio.ini` | ~32 | Env `esp32-s3-n16r8`, `lib_deps`, `upload_protocol = espota`, `upload_port = esp32-s3-bedlight.local` |
| `src/Config.h` | ~480 | Pinout, PWM/Radar/Climate defaults (`L1-L127`), `SystemSettings` (`L128-L150`), `WeatherInfo`/`FavLocationItem` (`L172-L269`), `appendHealthEvent` (`L295-L376`), `ButtonActionId` enum (`L384-L421`), `IrKeyItem` (`L437-L442`). *Keep `#pragma pack()` right after `<DFRobot_DF2301Q.h>` (`L19-L20`).* |
| `src/EspNowLink.h` | ~155 | Shared binary protocol with `esp32s3 fft`: `ENV_FLAG_*`, `EspNowCmdType`, `EspNowPowerMode`, `EspNowCommandPacket`, `EspNowTelemetryPacket`, `EspNowConfigPacket`, `EspNowHealthPacket`, `EspNowEnvPacket` (`#pragma pack(push,1)`). |
| `src/Device.h` | ~2650 | Hardware objects & state (`L9-L96`), NVS load/save/reset/settings rows (`L97-L412`), CIE 1931 gamma LUT (`L413-L468`), RGB WS2812 (`L469-L489`), Fan control (`L490-L529`), Weather fetch MET Norway/Open-Meteo + favorites (`L530-L1309`), NTP & schedule windows (`L1310-L1398`), 10-bit non-blocking lamp fade (`L1399-L1492`), Scene logic (`L1493-L1556`), ESP-NOW TX & 31 `executeAction` handlers (`L1557-L1995`), HLK-LD2410C UART parser & countdown (`L1996-L2397`), Auto Fan by SHT45 Temp + SCD40 CO2 (`L2398-L2650`). |
| `src/DisplayDriver.h` | ~2388 | `LGFX` SPI/ILI9341V config (`L12-L53`), BL LEDC ch6 1kHz 10-bit (`L54-L84`), FT6336G touch (`L85-L242`), Day/Weather icons (`L243-L371`), Caches & `getActionDesc` (`L372-L588`), Tab 0 Dashboard (`L592-L1042`), Tab 1 Settings (`L1046-L1242`), Tab 2 FFT Control (`L1246-L1496`), Tab 3 IR/Button Editor (`L1500-L1679`), Tab 4 Weather 7-day (`L1683-L1946`), Health Monitor tab (`L1950-L2146`), Touch hit-testing (`L2147-L2388`). |
| `src/Storage.h` | ~1257 | GIF state & `AnimatedGIF` callbacks (`L11-L129`), SD mount & `/config.txt` (`L130-L309`), GIF screensaver + HUD (`L310-L553`), `/logs/sleep.csv` 1-min logger (`L554-L618`), 24/7 `SleepSessionTracker` -> `/logs/sleep_sessions.csv` (`L621-L840`), Rotating 7-slot `/backups/` & Cloud Vault handoff (`L841-L1257`). |
| `src/WebDashboard.h` | ~2890 | Embedded HTML/CSS/JS LAN Dashboard (`L1-L1631`: Tabs 0..6 at `L104-L447`, WS/Weather/Control JS `L448-L1030`, Sleep/Chart Canvas JS `L1031-L1387`), HTTP API handlers (`L1632-L2538`: `/api/status`, `/api/weather`, `/api/control`, `/api/settings`, `/api/ir/*`, `/api/gifs/*`, `/api/logs*`, `/api/backup/*`, `/api/location`, `/api/favorites`), WebSocket (`L2539-L2695`), Web OTA/WWW upload (`L2696-L2890`). |
| `src/FirebaseBridge.h` | ~942 | Command queue (`L52-L76`), Cloud Vault backup fetch to PSRAM (`L78-L293`), Core 0 `firebaseBridgeTask` polling `/cmds.json` & PUT `/status`, `/weather`, `/ir`, `/gifs`, `/logs` (112KB tail), `/backups`, `/health`, `/favorites` (`L295-L577`), Core 1 `processPendingFirebaseCommands` (`L580-L774`), `syncFirebaseOutgoingSnapshots` (`L777-L940`). |
| `src/VietnameseFont.h` | ~1326 | Embedded GFXfont bitmap data for Vietnamese UI text (no logic). |
| `src/main.cpp` | ~1462 | ESP-NOW RX callback & telemetry processor (`L38-L295`), IR/button repeat helpers (`L313-L350`), OTA (`L354-L398`), Core 0 `networkBackgroundWorker` (`L400-L469`), `setup` (`L471-L636`), `loop` (`L638-L1462`: Radar, Voice, IR, Touch, Fan/Lamp Auto, SD Backup, Logs). |

## Cross-Repo Contracts
- **ESP-NOW (`EspNowLink.h`)**: Must match `../esp32s3 fft/include/EspNowLink.h` byte-for-byte (`#pragma pack(push,1)`, structs, enums, magics).
- **Web <-> Firmware (`WebDashboard.h`, `FirebaseBridge.h`)**: Action IDs (`ButtonActionId`), `/api/*` payloads, and RTDB keys under `/ee_lab_v2/bedlight` must stay synced with `vui vui/js/bedlight.js`.
- **SD Log Cadence**: `SLEEP_LOG_INTERVAL_MS` (60s) & `/logs/sleep.csv` 11-column format match `vui vui/js/bedlight.js` chart parser.
