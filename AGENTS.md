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

> **Graphify (AST)**: 192 nodes · 344 edges · 15 communities | Top hubs: `process_episode()` (13), `parse_ass_solo_anna()` (12), `create_app()` (12), `analyze_wav_metrics()` (11), `parse_local_intent()` (10)
<!-- AUTO-TOC:END -->
