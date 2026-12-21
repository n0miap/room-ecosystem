"""Headless FastAPI control router for DiscordVoiceEngine (/discord/*)."""

from __future__ import annotations

import asyncio
import base64
from contextlib import nullcontext
from dataclasses import asdict
import json
from pathlib import Path
import tempfile
from typing import Any, Callable, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool


class DiscordModeRequest(BaseModel):
    action: Literal[
        "live_on",
        "live_off",
        "live_toggle",
        "monitor_on",
        "monitor_off",
        "monitor_toggle",
        "ptt_start",
        "ptt_stop",
        "panic_stop",
        "test_tone",
        "start_streams",
        "stop_streams",
        "restart_streams",
        "hotkeys_on",
        "hotkeys_off",
    ]


class DiscordTtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    language: str = "vietnamese"
    speed: Optional[float] = Field(default=None, ge=0.65, le=1.40)


class SoundboardTextCreateRequest(BaseModel):
    label: str = Field(default="", max_length=60)
    text: str = Field(..., min_length=1, max_length=400)
    language: Literal["vietnamese", "japanese"] = "vietnamese"
    pregenerate: bool = True


class SoundboardUploadRequest(BaseModel):
    label: str = Field(..., min_length=1, max_length=60)
    filename: str = Field(default="clip.wav", max_length=120)
    data_b64: str = Field(..., min_length=4, max_length=17_000_000)
    run_rvc: bool = False


