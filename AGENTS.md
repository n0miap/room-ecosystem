# Room Brain — Codebase Table of Contents (`AGENTS.md`)

> Consult this map first; read target blocks in 1 shot instead of tiny probes. Lines inside `AUTO-TOC` are auto-synced by `toc-guard`.

## Runtime & Cross-Repo Contracts
- **Mini PC Stack**: Docker Compose (`mosquitto` `:1883` + `brain` FastAPI `:8080` + SQLite WAL).
- **TTS Worker (Laptop RTX 5050)**: FastAPI `:8090` (`PyTorch cu128` for Blackwell `sm_120`).
- **Quiet Hours Lock**: Must sync `SleepDetectState` (`PRE_SLEEP`, `SLEEPING`) from `bedlight` so loudspeaker output is never played while sleeping.

## File & Section Map
<!-- AUTO-TOC:ORDER README.md, docker-compose.yml, .env.example, brain/app/config.py, brain/app/intent_router.py, brain/app/main.py, tts_worker/setup_rtx5050.ps1, tts_worker/slice_anna_reference.ps1, tts_worker/server.py, tests/test_brain_core.py -->
<!-- AUTO-TOC:START -->
| File | Lines | Key Symbols & Line Ranges (Auto-Synced) |
| :--- | :--- | :--- |

> **Graphify (AST)**: 161 nodes · 266 edges · 16 communities | Top hubs: `process_episode()` (12), `create_app()` (12), `parse_ass_solo_anna()` (10), `parse_local_intent()` (10), `init_db()` (9)
<!-- AUTO-TOC:END -->
