# Room Ecosystem

Unified monorepo for a personal smart-room hardware and software ecosystem: ESP32-S3 smart bedlight hub, 32x16 FFT LED matrix & environmental sensor node, mobile-ready PWA control UI + EE Lab inventory, local Mini PC orchestrator + TTS worker, and an ESP32-S31 3D hologram prototype.

**Live PWA:** https://n0miap.github.io/room-ecosystem/

---

## Development Transparency

To be fully transparent about how this project is built:

- **Hardware & Integration (`n0miap`):** Hardware selection, wiring, PCB/module assembly, physical room deployment, requirements, and real-world testing.
- **Software & Documentation (AI — Google Gemini):** All firmware, web/PWA code, backend scripts, Cloudflare Worker code, tests, and documentation (including this README) were generated and maintained with AI assistance using Google Gemini.

> **Minh bạch quá trình phát triển:** Phần cứng, đấu nối, lắp đặt thực tế và kiểm thử tại phòng do **`n0miap`** trực tiếp thực hiện. Toàn bộ mã nguồn (firmware, web/PWA, backend, scripts, tests) và tài liệu (bao gồm cả README này) được viết và chỉnh sửa bằng **AI (Google Gemini)**.

---

## Monorepo Structure

This repository consolidates five previously separate projects (preserving their full Git commit histories):

| Directory | Description | Previous Repo |
| :--- | :--- | :--- |
| [`bedlight/`](./bedlight) | ESP32-S3 N16R8 smart bedlight hub (`IO2` 24kHz PWM, HLK-LD2410C radar, IR, DF2301Q voice, 2.8" touch LCD, SD card, Firebase, ESP-NOW) | `n0miap/bedlight` |
| [`esp32s3-fft/`](./esp32s3-fft) | ESP32-S3 N16R8 32x16 WS2812B LED matrix visualizer + `SHT45` / `SCD40` / `VEML7700` / `DS3231` / `PAJ7620` sensors & gestures | `n0miap/esp32s3-fft` |
| [`ee-lab-pwa/`](./ee-lab-pwa) | EE Lab electronics inventory & smart bedlight control PWA (GitHub Pages) + Cloudflare Worker proxy | `n0miap/vui-vui` |
| [`room-brain/`](./room-brain) | Local Mini PC orchestrator (Mosquitto MQTT, FastAPI, SQLite, Gemini agent, sleep-aware quiet hours) + optional GPU TTS worker | *(local only)* |
| [`aerial-hologram-s31/`](./aerial-hologram-s31) | ESP32-S31 polarized AIRR 3D hologram firmware, PC simulator, and `.obj` → `.h3d` conversion tools | *(local only)* |

### Deployment
- `ee-lab-pwa/` is automatically deployed to **GitHub Pages** via [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) on every push to `main` that modifies `ee-lab-pwa/`.
- The previous Pages URL (`https://n0miap.github.io/vui-vui/`) is kept as a redirect stub during transition.

---

## Quick Start

Open everything in one VS Code window via [`room-ecosystem.code-workspace`](./room-ecosystem.code-workspace).

### 1. PWA Contract & Unit Tests
```bash
node --test ee-lab-pwa/tests/*.test.mjs
```

### 2. Firmware Builds (PlatformIO)
Copy each node's `include/Secrets.example.h` to `include/Secrets.h` and fill in your own Wi-Fi/credentials first.

```powershell
# Bedlight hub
& "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe" run -d "bedlight"

# FFT LED matrix + sensor node
& "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe" run -d "esp32s3-fft"
```

### 3. Room Brain (Docker / Local)
Copy `room-brain/.env.example` to `room-brain/.env` and configure your keys/endpoints:

```bash
cd room-brain
docker compose up -d
```

---

## Security & Privacy Notes

- Local secrets (`include/Secrets.h`, `.env`, API keys, Discord configs, tunnel configs), runtime databases, voice datasets, audio files, and ML model weights are excluded via `.gitignore`.
- The hardcoded Firebase RTDB URL is only the database endpoint; access control relies on Firebase Security Rules and client-side authentication/encryption (`ee-lab-pwa/js/auth.js`).

---

## Tóm tắt tiếng Việt

**Room Ecosystem** là monorepo gộp 5 dự án tự động hóa phòng ngủ & quản lý linh kiện điện tử trước đây:

- **`bedlight/`**: Đèn ngủ thông minh ESP32-S3 (màn hình cảm ứng 2.8", radar LD2410C, IR, giọng nói, PWM 24kHz, Firebase, ESP-NOW).
- **`esp32s3-fft/`**: Ma trận LED 32x16 FFT + cảm biến môi trường (`SHT45`, `SCD40`, `VEML7700`, `DS3231`, `PAJ7620`).
- **`ee-lab-pwa/`**: Web/PWA quản lý kho linh kiện & điều khiển đèn/FFT trên điện thoại ([mở tại đây](https://n0miap.github.io/room-ecosystem/)), tự động deploy bằng GitHub Actions.
- **`room-brain/`**: Server điều phối cục bộ (MQTT, FastAPI, SQLite, Gemini agent) và worker TTS chạy GPU local.
- **`aerial-hologram-s31/`**: Thử nghiệm hologram 3D ESP32-S31 + bộ công cụ chuyển đổi `.obj` → `.h3d`.

---

## Third-Party Assets & Credits

Bundled frontend assets inside `ee-lab-pwa/` remain under their respective licenses:
- **Tailwind CSS** (`ee-lab-pwa/css/tailwind.min.css`) — MIT License
- **Lucide Icons** (`ee-lab-pwa/vendor/lucide.min.js`) — ISC License

## License

Licensed under the [MIT License](./LICENSE) © 2026 `n0miap`.
