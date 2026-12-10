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
| `platformio.ini` | ~25 | Env `esp32-s3-n16r8`, `lib_deps` (`Adafruit NeoPixel/NeoMatrix`, `arduinoFFT`, `PAJ7620`), `espota` `192.168.100.145` |
| `include/Config.h` | ~630 | Wi-Fi/static IP/pins/brightness caps (`L1-L90`), `ScreenPowerState`, queued commands, env globals (`L92-L195`), weather & favorite location ticker (`L204-L328`), F1 texts & gamma/fade math (`L330-L435`), `showMatrixSafe` current limiter & NVS helpers (`L539-L630`). |
| `include/EspNowLink.h` | ~135 | Shared binary protocol with `bedlight`: `ENV_FLAG_*`, `EspNowCmdType`, `EspNowPowerMode`, `EspNowCommandPacket`, `EspNowTelemetryPacket`, `EspNowConfigPacket`, `EspNowHealthPacket`, `EspNowEnvPacket` (`#pragma pack(push,1)`). |
| `include/RoomSensors.h` | ~292 | Sensirion CRC-8 & UTC epoch helpers (`L17-L77`), `readSht45` (`L82-L102`), `initScd40`/`scd40DataReady`/`readScd40`/`scd40ForcedRecalibrate` (`L107-L197`), `readDs3231Epoch`/`writeDs3231Epoch` (`L202-L292`). |
| `include/AudioFFT.h` | ~458 | 16-band logarithmic FFT bins & pink-noise weights (`L6-L69`), HSV/particle helpers (`L71-L128`), `processAudioFFT` (`L130-L272`), `renderVisualizerFrame` multi-layer spectrum + peak caps + fireworks (`L274-L456`). |
| `include/APIFetch.h` | ~559 | MET Norway / Open-Meteo fetch (`L8-L120`), F1 schedule/standings (`L122-L259`), Firebase favorites weather sync (`L261-L508`), Core 0 `f1FetchTask` (`L510-L557`). |
| `include/GestureControl.h` | ~417 | `probeAndInitGesture` (`L7-L10`), `gestureTask` polling PAJ7620 (`L14-L219`), SHT45 2s read (`L221-L261`), SCD40 1.5s ready-poll & FRC (`L263-L326`), DS3231 RTC sync (`L328-L415`). |
| `include/Effects.h` | ~717 | Bitmasks (`L7-L25`), Theme 0 F1 Dashboard (`L26-L94`), Theme 1 Fire (`L95-L180`), Theme 2 Rain (`L181-L207`), Theme 3 Ocean Waves (`L208-L227`), Theme 4 Nyan Cat (`L228-L255`), Theme 5 Birthday Cake (`L256-L419`), 3x5 Mini Font (`L420-L508`), Theme 6 Meteor/Snow (`L509-L621`), Theme 7 Bedroom Env Station + `renderStandbyThemeManager` (`L622-L717`). |
| `src/main.cpp` | ~793 | ESP-NOW peer/health/env/telemetry TX (`L21-L189`), `onEspNowDataRecv` & `processPendingEspNow` (`L191-L368`), `initFftWebServer` HTTP/OTA (`L370-L520`), `setup` (`L522-L639`), `loop` UDP audio + standby render (`L641-L793`). |

## Cross-Repo Contracts
- **ESP-NOW (`EspNowLink.h`)**: Must match `../bedlight/include/EspNowLink.h` byte-for-byte (`#pragma pack(push,1)`, structs, enums, magics).
- **Theme IDs (0..7) & `EspNowEnvPacket`**: Consumed by `bedlight` (`include/Device.h`, `include/DisplayTabs.h`, `include/WebDashboard.h`) and `vui vui/js/bedlight*.js`.
