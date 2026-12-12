# ESP32-S3 FFT Matrix Node — Codebase Table of Contents (`AGENTS.md`)

> Read this map first to jump straight to `read_file(StartLine, EndLine)` instead of scanning the repo. Keep line ranges approximate (~±30 lines); update this file when adding/removing files, changing packets/sensors/themes, or shifting major sections by >40 lines.

## Hardware & Runtime Overview
- **MCU / Board**: ESP32-S3 N16R8 (`qio_opi`), 512 WS2812B LEDs (`Adafruit_NeoMatrix` 32x16 on `IO10`), OTA IP `192.168.100.145`.
- **Sensors & I2C Bus (`SDA=IO8`, `SCL=IO9`)**:
  - `SHT45` (`0x44`): Primary room Temp/Hum (read every 2s).
  - `SCD40` (`0x62`): Photoacoustic NDIR CO2 (5s sample, fallback T/RH if SHT45 drops).
  - `DS3231` (`0x68` + `AT24C32` `0x57`): RTC timekeeping & NTP sync.
  - `PAJ7620` (`0x73`): Hand gestures (`PAJ7620_ROTATE_180`).
- **Audio Input**: UDP port `12345` streams 256-sample `float` frames into `vReal[]` (`AudioFFT.h`).
- **Power Guardrails**: Preserve `FFT_MAX_HW_BRIGHTNESS_DAY` (`80`), `FFT_MAX_HW_BRIGHTNESS_NIGHT` (`18`), and `FFT_MAX_LED_MA` (`1800` mA) in `include/Config.h`.

## File & Section Map
| File | Lines | Role & Key Sections (Approximate Ranges) |
| :--- | :--- | :--- |
| `platformio.ini` | ~36 | Env `esp32-s3-n16r8`, `lib_deps` (`Adafruit NeoPixel/NeoMatrix`, `arduinoFFT`, `PAJ7620`), `espota` `192.168.100.145` |
| `include/Secrets.example.h` | ~4 | Template for local untracked `include/Secrets.h` (Wi-Fi & Firebase secrets) |
| `include/Config.h` | ~544 | Wi-Fi/static IP/pins/brightness caps (`L1-L90`), `ScreenPowerState`, queued commands, env/SCD40 flags & globals (`L92-L204`), favorite location ticker (`L205-L235`), F1 texts & gamma/fade math (`L236-L441`), `showMatrixSafe` current limiter & NVS helpers (`L442-L544`). |
| `include/EspNowLink.h` | ~140 | Shared binary protocol with `bedlight`: `ENV_FLAG_*`, `EspNowCmdType`, `EspNowPowerMode`, `EspNowCommandPacket`, `EspNowTelemetryPacket`, `EspNowConfigPacket`, `EspNowHealthPacket`, `EspNowEnvPacket` (`#pragma pack(push,1)`). |
| `include/RoomSensors.h` | ~349 | Sensirion CRC-8, UTC epoch, I2C probe/bus recovery/scan (`L17-L100`), `readSht45` (`L104-L125`), SCD40 (`scd40SendCmd`/`initScd40`/`scd40DataReady`/`scd40SelfTest`/`readScd40`/`scd40ForcedRecalibrate`, `L129-L255`), `readDs3231Epoch`/`writeDs3231Epoch` (`L259-L349`). |
| `include/AudioFFT.h` | ~460 | 16-band logarithmic FFT bins & pink-noise weights (`L6-L69`), HSV/particle helpers (`L71-L128`), `processAudioFFT` (`L130-L272`), `renderVisualizerFrame` multi-layer spectrum + peak caps + fireworks (`L274-L460`). |
| `include/APIFetch.h` | ~561 | MET Norway / Open-Meteo fetch (`L8-L120`), F1 schedule/standings (`L122-L259`), Firebase favorites weather sync (`L261-L508`), Core 0 `f1FetchTask` (`L510-L561`). |
| `include/GestureControl.h` | ~605 | `probeAndInitGesture` & boot sensor probe (`L7-L121`), `gestureTask`: PAJ7620 gestures (`L122-L227`), SHT45 2s poll (`L228-L278`), SCD40 FRC/reinit/selfTest & 1.5s ready-poll (`L279-L505`), DS3231 RTC/NTP sync (`L506-L575`), full-bus recovery (`L576-L605`). |
| `include/Effects.h` | ~720 | Bitmasks (`L7-L25`), Theme 0 F1 Dashboard (`L26-L94`), Theme 1 Fire (`L95-L180`), Theme 2 Rain (`L181-L207`), Theme 3 Ocean Waves (`L208-L227`), Theme 4 Nyan Cat (`L228-L255`), Theme 5 Birthday Cake (`L256-L419`), 3x5 Mini Font (`L420-L508`), Theme 6 Meteor/Snow (`L509-L621`), Theme 7 Bedroom Env Station + `renderStandbyThemeManager` (`L622-L720`). |
| `src/main.cpp` | ~860 | ESP-NOW peer/health/env/telemetry TX (`L21-L190`), `onEspNowDataRecv` & `processPendingEspNow` (`L191-L385`), `initFftWebServer` HTTP/OTA (`L386-L561`), `setup` (`L562-L681`), `loop` UDP audio + standby render (`L682-L860`). |

## Cross-Repo Contracts
- **ESP-NOW (`EspNowLink.h`)**: Must match `../bedlight/include/EspNowLink.h` byte-for-byte (`#pragma pack(push,1)`, structs, enums, magics).
- **Theme IDs (0..7) & `EspNowEnvPacket`**: Consumed by `bedlight` (`include/Device.h`, `include/DisplayTabs.h`, `include/WebDashboard.h`) and `vui vui/js/bedlight*.js`.
