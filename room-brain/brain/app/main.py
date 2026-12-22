from contextlib import closing
from datetime import datetime
import hmac
import json
import mimetypes
import os
from pathlib import Path
import re
import socket
import sqlite3
import threading
import time
from typing import Any, Iterator, Literal, Optional
import uuid

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from .config import BrainConfig
from .context_hub import (
    InventorySnapshotStore,
    UserProfileStore,
    build_selective_context_blocks,
    parse_user_profile_md,
)
from .device_bridge import BedlightClient, fetch_tts_preset_sig, request_tts_wav, stream_wav_to_fft_udp
from .intent_router import evaluate_audio_mute_state, is_quiet_hours_active, localize_intent_reply, parse_local_intent
from .llm_anna import (
    ANNA_SYSTEM_PROMPT,
    ask_gemini_anna_bilingual,
    ask_gemini_anna_stream,
    parse_slash_and_context_tags,
    room_query_relevant,
    sanitize_attachments_for_gemini,
    select_gemini_model,
    transcribe_audio_gemini,
    transcribe_audio_gemini_with_usage,
)

_ORIG_TRANSCRIBE_AUDIO_GEMINI = transcribe_audio_gemini
from .pc_tools import PcToolsManager, is_path_within_roots, is_sensitive_filename, list_notes_files
from .storage import (
    DEFAULT_SESSION_ID,
    add_memory,
    append_audit_log,
    append_chat_turn,
    branch_session,
    clear_chat_turns,
    create_session,
    delete_memory,
    delete_session,
    export_memories,
    get_recent_chat_turns,
    get_session,
    get_session_turns,
    get_token_usage_summary,
    import_memories,
    init_db,
    list_audit_log,
    list_memories,
    list_sessions,
    prune_wav_cache_lru,
    record_token_usage,
    search_sessions_and_turns,
    touch_wav_cache_entry,
    truncate_session_turns_from,
    update_memory,
    update_session,
    voice_cache_key,
)

_CACHE_ID_RE = re.compile(r"^[0-9a-f]{16,32}$")
_SESSION_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
_CO2_ALERT_COOLDOWN_SEC = 1800.0
_LATE_ALERT_COOLDOWN_SEC = 3600.0
_DEFAULT_PERSONA_PATH = Path(__file__).resolve().parents[1] / "anna_persona.md"
_DEFAULT_PROFILE_EXAMPLE_PATH = Path(__file__).resolve().parents[1] / "user_profile.example.md"
_FAVICON_PATH = Path(__file__).resolve().parents[2] / "data" / "anna_hub.ico"
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost", "testclient"})
_DESKTOP_FOCUS_ROUTES = frozenset({"chat", "control", "discord", "tuner", "lab", "avatar"})
_DESKTOP_LOCK_PORT = 48089


def _ping_desktop_lock_port(route: str, port: Optional[int] = None, timeout: float = 0.6) -> bool:
    """Ping the local AnnaTrayHub single-instance socket to raise and navigate the Desktop window."""
    target_port = _DESKTOP_LOCK_PORT if port is None else int(port)
    try:
        with socket.create_connection(("127.0.0.1", target_port), timeout=timeout) as sock:
            sock.sendall(f"SHOW:{route}\n".encode("utf-8"))
        return True
    except OSError:
        return False


class VoiceCommandRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    emergency_override: bool = False
    hour_override: Optional[int] = Field(default=None, ge=0, le=23)
    speak: bool = True
    language: Literal["vi", "ja"] = "vi"
    model_mode: Literal["auto", "fast", "smart"] = "auto"
    ignore_clock_quiet_hours: bool = False
    quiet_mode: bool = False


class VoiceSpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    language: Literal["vi", "ja"] = "vi"
    preset: Literal["playful", "butler", "night", "tease", "alert"] = "butler"


class TelemetryUpdate(BaseModel):
    node_id: str
    sleep_state: Optional[str] = None
    lux: Optional[float] = None
    temp_c: Optional[float] = None
    co2_ppm: Optional[int] = None


class MemoryCreateRequest(BaseModel):
    fact: str = Field(..., min_length=3, max_length=200)
    category: str = "general"
    pinned: bool = False


class MemoryPatchRequest(BaseModel):
    fact: Optional[str] = Field(default=None, min_length=3, max_length=200)
    category: Optional[str] = None
    pinned: Optional[bool] = None


class MemoryImportRequest(BaseModel):
    memories: list[dict[str, Any]] = Field(default_factory=list)


class PermissionsPatchRequest(BaseModel):
    permissions: dict[str, bool]


class SessionCreateRequest(BaseModel):
    title: str = "Cuộc trò chuyện mới"
    incognito: bool = False
    language: Literal["vi", "ja"] = "vi"
    model_mode: Literal["auto", "fast", "smart"] = "auto"
    tts_enabled: bool = True


class SessionPatchRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=100)
    pinned: Optional[bool] = None
    language: Optional[Literal["vi", "ja"]] = None
    model_mode: Optional[Literal["auto", "fast", "smart"]] = None
    tts_enabled: Optional[bool] = None


class SessionBranchRequest(BaseModel):
    up_to_turn_id: Optional[int] = None
    title: Optional[str] = Field(default=None, max_length=100)


class StudioStreamRequest(BaseModel):
    text: str = Field(default="", max_length=8000)
    edit_from_turn_id: Optional[int] = None
    regenerate: bool = False
    forced_context: list[str] = Field(default_factory=list)
    attachments: list[dict[str, Any]] = Field(default_factory=list)
    tts_enabled: Optional[bool] = None
    model_mode: Optional[Literal["auto", "fast", "smart"]] = None
    language: Optional[Literal["vi", "ja"]] = None
    incognito: bool = False
    incognito_history: list[dict[str, Any]] = Field(default_factory=list)
    emergency_override: bool = False
    hour_override: Optional[int] = Field(default=None, ge=0, le=23)
    ignore_clock_quiet_hours: bool = False
    quiet_mode: bool = False


class MarkdownUpdateRequest(BaseModel):
    content: str = Field(..., max_length=60000)


class PcAppUpsertRequest(BaseModel):
    id: str
    label: str
    kind: str = "command"
    target: str
    args: list[str] = Field(default_factory=list)


class PcScriptUpsertRequest(BaseModel):
    id: str
    label: str
    description: str = ""
    argv: list[str] = Field(default_factory=list)
    cwd: str
    timeout_sec: int = 30


class PcDirsUpdateRequest(BaseModel):
    notes_dirs: Optional[list[str]] = None
    workspace_dirs: Optional[list[str]] = None


class DesktopSettingsPatchRequest(BaseModel):
    brain_url: Optional[str] = None
    tts_url: Optional[str] = None
    pc_agent_url: Optional[str] = None
    global_hotkey: Optional[str] = None
    close_to_tray: Optional[bool] = None
    start_minimized: Optional[bool] = None
    quiet_mode: Optional[bool] = None
    active_session_id: Optional[str] = None
    toast_approvals: Optional[bool] = None
    toast_co2: Optional[bool] = None
    toast_errors: Optional[bool] = None
    pet_enabled: Optional[bool] = None
    window_bounds: Optional[dict[str, int]] = None


