"""Deterministic DSP pretest & text normalizer for Anna Yanami TTS/RVC outputs.

Provides:
- normalize_tts_text(): phonetic rewrite for loanwords/names + pacing cleanup
- analyze_wav_metrics(): fast numpy/wave spectral balance, F0 YIN contour, headroom & tail checks
- evaluate_rubric(): 4-pillar scoring + Hard-Fail gates + actionable retry recommendations
- apply_clarity_eq(): studio clarity ffmpeg EQ chain (anti-mud <250Hz + 2.6k/6k presence)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
from typing import Any
import wave

import numpy as np


EQ_PRESETS: dict[str, str] = {
    "raw": "",
    "warm": (
        "highpass=f=75,"
        "equalizer=f=220:t=q:w=1.1:g=-0.5,"
        "equalizer=f=2800:t=q:w=1.0:g=1.5,"
        "highshelf=f=7000:g=1.5"
    ),
    "balanced": (
        "highpass=f=85,"
        "equalizer=f=230:t=q:w=1.1:g=-1.5,"
        "equalizer=f=2600:t=q:w=1.0:g=2.5,"
        "highshelf=f=6500:g=2.0"
    ),
    "clear": (
        "highpass=f=120,"
        "equalizer=f=240:t=q:w=1.2:g=-3.0,"
        "equalizer=f=2600:t=q:w=1.0:g=3.5,"
        "highshelf=f=6000:g=2.5"
    ),
}
CLARITY_EQ_FILTER = EQ_PRESETS["balanced"]

DEFAULT_FOREIGN_PHONETIC_MAP: dict[str, str] = {
    "etou": "Ê tô",
    "ê-tô": "Ê tô",
    "nomiap": "Nô mi áp",
    "nô-mi-áp": "Nô mi áp",
    "esp32": "E S P ba hai",
    "wi-fi": "wai phai",
    "wifi": "wai phai",
    "ota": "Ô Tê A",
    "fft": "Ép Ép Tê",
    "mqtt": "Em Qiu Tê Tê",
    "pwm": "Pê Vê Em",
    "ai": "Ây Ai",
    "api": "Ây Pi Ai",
    "cpu": "Xê Pê U",
    "gpu": "Gờ Pê U",
}

_CONJUNCTION_PAUSE_RE = re.compile(r"\s+(nghe|nhé|nha|nhưng|nên|tại vì|bởi vì)\s+", re.IGNORECASE)


def normalize_tts_text(text: str, extra_map: dict[str, str] | None = None) -> str:
    """Normalize loanwords, hyphens, and sentence pacing for clear Vietnamese TTS."""
    cleaned = re.sub(r"\s+", " ", text.strip())
    if not cleaned:
        return ""

    mapping = {k.lower(): v for k, v in DEFAULT_FOREIGN_PHONETIC_MAP.items()}
    if extra_map:
        mapping.update({k.lower(): v for k, v in extra_map.items()})

    # Single-pass alternation (longest keys first) BEFORE stripping remaining hyphens
    # so hyphenated entries like "wi-fi" match and replacements like "Ây Pi Ai" are never re-expanded.
    if mapping:
        alts = "|".join(re.escape(k) for k in sorted(mapping.keys(), key=len, reverse=True))
        combined = re.compile(rf"(?<!\w)(?:{alts})(?!\w)", re.IGNORECASE)
        cleaned = combined.sub(lambda m: mapping[m.group(0).lower()], cleaned)

    # Replace remaining intra-word hyphens (e.g. "Kha-líp" -> "Kha líp") while preserving spaced dashes
    cleaned = re.sub(r"(?<=[^\W\d_])-(?=[^\W\d_])", " ", cleaned)

    # Insert comma pauses in long punctuation-free runs (>12 words) before soft clauses
    if len(cleaned.split()) > 12 and not any(p in cleaned for p in (",", ";", "!", "?")):
        cleaned = _CONJUNCTION_PAUSE_RE.sub(r" \1, ", cleaned, count=1)

    cleaned = re.sub(r"\s+([,.;!?])", r"\1", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if cleaned and cleaned[-1] not in ".!?":
        cleaned += "."
    return cleaned


def _read_wav_mono(path: Path) -> tuple[np.ndarray, int]:
    try:
        with wave.open(str(path), "rb") as wf:
            sr = wf.getframerate()
            n_ch = wf.getnchannels()
            sw = wf.getsampwidth()
            n_frames = wf.getnframes()
            raw = wf.readframes(n_frames)
        if sw == 2:
            arr = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
        elif sw == 4:
            arr = np.frombuffer(raw, dtype="<i4").astype(np.float32) / 2147483648.0
        elif sw == 1:
            arr = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
        else:
            raise ValueError(f"Unsupported sample width: {sw}")
        if n_ch > 1:
            arr = arr.reshape(-1, n_ch).mean(axis=1)
        return arr, int(sr)
    except (wave.Error, ValueError):
        import soundfile as sf  # fallback for IEEE float / 24-bit WAVs

        arr, sr = sf.read(str(path), dtype="float32", always_2d=False)
        if getattr(arr, "ndim", 1) > 1:
            arr = arr.mean(axis=1)
        return np.asarray(arr, dtype=np.float32), int(sr)


def _estimate_f0_yin_numpy(
    y: np.ndarray,
    sr: int,
    fmin: float = 85.0,
    fmax: float = 580.0,
    frame_s: float = 0.04,
    hop_s: float = 0.015,
) -> tuple[np.ndarray, np.ndarray]:
    """Fast pure-numpy YIN CMNDF pitch estimator returning (f0_hz, frame_rms)."""
    frame_len = max(int(sr * frame_s), 512)
    hop_len = max(int(sr * hop_s), 128)
    if len(y) < frame_len:
        pad = np.zeros(frame_len, dtype=np.float32)
        pad[: len(y)] = y
        y = pad

    tau_min = max(2, int(sr / fmax))
    tau_max = min(frame_len // 2, int(sr / fmin))
    if tau_max <= tau_min + 2:
        return np.array([], dtype=np.float32), np.array([], dtype=np.float32)

    n_frames = 1 + max(0, (len(y) - frame_len) // hop_len)
    f0_list: list[float] = []
    rms_list: list[float] = []

    for idx in range(n_frames):
        start = idx * hop_len
        frame = y[start : start + frame_len]
        frame = frame - float(np.mean(frame))
        rms = float(np.sqrt(np.mean(frame * frame)))
        rms_list.append(rms)

        # Cumulative difference function on sub-window W = frame_len // 2
        w = frame_len // 2
        # FFT-based squared difference function: d(tau) = E1 + E2 - 2*xcorr(tau)
        n_fft = 1 << int(np.ceil(np.log2(frame_len + 1)))
        f_a = np.fft.rfft(frame[:w], n=n_fft)
        f_b = np.fft.rfft(frame, n=n_fft)
        xcorr = np.fft.irfft(f_b * np.conj(f_a), n=n_fft)[: tau_max + 1]
        sq = frame * frame
        csum = np.concatenate(([0.0], np.cumsum(sq)))
        e1 = float(csum[w])
        taus = np.arange(tau_max + 1)
        e2 = csum[taus + w] - csum[taus]
        d = np.maximum(0.0, e1 + e2 - 2.0 * xcorr)

        cmndf = np.ones_like(d)
        run_sum = np.cumsum(d[1:])
        valid = np.arange(1, tau_max + 1)
        nonzero = run_sum > 1e-12
        cmndf[1:][nonzero] = d[1:][nonzero] * valid[nonzero] / run_sum[nonzero]

        sub = cmndf[tau_min:tau_max]
        best_rel = int(np.argmin(sub))
        tau = tau_min + best_rel
        # Follow local valley if threshold < 0.25 exists earlier
        under = np.where(sub < 0.15)[0]
        if under.size > 0:
            t0 = int(under[0])
            while t0 + 1 < len(sub) and sub[t0 + 1] < sub[t0]:
                t0 += 1
            tau = tau_min + t0

        if cmndf[tau] < 0.45:
            f0_list.append(float(sr) / float(tau))
        else:
            f0_list.append(0.0)

    return np.asarray(f0_list, dtype=np.float32), np.asarray(rms_list, dtype=np.float32)


def analyze_wav_metrics(wav_path: str | Path) -> dict[str, Any]:
    """Compute acoustic & spectral metrics needed for Anna Voice QA Rubric."""
    path = Path(wav_path)
    y, sr = _read_wav_mono(path)
    dur = float(len(y)) / float(sr) if sr > 0 else 0.0
    if len(y) == 0:
        return {
            "path": str(path),
            "sample_rate": sr,
            "duration_s": 0.0,
            "peak": 0.0,
            "rms": 0.0,
            "clipping_ratio": 0.0,
            "head_rms_20ms": 0.0,
            "tail_rms_25ms": 0.0,
            "tail_truncated": True,
            "band_sub300_pct": 0.0,
            "band_lowmid_pct": 0.0,
            "band_clarity_pct": 0.0,
            "band_air_pct": 0.0,
            "spectral_centroid_hz": 0.0,
            "f0_median_hz": 0.0,
            "f0_p10_hz": 0.0,
            "f0_p90_hz": 0.0,
            "f0_span_hz": 0.0,
            "voiced_frames": 0,
        }

    abs_y = np.abs(y)
    peak = float(np.max(abs_y))
    rms = float(np.sqrt(np.mean(y * y)))
    clip_ratio = float(np.mean(abs_y >= 0.995))

    n_20ms = max(1, int(0.020 * sr))
    n_25ms = max(1, int(0.025 * sr))
    head_rms = float(np.sqrt(np.mean(y[:n_20ms] ** 2)))
    tail_rms = float(np.sqrt(np.mean(y[-n_25ms:] ** 2)))

    f0_arr, frame_rms = _estimate_f0_yin_numpy(y, sr)
    active_thr = max(float(np.percentile(frame_rms, 75)) * 0.25 if frame_rms.size else 0.0, 0.005)
    active_frames = frame_rms[frame_rms > active_thr]
    median_active_rms = float(np.median(active_frames)) if active_frames.size else rms

    # An un-faded cut mid-phoneme leaves > 30% of active energy right at the last 25ms
    tail_truncated = bool(dur >= 0.4 and median_active_rms > 0.01 and tail_rms > median_active_rms * 0.30)

    # Full-clip spectral energy bands
    freqs = np.fft.rfftfreq(len(y), 1.0 / sr)
    spec = np.abs(np.fft.rfft(y)) ** 2
    total = float(np.sum(spec)) + 1e-12

    def band_pct(lo: float, hi: float) -> float:
        mask = (freqs >= lo) & (freqs < hi)
        return round(100.0 * float(np.sum(spec[mask])) / total, 2)

    nyq = sr / 2.0
    centroid_mask = freqs >= 50.0
    spec_sum_c = float(np.sum(spec[centroid_mask])) + 1e-12
    centroid_hz = float(np.sum(freqs[centroid_mask] * spec[centroid_mask]) / spec_sum_c)

    voiced_mask = (frame_rms > active_thr) & (f0_arr >= 90.0) & (f0_arr <= 560.0)
    vf0 = f0_arr[voiced_mask]
    if vf0.size >= 3:
        f0_med = float(np.median(vf0))
        f0_p10 = float(np.percentile(vf0, 10))
        f0_p90 = float(np.percentile(vf0, 90))
        f0_span = max(0.0, f0_p90 - f0_p10)
    else:
        f0_med = f0_p10 = f0_p90 = f0_span = 0.0

    return {
        "path": str(path),
        "sample_rate": int(sr),
        "duration_s": round(dur, 3),
        "peak": round(peak, 4),
        "rms": round(rms, 4),
        "clipping_ratio": round(clip_ratio, 5),
        "head_rms_20ms": round(head_rms, 4),
        "tail_rms_25ms": round(tail_rms, 4),
        "tail_truncated": tail_truncated,
        "band_sub300_pct": band_pct(20.0, 300.0),
        "band_lowmid_pct": band_pct(300.0, 1000.0),
        "band_clarity_pct": band_pct(1000.0, 4000.0),
        "band_air_pct": band_pct(4000.0, min(16000.0, nyq)),
        "spectral_centroid_hz": round(centroid_hz, 1),
        "f0_median_hz": round(f0_med, 1),
        "f0_p10_hz": round(f0_p10, 1),
        "f0_p90_hz": round(f0_p90, 1),
        "f0_span_hz": round(f0_span, 1),
        "voiced_frames": int(vf0.size),
    }


def evaluate_rubric(metrics: dict[str, Any], profile: str = "playful") -> dict[str, Any]:
    """Score WAV metrics against the 4-pillar Anna Yanami QA Rubric + Hard-Fail gates."""
    hard_fails: list[str] = []
    warnings: list[str] = []
    recs: list[str] = []

    dur = float(metrics.get("duration_s", 0.0))
    rms = float(metrics.get("rms", 0.0))
    peak = float(metrics.get("peak", 0.0))
    clip = float(metrics.get("clipping_ratio", 0.0))
    sub300 = float(metrics.get("band_sub300_pct", 0.0))
    clarity = float(metrics.get("band_clarity_pct", 0.0))
    air = float(metrics.get("band_air_pct", 0.0))
    f0_med = float(metrics.get("f0_median_hz", 0.0))
    f0_span = float(metrics.get("f0_span_hz", 0.0))
    tail_cut = bool(metrics.get("tail_truncated", False))

    voiced_frames = int(metrics.get("voiced_frames", 0))

    if dur < 0.4 or rms < 0.015:
        hard_fails.append("EMPTY_OR_SILENT")
        recs.append("Kiểm tra TTS đầu ra bị rỗng hoặc quá nhỏ.")
    elif voiced_frames < 3 or f0_med <= 0.0:
        hard_fails.append("UNVOICED_OR_NO_SPEECH")
        recs.append("Không phát hiện giọng nói hữu thanh (nhiễu/tiếng thở). Kiểm tra lại TTS hoặc đổi giọng nền.")
    if peak >= 0.99 or clip > 0.002:
        hard_fails.append("CLIPPING")
        recs.append("Giảm volume-envelope hoặc normalize đỉnh xuống <= -1.5 dBFS.")
    if tail_cut:
        hard_fails.append("TAIL_TRUNCATED")
        recs.append("Thêm dấu câu cuối câu hoặc pad silence + fade-out cuối 50ms để hết cụt đuôi.")
    if sub300 > 26.0:
        hard_fails.append("TOO_MUDDY")
        recs.append(f"Năng lượng trầm ù <300Hz quá cao ({sub300:.1f}% > 26%). Chuyển EQ sang 'balanced'/'clear' (không tăng index_rate vì dễ bẻ âm TV).")
    elif sub300 > 21.0:
        warnings.append(f"Hơi dày dải trầm (<300Hz={sub300:.1f}%, mục tiêu 11.5–21%).")
        recs.append("Khuyên chạy EQ 'balanced' để gọn nhẹ dải trầm.")
    elif 0.0 < f0_med < 290.0 and sub300 < 8.5:
        hard_fails.append("TOO_THIN")
        recs.append(
            f"Giọng bị mỏng dải trầm (<300Hz={sub300:.1f}% < 8.5%), dễ nghe cao giả/the thé. Đổi sang EQ 'warm' hoặc 'raw' và hạ pitch về 0/+1."
        )
    elif 0.0 < f0_med < 285.0 and sub300 < 11.5:
        warnings.append(f"Dải trầm hơi mỏng (<300Hz={sub300:.1f}%, mục tiêu 11.5–21% để giữ độ ấm tiếng Việt).")

    if clarity < 12.0:
        hard_fails.append("LACKS_CLARITY")
        recs.append(f"Dải sáng 1k-4kHz quá thấp ({clarity:.1f}% < 12%). Dùng EQ 'balanced' hoặc kiểm tra model/index.")
    elif clarity < 20.0:
        warnings.append(f"Độ sáng 1k-4kHz còn hơi khiêm tốn ({clarity:.1f}%, mục tiêu >=20%).")

    if profile == "night":
        f0_lo, f0_hi, f0_hard_hi, f0_hard_lo = 235.0, 285.0, 305.0, 215.0
    else:
        f0_lo, f0_hi, f0_hard_hi, f0_hard_lo = 240.0, 305.0, 320.0, 220.0

    if f0_med > f0_hard_hi:
        hard_fails.append("PITCH_TOO_HIGH")
        recs.append(f"Cao độ trung bình {f0_med:.0f}Hz > {f0_hard_hi:.0f}Hz (dễ chói gắt). Hạ pitch -1 hoặc -2 nửa cung.")
    elif 0.0 < f0_med < f0_hard_lo:
        hard_fails.append("PITCH_TOO_LOW")
        recs.append(f"Cao độ trung bình {f0_med:.0f}Hz < {f0_hard_lo:.0f}Hz (trầm quá mức Anna). Tăng pitch +1 nửa cung.")

    if 0.0 < f0_span < 65.0:
        hard_fails.append("MONOTONE")
        recs.append(f"Ngữ điệu phẳng ({f0_span:.0f}Hz < 65Hz). Đổi giọng nền tự nhiên hơn (Edge-TTS Hoài My / VieNeu Mỹ Duyên) hoặc điều chỉnh.")

    # 1. Pronunciation & Pacing DSP Proxy (30 pts; AI listening completes subjective check)
    p1 = 30
    if dur < 0.8:
        p1 -= 8
    if tail_cut:
        p1 -= 15
    if float(metrics.get("head_rms_20ms", 0.0)) > max(rms * 1.5, 0.2):
        p1 -= 5
    p1 = max(0, p1)

    # 2. Clarity & Tonal Balance (30 pts)
    p2 = 30
    if sub300 > 21.0:
        p2 -= min(18, int(round((sub300 - 21.0) * 1.4)))
    elif 0.0 < f0_med < 285.0 and sub300 < 11.5:
        p2 -= min(15, int(round((11.5 - sub300) * 1.8)))
    if clarity < 20.0:
        p2 -= min(15, int(round((20.0 - clarity) * 1.0)))
    if air < 2.0:
        p2 -= min(5, int(round((2.0 - air) * 2.5)))
    p2 = max(0, p2)

    # 3. Cleanliness & Headroom (20 pts)
    p3 = 20
    if peak >= 0.99 or clip > 0.002:
        p3 -= 12
    elif peak > 0.94 or peak < 0.30:
        p3 -= 4
    if rms < 0.04 or rms > 0.25:
        p3 -= 5
    if tail_cut:
        p3 -= 8
    p3 = max(0, p3)

    # 4. Anna Likeness & Expressiveness (20 pts)
    p4 = 20
    if f0_med <= 0.0:
        p4 = 0
    else:
        if f0_med < f0_lo:
            p4 -= min(12, int(round((f0_lo - f0_med) * 0.3)))
        elif f0_med > f0_hi:
            p4 -= min(12, int(round((f0_med - f0_hi) * 0.35)))
        if f0_span < 95.0:
            p4 -= min(10, int(round((95.0 - f0_span) * 0.25)))
    p4 = max(0, p4)

    dsp_score = p1 + p2 + p3 + p4
    dsp_status = "PASS" if (not hard_fails and dsp_score >= 78) else "FAIL"

    return {
        "dsp_status": dsp_status,
        "dsp_score": dsp_score,
        "pillars": {
            "pronunciation_pacing_proxy_30": p1,
            "clarity_tonal_balance_30": p2,
            "cleanliness_headroom_20": p3,
            "anna_likeness_pitch_20": p4,
        },
        "hard_fails": hard_fails,
        "warnings": warnings,
        "recommendations": recs,
    }


def apply_clarity_eq(
    src_wav: str | Path,
    dst_wav: str | Path,
    pad_tail_ms: int = 80,
    eq_preset: str = "balanced",
) -> Path:
    """Apply preset studio EQ (or raw headroom limit) + tail padding via ffmpeg."""
    if eq_preset not in EQ_PRESETS:
        raise ValueError(f"Unsupported eq_preset: {eq_preset}. Choose from {sorted(EQ_PRESETS)}")
    src = Path(src_wav)
    dst = Path(dst_wav)
    dst.parent.mkdir(parents=True, exist_ok=True)
    chain = EQ_PRESETS[eq_preset]
    tail = f"alimiter=limit=0.89:attack=2:release=50:level=false,apad=pad_dur={pad_tail_ms}ms"
    af = f"{chain},{tail}" if chain else tail
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", af, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(dst)]
    subprocess.run(cmd, check=True)
    return dst


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Anna Yanami Voice QA DSP Pretest & Normalizer")
    parser.add_argument("wavs", nargs="*", help="WAV file paths to analyze against the rubric")
    parser.add_argument("--profile", choices=["playful", "butler", "night"], default="playful")
    parser.add_argument("--normalize", type=str, default=None, help="Normalize text for Vietnamese TTS")
    parser.add_argument("--apply-eq", type=str, default=None, help="Apply studio EQ to first WAV and save to target path")
    parser.add_argument("--eq-preset", choices=list(EQ_PRESETS.keys()), default="balanced")
    parser.add_argument("--json", action="store_true", help="Emit structured JSON output")
    args = parser.parse_args(argv)

    if args.normalize is not None:
        norm = normalize_tts_text(args.normalize)
        if args.json:
            print(json.dumps({"raw": args.normalize, "normalized": norm}, ensure_ascii=False))
        else:
            print(norm)
        if not args.wavs:
            return 0

    if args.apply_eq and args.wavs:
        out_path = apply_clarity_eq(args.wavs[0], args.apply_eq, eq_preset=args.eq_preset)
        if not args.json:
            print(f"EQ written -> {out_path}")
        args.wavs = [str(out_path)]

    reports = []
    any_fail = False
    for wav in args.wavs:
        metrics = analyze_wav_metrics(wav)
        rubric = evaluate_rubric(metrics, profile=args.profile)
        reports.append({"metrics": metrics, "rubric": rubric})
        if rubric["dsp_status"] != "PASS":
            any_fail = True

    if args.json:
        print(json.dumps(reports, ensure_ascii=False, indent=2))
    else:
        for rep in reports:
            m = rep["metrics"]
            r = rep["rubric"]
            print(
                f"[{r['dsp_status']} {r['dsp_score']}/100] {Path(m['path']).name} | "
                f"dur={m['duration_s']}s F0={m['f0_median_hz']}Hz (span {m['f0_span_hz']}Hz) | "
                f"<300={m['band_sub300_pct']}% 1k-4k={m['band_clarity_pct']}% 4k-16k={m['band_air_pct']}% | "
                f"peak={m['peak']} tail_cut={m['tail_truncated']}"
            )
            if r["hard_fails"]:
                print("  HARD FAILS:", ", ".join(r["hard_fails"]))
            for w in r["warnings"]:
                print("  WARN:", w)
            for rec in r["recommendations"]:
                print("  FIX:", rec)

    return 1 if any_fail else 0


if __name__ == "__main__":
    sys.exit(main())
