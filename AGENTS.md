# ESP32-S3 FFT Matrix Node — Codebase Table of Contents (`AGENTS.md`)

> Consult this map first; read target blocks in 1 shot instead of tiny probes. Lines inside `AUTO-TOC` are auto-synced by `toc-guard`.

## Hardware & Runtime Overview
- **MCU / Board**: ESP32-S3 N16R8 (`qio_opi`), 512 WS2812B LEDs (`Adafruit_NeoMatrix` 32x16 on `IO10`), OTA IP `192.168.100.145`.
- **Sensors & I2C Bus (`SDA=IO8`, `SCL=IO9`)**: `SHT45` (`0x44`, Temp/Hum 2s), `SCD40` (`0x62`, CO2 5s + fallback T/RH), `DS3231` (`0x68` + `AT24C32` `0x57`, RTC), `PAJ7620` (`0x73`, Gestures `ROTATE_180`).
- **Audio Input**: UDP port `12345` streams 256-sample `float` frames into `vReal[]` (`include/AudioFFT.h`).
- **Power Guardrails**: Default safe caps are `FFT_MAX_HW_BRIGHTNESS_DAY` (`80`), `FFT_MAX_HW_BRIGHTNESS_NIGHT` (`18`), and `FFT_MAX_LED_MA` (`1800` mA). Runtime unlock levels (`fftUnlockLevel` `0/1/2` -> `1800/4000/8000` mA and `hwBr` `0..255`) are NVS-persisted and clamped via `fftClampBr`/`fftClampMa` in `include/Config.h` — preserve default safety caps and clamp logic.

## Cross-Repo Contracts
- **ESP-NOW (`include/EspNowLink.h`)**: Must match `../bedlight/include/EspNowLink.h` byte-for-byte (`#pragma pack(push,1)`, structs, enums, magics).
- **Theme IDs (0..7) & `EspNowEnvPacket`**: Consumed by `bedlight` (`include/Device.h`, `include/DisplayTabs.h`, `include/WebDashboard.h`) and `ee-lab-pwa/js/bedlight*.js`.

## File & Section Map
<!-- AUTO-TOC:ORDER platformio.ini, include/Secrets.example.h, include/Config.h, include/EspNowLink.h, include/RoomSensors.h, include/AudioFFT.h, include/APIFetch.h, include/GestureControl.h, include/Effects.h, src/main.cpp -->
<!-- AUTO-TOC:DESC platformio.ini | Env esp32-s3-n16r8, lib_deps, espota 192.168.100.145 -->
<!-- AUTO-TOC:DESC include/Secrets.example.h | Template for local untracked include/Secrets.h -->
<!-- AUTO-TOC:DESC include/EspNowLink.h | Shared binary protocol with bedlight (#pragma pack(push,1)) -->
<!-- AUTO-TOC:START -->
| File | Lines | Key Symbols & Line Ranges (Auto-Synced) |
| :--- | :--- | :--- |
| `platformio.ini` | ~37 | Env esp32-s3-n16r8, lib_deps, espota 192.168.100.145 |
| `include/Secrets.example.h` | ~11 | Template for local untracked include/Secrets.h |
| `include/Config.h` | ~409 | `ScreenPowerState`/`FftQueuedCmd`..`FftFavLocation` (`L107-L274`), `getFastLocalTime`/`getWs2812GammaLut`..`markFftNvsDirty` (`L275-L409`) |
| `include/EspNowLink.h` | ~161 | Shared binary protocol with bedlight (#pragma pack(push,1)): `EspNowCmdType`/`EspNowPowerMode`..`EspNowEnvPacket` (`L40-L161`) |
| `include/RoomSensors.h` | ~71 | Module (71 lines) |
| `include/AudioFFT.h` | ~71 | Module (71 lines) |
| `include/APIFetch.h` | ~31 | Config/data (31 lines) |
| `include/GestureControl.h` | ~13 | Config/data (13 lines) |
| `include/Effects.h` | ~99 | `CakeConfettiParticle` (`L51`), `SnowFlake` (`L76`), `MeteorBolt` (`L83`) |
| `src/main.cpp` | ~1017 | `readdBedlightPeer`/`onFftEspNowSend`..`sendTelemetryPacket` (`L23-L201`), `onEspNowDataRecv`..`processPendingEspNow` (`L202-L469`), `constantTimeFftStrEq`/`isFftDeviceTokenValid`..`initFftWebServer` (`L470-L711`), `setup`..`loop` (`L712-L928`), `1. Xả hết hàng đợi UDP Audio FFT để…`..`3. Render hiệu ứng hiển thị + đo th…` (`L929-L1017`) |
| `src/APIFetch.cpp` | ~565 | `fftMetRainProb`/`fetchMetNorwayPoint`..`fetchF1DataFromWeb` (`L5-L268`), `sanitizeLedAsciiTag`..`syncFavoriteLocationsFromFirebase` (`L269-L466`), `fetchFavoriteLocationsWeather`..`f1FetchTask` (`L467-L565`) |
| `src/AppState.cpp` | ~370 | `buildFftFavoritesTickerLine`/`setF1Texts`..`checkAutoBrightness` (`L17-L246`), `showMatrixSafe`/`loadFftStateFromNVS`..`saveFftWifiChannelIfChanged` (`L247-L370`) |
| `src/AudioFFT.cpp` | ~405 | `getHannWindowLut`/`HsvToRgb565`..`processAudioFFT` (`L3-L221`), `renderVisualizerFrame` (`L222-L405`) |
| `src/Effects.cpp` | ~677 | `drawBitmask8x8`/`drawF1Car`..`renderFireEffect` (`L5-L156`), `renderRainEffect`/`renderOceanWavesEffect`..`renderBirthdayCakeEffect` (`L157-L378`), `drawMini3x5Char`/`mini3x5CharWidth`..`renderMeteorSnowEffect` (`L379-L562`), `renderBedroomEnvEffect`..`renderStandbyThemeManager` (`L563-L677`) |
| `src/GestureControl.cpp` | ~671 | `probeAndInitGesture`..`gestureTask` (`L8-L671`) |
| `src/RoomSensors.cpp` | ~430 | `sensirionCrc8`/`bcd2dec`..`scd40SelfTest` (`L3-L172`), `readScd40`/`scd40ForcedRecalibrate`..`writeDs3231Epoch` (`L173-L345`), `vemlWriteReg16`/`vemlReadReg16`..`readVeml7700Lux` (`L346-L430`) |

> **Graphify (AST)**: 166 nodes · 333 edges · 10 communities | Top hubs: `gestureTask()` (17), `loop()` (12), `showMatrixSafe()` (11), `checkAutoBrightness()` (11), `renderStandbyThemeManager()` (10)
<!-- AUTO-TOC:END -->
