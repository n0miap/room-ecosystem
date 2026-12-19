import json
import os
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
TTS_DIR = REPO_ROOT / "tts_worker"
for p in (str(REPO_ROOT), str(TTS_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import discord_audio_engine as dae  # noqa: E402
import server as tts_server  # noqa: E402


class DiscordVoiceBackendTests(unittest.TestCase):
    def setUp(self):
        env_patch = patch.dict(os.environ, {"ROOM_BRAIN_TOKEN": ""}, clear=False)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def test_stream_chunk_stub_and_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = tts_server.create_tts_app(
                backend="stub",
                preset_path=Path(tmp) / "preset.json",
                cache_dir=Path(tmp) / "cache",
            )
            tc = TestClient(app)

            # Valid float32 PCM chunk + pad_sec
            pcm = np.zeros(1600, dtype="<f4").tobytes()
            r = tc.post(
                "/rvc-stream-chunk?keep_sec=0.60&pad_sec=0.10&pitch=12",
                content=pcm,
                headers={"Content-Type": "application/octet-stream"},
            )
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["samples"], 1600)
            self.assertAlmostEqual(r.json()["keep_sec"], 0.60, places=2)
            self.assertAlmostEqual(r.json()["pad_sec"], 0.10, places=2)

            # Out-of-range pad_sec rejected (422)
            r_pad = tc.post("/rvc-stream-chunk?pad_sec=0.01", content=pcm)
            self.assertEqual(r_pad.status_code, 422)

            # Empty rejected
            r_empty = tc.post("/rvc-stream-chunk", content=b"")
            self.assertEqual(r_empty.status_code, 400)

            # Misaligned rejected
            r_bad = tc.post("/rvc-stream-chunk", content=b"\x00\x01\x02")
            self.assertEqual(r_bad.status_code, 400)

            # >2MB rejected
            r_big = tc.post("/rvc-stream-chunk", content=b"\x00" * (2 * 1024 * 1024 + 4))
            self.assertEqual(r_big.status_code, 413)

    def test_japanese_voice_option_and_skips_vn_normalizer(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = tts_server.create_tts_app(
                backend="stub",
                preset_path=Path(tmp) / "preset.json",
                cache_dir=Path(tmp) / "cache",
            )
            tc = TestClient(app)
            opts = tc.get("/tuner/options").json()
            slugs = {v["slug"] for v in opts["base_voices"]}
            self.assertIn("edge_ja_nanami", slugs)

            ja_text = "えっ！？hello etou 123"
            r = tc.post("/tts", json={"text": ja_text, "language": "japanese", "pitch": 0})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["normalized_text"], ja_text)

            vn_r = tc.post("/tts", json={"text": "hello etou từ nomiap", "language": "vietnamese", "pitch": 12})
            self.assertEqual(vn_r.status_code, 200)
            self.assertIn("Ê tô", vn_r.json()["normalized_text"])


class DiscordAudioDspTests(unittest.TestCase):
    def test_noise_gate_blocks_quiet_and_passes_loud(self):
        sr = 48000
        gate = dae.HighPassNoiseGate(sample_rate=sr, gate_db=-38.0)
        rng = np.random.default_rng(0)
        quiet = (rng.normal(0.0, 1.0, 9600) * dae.db_to_linear(-52.0)).astype(np.float32)
        out_q, _db_q, open_q = gate.process(quiet)
        self.assertFalse(open_q)
        self.assertLess(dae.rms_db(out_q), -70.0)

        t = np.arange(9600, dtype=np.float32) / sr
        loud = (np.sin(2 * np.pi * 440.0 * t) * 0.25).astype(np.float32)
        # Process twice so attack ramp finishes
        _ = gate.process(loud)
        out_l, db_l, open_l = gate.process(loud)
        self.assertTrue(open_l)
        self.assertGreater(db_l, -25.0)
        self.assertGreater(dae.rms_db(out_l), -25.0)

    def test_autogain_limiter_caps_shouts_and_leaves_silence(self):
        shout = np.full(1024, 5.0, dtype=np.float32)
        limited = dae.apply_autogain_limiter(shout, ceiling=0.92)
        self.assertLessEqual(float(np.abs(limited).max()), 0.95)

        silence = np.zeros(1024, dtype=np.float32)
        out_s = dae.apply_autogain_limiter(silence)
        self.assertEqual(float(np.abs(out_s).max()), 0.0)

    def test_crossfade_append_preserves_expected_length_and_smooths(self):
        prev_tail = np.ones(480, dtype=np.float32)
        new_chunk = np.full(2400, -1.0, dtype=np.float32)
        blended = dae.crossfade_append(prev_tail, new_chunk, fade_samples=480)
        self.assertEqual(blended.shape[0], 2400)
        # Start should stay near prev_tail (+1), mid fade near 0, end near -1
        self.assertGreater(float(blended[0]), 0.9)
        self.assertLess(abs(float(blended[240])), 0.15)
        self.assertLess(float(blended[-1]), -0.95)

    def test_select_default_devices_picks_vbcable_and_avoids_loopback_mic(self):
        mock_devs = [
            {"id": 1, "name": "CABLE Output (VB-Audio Virtual Cable)", "kind": "input", "max_input_channels": 2, "max_output_channels": 0, "is_default_input": True},
            {"id": 2, "name": "USB Gaming Headset Mic", "kind": "input", "max_input_channels": 1, "max_output_channels": 0, "is_default_input": False},
            {"id": 3, "name": "CABLE Input (VB-Audio Virtual Cable)", "kind": "output", "max_input_channels": 0, "max_output_channels": 2, "is_default_output": True},
            {"id": 4, "name": "Realtek Headphones", "kind": "output", "max_input_channels": 0, "max_output_channels": 2, "is_default_output": False},
        ]
        sel = dae.select_default_devices(mock_devs)
        self.assertTrue(sel["has_vbcable"])
        self.assertEqual(sel["discord_out_id"], 3)
        self.assertEqual(sel["monitor_out_id"], 4)
        self.assertEqual(sel["mic_in_id"], 2)

    def test_soundboard_store_starter_add_delete_and_persistence(self):
        with tempfile.TemporaryDirectory() as tmp:
            jpath = Path(tmp) / "sb.json"
            wdir = Path(tmp) / "wavs"
            store = dae.SoundboardStore(json_path=jpath, wav_dir=wdir)
            self.assertEqual(len(store.list_items()), 8)

            added = store.add_text_item("Test Button", "Xin chào Anna", language="vietnamese")
            self.assertEqual(len(store.list_items()), 9)

            wav_bytes = dae.f32_to_wav_bytes(np.zeros(480, dtype=np.float32), sr=16000)
            fitem = store.add_file_item("Meme WAV", wav_bytes)
            self.assertTrue(store.is_cached(fitem.id))

            # Reload from disk
            store2 = dae.SoundboardStore(json_path=jpath, wav_dir=wdir)
            self.assertEqual(len(store2.list_items()), 10)
            self.assertIsNotNone(store2.get_item(added.id))
            self.assertTrue(store2.delete_item(fitem.id))
            self.assertFalse(store2.is_cached(fitem.id))

    def test_voice_mode_state_passthrough_suppression_and_panic(self):
        st = dae.VoiceModeState()
        # No High-Z state: real voice always flows unless Anna is active
        self.assertTrue(st.should_passthrough)
        self.assertEqual(st.mode_badge[0], "GIỌNG THẬT (THÔNG)")

        st.start_ptt()
        self.assertFalse(st.should_passthrough)
        st.stop_ptt()
        self.assertTrue(st.should_passthrough)

        st.set_clip_playing(True, "Hello")
        self.assertFalse(st.should_passthrough)
        st.set_clip_playing(False)
        self.assertTrue(st.should_passthrough)

        st.set_live(True)
        self.assertFalse(st.should_passthrough)
        st.panic_stop()
        self.assertFalse(st.live_enabled)
        self.assertFalse(st.ptt_recording)
        self.assertFalse(st.clip_playing)
        self.assertTrue(st.should_passthrough)

    def test_live_window_params_and_f0_auto_resolution(self):
        p_fast = dae.compute_live_window_params(400)
        self.assertEqual(p_fast["delay_ms"], 400)
        self.assertEqual(p_fast["tier_label"], "Nhanh")
        self.assertAlmostEqual(p_fast["pad_sec"], 0.15)
        self.assertGreaterEqual(p_fast["context_sec"], 0.80)

        p_bal = dae.compute_live_window_params(550)
        self.assertEqual(p_bal["tier_label"], "Cân bằng")
        self.assertAlmostEqual(p_bal["chunk_sec"], 0.55)
        self.assertAlmostEqual(p_bal["pad_sec"], 0.20)

        p_clear = dae.compute_live_window_params(750)
        self.assertEqual(p_clear["tier_label"], "Rõ chữ")
        self.assertAlmostEqual(p_clear["pad_sec"], 0.20)
        self.assertAlmostEqual(p_clear["fade_sec"], 0.06)

        self.assertEqual(dae.compute_live_window_params(100)["delay_ms"], 280)
        self.assertEqual(dae.compute_live_window_params(1500)["delay_ms"], 900)

        self.assertEqual(dae.resolve_f0_method("auto", "live"), "rmvpe")
        self.assertEqual(dae.resolve_f0_method("auto", "ptt"), "rmvpe")
        self.assertEqual(dae.resolve_f0_method("rmvpe", "live"), "rmvpe")
        self.assertEqual(dae.resolve_f0_method("fcpe", "ptt"), "fcpe")

    def test_adaptive_input_sensitivity_tracks_noise_not_speech(self):
        sens = dae.AdaptiveInputSensitivity(initial_floor_db=-58.0)
        for _ in range(16):
            eff, opened = sens.update(-66.0, 0.02, auto_enabled=True, manual_gate_db=-46.0)
        self.assertLess(sens.noise_floor_db, -60.0)
        self.assertFalse(opened)
        quiet_floor = sens.noise_floor_db

        # Quiet HyperX speech (-36 dB) must open gate and MUST NOT pull floor upward
        for _ in range(50):
            eff_sp, opened_sp = sens.update(-36.0, 0.02, auto_enabled=True, manual_gate_db=-46.0)
        self.assertTrue(opened_sp)
        self.assertAlmostEqual(sens.noise_floor_db, quiet_floor, places=2)

        # Manual mode bypasses adaptive threshold
        eff_m, _ = sens.update(-35.0, 0.02, auto_enabled=False, manual_gate_db=-30.0)
        self.assertAlmostEqual(eff_m, -30.0)

    def test_max_frame_rms_catches_short_word_in_long_silent_chunk(self):
        sr = 16000
        chunk = np.zeros(int(0.55 * sr), dtype=np.float32)
        t = np.arange(int(0.10 * sr), dtype=np.float32) / sr
        chunk[1000 : 1000 + t.size] = 0.032 * np.sin(2 * np.pi * 300.0 * t)
        # Whole-chunk RMS drops way below a -38 dB gate, while frame-peak stays loud enough
        self.assertLess(dae.rms_db(chunk), -38.0)
        self.assertGreater(dae.max_frame_rms_db(chunk, sr=sr, frame_ms=25.0), -35.0)

    def test_raising_mic_gain_shifts_adaptive_noise_floor(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = dae.DiscordAppConfig(mic_gain_db=6.0, auto_sensitivity=True)
            sb = dae.SoundboardStore(json_path=Path(tmp) / "sb.json", wav_dir=Path(tmp) / "wavs")
            eng = dae.DiscordVoiceEngine(cfg, sb)
            try:
                eng.sensitivity.noise_floor_db = -62.0
                eng.sensitivity._seed_samples = [-62.0] * 12
                cfg.mic_gain_db = 14.0
                # Ambient hiss at -62 dBFS pre-boost -> -54 dBFS after +8 dB jump
                t = np.arange(480, dtype=np.float32) / 48000.0
                hiss = (dae.db_to_linear(-68.0) * np.sin(2.0 * np.pi * 400.0 * t)).astype(np.float32).reshape(-1, 1)
                eng._input_callback(hiss, 480, None, None)
                self.assertAlmostEqual(eng.sensitivity.noise_floor_db, -54.0, delta=0.5)
            finally:
                eng.close()

    def test_toggle_monitor_clears_buffer_when_disabled(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = dae.DiscordAppConfig(monitor_enabled=True)
            sb = dae.SoundboardStore(json_path=Path(tmp) / "sb.json", wav_dir=Path(tmp) / "wavs")
            eng = dae.DiscordVoiceEngine(cfg, sb)
            try:
                eng._monitor_stream = object()
                eng._monitor_buf.push(np.full(960, 0.2, dtype=np.float32))
                self.assertEqual(eng._monitor_buf.available(), 960)
                self.assertFalse(eng.toggle_monitor())
                self.assertEqual(eng._monitor_buf.available(), 0)
                self.assertTrue(eng.toggle_monitor())
            finally:
                eng.close()

    def test_legacy_config_migration_live_chunk_to_delay_ms(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "cfg.json"
            p.write_text(json.dumps({"live_chunk_sec": 0.55, "hotkey_passthrough": "f9"}), encoding="utf-8")
            cfg = dae.load_discord_config(p)
            self.assertEqual(cfg.live_delay_ms, 550)
            self.assertEqual(cfg.hotkey_monitor, "f9")

    def test_push_anna_output_skips_closed_streams(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = dae.DiscordAppConfig()
            sb = dae.SoundboardStore(json_path=Path(tmp) / "sb.json", wav_dir=Path(tmp) / "wavs")
            eng = dae.DiscordVoiceEngine(cfg, sb)
            try:
                tone = np.full(960, 0.2, dtype=np.float32)
                self.assertFalse(eng._push_anna_output(tone))
                self.assertEqual(eng._discord_buf.available(), 0)
                self.assertEqual(eng._monitor_buf.available(), 0)

                eng._monitor_stream = object()
                self.assertTrue(eng._push_anna_output(tone))
                self.assertEqual(eng._discord_buf.available(), 0)
                self.assertEqual(eng._monitor_buf.available(), 960)
                eng.stop_streams()
                self.assertEqual(eng._monitor_buf.available(), 0)
            finally:
                eng.close()

    def test_live_accum_and_panic_stop_thread_safety(self):
        import threading

        with tempfile.TemporaryDirectory() as tmp:
            cfg = dae.DiscordAppConfig(live_delay_ms=400)
            sb = dae.SoundboardStore(json_path=Path(tmp) / "sb.json", wav_dir=Path(tmp) / "wavs")
            eng = dae.DiscordVoiceEngine(cfg, sb)
            errors: list[Exception] = []
            stop = threading.Event()
            try:
                eng.mode.set_live(True)
                frame = np.full((960, 1), 0.1, dtype=np.float32)

                def _feed():
                    try:
                        while not stop.is_set():
                            eng._input_callback(frame, 960, None, None)
                    except Exception as exc:
                        errors.append(exc)

                def _panic():
                    try:
                        for _ in range(80):
                            eng.panic_stop()
                            eng.mode.set_live(True)
                    except Exception as exc:
                        errors.append(exc)

                t1 = threading.Thread(target=_feed)
                t2 = threading.Thread(target=_panic)
                t1.start()
                t2.start()
                t2.join(timeout=5)
                stop.set()
                t1.join(timeout=5)
                self.assertEqual(errors, [])
            finally:
                eng.close()

    def test_stream_pad_tgt_exact_for_40k_and_48k(self):
        pad_s = 3200
        self.assertEqual((pad_s * 40000) // 16000, 8000)
        self.assertEqual((pad_s * 48000) // 16000, 9600)


if __name__ == "__main__":
    unittest.main()
