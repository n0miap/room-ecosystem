# Aerial 3D Hologram Workstation (`ESP32-S31-Function-CoreBoard-1`)

Interactive mid-air floating 3D hologram workstation powered by **ESP32-S31** (Dual-Core RISC-V 320 MHz, FPU + 128-bit SIMD, PPA/2D-DMA, USB 2.0 High-Speed, Wi-Fi 6, onboard `ES8311` + `NS4150B` audio) and a **Polarized AIRR** 45° optical assembly.

> **Current Status:** **Phase 0 Complete** — Full master spec ([aerial_hologram_s31_spec.md](aerial_hologram_s31_spec.md)), verified `J2` 40-pin map ([main/board_pins.hpp](main/board_pins.hpp)), portable C++17 3D strip rasterizer (`components/engine3d/`), touchless gesture/Air-Touch engine (`components/interaction/`), ESP-IDF v6.1 `esp32s31` firmware self-test, browser simulator (`SimPC/sim_web.html`), and `.OBJ` -> `.h3d` converter (`Tools/obj_to_h3d.py`).

## Quick Start (Phase 0 — Before Buying Display/Optics)

### 1. Run the Interactive PC Hologram Simulator (Zero Install)
Open `SimPC/sim_web.html` in Chrome or Microsoft Edge:
- Move mouse over the **8×8 ToF Pad** (or canvas) to rotate/tilt the floating 3D hologram; scroll or drag the **Z Depth** slider to zoom, trigger **Exploded-View**, and poke the 4 **Air-Touch 3D** buttons (`STYLE`, `EXPLODE`, `MODEL`, `COLOR`) with synthesized WebAudio sci-fi SFX.
- Drag & drop any `.obj` file onto the simulator to preview it immediately and export a CRC32-verified `.h3d` binary.

### 2. Convert Custom `.OBJ` Models with Python
```powershell
python Tools/obj_to_h3d.py path\to\model.obj -o model.h3d --max-tris 2000
python Tools/obj_to_h3d.py --self-test
```

### 3. Build Firmware for `ESP32-S31` (ESP-IDF v6.1+)
```powershell
. "C:\Espressif\tools\Microsoft.v6.1.PowerShell_profile.ps1"
idf.py --preview set-target esp32s31
idf.py build
```

### 4. Optional Native C++17 SDL2 Build (If MinGW/MSVC + SDL2 are installed)
```powershell
cmake -S SimPC -B build-sim
cmake --build build-sim
```

## Directory Layout
- `aerial_hologram_s31_spec.md` — Master architecture, `J2` pinout, memory budget, `.h3d` spec, BOM, and Phase 0–4 roadmap.
- `components/engine3d/` — Portable C++17 `480×34` tiled/strip Z-buffer rasterizer (4 shaders + HUD + built-in multi-part meshes).
- `components/interaction/` — Portable C++17 `VL53L5CX` 8×8 centroid filter, momentum physics, and Air-Touch 3D UI.
- `main/` — ESP-IDF `esp32s31` pin map (`board_pins.hpp`) and Phase 0 strip-rasterizer benchmark/self-test (`app_main.cpp`).
- `SimPC/` — Browser simulator (`sim_web.html`) + native SDL2 harness (`main_sdl2.cpp`).
- `Tools/` — `.OBJ` -> `.h3d`/`.hpp` converter (`obj_to_h3d.py`) and Phase 4 uploader (`uploader.py`).
