import math
import os
import struct
import sys
import tempfile
import unittest
import wave

TTS_WORKER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "tts_worker"))
if TTS_WORKER_DIR not in sys.path:
    sys.path.insert(0, TTS_WORKER_DIR)

from voice_pretest import (  # noqa: E402
    CLARITY_EQ_FILTER,
    EQ_PRESETS,
    analyze_wav_metrics,
    evaluate_rubric,
    normalize_tts_text,
)


def _write_test_wav(path: str, samples: list[float], sr: int = 48000) -> None:
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for s in samples:
            clamped = max(-1.0, min(1.0, s))
            frames += struct.pack("<h", int(clamped * 32767.0))
        wf.writeframes(bytes(frames))


def _synth_voice_like_wave(
    sr: int = 48000,
    dur_s: float = 2.0,
    base_f0: float = 285.0,
    f0_swing: float = 55.0,
    harm_weights: tuple[float, ...] = (0.18, 0.25, 0.35, 0.40, 0.35, 0.25, 0.18, 0.12),
    sub_hum: float = 0.0,
    tail_fade_s: float = 0.12,
) -> list[float]:
    n = int(sr * dur_s)
    out: list[float] = []
    phase = 0.0
    sub_phase = 0.0
    for i in range(n):
        t = i / sr
        f0 = base_f0 + f0_swing * math.sin(2.0 * math.pi * 1.3 * t)
        phase += 2.0 * math.pi * f0 / sr
        sub_phase += 2.0 * math.pi * 140.0 / sr
        sig = 0.0
        for k, w in enumerate(harm_weights, start=1):
            sig += w * math.sin(k * phase)
        sig += sub_hum * math.sin(sub_phase)
        # Gentle head & tail envelope
        env = 1.0
        if t < 0.05:
            env = t / 0.05
        if tail_fade_s > 0 and t > dur_s - tail_fade_s:
            rem = max(0.0, dur_s - t)
            env = min(env, rem / tail_fade_s)
        out.append(0.35 * env * sig)
    return out


