from contextlib import closing
from datetime import datetime
import hmac
import os
import re
import sqlite3
import threading
import time
from typing import Any, Literal, Optional
import uuid

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from .config import BrainConfig
from .context_hub import InventorySnapshotStore, UserProfileStore, build_selective_context_blocks
from .device_bridge import BedlightClient, fetch_tts_preset_sig, request_tts_wav, stream_wav_to_fft_udp
from .intent_router import format_room_sensor_reply, is_quiet_hours_active, localize_intent_reply, parse_local_intent
from .llm_anna import ask_gemini_anna_bilingual, room_query_relevant, select_gemini_model, transcribe_audio_gemini
from .pc_tools import PcToolsManager
from .storage import (
    add_memory,
    append_chat_turn,
    clear_chat_turns,
    delete_memory,
    get_recent_chat_turns,
    init_db,
    list_memories,
    voice_cache_key,
)


_CACHE_ID_RE = re.compile(r"^[0-9a-f]{16,32}$")


class VoiceCommandRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    emergency_override: bool = False
    hour_override: Optional[int] = Field(default=None, ge=0, le=23)
    speak: bool = True
    language: Literal["vi", "ja"] = "vi"
    model_mode: Literal["auto", "fast", "smart"] = "auto"


class TelemetryUpdate(BaseModel):
    node_id: str
    sleep_state: Optional[str] = None
    lux: Optional[float] = None
    temp_c: Optional[float] = None
    co2_ppm: Optional[int] = None


class MemoryCreateRequest(BaseModel):
    fact: str = Field(..., min_length=3, max_length=200)


class PermissionsPatchRequest(BaseModel):
    permissions: dict[str, bool]


_CO2_ALERT_COOLDOWN_SEC = 1800.0
_LATE_ALERT_COOLDOWN_SEC = 3600.0


def evaluate_alert_hints(
    room_ctx: dict[str, Any],
    now_dt: datetime,
    now_mono: float,
    alert_last_mono: dict[str, float],
) -> list[str]:
    """Return one-shot cooldown-gated alert hints so Anna never nags on every turn."""
    hints: list[str] = []
    co2 = room_ctx.get("co2_ppm")
    if isinstance(co2, (int, float)) and co2 >= 1200:
        last_co2 = alert_last_mono.get("co2_high")
        if last_co2 is None or (now_mono - last_co2) >= _CO2_ALERT_COOLDOWN_SEC:
            hints.append(f"CO2 trong phòng đang hơi cao ({int(co2)} ppm), có thể nhắc nhẹ mở hé cửa/bật quạt 1 lần")
            alert_last_mono["co2_high"] = now_mono

    mins_of_day = now_dt.hour * 60 + now_dt.minute
    if 30 <= mins_of_day < 300:  # 00:30 - 04:59
        last_late = alert_last_mono.get("late_night")
        if last_late is None or (now_mono - last_late) >= _LATE_ALERT_COOLDOWN_SEC:
            hints.append(f"Đã khuya rồi ({now_dt.strftime('%H:%M')}), có thể nhắc nhẹ giữ sức 1 lần")
            alert_last_mono["late_night"] = now_mono
    return hints


