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
| `tts_worker/outputs/ab_v2/index.html` | ~73 | Module (73 lines) |
| `tts_worker/outputs/ab_v2/morning_report.html` | ~137 | Module (137 lines) |
| `tts_worker/outputs/ot_cv_final_md/index.html` | ~79 | Module (79 lines) |
| `tts_worker/outputs/ot_cv_final/index.html` | ~97 | Module (97 lines) |
| `tts_worker/outputs/ot_cv_screen/index.html` | ~106 | Module (106 lines) |
| `tts_worker/outputs/ot_cv_tune1/index.html` | ~133 | Module (133 lines) |
| `tts_worker/outputs/ot_cv_tune2/index.html` | ~133 | Module (133 lines) |
| `tts_worker/tuner_ui.html` | ~468 | Module (468 lines) |

> **Graphify (AST)**: 651 nodes · 1581 edges · 40 communities | Top hubs: `AnnaDiscordStudioApp` (49), `create_app()` (40), `DiscordVoiceEngine` (33), `create_tts_app()` (20), `analyze_wav_metrics()` (20)
<!-- AUTO-TOC:END -->
