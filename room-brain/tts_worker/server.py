"""Waifu TTS Worker (RTX 5050): VieNeu / Edge-TTS + hot Applio RVC v2 + /tuner UI + SSD WAV cache."""

from __future__ import annotations

from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass
import hashlib
import hmac
import json
import os
from pathlib import Path
import subprocess
import sys
from threading import Lock, Thread
import time
from typing import Any, Literal, Optional
import uuid

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

TTS_DIR = Path(__file__).resolve().parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

from discord_api import create_discord_router  # noqa: E402
from rvc_pipeline import (  # noqa: E402
    BASE_VOICES,
    F5_PY,
    F5TtsPersistentWorker,
    RvcPersistentWorker,
    get_base_voice,
    list_available_models,
    resolve_model_artifacts,
    synth_edge_tts_jobs,
)
from voice_pretest import (  # noqa: E402
    EQ_PRESETS,
    analyze_wav_metrics,
    apply_clarity_eq,
    evaluate_rubric,
    normalize_tts_text,
)


TTS_BACKEND = os.getenv("TTS_BACKEND", "vieneu_rvc")  # vieneu_rvc | stub
TTS_FORCE_CPU = os.getenv("TTS_FORCE_CPU", "").strip() in ("1", "true", "yes")
PRESET_FILE = Path(os.getenv("ANNA_PRESET_PATH", str(TTS_DIR / "anna_preset.json")))
CACHE_DIR = Path(os.getenv("TTS_CACHE_DIR", str(TTS_DIR / "outputs" / "tts_cache")))
MAX_VOICE_CACHE_BYTES = 200 * 1024 * 1024
MAX_VOICE_CACHE_FILES = 500
_CACHE_PRUNE_LOCK = Lock()
TUNER_HTML_PATH = TTS_DIR / "tuner_ui.html"


def touch_wav_cache_entry(path: str | Path) -> None:
    """Refresh mtime/atime on cache hit so LRU eviction keeps hot WAV clips."""
    try:
        os.utime(path, None)
    except OSError:
        pass


def prune_wav_cache_lru(
    cache_dir: str | Path,
    *,
    max_bytes: int = MAX_VOICE_CACHE_BYTES,
    max_files: int = MAX_VOICE_CACHE_FILES,
    protect_paths: tuple[str | Path, ...] = (),
) -> int:
    """Evict oldest `.wav` cache files strictly inside `cache_dir` until within size & count budgets.

    Mirrors `brain.app.storage.prune_wav_cache_lru` (kept local because `tts_worker` runs standalone on GPU laptop).
    Skips non-`.wav`, symlinks, and active `_tmp_*` / `*.tmp` files mid-write.
    """
    root = Path(cache_dir).resolve()
    if not root.is_dir():
        return 0
    protected: set[Path] = set()
    for p in protect_paths:
        try:
            protected.add(Path(p).resolve())
        except OSError:
            continue

    entries: list[tuple[int, str, Path, int]] = []
    total_bytes = 0
    total_files = 0
    deleted = 0
    with _CACHE_PRUNE_LOCK:
        try:
            with os.scandir(root) as it:
                for de in it:
                    name_low = de.name.lower()
                    if not name_low.endswith(".wav") or name_low.startswith("_tmp_") or ".tmp" in name_low:
                        continue
                    try:
                        if not de.is_file(follow_symlinks=False):
                            continue
                        st = de.stat(follow_symlinks=False)
                        fp = Path(de.path).resolve()
                    except OSError:
                        continue
                    if fp.parent != root:
                        continue
                    total_bytes += st.st_size
                    total_files += 1
                    if fp not in protected:
                        entries.append((st.st_mtime_ns, de.name, fp, st.st_size))
        except OSError:
            return 0

        if total_bytes <= max_bytes and total_files <= max_files:
            return 0

        entries.sort(key=lambda item: (item[0], item[1]))
        for _mtime, _name, fp, sz in entries:
            if total_bytes <= max_bytes and total_files <= max_files:
                break
            try:
                fp.unlink(missing_ok=True)
                total_bytes -= sz
                total_files -= 1
                deleted += 1
            except OSError:
                continue
    return deleted
FAVICON_PATH = TTS_DIR.parent / "data" / "anna_hub.ico"
ALLOWED_ORIGINS = [
    "https://n0miap.github.io",
    "http://localhost:8000",
    "http://localhost:8080",
    "http://localhost:5173",
    "http://127.0.0.1:8000",
    "http://127.0.0.1:8080",
    "http://127.0.0.1:5173",
]


