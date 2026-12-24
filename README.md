# Room Ecosystem

[![Live PWA](https://img.shields.io/badge/Live_PWA-GitHub_Pages-0ea5e9?logo=githubpages&logoColor=white)](https://n0miap.github.io/room-ecosystem/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![MCU: ESP32-S3 / S31](https://img.shields.io/badge/MCU-ESP32--S3_%2F_S31-e7352c?logo=espressif&logoColor=white)](./bedlight)
[![PlatformIO](https://img.shields.io/badge/Build-PlatformIO-ff7f00?logo=platformio&logoColor=white)](./esp32s3-fft)
[![ESP-IDF](https://img.shields.io/badge/Firmware-ESP--IDF_v6.1-2c3e50)](./aerial-hologram-s31)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI_%2B_MQTT-009688?logo=fastapi&logoColor=white)](./room-brain)

**[Tiếng Việt](#tiếng-việt)** | **[English](#english)**

> Mở ứng dụng điều khiển trên điện thoại / máy tính: **https://n0miap.github.io/room-ecosystem/**

---

# Tiếng Việt

Hệ sinh thái nhà thông minh cá nhân hợp nhất trong một monorepo duy nhất: đèn ngủ ESP32-S3 có radar & màn hình cảm ứng, ma trận LED 32x16 FFT kèm cụm cảm biến môi trường, ứng dụng PWA quản lý kho linh kiện & điều khiển từ xa, server điều phối cục bộ + TTS worker, và prototype hologram 3D dùng ESP32-S31.

**Mục lục:**
[Minh bạch phát triển](#minh-bạch-phát-triển) · [Trạng thái & Roadmap](#trạng-thái--roadmap) · [Kiến trúc hệ thống](#kiến-trúc-hệ-thống) · [Phần cứng & Sơ đồ chân GPIO](#phần-cứng--sơ-đồ-chân-gpio) · [Cấu trúc file](#cấu-trúc-file) · [Giao thức & Hợp đồng liên repo](#giao-thức--hợp-đồng-liên-repo) · [Cheat-sheet thao tác nhanh](#cheat-sheet-thao-tác-nhanh) · [Bảo mật & Bản quyền](#bảo-mật-bên-thứ-ba--bản-quyền)

## Minh bạch phát triển

Để rõ ràng ngay từ đầu về cách dự án này được xây dựng:

- **Phần cứng & Tích hợp thực tế (`n0miap`):** Chọn linh kiện, đấu nối mạch, lắp đặt tại phòng ngủ, đặt yêu cầu tính năng và kiểm thử thực tế.
- **Phần mềm & Tài liệu (AI — Google Gemini):** Toàn bộ mã nguồn (firmware ESP32, web/PWA, Cloudflare Worker, backend Python, scripts, tests) và tài liệu (bao gồm cả README này) đều được viết và chỉnh sửa bằng **AI (Google Gemini)**.

## Trạng thái & Roadmap

| Thành phần | Vai trò | Trạng thái hiện tại |
| :--- | :--- | :--- |
| [`bedlight/`](./bedlight) | Hub đèn ngủ thông minh (màn hình cảm ứng, radar, IR, voice, PWM, SD, Firebase) | **Đang chạy hằng ngày** |
| [`esp32s3-fft/`](./esp32s3-fft) | Ma trận LED 32x16 FFT + 5 cảm biến I2C (`SHT45`, `SCD40`, `VEML7700`, `DS3231`, `PAJ7620`) | **Đang chạy hằng ngày** |
| [`ee-lab-pwa/`](./ee-lab-pwa) | PWA điều khiển phòng + quản lý kho linh kiện EE + Cloudflare Worker proxy | **Đang chạy hằng ngày** ([Live](https://n0miap.github.io/room-ecosystem/)) |
| [`room-brain/`](./room-brain) | **Anna Hub Desktop App** (`pywebview`/WebView2 chạy ngầm ở system tray) + điều phối cục bộ (Mosquitto MQTT, FastAPI, SQLite đa phiên + SSE streaming, Control Center, PC Agent whitelist có duyệt) + GPU TTS worker & Discord Voice Changer headless | **Đang chạy trên Windows laptop** (sẵn sàng tách `:8080` lên Mini PC 24/7) |
| [`aerial-hologram-s31/`](./aerial-hologram-s31) | Hologram 3D AIRR phân cực trên ESP32-S31 + giả lập PC + tool `.obj` → `.h3d` | **Prototype / đang thiết kế** |

**Hướng phát triển tiếp theo:**
- Đưa `room-brain` (Mosquitto + FastAPI) lên Mini PC chạy 24/7 để tách khỏi laptop.
- Hoàn thiện phần cứng & hiệu chỉnh quang học AIRR cho `aerial-hologram-s31`.
- Chuẩn hóa lại các script tự động hóa để tương thích mượt với cấu trúc 1 `.git` gốc.

## Kiến trúc hệ thống

```mermaid
flowchart TB
  subgraph Room["Thiet bi trong phong"]
    BL["bedlight (ESP32-S3 Hub, esp32-s3-bedlight.local)"]
    FFT["esp32s3-fft (LED 32x16 + 5 cam bien I2C)"]
    HOLO["aerial-hologram-s31 (ESP32-S31 AIRR, Prototype)"]
  end

  subgraph Cloud["Cloud & Web"]
    FB["Firebase RTDB (ee_lab_v2/bedlight)"]
    CF["Cloudflare Worker (Pinout / Price / AI Cache)"]
    GH["GitHub Pages (ee-lab-pwa)"]
  end

  subgraph Local["May cuc bo (Laptop / Mini PC tuong lai)"]
    MQTT["Mosquitto MQTT (:1883 / :9001)"]
    BRAIN["room-brain FastAPI + SQLite (:8080)"]
    TTS["TTS Worker GPU (:8090)"]
  end

  PHONE["Dien thoai / Trinh duyet (PWA)"]

  BL <-->|"ESP-NOW binary (EspNowLink.h)"| FFT
  LOCAL_AUDIO["PC / Audio Stream"] -->|"UDP :12345 (256-sample float)"| FFT
  BL <-->|"HTTPS / JSON"| FB
  BL -.->|"Sync SleepDetectState / Quiet Hours"| BRAIN
  PHONE <-->|"Static PWA"| GH
  PHONE <-->|"LAN HTTP /api/* hoac Firebase"| BL
  PHONE <-->|"HTTPS"| CF
  PHONE <-->|"HTTPS"| FB
  PHONE <-->|"REST / WebSocket"| BRAIN
  BRAIN <--> MQTT
  BRAIN <-->|"Local HTTP"| TTS
```

## Phần cứng & Sơ đồ chân GPIO

> [!WARNING]
> **Lưu ý an toàn điện:**
> - **Đèn ngủ (`bedlight`):** Điều khiển bằng MOSFET PWM 24kHz ở `IO2`. Kiểm tra điện áp/dòng tải dải LED và tản nhiệt MOSFET trước khi cấp nguồn liên tục; cách ly cẩn thận phần đóng cắt quạt (`IO21` relay/SSR).
> - **Ma trận 512 LED WS2812B (`esp32s3-fft`):** Giới hạn dòng an toàn mặc định là **`1800 mA`** (`hwBr` ngày `<= 80`, đêm `<= 18`). Chỉ nâng cấp độ mở khóa nguồn (`unlockLevel 1`: `<= 4000 mA`, `unlockLevel 2`: `<= 8000 mA`) khi bộ nguồn 5V, dây cấp và đầu nối chịu đủ dòng.

### 1. `bedlight/` — Hub đèn ngủ (ESP32-S3 N16R8, LCDWiki ES3C28P 2.8")

- **Bo mạch:** ESP32-S3 N16R8 (`qio_opi`, 16MB Flash, OPI PSRAM), màn hình ILI9341V + cảm ứng FT6336G (`LovyanGFX`).
- **Mạng / OTA:** mDNS `esp32-s3-bedlight.local` (`upload_protocol = espota`).
- **Phân bổ nhân:** Core 0 chạy mạng/thời tiết/Firebase; Core 1 chạy UI/cảm ứng/radar/IR/SD/PWM.

| Chân GPIO | Giao tiếp / Chức năng | Thiết bị / Ghi chú |
| :--- | :--- | :--- |
| `IO2` | LEDC PWM ch2 (`24 kHz`, 10-bit, gamma `1.85`) | MOSFET điều sáng đèn ngủ (`duty 18..1023`) |
| `IO3` | Digital Input | Mắt nhận hồng ngoại (IR Remote) |
| `IO14` | Digital Input | Chân `OUT` dự phòng của radar HLK-LD2410C |
| `IO21` | Digital Output (`HIGH` = ON) | Relay / SSR bật-tắt quạt |
| `IO43` / `IO44` | UART1 (`TX=43`, `RX=44`, `256000 bps`) | Radar hiện diện HLK-LD2410C |
| `IO15` / `IO16` | I2C (`SCL=15`, `SDA=16`, địa chỉ `0x64`) | Cảm biến giọng nói DFRobot DF2301Q (SEN0539-EN) |
| `IO38, 40, 39, 41, 48, 47` | SD_MMC 4-bit (`CLK, CMD, D0..D3`) | Khe thẻ microSD trên bo (lưu log CSV, GIF, backup) |
| `IO42` | Data Output | 1 LED RGB WS2812 onboard |
| `IO45` | LEDC PWM ch6 | Đèn nền màn hình LCD |

### 2. `esp32s3-fft/` — Ma trận LED 32x16 & Cảm biến (ESP32-S3 N16R8)

- **Bo mạch:** ESP32-S3 N16R8 (`qio_opi`), 512 LED WS2812B (`Adafruit_NeoMatrix` 32x16).
- **Mạng / OTA:** IP LAN tĩnh nạp qua `Secrets.h` (`<FFT_NODE_IP>`).

| Chân GPIO / Địa chỉ | Giao tiếp | Thiết bị / Ghi chú |
| :--- | :--- | :--- |
| `IO10` | Data Output | Tín hiệu dữ liệu 512 LED WS2812B (ma trận 32x16) |
| `IO8` / `IO9` | I2C chung (`SDA=8`, `SCL=9`) | Bus cảm biến môi trường & cử chỉ |
| `0x44` | I2C (`SHT45`) | Nhiệt độ & độ ẩm độ chính xác cao |
| `0x62` | I2C (`SCD40`) | Cảm biến CO2 quang âm NDIR + T/RH dự phòng |
| `0x10` | I2C (`VEML7700`) | Đo độ rọi ánh sáng phòng (Lux, auto-ranging) |
| `0x68` (EEPROM `0x57`) | I2C (`DS3231`) | Đồng hồ thời gian thực RTC giữ giờ UTC |
| `0x73` | I2C (`PAJ7620`) | Cảm biến cử chỉ tay (xoay 180° trong config) |

### 3. `aerial-hologram-s31/` — Prototype Hologram 3D (ESP32-S31-Function-CoreBoard-1)

- **SDK:** ESP-IDF `v6.1`. Hỗ trợ 2 tùy chọn màn hình (`HOLO_DISPLAY_IFACE_QSPI` mặc định hoặc `HOLO_DISPLAY_IFACE_I8080`).
- **Audio onboard (không tốn chân header J2):** `IO50..57` gắn cố định với codec `ES8311` + ampli 3W `NS4150B`.
- **Chân dự trữ không dùng lại:** `IO58` (UART0 TX), `IO59` (UART0 RX), `IO60` (RGB onboard), `IO61` (BOOT).

| Thành phần | Chân GPIO (chế độ QSPI mặc định) | Ghi chú |
| :--- | :--- | :--- |
| Màn hình 4.3" IPS (`NV3041A`, 480x272) | `CS=35, CLK=36, D0..D3=37..40, RST=42, BL=43, TE=44` | QSPI 4-lane @ 80 MHz |
| Cảm biến ToF `VL53L5CX` (`0x29`) | `SCL=45, SDA=46, INT=47, LPn=48` | I2C1 DMA |
| Cảm biến cử chỉ `PAJ7620U2` (`0x73`) | `SCL=49, SDA=4` | I2C2 riêng @ 400 kHz |
| Núm xoay `EC11` + nút nhấn | `A=1, B=2, SW=3` | PCNT |
| Chân trống dự phòng | `GPIO0` | Header J2 Pin 9 |

*(Ở chế độ fallback I8080 8-bit, `D2..D7` dùng `IO20..25` và `PAJ7620U2` dùng chung bus I2C1 với `VL53L5CX`.)*

### 4. `room-brain/` — Anna Hub Desktop App, Server điều phối & TTS/Discord Worker

- **Anna Hub Desktop App (Windows Tray + `pywebview`/WebView2):** Chạy ngầm ở khay hệ thống (`anna_tray.py` + `desktop_app.py`), luôn mở **full màn hình (maximized)** mỗi khi khởi động hoặc khôi phục lại qua `Alt+Space`, khay hệ thống, Taskbar hoặc shortcut desktop (tùy chọn bật *"Luôn khởi động ẩn xuống khay"* trong Cài đặt, mặc định tắt); bật sẵn WebView2 autoplay (`--autoplay-policy=no-user-gesture-required`), bấm `X` ẩn xuống tray và tự giải phóng WebGL/SSE, hỗ trợ restart cả tiến trình `:8080`/`:8090` mở từ bên ngoài, thông báo Windows Toast khi có lệnh PC chờ duyệt / cảnh báo CO2, kèm **3D Anna Taskbar Companion** (`desktop_pet.py` + `pet.html` + `pet_behavior.js`: **ẩn hoàn toàn khỏi Windows Taskbar**, log xoay vòng tại `data/logs/pet.log`, nạp **Three.js `0.164.1` cục bộ offline** tại `desktop_ui/vendor/three/`, nhân vật 3D PMX đi dạo trên mép Taskbar, kéo thả có trọng lực/đung đưa chân, 3 chế độ `Tự đi dạo`/`Theo chuột`/`Đứng yên`, chỉnh kích thước `120–340px`, bóng thoại **giọng Nhật + phụ đề Vietsub** đồng bộ **Giờ yên tĩnh & phiên chat đang mở** với Hub kèm Mic & lip-sync thời gian thực, menu biểu cảm/tư thế/nạp `.vmd`) và **3D PMX Model Previewer** (`avatar_preview.html`: offline Three.js, morph theo tên chính xác, hiệu ứng đỏ má/mắt sao/mắt tim/mắt `><`, 6 preset hoạt ảnh + nạp `.vmd`, tự lọc morph thừa tiết kiệm RAM/VRAM).
- **Hợp nhất không nhân bản mã nguồn:** Nhúng trực tiếp `ee-lab-pwa/` tại `/pwa/` cho máy tính (đồng bộ token an toàn qua `postMessage` loopback, giữ nguyên GitHub Pages cho điện thoại), đi kèm giao diện **Anna Studio** (`/studio/`) hỗ trợ đa phiên chat SQLite (ghim/đổi tên/tìm kiếm/nhân nhánh/bật-tắt Ẩn danh), poll nền `/api/room/status` mỗi 25s khi cửa sổ hiển thị, nút **🌙 Giờ yên tĩnh** đồng bộ giữa Hub & Pet + phát TTS theo từng tin nhắn (`/api/voice/speak`), LRU cache giọng nói tối đa **200 MB / 500 file WAV** (cả `:8080` và `:8090`), SSE streaming, Markdown/Code/LaTeX, Artifact pane, Edit & Regenerate, đính kèm ảnh/file (`Ctrl+V` / kéo thả), lệnh `/slash` & `@context`, và **Control Center** (Memories có ghim vĩnh viễn + Export/Import, sửa `anna_persona.md` & `user_profile.md` hot-reload, CRUD whitelist App/Script `shell=False`, Audit Log, thống kê Gemini Token & chi phí).
- **TTS Worker & Discord Voice Changer Headless (`:8090`):** Chạy GPU RTX 5050 (`PyTorch cu128`) với **Lazy/On-Demand Warmup** tiết kiệm RAM khi chờ, điều phối PortAudio qua thread **COM-MTA** riêng (lọc driver `WDM-KS`/`MME` mặc định, nhận đúng `CABLE In 16ch`), tích hợp sẵn `/tuner` (đồng bộ token `postMessage`) và API `/discord/*` (`discord_api.py`).
- **Bảo mật cục bộ:** `:8080` và `:8090` mặc định chỉ lắng nghe `127.0.0.1`; shell desktop nhận Bearer token qua `/api/desktop/bootstrap` giới hạn loopback + launch nonce (chặn proxy/Cloudflare Tunnel). Lệnh PC nhạy cảm (`pc.lock`, `pc.sleep`, `pc.shutdown_timer`, `pc.run_script`) luôn yêu cầu bấm **Duyệt** (TTL 60s, `shell=False`, không duyệt bằng giọng nói).

## Cấu trúc file

```text
room-ecosystem/
├── .github/workflows/pages.yml   # Tự động deploy ee-lab-pwa/ lên GitHub Pages
├── .gitignore                    # Bỏ qua secrets, builds, data, audio/weights
├── LICENSE                       # MIT License (© 2026 n0miap)
├── README.md                     # Tài liệu tổng quan (Tiếng Việt + English)
├── room-ecosystem.code-workspace # Mở cả 5 dự án trong 1 cửa sổ VS Code
├── bedlight/                     # ESP32-S3 hub đèn ngủ (PlatformIO)
├── esp32s3-fft/                  # ESP32-S3 ma trận LED 32x16 & cảm biến (PlatformIO)
├── ee-lab-pwa/                   # PWA điều khiển + kho linh kiện + Cloudflare Worker
├── room-brain/                   # MQTT + FastAPI + SQLite + TTS worker
└── aerial-hologram-s31/          # ESP32-S31 hologram 3D + SimPC + Tools (ESP-IDF)
```

<details>
<summary><b>Xem cây file chi tiết từng module</b></summary>

```text
bedlight/
├── platformio.ini                # Môi trường esp32-s3-n16r8, lib_deps, espota
├── include/
│   ├── Secrets.example.h         # Mẫu cấu hình cục bộ (copy → Secrets.h)
│   ├── HardwarePins.h            # Toàn bộ GPIO, PWM, mặc định radar/lux/climate
│   ├── EspNowLink.h              # Giao thức nhị phân chung (khớp byte-for-byte với FFT)
│   ├── AppTypes.h / Config.h     # Kiểu dữ liệu, SystemSettings, enum hành động
│   ├── WebDashboard*.h           # REST API /api/* và giao diện web cục bộ
│   ├── FirebaseBridge.h          # Cầu đồng bộ Firebase RTDB
│   └── VietnameseFont.h          # Font bitmap tiếng Việt cho LCD
└── src/
    ├── main.cpp                  # Setup, ESP-NOW callbacks, loop Core 1
    ├── Device.cpp / DeviceCore.cpp # Điều khiển đèn/quạt/FFT, lưu/đọc NVS
    ├── DisplayDriver.cpp / DisplayTabs.cpp # Giao diện LCD 2.8" & cảm ứng
    ├── RadarControl.cpp          # Radar LD2410C, tự học đường cong Lux, climate fan
    ├── SleepLogger.cpp           # Ghi & quản lý log CSV giấc ngủ/môi trường
    ├── WeatherClient.cpp         # Lấy thời tiết (MET Norway / cache)
    ├── BackupManager.cpp / Storage.cpp # Sao lưu đám mây, SD card, GIF
    └── CommandRouter.cpp / WebDashboard.cpp / FirebaseBridge.cpp

esp32s3-fft/
├── platformio.ini                # Môi trường esp32-s3-n16r8, espota
├── include/
│   ├── Secrets.example.h         # Mẫu Wi-Fi, OTA, token, FFT_LAN_IP
│   ├── Config.h                  # Pinout I2C/LED, trần công suất an toàn 1800mA
│   ├── EspNowLink.h              # Bản sao byte-for-byte của giao thức ESP-NOW
│   └── RoomSensors.h / AudioFFT.h / Effects.h / APIFetch.h / GestureControl.h
└── src/
    ├── main.cpp                  # ESP-NOW, web server nhỏ, UDP FFT & render loop
    ├── RoomSensors.cpp           # Driver SHT45, SCD40, VEML7700, DS3231
    ├── AudioFFT.cpp              # Nhận UDP :12345, FFT 256 mẫu, hiển thị
    ├── Effects.cpp               # 8 theme standby (Lửa, Mưa, Sóng, F1, Env...)
    ├── GestureControl.cpp        # Task đọc cử chỉ PAJ7620
    ├── APIFetch.cpp              # Thời tiết & F1 ticker
    └── AppState.cpp              # NVS, auto brightness & gamma LUT

ee-lab-pwa/
├── index.html                    # Giao diện chính + script includes (?v=)
├── sw.js / manifest.json         # Service Worker (CACHE_NAME, APP_SHELL) & PWA config
├── package.json                  # Scripts: build:css, build:worker, bump:cache, test
├── js/
│   ├── app.js / lazy_loader.js / auth.js / cloud.js # Core, E2EE vault, Firebase
│   ├── bedlight.js / bedlight_weather.js / bedlight_logs.js / bedlight_tools.js
│   ├── room_brain.js             # Tab điều khiển Room Brain & giọng nói
│   ├── data.js / boxes.js / pinout.js / batch_scan.js / ai.js / knowledge_db.js
│   ├── achievement74.js          # Bộ sưu tập IC họ 74xx
│   └── projects*.js              # Lab SAP-1 8-bit, Analog Computer, Proteus sandbox
├── cloudflare_worker/            # Proxy cào pinout, giá linh kiện, AI cache
│   ├── wrangler.toml / worker.js # Worker bundle
│   └── src/routes/{ai,cache,pinout,price}.js
├── scripts/                      # build-worker.mjs, bump-cache.mjs
└── tests/*.test.mjs              # 47 bài test unit & hợp đồng liên repo

room-brain/
├── docker-compose.yml            # Mosquitto (:1883/:9001) + FastAPI (:8080)
├── .env.example                  # Mẫu biến môi trường (copy → .env)
├── mosquitto/mosquitto.conf      # Cấu hình broker MQTT
├── anna_tray.py                  # Hub khay hệ thống Windows (single-instance + auto-start)
├── desktop_app.py                # Cửa sổ pywebview/WebView2 luôn full màn hình khi mở/khôi phục, dark title bar, Alt+Space, Windows Toasts
├── desktop_pet.py                # 3D Anna Taskbar Companion trong suốt tùy chọn (PMX đi trên Taskbar, kéo thả trọng lực, giọng Nhật + Vietsub, tắt mặc định)
├── desktop_ui/                   # Giao diện Anna Studio, Control Center, Discord Voice, 3D PMX & Taskbar Companion
│   ├── index.html / avatar_preview.html / pet.html
│   ├── css/studio.css
│   ├── vendor/three/             # Gói Three.js 0.164.1 cục bộ offline (MMDLoader, OutlineEffect, OrbitControls)
│   └── js/{api,markdown,artifact,chat,control,discord,lab_frame,tuner_frame,pmx_morph_utils,pet_behavior,app}.js
├── brain/                        # FastAPI server, intent router, SQLite đa phiên, SSE Gemini agent
│   ├── user_profile.example.md   # Mẫu hồ sơ 2 tầng (copy → data/user_profile.md)
│   └── app/{main,llm_anna,context_hub,pc_tools,device_bridge,intent_router,storage,config}.py
├── tts_worker/                   # Worker TTS/RVC GPU (:8090, lazy warmup, LRU cache), /tuner & Discord COM-MTA API (/discord/*)
└── tests/                        # 74 Python unittest + 5 Node.js UI/PMX/Pet/offline-Three.js test

aerial-hologram-s31/
├── CMakeLists.txt / sdkconfig.defaults # Cấu hình dự án ESP-IDF v6.1
├── main/{app_main.cpp, board_pins.hpp} # Entry point & sơ đồ chân S31
├── components/engine3d/          # Rasterizer 3D, math3d, builtin meshes, HUD
├── components/interaction/       # Air-touch UI & lọc cử chỉ
├── SimPC/                        # Giả lập SDL2 & web (`sim_web.html`)
└── Tools/{obj_to_h3d.py, uploader.py} # Chuyển `.obj` → `.h3d` & nạp asset
```

</details>

## Giao thức & Hợp đồng liên repo

### 1. Giao thức nhị phân `EspNowLink.h` (`#pragma pack(push, 1)`)

`bedlight/include/EspNowLink.h` và `esp32s3-fft/include/EspNowLink.h` **phải giống nhau từng byte**.

| Gói dữ liệu | Magic | Hướng | Nội dung chính |
| :--- | :--- | :--- | :--- |
| `EspNowCommandPacket` | `0xB3D1` | `bedlight` → `fft` | Lệnh nguồn (`OFF`/`FORCE_ON`/`AUTO_SYNC`), độ sáng, tốc độ, theme `0..7`, hiệu chuẩn/reboot SCD40 |
| `EspNowTelemetryPacket` | `0xF770` | `fft` → `bedlight` | Trạng thái sáng, theme đang chạy, visualizer UDP, 2 dòng info (`64` byte mỗi dòng) |
| `EspNowConfigPacket` | `0xCF60` | `bedlight` → `fft` | Thời tiết, lịch ngủ, NTP epoch, `fftUnlockLvl`/`fftMaxMa`, đường cong Lux ngày/đêm |
| `EspNowHealthPacket` | `0x48E10001` | `fft` → `bedlight` | Uptime, heap, nhiệt chip, RSSI, `estCurrentMa`, `powerScalePct`, lỗi Wi-Fi/ESP-NOW/I2C |
| `EspNowEnvPacket` | `0xE1700001` | `fft` → `bedlight` | `SHT45` T/RH, `SCD40` CO2, `DS3231` RTC epoch, `VEML7700` Lux, cờ lỗi cảm biến |

### 2. Cổng mạng, Đường dẫn Cloud & Quy ước đồng bộ

| Kênh / Endpoint | Vai trò | Ghi chú |
| :--- | :--- | :--- |
| UDP `:12345` | Stream audio FFT (`256` mẫu `float`) | Gửi tới `<FFT_NODE_IP>` |
| MQTT `:1883` / WS `:9001` | Broker `room-brain` | Mosquitto trong `docker-compose.yml` |
| HTTP `:8080` | `room-brain` FastAPI | `/studio/`, `/pwa/`, `/api/sessions/*` (SSE), `/api/voice/speak`, `/api/memories/*`, `/api/{persona,profile}`, `/api/pc/*`, `/api/usage/tokens`, `/api/desktop/bootstrap` |
| HTTP `:8090` | `tts_worker` | Worker tổng hợp giọng nói GPU (lazy warmup, `/warmup`), `/tuner` và Discord Voice headless API (`/discord/*`) |
| `<firebase-rtdb>/ee_lab_v2/bedlight` | Đồng bộ trạng thái & lệnh từ xa | Xác thực qua Firebase Rules & `ee-lab-pwa/js/auth.js` |
| `/logs/sleep.csv` & `/logs/sleep_sessions.csv` | Dữ liệu giấc ngủ / môi trường | Schema **14 cột** (gồm `RoomLux`) và **10 cột** · LAN ghép `sleep_prev.csv` + `sleep.csv` (~1.5 MB), Cloud lazy-load kho `/logs_daily/YYYY-MM-DD` (14 ngày), biểu đồ hỗ trợ kéo chọn vùng zoom |
| **Quiet Hours Lock** | Khóa loa ngoài khi ngủ | `room-brain` đồng bộ `SleepDetectState` (`PRE_SLEEP`, `SLEEPING`) từ `bedlight` |
| **PWA Cache Busting** | Cập nhật sạch cho điện thoại | Sửa JS/CSS/HTML trong `ee-lab-pwa/` phải chạy `npm run bump:cache` |

## Cheat-sheet thao tác nhanh

Mở cả 5 phần trong 1 cửa sổ VS Code bằng [`room-ecosystem.code-workspace`](./room-ecosystem.code-workspace).

### PWA & Cloudflare Worker (`ee-lab-pwa/`)
```bash
cd ee-lab-pwa
npm test                  # Chạy 53 test unit & kiểm tra hợp đồng liên repo
npm run bump:cache        # Tăng CACHE_NAME trong sw.js và ?v= trong index.html
npm run build:worker      # Đóng gói cloudflare_worker/src → worker.js
npm run build:css         # Build lại css/tailwind.min.css
```

### Firmware ESP32-S3 (`bedlight/`, `esp32s3-fft/` — PlatformIO)
*Lần đầu hãy copy `include/Secrets.example.h` → `include/Secrets.h` và điền thông tin Wi-Fi / token / `<FFT_NODE_IP>`.*

```powershell
$pio = "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe"

# Compile
& $pio run -d "bedlight"
& $pio run -d "esp32s3-fft"

# Nạp OTA qua mạng LAN
& $pio run -d "bedlight" -t upload
& $pio run -d "esp32s3-fft" -t upload
```

### Room Brain (`room-brain/` — Docker Compose)
*Lần đầu copy `room-brain/.env.example` → `room-brain/.env` và điền cấu hình.*

```bash
cd room-brain
docker compose up -d      # Khởi động Mosquitto + FastAPI
docker compose logs -f    # Xem log
```

### Prototype Hologram (`aerial-hologram-s31/` — ESP-IDF v6.1)
```bash
cd aerial-hologram-s31
idf.py set-target esp32s31
idf.py build
```

## Bảo mật, Bên thứ ba & Bản quyền

- **Bảo mật:** Các file bí mật (`include/Secrets.h`, `.env`, API keys, config Discord/tunnel), database runtime, dataset giọng nói và trọng số ML đều được loại khỏi Git qua [`.gitignore`](./.gitignore). Trong README này các IP LAN tĩnh được thay bằng `<FFT_NODE_IP>`.
- **Tài sản bên thứ ba đi kèm trong `ee-lab-pwa/`:**
  - Tailwind CSS (`ee-lab-pwa/css/tailwind.min.css`) — MIT License
  - Lucide Icons (`ee-lab-pwa/vendor/lucide.min.js`) — ISC License
- **Lịch sử repo cũ:** Repo này gộp từ `n0miap/bedlight`, `n0miap/esp32s3-fft`, `n0miap/vui-vui` (giữ nguyên toàn bộ lịch sử commit bằng `git subtree`) cùng 2 dự án local (`room-brain`, `aerial-hologram-s31`). URL Pages cũ (`https://n0miap.github.io/vui-vui/`) đã được đặt trang tự chuyển hướng sang URL mới.
- **Giấy phép:** [MIT License](./LICENSE) © 2026 `n0miap`.

---

# English

A unified monorepo for a personal smart-room hardware and software ecosystem: an ESP32-S3 smart bedlight hub with radar and touchscreen, a 32x16 FFT LED matrix with environmental sensors, a mobile-ready PWA for control and EE Lab inventory, a local orchestrator + GPU TTS worker, and an ESP32-S31 polarized 3D hologram prototype.

**Contents:**
[Development Transparency](#development-transparency) · [Status & Roadmap](#status--roadmap) · [System Architecture](#system-architecture) · [Hardware & GPIO Pinouts](#hardware--gpio-pinouts) · [File Structure](#file-structure) · [Protocols & Cross-Repo Contracts](#protocols--cross-repo-contracts) · [Quick Command Cheat-Sheet](#quick-command-cheat-sheet) · [Security & License](#security-third-party-assets--license)

## Development Transparency

To be upfront about how this repository is created and maintained:

- **Hardware & Physical Integration (`n0miap`):** Component selection, wiring, physical installation, requirements, and real-world room testing.
- **Software & Documentation (AI — Google Gemini):** All source code (ESP32 firmware, web/PWA, Cloudflare Worker, Python backends, scripts, tests) and documentation (including this README) are written and maintained with **AI (Google Gemini)**.

## Status & Roadmap

| Component | Role | Current Status |
| :--- | :--- | :--- |
| [`bedlight/`](./bedlight) | Smart bedlight hub (touch LCD, radar, IR, voice, PWM, SD, Firebase) | **Running daily** |
| [`esp32s3-fft/`](./esp32s3-fft) | 32x16 FFT LED matrix + 5 I2C sensors (`SHT45`, `SCD40`, `VEML7700`, `DS3231`, `PAJ7620`) | **Running daily** |
| [`ee-lab-pwa/`](./ee-lab-pwa) | Room control PWA + EE Lab parts inventory + Cloudflare Worker proxy | **Running daily** ([Live](https://n0miap.github.io/room-ecosystem/)) |
| [`room-brain/`](./room-brain) | **Anna Hub Desktop App** (`pywebview`/WebView2 background tray shell) + local orchestrator (Mosquitto MQTT, FastAPI, multi-session SQLite + SSE streaming, Control Center, whitelisted PC Agent) + GPU TTS worker & headless Discord Voice Changer | **Running on Windows laptop** (Mini PC split ready via separate URLs) |
| [`aerial-hologram-s31/`](./aerial-hologram-s31) | ESP32-S31 polarized AIRR 3D hologram + PC simulator + `.obj` → `.h3d` tools | **Prototype / design stage** |

**Planned next steps:**
- Move `room-brain` (Mosquitto + FastAPI) onto a dedicated 24/7 Mini PC.
- Finish hardware assembly and AIRR optical alignment for `aerial-hologram-s31`.
- Standardize local helper scripts for the single root `.git` monorepo layout.

## System Architecture

```mermaid
flowchart TB
  subgraph Room["In-Room Hardware"]
    BL["bedlight (ESP32-S3 Hub, esp32-s3-bedlight.local)"]
    FFT["esp32s3-fft (32x16 LED + 5 I2C Sensors)"]
    HOLO["aerial-hologram-s31 (ESP32-S31 AIRR, Prototype)"]
  end

  subgraph Cloud["Cloud & Web"]
    FB["Firebase RTDB (ee_lab_v2/bedlight)"]
    CF["Cloudflare Worker (Pinout / Price / AI Cache)"]
    GH["GitHub Pages (ee-lab-pwa)"]
  end

  subgraph Local["Local Host (Laptop / Future Mini PC)"]
    MQTT["Mosquitto MQTT (:1883 / :9001)"]
    BRAIN["room-brain FastAPI + SQLite (:8080)"]
    TTS["TTS Worker GPU (:8090)"]
  end

  PHONE["Phone / Browser (PWA)"]

  BL <-->|"ESP-NOW binary (EspNowLink.h)"| FFT
  LOCAL_AUDIO["PC / Audio Stream"] -->|"UDP :12345 (256-sample float)"| FFT
  BL <-->|"HTTPS / JSON"| FB
  BL -.->|"Sync SleepDetectState / Quiet Hours"| BRAIN
  PHONE <-->|"Static PWA"| GH
  PHONE <-->|"LAN HTTP /api/* or Firebase"| BL
  PHONE <-->|"HTTPS"| CF
  PHONE <-->|"HTTPS"| FB
  PHONE <-->|"REST / WebSocket"| BRAIN
  BRAIN <--> MQTT
  BRAIN <-->|"Local HTTP"| TTS
```

## Hardware & GPIO Pinouts

> [!WARNING]
> **Electrical safety notes:**
> - **Bedlight MOSFET (`bedlight`):** Driven with 24kHz PWM on `IO2`. Verify LED strip voltage/current and MOSFET heatsinking before continuous load; properly isolate the fan relay/SSR stage (`IO21`).
> - **512x WS2812B LED matrix (`esp32s3-fft`):** Default safe current budget is **`1800 mA`** (day `hwBr <= 80`, night `hwBr <= 18`). Only raise runtime unlock levels (`unlockLevel 1`: `<= 4000 mA`, `unlockLevel 2`: `<= 8000 mA`) if your 5V PSU, wiring gauge, and connectors are rated for that load.

### 1. `bedlight/` — Smart Bedlight Hub (ESP32-S3 N16R8, LCDWiki ES3C28P 2.8")

- **Board:** ESP32-S3 N16R8 (`qio_opi`, 16MB Flash, OPI PSRAM), ILI9341V display + FT6336G touch (`LovyanGFX`).
- **Network / OTA:** mDNS `esp32-s3-bedlight.local` (`upload_protocol = espota`).
- **Core split:** Core 0 handles networking/weather/Firebase; Core 1 handles UI/touch/radar/IR/SD/PWM.

| GPIO | Interface / Function | Connected Hardware / Notes |
| :--- | :--- | :--- |
| `IO2` | LEDC PWM ch2 (`24 kHz`, 10-bit, gamma `1.85`) | Bedlight dimming MOSFET (`duty 18..1023`) |
| `IO3` | Digital Input | IR receiver |
| `IO14` | Digital Input | Backup `OUT` pin from HLK-LD2410C radar |
| `IO21` | Digital Output (`HIGH` = ON) | Fan relay / SSR control |
| `IO43` / `IO44` | UART1 (`TX=43`, `RX=44`, `256000 bps`) | HLK-LD2410C presence radar |
| `IO15` / `IO16` | I2C (`SCL=15`, `SDA=16`, addr `0x64`) | DFRobot DF2301Q (SEN0539-EN) offline voice sensor |
| `IO38, 40, 39, 41, 48, 47` | SD_MMC 4-bit (`CLK, CMD, D0..D3`) | Onboard microSD slot (CSV logs, GIFs, backups) |
| `IO42` | Data Output | Onboard WS2812 RGB LED |
| `IO45` | LEDC PWM ch6 | LCD backlight |

### 2. `esp32s3-fft/` — 32x16 LED Matrix & Sensor Node (ESP32-S3 N16R8)

- **Board:** ESP32-S3 N16R8 (`qio_opi`), 512 WS2812B LEDs (`Adafruit_NeoMatrix` 32x16).
- **Network / OTA:** Static LAN IP loaded from `Secrets.h` (`<FFT_NODE_IP>`).

| GPIO / I2C Address | Interface | Connected Hardware / Notes |
| :--- | :--- | :--- |
| `IO10` | Data Output | 512x WS2812B LED matrix data line |
| `IO8` / `IO9` | Shared I2C (`SDA=8`, `SCL=9`) | Environmental & gesture sensor bus |
| `0x44` | I2C (`SHT45`) | High-accuracy temperature & humidity |
| `0x62` | I2C (`SCD40`) | Photoacoustic NDIR CO2 + fallback T/RH |
| `0x10` | I2C (`VEML7700`) | Ambient Lux sensor (auto-ranging) |
| `0x68` (EEPROM `0x57`) | I2C (`DS3231`) | Battery-backed UTC RTC |
| `0x73` | I2C (`PAJ7620`) | Gesture sensor (`ROTATE_180` in config) |

### 3. `aerial-hologram-s31/` — 3D Hologram Prototype (ESP32-S31-Function-CoreBoard-1)

- **SDK:** ESP-IDF `v6.1`. Supports `HOLO_DISPLAY_IFACE_QSPI` (default) or `HOLO_DISPLAY_IFACE_I8080`.
- **Onboard audio (0 J2 pins used):** `IO50..57` are hard-wired to the `ES8311` codec + `NS4150B` 3W amp.
- **Reserved pins:** `IO58` (UART0 TX), `IO59` (UART0 RX), `IO60` (onboard RGB), `IO61` (BOOT).

| Peripheral | GPIO (default QSPI mode) | Notes |
| :--- | :--- | :--- |
| 4.3" IPS display (`NV3041A`, 480x272) | `CS=35, CLK=36, D0..D3=37..40, RST=42, BL=43, TE=44` | 4-lane QSPI @ 80 MHz |
| `VL53L5CX` ToF (`0x29`) | `SCL=45, SDA=46, INT=47, LPn=48` | I2C1 DMA |
| `PAJ7620U2` gesture (`0x73`) | `SCL=49, SDA=4` | Dedicated I2C2 @ 400 kHz |
| `EC11` rotary encoder + button | `A=1, B=2, SW=3` | PCNT |
| Spare GPIO | `GPIO0` | Header J2 Pin 9 |

*(In fallback I8080 8-bit mode, `D2..D7` map to `IO20..25` and `PAJ7620U2` shares I2C1 with `VL53L5CX`.)*

### 4. `room-brain/` — Anna Hub Desktop App, Local Orchestrator & TTS/Discord Worker

- **Anna Hub Desktop App (Windows Tray + `pywebview`/WebView2):** Runs persistently in the system tray (`anna_tray.py` + `desktop_app.py`) and always launches/restores **maximized** whether reopened via `Alt+Space`, system tray, Taskbar, or desktop shortcut (optional *"Always start minimized to tray"* switch in Settings, off by default); enables WebView2 autoplay (`--autoplay-policy=no-user-gesture-required`), hides to tray on close while releasing WebGL/SSE resources, supports restarting externally launched `:8080`/`:8090` services, shows Windows Toast alerts for pending PC approvals and CO2/offline alerts, and includes an optional **3D Anna Taskbar Companion** (`desktop_pet.py` + `pet.html` + `pet_behavior.js`: **hidden completely from the Windows Taskbar**, rotating log at `data/logs/pet.log`, **offline vendored Three.js `0.164.1`** in `desktop_ui/vendor/three/`, 3D PMX character walking along the Taskbar, drag-and-drop pendulum/gravity physics, 3 modes `wander`/`follow`/`stay`, adjustable size `120–340px`, bilingual **Japanese voice + Vietsub** bubble sharing **Quiet Mode & active chat session** with the Hub alongside Mic input & real-time lip-sync, plus expressions/poses/`.vmd` loader) and the local **3D PMX Model Previewer** (`avatar_preview.html`: offline Three.js, exact-name morph lookup, built-in blush/star/heart/`><` anime overlays, 6 procedural animation presets + `.vmd` loader, and vertex morph pruning for lower RAM/VRAM).
- **Zero-duplication Hybrid Shell:** Serves `ee-lab-pwa/` directly at `/pwa/` inside the desktop app (loopback `postMessage` token sync; GitHub Pages untouched for phones). Pairs it with **Anna Studio** (`/studio/`) featuring multi-session SQLite chat (pin/rename/search/branch/toggleable Incognito), background `/api/room/status` polling every 25s when visible, a **🌙 Quiet Mode** switch synced between Hub & Pet + per-message on-demand TTS (`/api/voice/speak`), **200 MB / 500-WAV LRU voice cache** pruning on both `:8080` and `:8090`, real-time SSE streaming, offline Markdown/Code/LaTeX rendering, Artifact side pane, Edit & Regenerate, image/file attachments (`Ctrl+V` / drag-drop), `/slash` & `@context` chips, and a **Control Center** (pinned/categorized Memories with JSON Export/Import, hot-reload `anna_persona.md` & `user_profile.md` editors, `shell=False` App/Script whitelist CRUD, Audit Log, and Gemini token/cost charts).
- **GPU TTS Worker & Headless Discord Voice Changer (`:8090`):** Tuned for RTX 5050 (`PyTorch cu128`) with **Lazy/On-Demand Warmup** to keep idle RAM low, dedicated **COM-MTA** PortAudio control thread (filtering noisy `WDM-KS`/`MME` devices by default and recognizing `CABLE In 16ch`), embedded `/tuner` (`postMessage` token sync), and `/discord/*` (`discord_api.py`).
- **Local-only security:** `:8080` and `:8090` bind to `127.0.0.1` by default; `/api/desktop/bootstrap` requires loopback + per-launch nonce and rejects proxied/Cloudflare Tunnel headers. Sensitive PC actions (`pc.lock`, `pc.sleep`, `pc.shutdown_timer`, `pc.run_script`) always require an explicit **Approve** click (60s TTL, `shell=False`, never voice-approved).

## File Structure

```text
room-ecosystem/
├── .github/workflows/pages.yml   # Auto-deploys ee-lab-pwa/ to GitHub Pages
├── .gitignore                    # Excludes secrets, builds, data, audio/weights
├── LICENSE                       # MIT License (© 2026 n0miap)
├── README.md                     # Bilingual docs (Vietnamese + English)
├── room-ecosystem.code-workspace # Multi-root VS Code workspace
├── bedlight/                     # ESP32-S3 smart bedlight hub (PlatformIO)
├── esp32s3-fft/                  # ESP32-S3 32x16 LED matrix & sensors (PlatformIO)
├── ee-lab-pwa/                   # Control PWA + EE Lab inventory + Cloudflare Worker
├── room-brain/                   # MQTT + FastAPI + SQLite + TTS worker
└── aerial-hologram-s31/          # ESP32-S31 3D hologram + SimPC + Tools (ESP-IDF)
```

<details>
<summary><b>Expand detailed module tree</b></summary>

```text
bedlight/
├── platformio.ini                # esp32-s3-n16r8 env, lib_deps, espota
├── include/
│   ├── Secrets.example.h         # Local config template (copy → Secrets.h)
│   ├── HardwarePins.h            # GPIOs, PWM, radar/lux/climate defaults
│   ├── EspNowLink.h              # Shared binary protocol (byte-identical to FFT)
│   ├── AppTypes.h / Config.h     # Data types, SystemSettings, action enums
│   ├── WebDashboard*.h           # Local /api/* REST server & HTML UI
│   ├── FirebaseBridge.h          # Firebase RTDB sync bridge
│   └── VietnameseFont.h          # Embedded GFX bitmap font for LCD
└── src/
    ├── main.cpp                  # Setup, ESP-NOW callbacks, Core 1 loop
    ├── Device.cpp / DeviceCore.cpp # Lamp/fan/FFT control & NVS persistence
    ├── DisplayDriver.cpp / DisplayTabs.cpp # 2.8" touch LCD UI
    ├── RadarControl.cpp          # LD2410C radar, Lux curve learning, climate fan
    ├── SleepLogger.cpp           # Sleep & environment CSV logging
    ├── WeatherClient.cpp         # Weather fetching (MET Norway / cache)
    ├── BackupManager.cpp / Storage.cpp # Cloud backup, SD card, GIF playback
    └── CommandRouter.cpp / WebDashboard.cpp / FirebaseBridge.cpp

esp32s3-fft/
├── platformio.ini                # esp32-s3-n16r8 env, espota
├── include/
│   ├── Secrets.example.h         # Wi-Fi, OTA, token & FFT_LAN_IP template
│   ├── Config.h                  # I2C/LED pins & default 1800mA power guardrails
│   ├── EspNowLink.h              # Byte-identical copy of bedlight ESP-NOW protocol
│   └── RoomSensors.h / AudioFFT.h / Effects.h / APIFetch.h / GestureControl.h
└── src/
    ├── main.cpp                  # ESP-NOW, mini HTTP server, UDP FFT & render loop
    ├── RoomSensors.cpp           # SHT45, SCD40, VEML7700, DS3231 drivers
    ├── AudioFFT.cpp              # UDP :12345 receiver, 256-sample FFT visualizer
    ├── Effects.cpp               # 8 standby themes (Fire, Rain, Ocean, F1, Env...)
    ├── GestureControl.cpp        # PAJ7620 gesture task
    ├── APIFetch.cpp              # Weather & F1 ticker fetcher
    └── AppState.cpp              # NVS, auto brightness & gamma LUT

ee-lab-pwa/
├── index.html                    # Main UI + versioned script includes (?v=)
├── sw.js / manifest.json         # Service Worker (CACHE_NAME, APP_SHELL) & PWA manifest
├── package.json                  # Scripts: build:css, build:worker, bump:cache, test
├── js/
│   ├── app.js / lazy_loader.js / auth.js / cloud.js # Core, E2EE vault, Firebase
│   ├── bedlight.js / bedlight_weather.js / bedlight_logs.js / bedlight_tools.js
│   ├── room_brain.js             # Room Brain control & voice UI
│   ├── data.js / boxes.js / pinout.js / batch_scan.js / ai.js / knowledge_db.js
│   ├── achievement74.js          # 74xx IC collection tracker
│   └── projects*.js              # SAP-1 8-bit, Analog Computer, Proteus sandbox
├── cloudflare_worker/            # Proxy for pinout scraping, prices, AI cache
│   ├── wrangler.toml / worker.js # Bundled Worker
│   └── src/routes/{ai,cache,pinout,price}.js
├── scripts/                      # build-worker.mjs, bump-cache.mjs
└── tests/*.test.mjs              # 47 unit & cross-repo contract tests

room-brain/
├── docker-compose.yml            # Mosquitto (:1883/:9001) + FastAPI (:8080)
├── .env.example                  # Environment template (copy → .env)
├── mosquitto/mosquitto.conf      # MQTT broker configuration
├── anna_tray.py                  # Windows system-tray hub (single-instance + auto-start)
├── desktop_app.py                # pywebview/WebView2 window (always-maximized launch/restore), dark title bar, Alt+Space, Windows Toasts
├── desktop_pet.py                # Optional transparent 3D Anna Taskbar Companion (PMX Taskbar walk, drag/gravity, JP voice + Vietsub, off by default)
├── desktop_ui/                   # Anna Studio, Control Center, Discord Voice, 3D PMX & Taskbar Companion UI
│   ├── index.html / avatar_preview.html / pet.html
│   ├── css/studio.css
│   ├── vendor/three/             # Offline vendored Three.js 0.164.1 bundle (MMDLoader, OutlineEffect, OrbitControls)
│   └── js/{api,markdown,artifact,chat,control,discord,lab_frame,tuner_frame,pmx_morph_utils,pet_behavior,app}.js
├── brain/                        # FastAPI server, intent router, multi-session SQLite, SSE Gemini agent
│   ├── user_profile.example.md   # 2-tier profile template (copy → data/user_profile.md)
│   └── app/{main,llm_anna,context_hub,pc_tools,device_bridge,intent_router,storage,config}.py
├── tts_worker/                   # GPU TTS/RVC worker (:8090, lazy warmup, LRU cache), /tuner & COM-MTA Discord API (/discord/*)
└── tests/                        # 74 Python unittests + 5 Node.js UI/PMX/Pet/offline-Three.js tests

aerial-hologram-s31/
├── CMakeLists.txt / sdkconfig.defaults # ESP-IDF v6.1 project config
├── main/{app_main.cpp, board_pins.hpp} # Entry point & S31 pin assignments
├── components/engine3d/          # 3D rasterizer, math3d, builtin meshes, HUD
├── components/interaction/       # Air-touch UI & gesture filter
├── SimPC/                        # SDL2 desktop simulator & `sim_web.html`
└── Tools/{obj_to_h3d.py, uploader.py} # `.obj` → `.h3d` converter & uploader
```

</details>

## Protocols & Cross-Repo Contracts

### 1. Binary Protocol: `EspNowLink.h` (`#pragma pack(push, 1)`)

`bedlight/include/EspNowLink.h` and `esp32s3-fft/include/EspNowLink.h` **must match byte-for-byte**.

| Packet | Magic | Direction | Payload Summary |
| :--- | :--- | :--- | :--- |
| `EspNowCommandPacket` | `0xB3D1` | `bedlight` → `fft` | Power mode (`OFF`/`FORCE_ON`/`AUTO_SYNC`), brightness, speed, theme `0..7`, SCD40/reboot commands |
| `EspNowTelemetryPacket` | `0xF770` | `fft` → `bedlight` | Matrix power state, active theme, UDP visualizer flag, two `64`-byte info lines |
| `EspNowConfigPacket` | `0xCF60` | `bedlight` → `fft` | Weather, sleep schedule, NTP epoch, `fftUnlockLvl`/`fftMaxMa`, day/night Lux curves |
| `EspNowHealthPacket` | `0x48E10001` | `fft` → `bedlight` | Uptime, heap, chip temp, RSSI, `estCurrentMa`, `powerScalePct`, Wi-Fi/ESP-NOW/I2C counters |
| `EspNowEnvPacket` | `0xE1700001` | `fft` → `bedlight` | `SHT45` T/RH, `SCD40` CO2, `DS3231` RTC epoch, `VEML7700` Lux, sensor flags |

### 2. Ports, Cloud Paths & Sync Invariants

| Channel / Endpoint | Purpose | Notes |
| :--- | :--- | :--- |
| UDP `:12345` | Audio FFT stream (`256` `float` samples) | Sent to `<FFT_NODE_IP>` |
| MQTT `:1883` / WS `:9001` | `room-brain` broker | Mosquitto via `docker-compose.yml` |
| HTTP `:8080` | `room-brain` FastAPI | `/studio/`, `/pwa/`, `/api/sessions/*` (SSE), `/api/voice/speak`, `/api/memories/*`, `/api/{persona,profile}`, `/api/pc/*`, `/api/usage/tokens`, `/api/desktop/bootstrap` |
| HTTP `:8090` | `tts_worker` | Local GPU speech synthesis worker (lazy warmup, `/warmup`), `/tuner`, and headless Discord Voice API (`/discord/*`) |
| `<firebase-rtdb>/ee_lab_v2/bedlight` | Remote state & command sync | Protected via Firebase Rules & `ee-lab-pwa/js/auth.js` |
| `/logs/sleep.csv` & `/logs/sleep_sessions.csv` | Sleep & env logs | **14-column** (incl. `RoomLux`) and **10-column** schemas · LAN merges `sleep_prev.csv` + `sleep.csv` (~1.5 MB), Cloud lazy-loads `/logs_daily/YYYY-MM-DD` (14 days), charts support drag-to-zoom |
| **Quiet Hours Lock** | Prevents loudspeaker output while sleeping | `room-brain` syncs `SleepDetectState` (`PRE_SLEEP`, `SLEEPING`) from `bedlight` |
| **PWA Cache Busting** | Clean mobile updates | Run `npm run bump:cache` after any JS/CSS/HTML edit in `ee-lab-pwa/` |

## Quick Command Cheat-Sheet

Open all five subprojects in one VS Code window via [`room-ecosystem.code-workspace`](./room-ecosystem.code-workspace).

### PWA & Cloudflare Worker (`ee-lab-pwa/`)
```bash
cd ee-lab-pwa
npm test                  # Run 53 unit & cross-repo contract tests
npm run bump:cache        # Bump CACHE_NAME in sw.js and ?v= in index.html
npm run build:worker      # Bundle cloudflare_worker/src → worker.js
npm run build:css         # Rebuild css/tailwind.min.css
```

### ESP32-S3 Firmware (`bedlight/`, `esp32s3-fft/` — PlatformIO)
*Copy each node's `include/Secrets.example.h` to `include/Secrets.h` and fill in your Wi-Fi / tokens / `<FFT_NODE_IP>` first.*

```powershell
$pio = "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe"

# Compile
& $pio run -d "bedlight"
& $pio run -d "esp32s3-fft"

# OTA upload over LAN
& $pio run -d "bedlight" -t upload
& $pio run -d "esp32s3-fft" -t upload
```

### Room Brain (`room-brain/` — Docker Compose)
*Copy `room-brain/.env.example` to `room-brain/.env` and configure your keys first.*

```bash
cd room-brain
docker compose up -d      # Start Mosquitto + FastAPI
docker compose logs -f    # Tail logs
```

### Hologram Prototype (`aerial-hologram-s31/` — ESP-IDF v6.1)
```bash
cd aerial-hologram-s31
idf.py set-target esp32s31
idf.py build
```

## Security, Third-Party Assets & License

- **Security:** Local secrets (`include/Secrets.h`, `.env`, API keys, Discord/tunnel configs), runtime SQLite data, voice datasets, and ML weights are excluded via [`.gitignore`](./.gitignore). Static LAN IPs are replaced with `<FFT_NODE_IP>` in this README.
- **Third-party assets bundled in `ee-lab-pwa/`:**
  - Tailwind CSS (`ee-lab-pwa/css/tailwind.min.css`) — MIT License
  - Lucide Icons (`ee-lab-pwa/vendor/lucide.min.js`) — ISC License
- **Former repositories:** Consolidated from `n0miap/bedlight`, `n0miap/esp32s3-fft`, and `n0miap/vui-vui` (full commit histories preserved via `git subtree`), plus two previously local projects (`room-brain`, `aerial-hologram-s31`). The legacy Pages URL (`https://n0miap.github.io/vui-vui/`) redirects automatically here.
- **License:** [MIT License](./LICENSE) © 2026 `n0miap`.