def create_app(cfg: Optional[BrainConfig] = None) -> FastAPI:
    config = cfg or BrainConfig()
    bedlight = BedlightClient(config.bedlight_url, config.bedlight_token)
    inventory_store = InventorySnapshotStore(config.inventory_snapshot_path)
    profile_store = UserProfileStore(config.user_profile_path)
    pc_manager = PcToolsManager(config.pc_tools_path)
    state_lock = threading.Lock()
    fft_lock = threading.Lock()
    state: dict[str, Any] = {
        "sleep_state": "AWAKE",
        "last_telemetry": {},
        "last_bedlight_poll_mono": 0.0,
        "bedlight_snapshot": {},
        "tts_preset_sig": "",
        "last_tts_sig_poll_mono": 0.0,
        "active_fft_cancel": None,
        "alert_last_mono": {},
        "ctx_cache": {},
    }

    def verify_optional_bearer(authorization: Optional[str] = Header(default=None)) -> None:
        expected = (config.room_brain_token or "").strip()
        if not expected:
            return
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Missing Bearer token")
        provided = authorization[len("Bearer ") :].strip()
        if not hmac.compare_digest(provided, expected):
            raise HTTPException(status_code=401, detail="Invalid Bearer token")

    def _merged_room_context(force_poll: bool = False) -> dict[str, Any]:
        now_m = time.monotonic()
        with state_lock:
            should_poll = bool(config.bedlight_url) and (force_poll or (now_m - state["last_bedlight_poll_mono"] > 8.0))
        snap = bedlight.fetch_status(timeout=1.5) if should_poll else None
        with state_lock:
            if should_poll:
                state["last_bedlight_poll_mono"] = time.monotonic()
                if snap:
                    state["bedlight_snapshot"] = snap
                    if snap.get("sleep_state"):
                        state["sleep_state"] = snap["sleep_state"]
            ctx: dict[str, Any] = {
                "sleep_state": state["sleep_state"],
                **dict(state.get("bedlight_snapshot") or {}),
            }
            for node_data in list(state["last_telemetry"].values()):
                for k in ("temp_c", "hum", "lux", "co2_ppm", "sleep_state"):
                    if ctx.get(k) is None and node_data.get(k) is not None:
                        ctx[k] = node_data[k]
        return ctx

    def _current_tts_sig() -> str:
        if not config.tts_worker_url:
            return ""
        now_m = time.monotonic()
        with state_lock:
            stale = (now_m - state["last_tts_sig_poll_mono"]) > 15.0
            cur_sig = str(state["tts_preset_sig"])
        if not stale:
            return cur_sig
        tok = (config.room_brain_token or "").strip()
        new_sig = fetch_tts_preset_sig(config.tts_worker_url, bearer_token=tok, timeout=0.5)
        with state_lock:
            state["last_tts_sig_poll_mono"] = time.monotonic()
            if new_sig:
                state["tts_preset_sig"] = new_sig
            return str(state["tts_preset_sig"])

    app = FastAPI(title="Room Brain Orchestrator", version="0.2.0")
    init_db(config.sqlite_path)
    os.makedirs(config.voice_cache_dir, exist_ok=True)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "https://n0miap.github.io",
            "http://localhost:8000",
            "http://localhost:8080",
            "http://localhost:5173",
            "http://127.0.0.1:8000",
            "http://127.0.0.1:8080",
            "http://127.0.0.1:5173",
        ],
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health() -> dict[str, Any]:
        with state_lock:
            slp = state["sleep_state"]
            nodes = dict(state["last_telemetry"])
        return {
            "status": "ok",
            "sleep_state": slp,
            "tts_worker_url": config.tts_worker_url,
            "bedlight_url": config.bedlight_url,
            "gemini_configured": bool((config.gemini_api_key or "").strip()),
            "gemini_model": config.gemini_model,
            "gemini_smart_model": config.gemini_smart_model,
            "profile_loaded": bool(profile_store.get_core()),
            "supported_languages": ["vi", "ja"],
            "history_limit": config.history_turns,
            "inventory_synced": inventory_store.get_status()["synced"],
            "pending_approvals_count": len(pc_manager.list_pending_approvals()),
            "nodes": nodes,
        }

    @app.get("/api/room/status", dependencies=[Depends(verify_optional_bearer)])
    def room_status() -> dict[str, Any]:
        ctx = _merged_room_context(force_poll=True)
        with state_lock:
            nodes = dict(state["last_telemetry"])
        return {"ok": True, "room": ctx, "nodes": nodes}

    @app.post("/api/telemetry", dependencies=[Depends(verify_optional_bearer)])
    def ingest_telemetry(payload: TelemetryUpdate) -> dict[str, Any]:
        now = datetime.now().isoformat(timespec="seconds")
        with state_lock:
            if payload.sleep_state is not None:
                state["sleep_state"] = payload.sleep_state
            state["last_telemetry"][payload.node_id] = {
                "ts": now,
                "sleep_state": payload.sleep_state,
                "lux": payload.lux,
                "temp_c": payload.temp_c,
                "co2_ppm": payload.co2_ppm,
            }
            cur_sleep = state["sleep_state"]
        with closing(sqlite3.connect(config.sqlite_path)) as conn:
            with conn:
                conn.execute(
                    "INSERT INTO telemetry_events (ts, node_id, sleep_state, lux, temp_c, co2_ppm) VALUES (?, ?, ?, ?, ?, ?)",
                    (now, payload.node_id, payload.sleep_state, payload.lux, payload.temp_c, payload.co2_ppm),
                )
        return {"ok": True, "sleep_state": cur_sleep}

    @app.get("/api/voice/history", dependencies=[Depends(verify_optional_bearer)])
    def get_voice_history(limit: int = 24) -> dict[str, Any]:
        safe_limit = max(1, min(100, int(limit or config.history_turns)))
        return {"ok": True, "turns": get_recent_chat_turns(config.sqlite_path, limit=safe_limit)}

    @app.delete("/api/voice/history", dependencies=[Depends(verify_optional_bearer)])
    def reset_voice_history() -> dict[str, Any]:
        deleted = clear_chat_turns(config.sqlite_path)
        return {"ok": True, "deleted": deleted}

    @app.get("/api/memories", dependencies=[Depends(verify_optional_bearer)])
    def get_memories() -> dict[str, Any]:
        return {"ok": True, "memories": list_memories(config.sqlite_path, limit=50)}

    @app.post("/api/memories", dependencies=[Depends(verify_optional_bearer)])
    def create_memory(req: MemoryCreateRequest) -> dict[str, Any]:
        clean = " ".join(req.fact.strip().split())
        if len(clean) < 3:
            raise HTTPException(status_code=400, detail="Memory fact must be at least 3 non-space characters")
        saved = add_memory(config.sqlite_path, clean, source="manual", max_items=50)
        return {"ok": True, "saved": saved, "memories": list_memories(config.sqlite_path, limit=50)}

    @app.delete("/api/memories/{mem_id}", dependencies=[Depends(verify_optional_bearer)])
    def remove_memory(mem_id: int) -> dict[str, Any]:
        ok = delete_memory(config.sqlite_path, mem_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Memory not found")
        return {"ok": True, "deleted_id": mem_id}

    @app.get("/api/inventory/status", dependencies=[Depends(verify_optional_bearer)])
    def get_inventory_status() -> dict[str, Any]:
        return {"ok": True, **inventory_store.get_status()}

    @app.post("/api/inventory/sync", dependencies=[Depends(verify_optional_bearer)])
    async def sync_inventory_snapshot(request: Request) -> dict[str, Any]:
        raw_bytes = await request.body()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Empty inventory payload")
        if len(raw_bytes) > 4 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Inventory payload exceeds 4 MB limit")
        import json as _json
        try:
            payload = _json.loads(raw_bytes.decode("utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise HTTPException(status_code=400, detail="Invalid JSON payload") from exc
        if not isinstance(payload, dict):
            raise HTTPException(status_code=400, detail="Expected JSON object")
        status = inventory_store.save(payload)
        return {"ok": True, **status}

    @app.get("/api/pc/tools", dependencies=[Depends(verify_optional_bearer)])
    def get_pc_tools() -> dict[str, Any]:
        return {
            "ok": True,
            **pc_manager.get_public_config(),
            "inventory_status": inventory_store.get_status(),
        }

    @app.post("/api/pc/permissions", dependencies=[Depends(verify_optional_bearer)])
    def update_pc_permissions(req: PermissionsPatchRequest) -> dict[str, Any]:
        updated = pc_manager.update_permissions(req.permissions)
        return {"ok": True, "permissions": updated}

    @app.get("/api/pc/approvals", dependencies=[Depends(verify_optional_bearer)])
    def list_pc_approvals() -> dict[str, Any]:
        return {"ok": True, "pending_approvals": pc_manager.list_pending_approvals()}

    @app.post("/api/pc/approvals/{approval_id}/approve", dependencies=[Depends(verify_optional_bearer)])
    async def approve_pc_action(approval_id: str) -> dict[str, Any]:
        status_code, body = await run_in_threadpool(pc_manager.approve_pending, approval_id)
        if status_code != 200:
            raise HTTPException(status_code=status_code, detail=body.get("error") or "Approval failed")
        return body

    @app.post("/api/pc/approvals/{approval_id}/reject", dependencies=[Depends(verify_optional_bearer)])
    def reject_pc_action(approval_id: str) -> dict[str, Any]:
        status_code, body = pc_manager.reject_pending(approval_id)
        if status_code != 200:
            raise HTTPException(status_code=status_code, detail=body.get("error") or "Reject failed")
        return body

    @app.get("/api/pc/stats", dependencies=[Depends(verify_optional_bearer)])
    def get_pc_stats_endpoint() -> dict[str, Any]:
        if not pc_manager.get_permissions().get("pc_stats_read", False):
            raise HTTPException(status_code=403, detail="Permission 'pc_stats_read' is disabled")
        return {"ok": True, "stats": pc_manager.get_stats()}

    @app.post("/api/voice/transcribe", dependencies=[Depends(verify_optional_bearer)])
    async def transcribe_voice(request: Request, lang: str = "vi") -> dict[str, Any]:
        api_key = (config.gemini_api_key or "").strip()
        if not api_key:
            raise HTTPException(status_code=503, detail="GEMINI_API_KEY not configured")
        audio_bytes = await request.body()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty audio payload")
        if len(audio_bytes) > 5 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Audio exceeds 5 MB limit")
        content_type = request.headers.get("content-type", "audio/webm")
        try:
            text = await run_in_threadpool(
                transcribe_audio_gemini,
                audio_bytes,
                content_type,
                api_key,
                config.gemini_transcribe_model,
                lang,
            )
        except RuntimeError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        return {"ok": True, "text": text, "model": config.gemini_transcribe_model}

    @app.post("/api/voice/text", dependencies=[Depends(verify_optional_bearer)])
    def handle_voice_text(req: VoiceCommandRequest) -> dict[str, Any]:
        room_ctx = _merged_room_context(force_poll=False)
        hour = req.hour_override if req.hour_override is not None else datetime.now().hour
        quiet_locked = (not req.emergency_override) and is_quiet_hours_active(
            hour=hour,
            sleep_state=str(room_ctx.get("sleep_state") or "AWAKE"),
            start_hour=config.quiet_hours_start,
            end_hour=config.quiet_hours_end,
        )

        lang = "ja" if req.language == "ja" else "vi"
        intent = parse_local_intent(req.text)
        action_result: dict[str, Any] = {}
        remembered_fact = ""
        model_used = ""
        model_tier = "local"
        if intent:
            route = "local_fast"
            action = intent.action
            params = intent.params
            preset = intent.preset
            if action != "room.sensor_query":
                action_result = bedlight.execute_action(action, params)
            speak_text, subtitle_text = localize_intent_reply(intent, room_ctx, language=lang)
            reply = subtitle_text
        else:
            route = "llm_fallback"
            action = "gemini.chat"
            params = {}
            history = get_recent_chat_turns(config.sqlite_path, limit=config.history_turns)
            memories = list_memories(config.sqlite_path, limit=config.memory_limit)
            api_key = (config.gemini_api_key or "").strip()
            now_dt = datetime.now()
            now_mono = time.monotonic()
            with state_lock:
                alert_hints = evaluate_alert_hints(room_ctx, now_dt, now_mono, state["alert_last_mono"])
            include_telemetry = room_query_relevant(req.text)
            perms = pc_manager.get_permissions()
            extra_blocks = build_selective_context_blocks(
                user_text=req.text,
                permissions=perms,
                inventory_store=inventory_store,
                pc_manager=pc_manager,
                bedlight_client=bedlight,
                cache_state=state["ctx_cache"],
                user_profile_store=profile_store,
            )
            pc_actions_hint = pc_manager.build_enabled_actions_prompt()
            allowed_app_ids = set(pc_manager.get_apps_by_id().keys())
            allowed_script_ids = set(pc_manager.get_scripts_by_id().keys())
            chosen_model, chosen_tier = select_gemini_model(
                req.text,
                model_mode=req.model_mode,
                fast_model=config.gemini_model,
                smart_model=config.gemini_smart_model,
            )
            bi = ask_gemini_anna_bilingual(
                user_text=req.text,
                history=history,
                room_context=room_ctx,
                api_key=api_key,
                language=lang,
                model=chosen_model,
                history_limit=config.history_turns,
                memories=memories,
                persona_path=config.persona_path,
                now_dt=now_dt,
                include_room_telemetry=include_telemetry,
                alert_hints=alert_hints,
                extra_context_blocks=extra_blocks,
                pc_actions_hint=pc_actions_hint,
                allowed_app_ids=allowed_app_ids,
                allowed_script_ids=allowed_script_ids,
                user_profile_core=profile_store.get_core(),
                fallback_model=config.gemini_model,
                model_tier=chosen_tier,
            )
            model_used = str(bi.get("model_used") or chosen_model)
            model_tier = str(bi.get("model_tier") or chosen_tier)
            speak_text = bi["speak_text"]
            subtitle_text = bi["subtitle_text"]
            preset = bi["preset"]
            reply = subtitle_text
            llm_action = bi.get("action")
            if isinstance(llm_action, dict) and llm_action.get("name"):
                action = str(llm_action["name"])
                params = dict(llm_action.get("params") or {})
                if action.startswith("pc."):
                    action_result = pc_manager.dispatch_action(action, params)
                else:
                    action_result = bedlight.execute_action(action, params)
            rem = str(bi.get("remember") or "").strip()
            if rem:
                saved_mem = add_memory(config.sqlite_path, rem, source="auto", max_items=50)
                if saved_mem:
                    remembered_fact = saved_mem["fact"]

        append_chat_turn(config.sqlite_path, "user", req.text, action=action)
        append_chat_turn(config.sqlite_path, "assistant", reply, action=action)

        with closing(sqlite3.connect(config.sqlite_path)) as conn:
            with conn:
                conn.execute(
                    "INSERT INTO voice_logs (ts, utterance, action, muted_by_quiet_hours) VALUES (?, ?, ?, ?)",
                    (datetime.now().isoformat(timespec="seconds"), req.text, action, int(quiet_locked)),
                )

        # Japanese uses fixed edge_ja_nanami + JP RVC overrides, so VN /tuner sig only scopes Vietnamese cache
        voice_sig = _current_tts_sig() if (req.speak and not quiet_locked and lang == "vi") else ""
        cache_id = voice_cache_key(speak_text, preset, voice_sig=voice_sig, language=lang)
        cached_wav = os.path.join(config.voice_cache_dir, f"{cache_id}.wav")
        cache_hit = os.path.isfile(cached_wav)
        audio_url: Optional[str] = None

        if req.speak and not quiet_locked:
            wav_bytes: Optional[bytes] = None
            if cache_hit:
                with open(cached_wav, "rb") as wf:
                    wav_bytes = wf.read()
                audio_url = f"/api/voice/audio/{cache_id}.wav"
            elif config.tts_worker_url:
                tts_kwargs: dict[str, Any] = {
                    "text": speak_text,
                    "preset": preset,
                    "bearer_token": (config.room_brain_token or "").strip(),
                }
                if lang == "ja":
                    tts_kwargs.update(
                        {
                            "language": "japanese",
                            "base_voice": "edge_ja_nanami",
                            "pitch": 0,
                            "index_rate": 0.75,
                            "protect": 0.25,
                            "volume_envelope": 0.25,
                            "eq_preset": "balanced",
                        }
                    )
                else:
                    tts_kwargs["language"] = "vietnamese"
                tts_res = request_tts_wav(config.tts_worker_url, **tts_kwargs)
                if tts_res is not None:
                    wav_bytes, tts_headers = tts_res
                    hdr_sig = ""
                    for hk, hv in tts_headers.items():
                        if hk.lower() == "x-preset-sig":
                            hdr_sig = str(hv).strip()
                            break
                    if lang == "vi" and hdr_sig and hdr_sig != voice_sig:
                        with state_lock:
                            state["tts_preset_sig"] = hdr_sig
                            state["last_tts_sig_poll_mono"] = time.monotonic()
                        cache_id = voice_cache_key(speak_text, preset, voice_sig=hdr_sig, language=lang)
                        cached_wav = os.path.join(config.voice_cache_dir, f"{cache_id}.wav")
                    os.makedirs(config.voice_cache_dir, exist_ok=True)
                    tmp_wav = f"{cached_wav}.{uuid.uuid4().hex[:8]}.tmp"
                    with open(tmp_wav, "wb") as wf:
                        wf.write(wav_bytes)
                    os.replace(tmp_wav, cached_wav)
                    audio_url = f"/api/voice/audio/{cache_id}.wav"

            if wav_bytes and config.fft_stream_enabled and config.fft_udp_host:
                with fft_lock:
                    prev_cancel = state.get("active_fft_cancel")
                    if prev_cancel is not None:
                        prev_cancel.set()
                    cancel_ev = threading.Event()
                    state["active_fft_cancel"] = cancel_ev
                threading.Thread(
                    target=stream_wav_to_fft_udp,
                    args=(wav_bytes, config.fft_udp_host, config.fft_udp_port, "Anna", True, cancel_ev),
                    daemon=True,
                ).start()

        return {
            "ok": True,
            "route": route,
            "action": action,
            "params": params,
            "action_result": action_result,
            "pending_approval": action_result.get("approval") if action_result.get("requires_approval") else None,
            "language": lang,
            "model_used": model_used,
            "model_tier": model_tier,
            "reply_text": reply,
            "speak_text": speak_text,
            "subtitle_text": subtitle_text,
            "remembered_fact": remembered_fact,
            "preset": preset,
            "audio_muted": quiet_locked,
            "cache_hit": cache_hit,
            "cache_key": cache_id,
            "audio_url": audio_url,
            "room_context": room_ctx,
        }

    @app.get("/api/voice/audio/{cache_id}.wav", dependencies=[Depends(verify_optional_bearer)])
    def get_cached_audio(cache_id: str):
        if not _CACHE_ID_RE.match(cache_id):
            raise HTTPException(status_code=400, detail="Invalid cache_id")
        wav_path = os.path.join(config.voice_cache_dir, f"{cache_id}.wav")
        if not os.path.isfile(wav_path):
            raise HTTPException(status_code=404, detail="Cached audio not found")
        with open(wav_path, "rb") as wf:
            return Response(content=wf.read(), media_type="audio/wav")

    return app


app = create_app()
