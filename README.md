# Room Brain (`Mini PC N100` + `Laptop RTX 5050` Waifu TTS)

Central brain for the `C:\Projects\room-ecosystem` smart-room stack (`bedlight`, `esp32s3-fft`, `ee-lab-pwa`, `aerial-hologram-s31`).

## Architecture
- **`brain/` (24/7 on Mini PC N100, Ubuntu Server + Docker)**:
  - `mosquitto` MQTT broker (`:1883` + WS `:9001`) with LWT heartbeats so ESP32 nodes fall back cleanly to ESP-NOW when offline.
  - FastAPI orchestrator + SQLite (`WAL` mode) + SSD voice cache + Quiet Hours / Bedlight `SleepDetectState` mute gate + Fast Local Intent router (`<0.5s`) before Gemini API fallback.
- **`tts_worker/` (on Laptop RTX 5050 8GB VRAM / 16GB RAM)**:
  - Runs local Japanese/VN Anna Yanami (Toono Hikaru) voice cloning via **Fish Speech** or **GPT-SoVITS** on **PyTorch 2.7+ CUDA 12.8 (`cu128`)** for Blackwell `sm_120`.
  - Keep `16GB RAM` system hygiene: run TTS worker on laptop without loading large 7B+ local LLMs simultaneously.

## Quick Setup (RTX 5050 Local TTS Test on Windows)
```powershell
cd C:\Projects\room-ecosystem\room-brain\tts_worker
.\setup_rtx5050.ps1
.\slice_anna_reference.ps1 -InputAudio "<path-to-your-anna-yanami-reel.mp3>"
```
