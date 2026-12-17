# PROJECT SPECIFICATION: INTERACTIVE AERIAL 3D HOLOGRAM WORKSTATION (ESP32-S31 EDITION)

> **Target Platform:** Espressif `ESP32-S31-Function-CoreBoard-1` (`ESP32-S31-WROOM-3`: Dual-Core 32-bit RISC-V @ 320 MHz, FPU + 128-bit SIMD, 512 KB HP SRAM, 250 MHz DDR PSRAM, PPA + 2D-DMA, USB 2.0 High-Speed 480 Mbps, Wi-Fi 6 / BLE 5.4 / IEEE 802.15.4, Onboard `ES8311` + `NS4150B` 3W Audio)  
> **Optical System:** Polarized AIRR (Reflective Polarizing Beam Splitter PBS 45° + Quarter-Wave Retarder $\lambda/4$ + Fine-Pitch Micro-Prismatic Retro-Reflector $\le 0.2\text{ mm}$)  
> **Display:** 4.3" IPS High-Brightness ($\ge 600$–$800\text{ nits}$), `480×272` RGB565, QSPI 4-lane (`NV3041A`) recommended or I8080 8-bit (`SSD1963`/`ST7796`) fallback  
> **Ecosystem Integration (Phase 4):** `vui vui` PWA (`js/hologram.js`), `bedlight` (ESP-NOW Radar sleep/night sync), `esp32s3 fft` (ESP-NOW room Temp/CO2 telemetry)

---

## 1. System Architecture & Scope (v1)

The workstation projects a bright, high-contrast 3D object from a flat high-brightness IPS display through a **Polarized AIRR** assembly (`PBS @ 45°` + `λ/4` + `Retro-Reflector`) so light converges 1:1 in mid-air (`~9.5 × 5.4 cm`) above the enclosure. Users can pass their hand directly through the floating 3D volume to rotate, zoom, trigger **Exploded-View**, and press **Air-Touch 3D** virtual buttons with real sci-fi PCM audio feedback via the CoreBoard's onboard `ES8311` + `NS4150B` 3W amplifier.

```text
+-------------------------------------------------------------------------+
|                  ECOSYSTEM & HOST PC (Phase 4 / Tools)                  |
|  - vui vui PWA (Wi-Fi 6 HTTP/WS): Drag-drop .OBJ -> .h3d, Style, OTA    |
|  - USB 2.0 HS CDC (480 Mbps): obj_to_h3d.py / uploader.py               |
|  - ESP-NOW: bedlight Radar Sleep/Night <-> esp32s3 fft Temp/CO2         |
+------------------------------------+------------------------------------+
                                     | Wi-Fi 6 / ESP-NOW / USB HS
+------------------------------------v------------------------------------+
|           ESP32-S31-Function-CoreBoard-1 (Dual RISC-V 320MHz)           |
|                                                                         |
|  [Core 0] Sensors (VL53L5CX I2C1 DMA + PAJ7620U2 I2C2 + EC11 PCNT)      |
|           Gesture EMA + Air-Touch 3D + Vertex MVP/SIMD + Strip Binning  |
|           Wi-Fi 6 / USB HS / ESP-NOW / ES8311+NS4150B I2S Sci-Fi SFX    |
|                                                                         |
|  [Core 1] Dedicated 60 FPS Tiled/Strip Rasterizer (8 x 480x34 strips)   |
|           96 KB HP SRAM (2x32KB Color + 32KB Z-Buf) + PPA Optical Flip  |
|           250 MHz DDR PSRAM (Multi-.h3d Library + Audio PCM Cache)     |
+------------------------------------+------------------------------------+
                                     | QSPI 80MHz (7-9 pins) or I8080 8-bit
+------------------------------------v------------------------------------+
|             4.3" IPS 480x272 (>=600-800 nits, Linear Polarized)         |
+------------------------------------+------------------------------------+
                                     | Polarized Light Rays
+------------------------------------v------------------------------------+
|        POLARIZED AIRR: PBS 45 deg (150x150) + QWP (λ/4) + Retro         |
|          ===> FLOATING MID-AIR 3D IMAGE (~35-40% Efficiency) <===       |
+-------------------------------------------------------------------------+
```

---

## 2. Verified `ESP32-S31-Function-CoreBoard-1` Pinout (`J2` 40-Pin Header)

