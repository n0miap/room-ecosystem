"""Shared base-TTS (VieNeu + Edge-TTS) and Applio RVC v2 pipeline helpers."""

from __future__ import annotations

from collections import deque
from dataclasses import asdict, dataclass
import json
import os
from pathlib import Path
import queue
import re
import subprocess
from threading import Lock, Thread
from typing import Any


REPO_TTS_DIR = Path(__file__).resolve().parent
VIENEU_PY = REPO_TTS_DIR / ".venv" / "Scripts" / "python.exe"
F5_PY = REPO_TTS_DIR / ".venv_f5" / "Scripts" / "python.exe"
APPLIO_DIR = REPO_TTS_DIR / "applio"
APPLIO_PY = APPLIO_DIR / ".venv" / "Scripts" / "python.exe"
APPLIO_LOGS_DIR = APPLIO_DIR / "logs"
ANNA_DATASET_DIR = REPO_TTS_DIR / "datasets" / "anna_yanami_v2"

RESULT_PREFIX = "__RVC_RESULT__"
F5_RESULT_PREFIX = "__F5_RESULT__"
F5_HF_REPO = "hynt/F5-TTS-Vietnamese-ViVoice"
F5_HF_CKPT = "model_last_6000h.pt"
F5_HF_VOCAB = "config_6000h.json"

# Pre-transcribed calm Anna Blu-ray refs so F5 skips slow Whisper startup.
F5_REF_META: dict[str, dict[str, str]] = {
    "ep12_seg0065.wav": {
        "ref_text": "初めての海外赴任でふなれなかれにもいろいろ教えてあげて.",
    },
    "ep11_seg0033.wav": {
        "ref_text": "こもりちゃんもぬくみずくんを悪者にするのは辛いんじゃないかな。",
    },
    "ep12_seg0023.wav": {
        "ref_text": "ぬくみずくん大人のデートってそういうことじゃないんだけど.",
    },
    "ep12_seg0066.wav": {
        "ref_text": "最初はただのルームメイトで彼もそんなんじゃないって言ってたんだけどいつの間にか付き合いだし.",
    },
}


@dataclass(frozen=True)
class BaseVoiceSpec:
    slug: str
    engine: str  # "vieneu" | "edge_tts"
    voice_id: str
    tempo: float
    label: str


BASE_VOICES: dict[str, BaseVoiceSpec] = {
    "f5_anna_calm": BaseVoiceSpec("f5_anna_calm", "f5_tts_vi", "ep12_seg0065.wav", 1.0, "F5-TTS-Vi Anna Calm (ep12_65 · khuyên dùng)"),
    "f5_anna_ep11_33": BaseVoiceSpec("f5_anna_ep11_33", "f5_tts_vi", "ep11_seg0033.wav", 1.0, "F5-TTS-Vi Anna Êm (ep11_33)"),
    "f5_anna_ep12_23": BaseVoiceSpec("f5_anna_ep12_23", "f5_tts_vi", "ep12_seg0023.wav", 1.0, "F5-TTS-Vi Anna Dịu (ep12_23)"),
    "f5_anna_ep12_66": BaseVoiceSpec("f5_anna_ep12_66", "f5_tts_vi", "ep12_seg0066.wav", 1.0, "F5-TTS-Vi Anna Tự nhiên (ep12_66)"),
    "myduyen": BaseVoiceSpec("myduyen", "vieneu", "Mỹ Duyên", 1.0, "VieNeu Mỹ Duyên (Nam · đọc truyện)"),
    "trucly": BaseVoiceSpec("trucly", "vieneu", "Trúc Ly", 1.0, "VieNeu Trúc Ly (Bắc · tự nhiên)"),
    "trucly_slow88": BaseVoiceSpec("trucly_slow88", "vieneu", "Trúc Ly", 0.88, "VieNeu Trúc Ly (0.88x chậm)"),
    "doantrang": BaseVoiceSpec("doantrang", "vieneu", "Đoan Trang", 1.0, "VieNeu Đoan Trang (Bắc · tự nhiên)"),
    "ngochuyen": BaseVoiceSpec("ngochuyen", "vieneu", "Ngọc Huyền", 1.0, "VieNeu Ngọc Huyền (Bắc · tự nhiên)"),
    "ngoclinh": BaseVoiceSpec("ngoclinh", "vieneu", "Ngọc Linh", 1.0, "VieNeu Ngọc Linh (Bắc · kể chuyện)"),
    "quynhanh": BaseVoiceSpec("quynhanh", "vieneu", "Quỳnh Anh", 1.0, "VieNeu Quỳnh Anh (Bắc · đọc truyện)"),
    "maianh": BaseVoiceSpec("maianh", "vieneu", "Mai Anh", 1.0, "VieNeu Mai Anh (Bắc · tin tức)"),
    "ngoctran": BaseVoiceSpec("ngoctran", "vieneu", "Ngọc Trân", 1.0, "VieNeu Ngọc Trân (Trung · tự nhiên)"),
    "thuydung": BaseVoiceSpec("thuydung", "vieneu", "Thùy Dung", 1.0, "VieNeu Thùy Dung (Nam · tin tức)"),
    "thucdoan": BaseVoiceSpec("thucdoan", "vieneu", "Thục Đoan", 1.0, "VieNeu Thục Đoan (Nam · kể chuyện)"),
    "kimthanh": BaseVoiceSpec("kimthanh", "vieneu", "Kim Thanh", 1.0, "VieNeu Kim Thanh (Nam · đọc truyện)"),
    "edge_hoaimy": BaseVoiceSpec("edge_hoaimy", "edge_tts", "vi-VN-HoaiMyNeural", 1.0, "Edge-TTS Hoài My (Online · không ổn định)"),
    "edge_ja_nanami": BaseVoiceSpec("edge_ja_nanami", "edge_tts", "ja-JP-NanamiNeural", 1.0, "Edge-TTS Nanami (Tiếng Nhật · siêu giống Anna)"),
}


