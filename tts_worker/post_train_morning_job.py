"""Autonomous 2-stage selective brute-force morning suite for Anna Yanami (RTX 5050).

Runs once anna_yanami_v2_spinv2 finishes 400e + .index and GPU is idle:
  0A. Multi-temperature VieNeu raw bases (myduyen, kimthanh, doantrang, ngochuyen, trucly)
      with roughness scoring (>3kHz%, flatness, zcr) to pick the cleanest bases.
  0B. VieNeu Zero-Shot pure (NO RVC!) across 4 diverse clean Anna Blu-ray clips
      comparing speaker-emb-only (use_ref_codes=False) vs full ref_codes (True).
  1.  Wide selective GPU brute-force on 'butler' across BOTH spin-v2 and contentvec:
        - epochs: [100, 150, 200, 250, 300, 350, 400]
        - index_rate: [0.00, 0.15, 0.30, 0.45, 0.60]
        - protect: [0.05, 0.20, 0.33, 0.45]   (CORRECTED Applio: lower = more protection)
        - volume_envelope: [0.00, 0.20, 0.35, 0.55] (CORRECTED: lower = keep base breath)
        - f0_method: rmvpe vs fcpe
        - formant_shifting: off vs timbre 0.92 / 1.08
        - pitch: 0 vs +1
  2.  Expand Top 8 diverse spin-v2 + Top 6 diverse cv finalists onto ALL 3 lines
      (butler, playful, hard_vi) + EQ variants (warm, balanced, clear).
  3.  Optional isolated F5-TTS-Vietnamese probe (hynt/F5-TTS-Vietnamese-ViVoice)
      in .venv_f5 ONLY when C: has >50 GB free; logs & skips cleanly on any issue.
  4.  Writes outputs/ab_v2/morning_report.html with 1-click Copy Preset JSON buttons.
      NEVER auto-overwrites anna_preset.json.
"""

from __future__ import annotations

import datetime as dt
import html
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import traceback
import wave

import numpy as np

TTS_DIR = Path(__file__).resolve().parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

from rvc_pipeline import (  # noqa: E402
    BASE_VOICES,
    F5TtsPersistentWorker,
    resolve_model_artifacts,
    run_rvc_batch,
)
from voice_pretest import (  # noqa: E402
    _read_wav_mono,
    analyze_wav_metrics,
    apply_clarity_eq,
    evaluate_rubric,
    normalize_tts_text,
)

OUTPUTS_DIR = TTS_DIR / "outputs"
DATASET_DIR = TTS_DIR / "datasets" / "anna_yanami_v2"
REPORT_PATH = OUTPUTS_DIR / "ab_v2" / "morning_report.html"
DONE_PATH = OUTPUTS_DIR / "ot_morning_done.json"

LINES: dict[str, tuple[str, str]] = {
    "butler": (
        "Chủ nhân về phòng rồi à, để em bật đèn ấm lên cho thoải mái nhé.",
        "butler",
    ),
    "playful": (
        "Hello etou từ sam shelter nghe, Anna yêu nomiap lắm á, etou biết hong!",
        "playful",
    ),
    "hard_vi": (
        "Trời trở gió rồi, nhớ sửa Wi-Fi, kiểm tra đèn ngủ ở góc giường kẻo ngã nhé, đừng lười nữa đó!",
        "alert",
    ),
}


def log(msg: str) -> None:
    ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{ts}] {msg}", flush=True)


def wav_array(path: Path) -> tuple[int, np.ndarray]:
    x, sr = _read_wav_mono(path)
    return int(sr), x.astype(np.float32)


def wav_stats(path: Path) -> dict[str, float]:
    sr, x = wav_array(path)
    if x.size < 16:
        return {"dur": 0.0, "rms": 0.0, "pk": 0.0, "flatness": 1.0, "hf3k_pct": 100.0, "zcr": 1.0, "centroid": 0.0}
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)))) + 1e-12
    freqs = np.fft.rfftfreq(len(x), 1.0 / sr)
    psd = spec**2
    mask = freqs >= 120.0
    flat = float(np.exp(np.mean(np.log(psd[mask]))) / (np.mean(psd[mask]) + 1e-12))
    hf3k = float(100.0 * psd[freqs >= 3000.0].sum() / (psd.sum() + 1e-12))
    centroid = float((freqs * psd).sum() / (psd.sum() + 1e-12))
    zcr = float(np.mean(np.abs(np.diff(np.sign(x)))) / 2.0)
    return {
        "dur": round(len(x) / sr, 2),
        "rms": float(np.sqrt(np.mean(x**2))),
        "pk": float(np.max(np.abs(x))),
        "flatness": flat,
        "hf3k_pct": round(hf3k, 2),
        "zcr": round(zcr, 4),
        "centroid": round(centroid, 1),
    }


