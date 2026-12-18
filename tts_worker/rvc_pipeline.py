"""Shared base-TTS (VieNeu + Edge-TTS) and Applio RVC v2 pipeline helpers."""

from __future__ import annotations

from dataclasses import asdict, dataclass
import json
import os
from pathlib import Path
import re
import subprocess
from threading import Lock
from typing import Any


REPO_TTS_DIR = Path(__file__).resolve().parent
VIENEU_PY = REPO_TTS_DIR / ".venv" / "Scripts" / "python.exe"
APPLIO_DIR = REPO_TTS_DIR / "applio"
APPLIO_PY = APPLIO_DIR / ".venv" / "Scripts" / "python.exe"
APPLIO_LOGS_DIR = APPLIO_DIR / "logs"

RESULT_PREFIX = "__RVC_RESULT__"


@dataclass(frozen=True)
class BaseVoiceSpec:
    slug: str
    engine: str  # "vieneu" | "edge_tts"
    voice_id: str
    tempo: float
    label: str


BASE_VOICES: dict[str, BaseVoiceSpec] = {
    "myduyen": BaseVoiceSpec("myduyen", "vieneu", "Mỹ Duyên", 1.0, "VieNeu Mỹ Duyên (1.0x)"),
    "trucly_slow88": BaseVoiceSpec("trucly_slow88", "vieneu", "Trúc Ly", 0.88, "VieNeu Trúc Ly (0.88x)"),
    "doantrang": BaseVoiceSpec("doantrang", "vieneu", "Đoan Trang", 1.0, "VieNeu Đoan Trang (1.0x)"),
    "edge_hoaimy": BaseVoiceSpec("edge_hoaimy", "edge_tts", "vi-VN-HoaiMyNeural", 1.0, "Edge-TTS Hoài My (Online)"),
}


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
import json, os, sys
sys.path.insert(0, os.getcwd())
import core

for raw_line in sys.stdin:
    line = raw_line.strip()
    if not line:
        continue
    if line == "__QUIT__":
        break
    try:
        req = json.loads(line)
        core.run_infer_script(
            pitch=int(req.get("pitch", 0)),
            index_rate=float(req.get("index_rate", 0.45)),
            volume_envelope=float(req.get("volume_envelope", 0.35)),
            protect=float(req.get("protect", 0.30)),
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
        )
        print("__RVC_RESULT__" + json.dumps({"ok": True, "output_path": req["output_path"]}), flush=True)
    except Exception as exc:
        print("__RVC_RESULT__" + json.dumps({"ok": False, "error": str(exc)}), flush=True)
"""


class RvcPersistentWorker:
    """Long-lived Applio subprocess over stdio JSON-lines so PyTorch loads once."""

    def __init__(
        self,
        applio_py: Path = APPLIO_PY,
        applio_dir: Path = APPLIO_DIR,
        force_cpu: bool = False,
    ) -> None:
        self.applio_py = applio_py
        self.applio_dir = applio_dir
        self.force_cpu = force_cpu
        self._proc: subprocess.Popen[str] | None = None
        self._lock = Lock()

    def _ensure_started(self) -> subprocess.Popen[str]:
        if self._proc is not None and self._proc.poll() is None:
            return self._proc
        env = os.environ.copy()
        if self.force_cpu:
            env["CUDA_VISIBLE_DEVICES"] = "-1"
        self._proc = subprocess.Popen(
            [str(self.applio_py), "-u", "-c", _WORKER_SERVER_SCRIPT],
            cwd=str(self.applio_dir),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        return self._proc

    def infer(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            proc = self._ensure_started()
            assert proc.stdin is not None and proc.stdout is not None
            proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n")
            proc.stdin.flush()
            while True:
                line = proc.stdout.readline()
                if line == "":
                    rc = proc.poll()
                    self._proc = None
                    raise RuntimeError(f"Applio RVC worker exited unexpectedly (code={rc})")
                stripped = line.strip()
                if stripped.startswith(RESULT_PREFIX):
                    res = json.loads(stripped[len(RESULT_PREFIX) :])
                    if not res.get("ok"):
                        raise RuntimeError(res.get("error") or "Unknown Applio worker error")
                    return res

    def close(self) -> None:
        with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                try:
                    if self._proc.stdin:
                        self._proc.stdin.write("__QUIT__\n")
                        self._proc.stdin.flush()
                    self._proc.wait(timeout=3)
                except Exception:
                    self._proc.kill()
            self._proc = None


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