Verified against Espressif's `ESP32-S31-Function-CoreBoard-1` User Guide & `ESP-IDF v6.1` `soc_caps.h`:
- `ESP32-S31` has `SOC_GPIO_PIN_COUNT = 62` (`GPIO0..61`, note `GPIO29` and `GPIO41` are not valid IOs).
- Onboard peripherals **not** consuming user `J2` display GPIOs:
  - **Onboard Audio (`ES8311` + `NS4150B` 3W Amp + Mic):** `GPIO50` (`I2C_SCL`), `GPIO51` (`I2C_SDA`), `GPIO52` (`I2S_MCLK`), `GPIO53` (`BCLK`), `GPIO54` (`ASDOUT`), `GPIO55` (`LRCK`), `GPIO56` (`DSDIN`), `GPIO57` (`PA_CTRL`). **0 `J2` pins consumed!**
  - **RJ45 Gigabit Ethernet MAC/PHY**, **USB 2.0 HS Type-A (OTG)**, and **USB Serial/JTAG Type-C** are routed onboard.

### 2.1 Complete `J2` 40-Pin Header Table

| J2 Pin | Label | Chip GPIO | Assigned Role (Option 1: QSPI) | Notes / Warnings |
| :---: | :--- | :--- | :--- | :--- |
| 1, 2 | `G` | GND | Ground | Common GND |
| 3 | `TX0` | `GPIO58` | Reserved UART0 TX | Keep free for serial monitor/boot log |
| 4 | `RXD` | `GPIO59` | Reserved UART0 RX | Keep free for serial monitor |
| 5 | `61` | `GPIO61` | Reserved `BOOT` | Boot strapping pin — do not pull low externally |
| 6 | `60` | `GPIO60` | Reserved Onboard RGB LED | Addressable RGB LED |
| 7 | `2` | `GPIO2` | `EC11_B` | Rotary encoder phase B (PCNT) |
| 8 | `G` | GND | Ground | — |
| 9 | `0` | `GPIO0` | Spare / Debug | Free digital GPIO |
| 10 | `3` | `GPIO3` | `EC11_SW` | Rotary encoder push button (active low) |
| 11 | `49` | `GPIO49` | `I2C2_SCL` (`PAJ7620U2`) | Dedicated 400 kHz gesture bus |
| 12 | `1` | `GPIO1` | `EC11_A` | Rotary encoder phase A (PCNT) |
| 13 | `47` | `GPIO47` | `TOF_INT` (`VL53L5CX`) | Active-low data-ready EXTI |
| 14 | `48` | `GPIO48` | `TOF_LPN` (`VL53L5CX`) | Low-power / I2C reset enable |
| 15 | `45` | `GPIO45` | `I2C1_SCL` (`VL53L5CX`) | 400 kHz – 1 MHz I2C DMA |
| 16 | `46` | `GPIO46` | `I2C1_SDA` (`VL53L5CX`) | 400 kHz – 1 MHz I2C DMA |
| 17 | `43` | `GPIO43` | `LCD_BL` | LEDC PWM backlight control |
| 18 | `44` | `GPIO44` | `LCD_TE` | Tearing Effect VSYNC input |
| 19 | `40` | `GPIO40` | `LCD_D3` (QSPI SIO3) | QSPI quad data 3 |
| 20 | `42` | `GPIO42` | `LCD_RST` | Display hardware reset |
| 21 | `39` | `GPIO39` | `LCD_D2` (QSPI SIO2) | QSPI quad data 2 |
| 22 | `38` | `GPIO38` | `LCD_D1` (QSPI SIO1) | QSPI quad data 1 |
| 23 | `37` | `GPIO37` | `LCD_D0` (QSPI SIO0) | QSPI quad data 0 |
| 24 | `36` | `GPIO36` | `LCD_CLK` | QSPI clock (up to 80 MHz) |
| 25 | `35` | `GPIO35` | `LCD_CS` | QSPI chip select |
| 26–31 | `D0..CMD` | `GPIO20..25` | **Free SDIO Pins** (SD Card / Fallback I8080) | Kept 100% free under QSPI Option 1 |
| 32 | `4` | `GPIO4` | `I2C2_SDA` (`PAJ7620U2`) | Dedicated 400 kHz gesture bus |
| 33, 34, 37, 38 | `G` | GND | Ground | — |
| 35, 36 | `3V3` | +3.3V | 3.3V Logic Supply | Sensors + Display Logic |
| 39, 40 | `5V` | +5V | 5V Supply | Display LED backlight driver (verify module spec) |