def rms_corr_proxy(src_wav: Path, out_wav: Path) -> float:
    """Measure how closely output envelope follows the clean VieNeu source (0..1)."""
    try:
        sr1, x1 = wav_array(src_wav)
        sr2, x2 = wav_array(out_wav)
        hop1, hop2 = max(1, sr1 // 50), max(1, sr2 // 50)
        e1 = np.array([np.sqrt(np.mean(x1[i : i + hop1] ** 2)) for i in range(0, len(x1) - hop1, hop1)])
        e2 = np.array([np.sqrt(np.mean(x2[i : i + hop2] ** 2)) for i in range(0, len(x2) - hop2, hop2)])
        if len(e1) < 5 or len(e2) < 5:
            return 0.0
        n = min(len(e1), len(e2))
        e1, e2 = e1[:n], e2[:n]
        if np.std(e1) < 1e-6 or np.std(e2) < 1e-6:
            return 0.0
        return round(float(np.corrcoef(e1, e2)[0, 1]), 3)
    except Exception:
        return 0.0


def pick_diverse_clean_refs(ds_dir: Path, count: int = 4) -> list[tuple[str, Path]]:
    """Select clean tonal Anna Blu-ray clips spanning calm/low, mid, and bright timbres."""
    if not ds_dir.is_dir():
        return []
    candidates: list[dict] = []
    for p in sorted(ds_dir.rglob("*.wav")):
        try:
            st = wav_stats(p)
        except Exception:
            continue
        if not (4.5 <= st["dur"] <= 7.5):
            continue
        if st["rms"] < 0.045 or st["pk"] >= 0.96 or st["flatness"] > 0.004:
            continue
        candidates.append({"path": p, **st})
    if not candidates:
        return []
    # Top 30 cleanest by spectral flatness, then spread by spectral centroid (warm -> mid -> bright)
    clean_pool = sorted(candidates, key=lambda c: c["flatness"])[:30]
    by_cent = sorted(clean_pool, key=lambda c: c["centroid"])
    picks: list[tuple[str, Path]] = []
    used: set[Path] = set()
    labels_idx = [
        ("cleanest", clean_pool[0]["path"]),
        ("warm_calm", by_cent[0]["path"]),
        ("mid_tone", by_cent[len(by_cent) // 2]["path"]),
        ("bright_lively", by_cent[-1]["path"]),
    ]
    for label, path in labels_idx:
        if path not in used:
            picks.append((label, path))
            used.add(path)
    for c in clean_pool:
        if len(picks) >= count:
            break
        if c["path"] not in used:
            picks.append((f"clean_{len(picks)+1}", c["path"]))
            used.add(c["path"])
    return picks[:count]


def rel_to_report(p: Path) -> str:
    try:
        return os.path.relpath(p, REPORT_PATH.parent).replace("\\", "/")
    except ValueError:
        return p.as_posix()


def score_and_eq(raw_wav: Path, dst_wav: Path, profile: str, eq_preset: str, src_wav: Path | None = None) -> dict:
    apply_clarity_eq(str(raw_wav), str(dst_wav), eq_preset=eq_preset)
    metrics = analyze_wav_metrics(str(dst_wav))
    rubric = evaluate_rubric(metrics, profile=profile)
    st = wav_stats(dst_wav)
    rcorr = rms_corr_proxy(src_wav, dst_wav) if src_wav else 0.0
    # Combined ranking helper (DSP filter + envelope preservation proxy - harsh HF grit)
    rank_key = float(rubric["dsp_score"]) + (rcorr * 10.0) - max(0.0, st["hf3k_pct"] - 6.0)
    return {
        "wav": str(dst_wav),
        "rel_wav": rel_to_report(dst_wav),
        "dsp_status": rubric["dsp_status"],
        "dsp_score": rubric["dsp_score"],
        "hard_fails": rubric["hard_fails"],
        "warnings": rubric["warnings"],
        "f0_median_hz": metrics.get("f0_median_hz"),
        "f0_span_hz": metrics.get("f0_span_hz"),
        "band_sub300_pct": metrics.get("band_sub300_pct"),
        "band_clarity_pct": metrics.get("band_clarity_pct"),
        "peak": metrics.get("peak"),
        "hf3k_pct": st["hf3k_pct"],
        "rms_corr": rcorr,
        "rank_score": round(rank_key, 2),
    }


def synth_stage0_bases_and_zeroshot(
    ref_clips: list[tuple[str, Path]],
) -> tuple[dict[tuple[str, str, float], Path], list[dict], list[tuple[str, float, str]], list[dict]]:
    from vieneu import Vieneu

    base_out = OUTPUTS_DIR / "ot_morning_bases"
    zs_out = OUTPUTS_DIR / "ot_vieneu_zeroshot"
    base_out.mkdir(parents=True, exist_ok=True)
    zs_out.mkdir(parents=True, exist_ok=True)

    log("Stage 0: Loading VieNeu model for multi-temp bases + Zero-Shot...")
    tts = Vieneu()

    def save_40k(wav_obj, tmp_path: Path, dst_path: Path) -> None:
        tts.save(wav_obj, str(tmp_path))
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(tmp_path), "-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(dst_path)],
            check=True,
        )
        tmp_path.unlink(missing_ok=True)

    base_map: dict[tuple[str, str, float], Path] = {}
    base_rows: list[dict] = []
    voice_temps = [
        ("myduyen", [0.35, 0.50, 0.65], 1, "clear"),
        ("kimthanh", [0.35, 0.50, 0.65], 1, "balanced"),
        ("doantrang", [0.35, 0.50, 0.65], 1, "balanced"),
        ("ngochuyen", [0.35, 0.50, 0.65], 1, "balanced"),
        ("trucly", [0.35, 0.50], 0, "balanced"),
    ]
    for slug, temps, default_pitch, default_eq in voice_temps:
        if slug not in BASE_VOICES:
            continue
        spec = BASE_VOICES[slug]
        for temp in temps:
            for line_id, (raw_text, _prof) in LINES.items():
                if temp != 0.50 and line_id != "butler":
                    continue
                norm_text = normalize_tts_text(raw_text)
                dst = base_out / f"base_{slug}_t{int(temp*100)}_{line_id}.wav"
                tmp = base_out / f"_tmp_{slug}_{line_id}.wav"
                if not dst.is_file():
                    log(f"  base VieNeu: {slug} t={temp} {line_id}")
                    wav_obj = tts.infer(text=norm_text, voice=spec.voice_id, temperature=temp)
                    save_40k(wav_obj, tmp, dst)
                base_map[(slug, line_id, temp)] = dst
                if line_id == "butler":
                    st = wav_stats(dst)
                    base_rows.append({
                        "slug": slug,
                        "temp": temp,
                        "pitch": default_pitch,
                        "eq": default_eq,
                        "wav": str(dst),
                        "rel_wav": rel_to_report(dst),
                        **st,
                    })

    # Pick cleanest top 2 voices (lowest hf3k + flatness roughness) + ensure myduyen 0.50 included
    ranked_bases = sorted(base_rows, key=lambda r: (r["hf3k_pct"] * 1.5 + r["flatness"] * 5000.0))
    selected_bases: list[tuple[str, float, str]] = []
    seen_slugs: set[str] = set()
    for r in ranked_bases:
        if r["slug"] not in seen_slugs and len(selected_bases) < 2:
            selected_bases.append((r["slug"], r["temp"], r["eq"]))
            seen_slugs.add(r["slug"])
    if "myduyen" not in seen_slugs and ("myduyen", "butler", 0.50) in base_map:
        selected_bases.append(("myduyen", 0.50, "clear"))
    if "kimthanh" not in seen_slugs and ("kimthanh", "butler", 0.50) in base_map:
        selected_bases.append(("kimthanh", 0.50, "balanced"))
    log(f"  Selected cleanest VieNeu bases for RVC sweep: {selected_bases}")

    zs_results: list[dict] = []
    supports_prep = hasattr(tts, "prepare_reference")
    log(f"Stage 0B: VieNeu Zero-Shot pure (prepare_reference={supports_prep})")
    for label, ref_path in ref_clips:
        ref_copy = zs_out / f"ref_{label}_{ref_path.name}"
        if not ref_copy.is_file():
            shutil.copy2(ref_path, ref_copy)
        for use_codes in (False, True):
            mode_tag = "codes" if use_codes else "emb_only"
            try:
                if supports_prep:
                    speaker_emb, ref_codes = tts.prepare_reference(
                        str(ref_path), denoise=True, use_ref_codes=use_codes
                    )
                else:
                    speaker_emb, ref_codes = None, None
            except Exception as exc:
                log(f"  WARN prepare_reference ({label}, {mode_tag}): {exc}")
                zs_results.append({"tag": f"{label} ({ref_path.name}) · {mode_tag}", "error": str(exc)})
                continue
            for line_id, (raw_text, profile) in LINES.items():
                norm_text = normalize_tts_text(raw_text)
                raw_wav = zs_out / f"_raw_zs_{label}_{mode_tag}_{line_id}.wav"
                dst_wav = zs_out / f"zs_{label}_{mode_tag}_{line_id}_bal.wav"
                try:
                    if supports_prep:
                        wav_obj = tts.infer(
                            text=norm_text,
                            speaker_emb=speaker_emb,
                            ref_codes=ref_codes,
                            use_ref_codes=use_codes,
                            temperature=0.50,
                        )
                    else:
                        wav_obj = tts.infer(text=norm_text, ref_audio=str(ref_path), temperature=0.50)
                    tmp = zs_out / f"_tmp_zs_{label}_{line_id}.wav"
                    save_40k(wav_obj, tmp, raw_wav)
                    info = score_and_eq(raw_wav, dst_wav, profile=profile, eq_preset="balanced")
                    info.update({
                        "tag": f"{label} ({ref_path.name}) · {mode_tag} · {line_id}",
                        "label": label,
                        "mode": mode_tag,
                        "line_id": line_id,
                    })
                    zs_results.append(info)
                    log(f"  ZS {info['tag']} -> DSP {info['dsp_status']} {info['dsp_score']}")
                except Exception as exc:
                    log(f"  WARN ZS ({label}, {mode_tag}, {line_id}): {exc}")
                    zs_results.append({"tag": f"{label} · {mode_tag} · {line_id}", "error": str(exc)})
    return base_map, base_rows, selected_bases, zs_results


def run_2stage_gpu_rvc_sweep(
    base_map: dict[tuple[str, str, float], Path],
    selected_bases: list[tuple[str, float, str]],
) -> tuple[list[dict], list[dict]]:
    out_dir = OUTPUTS_DIR / "ot_gpu_compare"
    s1_dir = out_dir / "stage1"
    s2_dir = out_dir / "stage2"
    (s1_dir / "_raw").mkdir(parents=True, exist_ok=True)
    (s2_dir / "_raw").mkdir(parents=True, exist_ok=True)

    models = ["anna_yanami_v2_spinv2", "anna_yanami_v2_cv"]
    epochs_all = [100, 150, 200, 250, 300, 350, 400]
    pitch_for = {"trucly": 0, "myduyen": 1, "kimthanh": 1, "doantrang": 1, "ngochuyen": 1}

    # --- STAGE 1A: Epoch + Index screen on 'butler' ---
    s1_jobs: list[dict] = []
    s1_meta: list[dict] = []
    primary_base = selected_bases[0]  # cleanest base

    def add_job(
        jobs_list: list[dict],
        meta_list: list[dict],
        target_dir: Path,
        model_name: str,
        pth_path: Path,
        idx_path: Path | None,
        embedder: str,
        ep: int,
        slug: str,
        temp: float,
        line_id: str,
        pitch: int,
        idx_rate: float,
        prot: float,
        env_rate: float,
        f0_method: str,
        formant_on: bool,
        formant_timbre: float,
        eq_preset: str,
    ) -> None:
        src_wav = base_map.get((slug, line_id, temp)) or base_map.get((slug, line_id, 0.50))
        if not src_wav:
            return
        use_idx = str(idx_path) if (idx_path and idx_rate > 0.0) else ""
        fm_tag = f"fmt{int(formant_timbre*100)}" if formant_on else "fmt0"
        tag = f"{model_name}_e{ep}_{slug}_{line_id}_p{pitch:+d}_i{int(idx_rate*100)}_pr{int(prot*100)}_env{int(env_rate*100)}_{f0_method}_{fm_tag}_{eq_preset}"
        raw_out = target_dir / "_raw" / f"{tag}.wav"
        final_out = target_dir / f"{tag}.wav"
        jobs_list.append({
            "input_path": str(src_wav),
            "output_path": str(raw_out),
            "pth_path": str(pth_path),
            "index_path": use_idx,
            "embedder_model": embedder,
            "pitch": pitch,
            "protect": prot,
            "index_rate": idx_rate,
            "volume_envelope": env_rate,
            "f0_method": f0_method,
            "formant_shifting": formant_on,
            "formant_qfrency": 1.0,
            "formant_timbre": formant_timbre,
        })
        meta_list.append({
            "model": model_name,
            "embedder": embedder,
            "epoch": ep,
            "base_voice": slug,
            "base_temp": temp,
            "line_id": line_id,
            "profile": LINES[line_id][1],
            "pitch": pitch,
            "index_rate": idx_rate,
            "protect": prot,
            "volume_envelope": env_rate,
            "f0_method": f0_method,
            "formant_shifting": formant_on,
            "formant_timbre": formant_timbre,
            "eq_preset": eq_preset,
            "src_wav": str(src_wav),
            "raw_wav": str(raw_out),
            "final_wav": str(final_out),
        })

    for model_name in models:
        avail_eps: dict[int, tuple[Path, Path | None, str]] = {}
        for ep in epochs_all:
            try:
                pth, idx, emb, res_ep = resolve_model_artifacts(model_name, epoch=ep)
                avail_eps[res_ep] = (pth, idx, emb)
            except FileNotFoundError:
                pass
        if not avail_eps:
            log(f"Skipping {model_name}: no checkpoints found.")
            continue

        # A) Epoch sweep across all selected clean bases (index 0.00 and 0.25)
        for ep in sorted(avail_eps):
            pth, idx, emb = avail_eps[ep]
            for idx_rate in (0.00, 0.25):
                slug, temp, eq = primary_base
                add_job(s1_jobs, s1_meta, s1_dir, model_name, pth, idx, emb, ep, slug, temp, "butler", pitch_for.get(slug, 1), idx_rate, 0.20, 0.25, "rmvpe", False, 1.0, eq)

        # B) Deep index × protect × envelope × f0_method × formant grid on anchor epoch 250 (or mid available)
        mid_ep = 250 if 250 in avail_eps else sorted(avail_eps)[len(avail_eps) // 2]
        pth, idx, emb = avail_eps[mid_ep]
        slug, temp, eq = primary_base
        p0 = pitch_for.get(slug, 1)

        for idx_rate in (0.00, 0.15, 0.30, 0.45, 0.60):
            prots = (0.20,) if idx_rate == 0.0 else (0.05, 0.20, 0.33, 0.45)
            envs = (0.00, 0.20, 0.35, 0.55) if idx_rate in (0.00, 0.30) else (0.20, 0.35)
            for pr in prots:
                for env_r in envs:
                    add_job(s1_jobs, s1_meta, s1_dir, model_name, pth, idx, emb, mid_ep, slug, temp, "butler", p0, idx_rate, pr, env_r, "rmvpe", False, 1.0, eq)

        # C) F0 extractor (fcpe vs rmvpe), formant shifting, pitch 0/+1, and secondary bases
        for f0_m in ("rmvpe", "fcpe"):
            for fm_on, fm_t in ((False, 1.0), (True, 0.92), (True, 1.08)):
                add_job(s1_jobs, s1_meta, s1_dir, model_name, pth, idx, emb, mid_ep, slug, temp, "butler", p0, 0.20, 0.20, 0.25, f0_m, fm_on, fm_t, eq)
        for pv in (0, 1):
            add_job(s1_jobs, s1_meta, s1_dir, model_name, pth, idx, emb, mid_ep, slug, temp, "butler", pv, 0.20, 0.20, 0.25, "rmvpe", False, 1.0, eq)
        for b_slug, b_temp, b_eq in selected_bases[1:]:
            for idx_rate in (0.00, 0.20, 0.35):
                add_job(s1_jobs, s1_meta, s1_dir, model_name, pth, idx, emb, mid_ep, b_slug, b_temp, "butler", pitch_for.get(b_slug, 1), idx_rate, 0.20, 0.25, "rmvpe", False, 1.0, b_eq)

    # Deduplicate Stage 1 jobs by final_wav
    dedup_jobs, dedup_meta, seen_out = [], [], set()
    for j, m in zip(s1_jobs, s1_meta):
        if m["final_wav"] not in seen_out:
            seen_out.add(m["final_wav"])
            dedup_jobs.append(j)
            dedup_meta.append(m)

    log(f"Stage 1: Running wide GPU sweep ({len(dedup_jobs)} clips on 'butler')...")
    run_rvc_batch(dedup_jobs, force_cpu=False)

    s1_results: list[dict] = []
    for meta in dedup_meta:
        info = score_and_eq(Path(meta["raw_wav"]), Path(meta["final_wav"]), profile="butler", eq_preset=meta["eq_preset"], src_wav=Path(meta["src_wav"]))
        s1_results.append({**meta, **info})
    s1_results.sort(key=lambda r: (0 if r["dsp_status"] == "PASS" else 1, -float(r["rank_score"])))
    (out_dir / "stage1_results.json").write_text(json.dumps(s1_results, ensure_ascii=False, indent=2), encoding="utf-8")
    log(f"Stage 1 complete: {len(s1_results)} scored clips.")

    # --- STAGE 2: Expand diverse finalists onto ALL 3 lines + EQ variants ---
    def pick_diverse(model_name: str, cap: int) -> list[dict]:
        pool = [r for r in s1_results if r["model"] == model_name]
        picked: list[dict] = []
        used_keys: set[tuple] = set()
        # First force diversity across key dimensions
        for r in pool:
            k = (r["base_voice"], r["index_rate"] > 0, r["f0_method"], r["formant_shifting"], r["epoch"])
            if k not in used_keys:
                picked.append(r)
                used_keys.add(k)
            if len(picked) >= cap:
                return picked
        for r in pool:
            if r not in picked:
                picked.append(r)
            if len(picked) >= cap:
                break
        return picked

    finalists = pick_diverse("anna_yanami_v2_spinv2", 8) + pick_diverse("anna_yanami_v2_cv", 6)
    s2_jobs: list[dict] = []
    s2_meta: list[dict] = []
    seen_raw: set[str] = set()
    for r in finalists:
        pth, idx, emb, res_ep = resolve_model_artifacts(r["model"], epoch=r["epoch"])
        for line_id in ("butler", "playful", "hard_vi"):
            eq_list = ("balanced", "clear", "warm") if line_id == "butler" else (r["eq_preset"],)
            for eq_p in eq_list:
                add_job(
                    s2_jobs, s2_meta, s2_dir, r["model"], pth, idx, emb, res_ep,
                    r["base_voice"], r["base_temp"], line_id, r["pitch"],
                    r["index_rate"], r["protect"], r["volume_envelope"],
                    r["f0_method"], r["formant_shifting"], r["formant_timbre"], eq_p,
                )
                # Key raw RVC output without eq_preset so EQ variants reuse 1 GPU run
                meta = s2_meta[-1]
                job = s2_jobs[-1]
                raw_stem = Path(meta["raw_wav"]).stem
                shared_stem = raw_stem.rsplit("_", 1)[0]
                shared_raw = s2_dir / "_raw" / f"{shared_stem}.wav"
                meta["raw_wav"] = str(shared_raw)
                job["output_path"] = str(shared_raw)

    dedup_s2_jobs = []
    for job in s2_jobs:
        if job["output_path"] not in seen_raw:
            seen_raw.add(job["output_path"])
            dedup_s2_jobs.append(job)

    log(f"Stage 2: Expanding {len(finalists)} finalists -> {len(dedup_s2_jobs)} unique RVC runs / {len(s2_meta)} EQ clips...")
    run_rvc_batch(dedup_s2_jobs, force_cpu=False)

    s2_results: list[dict] = []
    for meta in s2_meta:
        info = score_and_eq(Path(meta["raw_wav"]), Path(meta["final_wav"]), profile=meta["profile"], eq_preset=meta["eq_preset"], src_wav=Path(meta["src_wav"]))
        s2_results.append({**meta, **info})
    s2_results.sort(key=lambda r: (0 if r["dsp_status"] == "PASS" else 1, -float(r["rank_score"])))
    (out_dir / "stage2_results.json").write_text(json.dumps(s2_results, ensure_ascii=False, indent=2), encoding="utf-8")
    log(f"Stage 2 complete: {len(s2_results)} finalist clips.")
    return s1_results, s2_results


def try_f5_tts_vietnamese(ref_clips: list[tuple[str, Path]]) -> list[dict]:
    """Optional isolated F5-TTS-Vietnamese experiment (.venv_f5). Safe, non-fatal."""
    free_gb = shutil.disk_usage("C:\\").free / (1024**3)
    log(f"Stage 3 (F5-TTS-Vietnamese): C: free = {free_gb:.1f} GB")
    if free_gb < 50.0:
        return [{"tag": "F5-TTS-Vietnamese", "error": f"Skipped: free disk {free_gb:.1f}GB < 50GB"}]
    if not ref_clips:
        return [{"tag": "F5-TTS-Vietnamese", "error": "Skipped: no Anna reference clip"}]

    f5_dir = OUTPUTS_DIR / "ot_f5_tts_vi"
    f5_dir.mkdir(parents=True, exist_ok=True)
    ref_label, ref_path = ref_clips[0]
    worker = F5TtsPersistentWorker(force_cpu=False)
    try:
        results: list[dict] = []
        for line_id, (raw_text, profile) in LINES.items():
            norm_text = normalize_tts_text(raw_text)
            gen_wav = f5_dir / f"f5_{ref_label}_{line_id}.wav"
            final_wav = f5_dir / f"f5_{ref_label}_{line_id}_bal.wav"
            worker.infer(text=norm_text, ref_filename=ref_path.name, output_path=gen_wav, speed=1.0)
            if gen_wav.is_file():
                info = score_and_eq(gen_wav, final_wav, profile=profile, eq_preset="balanced")
                info.update({"tag": f"F5-TTS-Vi · {ref_label} ({ref_path.name}) · {line_id}", "line_id": line_id})
                results.append(info)
                log(f"  F5 {info['tag']} -> DSP {info['dsp_status']} {info['dsp_score']}")
        return results
    except Exception as exc:
        log(f"  WARN F5-TTS-Vietnamese skipped/failed: {exc}")
        return [{"tag": "F5-TTS-Vietnamese (optional)", "error": str(exc)}]
    finally:
        worker.close()


def render_html(
    ref_clips: list[tuple[str, Path]],
    base_rows: list[dict],
    zs_results: list[dict],
    f5_results: list[dict],
    s1_results: list[dict],
    s2_results: list[dict],
) -> None:
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    def copy_btn(preset_obj: dict) -> str:
        raw_json = html.escape(json.dumps(preset_obj, ensure_ascii=False))
        return f'<button class="copy" type="button" data-json="{raw_json}" onclick="copyPreset(this)">Copy Preset JSON</button>'

    def audio_card(title: str, sub: str, wav_path: str, badge: str = "", ok: bool = True, preset_obj: dict | None = None) -> str:
        rel = rel_to_report(Path(wav_path))
        cls = "ok" if ok else "warn"
        b_html = f'<span class="badge {cls}">{html.escape(badge)}</span>' if badge else ""
        c_html = copy_btn(preset_obj) if preset_obj else ""
        return (
            f'<div class="item">'
            f'<div class="head"><strong>{html.escape(title)}</strong> {b_html}</div>'
            f'<div class="sub">{html.escape(sub)}</div>'
            f'<audio controls preload="none" src="{html.escape(rel)}"></audio>'
            f'{c_html}'
            f'</div>'
        )

    def rvc_preset(r: dict) -> dict:
        return {
            "model_name": r["model"],
            "epoch": r["epoch"],
            "base_voice": r["base_voice"],
            "speed": 1.0,
            "pitch": r["pitch"],
            "protect": r["protect"],
            "index_rate": r["index_rate"],
            "volume_envelope": r["volume_envelope"],
            "eq_preset": r["eq_preset"],
            "temperature": r["base_temp"],
            "f0_method": r["f0_method"],
            "formant_shifting": r["formant_shifting"],
            "formant_qfrency": 1.0,
            "formant_timbre": r["formant_timbre"],
        }

    ref_cards = []
    for label, p in ref_clips:
        st = wav_stats(p)
        ref_cards.append(audio_card(f"Anna Blu-ray [{label}]: {p.name}", f"{st['dur']}s · flat={st['flatness']:.5f} · >3k={st['hf3k_pct']}% · cent={st['centroid']}Hz", str(p), "REF", True))
    for r in sorted(base_rows, key=lambda x: (x["hf3k_pct"], x["flatness"])):
        ref_cards.append(audio_card(f"VieNeu gốc: {r['slug']} (temp={r['temp']})", f">3k={r['hf3k_pct']}% · flat={r['flatness']:.5f} · zcr={r['zcr']}", r["wav"], "BASE", True))

    def opt_cards(rows: list[dict]) -> str:
        out = []
        for r in rows:
            if "error" in r:
                out.append(f'<div class="item"><div class="head"><strong>{html.escape(r["tag"])}</strong> <span class="badge warn">SKIP/ERR</span></div><div class="sub">{html.escape(r["error"])}</div></div>')
            else:
                sub = f"F0={r['f0_median_hz']}Hz · span={r['f0_span_hz']}Hz · <300={r['band_sub300_pct']}% · 1-4k={r['band_clarity_pct']}% · >3k={r['hf3k_pct']}%"
                out.append(audio_card(r["tag"], sub, r["wav"], f"DSP {r['dsp_status']} {r['dsp_score']}", r["dsp_status"] == "PASS"))
        return "".join(out) if out else '<div class="sub">Không có kết quả.</div>'

    def model_top_cards(rows: list[dict], model_name: str, limit: int = 18) -> str:
        subset = [r for r in rows if r["model"] == model_name]
        cards = []
        for r in subset[:limit]:
            fm = f"fmt={r['formant_timbre']}" if r["formant_shifting"] else "fmt=off"
            t = f"{r['base_voice']}(t{r['base_temp']}) · {r['line_id']} · e{r['epoch']} · i={r['index_rate']} pr={r['protect']} env={r['volume_envelope']} {r['f0_method']} {fm} {r['eq_preset']}"
            sub = f"F0={r['f0_median_hz']}Hz · span={r['f0_span_hz']}Hz · <300={r['band_sub300_pct']}% · 1-4k={r['band_clarity_pct']}% · rCorr={r['rms_corr']} · >3k={r['hf3k_pct']}% · fails={r['hard_fails']}"
            cards.append(audio_card(t, sub, r["wav"], f"DSP {r['dsp_status']} {r['dsp_score']}", r["dsp_status"] == "PASS", rvc_preset(r)))
        return "\n".join(cards) if cards else '<div class="sub">Không có kết quả.</div>'

    def line_matrix(line_id: str, limit: int = 6) -> str:
        rows = [r for r in s2_results if r["line_id"] == line_id]
        cards = []
        for r in rows[:limit]:
            t = f"[{r['embedder']}] e{r['epoch']} · {r['base_voice']} · i={r['index_rate']} pr={r['protect']} env={r['volume_envelope']} {r['f0_method']} {r['eq_preset']}"
            sub = f"F0={r['f0_median_hz']}Hz · <300={r['band_sub300_pct']}% · 1-4k={r['band_clarity_pct']}% · rCorr={r['rms_corr']} · >3k={r['hf3k_pct']}%"
            cards.append(audio_card(t, sub, r["wav"], f"DSP {r['dsp_status']} {r['dsp_score']}", r["dsp_status"] == "PASS", rvc_preset(r)))
        return "\n".join(cards) if cards else '<div class="sub">Không có dữ liệu.</div>'

    doc = f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>Anna Yanami Morning Report ({ts})</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; background:#0b1120; color:#e2e8f0; margin:0; padding:24px; }}
  .wrap {{ max-width:1180px; margin:0 auto; display:grid; gap:18px; }}
  .card {{ background:#111827; border:1px solid #1f2937; border-radius:14px; padding:18px; }}
  h1 {{ margin:0 0 6px; font-size:22px; }}
  h2 {{ margin:0 0 10px; font-size:16px; color:#fb7185; }}
  h3 {{ margin:14px 0 8px; font-size:14px; color:#93c5fd; }}
  .note {{ background:#1e293b; border-left:4px solid #f59e0b; padding:10px 12px; border-radius:8px; font-size:13px; color:#fef3c7; line-height:1.5; }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(330px,1fr)); gap:12px; }}
  .item {{ background:#020617; border:1px solid #334155; border-radius:10px; padding:12px; }}
  .head {{ display:flex; justify-content:space-between; gap:8px; align-items:flex-start; font-size:12px; }}
  .sub {{ color:#94a3b8; font-size:11.5px; margin:5px 0 8px; line-height:1.4; }}
  .badge {{ font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; white-space:nowrap; }}
  .badge.ok {{ background:#064e3b; color:#6ee7b7; }}
  .badge.warn {{ background:#7f1d1d; color:#fca5a5; }}
  audio {{ width:100%; height:34px; }}
  button.copy {{ margin-top:7px; background:#1e293b; color:#93c5fd; border:1px solid #334155; border-radius:7px; padding:4px 9px; font-size:11px; cursor:pointer; }}
  button.copy:hover {{ background:#334155; }}
  code {{ background:#020617; padding:2px 6px; border-radius:6px; color:#93c5fd; }}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>Báo cáo Brute-Force có chọn lọc — Anna Yanami ({ts})</h1>
    <div class="note">
      <strong>KHÔNG tự ghi đè <code>anna_preset.json</code>.</strong> Điểm <code>DSP</code> &amp; <code>rCorr</code> chỉ là <strong>bộ lọc kỹ thuật</strong> (không ù, không rè, bám hơi gốc) — hãy nghe bằng tai để chốt chất lượng tiếng Việt rồi bấm <strong>Copy Preset JSON</strong>.
      <br>Tổng kết: <strong>{len(base_rows)}</strong> base VieNeu · <strong>{len([x for x in zs_results if 'wav' in x])}</strong> Zero-Shot · <strong>{len([x for x in f5_results if 'wav' in x])}</strong> F5-TTS-Vi · <strong>{len(s1_results)}</strong> Stage-1 RVC · <strong>{len(s2_results)}</strong> Stage-2 Finalists.
    </div>
  </div>

  <div class="card">
    <h2>0. Mốc đối chiếu (4 clip Anna Blu-ray gốc &amp; VieNeu đa nhiệt độ)</h2>
    <div class="grid">{''.join(ref_cards)}</div>
  </div>

  <div class="card">
    <h2>1. VieNeu Zero-Shot thuần (KHÔNG qua RVC: emb_only vs ref_codes)</h2>
    <div class="grid">{opt_cards(zs_results)}</div>
  </div>

  <div class="card">
    <h2>2. F5-TTS-Vietnamese (tùy chọn, venv cô lập .venv_f5)</h2>
    <div class="grid">{opt_cards(f5_results)}</div>
  </div>

  <div class="card">
    <h2>3. Model 2 — anna_yanami_v2_spinv2 (Top 18 Stage-2 Finalists)</h2>
    <div class="grid">{model_top_cards(s2_results, "anna_yanami_v2_spinv2", 18)}</div>
  </div>

  <div class="card">
    <h2>4. Model 1 — anna_yanami_v2_cv (Top 18 Stage-2 Finalists)</h2>
    <div class="grid">{model_top_cards(s2_results, "anna_yanami_v2_cv", 18)}</div>
  </div>

  <div class="card">
    <h2>5. Ma trận so sánh theo câu (Stage-2)</h2>
    <h3>Câu butler ("Chủ nhân về phòng rồi à...")</h3>
    <div class="grid">{line_matrix("butler", 6)}</div>
    <h3>Câu playful ("Hello etou từ sam shelter...")</h3>
    <div class="grid">{line_matrix("playful", 6)}</div>
    <h3>Câu hard_vi ("Trời trở gió rồi, nhớ sửa Wi-Fi...")</h3>
    <div class="grid">{line_matrix("hard_vi", 6)}</div>
  </div>

  <div class="card">
    <h2>6. Test giọng bạn (30 giây)</h2>
    <div class="sub">Thu 1 câu 10 giây giọng bạn lưu thành <code>C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\outputs\\my_voice.wav</code> rồi nhắn AI đổi qua cả 2 model với <code>pitch +10 / +12</code> để so trực tiếp <strong>Người thật → RVC</strong> vs <strong>VieNeu Zero-Shot</strong> vs <strong>F5-TTS-Vi</strong> vs <strong>RVC</strong>!</div>
  </div>
</div>
<script>
function copyPreset(btn) {{
  const data = btn.getAttribute('data-json');
  const markCopied = () => {{
    const old = btn.textContent;
    btn.textContent = 'Đã copy!';
    setTimeout(() => btn.textContent = old, 1400);
  }};
  const fallback = () => {{
    const ta = document.createElement('textarea');
    ta.value = data;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {{ document.execCommand('copy'); markCopied(); }} catch (_e) {{}}
    document.body.removeChild(ta);
  }};
  if (navigator.clipboard && navigator.clipboard.writeText) {{
    navigator.clipboard.writeText(data).then(markCopied).catch(fallback);
  }} else {{
    fallback();
  }}
}}
</script>
</body>
</html>"""
    REPORT_PATH.write_text(doc, encoding="utf-8")
    log(f"Wrote morning report: {REPORT_PATH}")


def main() -> int:
    started = dt.datetime.now().isoformat()
    warnings: list[str] = []
    ref_clips = pick_diverse_clean_refs(DATASET_DIR, count=4)
    log(f"Picked {len(ref_clips)} diverse clean Anna refs: {[(l, p.name) for l, p in ref_clips]}")

    base_map: dict[tuple[str, str, float], Path] = {}
    base_rows: list[dict] = []
    selected_bases: list[tuple[str, float, str]] = []
    zs_results: list[dict] = []
    f5_results: list[dict] = []
    s1_results: list[dict] = []
    s2_results: list[dict] = []

    try:
        base_map, base_rows, selected_bases, zs_results = synth_stage0_bases_and_zeroshot(ref_clips)
    except Exception as exc:
        warnings.append(f"Stage 0 error: {exc}")
        log(f"ERROR Stage 0:\n{traceback.format_exc()}")

    if base_map and selected_bases:
        try:
            s1_results, s2_results = run_2stage_gpu_rvc_sweep(base_map, selected_bases)
        except Exception as exc:
            warnings.append(f"RVC 2-stage sweep error: {exc}")
            log(f"ERROR RVC sweep:\n{traceback.format_exc()}")

    try:
        f5_results = try_f5_tts_vietnamese(ref_clips)
    except Exception as exc:
        warnings.append(f"F5-TTS-Vi error: {exc}")
        log(f"ERROR F5-TTS-Vi:\n{traceback.format_exc()}")

    render_html(ref_clips, base_rows, zs_results, f5_results, s1_results, s2_results)

    summary = {
        "status": "OK" if not warnings else "PARTIAL",
        "started_at": started,
        "finished_at": dt.datetime.now().isoformat(),
        "refs": [(l, str(p)) for l, p in ref_clips],
        "selected_bases": selected_bases,
        "zeroshot_ok": len([r for r in zs_results if "wav" in r]),
        "f5_ok": len([r for r in f5_results if "wav" in r]),
        "stage1_count": len(s1_results),
        "stage2_count": len(s2_results),
        "report_html": str(REPORT_PATH),
        "warnings": warnings,
    }
    DONE_PATH.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    log(f"ALL DONE: {json.dumps(summary, ensure_ascii=False)}")
    return 0 if not warnings else 1


if __name__ == "__main__":
    raise SystemExit(main())
