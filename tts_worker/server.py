"""Waifu TTS Worker (RTX 5050): VieNeu / Edge-TTS + hot Applio RVC v2 + /tuner UI + SSD WAV cache."""

from __future__ import annotations

from dataclasses import asdict, dataclass
import hashlib
import hmac
import json
import os
from pathlib import Path
import subprocess
import sys
from threading import Lock
import time
from typing import Any, Literal, Optional
import uuid

from fastapi import Depends, FastAPI, Header, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

TTS_DIR = Path(__file__).resolve().parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

from rvc_pipeline import (  # noqa: E402
    BASE_VOICES,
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
TUNER_HTML_PATH = TTS_DIR / "tuner_ui.html"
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
    model_name: str = "anna_yanami_v2_spinv2"
    epoch: Optional[int] = None
    base_voice: str = "myduyen"
    pitch: int = 0
    protect: float = 0.30
    index_rate: float = 0.45
    volume_envelope: float = 0.35
    eq_preset: str = "balanced"


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    preset: Literal["playful", "butler", "night"] = "butler"
    language: str = "vietnamese"
    model_name: Optional[str] = None
    epoch: Optional[int] = Field(default=None, ge=0, le=5000)
    base_voice: Optional[str] = None
    pitch: Optional[int] = Field(default=None, ge=-12, le=12)
    protect: Optional[float] = Field(default=None, ge=0.0, le=0.5)
    index_rate: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    volume_envelope: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    eq_preset: Optional[Literal["warm", "balanced", "clear", "raw"]] = None
    skip_cache: bool = False


class PresetSaveRequest(BaseModel):
    model_name: Optional[str] = None
    epoch: Optional[int] = Field(default=None, ge=0, le=5000)
    base_voice: str = "myduyen"
    pitch: int = Field(default=0, ge=-12, le=12)
    protect: float = Field(default=0.30, ge=0.0, le=0.5)
    index_rate: float = Field(default=0.45, ge=0.0, le=1.0)
    volume_envelope: float = Field(default=0.35, ge=0.0, le=1.0)
    eq_preset: Literal["warm", "balanced", "clear", "raw"] = "balanced"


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
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            return VoiceTuningPreset(
                model_name=str(raw.get("model_name") or "anna_yanami_v2_spinv2"),
                epoch=int(raw["epoch"]) if raw.get("epoch") is not None else None,
                base_voice=str(raw.get("base_voice") or "myduyen"),
                pitch=int(raw.get("pitch", 0)),
                protect=float(raw.get("protect", 0.30)),
                index_rate=float(raw.get("index_rate", 0.45)),
                volume_envelope=float(raw.get("volume_envelope", 0.35)),
                eq_preset=str(raw.get("eq_preset") or "balanced"),
            )
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            pass
    return VoiceTuningPreset()


def save_preset_file(preset: VoiceTuningPreset, path: Path = PRESET_FILE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(asdict(preset), ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def preset_fingerprint(preset: VoiceTuningPreset) -> str:
    payload = json.dumps(asdict(preset), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:8]


class VieNeuRvcEngine:
    """Hot VieNeu-TTS / Edge-TTS + warm Applio RVC v2 worker + SSD cache."""

    def __init__(self, cache_dir: Path = CACHE_DIR, force_cpu: bool = TTS_FORCE_CPU) -> None:
        self.cache_dir = cache_dir
        self.force_cpu = force_cpu
        self._vieneu = None
        self._rvc_worker: Optional[RvcPersistentWorker] = None
        self._lock = Lock()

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
        if model_name not in {m["name"] for m in models} and models:
            model_name = models[0]["name"]
        epoch = req.epoch if req.epoch is not None else preset.epoch
        pth_path, idx_path, embedder, resolved_epoch = resolve_model_artifacts(model_name, epoch=epoch)
        base_slug = req.base_voice or preset.base_voice
        base_spec = get_base_voice(base_slug)
        eq_preset = req.eq_preset or preset.eq_preset
        if eq_preset not in EQ_PRESETS:
            raise ValueError(f"Unsupported eq_preset: {eq_preset}")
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
            "base_tempo": base_spec.tempo,
            "pitch": req.pitch if req.pitch is not None else preset.pitch,
            "protect": req.protect if req.protect is not None else preset.protect,
            "index_rate": (req.index_rate if req.index_rate is not None else preset.index_rate) if idx_path else 0.0,
            "volume_envelope": req.volume_envelope if req.volume_envelope is not None else preset.volume_envelope,
            "eq_preset": eq_preset,
        }

    def synthesize_wav(self, req: TtsRequest, active_preset: VoiceTuningPreset) -> tuple[bytes, dict[str, Any]]:
        norm_text = normalize_tts_text(req.text)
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
                if params["base_engine"] == "edge_tts":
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
                    wav = tts.infer(text=norm_text, voice=params["base_voice_id"], temperature=0.65)
                    tts.save(wav, str(raw_tts))
                    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(raw_tts)]
                    if abs(float(params["base_tempo"]) - 1.0) > 1e-3:
                        cmd += ["-af", f"atempo={float(params['base_tempo']):.3f}"]
                    cmd += ["-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(base_40k)]
                    subprocess.run(cmd, check=True)

                worker = self._get_rvc_worker()
                worker.infer(
                    {
                        "pitch": params["pitch"],
                        "index_rate": params["index_rate"],
                        "volume_envelope": params["volume_envelope"],
                        "protect": params["protect"],
                        "f0_method": "rmvpe",
                        "input_path": str(base_40k),
                        "output_path": str(raw_rvc),
                        "pth_path": params["pth_path"],
                        "index_path": params["index_path"],
                        "embedder_model": params["embedder"],
                    }
                )

            apply_clarity_eq(raw_rvc, tmp_eq, eq_preset=params["eq_preset"])
            elapsed = time.perf_counter() - t0
            metrics = analyze_wav_metrics(tmp_eq)
            rubric = evaluate_rubric(metrics, profile=req.preset)
            wav_bytes = tmp_eq.read_bytes()
            os.replace(tmp_eq, cached_path)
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


def create_tts_app(backend: Optional[str] = None, preset_path: Path = PRESET_FILE, cache_dir: Path = CACHE_DIR) -> FastAPI:
    active_backend = backend or os.getenv("TTS_BACKEND", TTS_BACKEND)
    engine = VieNeuRvcEngine(cache_dir=cache_dir)
    app = FastAPI(title="Waifu TTS Worker (RTX 5050)", version="0.3.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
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

    @app.get("/health")
    def health():
        gpu_info: dict[str, Any] = {"cuda": False, "device": "cpu"}
        try:
            import torch  # type: ignore

            if torch.cuda.is_available():
                gpu_info = {
                    "cuda": True,
                    "device": torch.cuda.get_device_name(0),
                    "capability": list(torch.cuda.get_device_capability(0)),
                }
        except ImportError:
            pass
        preset = load_preset(preset_path)
        cache_count = len(list(cache_dir.glob("*.wav"))) if cache_dir.is_dir() else 0
        return {
            "status": "ok",
            "backend": active_backend,
            "preset": asdict(preset),
            "preset_sig": preset_fingerprint(preset),
            "models": list_available_models(),
            "cache_clips": cache_count,
            "gpu": gpu_info,
        }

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
        get_base_voice(req.base_voice)
        new_preset = VoiceTuningPreset(
            model_name=req.model_name or "anna_yanami_v2_spinv2",
            epoch=req.epoch,
            base_voice=req.base_voice,
            pitch=req.pitch,
            protect=req.protect,
            index_rate=req.index_rate,
            volume_envelope=req.volume_envelope,
            eq_preset=req.eq_preset,
        )
        save_preset_file(new_preset, preset_path)
        return {"ok": True, "preset": asdict(new_preset)}

    @app.post("/tts", dependencies=[Depends(verify_optional_bearer)])
    def synthesize(req: TtsRequest):
        if active_backend == "stub":
            return {
                "ok": True,
                "backend": "stub",
                "preset": req.preset,
                "normalized_text": normalize_tts_text(req.text),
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
