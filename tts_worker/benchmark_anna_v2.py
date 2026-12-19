"""A/B tune sweep & HTML listener for trained Anna Yanami RVC v2 checkpoints."""

from __future__ import annotations

import argparse
from html import escape
import json
import os
from pathlib import Path
import subprocess
import sys
from typing import Any

TTS_DIR = Path(__file__).resolve().parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

from rvc_pipeline import (  # noqa: E402
    APPLIO_LOGS_DIR,
    BASE_VOICES,
    REPO_TTS_DIR,
    F5TtsPersistentWorker,
    clamp_atempo,
    detect_embedder,
    discover_checkpoints,
    find_index_file,
    run_rvc_batch,
    synth_edge_tts_jobs,
    synth_vieneu_jobs,
)
from voice_pretest import (  # noqa: E402
    EQ_PRESETS,
    analyze_wav_metrics,
    apply_clarity_eq,
    evaluate_rubric,
    normalize_tts_text,
)


TEST_LINES = [
    ("butler", "Chủ nhân về phòng rồi à, để em bật đèn ấm lên cho thoải mái nhé."),
    ("hard_vi", "Trời trở gió rồi, nhớ sửa Wi-Fi, kiểm tra đèn ngủ ở góc giường kẻo ngã nhé, đừng lười nữa đó!"),
    ("playful", "Hello Ê tô từ Sam Shelter nghe, Anna yêu Nô mi áp lắm á, Ê tô biết hong!"),
]
LINE_TEXT_MAP = dict(TEST_LINES)


def _set_low_priority() -> None:
    if os.name == "nt":
        try:
            import ctypes

            # BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
            ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x00004000)
        except Exception:
            pass


def _speed_tag(speed: float) -> str:
    return f"sp{int(round(speed * 100))}"