### 2.2 Display Interface Selection Rationale (QSPI vs I8080 8-bit vs RGB16)
- **Option 1 (Recommended): 4.3" IPS QSPI 4-lane (`NV3041A`, 480×272):** Uses only **9 GPIO** (`CS, CLK, D0..D3, RST, BL, TE`), leaves all 6 SDIO pins (`GPIO20..25`) and `GPIO0` free, transfers 1 full 480×272 RGB565 frame (`261,120 B`) in `~6.5 ms` @ 80 MHz (~150 FPS theoretical ceiling), and has internal GRAM + `TE` pin for zero-tear strip streaming.
- **Option 2 (Fallback): 4.3" IPS I8080 8-bit (`SSD1963` / `ST7796`, 480×272):** Uses **14 GPIO** (`CS=35, WR=36, RD=37, DC=38, RST=42, BL=43, TE=44, D0..D3=39,40,20,21, D4..D7=22,23,24,25`) and shares `I2C1` (`GPIO45/46`) between `VL53L5CX` (`0x29`) and `PAJ7620U2` (`0x73`).
- **Why 21-pin Parallel RGB16 is NOT recommended on `Function-CoreBoard-1`:** `J2` exposes 25 user GPIOs (`19` regular + `6` SDIO). Parallel RGB16 (`16 data + PCLK + DE + HSYNC + VSYNC + BL = 21 pins`) leaves only **4 GPIOs** total for `VL53L5CX` (4 pins), `PAJ7620U2` (2 pins), and `EC11` (3 pins), and 21 loose Dupont wires at 12–15 MHz cause signal integrity artifacts.

---

## 3. Tiled / Strip 3D Rendering & Memory Budget (60 FPS Target)

To keep internal HP SRAM plentiful for Wi-Fi 6, HTTP/WS, USB HS CDC, ESP-NOW, and I2S audio while running `480×272` RGB565 with 16-bit Z-Buffering:
- **Strip Geometry:** `480 × 272` divided into **8 horizontal strips** of `480 × 34` pixels (`8 × 34 = 272` exact).
- **Internal HP SRAM (`512 KB`) Display Working Buffers = `96 KB` total:**
  - `Color Strip Ping-Pong` (`2 × 480 × 34 × 2 B`): `65,280 B` (~64 KB)
  - `Shared Z-Buffer Strip` (`480 × 34 × 2 B`): `32,640 B` (~32 KB)
  - Remaining `~416 KB` HP SRAM stays free for RTOS tasks, Wi-Fi 6/lwIP, TinyUSB HS, ESP-NOW, and `VL53L5CX` 84 KB firmware init buffer.
- **Dual-Core RISC-V Pipeline:**
  - **Core 0:** Polls `VL53L5CX` (8×8 @ 15 Hz, `50..300 mm`), `PAJ7620U2`, `EC11`; updates EMA + angular momentum + Air-Touch 3D UI; transforms vertices using FPU/SIMD; runs back-face culling; bins surviving triangles into `bucket[0..7]`.
  - **Core 1:** For `strip = 0..7`, clears `32 KB` color + `32 KB` Z-buffer in internal SRAM, rasterizes triangles in `bucket[strip]` (with strict `[y0, y0+34)` clipping), draws strip-clipped HUD/Air-Touch reticle, executes hardware/in-place optical mirror flip (`OPTICAL_FLIP_X/Y`), and dispatches the strip DMA transfer while rendering the next strip in the ping-pong buffer.
- **4 Render Styles:**
  1. `WireframeXRay`: Cyan/palette wireframe edges without back-face culling for internal CAD transparency.
  2. `FlatRim`: Per-triangle Lambertian directional lighting + Fresnel edge rim boost.
  3. `GouraudRim`: Smooth per-vertex interpolated normal lighting + Fresnel rim glow.
  4. `PointCloud`: Depth-shaded glowing holographic vertex cloud.

---

## 4. Binary `.h3d` Asset Format (`H3D1`)

Shared identically across `Tools/obj_to_h3d.py`, `SimPC/sim_web.html`, `components/engine3d/include/mesh.hpp`, and future `vui vui/js/hologram.js`.

- **Header (`16 bytes`, little-endian, `#pragma pack(push, 1)`):**
  - `magic` (`uint32_t`): `0x31443348` (`"H3D1"`)
  - `version` (`uint16_t`): `1`
  - `vert_count` (`uint16_t`): `<= 4096`
  - `tri_count` (`uint16_t`): `<= 6144`
  - `group_count` (`uint8_t`): `1..16`
  - `flags` (`uint8_t`): bit 0 = has per-group explode vectors
  - `payload_crc32` (`uint32_t`): IEEE 802.3 CRC32 over all bytes following the 16-byte header
