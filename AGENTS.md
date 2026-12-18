# Room Brain — Codebase Table of Contents (`AGENTS.md`)

> Consult this map first; read target blocks in 1 shot instead of tiny probes. Lines inside `AUTO-TOC` are auto-synced by `toc-guard`.

## Runtime & Cross-Repo Contracts
- **Mini PC Stack**: Docker Compose (`mosquitto` `:1883` + `brain` FastAPI `:8080` + SQLite WAL).
- **TTS Worker (Laptop RTX 5050)**: FastAPI `:8090` (`PyTorch cu128` for Blackwell `sm_120`).
- **Quiet Hours Lock**: Must sync `SleepDetectState` (`PRE_SLEEP`, `SLEEPING`) from `bedlight` so loudspeaker output is never played while sleeping.
- **Anna Voice QA Pretest Gate**: Before returning ANY synthesized Anna voice WAV to the user, follow skill `anna-voice-qa` (`tts_worker/voice_pretest.py` DSP check + `read_file` self-listen + `--apply-eq` clarity chain + silent foreign phonetic normalization, max 2 retries).

## File & Section Map
<!-- AUTO-TOC:ORDER README.md, docker-compose.yml, .env.example, brain/app/config.py, brain/app/intent_router.py, brain/app/main.py, tts_worker/setup_rtx5050.ps1, tts_worker/slice_anna_reference.ps1, tts_worker/server.py, tts_worker/voice_pretest.py, tests/test_brain_core.py, tests/test_voice_pretest.py -->
<!-- AUTO-TOC:START -->
| File | Lines | Key Symbols & Line Ranges (Auto-Synced) |
| :--- | :--- | :--- |
| `tts_worker/tuner_ui.html` | ~272 | Module (272 lines) |

> **Graphify (AST)**: 290 nodes · 648 edges · 18 communities | Top hubs: `create_app()` (24), `analyze_wav_metrics()` (17), `run_benchmark()` (14), `create_tts_app()` (14), `list_available_models()` (13)
<!-- AUTO-TOC:END -->
