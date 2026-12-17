from contextlib import asynccontextmanager, closing
from datetime import datetime
import os
import sqlite3
from typing import Any, Optional

from fastapi import FastAPI
from pydantic import BaseModel, Field

from .config import BrainConfig
from .intent_router import is_quiet_hours_active, parse_local_intent
from .storage import init_db, voice_cache_key


class VoiceCommandRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    emergency_override: bool = False
    hour_override: Optional[int] = Field(default=None, ge=0, le=23)


class TelemetryUpdate(BaseModel):
    node_id: str
    sleep_state: Optional[str] = None
    lux: Optional[float] = None
    temp_c: Optional[float] = None
    co2_ppm: Optional[int] = None


def create_app(cfg: Optional[BrainConfig] = None) -> FastAPI:
    config = cfg or BrainConfig()
    state: dict[str, Any] = {
        "sleep_state": "AWAKE",
        "last_telemetry": {},
        "tts_online": False,
    }

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        init_db(config.sqlite_path)
        os.makedirs(config.voice_cache_dir, exist_ok=True)
        yield

    app = FastAPI(title="Room Brain Orchestrator", version="0.1.0", lifespan=lifespan)

    @app.get("/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "sleep_state": state["sleep_state"],
            "tts_worker_url": config.tts_worker_url,
            "nodes": state["last_telemetry"],
        }

    @app.post("/api/telemetry")
    def ingest_telemetry(payload: TelemetryUpdate) -> dict[str, Any]:
        now = datetime.now().isoformat(timespec="seconds")
        if payload.sleep_state is not None:
            state["sleep_state"] = payload.sleep_state
        state["last_telemetry"][payload.node_id] = {
            "ts": now,
            "sleep_state": payload.sleep_state,
            "lux": payload.lux,
            "temp_c": payload.temp_c,
            "co2_ppm": payload.co2_ppm,
        }
        with closing(sqlite3.connect(config.sqlite_path)) as conn:
            with conn:
                conn.execute(
                    "INSERT INTO telemetry_events (ts, node_id, sleep_state, lux, temp_c, co2_ppm) VALUES (?, ?, ?, ?, ?, ?)",
                    (now, payload.node_id, payload.sleep_state, payload.lux, payload.temp_c, payload.co2_ppm),
                )
        return {"ok": True, "sleep_state": state["sleep_state"]}

    @app.post("/api/voice/text")
    def handle_voice_text(req: VoiceCommandRequest) -> dict[str, Any]:
        hour = req.hour_override if req.hour_override is not None else datetime.now().hour
        quiet_locked = (not req.emergency_override) and is_quiet_hours_active(
            hour=hour,
            sleep_state=state["sleep_state"],
            start_hour=config.quiet_hours_start,
            end_hour=config.quiet_hours_end,
        )
        intent = parse_local_intent(req.text)
        action = intent.action if intent else "llm.pending"
        reply = intent.reply_text if intent else "Mình đã ghi nhận câu này để chuyển sang Gemini LLM xử lý ạ."
        preset = intent.preset if intent else config.tts_speaker_preset
        cache_id = voice_cache_key(reply, preset)
        cached_wav = os.path.join(config.voice_cache_dir, f"{cache_id}.wav")

        with closing(sqlite3.connect(config.sqlite_path)) as conn:
            with conn:
                conn.execute(
                    "INSERT INTO voice_logs (ts, utterance, action, muted_by_quiet_hours) VALUES (?, ?, ?, ?)",
                    (datetime.now().isoformat(timespec="seconds"), req.text, action, int(quiet_locked)),
                )

        return {
            "ok": True,
            "route": "local_fast" if intent else "llm_fallback",
            "action": action,
            "params": intent.params if intent else {},
            "reply_text": reply,
            "preset": preset,
            "audio_muted": quiet_locked,
            "cache_hit": os.path.isfile(cached_wav),
            "cache_key": cache_id,
        }

    return app


app = create_app()