def synth_all_bases(
    base_dir: Path,
    voice_slugs: list[str],
    speeds: list[float],
    line_slugs: list[str],
    include_edge_tts: bool = True,
) -> dict[tuple[str, str, float], Path]:
    """Generate normalized Vietnamese base audio (VieNeu + optional Edge-TTS) across speeds."""
    base_dir.mkdir(parents=True, exist_ok=True)
    paths: dict[tuple[str, str, float], Path] = {}
    vieneu_raw_jobs: dict[tuple[str, str], dict[str, Any]] = {}
    edge_jobs: list[dict[str, Any]] = []
    f5_jobs: list[tuple[Path, str, str]] = []
    resample_queue: list[tuple[Path, Path, float, str]] = []

    for slug in voice_slugs:
        spec = BASE_VOICES[slug]
        if spec.engine == "edge_tts" and not include_edge_tts:
            continue
        for l_slug in line_slugs:
            raw_text = LINE_TEXT_MAP[l_slug]
            norm_text = normalize_tts_text(raw_text)
            for spd in speeds:
                s_round = round(float(spd), 2)
                final_path = base_dir / f"base_{slug}_{l_slug}_{_speed_tag(s_round)}.wav"
                paths[(slug, l_slug, s_round)] = final_path
                if final_path.exists():
                    continue
                eff_tempo = clamp_atempo(spec.tempo * s_round)
                if spec.engine == "edge_tts":
                    raw_path = base_dir / f"_raw_{slug}_{l_slug}_{_speed_tag(s_round)}.mp3"
                    edge_jobs.append(
                        {
                            "id": f"{slug}_{l_slug}_{_speed_tag(s_round)}",
                            "text": norm_text,
                            "voice_id": spec.voice_id,
                            "tempo": eff_tempo,
                            "raw_path": str(raw_path),
                            "final_path": str(final_path),
                        }
                    )
                elif spec.engine == "f5_tts_vi":
                    # Synthesize F5-TTS-Vi once per (voice, line) via persistent worker
                    cached_raw = base_dir / f"_src_{slug}_{l_slug}.wav"
                    f5_jobs.append((cached_raw, norm_text, spec.voice_id))
                    resample_queue.append((cached_raw, final_path, eff_tempo, slug))
                else:
                    # Synthesize VieNeu once per (voice, line) and time-stretch to each requested speed!
                    cached_raw = base_dir / f"_src_{slug}_{l_slug}.wav"
                    if not cached_raw.exists() and (slug, l_slug) not in vieneu_raw_jobs:
                        vieneu_raw_jobs[(slug, l_slug)] = {
                            "id": f"{slug}_{l_slug}",
                            "text": norm_text,
                            "voice_id": spec.voice_id,
                            "tempo": 1.0,
                            "raw_path": str(base_dir / f"_tmp_{slug}_{l_slug}.wav"),
                            "final_path": str(cached_raw),
                        }
                    resample_queue.append((cached_raw, final_path, eff_tempo, slug))

    if f5_jobs:
        print(f"[BASE] Synthesizing {len(f5_jobs)} unique F5-TTS-Vi source clips...")
        f5_worker = F5TtsPersistentWorker(force_cpu=False)
        try:
            seen_f5: set[Path] = set()
            for cached_raw, norm_text, ref_filename in f5_jobs:
                if cached_raw in seen_f5 or cached_raw.exists():
                    continue
                seen_f5.add(cached_raw)
                cached_raw.parent.mkdir(parents=True, exist_ok=True)
                f5_worker.infer(text=norm_text, ref_filename=ref_filename, output_path=cached_raw, speed=1.0)
        finally:
            f5_worker.close()

    if vieneu_raw_jobs:
        print(f"[BASE] Synthesizing {len(vieneu_raw_jobs)} unique VieNeu source clips...")
        synth_vieneu_jobs(list(vieneu_raw_jobs.values()))

    for src_raw, dst_wav, eff_tempo, _ in resample_queue:
        if dst_wav.exists() or not src_raw.is_file():
            continue
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(src_raw)]
        if abs(eff_tempo - 1.0) > 1e-3:
            cmd += ["-af", f"atempo={eff_tempo:.3f}"]
        cmd += ["-ar", "40000", "-ac", "1", "-c:a", "pcm_s16le", str(dst_wav)]
        subprocess.run(cmd, check=True)

    if edge_jobs:
        print(f"[BASE] Synthesizing {len(edge_jobs)} Edge-TTS (Hoài My) clips...")
        failed = set(synth_edge_tts_jobs(edge_jobs))
        for key in list(paths.keys()):
            k_id = f"{key[0]}_{key[1]}_{_speed_tag(key[2])}"
            if k_id in failed or not paths[key].exists():
                print(f"[WARN] Skipping offline/failed Edge-TTS clip: {key}")
                paths.pop(key, None)
    return paths


