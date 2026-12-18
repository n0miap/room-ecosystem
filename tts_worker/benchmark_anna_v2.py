"""A/B benchmark for trained Anna Yanami v2 checkpoints across VieNeu-TTS base voices."""

import argparse
from pathlib import Path
import re
import subprocess
import sys


REPO_TTS_DIR = Path(__file__).resolve().parent
VIENEU_PY = REPO_TTS_DIR / ".venv" / "Scripts" / "python.exe"
APPLIO_DIR = REPO_TTS_DIR / "applio"
APPLIO_PY = APPLIO_DIR / ".venv" / "Scripts" / "python.exe"

BASE_VOICES = [
    ("trucly_slow88", "Trúc Ly", 0.88),
    ("doantrang", "Đoan Trang", 1.0),
    ("myduyen", "Mỹ Duyên", 1.0),
]

TEST_LINES = [
    ("butler", "Chủ nhân về phòng rồi à, để em bật đèn ấm lên cho thoải mái nhé."),
    ("playful", "Này, đừng có thức khuya quá nữa đó, mai lại than mệt cho xem!"),
]


def discover_checkpoints(model_dir: Path, target_epochs: list[int]) -> list[tuple[int, Path]]:
    """Find saved weight .pth checkpoints matching target epoch numbers."""
    found: dict[int, Path] = {}
    for pth in sorted(model_dir.glob("*.pth")):
        name = pth.name
        if name.startswith("G_") or name.startswith("D_") or name.startswith("f0"):
            continue
        m = re.search(r"_(\d+)e_\d+s\.pth$", name)
        if m:
            ep = int(m.group(1))
            if ep in target_epochs:
                found[ep] = pth
    if not found:
        # Fallback: include any exported generator weight pth if naming differs
        for pth in sorted(model_dir.glob("*.pth")):
            if not pth.name.startswith(("G_", "D_", "f0")):
                found[0] = pth
                break
    return sorted(found.items(), key=lambda kv: kv[0])


def find_index_file(model_dir: Path) -> Path | None:
    """Locate trained FAISS index file in Applio logs directory."""
    indexes = [p for p in sorted(model_dir.glob("*.index")) if "added_" not in p.name or p.stat().st_size > 0]
    for p in indexes:
        if not p.name.startswith("trained_"):
            return p
    return indexes[0] if indexes else None


def synth_vieneu_base(out_base_dir: Path) -> dict[tuple[str, str], Path]:
    """Generate clean Vietnamese base WAVs via VieNeu-TTS + optional ffmpeg tempo."""
    out_base_dir.mkdir(parents=True, exist_ok=True)
    helper_code = r"""
import json, sys
from pathlib import Path
from vieneu import Vieneu

out_dir = Path(sys.argv[1])
jobs = json.loads(sys.argv[2])
tts = Vieneu()
for job in jobs:
    wav = tts.infer(text=job["text"], voice=job["voice"], temperature=0.7)
    tts.save(wav, str(out_dir / job["raw_name"]))
"""
    jobs = []
    paths: dict[tuple[str, str], Path] = {}
    for v_slug, v_name, tempo in BASE_VOICES:
        for l_slug, text in TEST_LINES:
            raw_name = f"base_{v_slug}_{l_slug}_raw.wav"
            final_path = out_base_dir / f"base_{v_slug}_{l_slug}.wav"
            paths[(v_slug, l_slug)] = final_path
            if not final_path.exists():
                jobs.append({"voice": v_name, "text": text, "raw_name": raw_name, "tempo": tempo, "final": str(final_path)})

    if jobs:
        import json
        subprocess.run([str(VIENEU_PY), "-c", helper_code, str(out_base_dir), json.dumps(jobs, ensure_ascii=False)], check=True)
        for job in jobs:
            raw_path = out_base_dir / job["raw_name"]
            final_path = Path(job["final"])
            tempo = float(job["tempo"])
            cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(raw_path)]
            if abs(tempo - 1.0) > 1e-3:
                cmd += ["-af", f"atempo={tempo:.3f}"]
            cmd += ["-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(final_path)]
            subprocess.run(cmd, check=True)
            raw_path.unlink(missing_ok=True)
    return paths


def run_benchmark(models: list[str], epochs: list[int], pitch: int, index_rate: float, protect: float) -> None:
    out_root = REPO_TTS_DIR / "outputs" / "ab_v2"
    base_dir = out_root / "base"
    base_paths = synth_vieneu_base(base_dir)

    for model_name in models:
        model_dir = APPLIO_DIR / "logs" / model_name
        if not model_dir.is_dir():
            print(f"[SKIP] Missing model logs dir: {model_dir}")
            continue
        ckpts = discover_checkpoints(model_dir, epochs)
        idx_file = find_index_file(model_dir)
        if not ckpts or not idx_file:
            print(f"[SKIP] {model_name}: missing checkpoints ({len(ckpts)}) or index ({idx_file})")
            continue
        embedder = "spin-v2" if "spinv2" in model_name else "contentvec"

        for ep, pth in ckpts:
            ep_dir = out_root / f"{model_name}_e{ep}"
            ep_dir.mkdir(parents=True, exist_ok=True)
            for (v_slug, l_slug), src_wav in base_paths.items():
                dst_wav = ep_dir / f"{v_slug}_{l_slug}.wav"
                if dst_wav.exists():
                    continue
                cmd = [
                    str(APPLIO_PY),
                    "core.py",
                    "infer",
                    "--pitch", str(pitch),
                    "--index-rate", f"{index_rate:.2f}",
                    "--volume-envelope", "1.0",
                    "--protect", f"{protect:.2f}",
                    "--f0-method", "rmvpe",
                    "--input-path", str(src_wav),
                    "--output-path", str(dst_wav),
                    "--pth-path", str(pth),
                    "--index-path", str(idx_file),
                    "--export-format", "WAV",
                    "--embedder-model", embedder,
                ]
                print(f"[INFER] {model_name} e{ep} <- {v_slug}/{l_slug}")
                subprocess.run(cmd, cwd=str(APPLIO_DIR), check=True)

    print(f"Benchmark outputs ready in: {out_root}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark Anna v2 checkpoints across VieNeu base voices.")
    parser.add_argument("--models", nargs="+", default=["anna_yanami_v2_cv", "anna_yanami_v2_spinv2"])
    parser.add_argument("--epochs", nargs="+", type=int, default=[200, 250, 300, 350, 400])
    parser.add_argument("--pitch", type=int, default=2)
    parser.add_argument("--index-rate", type=float, default=0.15)
    parser.add_argument("--protect", type=float, default=0.45)
    args = parser.parse_args()
    run_benchmark(args.models, args.epochs, args.pitch, args.index_rate, args.protect)
    return 0


if __name__ == "__main__":
    sys.exit(main())