def clamp_atempo(tempo: float) -> float:
    return max(0.5, min(2.0, float(tempo)))


def get_base_voice(slug: str) -> BaseVoiceSpec:
    if slug not in BASE_VOICES:
        raise ValueError(f"Unsupported base_voice '{slug}'. Choices: {sorted(BASE_VOICES)}")
    return BASE_VOICES[slug]


def discover_checkpoints(model_dir: Path, target_epochs: list[int] | None = None) -> list[tuple[int, Path]]:
    """Find saved generator weight .pth checkpoints sorted by epoch number."""
    found: dict[int, Path] = {}
    if not model_dir.is_dir():
        return []
    for pth in sorted(model_dir.glob("*.pth")):
        name = pth.name
        if name.startswith(("G_", "D_", "f0")):
            continue
        match = re.search(r"_(\d+)e_\d+s\.pth$", name)
        if match:
            ep = int(match.group(1))
            if target_epochs is None or ep in target_epochs:
                found[ep] = pth
    if not found and target_epochs is None:
        for pth in sorted(model_dir.glob("*.pth")):
            if not pth.name.startswith(("G_", "D_", "f0")):
                found[0] = pth
                break
    return sorted(found.items(), key=lambda kv: kv[0])


def find_index_file(model_dir: Path) -> Path | None:
    """Locate trained FAISS index file in an Applio model directory."""
    if not model_dir.is_dir():
        return None
    indexes = [p for p in sorted(model_dir.glob("*.index")) if p.stat().st_size > 0]
    for p in indexes:
        if not p.name.startswith("trained_"):
            return p
    return indexes[0] if indexes else None


def detect_embedder(model_dir: Path) -> str:
    """Read embedder_model from model_info.json, falling back to folder name heuristic."""
    info_path = model_dir / "model_info.json"
    if info_path.is_file():
        try:
            data = json.loads(info_path.read_text(encoding="utf-8"))
            emb = str(data.get("embedder_model") or "").strip()
            if emb:
                return emb
        except (OSError, json.JSONDecodeError):
            pass
    return "spin-v2" if "spinv2" in model_dir.name.lower() else "contentvec"


def list_available_models(logs_dir: Path = APPLIO_LOGS_DIR) -> list[dict[str, Any]]:
    """Discover trained RVC model folders, checkpoints, embedder, and .index files."""
    if not logs_dir.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for sub in sorted(logs_dir.iterdir()):
        if not sub.is_dir():
            continue
        ckpts = discover_checkpoints(sub, target_epochs=None)
        idx = find_index_file(sub)
        if not ckpts and idx is None and not (sub / "model_info.json").is_file():
            continue
        items.append(
            {
                "name": sub.name,
                "embedder": detect_embedder(sub),
                "epochs": [ep for ep, _ in ckpts],
                "has_index": idx is not None,
            }
        )
    return items