class VoicePretestTests(unittest.TestCase):
    def test_normalize_tts_text_rewrites_foreign_terms_and_cleans_hyphens(self):
        raw = "hello etou từ sam shelter nghe anna yêu nomiap lắm á etou biết hong"
        norm = normalize_tts_text(raw)
        self.assertIn("Ê tô", norm)
        self.assertIn("Nô mi áp", norm)
        self.assertNotIn("nomiap", norm.lower())
        self.assertNotIn("-", norm)
        self.assertTrue(norm.endswith((".", "!", "?")))

        hyphen_case = "Hello Ê-tô, Nô-mi-áp nè"
        self.assertEqual(normalize_tts_text(hyphen_case), "Hello Ê tô, Nô mi áp nè.")

        combo_case = "Kiểm tra API và Wi-Fi cho ESP32"
        self.assertEqual(normalize_tts_text(combo_case), "Kiểm tra Ây Pi Ai và wai phai cho E S P ba hai.")

    def test_analyze_and_pass_clean_balanced_anna_wave(self):
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = os.path.join(tmp, "good.wav")
            # Bright harmonics focused into 1k-4k range, low <300Hz energy, F0 ~285Hz
            samples = _synth_voice_like_wave(
                base_f0=268.0,
                f0_swing=55.0,
                harm_weights=(0.35, 0.25, 0.25, 0.45, 0.45, 0.35, 0.25, 0.18),
                sub_hum=0.05,
                tail_fade_s=0.15,
            )
            _write_test_wav(wav_path, samples)
            metrics = analyze_wav_metrics(wav_path)
            result = evaluate_rubric(metrics, profile="playful")
            self.assertEqual(result["dsp_status"], "PASS", msg=f"Unexpected fail: {result}")
            self.assertEqual(result["hard_fails"], [])
            self.assertGreaterEqual(result["dsp_score"], 78)

    def test_hard_fail_muddy_and_high_pitch_and_tail_cut(self):
        with tempfile.TemporaryDirectory() as tmp:
            # 1) Muddy sub-300Hz wave
            muddy_wav = os.path.join(tmp, "muddy.wav")
            samples_mud = _synth_voice_like_wave(
                base_f0=280.0,
                f0_swing=50.0,
                harm_weights=(0.15, 0.10, 0.05, 0.03),
                sub_hum=0.95,
                tail_fade_s=0.15,
            )
            _write_test_wav(muddy_wav, samples_mud)
            res_mud = evaluate_rubric(analyze_wav_metrics(muddy_wav))
            self.assertEqual(res_mud["dsp_status"], "FAIL")
            self.assertIn("TOO_MUDDY", res_mud["hard_fails"])
            self.assertTrue(any("EQ" in r or "300Hz" in r for r in res_mud["recommendations"]))

            # 2) Overly high pitched wave (> 325 Hz) + abrupt unpadded cut
            high_wav = os.path.join(tmp, "high.wav")
            samples_hi = _synth_voice_like_wave(
                base_f0=332.0,
                f0_swing=55.0,
                harm_weights=(0.10, 0.20, 0.50, 0.50, 0.40, 0.30),
                sub_hum=0.0,
                tail_fade_s=0.0,
            )
            _write_test_wav(high_wav, samples_hi)
            res_hi = evaluate_rubric(analyze_wav_metrics(high_wav))
            self.assertEqual(res_hi["dsp_status"], "FAIL")
            self.assertIn("PITCH_TOO_HIGH", res_hi["hard_fails"])
            self.assertIn("TAIL_TRUNCATED", res_hi["hard_fails"])

            # 3) Overly thin/nasal wave (<8.5% under 300 Hz while F0 < 290 Hz)
            thin_wav = os.path.join(tmp, "thin.wav")
            samples_thin = _synth_voice_like_wave(
                base_f0=265.0,
                f0_swing=55.0,
                harm_weights=(0.04, 0.15, 0.30, 0.55, 0.50, 0.35),
                sub_hum=0.0,
                tail_fade_s=0.15,
            )
            _write_test_wav(thin_wav, samples_thin)
            res_thin = evaluate_rubric(analyze_wav_metrics(thin_wav))
            self.assertEqual(res_thin["dsp_status"], "FAIL")
            self.assertIn("TOO_THIN", res_thin["hard_fails"])

    def test_clarity_eq_filter_string_has_expected_stages(self):
        self.assertIn("highpass=f=85", CLARITY_EQ_FILTER)
        self.assertIn("highshelf=f=6500", CLARITY_EQ_FILTER)
        self.assertIn("warm", EQ_PRESETS)
        self.assertEqual(EQ_PRESETS["raw"], "")

    def test_24bit_pcm_wav_uses_soundfile_fallback_and_unvoiced_fails(self):
        import random

        with tempfile.TemporaryDirectory() as tmp:
            wav24 = os.path.join(tmp, "pcm24_unvoiced.wav")
            sr = 48000
            n = int(sr * 0.8)
            with wave.open(wav24, "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(3)
                wf.setframerate(sr)
                rng = random.Random(42)
                raw = bytearray()
                for i in range(n):
                    env = min(1.0, (n - 1 - i) / 4800.0)
                    val = int(rng.uniform(-0.25, 0.25) * env * 8388607)
                    raw += val.to_bytes(3, "little", signed=True)
                wf.writeframes(bytes(raw))

            metrics = analyze_wav_metrics(wav24)
            self.assertEqual(metrics["sample_rate"], 48000)
            self.assertGreater(metrics["rms"], 0.05)
            res = evaluate_rubric(metrics)
            self.assertEqual(res["dsp_status"], "FAIL")
            self.assertIn("UNVOICED_OR_NO_SPEECH", res["hard_fails"])


if __name__ == "__main__":
    unittest.main()