def estimate_tokens(text: str) -> int:
    """Rough Vietnamese/English/code token estimate (~3.5 chars/token)."""
    clean = str(text or "")
    if not clean:
        return 0
    return max(1, int(round(len(clean) / 3.5)))


def _sse_pack(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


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


def _load_desktop_settings(config: BrainConfig) -> dict[str, Any]:
    defaults: dict[str, Any] = {
        "brain_url": "http://127.0.0.1:8080",
        "tts_url": config.tts_worker_url or "http://127.0.0.1:8090",
        "pc_agent_url": "http://127.0.0.1:8080",
        "global_hotkey": config.global_hotkey or "alt+space",
        "close_to_tray": bool(config.close_to_tray),
        "start_minimized": bool(config.start_minimized),
        "quiet_mode": False,
        "active_session_id": "default",
        "toast_approvals": True,
        "toast_co2": True,
        "toast_errors": True,
        "pet_enabled": False,
        "pet_prefs": {},
        "window_bounds": {"width": 1360, "height": 860},
    }
    p = Path(config.desktop_settings_path)
    if p.is_file():
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for k in defaults:
                    if k in raw and raw[k] is not None:
                        defaults[k] = raw[k]
        except (OSError, ValueError):
            pass
    return defaults


_HOTKEY_MODS = frozenset({"ctrl", "control", "alt", "shift", "win", "meta", "super"})
_HOTKEY_SPECIAL_KEYS = frozenset(
    {"space", "tab", "esc", "escape", "enter", "return", "~", "`", *(f"f{i}" for i in range(1, 13))}
)


def _is_valid_global_hotkey(combo: str) -> bool:
    """Match desktop_app.parse_hotkey_combo() rules: >=1 modifier + exactly 1 valid key."""
    parts = [p.strip().lower() for p in str(combo or "").split("+") if p.strip()]
    if len(parts) < 2:
        return False
    has_mod = False
    key_tok = ""
    for p in parts:
        if p in _HOTKEY_MODS:
            has_mod = True
        else:
            if key_tok:
                return False
            key_tok = p
    if not has_mod or not key_tok:
        return False
    if key_tok in _HOTKEY_SPECIAL_KEYS:
        return True
    return len(key_tok) == 1 and key_tok.isascii() and key_tok.isalnum()


_DESKTOP_SETTINGS_LOCK = threading.Lock()


def _save_desktop_settings(config: BrainConfig, data: dict[str, Any]) -> dict[str, Any]:
    p = Path(config.desktop_settings_path)
    with _DESKTOP_SETTINGS_LOCK:
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(f".{p.name}.{os.getpid()}.{threading.get_ident()}.{uuid.uuid4().hex[:6]}.tmp")
        replaced = False
        try:
            tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            for attempt in range(3):
                try:
                    os.replace(tmp, p)
                    replaced = True
                    break
                except OSError:
                    if attempt < 2:
                        time.sleep(0.025)
                    else:
                        raise
        finally:
            if not replaced:
                try:
                    tmp.unlink(missing_ok=True)
                except OSError:
                    pass
    return data


def _backup_markdown_file(src_path: Path, backup_dir: Path, prefix: str) -> Optional[str]:
    if not src_path.is_file():
        return None
    try:
        backup_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        bak = backup_dir / f"{prefix}_{stamp}.bak.md"
        bak.write_text(src_path.read_text(encoding="utf-8", errors="replace"), encoding="utf-8")
        # Keep latest 15 backups per prefix
        existing = sorted(backup_dir.glob(f"{prefix}_*.bak.md"), key=lambda x: x.stat().st_mtime, reverse=True)
        for old in existing[15:]:
            old.unlink(missing_ok=True)
        return str(bak)
    except OSError:
        return None


def _write_text_atomic(dst_path: Path, content: str) -> None:
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst_path.with_name(f".{dst_path.name}.{uuid.uuid4().hex[:6]}.tmp")
    tmp.write_text(content, encoding="utf-8")
    os.replace(tmp, dst_path)


def create_app(cfg: Optional[BrainConfig] = None) -> FastAPI:
    config = cfg or BrainConfig()
    bedlight = BedlightClient(config.bedlight_url, config.bedlight_token)
    inventory_store = InventorySnapshotStore(config.inventory_snapshot_path)
    profile_store = UserProfileStore(config.user_profile_path)

    def _audit_hook(action: str, status: str, params: dict[str, Any], source: str, summary: str) -> None:
        append_audit_log(
            config.sqlite_path,
            action=action,
            status=status,
            source=source,
            params=params,
            result_summary=summary,
            max_rows=config.audit_log_max_rows,
        )

    pc_manager = PcToolsManager(config.pc_tools_path, audit_fn=_audit_hook)
    state_lock = threading.Lock()
    fft_lock = threading.Lock()
    ctx_cache_lock = threading.Lock()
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

    def _read_nonce_file_state() -> tuple[Optional[int], str]:
        nf = Path(config.desktop_nonce_file)
        if not nf.is_file():
            return None, ""
        try:
            st = nf.stat()
            return st.st_mtime_ns, nf.read_text(encoding="utf-8").strip()
        except OSError:
            return None, ""

    _init_nonce_mtime_ns, _init_nonce_file_val = _read_nonce_file_state()

    def _active_bootstrap_nonce() -> str:
        direct = (config.desktop_bootstrap_nonce or "").strip()
        cur_mtime_ns, file_val = _read_nonce_file_state()
        if not direct:
            return file_val
        # If NONCE_FILE was created or updated after server startup (e.g., tray/desktop relaunched
        # while :8080 stayed running), prefer the live file nonce over the frozen env value.
        if file_val and (
            _init_nonce_mtime_ns is None
            or cur_mtime_ns != _init_nonce_mtime_ns
            or file_val != _init_nonce_file_val
        ):
            return file_val
        return direct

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

    def _synthesize_or_fetch_audio(
        speak_text: str,
        preset: str,
        lang: str,
        speak: bool,
        quiet_locked: bool,
    ) -> tuple[str, bool, Optional[str]]:
        voice_sig = _current_tts_sig() if (speak and not quiet_locked and lang == "vi") else ""
        cache_id = voice_cache_key(speak_text, preset, voice_sig=voice_sig, language=lang)
        cached_wav = os.path.join(config.voice_cache_dir, f"{cache_id}.wav")
        cache_hit = os.path.isfile(cached_wav)
        audio_url: Optional[str] = None

        if speak and not quiet_locked and speak_text.strip():
            wav_bytes: Optional[bytes] = None
            if cache_hit:
                try:
                    touch_wav_cache_entry(cached_wav)
                    with open(cached_wav, "rb") as wf:
                        wav_bytes = wf.read()
                    audio_url = f"/api/voice/audio/{cache_id}.wav"
                except FileNotFoundError:
                    # Concurrent LRU eviction deleted the WAV between isfile() and open(); fall through to synthesis
                    cache_hit = False
                    wav_bytes = None
                    audio_url = None
            if not cache_hit and config.tts_worker_url:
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
                    replaced_wav = False
                    try:
                        with open(tmp_wav, "wb") as wf:
                            wf.write(wav_bytes)
                        for attempt in range(3):
                            try:
                                os.replace(tmp_wav, cached_wav)
                                replaced_wav = True
                                break
                            except OSError:
                                if attempt < 2:
                                    time.sleep(0.02)
                                elif not os.path.isfile(cached_wav):
                                    raise
                    finally:
                        if not replaced_wav:
                            try:
                                os.unlink(tmp_wav)
                            except OSError:
                                pass
                    if replaced_wav:
                        prune_wav_cache_lru(config.voice_cache_dir, protect_paths=(cached_wav,))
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

        return cache_id, cache_hit, audio_url

    def _build_ctx_blocks_safe(user_text: str, perms: dict[str, bool], forced_tags: Optional[set[str]] = None) -> list[str]:
        with ctx_cache_lock:
            return build_selective_context_blocks(
                user_text=user_text,
                permissions=perms,
                inventory_store=inventory_store,
                pc_manager=pc_manager,
                bedlight_client=bedlight,
                cache_state=state["ctx_cache"],
                user_profile_store=profile_store,
                forced_tags=forced_tags,
            )

    app = FastAPI(title="Room Brain Orchestrator", version="0.4.0")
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
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    # ------------------------------------------------------------------
    # Health, Room Status & Telemetry
    # ------------------------------------------------------------------

    @app.get("/health")
    def health() -> dict[str, Any]:
        with state_lock:
            slp = state["sleep_state"]
            nodes = dict(state["last_telemetry"])
            room_snap: dict[str, Any] = {
                "sleep_state": slp,
                **dict(state.get("bedlight_snapshot") or {}),
            }
            for node_data in list(nodes.values()):
                if not isinstance(node_data, dict):
                    continue
                for k in ("temp_c", "hum", "lux", "co2_ppm", "sleep_state"):
                    if room_snap.get(k) is None and node_data.get(k) is not None:
                        room_snap[k] = node_data[k]
        return {
            "status": "ok",
            "version": "0.4.0",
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
            "studio_available": Path(config.desktop_ui_dir).is_dir(),
            "pwa_available": Path(config.pwa_static_dir).is_dir(),
            "room": room_snap,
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

    # ------------------------------------------------------------------
    # Multi-Session Studio Chat & SSE Streaming
    # ------------------------------------------------------------------

    @app.get("/api/sessions", dependencies=[Depends(verify_optional_bearer)])
    def api_list_sessions() -> dict[str, Any]:
        return {"ok": True, "sessions": list_sessions(config.sqlite_path, include_incognito=False)}

    @app.post("/api/sessions", dependencies=[Depends(verify_optional_bearer)])
    def api_create_session(req: SessionCreateRequest) -> dict[str, Any]:
        if req.incognito:
            now = datetime.now().isoformat(timespec="seconds")
            return {
                "ok": True,
                "session": {
                    "id": f"incog_{uuid.uuid4().hex[:10]}",
                    "title": req.title or "Phiên Ẩn danh",
                    "pinned": False,
                    "incognito": True,
                    "language": req.language,
                    "model_mode": req.model_mode,
                    "tts_enabled": req.tts_enabled,
                    "created_at": now,
                    "updated_at": now,
                    "turn_count": 0,
                    "last_preview": "",
                },
            }
        sess = create_session(
            config.sqlite_path,
            title=req.title,
            incognito=False,
            language=req.language,
            model_mode=req.model_mode,
            tts_enabled=req.tts_enabled,
        )
        return {"ok": True, "session": sess}

    @app.get("/api/sessions/search", dependencies=[Depends(verify_optional_bearer)])
    def api_search_sessions(q: str = Query(default="", max_length=120), limit: int = 30) -> dict[str, Any]:
        return {"ok": True, "results": search_sessions_and_turns(config.sqlite_path, q, limit=limit)}

    @app.patch("/api/sessions/{sid}", dependencies=[Depends(verify_optional_bearer)])
    def api_update_session(sid: str, req: SessionPatchRequest) -> dict[str, Any]:
        if not _SESSION_ID_RE.match(sid):
            raise HTTPException(status_code=400, detail="Invalid session id")
        updated = update_session(
            config.sqlite_path,
            sid,
            title=req.title,
            pinned=req.pinned,
            language=req.language,
            model_mode=req.model_mode,
            tts_enabled=req.tts_enabled,
        )
        if updated is None:
            raise HTTPException(status_code=404, detail="Session not found")
        return {"ok": True, "session": updated}

    @app.delete("/api/sessions/{sid}", dependencies=[Depends(verify_optional_bearer)])
    def api_delete_session(sid: str) -> dict[str, Any]:
        if not _SESSION_ID_RE.match(sid):
            raise HTTPException(status_code=400, detail="Invalid session id")
        ok = delete_session(config.sqlite_path, sid)
        if not ok:
            raise HTTPException(status_code=404, detail="Session not found")
        return {"ok": True, "deleted_id": sid}

    @app.post("/api/sessions/{sid}/branch", dependencies=[Depends(verify_optional_bearer)])
    def api_branch_session(sid: str, req: SessionBranchRequest) -> dict[str, Any]:
        if not _SESSION_ID_RE.match(sid):
            raise HTTPException(status_code=400, detail="Invalid session id")
        branched = branch_session(
            config.sqlite_path,
            sid,
            up_to_turn_id=req.up_to_turn_id,
            new_title=req.title,
        )
        if branched is None:
            raise HTTPException(status_code=404, detail="Session not found")
        return {"ok": True, "session": branched}

    @app.get("/api/sessions/{sid}/turns", dependencies=[Depends(verify_optional_bearer)])
    def api_get_session_turns(sid: str, limit: int = 200) -> dict[str, Any]:
        if not _SESSION_ID_RE.match(sid):
            raise HTTPException(status_code=400, detail="Invalid session id")
        if sid.startswith("incog_") or sid == "incognito":
            return {"ok": True, "session": {"id": sid, "incognito": True, "title": "Phiên Ẩn danh"}, "turns": []}
        sess = get_session(config.sqlite_path, sid)
        if sess is None:
            raise HTTPException(status_code=404, detail="Session not found")
        safe_limit = max(1, min(500, int(limit or 200)))
        return {"ok": True, "session": sess, "turns": get_session_turns(config.sqlite_path, sid, limit=safe_limit)}

    @app.post("/api/sessions/{sid}/stream", dependencies=[Depends(verify_optional_bearer)])
    def api_stream_session_chat(sid: str, req: StudioStreamRequest):
        if not _SESSION_ID_RE.match(sid):
            raise HTTPException(status_code=400, detail="Invalid session id")
        is_incognito = bool(req.incognito) or sid.startswith("incog_") or sid == "incognito"
        sess_obj = None if is_incognito else get_session(config.sqlite_path, sid)
        if not is_incognito and sess_obj is None:
            sess_obj = create_session(
                config.sqlite_path,
                title="Cuộc trò chuyện mới",
                incognito=False,
                language=req.language or "vi",
                model_mode=req.model_mode or "auto",
                tts_enabled=True if req.tts_enabled is None else bool(req.tts_enabled),
                session_id=sid,
            )

        lang = req.language or (sess_obj["language"] if sess_obj else "vi")
        lang = "ja" if str(lang).lower().startswith("ja") else "vi"
        model_mode = req.model_mode or (sess_obj["model_mode"] if sess_obj else "auto")
        speak = bool(req.tts_enabled if req.tts_enabled is not None else (sess_obj["tts_enabled"] if sess_obj else True))

        # Handle Edit & Regenerate cleanly (validate non-empty edit before truncating DB history)
        raw_user_text = (req.text or "").strip()
        if not is_incognito:
            if req.edit_from_turn_id is not None:
                if not raw_user_text and not req.attachments:
                    raise HTTPException(status_code=400, detail="Message text or attachment is required")
                truncate_session_turns_from(config.sqlite_path, sid, int(req.edit_from_turn_id))
            elif req.regenerate and not raw_user_text:
                existing_turns = get_session_turns(config.sqlite_path, sid, limit=200)
                last_user = next((t for t in reversed(existing_turns) if t["role"] == "user"), None)
                if last_user is None:
                    raise HTTPException(status_code=400, detail="No previous user message to regenerate")
                raw_user_text = str(last_user["text"])
                truncate_session_turns_from(config.sqlite_path, sid, int(last_user["id"]))

        if not raw_user_text and not req.attachments:
            raise HTTPException(status_code=400, detail="Message text or attachment is required")
        if not raw_user_text:
            raw_user_text = "Phân tích tệp đính kèm giúp mình."

        def _event_stream() -> Iterator[str]:
            t0 = time.perf_counter()
            parsed = parse_slash_and_context_tags(raw_user_text)
            forced_tags = set(parsed["forced_tags"])
            for t in req.forced_context or []:
                clean_t = str(t or "").strip().lstrip("@").lower()
                if clean_t:
                    forced_tags.add(clean_t)

            room_ctx = _merged_room_context(force_poll=("room" in forced_tags))
            hour = req.hour_override if req.hour_override is not None else datetime.now().hour
            quiet_locked, mute_reason = evaluate_audio_mute_state(
                hour=hour,
                sleep_state=str(room_ctx.get("sleep_state") or "AWAKE"),
                start_hour=config.quiet_hours_start,
                end_hour=config.quiet_hours_end,
                ignore_clock_quiet_hours=bool(req.ignore_clock_quiet_hours),
                manual_quiet_mode=bool(req.quiet_mode),
                emergency_override=bool(req.emergency_override),
            )

            _att_parts, att_meta = sanitize_attachments_for_gemini(req.attachments)
            intent_probe_text = parsed["rewritten_intent_text"] or parsed["effective_text"]
            intent = None if req.attachments else parse_local_intent(intent_probe_text)

            action_result: dict[str, Any] = {}
            remembered_fact = ""
            model_used = ""
            model_tier = "local"
            usage = {"prompt_tokens": 0, "output_tokens": 0, "thinking_tokens": 0}
            route = "local_fast"
            action = "gemini.chat"
            params: dict[str, Any] = {}
            preset = "playful"
            reply_text = ""
            speak_text = ""
            subtitle_text = ""

            try:
                if intent:
                    route = "local_fast"
                    action = intent.action
                    params = intent.params
                    preset = intent.preset
                    yield _sse_pack(
                        "meta",
                        {
                            "session_id": sid,
                            "route": route,
                            "model_used": "local",
                            "model_tier": "local",
                            "language": lang,
                            "incognito": is_incognito,
                            "forced_tags": sorted(forced_tags),
                        },
                    )
                    if action != "room.sensor_query":
                        action_result = bedlight.execute_action(action, params)
                    speak_text, subtitle_text = localize_intent_reply(intent, room_ctx, language=lang)
                    reply_text = f"{speak_text}\n---VIETSUB---\n{subtitle_text}" if (lang == "ja" and speak_text != subtitle_text) else subtitle_text
                    yield _sse_pack("delta", {"text": reply_text})
                    if action != "room.sensor_query":
                        yield _sse_pack("action", {"action": action, "params": params, "result": action_result})
                else:
                    route = "llm_stream"
                    history = (
                        [
                            {"role": str(t.get("role") or "user"), "text": str(t.get("text") or "")}
                            for t in (req.incognito_history or [])[-config.history_turns :]
                            if isinstance(t, dict)
                        ]
                        if is_incognito
                        else get_session_turns(config.sqlite_path, sid, limit=config.history_turns)
                    )
                    memories = list_memories(config.sqlite_path, limit=config.memory_limit)
                    api_key = (config.gemini_api_key or "").strip()
                    now_dt = datetime.now()
                    now_mono = time.monotonic()
                    with state_lock:
                        alert_hints = evaluate_alert_hints(room_ctx, now_dt, now_mono, state["alert_last_mono"])
                    include_telemetry = ("room" in forced_tags) or room_query_relevant(parsed["effective_text"])
                    perms = pc_manager.get_permissions()
                    extra_blocks = _build_ctx_blocks_safe(parsed["effective_text"], perms, forced_tags=forced_tags)
                    pc_actions_hint = pc_manager.build_enabled_actions_prompt()
                    allowed_app_ids = set(pc_manager.get_apps_by_id().keys())
                    allowed_script_ids = set(pc_manager.get_scripts_by_id().keys())
                    chosen_model, chosen_tier = select_gemini_model(
                        parsed["effective_text"],
                        model_mode=model_mode,
                        fast_model=config.gemini_model,
                        smart_model=config.gemini_smart_model,
                    )
                    yield _sse_pack(
                        "meta",
                        {
                            "session_id": sid,
                            "route": route,
                            "model_used": chosen_model,
                            "model_tier": chosen_tier,
                            "language": lang,
                            "incognito": is_incognito,
                            "forced_tags": sorted(forced_tags),
                        },
                    )
                    done_evt: Optional[dict[str, Any]] = None
                    for evt in ask_gemini_anna_stream(
                        user_text=parsed["effective_text"],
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
                        attachments=req.attachments,
                    ):
                        if evt.get("type") == "delta":
                            yield _sse_pack("delta", {"text": evt["text"]})
                        elif evt.get("type") == "done":
                            done_evt = evt
                    if done_evt is None:
                        raise RuntimeError("Empty stream completion")
                    reply_text = str(done_evt.get("reply_text") or "")
                    speak_text = str(done_evt.get("speak_text") or reply_text)
                    subtitle_text = str(done_evt.get("subtitle_text") or reply_text)
                    preset = str(done_evt.get("preset") or "playful")
                    model_used = str(done_evt.get("model_used") or chosen_model)
                    model_tier = str(done_evt.get("model_tier") or chosen_tier)
                    usage = dict(done_evt.get("usage") or usage)
                    if any(usage.get(k, 0) > 0 for k in ("prompt_tokens", "output_tokens", "thinking_tokens")):
                        record_token_usage(
                            config.sqlite_path,
                            model=model_used or chosen_model,
                            endpoint="chat_stream",
                            prompt_tokens=usage.get("prompt_tokens", 0),
                            output_tokens=usage.get("output_tokens", 0),
                            thinking_tokens=usage.get("thinking_tokens", 0),
                        )

                    llm_action = done_evt.get("action")
                    if isinstance(llm_action, dict) and llm_action.get("name"):
                        action = str(llm_action["name"])
                        params = dict(llm_action.get("params") or {})
                        if action.startswith("pc."):
                            action_result = pc_manager.dispatch_action(action, params, source="anna_llm")
                        else:
                            action_result = bedlight.execute_action(action, params)
                        yield _sse_pack("action", {"action": action, "params": params, "result": action_result})
                        if action_result.get("requires_approval") and action_result.get("approval"):
                            yield _sse_pack("approval", {"approval": action_result["approval"]})

                    rem = str(done_evt.get("remember") or "").strip()
                    if rem and not is_incognito:
                        saved_mem = add_memory(config.sqlite_path, rem, source="auto", max_items=50)
                        if saved_mem:
                            remembered_fact = saved_mem["fact"]

                latency_ms = int(round((time.perf_counter() - t0) * 1000.0))
                cache_id, cache_hit, audio_url = _synthesize_or_fetch_audio(
                    speak_text=speak_text,
                    preset=preset,
                    lang=lang,
                    speak=speak,
                    quiet_locked=quiet_locked,
                )
                if not speak:
                    audio_muted_reason = "tts_disabled"
                elif quiet_locked:
                    audio_muted_reason = mute_reason
                elif not audio_url and speak_text.strip():
                    audio_muted_reason = "tts_unavailable"
                else:
                    audio_muted_reason = ""
                if audio_url or quiet_locked or audio_muted_reason == "tts_unavailable":
                    yield _sse_pack(
                        "audio",
                        {
                            "audio_url": audio_url,
                            "cache_key": cache_id,
                            "cache_hit": cache_hit,
                            "audio_muted": quiet_locked,
                            "audio_muted_reason": audio_muted_reason,
                        },
                    )

                user_turn_id = None
                asst_turn_id = None
                session_title = sess_obj["title"] if sess_obj else "Phiên Ẩn danh"
                if not is_incognito:
                    user_turn_id = append_chat_turn(
                        config.sqlite_path,
                        "user",
                        raw_user_text,
                        action=action,
                        session_id=sid,
                        attachments=att_meta,
                    )
                    asst_turn_id = append_chat_turn(
                        config.sqlite_path,
                        "assistant",
                        reply_text,
                        action=action,
                        session_id=sid,
                        parent_id=user_turn_id,
                        model_used=model_used,
                        route=route,
                        latency_ms=latency_ms,
                        audio_cache_id=cache_id if audio_url else "",
                        speak_text=speak_text,
                        prompt_tokens=usage.get("prompt_tokens", 0),
                        output_tokens=usage.get("output_tokens", 0),
                    )
                    if sess_obj and sess_obj.get("title") in ("Cuộc trò chuyện mới", "Chat mới"):
                        auto_title = " ".join(raw_user_text.split())[:48]
                        if auto_title:
                            upd = update_session(config.sqlite_path, sid, title=auto_title)
                            if upd:
                                session_title = upd["title"]
                    with closing(sqlite3.connect(config.sqlite_path)) as conn:
                        with conn:
                            conn.execute(
                                "INSERT INTO voice_logs (ts, utterance, action, muted_by_quiet_hours) VALUES (?, ?, ?, ?)",
                                (datetime.now().isoformat(timespec="seconds"), raw_user_text[:500], action, int(quiet_locked)),
                            )

                yield _sse_pack(
                    "done",
                    {
                        "ok": True,
                        "session_id": sid,
                        "session_title": session_title,
                        "incognito": is_incognito,
                        "user_turn_id": user_turn_id,
                        "assistant_turn_id": asst_turn_id,
                        "route": route,
                        "action": action,
                        "params": params,
                        "action_result": action_result,
                        "pending_approval": action_result.get("approval") if action_result.get("requires_approval") else None,
                        "language": lang,
                        "model_used": model_used,
                        "model_tier": model_tier,
                        "reply_text": reply_text,
                        "speak_text": speak_text,
                        "subtitle_text": subtitle_text,
                        "remembered_fact": remembered_fact,
                        "preset": preset,
                        "audio_muted": quiet_locked,
                        "audio_muted_reason": audio_muted_reason,
                        "cache_hit": cache_hit,
                        "cache_key": cache_id,
                        "audio_url": audio_url,
                        "latency_ms": latency_ms,
                        "usage": usage,
                    },
                )
            except Exception as exc:
                yield _sse_pack("error", {"detail": str(exc)})

        return StreamingResponse(
            _event_stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    # ------------------------------------------------------------------
    # Legacy Voice History & Memories CRUD (Backwards-Compatible + Advanced)
    # ------------------------------------------------------------------

    @app.get("/api/voice/history", dependencies=[Depends(verify_optional_bearer)])
    def get_voice_history(limit: int = 24, session_id: str = DEFAULT_SESSION_ID) -> dict[str, Any]:
        safe_limit = max(1, min(100, int(limit or config.history_turns)))
        return {"ok": True, "turns": get_recent_chat_turns(config.sqlite_path, limit=safe_limit, session_id=session_id)}

    @app.delete("/api/voice/history", dependencies=[Depends(verify_optional_bearer)])
    def reset_voice_history(session_id: Optional[str] = None) -> dict[str, Any]:
        deleted = clear_chat_turns(config.sqlite_path, session_id=session_id)
        return {"ok": True, "deleted": deleted}

    @app.get("/api/memories/export", dependencies=[Depends(verify_optional_bearer)])
    def api_export_memories() -> dict[str, Any]:
        items = export_memories(config.sqlite_path)
        return {"ok": True, "exported_at": datetime.now().isoformat(timespec="seconds"), "count": len(items), "memories": items}

    @app.post("/api/memories/import", dependencies=[Depends(verify_optional_bearer)])
    def api_import_memories(req: MemoryImportRequest) -> dict[str, Any]:
        res = import_memories(config.sqlite_path, req.memories, max_items=100)
        return {"ok": True, **res, "memories": list_memories(config.sqlite_path, limit=200)}

    @app.get("/api/memories", dependencies=[Depends(verify_optional_bearer)])
    def get_memories(
        q: str = "",
        category: str = "",
        pinned: Optional[bool] = None,
        limit: int = 100,
    ) -> dict[str, Any]:
        safe_limit = max(1, min(500, int(limit or 100)))
        return {
            "ok": True,
            "memories": list_memories(config.sqlite_path, limit=safe_limit, q=q, category=category, pinned=pinned),
        }

    @app.post("/api/memories", dependencies=[Depends(verify_optional_bearer)])
    def create_memory(req: MemoryCreateRequest) -> dict[str, Any]:
        clean = " ".join(req.fact.strip().split())
        if len(clean) < 3:
            raise HTTPException(status_code=400, detail="Memory fact must be at least 3 non-space characters")
        saved = add_memory(
            config.sqlite_path,
            clean,
            source="manual",
            max_items=50,
            category=req.category,
            pinned=req.pinned,
        )
        return {"ok": True, "saved": saved, "memories": list_memories(config.sqlite_path, limit=100)}

    @app.patch("/api/memories/{mem_id}", dependencies=[Depends(verify_optional_bearer)])
    def patch_memory(mem_id: int, req: MemoryPatchRequest) -> dict[str, Any]:
        try:
            updated = update_memory(
                config.sqlite_path,
                mem_id,
                fact=req.fact,
                category=req.category,
                pinned=req.pinned,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail="Memory not found")
        return {"ok": True, "memory": updated}

    @app.delete("/api/memories/{mem_id}", dependencies=[Depends(verify_optional_bearer)])
    def remove_memory(mem_id: int) -> dict[str, Any]:
        ok = delete_memory(config.sqlite_path, mem_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Memory not found")
        return {"ok": True, "deleted_id": mem_id}

    # ------------------------------------------------------------------
    # Persona & 2-Tier User Profile Editors (Hot-Reload + .bak Backups)
    # ------------------------------------------------------------------

    @app.get("/api/persona", dependencies=[Depends(verify_optional_bearer)])
    def get_persona() -> dict[str, Any]:
        p = Path(config.persona_path)
        content = p.read_text(encoding="utf-8", errors="replace") if p.is_file() else ANNA_SYSTEM_PROMPT
        mtime = int(p.stat().st_mtime) if p.is_file() else 0
        return {
            "ok": True,
            "path": str(p.resolve()),
            "content": content,
            "est_tokens": estimate_tokens(content),
            "updated_at": mtime,
        }

    @app.put("/api/persona", dependencies=[Depends(verify_optional_bearer)])
    def put_persona(req: MarkdownUpdateRequest) -> dict[str, Any]:
        clean = req.content.strip()
        if len(clean) < 20:
            raise HTTPException(status_code=400, detail="Persona content is too short (<20 chars)")
        p = Path(config.persona_path)
        bak = _backup_markdown_file(p, Path(config.persona_backup_dir), "anna_persona")
        _write_text_atomic(p, req.content)
        return {
            "ok": True,
            "path": str(p.resolve()),
            "backup_path": bak,
            "est_tokens": estimate_tokens(req.content),
        }

    @app.post("/api/persona/reset", dependencies=[Depends(verify_optional_bearer)])
    def reset_persona() -> dict[str, Any]:
        p = Path(config.persona_path)
        bak = _backup_markdown_file(p, Path(config.persona_backup_dir), "anna_persona")
        default_txt = (
            _DEFAULT_PERSONA_PATH.read_text(encoding="utf-8", errors="replace")
            if _DEFAULT_PERSONA_PATH.is_file() and _DEFAULT_PERSONA_PATH.resolve() != p.resolve()
            else ANNA_SYSTEM_PROMPT
        )
        _write_text_atomic(p, default_txt)
        return {
            "ok": True,
            "content": default_txt,
            "backup_path": bak,
            "est_tokens": estimate_tokens(default_txt),
        }

    @app.get("/api/profile", dependencies=[Depends(verify_optional_bearer)])
    def get_profile() -> dict[str, Any]:
        p = Path(config.user_profile_path)
        if p.is_file():
            content = p.read_text(encoding="utf-8", errors="replace")
        elif _DEFAULT_PROFILE_EXAMPLE_PATH.is_file():
            content = _DEFAULT_PROFILE_EXAMPLE_PATH.read_text(encoding="utf-8", errors="replace")
        else:
            content = "## Core\n- Gọi người dùng là `nomiap`.\n"
        parsed = parse_user_profile_md(content)
        return {
            "ok": True,
            "path": str(p.resolve()),
            "exists": p.is_file(),
            "content": content,
            "parsed": parsed,
            "est_tokens": estimate_tokens(content),
            "core_est_tokens": estimate_tokens(parsed.get("core") or ""),
        }

    @app.put("/api/profile", dependencies=[Depends(verify_optional_bearer)])
    def put_profile(req: MarkdownUpdateRequest) -> dict[str, Any]:
        p = Path(config.user_profile_path)
        bak = _backup_markdown_file(p, Path(config.persona_backup_dir), "user_profile")
        _write_text_atomic(p, req.content)
        parsed = profile_store.load()
        return {
            "ok": True,
            "path": str(p.resolve()),
            "backup_path": bak,
            "parsed": parsed,
            "est_tokens": estimate_tokens(req.content),
            "core_est_tokens": estimate_tokens(parsed.get("core") or ""),
        }

    @app.post("/api/profile/reset", dependencies=[Depends(verify_optional_bearer)])
    def reset_profile() -> dict[str, Any]:
        p = Path(config.user_profile_path)
        bak = _backup_markdown_file(p, Path(config.persona_backup_dir), "user_profile")
        default_txt = (
            _DEFAULT_PROFILE_EXAMPLE_PATH.read_text(encoding="utf-8", errors="replace")
            if _DEFAULT_PROFILE_EXAMPLE_PATH.is_file()
            else "## Core\n- Gọi người dùng là `nomiap`.\n"
        )
        _write_text_atomic(p, default_txt)
        parsed = profile_store.load()
        return {
            "ok": True,
            "content": default_txt,
            "backup_path": bak,
            "parsed": parsed,
            "est_tokens": estimate_tokens(default_txt),
            "core_est_tokens": estimate_tokens(parsed.get("core") or ""),
        }

    # ------------------------------------------------------------------
    # Inventory, PC Agent Permissions, Whitelists, Approvals & Audit
    # ------------------------------------------------------------------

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
        try:
            payload = json.loads(raw_bytes.decode("utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise HTTPException(status_code=400, detail="Invalid JSON payload") from exc
        if not isinstance(payload, dict):
            raise HTTPException(status_code=400, detail="Expected JSON object")
        status = await run_in_threadpool(inventory_store.save, payload)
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

    @app.post("/api/pc/apps", dependencies=[Depends(verify_optional_bearer)])
    def upsert_pc_app(req: PcAppUpsertRequest) -> dict[str, Any]:
        try:
            saved = pc_manager.upsert_app(req.model_dump())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": True, "app": saved, "apps": pc_manager.get_public_config()["apps"]}

    @app.delete("/api/pc/apps/{app_id}", dependencies=[Depends(verify_optional_bearer)])
    def delete_pc_app(app_id: str) -> dict[str, Any]:
        if not pc_manager.delete_app(app_id):
            raise HTTPException(status_code=404, detail="App not found")
        return {"ok": True, "deleted_id": app_id}

    @app.post("/api/pc/scripts", dependencies=[Depends(verify_optional_bearer)])
    def upsert_pc_script(req: PcScriptUpsertRequest) -> dict[str, Any]:
        try:
            saved = pc_manager.upsert_script(req.model_dump())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": True, "script": saved, "scripts": pc_manager.get_public_config()["scripts"]}

    @app.delete("/api/pc/scripts/{script_id}", dependencies=[Depends(verify_optional_bearer)])
    def delete_pc_script(script_id: str) -> dict[str, Any]:
        if not pc_manager.delete_script(script_id):
            raise HTTPException(status_code=404, detail="Script not found")
        return {"ok": True, "deleted_id": script_id}

    @app.post("/api/pc/dirs", dependencies=[Depends(verify_optional_bearer)])
    def update_pc_dirs(req: PcDirsUpdateRequest) -> dict[str, Any]:
        try:
            updated = pc_manager.update_dirs(notes_dirs=req.notes_dirs, workspace_dirs=req.workspace_dirs)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": True, **updated}

    @app.get("/api/pc/audit", dependencies=[Depends(verify_optional_bearer)])
    def get_pc_audit(limit: int = 100, status: str = "", action: str = "") -> dict[str, Any]:
        return {"ok": True, "entries": list_audit_log(config.sqlite_path, limit=limit, status=status, action=action)}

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

    # ------------------------------------------------------------------
    # Context Hub Overview: Token Usage, Notes Preview, Recent Sleep Logs
    # ------------------------------------------------------------------

    @app.get("/api/usage/tokens", dependencies=[Depends(verify_optional_bearer)])
    def get_usage_tokens(days: int = 14) -> dict[str, Any]:
        return {"ok": True, **get_token_usage_summary(config.sqlite_path, days=days)}

    @app.get("/api/notes/preview", dependencies=[Depends(verify_optional_bearer)])
    def get_notes_preview(limit: int = 80) -> dict[str, Any]:
        dirs = pc_manager.get_notes_dirs()
        files = list_notes_files(dirs, limit=limit) if pc_manager.get_permissions().get("pc_notes_read", False) else []
        return {
            "ok": True,
            "enabled": bool(pc_manager.get_permissions().get("pc_notes_read", False)),
            "notes_dirs": dirs,
            "files": files,
        }

    @app.get("/api/sleep/recent", dependencies=[Depends(verify_optional_bearer)])
    async def get_recent_sleep(limit: int = 14) -> dict[str, Any]:
        safe_limit = max(1, min(30, int(limit or 14)))
        sessions = await run_in_threadpool(bedlight.fetch_sleep_sessions, safe_limit, 2.0)
        return {"ok": True, "sessions": sessions}

    # ------------------------------------------------------------------
    # Desktop Settings, Loopback Bootstrap & Rooted Avatar Files
    # ------------------------------------------------------------------

    @app.get("/api/desktop/settings", dependencies=[Depends(verify_optional_bearer)])
    def get_desktop_settings() -> dict[str, Any]:
        return {"ok": True, "settings": _load_desktop_settings(config)}

    @app.post("/api/desktop/settings", dependencies=[Depends(verify_optional_bearer)])
    def update_desktop_settings(req: DesktopSettingsPatchRequest) -> dict[str, Any]:
        cur = _load_desktop_settings(config)
        patch_data = req.model_dump(exclude_none=True)
        for k, v in patch_data.items():
            if k in ("brain_url", "tts_url", "pc_agent_url"):
                s = str(v).strip().rstrip("/")
                if s and not re.match(r"^https?://", s, flags=re.IGNORECASE):
                    raise HTTPException(status_code=400, detail=f"Invalid URL for {k}")
                cur[k] = s or cur[k]
            elif k == "global_hotkey":
                hk = str(v).strip().lower()
                if not _is_valid_global_hotkey(hk):
                    raise HTTPException(status_code=400, detail="Invalid global_hotkey format (e.g. alt+space, ctrl+shift+a)")
                cur[k] = hk
            elif k == "active_session_id":
                sid_val = str(v).strip()
                if sid_val and _SESSION_ID_RE.match(sid_val) and not sid_val.startswith("incog_"):
                    cur[k] = sid_val
                else:
                    raise HTTPException(status_code=400, detail="Invalid active_session_id")
            else:
                cur[k] = v
        _save_desktop_settings(config, cur)
        return {"ok": True, "settings": cur}

    def _assert_local_direct_request(request: Request, resource_name: str) -> None:
        client_host = (request.client.host if request.client else "").strip().lower()
        if client_host not in _LOOPBACK_HOSTS:
            raise HTTPException(status_code=403, detail=f"{resource_name} is restricted to local loopback")
        for hdr in ("cf-connecting-ip", "x-forwarded-for", "x-real-ip", "forwarded"):
            if request.headers.get(hdr):
                raise HTTPException(status_code=403, detail=f"{resource_name} cannot be accessed via proxy/tunnel")

    @app.get("/api/desktop/bootstrap")
    def desktop_bootstrap(
        request: Request,
        x_anna_desktop_nonce: Optional[str] = Header(default=None),
    ) -> dict[str, Any]:
        """Loopback + per-launch nonce bootstrap so only the local pywebview desktop shell receives the Bearer token."""
        _assert_local_direct_request(request, "Bootstrap")
        expected_nonce = _active_bootstrap_nonce()
        provided_nonce = (x_anna_desktop_nonce or "").strip()
        if not expected_nonce or not provided_nonce or not hmac.compare_digest(provided_nonce, expected_nonce):
            raise HTTPException(status_code=403, detail="Invalid or missing desktop bootstrap nonce")
        settings = _load_desktop_settings(config)
        return {
            "ok": True,
            "token": (config.room_brain_token or "").strip(),
            "settings": settings,
            "brain_url": settings.get("brain_url") or "http://127.0.0.1:8080",
            "tts_url": settings.get("tts_url") or config.tts_worker_url,
            "pc_agent_url": settings.get("pc_agent_url") or "http://127.0.0.1:8080",
            "bedlight_url": config.bedlight_url,
            "avatar_models": _list_avatar_pmx_files(Path(config.avatar_dir)),
        }

    @app.get("/api/desktop/focus")
    def desktop_focus(
        request: Request,
        route: str = Query(default="chat"),
    ) -> HTMLResponse:
        """Loopback-only endpoint triggered by Windows Toast clicks to raise Anna Hub to the target tab."""
        _assert_local_direct_request(request, "Desktop focus")
        clean_route = (route or "chat").strip().lower()
        if clean_route not in _DESKTOP_FOCUS_ROUTES:
            raise HTTPException(status_code=400, detail="Invalid desktop focus route")
        focused = _ping_desktop_lock_port(clean_route)
        fallback_js = "" if focused else f"setTimeout(function(){{window.location.replace('/studio/#{clean_route}');}}, 250);"
        body_msg = (
            f"Anna Hub đã được đưa lên phía trước. Bạn có thể đóng tab này "
            f"(hoặc <a href='/studio/#{clean_route}' style='color:#38bdf8;'>mở trên trình duyệt</a>)."
            if focused
            else "Đang mở Anna Hub..."
        )
        html = (
            "<!doctype html><html lang='vi'><head><meta charset='utf-8'><title>Anna Hub</title></head>"
            "<body style='background:#0b0f19;color:#e6edf8;font-family:Segoe UI,sans-serif;padding:20px;'>"
            f"<p>{body_msg}</p>"
            f"<script>try{{window.close();}}catch(_){{}}{fallback_js}</script>"
            "</body></html>"
        )
        return HTMLResponse(
            content=html,
            status_code=200,
            headers={"X-Anna-Focused": "1" if focused else "0", "Cache-Control": "no-store"},
        )

    def _list_avatar_pmx_files(avatar_root: Path) -> list[str]:
        if not avatar_root.is_dir():
            return []
        out: list[str] = []
        for f in avatar_root.rglob("*.pmx"):
            if f.is_file() and is_path_within_roots(f, [str(avatar_root)]):
                try:
                    out.append(f.resolve().relative_to(avatar_root.resolve()).as_posix())
                except ValueError:
                    continue
        return sorted(out)

    @app.get("/api/avatar/{subpath:path}")
    def serve_avatar_file(subpath: str, request: Request):
        _assert_local_direct_request(request, "Avatar")
        avatar_root = Path(config.avatar_dir)
        if not avatar_root.is_dir():
            raise HTTPException(status_code=404, detail="Avatar directory not found")
        candidate = avatar_root / subpath
        if is_sensitive_filename(candidate) or not is_path_within_roots(candidate, [str(avatar_root)]):
            raise HTTPException(status_code=403, detail="Forbidden avatar path")
        if not candidate.is_file():
            raise HTTPException(status_code=404, detail="Avatar asset not found")
        media_type, _ = mimetypes.guess_type(str(candidate))
        return FileResponse(path=str(candidate), media_type=media_type or "application/octet-stream")

    # ------------------------------------------------------------------
    # Transcribe & Legacy /api/voice/text (100% Backwards-Compatible)
    # ------------------------------------------------------------------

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
        usage = {"prompt_tokens": 0, "output_tokens": 0, "thinking_tokens": 0}
        try:
            if transcribe_audio_gemini is not _ORIG_TRANSCRIBE_AUDIO_GEMINI:
                text = await run_in_threadpool(
                    transcribe_audio_gemini,
                    audio_bytes,
                    content_type,
                    api_key,
                    config.gemini_transcribe_model,
                    lang,
                )
            else:
                text, usage = await run_in_threadpool(
                    transcribe_audio_gemini_with_usage,
                    audio_bytes,
                    content_type,
                    api_key,
                    config.gemini_transcribe_model,
                    lang,
                )
        except RuntimeError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        if any(usage.get(k, 0) > 0 for k in ("prompt_tokens", "output_tokens", "thinking_tokens")):
            record_token_usage(
                config.sqlite_path,
                model=config.gemini_transcribe_model,
                endpoint="transcribe",
                prompt_tokens=usage.get("prompt_tokens", 0),
                output_tokens=usage.get("output_tokens", 0),
                thinking_tokens=usage.get("thinking_tokens", 0),
            )
        return {"ok": True, "text": text, "model": config.gemini_transcribe_model, "usage": usage}

    @app.post("/api/voice/text", dependencies=[Depends(verify_optional_bearer)])
    def handle_voice_text(req: VoiceCommandRequest) -> dict[str, Any]:
        room_ctx = _merged_room_context(force_poll=False)
        hour = req.hour_override if req.hour_override is not None else datetime.now().hour
        quiet_locked, mute_reason = evaluate_audio_mute_state(
            hour=hour,
            sleep_state=str(room_ctx.get("sleep_state") or "AWAKE"),
            start_hour=config.quiet_hours_start,
            end_hour=config.quiet_hours_end,
            ignore_clock_quiet_hours=bool(req.ignore_clock_quiet_hours),
            manual_quiet_mode=bool(req.quiet_mode),
            emergency_override=bool(req.emergency_override),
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
            extra_blocks = _build_ctx_blocks_safe(req.text, perms)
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
            usage = bi.get("usage") or {}
            if any(usage.get(k, 0) > 0 for k in ("prompt_tokens", "output_tokens", "thinking_tokens")):
                record_token_usage(
                    config.sqlite_path,
                    model=model_used,
                    endpoint="chat",
                    prompt_tokens=usage.get("prompt_tokens", 0),
                    output_tokens=usage.get("output_tokens", 0),
                    thinking_tokens=usage.get("thinking_tokens", 0),
                )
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

        cache_id, cache_hit, audio_url = _synthesize_or_fetch_audio(
            speak_text=speak_text,
            preset=preset,
            lang=lang,
            speak=req.speak,
            quiet_locked=quiet_locked,
        )

        append_chat_turn(config.sqlite_path, "user", req.text, action=action)
        append_chat_turn(
            config.sqlite_path,
            "assistant",
            reply,
            action=action,
            model_used=model_used,
            route=route,
            audio_cache_id=cache_id if audio_url else "",
            speak_text=speak_text,
        )

        with closing(sqlite3.connect(config.sqlite_path)) as conn:
            with conn:
                conn.execute(
                    "INSERT INTO voice_logs (ts, utterance, action, muted_by_quiet_hours) VALUES (?, ?, ?, ?)",
                    (datetime.now().isoformat(timespec="seconds"), req.text, action, int(quiet_locked)),
                )
        if not req.speak:
            audio_muted_reason = "tts_disabled"
        elif quiet_locked:
            audio_muted_reason = mute_reason
        elif not audio_url and speak_text.strip():
            audio_muted_reason = "tts_unavailable"
        else:
            audio_muted_reason = ""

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
            "audio_muted_reason": audio_muted_reason,
            "cache_hit": cache_hit,
            "cache_key": cache_id,
            "audio_url": audio_url,
            "room_context": room_ctx,
        }

    @app.post("/api/voice/speak", dependencies=[Depends(verify_optional_bearer)])
    async def speak_text_on_demand(req: VoiceSpeakRequest) -> dict[str, Any]:
        """On-demand TTS synthesis for per-message Play button (bypasses quiet hours)."""
        clean_text = req.text.strip()
        if not clean_text:
            raise HTTPException(status_code=400, detail="Text is required")
        lang = "ja" if req.language == "ja" else "vi"
        cache_id, cache_hit, audio_url = await run_in_threadpool(
            _synthesize_or_fetch_audio,
            clean_text,
            req.preset,
            lang,
            True,
            False,
        )
        if not audio_url:
            raise HTTPException(status_code=503, detail="TTS Worker không phản hồi hoặc chưa sẵn sàng")
        return {
            "ok": True,
            "audio_url": audio_url,
            "cache_key": cache_id,
            "cache_hit": cache_hit,
        }

    @app.get("/favicon.ico", include_in_schema=False)
    def brain_favicon():
        if _FAVICON_PATH.is_file():
            return FileResponse(path=str(_FAVICON_PATH), media_type="image/x-icon")
        return Response(status_code=204)

    @app.get("/api/voice/audio/{cache_id}.wav", dependencies=[Depends(verify_optional_bearer)])
    def get_cached_audio(cache_id: str):
        if not _CACHE_ID_RE.match(cache_id):
            raise HTTPException(status_code=400, detail="Invalid cache_id")
        wav_path = os.path.join(config.voice_cache_dir, f"{cache_id}.wav")
        if not os.path.isfile(wav_path):
            raise HTTPException(status_code=404, detail="Cached audio not found")
        touch_wav_cache_entry(wav_path)
        with open(wav_path, "rb") as wf:
            return Response(content=wf.read(), media_type="audio/wav")

    # ------------------------------------------------------------------
    # Static Mounts for Unified Desktop Shell (/studio) & Single-Source PWA (/pwa)
    # ------------------------------------------------------------------

    studio_dir = Path(config.desktop_ui_dir)
    if studio_dir.is_dir():
        app.mount("/studio", StaticFiles(directory=str(studio_dir), html=True), name="anna_studio")

    pwa_dir = Path(config.pwa_static_dir)
    if pwa_dir.is_dir():
        app.mount("/pwa", StaticFiles(directory=str(pwa_dir), html=True), name="ee_lab_pwa")

    return app


app = create_app()