def resolve_model_artifacts(
    model_name: str,
    epoch: int | None = None,
    logs_dir: Path = APPLIO_LOGS_DIR,
) -> tuple[Path, Path | None, str, int]:
    """Resolve (.pth path, .index path or None, embedder_model, resolved_epoch) for a model."""
    model_dir = logs_dir / model_name
    if not model_dir.is_dir():
        raise FileNotFoundError(f"Model directory not found: {model_dir}")
    ckpts = discover_checkpoints(model_dir, target_epochs=None)
    if not ckpts:
        raise FileNotFoundError(f"No exported .pth checkpoints found yet in {model_dir}")
    if epoch is None:
        resolved_ep, pth_path = ckpts[-1]
    else:
        matched = [pair for pair in ckpts if pair[0] == epoch]
        if not matched:
            avail = [ep for ep, _ in ckpts]
            raise FileNotFoundError(f"Epoch {epoch} not found in {model_name}. Available: {avail}")
        resolved_ep, pth_path = matched[0]
    return pth_path, find_index_file(model_dir), detect_embedder(model_dir), resolved_ep


def _finalize_base_audio(raw_path: Path, dst_path: Path, tempo: float = 1.0) -> None:
    """Resample raw TTS audio (WAV or MP3) to 40kHz mono PCM16 WAV with optional tempo."""
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(raw_path)]
    if abs(tempo - 1.0) > 1e-3:
        cmd += ["-af", f"atempo={tempo:.3f}"]
    cmd += ["-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(dst_path)]
    subprocess.run(cmd, check=True)


def synth_vieneu_jobs(jobs: list[dict[str, Any]], python_exe: Path = VIENEU_PY) -> None:
    """Synthesize a batch of VieNeu offline base WAVs cleanly in one subprocess."""
    if not jobs:
        return
    helper_code = r"""
import json, sys
from pathlib import Path
from vieneu import Vieneu

jobs = json.loads(sys.argv[1])
tts = Vieneu()
for job in jobs:
    raw = Path(job["raw_path"])
    raw.parent.mkdir(parents=True, exist_ok=True)
    wav = tts.infer(text=job["text"], voice=job["voice_id"], temperature=float(job.get("temperature", 0.65)))
    tts.save(wav, str(raw))
"""
    subprocess.run([str(python_exe), "-c", helper_code, json.dumps(jobs, ensure_ascii=False)], check=True)
    for job in jobs:
        raw_path = Path(job["raw_path"])
        try:
            _finalize_base_audio(raw_path, Path(job["final_path"]), tempo=float(job.get("tempo", 1.0)))
        finally:
            raw_path.unlink(missing_ok=True)


def synth_edge_tts_jobs(jobs: list[dict[str, Any]], python_exe: Path = APPLIO_PY) -> list[str]:
    """Synthesize Edge-TTS base audio via applio venv; returns failed job IDs if offline."""
    if not jobs:
        return []
    helper_code = r"""
import asyncio, json, sys
from pathlib import Path
import edge_tts

async def run_all(jobs):
    failed = []
    for job in jobs:
        raw = Path(job["raw_path"])
        raw.parent.mkdir(parents=True, exist_ok=True)
        try:
            comm = edge_tts.Communicate(job["text"], job["voice_id"], rate=job.get("rate", "+0%"))
            await comm.save(str(raw))
        except Exception as exc:
            failed.append({"id": job.get("id", raw.name), "error": str(exc)})
    print("__EDGE_FAILED__" + json.dumps(failed, ensure_ascii=False))

asyncio.run(run_all(json.loads(sys.argv[1])))
"""
    proc = subprocess.run(
        [str(python_exe), "-c", helper_code, json.dumps(jobs, ensure_ascii=False)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    failed_ids: set[str] = set()
    for line in proc.stdout.splitlines():
        if line.startswith("__EDGE_FAILED__"):
            for item in json.loads(line[len("__EDGE_FAILED__") :]):
                failed_ids.add(str(item["id"]))
    for job in jobs:
        jid = str(job.get("id", Path(job["raw_path"]).name))
        raw_path = Path(job["raw_path"])
        if jid in failed_ids or not raw_path.is_file():
            raw_path.unlink(missing_ok=True)
            continue
        try:
            _finalize_base_audio(raw_path, Path(job["final_path"]), tempo=float(job.get("tempo", 1.0)))
        finally:
            raw_path.unlink(missing_ok=True)
    return sorted(failed_ids)


_WORKER_SERVER_SCRIPT = r"""
import base64, gc, json, math, os, sys, wave
import faiss
import numpy as np
from scipy import signal
import torch

sys.path.insert(0, os.getcwd())
import core
from rvc.infer.pipeline import AudioProcessor, ah, bh

_INDEX_CACHE = {"path": "", "mtime": 0.0, "index": None, "big_npy": None}
_RESIDENT_STATE = {"pth_path": ""}


def _ensure_resident_model(vc_inst, pth_path: str, emb: str) -> None:
    # Release previous checkpoint/embedder explicitly when switching so two stacks never stay resident
    # and a failed reload can never leave loaded_model_key stale with net_g=None.
    switched = False
    if _RESIDENT_STATE["pth_path"] and _RESIDENT_STATE["pth_path"] != pth_path:
        _INDEX_CACHE["path"] = ""
        _INDEX_CACHE["mtime"] = 0.0
        _INDEX_CACHE["index"] = None
        _INDEX_CACHE["big_npy"] = None
        for attr in ("net_g", "cpt", "vc", "tgt_sr", "n_spk", "loaded_model", "loaded_model_key", "model_path", "model_checksum"):
            if hasattr(vc_inst, attr):
                setattr(vc_inst, attr, None)
        if hasattr(vc_inst, "onnx_decoder"):
            vc_inst.onnx_decoder = False
        _RESIDENT_STATE["pth_path"] = ""
        switched = True
    if getattr(vc_inst, "hubert_model", None) is not None and emb != getattr(vc_inst, "last_embedder_model", None):
        vc_inst.hubert_model = None
        if hasattr(vc_inst, "last_embedder_model"):
            vc_inst.last_embedder_model = None
        switched = True
    if switched:
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    vc_inst.get_vc(pth_path, 0)
    _RESIDENT_STATE["pth_path"] = pth_path
    if not vc_inst.hubert_model or emb != vc_inst.last_embedder_model:
        vc_inst.load_hubert(emb, None)
        vc_inst.last_embedder_model = emb


def _get_cached_index(index_path: str):
    if not index_path or not os.path.exists(index_path):
        return None, None
    mtime = os.path.getmtime(index_path)
    if (
        _INDEX_CACHE["path"] == index_path
        and _INDEX_CACHE["mtime"] == mtime
        and _INDEX_CACHE["index"] is not None
    ):
        return _INDEX_CACHE["index"], _INDEX_CACHE["big_npy"]
    idx = faiss.read_index(index_path)
    big_npy = idx.reconstruct_n(0, idx.ntotal)
    _INDEX_CACHE["path"] = index_path
    _INDEX_CACHE["mtime"] = mtime
    _INDEX_CACHE["index"] = idx
    _INDEX_CACHE["big_npy"] = big_npy
    return idx, big_npy


def _handle_stream_pcm(req: dict):
    audio = np.frombuffer(base64.b64decode(req["pcm_b64"]), dtype=np.float32).copy()
    if audio.size == 0:
        raise ValueError("Empty PCM chunk")
    vc_inst = core.import_voice_converter()
    _ensure_resident_model(vc_inst, str(req["pth_path"]), str(req.get("embedder_model", "contentvec")))

    window = int(vc_inst.vc.window)
    rem = audio.shape[0] % window
    if rem != 0:
        audio = np.pad(audio, (window - rem, 0), mode="constant")

    audio = signal.filtfilt(bh, ah, audio).astype(np.float32, copy=False)
    audio_max = float(np.abs(audio).max()) / 0.95
    if audio_max > 1.0:
        audio = audio / audio_max

    req_pad = int(req.get("pad_samples_16k") or 1600)
    req_pad = max(800, min(3200, req_pad))
    pad_s = (req_pad // window) * window
    if pad_s < window:
        pad_s = window
    pad_tgt = (pad_s * int(vc_inst.tgt_sr)) // 16000
    audio_pad = np.pad(audio, (pad_s, pad_s), mode="reflect")
    p_len = audio_pad.shape[0] // window
    sid_t = torch.tensor(0, device=vc_inst.vc.device).unsqueeze(0).long()

    pitch_shift = int(req.get("pitch", 0))
    f0_method = str(req.get("f0_method", "rmvpe"))
    if vc_inst.use_f0:
        f0_in = audio_pad
        if f0_method == "fcpe":
            # Applio pipeline.get_f0 divides by quantile(|x|, 0.999); clip outliers so torchfcpe stays in [-1, 1].
            q = float(np.quantile(np.abs(audio_pad), 0.999))
            if q > 1e-6:
                f0_in = np.clip(audio_pad, -q, q).astype(np.float32, copy=False)
        pitch_q, pitchf = vc_inst.vc.get_f0(
            f0_in,
            p_len,
            f0_method,
            pitch_shift,
            False,
            1.0,
            False,
            155.0,
        )
        pitch_q = torch.tensor(pitch_q[:p_len], device=vc_inst.vc.device).unsqueeze(0).long()
        pitchf = torch.tensor(pitchf[:p_len], dtype=torch.float32, device=vc_inst.vc.device).unsqueeze(0)
    else:
        pitch_q, pitchf = None, None

    index_rate = float(req.get("index_rate", 0.35))
    index_path = str(req.get("index_path") or "")
    index, big_npy = _get_cached_index(index_path) if (index_rate > 0.0 and index_path) else (None, None)
    protect = float(req.get("protect", 0.15))

    audio_opt = vc_inst.vc.voice_conversion(
        vc_inst.hubert_model,
        vc_inst.net_g,
        sid_t,
        audio_pad,
        pitch_q,
        pitchf,
        index,
        big_npy,
        index_rate,
        vc_inst.version,
        protect,
    )[pad_tgt:-pad_tgt]

    volume_envelope = float(req.get("volume_envelope", 0.20))
    if volume_envelope < 0.99:
        audio_opt = AudioProcessor.change_rms(audio, 16000, audio_opt, int(vc_inst.tgt_sr), volume_envelope)

    out_max = float(np.abs(audio_opt).max()) / 0.99
    if out_max > 1.0:
        audio_opt = audio_opt / out_max

    keep_16k = int(req.get("keep_samples_16k") or audio.shape[0])
    keep_tgt = max(1, min(audio_opt.shape[0], int(round(keep_16k * (int(vc_inst.tgt_sr) / 16000.0)))))
    tail = np.ascontiguousarray(audio_opt[-keep_tgt:], dtype=np.float32)
    return {
        "ok": True,
        "sr": int(vc_inst.tgt_sr),
        "pcm_b64": base64.b64encode(tail.tobytes()).decode("ascii"),
    }


def _read_wav_16k_mono(input_path: str) -> np.ndarray:
    try:
        with wave.open(input_path, "rb") as wf:
            sr = wf.getframerate()
            n_ch = wf.getnchannels()
            sw = wf.getsampwidth()
            raw = wf.readframes(wf.getnframes())
        if sw == 2:
            audio = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
        elif sw == 4:
            audio = np.frombuffer(raw, dtype="<i4").astype(np.float32) / 2147483648.0
        else:
            raise ValueError(f"Unsupported sample width: {sw}")
        if n_ch > 1:
            audio = audio.reshape(-1, n_ch).mean(axis=1)
    except Exception:
        import soundfile as sf
        audio, sr = sf.read(input_path, dtype="float32", always_2d=False)
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
    audio = np.ascontiguousarray(audio, dtype=np.float32)
    if sr != 16000 and audio.size > 0:
        g = math.gcd(int(sr), 16000)
        audio = signal.resample_poly(audio, 16000 // g, int(sr) // g).astype(np.float32, copy=False)
    return audio


def _handle_infer_file(req: dict):
    # Resident GPU + RAM-cached FAISS file inference (skips Applio reload/cleanup_model overhead).
    import soundfile as sf

    audio = _read_wav_16k_mono(str(req["input_path"]))
    if audio.size == 0:
        raise ValueError("Empty input audio")
    vc_inst = core.import_voice_converter()
    _ensure_resident_model(vc_inst, str(req["pth_path"]), str(req.get("embedder_model", "contentvec")))

    window = int(vc_inst.vc.window)
    orig_16k = audio
    rem = audio.shape[0] % window
    if rem != 0:
        audio = np.pad(audio, (0, window - rem), mode="constant")

    audio = signal.filtfilt(bh, ah, audio).astype(np.float32, copy=False)
    audio_max = float(np.abs(audio).max()) / 0.95
    if audio_max > 1.0:
        audio = audio / audio_max

    pad_s = (1600 // window) * window
    if pad_s < window:
        pad_s = window
    tgt_sr = int(vc_inst.tgt_sr)
    pad_tgt = (pad_s * tgt_sr) // 16000
    audio_pad = np.pad(audio, (pad_s, pad_s), mode="reflect")
    p_len = audio_pad.shape[0] // window
    sid_t = torch.tensor(0, device=vc_inst.vc.device).unsqueeze(0).long()

    pitch_shift = int(req.get("pitch", 0))
    f0_method = str(req.get("f0_method", "rmvpe"))
    if vc_inst.use_f0:
        f0_in = audio_pad
        if f0_method == "fcpe":
            q = float(np.quantile(np.abs(audio_pad), 0.999))
            if q > 1e-6:
                f0_in = np.clip(audio_pad, -q, q).astype(np.float32, copy=False)
        pitch_q, pitchf = vc_inst.vc.get_f0(
            f0_in, p_len, f0_method, pitch_shift, False, 1.0, False, 155.0
        )
        pitch_q = torch.tensor(pitch_q[:p_len], device=vc_inst.vc.device).unsqueeze(0).long()
        pitchf = torch.tensor(pitchf[:p_len], dtype=torch.float32, device=vc_inst.vc.device).unsqueeze(0)
    else:
        pitch_q, pitchf = None, None

    index_rate = float(req.get("index_rate", 0.25))
    index_path = str(req.get("index_path") or "")
    index, big_npy = _get_cached_index(index_path) if (index_rate > 0.0 and index_path) else (None, None)
    protect = float(req.get("protect", 0.20))

    audio_opt = vc_inst.vc.voice_conversion(
        vc_inst.hubert_model,
        vc_inst.net_g,
        sid_t,
        audio_pad,
        pitch_q,
        pitchf,
        index,
        big_npy,
        index_rate,
        vc_inst.version,
        protect,
    )[pad_tgt:-pad_tgt]

    volume_envelope = float(req.get("volume_envelope", 0.25))
    if volume_envelope < 0.99:
        audio_opt = AudioProcessor.change_rms(orig_16k, 16000, audio_opt, tgt_sr, volume_envelope)

    out_max = float(np.abs(audio_opt).max()) / 0.99
    if out_max > 1.0:
        audio_opt = audio_opt / out_max

    sf.write(str(req["output_path"]), np.ascontiguousarray(audio_opt, dtype=np.float32), tgt_sr, subtype="PCM_16")
    return {"ok": True, "sr": tgt_sr, "resident": True}


for raw_line in sys.stdin:
    line = raw_line.strip()
    if not line:
        continue
    if line == "__QUIT__":
        break
    try:
        req = json.loads(line)
        if req.get("mode") == "stream_pcm":
            res = _handle_stream_pcm(req)
            print("__RVC_RESULT__" + json.dumps(res), flush=True)
            continue
        if (
            req.get("mode") == "infer_file"
            and not bool(req.get("formant_shifting", False))
            and not bool(req.get("f0_autotune", False))
            and not bool(req.get("proposed_pitch", False))
        ):
            res = _handle_infer_file(req)
            print("__RVC_RESULT__" + json.dumps(res), flush=True)
            continue
        core.run_infer_script(
            pitch=int(req.get("pitch", 0)),
            index_rate=float(req.get("index_rate", 0.20)),
            volume_envelope=float(req.get("volume_envelope", 0.25)),
            protect=float(req.get("protect", 0.25)),
            f0_method=str(req.get("f0_method", "rmvpe")),
            input_path=str(req["input_path"]),
            output_path=str(req["output_path"]),
            pth_path=str(req["pth_path"]),
            index_path=str(req.get("index_path") or ""),
            f0_autotune=bool(req.get("f0_autotune", False)),
            f0_autotune_strength=float(req.get("f0_autotune_strength", 1.0)),
            proposed_pitch=bool(req.get("proposed_pitch", False)),
            proposed_pitch_threshold=float(req.get("proposed_pitch_threshold", 155.0)),
            export_format="WAV",
            embedder_model=str(req.get("embedder_model", "contentvec")),
            embedder_model_custom=None,
            formant_shifting=bool(req.get("formant_shifting", False)),
            formant_qfrency=float(req.get("formant_qfrency", 1.0)),
            formant_timbre=float(req.get("formant_timbre", 1.0)),
        )
        print("__RVC_RESULT__" + json.dumps({"ok": True, "output_path": req["output_path"]}), flush=True)
    except Exception as exc:
        print("__RVC_RESULT__" + json.dumps({"ok": False, "error": str(exc)}), flush=True)
"""


_F5_WORKER_SCRIPT = r"""
import json, os, sys
import numpy as np
import soundfile as sf
import torch, torchaudio
from huggingface_hub import hf_hub_download

# Bypass missing Windows torchcodec DLL in torchaudio 2.11+
def _sf_load(uri, frame_offset=0, num_frames=-1, normalize=True, channels_first=True, format=None, buffer_size=4096, backend=None):
    data, sr = sf.read(str(uri), dtype="float32", always_2d=True)
    if frame_offset > 0:
        data = data[frame_offset:]
    if num_frames > 0:
        data = data[:num_frames]
    arr = np.ascontiguousarray(data.T if channels_first else data)
    return torch.from_numpy(arr), sr

def _sf_save(uri, src, sample_rate, channels_first=True, **kwargs):
    arr = src.detach().cpu().numpy()
    if arr.ndim == 2 and channels_first:
        arr = arr.T
    sf.write(str(uri), arr, int(sample_rate))

torchaudio.load = _sf_load
torchaudio.save = _sf_save

from f5_tts.api import F5TTS

repo = os.environ.get("F5_HF_REPO", "hynt/F5-TTS-Vietnamese-ViVoice")
ckpt_name = os.environ.get("F5_HF_CKPT", "model_last_6000h.pt")
vocab_name = os.environ.get("F5_HF_VOCAB", "config_6000h.json")
device = "cpu" if os.environ.get("CUDA_VISIBLE_DEVICES") == "-1" else ("cuda" if torch.cuda.is_available() else "cpu")

ckpt_path = hf_hub_download(repo_id=repo, filename=ckpt_name)
vocab_path = hf_hub_download(repo_id=repo, filename=vocab_name)
tts = F5TTS(model="F5TTS_Base", ckpt_file=ckpt_path, vocab_file=vocab_path, device=device)

for raw_line in sys.stdin:
    line = raw_line.strip()
    if not line:
        continue
    if line == "__QUIT__":
        break
    try:
        req = json.loads(line)
        wav, sr, _ = tts.infer(
            ref_file=str(req["ref_file"]),
            ref_text=str(req.get("ref_text") or ""),
            gen_text=str(req["text"]),
            file_wave=str(req["output_path"]),
            remove_silence=True,
            speed=float(req.get("speed", 1.0)),
        )
        print("__F5_RESULT__" + json.dumps({"ok": True, "output_path": req["output_path"], "sample_rate": int(sr)}), flush=True)
    except Exception as exc:
        print("__F5_RESULT__" + json.dumps({"ok": False, "error": str(exc)}), flush=True)
"""


class _JsonLinesSubprocessWorker:
    """Base stdio JSON-lines worker with rolling log capture, timeout, and clean shutdown."""

    def __init__(self, result_prefix: str, label: str, timeout_sec: float = 180.0) -> None:
        self._result_prefix = result_prefix
        self._label = label
        self._timeout_sec = timeout_sec
        self._proc: subprocess.Popen[str] | None = None
        self._stdout_q: queue.Queue[str | None] | None = None
        self._recent_logs: deque[str] = deque(maxlen=40)
        self._lock = Lock()

    def _spawn(self, cmd: list[str], cwd: Path | None = None, env: dict[str, str] | None = None) -> None:
        self._recent_logs.clear()
        proc = subprocess.Popen(
            cmd,
            cwd=str(cwd) if cwd else None,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        out_q: queue.Queue[str | None] = queue.Queue()

        def _reader() -> None:
            assert proc.stdout is not None
            try:
                for line in proc.stdout:
                    out_q.put(line)
            except Exception:
                pass
            finally:
                out_q.put(None)

        Thread(target=_reader, daemon=True).start()
        self._proc = proc
        self._stdout_q = out_q

    def _teardown_locked(self, graceful: bool = True) -> None:
        proc = self._proc
        self._proc = None
        self._stdout_q = None
        if proc is None:
            return
        try:
            if graceful and proc.poll() is None and proc.stdin is not None:
                proc.stdin.write("__QUIT__\n")
                proc.stdin.flush()
                proc.wait(timeout=3)
        except Exception:
            pass
        if proc.poll() is None:
            try:
                proc.kill()
                proc.wait(timeout=5)
            except Exception:
                pass
        for stream in (proc.stdin, proc.stdout):
            if stream is not None:
                try:
                    stream.close()
                except Exception:
                    pass

    def _send_and_wait(self, payload: dict[str, Any], ensure_fn) -> dict[str, Any]:
        with self._lock:
            ensure_fn()
            proc = self._proc
            out_q = self._stdout_q
            assert proc is not None and out_q is not None and proc.stdin is not None
            proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n")
            proc.stdin.flush()
            while True:
                try:
                    line = out_q.get(timeout=self._timeout_sec)
                except queue.Empty as exc:
                    tail = "\n".join(self._recent_logs)
                    self._teardown_locked(graceful=False)
                    raise RuntimeError(f"{self._label} timed out after {self._timeout_sec:.0f}s.\n{tail}") from exc
                if line is None:
                    rc = proc.poll()
                    tail = "\n".join(self._recent_logs)
                    self._teardown_locked(graceful=False)
                    raise RuntimeError(f"{self._label} exited unexpectedly (code={rc}).\n{tail}")
                stripped = line.strip()
                if stripped.startswith(self._result_prefix):
                    res = json.loads(stripped[len(self._result_prefix) :])
                    if not res.get("ok"):
                        raise RuntimeError(res.get("error") or f"Unknown {self._label} error")
                    return res
                if stripped:
                    self._recent_logs.append(stripped)

    def close(self) -> None:
        with self._lock:
            self._teardown_locked(graceful=True)


class F5TtsPersistentWorker(_JsonLinesSubprocessWorker):
    """Long-lived F5-TTS-Vietnamese 6000h subprocess in .venv_f5 over stdio JSON-lines."""

    def __init__(self, f5_py: Path = F5_PY, force_cpu: bool = False, timeout_sec: float = 180.0) -> None:
        super().__init__(F5_RESULT_PREFIX, "F5-TTS worker", timeout_sec=timeout_sec)
        self.f5_py = f5_py
        self.force_cpu = force_cpu

    def _ensure_started(self) -> None:
        if not self.f5_py.is_file():
            raise FileNotFoundError(f"F5-TTS-Vietnamese venv not found: {self.f5_py}")
        if self._proc is not None and self._proc.poll() is None:
            return
        env = os.environ.copy()
        env["F5_HF_REPO"] = F5_HF_REPO
        env["F5_HF_CKPT"] = F5_HF_CKPT
        env["F5_HF_VOCAB"] = F5_HF_VOCAB
        if self.force_cpu:
            env["CUDA_VISIBLE_DEVICES"] = "-1"
        self._spawn([str(self.f5_py), "-u", "-c", _F5_WORKER_SCRIPT], env=env)

    def infer(self, text: str, ref_filename: str, output_path: Path, speed: float = 1.0) -> dict[str, Any]:
        ref_path = ANNA_DATASET_DIR / ref_filename
        if not ref_path.is_file():
            raise FileNotFoundError(f"F5 reference Anna clip not found: {ref_path}")
        meta = F5_REF_META.get(ref_filename, {})
        payload = {
            "text": text,
            "ref_file": str(ref_path),
            "ref_text": meta.get("ref_text", ""),
            "output_path": str(output_path),
            "speed": max(0.65, min(1.40, float(speed))),
        }
        return self._send_and_wait(payload, self._ensure_started)


class RvcPersistentWorker(_JsonLinesSubprocessWorker):
    """Long-lived Applio subprocess over stdio JSON-lines so PyTorch loads once."""

    def __init__(
        self,
        applio_py: Path = APPLIO_PY,
        applio_dir: Path = APPLIO_DIR,
        force_cpu: bool = False,
        timeout_sec: float = 180.0,
    ) -> None:
        super().__init__(RESULT_PREFIX, "Applio RVC worker", timeout_sec=timeout_sec)
        self.applio_py = applio_py
        self.applio_dir = applio_dir
        self.force_cpu = force_cpu

    def _ensure_started(self) -> None:
        if self._proc is not None and self._proc.poll() is None:
            return
        env = os.environ.copy()
        if self.force_cpu:
            env["CUDA_VISIBLE_DEVICES"] = "-1"
        self._spawn([str(self.applio_py), "-u", "-c", _WORKER_SERVER_SCRIPT], cwd=self.applio_dir, env=env)

    def infer(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._send_and_wait(payload, self._ensure_started)

    def infer_stream_pcm(self, payload: dict[str, Any]) -> tuple[bytes, int]:
        import base64

        res = self._send_and_wait({**payload, "mode": "stream_pcm"}, self._ensure_started)
        return base64.b64decode(res["pcm_b64"]), int(res["sr"])


def run_rvc_batch(
    jobs: list[dict[str, Any]],
    force_cpu: bool = False,
    applio_py: Path = APPLIO_PY,
    applio_dir: Path = APPLIO_DIR,
) -> list[dict[str, Any]]:
    """Run multiple RVC inference jobs sequentially inside a single warm worker."""
    if not jobs:
        return []
    worker = RvcPersistentWorker(applio_py=applio_py, applio_dir=applio_dir, force_cpu=force_cpu)
    results: list[dict[str, Any]] = []
    try:
        for job in jobs:
            Path(job["output_path"]).parent.mkdir(parents=True, exist_ok=True)
            results.append(worker.infer(job))
    finally:
        worker.close()
    return results


def catalog_summary() -> dict[str, Any]:
    return {
        "base_voices": [asdict(v) for v in BASE_VOICES.values()],
        "models": list_available_models(),
    }