- **Payload Order:**
  1. `SubMeshGroup[group_count]` (`16 B` each: `float ex, ey, ez; uint16_t accent565; uint16_t reserved`)
  2. `Vertex[vert_count]` (`28 B` each: `float x, y, z, nx, ny, nz; uint8_t group_id; uint8_t pad[3]`)
  3. `Triangle[tri_count]` (`8 B` each: `uint16_t i0, i1, i2; uint8_t group_id; uint8_t pad`)

---

## 5. Polarized AIRR Optical Assembly & 2-Minute Alignment Checklist

1. **Components (Minimum `150×150 mm` for 4.3" `95×54 mm` screen):**
   - Reflective Polarizing Beam Splitter (PBS plate/film, `45°` mount)
   - Achromatic/550nm Quarter-Wave Retarder film ($\lambda/4$)
   - Micro-Prismatic Retro-Reflector (`pitch <= 0.2 mm`; avoid coarse glass-bead sheet)
   - Matte black velvet / flocking inside optical cavity to eliminate ghost reflections
2. **2-Minute Alignment Before Gluing:**
   - **Step A (Match IPS to PBS):** Display full white on the IPS panel. Place PBS at `45°` above it and rotate PBS `90°` to find the angle giving **maximum brightness** reflected toward the retro-reflector (`~90–95%` reflection because IPS emits linearly polarized light).
   - **Step B (Match $\lambda/4$ to Retro):** Place $\lambda/4$ film directly on the retro-reflector surface. Rotate $\lambda/4$ so its fast axis sits at **`45°`** to the PBS polarization axis — reflected rays traverse $\lambda/4$ twice (`λ/2`), rotating polarization `90°` to transmit straight upward through the PBS into mid-air (`~35–40%` net efficiency).
   - **Step C (Sensor Aim & Optical Flip):** Mount `VL53L5CX` at the lower front bezel angled `~35–45°` upward at the floating focal center (`~150 mm` range -> `124×124 mm` FoV covering the entire `95×54 mm` aerial plane). Enable `OPTICAL_FLIP_X` / `OPTICAL_FLIP_Y` in `main/board_pins.hpp`.

---

## 6. Bill of Materials (BOM) — `~1.84M – 2.67M VND`

| # | Item | Exact Spec to Buy | Est. Cost (VND) |
| :-: | :--- | :--- | :---: |
| 1 | **MCU Board** | `ESP32-S31-Function-CoreBoard-1` *(Already owned)* | **0** |
| 2 | **Polarized AIRR Kit** | `150×150 mm` Reflective PBS + `λ/4` film + fine-pitch (`<=0.2 mm`) Retro-Reflector | 800k – 1,000k |
| 3 | **4.3" High-Bright IPS** | `480×272`, $\ge 600$–$800\text{ nits}$, QSPI `NV3041A` (preferred) or I8080 `SSD1963` | 300k – 500k |
| 4 | **3D ToF Sensor** | `VL53L5CX` 3.3V breakout (`SCL, SDA, INT, LPn`) | 300k – 450k |
| 5 | **Gesture Sensor** | `PAJ7620U2` 3.3V I2C breakout | 90k – 150k |
| 6 | **Audio & Controls** | 3W 4Ω/8Ω mini speaker (for onboard `NS4150B`) + `EC11` encoder + black velvet + USB-C 5V/3A | 150k – 220k |
| 7 | **3D Printed Enclosure** | Matte black PLA housing after foamcore/acrylic 45° prototype (Phase 4) | 200k – 350k |

---

## 7. Implementation Roadmap (Phases 0–4)

- **Phase 0 (Done in this repo):** Master spec + `board_pins.hpp` + portable `engine3d/` & `interaction/` C++17 compiled under `ESP-IDF v6.1` (`esp32s31`) + `SimPC/sim_web.html` + `Tools/obj_to_h3d.py`.
- **Phase 1:** Purchase BOM, build foamcore/acrylic 45° optical rig, verify polarization axes & focal height.
- **Phase 2:** Bring up `esp_lcd` QSPI (`NV3041A`) + Dual-Core 60 FPS Strip Rasterizer + `ES8311`/`NS4150B` sci-fi PCM SFX on `ESP32-S31`.
- **Phase 3:** Port `VL53L5CX` ULD (I2C1 DMA) + `PAJ7620U2` + `EC11` + calibrate Air-Touch 3D buttons to physical floating plane.
- **Phase 4:** Wi-Fi 6 HTTP/WS + USB HS CDC `.h3d` uploader + `vui vui` `js/hologram.js` tab + `bedlight` / `esp32s3 fft` ESP-NOW sync + 3D printed final enclosure.
