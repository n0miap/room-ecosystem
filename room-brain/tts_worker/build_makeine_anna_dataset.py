"""Build a clean 48kHz mono solo Anna Yanami dataset from Makeine Blu-ray MKVs."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import gc
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
from typing import Any

import librosa
import numpy as np
from scipy.signal import resample_poly
import soundfile as sf

TTS_WORKER_DIR = Path(__file__).resolve().parent
if str(TTS_WORKER_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_WORKER_DIR))

from makeine_ass_parser import (  # noqa: E402
    parse_ass_solo_anna,
    select_audio_stream,
    select_subtitle_stream,
)


DEFAULT_SOURCE_DIR = r"C:\Users\nomiap\Videos\[GCD] Make Heroine ga Oosugiru (BD x264 1080p FLAC)"
SAMPLE_RATE = 48000
SILENCE_GAP_SEC = 1.0
VOCAL_MODEL = "model_bs_roformer_ep_317_sdr_12.9755.ckpt"
DEREVERB_MODEL = "dereverb_mel_band_roformer_anvuew_sdr_19.1729.ckpt"
SPEAKER_MODEL_ID = "microsoft/wavlm-base-plus-sv"
IGNORE_EXTS = {".crdownload", ".part", ".tmp", ".download"}
CACHE_VERSION = 3


def episode_slug_from_name(filename: str) -> str:
    """Create sortable ASCII slug like ep01 from Vietnamese/English episode filenames."""
    stem = Path(filename).stem
    for pat in (
        r"(?:Tập|Tap|Ep|Episode)\s*0*(\d+)",
        r"S\d+E0*(\d+)",
        r"(?:^|[\s._\-\[])0*(\d{1,2})(?=[\s._\-\])v]|$)",
    ):
        m = re.search(pat, stem, re.IGNORECASE)
        if m:
            return f"ep{int(m.group(1)):02d}"
    clean = re.sub(r"[^a-zA-Z0-9]+", "_", stem).strip("_").lower() or "episode"
    digest = hashlib.sha1(filename.encode("utf-8")).hexdigest()[:8]
    return f"{clean[:24]}_{digest}"


def check_mkv_ready(mkv_path: Path, stability_wait_s: float = 1.5) -> tuple[bool, str, dict[str, Any] | None]:
    """Verify MKV is not actively downloading and has complete stream + duration metadata."""
    if not mkv_path.is_file() or mkv_path.suffix.lower() != ".mkv":
        return False, "not_mkv", None

    try:
        st1 = mkv_path.stat()
        if st1.st_size < 100 * 1024 * 1024:
            return False, f"file_too_small ({st1.st_size} B)", None
        time.sleep(stability_wait_s)
        st2 = mkv_path.stat()
        if st2.st_size != st1.st_size or st2.st_mtime_ns != st1.st_mtime_ns:
            return False, "actively_downloading_size_changing", None
    except OSError as exc:
        return False, f"stat_error: {exc}", None

    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_format",
        "-show_streams",
        "-of", "json",
        str(mkv_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        return False, f"ffprobe_failed ({proc.returncode})", None

    try:
        info = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        return False, f"ffprobe_invalid_json: {exc}", None

    dur_raw = (info.get("format") or {}).get("duration")
    try:
        duration_s = float(dur_raw)
    except (TypeError, ValueError):
        return False, f"missing_duration ({dur_raw!r})", None

    if duration_s < 1200.0:
        return False, f"incomplete_duration ({duration_s:.1f}s < 1200s)", None

    return True, "ok", {
        "duration_s": duration_s,
        "size": st2.st_size,
        "mtime_ns": st2.st_mtime_ns,
        "streams": info.get("streams") or [],
    }


def extract_ass_stream_text(mkv_path: Path, stream_index: int) -> str:
    """Extract an ASS subtitle stream to UTF-8 text using ffmpeg pipe."""
    cmd = [
        "ffmpeg",
        "-v", "error",
        "-i", str(mkv_path),
        "-map", f"0:{stream_index}",
        "-f", "ass",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        return ""
    return proc.stdout


def _match_stem_path(paths: list[str], preferred_tokens: tuple[str, ...]) -> Path | None:
    for p_str in paths:
        name_l = Path(p_str).name.lower()
        if any(tok in name_l for tok in preferred_tokens):
            return Path(p_str)
    return None


def _run_separator_pass(
    input_wav: Path,
    sep_out_dir: Path,
    model_dir: Path,
    model_filename: str,
) -> list[Path]:
    """Run one audio-separator pass on GPU and release VRAM cleanly afterward."""
    import torch
    from audio_separator.separator import Separator

    sep_out_dir.mkdir(parents=True, exist_ok=True)
    model_dir.mkdir(parents=True, exist_ok=True)

    sep = Separator(
        output_dir=str(sep_out_dir),
        model_file_dir=str(model_dir),
        output_format="WAV",
        sample_rate=SAMPLE_RATE,
        normalization_threshold=0.98,
    )
    sep.load_model(model_filename=model_filename)
    raw_outs = sep.separate(str(input_wav))
    resolved: list[Path] = []
    for item in raw_outs:
        p = Path(item)
        if not p.is_absolute():
            p = sep_out_dir / p
        resolved.append(p)

    del sep
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return resolved


def _read_mono_48k(path: Path) -> np.ndarray:
    audio, sr = sf.read(str(path), dtype="float32", always_2d=True)
    mono = audio.mean(axis=1)
    if sr != SAMPLE_RATE:
        mono = librosa.resample(mono, orig_sr=sr, target_sr=SAMPLE_RATE)
    return np.asarray(mono, dtype=np.float32)


def process_episode(
    mkv_path: Path,
    probe_meta: dict[str, Any],
    work_dir: Path,
    model_dir: Path,
    force: bool = False,
) -> dict[str, Any]:
    """Extract solo Anna lines for one episode, separate vocal+dereverb, slice & score clips."""
    ep_slug = episode_slug_from_name(mkv_path.name)
    ep_dir = work_dir / "episodes" / ep_slug
    clips_dir = ep_dir / "clips"
    done_json = ep_dir / "episode_done.json"

    if not force and done_json.is_file():
        try:
            cached = json.loads(done_json.read_text(encoding="utf-8"))
            if (
                cached.get("cache_version") == CACHE_VERSION
                and cached.get("source_size") == probe_meta["size"]
                and cached.get("source_mtime_ns") == probe_meta["mtime_ns"]
                and all(Path(c["clip_path"]).is_file() for c in cached.get("clips", []))
            ):
                print(f"[CACHE] {ep_slug}: reusing {len(cached['clips'])} clips from cache")
                return cached
        except (OSError, json.JSONDecodeError, KeyError):
            pass

    ep_dir.mkdir(parents=True, exist_ok=True)
    if clips_dir.exists():
        shutil.rmtree(clips_dir)
    clips_dir.mkdir(parents=True, exist_ok=True)

    streams = probe_meta["streams"]
    audio_stream = select_audio_stream(streams)
    if audio_stream is None:
        raise RuntimeError(f"{ep_slug}: no suitable Japanese FLAC audio stream found")

    ass_texts: dict[int, str] = {}
    for st in streams:
        if st.get("codec_type") == "subtitle" and st.get("codec_name") == "ass":
            idx = int(st["index"])
            ass_texts[idx] = extract_ass_stream_text(mkv_path, idx)

    sub_stream, segments, ass_stats = select_subtitle_stream(
        streams, ass_texts, episode_duration=probe_meta["duration_s"]
    )
    if sub_stream is None or not segments:
        raise RuntimeError(f"{ep_slug}: no ASS stream with solo Anna dialogue found")

    audio_idx = int(audio_stream["index"])
    sub_idx = int(sub_stream["index"])
    print(
        f"[EP {ep_slug}] audio=0:{audio_idx} sub=0:{sub_idx} | "
        f"raw_anna={ass_stats.get('raw_anna_lines', 0)} overlap_drop={ass_stats.get('dropped_overlap', 0)} "
        f"merged_solo={len(segments)}"
    )

    tmp_dir = ep_dir / "_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    ep_full_wav = tmp_dir / f"{ep_slug}_full.wav"
    ep_concat_wav = tmp_dir / f"{ep_slug}_concat.wav"

    clip_records: list[dict[str, Any]] = []
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", str(mkv_path),
                "-map", f"0:{audio_idx}",
                "-ar", str(SAMPLE_RATE),
                "-ac", "2",
                "-c:a", "pcm_f32le",
                str(ep_full_wav),
            ],
            check=True,
        )

        full_audio, sr = sf.read(str(ep_full_wav), dtype="float32", always_2d=True)
        if sr != SAMPLE_RATE:
            raise RuntimeError(f"Expected {SAMPLE_RATE}Hz WAV, got {sr}")

        gap_samples = int(SILENCE_GAP_SEC * SAMPLE_RATE)
        zero_gap = np.zeros((gap_samples, full_audio.shape[1]), dtype=np.float32)

        concat_chunks: list[np.ndarray] = [zero_gap]
        cursor = gap_samples
        seg_offsets: list[tuple[dict[str, Any], int, int, float]] = []

        total_len = full_audio.shape[0]
        for seg in segments:
            s0 = max(0, min(total_len, int(round(seg["start_s"] * SAMPLE_RATE))))
            s1 = max(s0, min(total_len, int(round(seg["end_s"] * SAMPLE_RATE))))
            if s1 <= s0:
                continue
            chunk = full_audio[s0:s1]
            # Measure source clipping before BS-Roformer peak normalization (0.98)
            raw_clipped_ratio = float(np.mean(np.abs(chunk) >= 0.992))
            concat_chunks.append(chunk)
            seg_offsets.append((seg, cursor, cursor + chunk.shape[0], raw_clipped_ratio))
            cursor += chunk.shape[0]
            concat_chunks.append(zero_gap)
            cursor += gap_samples

        concat_audio = np.concatenate(concat_chunks, axis=0)
        sf.write(str(ep_concat_wav), concat_audio, SAMPLE_RATE, subtype="PCM_24")
        del full_audio, concat_chunks, concat_audio
        ep_full_wav.unlink(missing_ok=True)

        # Pass 1: BS-Roformer vocal / instrumental separation
        p1_dir = tmp_dir / "pass1"
        p1_outs = _run_separator_pass(ep_concat_wav, p1_dir, model_dir, VOCAL_MODEL)
        ep_concat_wav.unlink(missing_ok=True)

        vocals_wav = _match_stem_path([str(p) for p in p1_outs], ("(vocals)", "_vocals", "vocals"))
        inst_wav = _match_stem_path([str(p) for p in p1_outs], ("(instrumental)", "_instrumental", "instrumental"))
        if vocals_wav is None or not vocals_wav.is_file():
            raise RuntimeError(f"{ep_slug}: BS-Roformer did not emit Vocals stem: {p1_outs}")
        if inst_wav is None or not inst_wav.is_file():
            raise RuntimeError(f"{ep_slug}: BS-Roformer did not emit Instrumental stem: {p1_outs}")

        # Pass 2: MelBand Roformer De-Reverb on isolated vocals
        p2_dir = tmp_dir / "pass2"
        p2_outs = _run_separator_pass(vocals_wav, p2_dir, model_dir, DEREVERB_MODEL)
        dereverb_wav = _match_stem_path([str(p) for p in p2_outs], ("(noreverb)", "noreverb", "no reverb", "(dry)"))
        if dereverb_wav is None or not dereverb_wav.is_file():
            raise RuntimeError(f"{ep_slug}: De-Reverb did not emit noreverb stem: {p2_outs}")

        vocal_mono = _read_mono_48k(dereverb_wav)
        inst_mono = _read_mono_48k(inst_wav)
        max_avail = min(len(vocal_mono), len(inst_mono))

        pad_trim_samples = int(0.08 * SAMPLE_RATE)
        target_peak = 10.0 ** (-1.5 / 20.0)

        for idx, (seg, start_smp, end_smp, raw_clipped_ratio) in enumerate(seg_offsets, start=1):
            s0 = min(start_smp, max_avail)
            s1 = min(end_smp, max_avail)
            if s1 <= s0:
                continue

            v_seg = vocal_mono[s0:s1]
            r_seg = inst_mono[s0:s1]

            peak = float(np.max(np.abs(v_seg))) if len(v_seg) else 0.0
            if peak <= 1e-4:
                continue

            _, trim_idx = librosa.effects.trim(v_seg, top_db=34, frame_length=2048, hop_length=512)
            t0 = max(0, int(trim_idx[0]) - pad_trim_samples)
            t1 = min(len(v_seg), int(trim_idx[1]) + pad_trim_samples)
            if t1 <= t0:
                continue

            v_active = v_seg[t0:t1]
            r_active = r_seg[t0:t1]

            v_rms = float(np.sqrt(np.mean(v_active ** 2)) + 1e-12)
            r_rms = float(np.sqrt(np.mean(r_active ** 2)) + 1e-12)
            vocal_rms_dbfs = 20.0 * float(np.log10(v_rms))
            residual_rms_dbfs = 20.0 * float(np.log10(r_rms))
            snr_db = 20.0 * float(np.log10(v_rms / (r_rms + 1e-9)))
            post_clipped_ratio = float(np.mean(np.abs(v_active) >= 0.992))
            clipped_ratio = max(raw_clipped_ratio, post_clipped_ratio)

            active_dur_s = len(v_active) / float(SAMPLE_RATE)
            raw_dur_s = max(1e-6, len(v_seg) / float(SAMPLE_RATE))
            active_ratio = active_dur_s / raw_dur_s

            active_peak = float(np.max(np.abs(v_active)))
            if active_peak <= 1e-4:
                continue
            norm_wav = np.clip(v_active * (target_peak / active_peak), -1.0, 1.0)

            clip_name = f"{ep_slug}_seg{idx:04d}.wav"
            clip_path = clips_dir / clip_name
            sf.write(str(clip_path), norm_wav, SAMPLE_RATE, subtype="PCM_16")

            clip_records.append(
                {
                    "episode": ep_slug,
                    "clip_name": clip_name,
                    "clip_path": str(clip_path),
                    "start_s": seg["start_s"],
                    "end_s": seg["end_s"],
                    "text": seg["text"],
                    "active_dur_s": round(active_dur_s, 3),
                    "active_ratio": round(active_ratio, 3),
                    "vocal_rms_dbfs": round(vocal_rms_dbfs, 2),
                    "residual_rms_dbfs": round(residual_rms_dbfs, 2),
                    "snr_db": round(snr_db, 2),
                    "clipped_ratio": round(clipped_ratio, 5),
                }
            )
    finally:
        if tmp_dir.exists():
            shutil.rmtree(tmp_dir, ignore_errors=True)

    result = {
        "cache_version": CACHE_VERSION,
        "episode": ep_slug,
        "source_file": mkv_path.name,
        "source_size": probe_meta["size"],
        "source_mtime_ns": probe_meta["mtime_ns"],
        "duration_s": round(probe_meta["duration_s"], 2),
        "audio_stream_index": audio_idx,
        "sub_stream_index": sub_idx,
        "ass_stats": ass_stats,
        "clips": clip_records,
    }
    done_json.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def _extract_speaker_embeddings(clip_paths: list[Path]) -> np.ndarray:
    """Extract L2-normalized WavLM speaker embeddings (N x D) on GPU/CPU."""
    import torch
    from transformers import AutoFeatureExtractor, AutoModelForAudioXVector

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"[SV] Loading {SPEAKER_MODEL_ID} on {device}...")
    feat_extractor = AutoFeatureExtractor.from_pretrained(SPEAKER_MODEL_ID)
    model = AutoModelForAudioXVector.from_pretrained(SPEAKER_MODEL_ID).to(device)
    model.eval()

    embeddings: list[np.ndarray] = []
    batch_audio: list[np.ndarray] = []
    batch_size = 16

    def flush_batch() -> None:
        if not batch_audio:
            return
        inputs = feat_extractor(
            batch_audio,
            sampling_rate=16000,
            padding=True,
            return_tensors="pt",
        )
        inputs = {k: v.to(device) for k, v in inputs.items()}
        with torch.no_grad():
            out = model(**inputs).embeddings
            out = torch.nn.functional.normalize(out, dim=-1)
        embeddings.extend(out.detach().cpu().numpy())
        batch_audio.clear()

    for path in clip_paths:
        wav, sr = sf.read(str(path), dtype="float32")
        if wav.ndim > 1:
            wav = wav.mean(axis=1)
        if sr == 48000:
            wav_16k = resample_poly(wav, 1, 3).astype(np.float32)
        else:
            wav_16k = librosa.resample(wav, orig_sr=sr, target_sr=16000).astype(np.float32)
        batch_audio.append(wav_16k)
        if len(batch_audio) >= batch_size:
            flush_batch()
    flush_batch()

    del model
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return np.vstack(embeddings)


def finalize_dataset(
    episode_results: list[dict[str, Any]],
    skipped_files: list[dict[str, str]],
    work_dir: Path,
    out_dir: Path,
    skip_speaker_filter: bool = False,
) -> dict[str, Any]:
    """Filter clips across all episodes, export clean WAVs, and write dataset_report.json."""
    rejection_counts: dict[str, int] = {
        "ass_non_dialogue": 0,
        "ass_overlap": 0,
        "ass_short_or_long": 0,
        "short_or_long": 0,
        "low_active_ratio": 0,
        "whisper": 0,
        "low_snr": 0,
        "clipped": 0,
        "speaker_outlier": 0,
    }

    total_raw_anna_lines = 0
    acoustic_passed: list[dict[str, Any]] = []

    for ep_res in episode_results:
        ass_st = ep_res.get("ass_stats", {})
        total_raw_anna_lines += int(ass_st.get("raw_anna_lines", 0))
        rejection_counts["ass_non_dialogue"] += int(ass_st.get("dropped_non_dialogue", 0))
        rejection_counts["ass_overlap"] += int(ass_st.get("dropped_overlap", 0))
        rejection_counts["ass_short_or_long"] += int(ass_st.get("dropped_short_or_long", 0))

        for rec in ep_res.get("clips", []):
            dur = float(rec["active_dur_s"])
            if dur < 1.2 or dur > 11.5:
                rejection_counts["short_or_long"] += 1
                continue
            if float(rec["active_ratio"]) < 0.45:
                rejection_counts["low_active_ratio"] += 1
                continue
            if float(rec["vocal_rms_dbfs"]) < -40.0:
                rejection_counts["whisper"] += 1
                continue
            if float(rec["snr_db"]) < 1.5:
                rejection_counts["low_snr"] += 1
                continue
            if float(rec["clipped_ratio"]) > 0.003:
                rejection_counts["clipped"] += 1
                continue
            acoustic_passed.append(dict(rec))

    cosine_stats: dict[str, Any] = {}
    accepted: list[dict[str, Any]] = []
    rejected_outliers: list[dict[str, Any]] = []

    if acoustic_passed and not skip_speaker_filter:
        embs = _extract_speaker_embeddings([Path(r["clip_path"]) for r in acoustic_passed])
        anchor_idx = [
            i for i, r in enumerate(acoustic_passed)
            if float(r["snr_db"]) >= 6.0 and 2.0 <= float(r["active_dur_s"]) <= 6.5
        ]
        if len(anchor_idx) < 10:
            anchor_idx = list(range(len(acoustic_passed)))

        centroid = np.median(embs[anchor_idx], axis=0)
        norm = float(np.linalg.norm(centroid))
        if norm > 0:
            centroid = centroid / norm
        sims = embs @ centroid

        med_sim = float(np.median(sims))
        mad_raw = float(np.median(np.abs(sims - med_sim)))
        mad_sigma = 1.4826 * mad_raw
        threshold = max(0.72, med_sim - 2.2 * mad_sigma)

        cosine_stats = {
            "anchor_count": len(anchor_idx),
            "median": round(med_sim, 4),
            "mad_raw": round(mad_raw, 4),
            "mad_sigma": round(mad_sigma, 4),
            "threshold": round(threshold, 4),
            "percentiles": {
                f"p{p}": round(float(np.percentile(sims, p)), 4)
                for p in (5, 10, 25, 50, 75, 90)
            },
        }

        for rec, sim in zip(acoustic_passed, sims):
            rec["speaker_cos_sim"] = round(float(sim), 4)
            if float(sim) < threshold:
                rejection_counts["speaker_outlier"] += 1
                rejected_outliers.append(rec)
            else:
                accepted.append(rec)
    else:
        for rec in acoustic_passed:
            rec["speaker_cos_sim"] = None
            accepted.append(rec)

    out_dir.mkdir(parents=True, exist_ok=True)
    exported_records: list[dict[str, Any]] = []
    if accepted:
        for old_wav in out_dir.glob("*.wav"):
            old_wav.unlink()
        for rec in sorted(accepted, key=lambda r: r["clip_name"]):
            src = Path(rec["clip_path"])
            dst = out_dir / rec["clip_name"]
            shutil.copy2(src, dst)
            exported = dict(rec)
            exported["exported_path"] = str(dst)
            exported_records.append(exported)
    else:
        print(f"[WARN] Zero clips accepted; preserving any existing files in {out_dir}")

    total_clean_sec = sum(float(r["active_dur_s"]) for r in exported_records)

    spot_check: dict[str, list[dict[str, Any]]] = {
        "highest_similarity": [],
        "median_similarity": [],
        "borderline_accepted": [],
        "rejected_speaker_outliers": [],
    }
    if exported_records:
        ordered = sorted(
            exported_records,
            key=lambda r: (r["speaker_cos_sim"] if r["speaker_cos_sim"] is not None else 0.0),
        )
        mid = len(ordered) // 2
        half_lo = max(0, mid - 2)
        spot_check["highest_similarity"] = [
            {k: r[k] for k in ("clip_name", "exported_path", "active_dur_s", "snr_db", "speaker_cos_sim", "text")}
            for r in ordered[-4:][::-1]
        ]
        spot_check["median_similarity"] = [
            {k: r[k] for k in ("clip_name", "exported_path", "active_dur_s", "snr_db", "speaker_cos_sim", "text")}
            for r in ordered[half_lo : half_lo + 4]
        ]
        spot_check["borderline_accepted"] = [
            {k: r[k] for k in ("clip_name", "exported_path", "active_dur_s", "snr_db", "speaker_cos_sim", "text")}
            for r in ordered[:4]
        ]
    if rejected_outliers:
        top_rejected = sorted(
            rejected_outliers,
            key=lambda r: float(r["speaker_cos_sim"]),
            reverse=True,
        )[:5]
        spot_check["rejected_speaker_outliers"] = [
            {k: r[k] for k in ("clip_name", "clip_path", "active_dur_s", "snr_db", "speaker_cos_sim", "text")}
            for r in top_rejected
        ]

    report = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "episodes_processed": [
            {
                "episode": e["episode"],
                "source_file": e["source_file"],
                "raw_anna_lines": e["ass_stats"].get("raw_anna_lines", 0),
                "solo_merged": e["ass_stats"].get("solo_segments_merged", 0),
                "raw_clips_saved": len(e.get("clips", [])),
            }
            for e in episode_results
        ],
        "episodes_skipped_incomplete": skipped_files,
        "total_raw_anna_lines": total_raw_anna_lines,
        "acoustic_passed_clips": len(acoustic_passed),
        "total_clean_clips": len(exported_records),
        "total_clean_seconds": round(total_clean_sec, 2),
        "total_clean_minutes": round(total_clean_sec / 60.0, 2),
        "rejection_counts": rejection_counts,
        "cosine_stats": cosine_stats,
        "spot_check_samples": spot_check,
    }

    report_path = work_dir / "dataset_report.json"
    work_dir.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract and clean solo Anna Yanami dataset from Makeine MKVs.")
    parser.add_argument("--source-dir", default=DEFAULT_SOURCE_DIR)
    parser.add_argument("--work-dir", default=str(TTS_WORKER_DIR / "dataset_work"))
    parser.add_argument("--out-dir", default=str(TTS_WORKER_DIR / "datasets" / "anna_yanami_v2"))
    parser.add_argument("--model-dir", default=str(TTS_WORKER_DIR / "uvr_models"))
    parser.add_argument("--force-episode", default="")
    parser.add_argument("--cleanup-temp", action="store_true")
    parser.add_argument("--skip-speaker-filter", action="store_true")
    args = parser.parse_args()

    source_dir = Path(args.source_dir)
    work_dir = Path(args.work_dir)
    out_dir = Path(args.out_dir)
    model_dir = Path(args.model_dir)

    if not source_dir.is_dir():
        raise FileNotFoundError(f"Source folder does not exist: {source_dir}")

    all_files = sorted(source_dir.iterdir(), key=lambda p: p.name.lower())
    mkvs: list[Path] = []
    skipped: list[dict[str, str]] = []

    for entry in all_files:
        if entry.suffix.lower() in IGNORE_EXTS:
            skipped.append({"file": entry.name, "reason": "partial_download_ext"})
            continue
        if entry.is_file() and entry.suffix.lower() == ".mkv":
            mkvs.append(entry)

    mkvs.sort(key=lambda p: episode_slug_from_name(p.name))

    episode_results: list[dict[str, Any]] = []
    for mkv in mkvs:
        ready, reason, meta = check_mkv_ready(mkv)
        if not ready or meta is None:
            print(f"[SKIP] {mkv.name}: {reason}")
            skipped.append({"file": mkv.name, "reason": reason})
            continue

        ep_slug = episode_slug_from_name(mkv.name)
        force_ep = bool(args.force_episode and args.force_episode.lower() in {ep_slug.lower(), mkv.name.lower()})
        ep_res = process_episode(mkv, meta, work_dir, model_dir, force=force_ep)
        episode_results.append(ep_res)

    if not episode_results:
        print("[ERROR] No complete MKV episodes ready to process.")
        return 1

    report = finalize_dataset(
        episode_results=episode_results,
        skipped_files=skipped,
        work_dir=work_dir,
        out_dir=out_dir,
        skip_speaker_filter=args.skip_speaker_filter,
    )

    if args.cleanup_temp:
        ep_work_root = work_dir / "episodes"
        if ep_work_root.exists():
            shutil.rmtree(ep_work_root, ignore_errors=True)
            print(f"[CLEANUP] Removed intermediate episode files in {ep_work_root}")

    print(
        f"[DONE] Episodes={len(report['episodes_processed'])} Skipped={len(report['episodes_skipped_incomplete'])} | "
        f"Clean clips={report['total_clean_clips']} ({report['total_clean_minutes']:.2f} min)"
    )
    print(f"[REPORT] {work_dir / 'dataset_report.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