@dataclass
class VoiceTuningPreset:
    model_name: str = "anna_yanami_v2_cv"
    epoch: Optional[int] = 250
    base_voice: str = "myduyen"
    speed: float = 1.0
    pitch: int = 0
    protect: float = 0.20
    index_rate: float = 0.30
    volume_envelope: float = 0.25
    eq_preset: str = "raw"
    temperature: float = 0.50
    f0_method: str = "rmvpe"
    formant_shifting: bool = False
    formant_qfrency: float = 1.0
    formant_timbre: float = 1.0


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    preset: Literal["playful", "butler", "night", "tease", "alert"] = "butler"
    language: str = "vietnamese"
    model_name: Optional[str] = None
    epoch: Optional[int] = Field(default=None, ge=0, le=5000)
    base_voice: Optional[str] = None
    speed: Optional[float] = Field(default=None, ge=0.65, le=1.40)
    pitch: Optional[int] = Field(default=None, ge=-16, le=16)
    protect: Optional[float] = Field(default=None, ge=0.0, le=0.5)
    index_rate: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    volume_envelope: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    eq_preset: Optional[Literal["warm", "balanced", "clear", "raw"]] = None
    temperature: Optional[float] = Field(default=None, ge=0.20, le=1.00)
    f0_method: Optional[Literal["rmvpe", "fcpe"]] = None
    formant_shifting: Optional[bool] = None
    formant_qfrency: Optional[float] = Field(default=None, ge=0.50, le=1.50)
    formant_timbre: Optional[float] = Field(default=None, ge=0.50, le=1.50)
    skip_cache: bool = False


class PresetSaveRequest(BaseModel):
    model_name: Optional[str] = None
    epoch: Optional[int] = Field(default=250, ge=0, le=5000)
    base_voice: str = "myduyen"
    speed: float = Field(default=1.0, ge=0.65, le=1.40)
    pitch: int = Field(default=0, ge=-12, le=12)
    protect: float = Field(default=0.20, ge=0.0, le=0.5)
    index_rate: float = Field(default=0.30, ge=0.0, le=1.0)
    volume_envelope: float = Field(default=0.25, ge=0.0, le=1.0)
    eq_preset: Literal["warm", "balanced", "clear", "raw"] = "raw"
    temperature: float = Field(default=0.50, ge=0.20, le=1.00)
    f0_method: Literal["rmvpe", "fcpe"] = "rmvpe"
    formant_shifting: bool = False
    formant_qfrency: float = Field(default=1.0, ge=0.50, le=1.50)
    formant_timbre: float = Field(default=1.0, ge=0.50, le=1.50)


def verify_optional_bearer(authorization: Optional[str] = Header(default=None)) -> None:
    expected = os.getenv("ROOM_BRAIN_TOKEN", "").strip()
    if not expected:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    provided = authorization[len("Bearer ") :].strip()
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid Bearer token")


def load_preset(path: Path = PRESET_FILE) -> VoiceTuningPreset:
    defaults = VoiceTuningPreset()
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                return defaults

            def _num(key: str, cast, fallback):
                val = raw.get(key)
                if val is None:
                    return fallback
                try:
                    return cast(val)
                except (ValueError, TypeError):
                    return fallback

            epoch_val = raw["epoch"] if "epoch" in raw else defaults.epoch
            parsed_epoch = int(epoch_val) if epoch_val is not None else None
            return VoiceTuningPreset(
                model_name=str(raw.get("model_name") or defaults.model_name),
                epoch=parsed_epoch,
                base_voice=str(raw.get("base_voice") or defaults.base_voice),
                speed=_num("speed", float, defaults.speed),
                pitch=_num("pitch", int, defaults.pitch),
                protect=_num("protect", float, defaults.protect),
                index_rate=_num("index_rate", float, defaults.index_rate),
                volume_envelope=_num("volume_envelope", float, defaults.volume_envelope),
                eq_preset=str(raw.get("eq_preset") or defaults.eq_preset),
                temperature=_num("temperature", float, defaults.temperature),
                f0_method=str(raw.get("f0_method") or defaults.f0_method),
                formant_shifting=bool(raw["formant_shifting"]) if raw.get("formant_shifting") is not None else defaults.formant_shifting,
                formant_qfrency=_num("formant_qfrency", float, defaults.formant_qfrency),
                formant_timbre=_num("formant_timbre", float, defaults.formant_timbre),
            )
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            pass
    return defaults


_PRESET_FILE_LOCK = Lock()


def save_preset_file(preset: VoiceTuningPreset, path: Path = PRESET_FILE) -> None:
    with _PRESET_FILE_LOCK:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(f".{path.name}.{os.getpid()}.{id(preset)}.tmp")
        replaced = False
        try:
            tmp.write_text(json.dumps(asdict(preset), ensure_ascii=False, indent=2), encoding="utf-8")
            for attempt in range(3):
                try:
                    os.replace(tmp, path)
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


def preset_fingerprint(preset: VoiceTuningPreset) -> str:
    payload = json.dumps(asdict(preset), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:8]