def create_discord_router(
    get_engine: Callable[[], Any],
    auth_dependency: Callable[..., Any],
) -> APIRouter:
    router = APIRouter(prefix="/discord", tags=["discord"])

    @router.get("/status", dependencies=[Depends(auth_dependency)])
    def discord_status() -> dict[str, Any]:
        eng = get_engine()
        return {"ok": True, "status": eng.get_status_snapshot()}

    @router.get("/events", dependencies=[Depends(auth_dependency)])
    async def discord_events(
        request: Request,
        hz: float = Query(default=12.0, ge=2.0, le=20.0),
        max_events: int = Query(default=0, ge=0, le=500),
    ):
        interval = 1.0 / max(2.0, min(20.0, float(hz)))

        async def _stream():
            sent = 0
            while True:
                if await request.is_disconnected():
                    break
                eng = get_engine()
                snap = eng.get_level_meters()
                yield f"event: meter\ndata: {json.dumps(snap, ensure_ascii=False)}\n\n"
                sent += 1
                if max_events > 0 and sent >= max_events:
                    break
                await asyncio.sleep(interval)

        return StreamingResponse(
            _stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @router.get("/devices", dependencies=[Depends(auth_dependency)])
    async def discord_devices(all_drivers: Optional[bool] = Query(default=None)) -> dict[str, Any]:
        eng = get_engine()
        if all_drivers is not None:
            try:
                info = await run_in_threadpool(eng.get_devices, all_drivers)
            except TypeError:
                info = await run_in_threadpool(eng.get_devices)
        else:
            info = await run_in_threadpool(eng.get_devices)
        return {"ok": True, **info}

    @router.post("/devices/refresh", dependencies=[Depends(auth_dependency)])
    async def discord_devices_refresh(all_drivers: Optional[bool] = Query(default=None)) -> dict[str, Any]:
        eng = get_engine()
        if all_drivers is not None:
            try:
                info = await run_in_threadpool(eng.refresh_devices, all_drivers)
            except TypeError:
                info = await run_in_threadpool(eng.refresh_devices)
        else:
            info = await run_in_threadpool(eng.refresh_devices)
        return {"ok": True, **info}

    @router.get("/config", dependencies=[Depends(auth_dependency)])
    def discord_get_config() -> dict[str, Any]:
        eng = get_engine()
        return {"ok": True, "config": eng.get_config_dict()}

    @router.post("/config", dependencies=[Depends(auth_dependency)])
    async def discord_update_config(patch: dict[str, Any]) -> dict[str, Any]:
        eng = get_engine()
        try:
            updated = await run_in_threadpool(eng.update_config, patch)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": True, "config": updated, "status": eng.get_status_snapshot()}

    @router.post("/mode", dependencies=[Depends(auth_dependency)])
    async def discord_mode(req: DiscordModeRequest) -> dict[str, Any]:
        eng = get_engine()
        act = req.action

        def _apply() -> tuple[bool, str]:
            turning_live_on = act == "live_on" or (act == "live_toggle" and not bool(getattr(eng.mode, "live_enabled", False)))
            needs_streams = turning_live_on or act == "ptt_start"
            has_stream_err = bool(getattr(eng, "_last_stream_error", ""))
            missing_mic = hasattr(eng, "_in_stream") and getattr(eng, "_in_stream", None) is None
            if needs_streams and (not eng.streams_active or has_stream_err or missing_mic):
                started = eng.start_streams()
                if started is False or not eng.streams_active:
                    snap = eng.get_status_snapshot()
                    return False, str(snap.get("status_message") or "Không mở được thiết bị âm thanh.")

            if act == "live_on":
                res = eng.set_live(True)
                if res is False or not bool(getattr(eng.mode, "live_enabled", False)):
                    snap = eng.get_status_snapshot()
                    return False, str(snap.get("status_message") or "Không thể bật Live Anna.")
            elif act == "live_off":
                eng.set_live(False)
            elif act == "live_toggle":
                res = eng.toggle_live()
                if turning_live_on and (res is False or not bool(getattr(eng.mode, "live_enabled", False))):
                    snap = eng.get_status_snapshot()
                    return False, str(snap.get("status_message") or "Không thể bật Live Anna.")
            elif act == "monitor_on":
                eng.set_monitor(True)
            elif act == "monitor_off":
                eng.set_monitor(False)
            elif act == "monitor_toggle":
                eng.toggle_monitor()
            elif act == "ptt_start":
                eng.start_ptt()
            elif act == "ptt_stop":
                eng.stop_ptt_and_send()
            elif act == "panic_stop":
                eng.panic_stop()
            elif act == "test_tone":
                if not eng.streams_active:
                    started = eng.start_streams()
                    if started is False or not eng.streams_active:
                        snap = eng.get_status_snapshot()
                        return False, str(snap.get("status_message") or "Không mở được loa Monitor.")
                eng.test_monitor_tone()
            elif act == "start_streams":
                started = eng.start_streams()
                eng.start_hotkeys()
                if started is False or not eng.streams_active:
                    snap = eng.get_status_snapshot()
                    return False, str(snap.get("status_message") or "Không mở được thiết bị âm thanh.")
            elif act == "stop_streams":
                eng.panic_stop()
                eng.stop_streams()
            elif act == "restart_streams":
                eng.stop_streams()
                eng.refresh_devices()
                started = eng.start_streams()
                if started is False or not eng.streams_active:
                    snap = eng.get_status_snapshot()
                    return False, str(snap.get("status_message") or "Không mở được thiết bị âm thanh.")
            elif act == "hotkeys_on":
                eng.start_hotkeys()
            elif act == "hotkeys_off":
                eng.stop_hotkeys()
            return True, ""

        ok, err_msg = await run_in_threadpool(_apply)
        resp: dict[str, Any] = {"ok": ok, "action": act, "status": eng.get_status_snapshot()}
        if err_msg:
            resp["error"] = err_msg
        return resp

    @router.post("/tts", dependencies=[Depends(auth_dependency)])
    async def discord_tts(req: DiscordTtsRequest) -> dict[str, Any]:
        eng = get_engine()

        def _speak() -> None:
            if not eng.streams_active:
                eng.start_streams()
            eng.speak_tts(req.text, language=req.language, speed=req.speed)
            lock = getattr(eng, "_lock", None)
            with (lock if lock is not None else nullcontext()):
                hist = list(getattr(eng.cfg, "tts_history", []) or [])
                hist.insert(0, {"text": req.text.strip()[:200], "language": req.language})
                eng.cfg.tts_history = hist[:25]
                save_fn = getattr(eng, "save_config", None)
                if callable(save_fn):
                    try:
                        save_fn()
                    except OSError:
                        pass

        await run_in_threadpool(_speak)
        return {"ok": True, "status": eng.get_status_snapshot()}

    def _serialize_soundboard(eng: Any) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for idx, it in enumerate(eng.soundboard.list_items()):
            d = asdict(it)
            d["cached"] = bool(eng.soundboard.is_cached(it.id))
            d["hotkey"] = f"Ctrl+{idx + 1}" if idx < 8 else ""
            out.append(d)
        return out

    @router.get("/soundboard", dependencies=[Depends(auth_dependency)])
    def discord_list_soundboard() -> dict[str, Any]:
        eng = get_engine()
        return {"ok": True, "items": _serialize_soundboard(eng)}

    @router.post("/soundboard/text", dependencies=[Depends(auth_dependency)])
    def discord_add_soundboard_text(req: SoundboardTextCreateRequest) -> dict[str, Any]:
        eng = get_engine()
        label = (req.label or req.text[:24]).strip()
        item = eng.soundboard.add_text_item(label, req.text, language=req.language)
        if req.pregenerate:
            if hasattr(eng, "precache_soundboard_item"):
                eng.precache_soundboard_item(item.id, force_regen=True)
            else:
                eng.precache_all_soundboard()
        return {"ok": True, "item": asdict(item), "items": _serialize_soundboard(eng)}

    @router.post("/soundboard/upload", dependencies=[Depends(auth_dependency)])
    async def discord_upload_soundboard(req: SoundboardUploadRequest) -> dict[str, Any]:
        b64 = req.data_b64.strip()
        if b64.startswith("data:") and "," in b64:
            b64 = b64.split(",", 1)[1]
        try:
            raw = base64.b64decode(b64, validate=True)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid base64 audio payload") from exc
        if not raw or len(raw) > 12 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Audio file must be 1B..12MB")
        ext = Path(req.filename or "clip.wav").suffix.lstrip(".").lower()
        safe_ext = "".join(c for c in ext if c.isalnum())[:6] or "wav"
        eng = get_engine()

        def _import() -> None:
            with tempfile.TemporaryDirectory() as tmp:
                src = Path(tmp) / f"upload.{safe_ext}"
                src.write_bytes(raw)
                if not req.run_rvc and safe_ext == "wav":
                    eng.soundboard.add_file_item(req.label, raw)
                elif hasattr(eng, "import_audio_clip_sync"):
                    eng.import_audio_clip_sync(req.label, src, run_rvc=req.run_rvc)
                else:
                    eng.import_audio_clip(req.label, src, run_rvc=req.run_rvc)

        try:
            await run_in_threadpool(_import)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Failed to import audio clip: {exc}") from exc
        return {"ok": True, "items": _serialize_soundboard(eng)}

    @router.post("/soundboard/precache", dependencies=[Depends(auth_dependency)])
    def discord_precache_soundboard() -> dict[str, Any]:
        eng = get_engine()
        eng.precache_all_soundboard()
        return {"ok": True, "status": eng.get_status_snapshot()}

    @router.post("/soundboard/{item_id}/play", dependencies=[Depends(auth_dependency)])
    async def discord_play_soundboard(item_id: str, force_regen: bool = False) -> dict[str, Any]:
        eng = get_engine()
        if eng.soundboard.get_item(item_id) is None:
            raise HTTPException(status_code=404, detail="Soundboard item not found")

        def _play() -> None:
            if not eng.streams_active:
                eng.start_streams()
            eng.play_soundboard_item(item_id, force_regen=force_regen)

        await run_in_threadpool(_play)
        return {"ok": True, "item_id": item_id, "status": eng.get_status_snapshot()}

    @router.delete("/soundboard/{item_id}", dependencies=[Depends(auth_dependency)])
    def discord_delete_soundboard(item_id: str) -> dict[str, Any]:
        eng = get_engine()
        if not eng.soundboard.delete_item(item_id):
            raise HTTPException(status_code=404, detail="Soundboard item not found")
        return {"ok": True, "deleted_id": item_id, "items": _serialize_soundboard(eng)}

    return router