def build_ab_html(out_root: Path, rows: list[dict[str, Any]], title: str = "Anna Yanami RVC v2 — A/B Tune Sweep") -> Path:
    """Write a clean dark A/B listening & rubric comparison page."""
    sorted_rows = sorted(
        rows,
        key=lambda r: (
            0 if r.get("dsp_status") == "PASS" else 1,
            -int(r.get("dsp_score", 0)),
            r.get("rel_wav", ""),
        ),
    )
    cards = []
    for r in sorted_rows:
        status = str(r.get("dsp_status", "FAIL"))
        badge_cls = "pass" if status == "PASS" else "fail"
        rel_wav = escape(str(r.get("rel_wav", "")))
        note_html = f"<br><small>{escape(str(r['note']))}</small>" if r.get("note") else ""
        cards.append(
            f"""
            <tr data-model="{escape(str(r.get('model', '')))}" data-voice="{escape(str(r.get('base_voice', '')))}" data-speed="{escape(str(r.get('speed', 1.0)))}">
              <td><span class="badge {badge_cls}">{escape(status)} {int(r.get('dsp_score', 0))}/100</span>{note_html}</td>
              <td><strong>{escape(str(r.get('model', '')))}</strong><br><small>e{int(r.get('epoch', 0))} • {escape(str(r.get('embedder', '')))}</small></td>
              <td>{escape(str(r.get('base_label', '')))}<br><small>{escape(str(r.get('line_slug', '')))} • {float(r.get('speed', 1.0)):.2f}x</small></td>
              <td><code>spd={float(r.get('speed', 1.0)):.2f}x pitch={int(r.get('pitch', 0)):+d} pr={float(r.get('protect', 0)):.2f}<br>idx={float(r.get('index_rate', 0)):.2f} env={float(r.get('volume_envelope', 0)):.2f} eq={escape(str(r.get('eq_preset', '')))}</code></td>
              <td><code>F0={r.get('f0_median_hz', 0)}Hz (span {r.get('f0_span_hz', 0)}Hz)<br>&lt;300={r.get('band_sub300_pct', 0)}% 1k-4k={r.get('band_clarity_pct', 0)}%</code></td>
              <td><audio controls preload="none" src="{rel_wav}"></audio></td>
            </tr>
            """
        )

    html = f"""<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <title>{escape(title)}</title>
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 24px; }}
    h1 {{ font-size: 20px; margin-bottom: 6px; }}
    p.sub {{ color: #94a3b8; font-size: 13px; margin-top: 0; }}
    .filters {{ display: flex; gap: 10px; margin: 16px 0; flex-wrap: wrap; }}
    select {{ background: #1e293b; color: #e2e8f0; border: 1px solid #334155; border-radius: 8px; padding: 6px 10px; }}
    table {{ width: 100%; border-collapse: collapse; background: #111827; border-radius: 12px; overflow: hidden; }}
    th, td {{ border-bottom: 1px solid #1f2937; padding: 10px 12px; text-align: left; font-size: 13px; vertical-align: middle; }}
    th {{ background: #1e293b; color: #cbd5e1; font-size: 12px; text-transform: uppercase; }}
    .badge {{ display: inline-block; padding: 3px 8px; border-radius: 999px; font-weight: 700; font-size: 11px; }}
    .badge.pass {{ background: #064e3b; color: #6ee7b7; }}
    .badge.fail {{ background: #7f1d1d; color: #fca5a5; }}
    audio {{ width: 260px; height: 34px; }}
    small {{ color: #94a3b8; }}
  </style>
</head>
<body>
  <h1>{escape(title)} ({len(sorted_rows)} mẫu)</h1>
  <p class="sub">So sánh model (contentvec vs spin-v2), giọng nền VieNeu, tốc độ đọc (speed), pitch, protect, index_rate &amp; EQ. Vùng vàng dải trầm tiếng Việt: &lt;300 Hz = 11.5–21%.</p>
  <div class="filters">
    <select id="fModel" onchange="filterRows()">
      <option value="">Tất cả Model</option>
      {''.join(f'<option value="{escape(m)}">{escape(m)}</option>' for m in sorted({str(r.get('model', '')) for r in sorted_rows}))}
    </select>
    <select id="fVoice" onchange="filterRows()">
      <option value="">Tất cả giọng nền</option>
      {''.join(f'<option value="{escape(v)}">{escape(v)}</option>' for v in sorted({str(r.get('base_voice', '')) for r in sorted_rows}))}
    </select>
    <select id="fSpeed" onchange="filterRows()">
      <option value="">Tất cả Speed</option>
      {''.join(f'<option value="{escape(str(s))}">{float(s):.2f}x</option>' for s in sorted({float(r.get('speed', 1.0)) for r in sorted_rows}))}
    </select>
  </div>
  <table>
    <thead>
      <tr><th>Pretest</th><th>Model / Epoch</th><th>Giọng nền / Câu</th><th>Tham số RVC + EQ</th><th>Chỉ số DSP</th><th>Nghe thử</th></tr>
    </thead>
    <tbody id="rows">
      {''.join(cards)}
    </tbody>
  </table>
  <script>
    function filterRows() {{
      const m = document.getElementById('fModel').value;
      const v = document.getElementById('fVoice').value;
      const s = document.getElementById('fSpeed').value;
      document.querySelectorAll('#rows tr').forEach((tr) => {{
        const okM = !m || tr.dataset.model === m;
        const okV = !v || tr.dataset.voice === v;
        const okS = !s || tr.dataset.speed === s;
        tr.style.display = (okM && okV && okS) ? '' : 'none';
      }});
    }}
  </script>
</body>
</html>
"""
    html_path = out_root / "index.html"
    html_path.write_text(html, encoding="utf-8")
    return html_path