class VieNeuRvcEngine:
    """Hot VieNeu-TTS / Edge-TTS + warm Applio RVC v2 worker + SSD cache."""

    def __init__(self, cache_dir: Path = CACHE_DIR, force_cpu: bool = TTS_FORCE_CPU) -> None:
        self.cache_dir = cache_dir
        self.force_cpu = force_cpu
        self._vieneu = None
        self._f5_worker: Optional[F5TtsPersistentWorker] = None
        self._rvc_worker: Optional[RvcPersistentWorker] = None
        self._lock = Lock()
        self._warm_lock = Lock()
        self._warmed = False
        self._warming = False

    def warmup_async(self, preset_path: Path) -> bool:
        """Pre-load VieNeu + RVC + FAISS index in background on demand (non-blocking)."""
        with self._warm_lock:
            if self._warmed or self._warming:
                return False
            self._warming = True

        def _job() -> None:
            t0 = time.perf_counter()
            try:
                preset = load_preset(preset_path)
                pth_path, idx_path, embedder, _ep = resolve_model_artifacts(preset.model_name, epoch=preset.epoch)
                with self._lock:
                    base_spec = get_base_voice(preset.base_voice)
                    if base_spec.engine == "vieneu":
                        tts = self._ensure_vieneu()
                        tts.infer(text="Chào bạn.", voice=base_spec.voice_id, temperature=preset.temperature)
                    import base64

                    worker = self._get_rvc_worker()
                    silent_b64 = base64.b64encode(bytes(4 * 16000)).decode("ascii")
                    worker.infer_stream_pcm(
                        {
                            "pcm_b64": silent_b64,
                            "pth_path": str(pth_path),
                            "index_path": str(idx_path) if idx_path else "",
                            "embedder_model": embedder,
                            "pitch": preset.pitch,
                            "index_rate": preset.index_rate,
                            "volume_envelope": preset.volume_envelope,
                            "protect": preset.protect,
                            "f0_method": preset.f0_method,
                            "keep_samples_16k": 8000,
                            "pad_samples_16k": 1600,
                        }
                    )
                self._warmed = True
                print(f"[TTS] Warmup complete in {time.perf_counter() - t0:.2f}s (model={preset.model_name} e{preset.epoch})", flush=True)
            except Exception as exc:
                print(f"[TTS] Warmup warning: {exc}", flush=True)
            finally:
                self._warming = False

        Thread(target=_job, daemon=True).start()
        return True

    def _get_f5_worker(self) -> F5TtsPersistentWorker:
        if self._f5_worker is None:
            self._f5_worker = F5TtsPersistentWorker(force_cpu=self.force_cpu)
        return self._f5_worker

    def _ensure_vieneu(self):
        if self._vieneu is None:
            from vieneu import Vieneu

            device = "cpu" if self.force_cpu else "auto"
            self._vieneu = Vieneu() if device == "auto" else Vieneu(mode="v3turbo", device="cpu", backend="onnx")
        return self._vieneu

    def _get_rvc_worker(self) -> RvcPersistentWorker:
        if self._rvc_worker is None:
            self._rvc_worker = RvcPersistentWorker(force_cpu=self.force_cpu)
        return self._rvc_worker

    @staticmethod
    def _build_cache_key(norm_text: str, cfg: dict[str, Any]) -> str:
        payload = json.dumps({"text": norm_text, **cfg}, sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]

    def _resolve_params(self, req: TtsRequest, preset: VoiceTuningPreset) -> dict[str, Any]:
        model_name = req.model_name or preset.model_name
        # Graceful fallback if spinv2 isn't trained yet and user left default unset
        models = list_available_models()
        epoch = req.epoch if req.epoch is not None else preset.epoch
        if model_name not in {m["name"] for m in models} and models:
            model_name = models[0]["name"]
            if req.epoch is None:
                epoch = None
        pth_path, idx_path, embedder, resolved_epoch = resolve_model_artifacts(model_name, epoch=epoch)
        base_slug = req.base_voice or ("edge_ja_nanami" if req.language.lower().startswith("ja") else preset.base_voice)
        base_spec = get_base_voice(base_slug)
        eq_preset = req.eq_preset or preset.eq_preset
        if eq_preset not in EQ_PRESETS:
            raise ValueError(f"Unsupported eq_preset: {eq_preset}")
        req_speed = float(req.speed if req.speed is not None else preset.speed)
        eff_tempo = max(0.5, min(2.0, float(base_spec.tempo) * req_speed))
        return {
            "preset_profile": req.preset,
            "model_name": model_name,
            "epoch": resolved_epoch,
            "pth_path": str(pth_path),
            "index_path": str(idx_path) if idx_path else "",
            "embedder": embedder,
            "base_voice": base_spec.slug,
            "base_engine": base_spec.engine,
            "base_voice_id": base_spec.voice_id,
            "base_tempo": eff_tempo,
            "speed": round(req_speed, 3),
            "pitch": req.pitch if req.pitch is not None else preset.pitch,
            "protect": req.protect if req.protect is not None else preset.protect,
            "index_rate": (req.index_rate if req.index_rate is not None else preset.index_rate) if idx_path else 0.0,
            "volume_envelope": req.volume_envelope if req.volume_envelope is not None else preset.volume_envelope,
            "eq_preset": eq_preset,
            "temperature": round(float(req.temperature if req.temperature is not None else preset.temperature), 2),
            "f0_method": req.f0_method or preset.f0_method,
            "formant_shifting": bool(req.formant_shifting if req.formant_shifting is not None else preset.formant_shifting),
            "formant_qfrency": round(float(req.formant_qfrency if req.formant_qfrency is not None else preset.formant_qfrency), 2),
            "formant_timbre": round(float(req.formant_timbre if req.formant_timbre is not None else preset.formant_timbre), 2),
        }

    def synthesize_wav(self, req: TtsRequest, active_preset: VoiceTuningPreset) -> tuple[bytes, dict[str, Any]]:
        is_ja = req.language.lower().startswith("ja") or (req.base_voice == "edge_ja_nanami")
        norm_text = req.text.strip() if is_ja else normalize_tts_text(req.text)
        if not norm_text:
            raise HTTPException(status_code=400, detail="Normalized text is empty")

        try:
            params = self._resolve_params(req, active_preset)
        except (FileNotFoundError, ValueError) as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        self.cache_dir.mkdir(parents=True, exist_ok=True)
        cache_key = self._build_cache_key(norm_text, params)
        cached_path = self.cache_dir / f"{cache_key}.wav"

        if (not req.skip_cache) and cached_path.is_file():
            t0 = time.perf_counter()
            touch_wav_cache_entry(cached_path)
            wav_bytes = cached_path.read_bytes()
            metrics = analyze_wav_metrics(cached_path)
            rubric = evaluate_rubric(metrics, profile=req.preset)
            elapsed = time.perf_counter() - t0
            return wav_bytes, {
                "cache_hit": True,
                "elapsed": elapsed,
                "sample_rate": metrics["sample_rate"],
                "base_voice": params["base_voice"],
                "pretest_score": rubric["dsp_score"],
                "pretest_status": rubric["dsp_status"],
                "preset_sig": preset_fingerprint(active_preset),
                "norm_text": norm_text,
            }

        tmp_id = uuid.uuid4().hex[:10]
        raw_tts = self.cache_dir / f"_tmp_raw_{tmp_id}.wav"
        base_40k = self.cache_dir / f"_tmp_base_{tmp_id}.wav"
        raw_rvc = self.cache_dir / f"_tmp_rvc_{tmp_id}.wav"
        tmp_eq = self.cache_dir / f"_tmp_eq_{tmp_id}.wav"

        try:
            t0 = time.perf_counter()
            with self._lock:
                t_base0 = time.perf_counter()
                if params["base_engine"] == "f5_tts_vi":
                    if not F5_PY.is_file():
                        raise HTTPException(
                            status_code=503,
                            detail="F5-TTS-Vietnamese (.venv_f5) đã được gỡ để giải phóng dung lượng — hãy chọn giọng VieNeu (như 'myduyen') hoặc Edge-TTS.",
                        )
                    f5_worker = self._get_f5_worker()
                    f5_worker.infer(
                        text=norm_text,
                        ref_filename=params["base_voice_id"],
                        output_path=raw_tts,
                        speed=params["speed"],
                    )
                    subprocess.run(
                        ["ffmpeg", "-y", "-v", "error", "-i", str(raw_tts), "-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(base_40k)],
                        check=True,
                    )
                elif params["base_engine"] == "edge_tts":
                    edge_raw = self.cache_dir / f"_tmp_edge_{tmp_id}.mp3"
                    failed = synth_edge_tts_jobs(
                        [
                            {
                                "id": tmp_id,
                                "text": norm_text,
                                "voice_id": params["base_voice_id"],
                                "tempo": params["base_tempo"],
                                "raw_path": str(edge_raw),
                                "final_path": str(base_40k),
                            }
                        ]
                    )
                    if failed or not base_40k.is_file():
                        raise HTTPException(status_code=502, detail="Edge-TTS synthesis failed (offline or blocked)")
                else:
                    tts = self._ensure_vieneu()
                    wav = tts.infer(text=norm_text, voice=params["base_voice_id"], temperature=params["temperature"])
                    tts.save(wav, str(raw_tts))
                    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(raw_tts)]
                    if abs(float(params["base_tempo"]) - 1.0) > 1e-3:
                        cmd += ["-af", f"atempo={float(params['base_tempo']):.3f}"]
                    cmd += ["-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(base_40k)]
                    subprocess.run(cmd, check=True)
                t_base = time.perf_counter() - t_base0

                t_rvc0 = time.perf_counter()
                worker = self._get_rvc_worker()
                worker.infer(
                    {
                        "mode": "infer_file",
                        "pitch": params["pitch"],
                        "index_rate": params["index_rate"],
                        "volume_envelope": params["volume_envelope"],
                        "protect": params["protect"],
                        "f0_method": params["f0_method"],
                        "input_path": str(base_40k),
                        "output_path": str(raw_rvc),
                        "pth_path": params["pth_path"],
                        "index_path": params["index_path"],
                        "embedder_model": params["embedder"],
                        "formant_shifting": params["formant_shifting"],
                        "formant_qfrency": params["formant_qfrency"],
                        "formant_timbre": params["formant_timbre"],
                    }
                )
                t_rvc = time.perf_counter() - t_rvc0

            apply_clarity_eq(raw_rvc, tmp_eq, eq_preset=params["eq_preset"])
            self._warmed = True
            elapsed = time.perf_counter() - t0
            print(f"[TTS] {params['base_voice']} base={t_base:.2f}s rvc={t_rvc:.2f}s total={elapsed:.2f}s", flush=True)
            metrics = analyze_wav_metrics(tmp_eq)
            rubric = evaluate_rubric(metrics, profile=req.preset)
            wav_bytes = tmp_eq.read_bytes()
            os.replace(tmp_eq, cached_path)
            prune_wav_cache_lru(self.cache_dir, protect_paths=(cached_path,))
            return wav_bytes, {
                "cache_hit": False,
                "elapsed": elapsed,
                "sample_rate": metrics["sample_rate"],
                "base_voice": params["base_voice"],
                "pretest_score": rubric["dsp_score"],
                "pretest_status": rubric["dsp_status"],
                "preset_sig": preset_fingerprint(active_preset),
                "norm_text": norm_text,
            }
        finally:
            for p in (raw_tts, base_40k, raw_rvc, tmp_eq):
                p.unlink(missing_ok=True)

    def convert_audio_wav(
        self,
        audio_bytes: bytes,
        ext_hint: str,
        active_preset: VoiceTuningPreset,
        *,
        model_name: Optional[str] = None,
        epoch: Optional[int] = None,
        pitch: Optional[int] = None,
        protect: Optional[float] = None,
        index_rate: Optional[float] = None,
        volume_envelope: Optional[float] = None,
        eq_preset: Optional[str] = None,
        f0_method: Optional[str] = None,
        formant_shifting: Optional[bool] = None,
        formant_qfrency: Optional[float] = None,
        formant_timbre: Optional[float] = None,
        denoise: bool = True,
        gain_db: float = 0.0,
    ) -> tuple[bytes, dict[str, Any]]:
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty audio upload")
        if len(audio_bytes) > 15 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Audio file exceeds 15 MB limit")

        chosen_model = model_name or active_preset.model_name
        models = list_available_models()
        chosen_epoch = epoch if epoch is not None else active_preset.epoch
        if chosen_model not in {m["name"] for m in models} and models:
            chosen_model = models[0]["name"]
            if epoch is None:
                chosen_epoch = None
        try:
            pth_path, idx_path, embedder, resolved_epoch = resolve_model_artifacts(chosen_model, epoch=chosen_epoch)
        except (FileNotFoundError, ValueError) as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        chosen_eq = eq_preset or active_preset.eq_preset
        if chosen_eq not in EQ_PRESETS:
            raise HTTPException(status_code=400, detail=f"Unsupported eq_preset: {chosen_eq}")
        chosen_idx = (index_rate if index_rate is not None else active_preset.index_rate) if idx_path else 0.0
        chosen_pitch = pitch if pitch is not None else active_preset.pitch
        chosen_protect = protect if protect is not None else active_preset.protect
        chosen_env = volume_envelope if volume_envelope is not None else active_preset.volume_envelope
        chosen_f0 = f0_method or active_preset.f0_method
        chosen_fm = bool(formant_shifting if formant_shifting is not None else active_preset.formant_shifting)
        chosen_qf = float(formant_qfrency if formant_qfrency is not None else active_preset.formant_qfrency)
        chosen_tb = float(formant_timbre if formant_timbre is not None else active_preset.formant_timbre)

        safe_ext = "".join(c for c in ext_hint.lower() if c.isalnum())[:6] or "webm"
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        tmp_id = uuid.uuid4().hex[:10]
        raw_in = self.cache_dir / f"_tmp_in_{tmp_id}.{safe_ext}"
        in_40k = self.cache_dir / f"_tmp_in40k_{tmp_id}.wav"
        raw_rvc = self.cache_dir / f"_tmp_rvcs2s_{tmp_id}.wav"
        tmp_eq = self.cache_dir / f"_tmp_eqs2s_{tmp_id}.wav"

        try:
            t0 = time.perf_counter()
            raw_in.write_bytes(audio_bytes)
            filters = ["highpass=f=85"]
            if denoise:
                filters.append("afftdn=nf=-24")
            clamped_gain = max(-12.0, min(18.0, float(gain_db)))
            if abs(clamped_gain) > 0.1:
                filters.append(f"volume={clamped_gain:.1f}dB")
            filters.append("alimiter=limit=0.85")
            proc = subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-i", str(raw_in), "-af", ",".join(filters), "-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(in_40k)],
                capture_output=True,
                text=True,
            )
            if proc.returncode != 0 or not in_40k.is_file():
                raise HTTPException(status_code=400, detail=f"ffmpeg decode failed: {proc.stderr.strip()[:200]}")

            with self._lock:
                worker = self._get_rvc_worker()
                worker.infer(
                    {
                        "mode": "infer_file",
                        "pitch": int(chosen_pitch),
                        "index_rate": float(chosen_idx),
                        "volume_envelope": float(chosen_env),
                        "protect": float(chosen_protect),
                        "f0_method": str(chosen_f0),
                        "input_path": str(in_40k),
                        "output_path": str(raw_rvc),
                        "pth_path": str(pth_path),
                        "index_path": str(idx_path) if (idx_path and chosen_idx > 0) else "",
                        "embedder_model": embedder,
                        "formant_shifting": chosen_fm,
                        "formant_qfrency": chosen_qf,
                        "formant_timbre": chosen_tb,
                    }
                )

            apply_clarity_eq(raw_rvc, tmp_eq, eq_preset=chosen_eq)
            self._warmed = True
            elapsed = time.perf_counter() - t0
            metrics = analyze_wav_metrics(tmp_eq)
            rubric = evaluate_rubric(metrics, profile="butler")
            wav_bytes = tmp_eq.read_bytes()
            return wav_bytes, {
                "cache_hit": False,
                "elapsed": elapsed,
                "sample_rate": metrics["sample_rate"],
                "base_voice": f"mic:{resolved_epoch}",
                "pretest_score": rubric["dsp_score"],
                "pretest_status": rubric["dsp_status"],
                "preset_sig": preset_fingerprint(active_preset),
            }
        finally:
            for p in (raw_in, in_40k, raw_rvc, tmp_eq):
                p.unlink(missing_ok=True)


    def convert_stream_chunk_pcm(
        self,
        pcm_bytes: bytes,
        active_preset: VoiceTuningPreset,
        *,
        keep_sec: float = 0.70,
        pad_sec: float = 0.10,
        model_name: Optional[str] = None,
        epoch: Optional[int] = None,
        pitch: Optional[int] = None,
        protect: Optional[float] = None,
        index_rate: Optional[float] = None,
        volume_envelope: Optional[float] = None,
        f0_method: Optional[str] = None,
    ) -> tuple[bytes, dict[str, Any]]:
        import base64

        if not pcm_bytes:
            raise HTTPException(status_code=400, detail="Empty PCM chunk")
        if len(pcm_bytes) % 4 != 0:
            raise HTTPException(status_code=400, detail="PCM chunk must be float32 aligned (multiple of 4 bytes)")
        if len(pcm_bytes) > 2 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="PCM chunk exceeds 2 MB limit")

        chosen_model = model_name or active_preset.model_name
        models = list_available_models()
        chosen_epoch = epoch if epoch is not None else active_preset.epoch
        if chosen_model not in {m["name"] for m in models} and models:
            chosen_model = models[0]["name"]
            if epoch is None:
                chosen_epoch = None
        try:
            pth_path, idx_path, embedder, resolved_epoch = resolve_model_artifacts(chosen_model, epoch=chosen_epoch)
        except (FileNotFoundError, ValueError) as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        chosen_idx = (index_rate if index_rate is not None else active_preset.index_rate) if idx_path else 0.0
        chosen_pitch = pitch if pitch is not None else active_preset.pitch
        chosen_protect = protect if protect is not None else active_preset.protect
        chosen_env = volume_envelope if volume_envelope is not None else active_preset.volume_envelope
        chosen_f0 = f0_method or active_preset.f0_method

        pad_samples_16k = max(800, min(3200, (int(round(pad_sec * 16000)) // 160) * 160))
        t0 = time.perf_counter()
        with self._lock:
            worker = self._get_rvc_worker()
            out_pcm, sr = worker.infer_stream_pcm(
                {
                    "pcm_b64": base64.b64encode(pcm_bytes).decode("ascii"),
                    "keep_samples_16k": int(round(keep_sec * 16000)),
                    "pad_samples_16k": pad_samples_16k,
                    "pitch": int(chosen_pitch),
                    "index_rate": float(chosen_idx),
                    "volume_envelope": float(chosen_env),
                    "protect": float(chosen_protect),
                    "f0_method": str(chosen_f0),
                    "pth_path": str(pth_path),
                    "index_path": str(idx_path) if (idx_path and chosen_idx > 0) else "",
                    "embedder_model": embedder,
                }
            )
        self._warmed = True
        elapsed = time.perf_counter() - t0
        return out_pcm, {
            "elapsed": elapsed,
            "sample_rate": sr,
            "model_name": chosen_model,
            "epoch": resolved_epoch,
        }

    def close(self) -> None:
        if self._f5_worker is not None:
            self._f5_worker.close()
        if self._rvc_worker is not None:
            self._rvc_worker.close()


def create_tts_app(
    backend: Optional[str] = None,
    preset_path: Path = PRESET_FILE,
    cache_dir: Path = CACHE_DIR,
    discord_engine: Any = None,
) -> FastAPI:
    active_backend = backend or os.getenv("TTS_BACKEND", TTS_BACKEND)
    engine = VieNeuRvcEngine(cache_dir=cache_dir)
    discord_lock = Lock()
    discord_holder: dict[str, Any] = {"engine": discord_engine}

    def _get_discord_engine():
        with discord_lock:
            if discord_holder["engine"] is None:
                from discord_audio_engine import CONFIG_PATH, DiscordVoiceEngine, SoundboardStore, load_discord_config

                cfg = load_discord_config()
                sb = SoundboardStore()
                discord_holder["engine"] = DiscordVoiceEngine(cfg, sb, config_path=CONFIG_PATH)
            return discord_holder["engine"]

    @asynccontextmanager
    async def _lifespan(_app: FastAPI):
        # Lazy / On-Demand Warmup by default so idle startup uses minimal RAM/VRAM.
        # Opt in to eager startup warmup via TTS_EAGER_WARMUP=1.
        eager = os.getenv("TTS_EAGER_WARMUP", "").strip().lower() in ("1", "true", "yes")
        skip = os.getenv("TTS_SKIP_WARMUP", "").strip().lower() in ("1", "true", "yes")
        if active_backend == "vieneu_rvc" and eager and not skip:
            engine.warmup_async(preset_path)
        try:
            yield
        finally:
            engine.close()
            with discord_lock:
                de = discord_holder.get("engine")
                if de is not None and discord_engine is None:
                    try:
                        de.close()
                    except Exception:
                        pass

    app = FastAPI(title="Waifu TTS Worker (RTX 5050)", version="0.4.0", lifespan=_lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=[
            "X-TTS-Elapsed-Sec",
            "X-Gen-Seconds",
            "X-Sample-Rate",
            "X-Voice-Preset",
            "X-Cache-Hit",
            "X-Base-Voice",
            "X-Pretest-Score",
            "X-Pretest-Status",
            "X-Preset-Sig",
        ],
    )

    app.include_router(create_discord_router(_get_discord_engine, verify_optional_bearer))

    gpu_lock = Lock()
    gpu_cache: dict[str, Any] = {"probed": False, "info": {"cuda": False, "device": "lazy"}}

    def _probe_gpu_lightweight() -> dict[str, Any]:
        # Avoid eagerly importing torch (~600MB-1GB RAM) during idle /health polls.
        if "torch" in sys.modules:
            try:
                torch_mod = sys.modules["torch"]
                if torch_mod.cuda.is_available():
                    info = {
                        "cuda": True,
                        "device": torch_mod.cuda.get_device_name(0),
                        "capability": list(torch_mod.cuda.get_device_capability(0)),
                    }
                    with gpu_lock:
                        gpu_cache["probed"] = True
                        gpu_cache["info"] = info
                    return info
            except Exception:
                pass
        with gpu_lock:
            if gpu_cache["probed"]:
                return dict(gpu_cache["info"])
            info: dict[str, Any] = {"cuda": False, "device": "cpu"}
            try:
                res = subprocess.run(
                    ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
                    capture_output=True,
                    text=True,
                    timeout=1.5,
                    creationflags=0x08000000 if os.name == "nt" else 0,
                )
                if res.returncode == 0 and res.stdout.strip():
                    info = {"cuda": True, "device": res.stdout.strip().splitlines()[0].strip()}
            except Exception:
                pass
            gpu_cache["info"] = info
            gpu_cache["probed"] = True
            return dict(gpu_cache["info"])

    @app.get("/health")
    def health():
        preset = load_preset(preset_path)
        cache_count = len(list(cache_dir.glob("*.wav"))) if cache_dir.is_dir() else 0
        return {
            "status": "ok",
            "backend": active_backend,
            "warm": engine._warmed,
            "warming": engine._warming,
            "lazy_warmup": True,
            "preset": asdict(preset),
            "preset_sig": preset_fingerprint(preset),
            "models": list_available_models(),
            "cache_clips": cache_count,
            "gpu": _probe_gpu_lightweight(),
        }

    @app.post("/warmup", dependencies=[Depends(verify_optional_bearer)])
    def trigger_warmup():
        if active_backend != "vieneu_rvc":
            return {"ok": True, "started": False, "warm": True, "backend": active_backend}
        started = engine.warmup_async(preset_path)
        return {"ok": True, "started": started, "warm": engine._warmed, "warming": engine._warming}

    @app.get("/favicon.ico", include_in_schema=False)
    def tts_favicon():
        if FAVICON_PATH.is_file():
            return FileResponse(path=str(FAVICON_PATH), media_type="image/x-icon")
        return Response(status_code=204)

    @app.get("/tuner", response_class=HTMLResponse)
    def tuner_page():
        if not TUNER_HTML_PATH.is_file():
            raise HTTPException(status_code=404, detail="tuner_ui.html missing")
        return HTMLResponse(content=TUNER_HTML_PATH.read_text(encoding="utf-8"))

    @app.get("/tuner/options")
    def tuner_options():
        preset = load_preset(preset_path)
        return {
            "preset": asdict(preset),
            "base_voices": [asdict(v) for v in BASE_VOICES.values()],
            "models": list_available_models(),
            "eq_presets": list(EQ_PRESETS.keys()),
        }

    @app.post("/tuner/save-preset", dependencies=[Depends(verify_optional_bearer)])
    def save_tuner_preset(req: PresetSaveRequest):
        try:
            get_base_voice(req.base_voice)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        new_preset = VoiceTuningPreset(
            model_name=req.model_name or "anna_yanami_v2_cv",
            epoch=req.epoch,
            base_voice=req.base_voice,
            speed=req.speed,
            pitch=req.pitch,
            protect=req.protect,
            index_rate=req.index_rate,
            volume_envelope=req.volume_envelope,
            eq_preset=req.eq_preset,
            temperature=req.temperature,
            f0_method=req.f0_method,
            formant_shifting=req.formant_shifting,
            formant_qfrency=req.formant_qfrency,
            formant_timbre=req.formant_timbre,
        )
        save_preset_file(new_preset, preset_path)
        return {"ok": True, "preset": asdict(new_preset)}

    @app.post("/rvc-convert", dependencies=[Depends(verify_optional_bearer)])
    async def rvc_convert(
        request: Request,
        ext: str = Query(default="webm"),
        model_name: Optional[str] = Query(default=None),
        epoch: Optional[int] = Query(default=None, ge=0, le=5000),
        pitch: Optional[int] = Query(default=None, ge=-16, le=16),
        protect: Optional[float] = Query(default=None, ge=0.0, le=0.5),
        index_rate: Optional[float] = Query(default=None, ge=0.0, le=1.0),
        volume_envelope: Optional[float] = Query(default=None, ge=0.0, le=1.0),
        eq_preset: Optional[Literal["warm", "balanced", "clear", "raw"]] = Query(default=None),
        f0_method: Optional[Literal["rmvpe", "fcpe"]] = Query(default=None),
        formant_shifting: Optional[bool] = Query(default=None),
        formant_qfrency: Optional[float] = Query(default=None, ge=0.5, le=1.5),
        formant_timbre: Optional[float] = Query(default=None, ge=0.5, le=1.5),
        denoise: bool = Query(default=True),
        gain_db: float = Query(default=0.0, ge=-12.0, le=18.0),
    ):
        body = await request.body()
        if not body:
            raise HTTPException(status_code=400, detail="Empty audio payload")
        if len(body) > 25 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Audio payload exceeds 25 MB limit")
        if active_backend == "stub":
            return {"ok": True, "backend": "stub", "bytes": len(body), "ext": ext}
        if active_backend != "vieneu_rvc":
            raise HTTPException(status_code=501, detail=f"Unsupported backend: {active_backend}")
        preset = load_preset(preset_path)
        wav_bytes, meta = await run_in_threadpool(
            engine.convert_audio_wav,
            body,
            ext,
            preset,
            model_name=model_name,
            epoch=epoch,
            pitch=pitch,
            protect=protect,
            index_rate=index_rate,
            volume_envelope=volume_envelope,
            eq_preset=eq_preset,
            f0_method=f0_method,
            formant_shifting=formant_shifting,
            formant_qfrency=formant_qfrency,
            formant_timbre=formant_timbre,
            denoise=denoise,
            gain_db=gain_db,
        )
        elapsed_str = f"{meta['elapsed']:.3f}"
        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={
                "X-Sample-Rate": str(meta["sample_rate"]),
                "X-TTS-Elapsed-Sec": elapsed_str,
                "X-Gen-Seconds": elapsed_str,
                "X-Voice-Preset": "s2s",
                "X-Cache-Hit": "0",
                "X-Base-Voice": str(meta["base_voice"]),
                "X-Pretest-Score": str(meta["pretest_score"]),
                "X-Pretest-Status": str(meta["pretest_status"]),
                "X-Preset-Sig": str(meta["preset_sig"]),
            },
        )

    @app.post("/rvc-stream-chunk", dependencies=[Depends(verify_optional_bearer)])
    async def rvc_stream_chunk(
        request: Request,
        keep_sec: float = Query(default=0.70, ge=0.10, le=5.0),
        pad_sec: float = Query(default=0.10, ge=0.05, le=0.25),
        model_name: Optional[str] = Query(default=None),
        epoch: Optional[int] = Query(default=None, ge=0, le=5000),
        pitch: Optional[int] = Query(default=None, ge=-16, le=16),
        protect: Optional[float] = Query(default=None, ge=0.0, le=0.5),
        index_rate: Optional[float] = Query(default=None, ge=0.0, le=1.0),
        volume_envelope: Optional[float] = Query(default=None, ge=0.0, le=1.0),
        f0_method: Optional[Literal["rmvpe", "fcpe"]] = Query(default=None),
    ):
        body = await request.body()
        if not body:
            raise HTTPException(status_code=400, detail="Empty PCM chunk")
        if len(body) % 4 != 0:
            raise HTTPException(status_code=400, detail="PCM chunk must be float32 aligned (multiple of 4 bytes)")
        if len(body) > 2 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="PCM chunk exceeds 2 MB limit")
        if active_backend == "stub":
            return {"ok": True, "backend": "stub", "samples": len(body) // 4, "keep_sec": keep_sec, "pad_sec": pad_sec}
        if active_backend != "vieneu_rvc":
            raise HTTPException(status_code=501, detail=f"Unsupported backend: {active_backend}")
        preset = load_preset(preset_path)
        out_pcm, meta = await run_in_threadpool(
            engine.convert_stream_chunk_pcm,
            body,
            preset,
            keep_sec=keep_sec,
            pad_sec=pad_sec,
            model_name=model_name,
            epoch=epoch,
            pitch=pitch,
            protect=protect,
            index_rate=index_rate,
            volume_envelope=volume_envelope,
            f0_method=f0_method,
        )
        return Response(
            content=out_pcm,
            media_type="application/octet-stream",
            headers={
                "X-Sample-Rate": str(meta["sample_rate"]),
                "X-Gen-Seconds": f"{meta['elapsed']:.3f}",
            },
        )

    @app.post("/tts", dependencies=[Depends(verify_optional_bearer)])
    def synthesize(req: TtsRequest):
        if active_backend == "stub":
            is_ja = req.language.lower().startswith("ja") or (req.base_voice == "edge_ja_nanami")
            norm_text = req.text.strip() if is_ja else normalize_tts_text(req.text)
            return {
                "ok": True,
                "backend": "stub",
                "preset": req.preset,
                "normalized_text": norm_text,
                "text": req.text,
            }
        if active_backend != "vieneu_rvc":
            raise HTTPException(status_code=501, detail=f"Unsupported backend: {active_backend}")

        preset = load_preset(preset_path)
        wav_bytes, meta = engine.synthesize_wav(req, preset)
        elapsed_str = f"{meta['elapsed']:.3f}"
        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={
                "X-Sample-Rate": str(meta["sample_rate"]),
                "X-TTS-Elapsed-Sec": elapsed_str,
                "X-Gen-Seconds": elapsed_str,
                "X-Voice-Preset": req.preset,
                "X-Cache-Hit": "1" if meta["cache_hit"] else "0",
                "X-Base-Voice": str(meta["base_voice"]),
                "X-Pretest-Score": str(meta["pretest_score"]),
                "X-Pretest-Status": str(meta["pretest_status"]),
                "X-Preset-Sig": str(meta["preset_sig"]),
            },
        )

    return app


app = create_tts_app()