def run_benchmark(
    models: list[str],
    epochs: list[int],
    base_voices: list[str],
    speeds: list[float],
    pitches: list[int],
    protects: list[float],
    index_rates: list[float],
    volume_envelopes: list[float],
    eq_presets: list[str],
    line_slugs: list[str],
    include_edge_tts: bool = False,
    force_cpu: bool = False,
    low_priority: bool = False,
    out_subdir: str = "ab_v2",
    dry_run: bool = False,
) -> tuple[list[dict[str, Any]], Path | None]:
    if low_priority:
        _set_low_priority()
    out_root = REPO_TTS_DIR / "outputs" / out_subdir
    base_dir = out_root / "base"

    planned: list[dict[str, Any]] = []
    for model_name in models:
        model_dir = APPLIO_LOGS_DIR / model_name
        if not model_dir.is_dir():
            print(f"[SKIP] Missing model logs dir: {model_dir}")
            continue
        ckpts = discover_checkpoints(model_dir, epochs)
        idx_file = find_index_file(model_dir)
        if not ckpts:
            print(f"[SKIP] {model_name}: missing checkpoints for epochs {epochs}")
            continue
        embedder = detect_embedder(model_dir)
        eff_idx_rates = index_rates if idx_file else [0.0]
        if not idx_file and any(r > 0 for r in index_rates):
            print(f"[WARN] {model_name}: no .index found yet, forcing index_rate=0.0")

        for ep, pth in ckpts:
            ep_dir = out_root / f"{model_name}_e{ep}"
            for v_slug in base_voices:
                if v_slug not in BASE_VOICES:
                    continue
                if BASE_VOICES[v_slug].engine == "edge_tts" and not include_edge_tts:
                    continue
                for l_slug in line_slugs:
                    if l_slug not in LINE_TEXT_MAP:
                        continue
                    for spd in speeds:
                        s_round = round(float(spd), 2)
                        for pitch in pitches:
                            for protect in protects:
                                for idx_rate in eff_idx_rates:
                                    for vol_env in volume_envelopes:
                                        for eq_preset in eq_presets:
                                            tag = (
                                                f"{v_slug}_{l_slug}_{_speed_tag(s_round)}"
                                                f"_p{pitch:+d}_pr{int(round(protect * 100))}"
                                                f"_i{int(round(idx_rate * 100))}_e{int(round(vol_env * 100))}_{eq_preset}"
                                            )
                                            raw_rvc = ep_dir / f"_raw_{tag}.wav"
                                            final_wav = ep_dir / f"{tag}.wav"
                                            planned.append(
                                                {
                                                    "model": model_name,
                                                    "epoch": ep,
                                                    "embedder": embedder,
                                                    "pth_path": str(pth),
                                                    "index_path": str(idx_file) if idx_file else "",
                                                    "base_voice": v_slug,
                                                    "base_label": BASE_VOICES[v_slug].label,
                                                    "line_slug": l_slug,
                                                    "speed": s_round,
                                                    "pitch": pitch,
                                                    "protect": protect,
                                                    "index_rate": idx_rate,
                                                    "volume_envelope": vol_env,
                                                    "eq_preset": eq_preset,
                                                    "raw_rvc_wav": str(raw_rvc),
                                                    "final_wav": str(final_wav),
                                                    "rel_wav": f"{model_name}_e{ep}/{final_wav.name}",
                                                }
                                            )

    if dry_run:
        return planned, None

    base_paths = synth_all_bases(
        base_dir,
        base_voices,
        speeds=speeds,
        line_slugs=line_slugs,
        include_edge_tts=include_edge_tts,
    )
    rvc_jobs: list[dict[str, Any]] = []
    active_items: list[dict[str, Any]] = []
    for item in planned:
        src_wav = base_paths.get((item["base_voice"], item["line_slug"], item["speed"]))
        if not src_wav or not src_wav.is_file():
            continue
        active_items.append(item)
        final_wav = Path(item["final_wav"])
        if final_wav.exists():
            continue
        rvc_jobs.append(
            {
                "pitch": item["pitch"],
                "index_rate": item["index_rate"],
                "volume_envelope": item["volume_envelope"],
                "protect": item["protect"],
                "f0_method": "rmvpe",
                "input_path": str(src_wav),
                "output_path": item["raw_rvc_wav"],
                "pth_path": item["pth_path"],
                "index_path": item["index_path"],
                "embedder_model": item["embedder"],
            }
        )

    if rvc_jobs:
        print(f"[RVC] Running {len(rvc_jobs)} warm inference jobs (force_cpu={force_cpu})...")
        run_rvc_batch(rvc_jobs, force_cpu=force_cpu)

    scored_rows: list[dict[str, Any]] = []
    for item in active_items:
        raw_rvc = Path(item["raw_rvc_wav"])
        final_wav = Path(item["final_wav"])
        if not final_wav.exists() and raw_rvc.is_file():
            apply_clarity_eq(raw_rvc, final_wav, eq_preset=item["eq_preset"])
            raw_rvc.unlink(missing_ok=True)
        if not final_wav.is_file():
            continue
        metrics = analyze_wav_metrics(final_wav)
        rubric = evaluate_rubric(metrics, profile=item["line_slug"])
        row = {
            **item,
            "dsp_status": rubric["dsp_status"],
            "dsp_score": rubric["dsp_score"],
            "hard_fails": rubric["hard_fails"],
            "f0_median_hz": metrics["f0_median_hz"],
            "f0_span_hz": metrics["f0_span_hz"],
            "band_sub300_pct": metrics["band_sub300_pct"],
            "band_clarity_pct": metrics["band_clarity_pct"],
            "peak": metrics["peak"],
        }
        scored_rows.append(row)

    out_root.mkdir(parents=True, exist_ok=True)
    (out_root / "results.json").write_text(json.dumps(scored_rows, ensure_ascii=False, indent=2), encoding="utf-8")
    html_path = build_ab_html(out_root, scored_rows)
    print(f"Benchmark outputs ready: {html_path} ({len(scored_rows)} scored clips)")
    return scored_rows, html_path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Benchmark Anna v2 checkpoints across VieNeu bases & speeds.")
    parser.add_argument("--models", nargs="+", default=["anna_yanami_v2_cv", "anna_yanami_v2_spinv2"])
    parser.add_argument("--epochs", nargs="+", type=int, default=[150, 250, 350, 400])
    parser.add_argument("--base-voices", nargs="+", default=["myduyen", "trucly", "doantrang", "ngochuyen"])
    parser.add_argument("--speeds", nargs="+", type=float, default=[0.90, 1.00])
    parser.add_argument("--lines", nargs="+", default=["butler", "playful"])
    parser.add_argument("--pitches", nargs="+", type=int, default=[0, 1])
    parser.add_argument("--protects", nargs="+", type=float, default=[0.15, 0.25, 0.35])
    parser.add_argument("--index-rates", nargs="+", type=float, default=[0.0, 0.15, 0.30])
    parser.add_argument("--volume-envelopes", nargs="+", type=float, default=[0.20, 0.35])
    parser.add_argument("--eq-presets", nargs="+", choices=list(EQ_PRESETS.keys()), default=["balanced"])
    parser.add_argument("--include-edge-tts", action="store_true", help="Include online Edge-TTS Hoài My (often rate-limited)")
    parser.add_argument("--cpu", action="store_true", help="Force CPU-only RVC inference")
    parser.add_argument("--low-priority", action="store_true", help="Set BELOW_NORMAL process priority on Windows")
    parser.add_argument("--out-subdir", type=str, default="ab_v2")
    parser.add_argument("--dry-run", action="store_true", help="List planned combinations without running inference")
    args = parser.parse_args(argv)

    rows, _ = run_benchmark(
        models=args.models,
        epochs=args.epochs,
        base_voices=args.base_voices,
        speeds=args.speeds,
        pitches=args.pitches,
        protects=args.protects,
        index_rates=args.index_rates,
        volume_envelopes=args.volume_envelopes,
        eq_presets=args.eq_presets,
        line_slugs=args.lines,
        include_edge_tts=args.include_edge_tts,
        force_cpu=args.cpu,
        low_priority=args.low_priority,
        out_subdir=args.out_subdir,
        dry_run=args.dry_run,
    )
    if args.dry_run:
        print(f"Dry-run planned combinations: {len(rows)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
