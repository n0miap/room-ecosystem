from datetime import datetime
import io
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
import wave

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
TTS_DIR = REPO_ROOT / "tts_worker"
for p in (str(REPO_ROOT), str(TTS_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from brain.app.config import BrainConfig, load_env_file  # noqa: E402
from brain.app.device_bridge import BedlightClient, request_tts_wav, stream_wav_to_fft_udp  # noqa: E402
from brain.app.intent_router import format_room_sensor_reply, localize_intent_reply, parse_local_intent  # noqa: E402
from brain.app.llm_anna import (  # noqa: E402
    ask_gemini_anna,
    ask_gemini_anna_bilingual,
    normalize_audio_mime,
    room_query_relevant,
    transcribe_audio_gemini,
    validate_llm_action,
)
from brain.app.main import create_app, evaluate_alert_hints  # noqa: E402
from brain.app.storage import add_memory, clear_chat_turns, delete_memory, list_memories, voice_cache_key  # noqa: E402
import benchmark_anna_v2  # noqa: E402
import server as tts_server  # noqa: E402


def _make_wav_bytes(samples: int = 1024, sr: int = 22050) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(struct.pack(f"<{samples}h", *([2000, -2000] * (samples // 2))))
    return buf.getvalue()


class RoomBrainIntegrationTests(unittest.TestCase):
    def test_expanded_local_intents_and_sensor_formatting(self):
        sc = parse_local_intent("Mở chế độ chill đi em")
        self.assertIsNotNone(sc)
        self.assertEqual(sc.action, "bedlight.scene")
        self.assertEqual(sc.params["scene"], "chill")

        fft_br = parse_local_intent("Chỉnh độ sáng ma trận LED 65%")
        self.assertIsNotNone(fft_br)
        self.assertEqual(fft_br.action, "bedlight.fft_brightness")
        self.assertEqual(fft_br.params["pct"], 65)

        q = parse_local_intent("Nhiệt độ phòng và CO2 hiện tại sao rồi?")
        self.assertIsNotNone(q)
        self.assertEqual(q.action, "room.sensor_query")

        summary = format_room_sensor_reply({"temp_c": 26.4, "hum": 58, "co2_ppm": 1350, "lux": 42.5})
        self.assertIn("26.4", summary)
        self.assertIn("1350 ppm", summary)
        self.assertIn("mở hé cửa", summary)

    def test_bedlight_client_maps_pct_to_255_form_encoded(self):
        captured = {}

        class _FakeResp:
            status = 200

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return b'{"ok":true}'

        def _fake_urlopen(req, timeout=3.0):
            captured["url"] = req.full_url
            captured["data"] = req.data.decode("utf-8")
            captured["token"] = req.get_header("X-device-token")
            return _FakeResp()

        client = BedlightClient("http://esp32-s3-bedlight.local", token="secret-dev")
        with patch("brain.app.device_bridge.urllib_request.urlopen", side_effect=_fake_urlopen):
            res = client.execute_action("bedlight.set_brightness", {"pct": 50})
        self.assertTrue(res["executed"])
        self.assertEqual(captured["url"], "http://esp32-s3-bedlight.local/api/control")
        self.assertEqual(captured["data"], "lamp=128")
        self.assertEqual(captured["token"], "secret-dev")

    def test_fft_udp_streamer_packs_256_float32_frames_and_tag(self):
        sent_packets = []

        class _FakeSock:
            def sendto(self, data, addr):
                sent_packets.append((data, addr))

            def close(self):
                pass

        wav_bytes = _make_wav_bytes(samples=600, sr=22050)
        with patch("brain.app.device_bridge.socket.socket", return_value=_FakeSock()):
            count = stream_wav_to_fft_udp(wav_bytes, "192.168.100.145", 12345, track_label="Anna", pace_realtime=False)
        self.assertEqual(count, 2)
        self.assertEqual(len(sent_packets[0][0]), 256 * 4 + len(b"Anna"))
        self.assertTrue(sent_packets[0][0].endswith(b"Anna"))

    def test_brain_api_auth_cors_gemini_history_and_audio_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = BrainConfig(
                bedlight_url="",
                tts_worker_url="http://127.0.0.1:8090",
                gemini_api_key="test-key",
                room_brain_token="tok-123",
                fft_stream_enabled=False,
                sqlite_path=os.path.join(tmp, "brain.db"),
                voice_cache_dir=os.path.join(tmp, "vcache"),
            )
            app = create_app(cfg)
            tc = TestClient(app)

            # Missing auth rejects /api/voice/text when token set
            unauth = tc.post("/api/voice/text", json={"text": "Bật đèn"})
            self.assertEqual(unauth.status_code, 401)

            # CORS allows GitHub Pages origin
            pre = tc.options(
                "/api/voice/text",
                headers={
                    "Origin": "https://n0miap.github.io",
                    "Access-Control-Request-Method": "POST",
                },
            )
            self.assertEqual(pre.status_code, 200)
            self.assertEqual(pre.headers.get("access-control-allow-origin"), "https://n0miap.github.io")

            wav_bytes = _make_wav_bytes(samples=256)
            with patch("brain.app.main.ask_gemini_anna_bilingual", return_value={"speak_text": "Hôm nay nhớ uống đủ nước nha.", "subtitle_text": "Hôm nay nhớ uống đủ nước nha.", "preset": "playful", "language": "vi", "action": None, "remember": ""}) as mock_llm, \
                 patch("brain.app.main.request_tts_wav", return_value=(wav_bytes, {"X-Sample-Rate": "22050"})):
                r1 = tc.post(
                    "/api/voice/text",
                    headers={"Authorization": "Bearer tok-123"},
                    json={"text": "Hôm nay tớ hơi mệt", "hour_override": 14},
                )
                self.assertEqual(r1.status_code, 200)
                body = r1.json()
                self.assertEqual(body["route"], "llm_fallback")
                self.assertEqual(body["preset"], "playful")
                self.assertIsNotNone(body["audio_url"])
                mock_llm.assert_called_once()

                # Fetch cached WAV through Brain audio endpoint
                audio_resp = tc.get(body["audio_url"], headers={"Authorization": "Bearer tok-123"})
                self.assertEqual(audio_resp.status_code, 200)
                self.assertTrue(audio_resp.content.startswith(b"RIFF"))

                # Reject invalid traversal-like cache ID
                bad = tc.get("/api/voice/audio/..evil.wav", headers={"Authorization": "Bearer tok-123"})
                self.assertIn(bad.status_code, (400, 404))

                # Second turn includes saved history in Gemini prompt
                r2 = tc.post(
                    "/api/voice/text",
                    headers={"Authorization": "Bearer tok-123"},
                    json={"text": "Mấy giờ rồi Anna?", "hour_override": 15},
                )
                self.assertEqual(r2.status_code, 200)
                self.assertGreaterEqual(len(mock_llm.call_args.kwargs["history"]), 2)

    def test_tts_server_stub_tuner_and_preset_save(self):
        with tempfile.TemporaryDirectory() as tmp:
            preset_path = Path(tmp) / "preset.json"
            cache_dir = Path(tmp) / "cache"
            app = tts_server.create_tts_app(backend="stub", preset_path=preset_path, cache_dir=cache_dir)
            tc = TestClient(app)

            self.assertEqual(tc.get("/tuner").status_code, 200)
            opts = tc.get("/tuner/options")
            self.assertEqual(opts.status_code, 200)
            slugs = {v["slug"] for v in opts.json()["base_voices"]}
            self.assertIn("edge_hoaimy", slugs)
            self.assertIn("myduyen", slugs)

            with patch.dict(os.environ, {"ROOM_BRAIN_TOKEN": ""}, clear=False):
                save_res = tc.post(
                    "/tuner/save-preset",
                    json={
                        "model_name": "anna_yanami_v2_spinv2",
                        "epoch": 400,
                        "base_voice": "edge_hoaimy",
                        "pitch": 1,
                        "protect": 0.25,
                        "index_rate": 0.5,
                        "volume_envelope": 0.35,
                        "eq_preset": "warm",
                    },
                )
                self.assertEqual(save_res.status_code, 200)
                saved = json.loads(preset_path.read_text(encoding="utf-8"))
                self.assertEqual(saved["base_voice"], "edge_hoaimy")
                self.assertEqual(saved["eq_preset"], "warm")

                stub_tts = tc.post("/tts", json={"text": "hello etou từ nomiap", "preset": "playful"})
                self.assertEqual(stub_tts.status_code, 200)
                self.assertIn("Ê tô", stub_tts.json()["normalized_text"])
                health = tc.get("/health").json()
                self.assertIn("preset_sig", health)

    def test_gemini_uses_header_and_alternating_roles_and_cache_sig_splits_key(self):
        captured = {}

        class _FakeResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps(
                    {"candidates": [{"content": {"parts": [{"text": "Ngủ đi nè!"}]}}]}
                ).encode("utf-8")

        def _fake_open(req, timeout=12.0):
            captured["url"] = req.full_url
            captured["hdrs"] = {k.lower(): v for k, v in req.header_items()}
            captured["body"] = json.loads(req.data.decode("utf-8"))
            return _FakeResp()

        # Interleaved history starting with model then repeated user turns
        odd_hist = [
            {"role": "assistant", "text": "skip leading model"},
            {"role": "user", "text": "u1"},
            {"role": "user", "text": "u2"},
            {"role": "assistant", "text": "m1"},
        ]
        with patch("brain.app.llm_anna.urllib_request.urlopen", side_effect=_fake_open):
            reply, _ = ask_gemini_anna("u_now", odd_hist, {"temp_c": 26}, api_key="gem-secret", model="gemini-2.5-flash")

        self.assertEqual(reply, "Ngủ đi nè!")
        self.assertNotIn("gem-secret", captured["url"])
        self.assertEqual(captured["hdrs"].get("x-goog-api-key"), "gem-secret")
        roles = [c["role"] for c in captured["body"]["contents"]]
        self.assertEqual(roles, ["user", "model", "user"])
        self.assertEqual(captured["body"]["generationConfig"]["thinkingConfig"]["thinkingBudget"], 0)
        self.assertNotEqual(voice_cache_key("abc", "butler", "sigA"), voice_cache_key("abc", "butler", "sigB"))

        # Default gemini-3.5-flash-lite omits legacy 2.5 thinkingConfig
        with patch("brain.app.llm_anna.urllib_request.urlopen", side_effect=_fake_open):
            reply2, _ = ask_gemini_anna("u_now", [], {}, api_key="gem-secret")
        self.assertEqual(reply2, "Ngủ đi nè!")
        self.assertNotIn("thinkingConfig", captured["body"]["generationConfig"])

    def test_benchmark_ab_html_builder_and_dry_run(self):
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            html_path = benchmark_anna_v2.build_ab_html(
                out_dir,
                [
                    {
                        "dsp_status": "PASS",
                        "dsp_score": 97,
                        "model": "anna_yanami_v2_spinv2",
                        "epoch": 400,
                        "embedder": "spin-v2",
                        "base_voice": "edge_hoaimy",
                        "base_label": "Edge-TTS Hoài My",
                        "line_slug": "playful",
                        "pitch": 0,
                        "protect": 0.3,
                        "index_rate": 0.45,
                        "volume_envelope": 0.35,
                        "eq_preset": "balanced",
                        "f0_median_hz": 266.0,
                        "f0_span_hz": 130.0,
                        "band_sub300_pct": 15.2,
                        "band_clarity_pct": 27.1,
                        "rel_wav": "anna_yanami_v2_spinv2_e400/test.wav",
                    }
                ],
            )
            content = html_path.read_text(encoding="utf-8")
            self.assertIn("Edge-TTS Hoài My", content)
            self.assertIn("PASS 97/100", content)

    def test_preset_nulls_fallback_epoch_and_invalid_voice_400(self):
        import json
        from tts_worker.server import TtsRequest, VieNeuRvcEngine, create_tts_app, load_preset

        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "preset.json"
            p.write_text(
                json.dumps({"model_name": "missing_model", "epoch": None, "speed": None, "pitch": 1}),
                encoding="utf-8",
            )
            loaded = load_preset(p)
            self.assertIsNone(loaded.epoch)
            self.assertEqual(loaded.speed, 1.0)
            self.assertEqual(loaded.pitch, 1)

            app = create_tts_app(backend="stub", preset_path=p, cache_dir=Path(tmp) / "cache")
            client = TestClient(app)
            with patch.dict(os.environ, {"ROOM_BRAIN_TOKEN": ""}, clear=False):
                r = client.post("/tuner/save-preset", json={"base_voice": "nonexistent_voice"})
                self.assertEqual(r.status_code, 400)

                eng = VieNeuRvcEngine(cache_dir=Path(tmp) / "cache")
                loaded.epoch = 250
                fake_models = [{"name": "fallback_m", "embedder": "spin-v2", "epochs": [100], "has_index": False}]
                with patch("tts_worker.server.list_available_models", return_value=fake_models), patch(
                    "tts_worker.server.resolve_model_artifacts",
                    return_value=(Path(tmp) / "f.pth", None, "spin-v2", 100),
                ) as mock_res:
                    params = eng._resolve_params(TtsRequest(text="Xin chào."), loaded)
                    self.assertEqual(mock_res.call_args.kwargs["epoch"], None)
                    self.assertEqual(params["epoch"], 100)

                s2s = client.post("/rvc-convert?ext=webm&pitch=12", content=b"fake-audio")
                self.assertEqual(s2s.status_code, 200)
                self.assertEqual(s2s.json()["bytes"], 10)

    def test_bilingual_ja_intents_gemini_tts_and_env_loader(self):
        # 1. Localized intent reply returns (JP speech, VI subtitle)
        intent = parse_local_intent("Bật đèn 40%")
        self.assertIsNotNone(intent)
        jp_speak, vi_sub = localize_intent_reply(intent, {}, language="ja")
        self.assertIn("40パーセント", jp_speak)
        self.assertIn("40%", vi_sub)

        # 2. Gemini bilingual JSON parsing (including fenced JSON) + cache key separation
        class _FakeResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                payload = '```json\n{"jp":"おかえり、ちょっと疲れてる？","vi":"Mừng về nhà, bạn hơi mệt à?","emotion":"playful"}\n```'
                return json.dumps({"candidates": [{"content": {"parts": [{"text": payload}]}}]}).encode("utf-8")

        with patch("brain.app.llm_anna.urllib_request.urlopen", return_value=_FakeResp()):
            bi = ask_gemini_anna_bilingual("Tớ mệt quá", [], {"temp_c": 29}, api_key="k", language="ja")
        self.assertEqual(bi["language"], "ja")
        self.assertIn("おかえり", bi["speak_text"])
        self.assertIn("Mừng về nhà", bi["subtitle_text"])
        self.assertEqual(bi["preset"], "playful")

        # 2b. Truncated/malformed JSON does NOT speak raw JSON braces
        class _BadJsonResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps({"candidates": [{"content": {"parts": [{"text": '{"jp":"おかえり'}] }}]}).encode("utf-8")

        with patch("brain.app.llm_anna.urllib_request.urlopen", return_value=_BadJsonResp()):
            bi_bad = ask_gemini_anna_bilingual("Hi", [], {}, api_key="k", language="ja")
        self.assertNotIn("{", bi_bad["speak_text"])
        self.assertNotIn('"jp"', bi_bad["subtitle_text"])
        self.assertNotEqual(
            voice_cache_key("abc", "playful", "", language="vi"),
            voice_cache_key("abc", "playful", "", language="ja"),
        )

        # 3. /api/voice/text language='ja' calls edge_ja_nanami overrides and returns JP + Vietsub
        with tempfile.TemporaryDirectory() as tmp:
            cfg = BrainConfig(
                bedlight_url="",
                tts_worker_url="http://127.0.0.1:8090",
                gemini_api_key="test-key",
                room_brain_token="",
                fft_stream_enabled=False,
                sqlite_path=os.path.join(tmp, "brain.db"),
                voice_cache_dir=os.path.join(tmp, "vcache"),
            )
            tc = TestClient(create_app(cfg))
            wav_bytes = _make_wav_bytes(samples=256)
            with patch(
                "brain.app.main.ask_gemini_anna_bilingual",
                return_value={
                    "speak_text": "おやすみー。",
                    "subtitle_text": "Ngủ ngon nhé.",
                    "preset": "night",
                    "language": "ja",
                },
            ), patch("brain.app.main.request_tts_wav", return_value=(wav_bytes, {})) as mock_tts:
                res = tc.post("/api/voice/text", json={"text": "Chúc ngủ ngon đi", "language": "ja", "hour_override": 14})
                self.assertEqual(res.status_code, 200)
                body = res.json()
                self.assertEqual(body["language"], "ja")
                self.assertEqual(body["speak_text"], "おやすみー。")
                self.assertEqual(body["subtitle_text"], "Ngủ ngon nhé.")
                self.assertEqual(body["reply_text"], "Ngủ ngon nhé.")
                self.assertEqual(mock_tts.call_args.kwargs["language"], "japanese")
                self.assertEqual(mock_tts.call_args.kwargs["base_voice"], "edge_ja_nanami")
                self.assertEqual(mock_tts.call_args.kwargs["pitch"], 0)
                self.assertEqual(mock_tts.call_args.kwargs["index_rate"], 0.75)

            # 4. request_tts_wav omits VN overrides when not supplied and includes JP ones when supplied
            captured = {}

            class _FakeWavResp:
                headers = {"Content-Type": "audio/wav"}

                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    return False

                def read(self):
                    return b"RIFF0000"

            def _fake_open(req, timeout=45.0):
                captured["body"] = json.loads(req.data.decode("utf-8"))
                return _FakeWavResp()

            with patch("brain.app.device_bridge.urllib_request.urlopen", side_effect=_fake_open):
                request_tts_wav("http://127.0.0.1:8090", "Xin chào", preset="butler", language="vietnamese")
                self.assertNotIn("base_voice", captured["body"])
                request_tts_wav(
                    "http://127.0.0.1:8090",
                    "こんにちは",
                    preset="playful",
                    language="japanese",
                    base_voice="edge_ja_nanami",
                    pitch=0,
                    index_rate=0.75,
                )
                self.assertEqual(captured["body"]["base_voice"], "edge_ja_nanami")
                self.assertEqual(captured["body"]["language"], "japanese")

            # 5. load_env_file loads new vars without clobbering existing environment vars
            env_file = Path(tmp) / ".env"
            env_file.write_text('# comment\nRB_TEST_A="from_file"\nRB_TEST_EXISTING=override\n', encoding="utf-8")
            with patch.dict(os.environ, {"RB_TEST_EXISTING": "keep_me"}, clear=False):
                os.environ.pop("RB_TEST_A", None)
                load_env_file(str(env_file))
                self.assertEqual(os.environ.get("RB_TEST_A"), "from_file")
                self.assertEqual(os.environ.get("RB_TEST_EXISTING"), "keep_me")
                os.environ.pop("RB_TEST_A", None)


        # 6. validate_llm_action allowlist & clamping + memories CRUD + history DELETE
        self.assertEqual(
            validate_llm_action({"name": "bedlight.set_brightness", "params": {"pct": 140}}),
            {"name": "bedlight.set_brightness", "params": {"pct": 100}},
        )
        self.assertEqual(
            validate_llm_action({"name": "bedlight.scene", "params": {"scene": "sleep"}}),
            {"name": "bedlight.scene", "params": {"scene": "sleep"}},
        )
        self.assertIsNone(validate_llm_action({"name": "system.exec", "params": {"cmd": "rm -rf /"}}))
        self.assertIsNone(validate_llm_action({"name": "bedlight.scene", "params": {"scene": "invalid"}}))
        self.assertIsNone(validate_llm_action({"name": "bedlight.power", "params": {"on": None}}))
        self.assertIsNone(validate_llm_action({"name": "bedlight.power", "params": {"on": "maybe"}}))
        self.assertIsNone(validate_llm_action({"name": "bedlight.set_brightness", "params": {"pct": float("inf")}}))
        self.assertIsNone(validate_llm_action({"name": "bedlight.sleep_timer", "params": {"minutes": True}}))

        class _EmptyReplyResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                body = '{"reply":"","action":{"name":"bedlight.power","params":{"on":false}},"remember":"should not save"}'
                return json.dumps({"candidates": [{"content": {"parts": [{"text": body}]}}]}).encode("utf-8")

        with patch("brain.app.llm_anna.urllib_request.urlopen", return_value=_EmptyReplyResp()):
            bi_empty = ask_gemini_anna_bilingual("hi", [], {}, api_key="k", language="vi")
        self.assertIsNone(bi_empty["action"])
        self.assertEqual(bi_empty["remember"], "")

        with tempfile.TemporaryDirectory() as tmp2:
            db_path = os.path.join(tmp2, "mem.db")
            m1 = add_memory(db_path, "nomiap thích uống trà sữa ít đường", source="auto")
            self.assertIsNotNone(m1)
            self.assertIsNone(add_memory(db_path, "  nomiap thích uống trà sữa ít đường  ", source="manual"))
            self.assertEqual(len(list_memories(db_path)), 1)
            self.assertTrue(delete_memory(db_path, m1["id"]))
            self.assertEqual(len(list_memories(db_path)), 0)

            cfg2 = BrainConfig(
                bedlight_url="",
                tts_worker_url="",
                gemini_api_key="test-key",
                room_brain_token="",
                fft_stream_enabled=False,
                sqlite_path=db_path,
                voice_cache_dir=os.path.join(tmp2, "vc"),
            )
            tc2 = TestClient(create_app(cfg2))
            mc = tc2.post("/api/memories", json={"fact": "nomiap hay học khuya"})
            self.assertEqual(mc.status_code, 200)
            mid = mc.json()["saved"]["id"]
            with patch(
                "brain.app.main.ask_gemini_anna_bilingual",
                return_value={
                    "speak_text": "Để mình bật quạt cho mát nha.",
                    "subtitle_text": "Để mình bật quạt cho mát nha.",
                    "preset": "butler",
                    "language": "vi",
                    "action": {"name": "bedlight.fan", "params": {"on": True}},
                    "remember": "nomiap hay thấy nóng ban đêm",
                },
            ):
                r_act = tc2.post("/api/voice/text", json={"text": "nóng quá trời", "language": "vi", "speak": False, "hour_override": 14})
            self.assertEqual(r_act.status_code, 200)
            self.assertEqual(r_act.json()["action"], "bedlight.fan")
            self.assertEqual(r_act.json()["remembered_fact"], "nomiap hay thấy nóng ban đêm")
            self.assertEqual(len(tc2.get("/api/voice/history").json()["turns"]), 2)
            self.assertEqual(tc2.delete("/api/voice/history").json()["deleted"], 2)
            # Memories survive clearing short-term chat history!
            self.assertEqual(len(tc2.get("/api/memories").json()["memories"]), 2)
            self.assertEqual(tc2.delete(f"/api/memories/{mid}").status_code, 200)
            self.assertEqual(clear_chat_turns(db_path), 0)

    def test_alert_cooldown_telemetry_gating_and_tray_helpers(self):
        # 1. Room telemetry omitted on casual chat, included on room queries
        self.assertFalse(room_query_relevant("hôm nay bạn ăn gì chưa"))
        self.assertFalse(room_query_relevant("hello anna"))
        self.assertTrue(room_query_relevant("nóng quá trời"))
        self.assertTrue(room_query_relevant("CO2 bao nhiêu rồi"))

        # 2. Alert cooldowns: CO2 >= 1200 (1x / 30m), late night 00:30-04:59 (1x / 60m)
        state_map: dict[str, float] = {}
        dt_late = datetime(2026, 12, 20, 1, 15)
        h1 = evaluate_alert_hints({"co2_ppm": 1350}, dt_late, 100.0, state_map)
        self.assertEqual(len(h1), 2)
        self.assertEqual(evaluate_alert_hints({"co2_ppm": 1350}, dt_late, 500.0, state_map), [])
        # After 31 min -> only CO2 fires again
        h2 = evaluate_alert_hints({"co2_ppm": 1350}, dt_late, 100.0 + 1860.0, state_map)
        self.assertEqual(len(h2), 1)
        self.assertIn("CO2", h2[0])
        # After 61 min -> late night fires again too (CO2 still on cooldown from +1860s -> 1800s elapsed!)
        h3 = evaluate_alert_hints({"co2_ppm": 1350}, dt_late, 100.0 + 3660.0, state_map)
        self.assertEqual(len(h3), 2)
        # 06:00 -> no late-night hint
        self.assertEqual(evaluate_alert_hints({"co2_ppm": 800}, datetime(2026, 12, 20, 6, 0), 9999.0, {}), [])

        # 3. Tray icon + single instance helper
        import anna_tray
        img = anna_tray.build_tray_icon_image(True, False)
        self.assertEqual(img.size, (64, 64))
        s1 = anna_tray.acquire_single_instance(port=0)
        self.assertIsNotNone(s1)
        try:
            used_port = s1.getsockname()[1]
            self.assertIsNone(anna_tray.acquire_single_instance(port=used_port))
        finally:
            s1.close()

    def test_transcribe_endpoint_and_mime_normalization(self):
        self.assertEqual(normalize_audio_mime("audio/webm;codecs=opus"), "audio/webm")
        self.assertEqual(normalize_audio_mime("audio/x-wav"), "audio/wav")
        self.assertEqual(normalize_audio_mime("application/octet-stream"), "audio/webm")

        captured = {}

        class _FakeTrResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps(
                    {
                        "candidates": [
                            {
                                "content": {
                                    "parts": [
                                        {
                                            "text": "Bật đèn ngủ giúp mình",
                                            "audioTranscription": {"text": "Bật đèn ngủ giúp mình"},
                                        }
                                    ]
                                }
                            }
                        ]
                    }
                ).encode("utf-8")

        def _fake_open(req, timeout=20.0):
            captured["url"] = req.full_url
            captured["body"] = json.loads(req.data.decode("utf-8"))
            return _FakeTrResp()

        with patch("brain.app.llm_anna.urllib_request.urlopen", side_effect=_fake_open):
            txt = transcribe_audio_gemini(b"fake-opus", "audio/webm;codecs=opus", api_key="k", model="gemini-3.5-transcribe")
        self.assertEqual(txt, "Bật đèn ngủ giúp mình")
        self.assertIn("gemini-3.5-transcribe", captured["url"])
        inline = captured["body"]["contents"][0]["parts"][1]["inlineData"]
        self.assertEqual(inline["mimeType"], "audio/webm")

        with tempfile.TemporaryDirectory() as tmp:
            # Missing key -> 503
            tc_nokey = TestClient(
                create_app(
                    BrainConfig(
                        bedlight_url="",
                        tts_worker_url="",
                        gemini_api_key="",
                        room_brain_token="",
                        fft_stream_enabled=False,
                        sqlite_path=os.path.join(tmp, "a.db"),
                        voice_cache_dir=os.path.join(tmp, "va"),
                    )
                )
            )
            self.assertEqual(tc_nokey.post("/api/voice/transcribe", content=b"abc").status_code, 503)

            # Empty -> 400, >5MB -> 413, valid -> 200
            tc = TestClient(
                create_app(
                    BrainConfig(
                        bedlight_url="",
                        tts_worker_url="",
                        gemini_api_key="test-key",
                        room_brain_token="",
                        fft_stream_enabled=False,
                        sqlite_path=os.path.join(tmp, "b.db"),
                        voice_cache_dir=os.path.join(tmp, "vb"),
                    )
                )
            )
            self.assertEqual(tc.post("/api/voice/transcribe", content=b"").status_code, 400)
            self.assertEqual(tc.post("/api/voice/transcribe", content=b"x" * (5 * 1024 * 1024 + 1)).status_code, 413)
            with patch("brain.app.main.transcribe_audio_gemini", return_value="Chào Anna"):
                r = tc.post("/api/voice/transcribe?lang=vi", content=b"RIFF0000", headers={"Content-Type": "audio/wav"})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["text"], "Chào Anna")

    def test_voice_cache_lru_size_and_count_eviction(self):
        from brain.app.storage import prune_wav_cache_lru, touch_wav_cache_entry
        import server as tts_server

        for label, pruner, toucher in (
            ("brain", prune_wav_cache_lru, touch_wav_cache_entry),
            ("tts", tts_server.prune_wav_cache_lru, tts_server.touch_wav_cache_entry),
        ):
            with self.subTest(module=label), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                outside = root.parent / f"_outside_{label}_{os.getpid()}.wav"
                outside.write_bytes(b"0" * 512)
                try:
                    c1 = root / "a1.wav"
                    c2 = root / "a2.wav"
                    c3 = root / "a3.wav"
                    c4 = root / "a4.wav"
                    tmp_in_flight = root / "_tmp_raw_123.wav"
                    dot_tmp = root / "partial.wav.abc.tmp"
                    non_wav = root / "readme.txt"
                    for f, sz, mtime in (
                        (c1, 100, 1000),
                        (c2, 100, 2000),
                        (c3, 100, 3000),
                        (c4, 100, 4000),
                        (tmp_in_flight, 500, 500),
                        (dot_tmp, 500, 500),
                        (non_wav, 500, 500),
                    ):
                        f.write_bytes(b"x" * sz)
                        os.utime(f, (mtime, mtime))

                    # Touch oldest file (c1) so it becomes MRU; c2 must be evicted first on count limit
                    toucher(c1)
                    deleted_cnt = pruner(root, max_bytes=10_000, max_files=3)
                    self.assertEqual(deleted_cnt, 1)
                    self.assertTrue(c1.is_file())
                    self.assertFalse(c2.is_file())
                    self.assertTrue(c3.is_file())
                    self.assertTrue(c4.is_file())

                    # Size limit eviction with protect_paths preserving c3 even though it's older than c4
                    deleted_sz = pruner(root, max_bytes=200, max_files=100, protect_paths=(c3,))
                    self.assertEqual(deleted_sz, 1)
                    self.assertTrue(c3.is_file())
                    self.assertFalse(c4.is_file())
                    self.assertTrue(c1.is_file())

                    # Non-cache/temp/outside files untouched
                    self.assertTrue(tmp_in_flight.is_file())
                    self.assertTrue(dot_tmp.is_file())
                    self.assertTrue(non_wav.is_file())
                    self.assertTrue(outside.is_file())
                finally:
                    outside.unlink(missing_ok=True)

    def test_phase2_defaults_shared_settings_and_tray_restart_markers(self):
        import anna_tray
        import desktop_app
        import desktop_pet
        import server as tts_server

        self.assertFalse(BrainConfig().start_minimized)
        self.assertFalse(desktop_app.load_local_desktop_settings(Path("nonexistent_settings_xyz.json"))["start_minimized"])
        self.assertEqual(tts_server.VoiceTuningPreset().base_voice, "myduyen")
        self.assertEqual(tts_server.PresetSaveRequest().base_voice, "myduyen")

        # Verify Pet taskbar hiding uses pure Win32 WS_EX_TOOLWINDOW | ~WS_EX_APPWINDOW
        # (never mutating WinForms ShowInTaskbar after EnsureCoreWebView2Async, which causes E_ABORT).
        pet_src = (REPO_ROOT / "desktop_pet.py").read_text(encoding="utf-8")
        self.assertIn("def hide_form_from_taskbar", pet_src)
        self.assertIn("win.events.before_show += _on_before_show", pet_src)
        self.assertNotIn("native.ShowInTaskbar = False", pet_src)
        self.assertIn("ws_ex_appwindow = 0x00040000", pet_src)
        self.assertIn("style &= ~ws_ex_appwindow", pet_src)

        # Verify apply_win32_transparency re-fetches live HWND and does not mutate ShowInTaskbar
        fake_handle_state = {"val": 22222}

        class _FakeHandle:
            def ToInt64(self):
                return fake_handle_state["val"]

        class _FakeNative:
            def __init__(self):
                self._show_in_taskbar = True
                self.BackColor = None
                self.InvokeRequired = False
                self.webview = types.SimpleNamespace(DefaultBackgroundColor=None)

            @property
            def ShowInTaskbar(self):
                return self._show_in_taskbar

            @ShowInTaskbar.setter
            def ShowInTaskbar(self, val):
                raise AssertionError("Must not mutate WinForms ShowInTaskbar (triggers RecreateHandle E_ABORT)")

            @property
            def Handle(self):
                return _FakeHandle()

        fake_win = types.SimpleNamespace(native=_FakeNative())
        dwm_hwnds: list[int] = []

        class _FakeDwm:
            def DwmExtendFrameIntoClientArea(self, hwnd_arg, _margins_ptr):
                dwm_hwnds.append(int(hwnd_arg.value))
                return 0

        fake_clr = types.ModuleType("clr")
        fake_sys = types.ModuleType("System")
        fake_sys.Action = lambda fn: fn
        fake_drawing = types.ModuleType("System.Drawing")
        fake_drawing.Color = types.SimpleNamespace(FromArgb=lambda *a: a, Transparent="transparent")
        with (
            patch.object(desktop_pet.sys, "platform", "win32"),
            patch.object(desktop_pet, "_get_win32_dwmapi", return_value=_FakeDwm()),
            patch.dict(sys.modules, {"clr": fake_clr, "System": fake_sys, "System.Drawing": fake_drawing}),
        ):
            self.assertTrue(desktop_pet.apply_win32_transparency(fake_win, 11111))
            self.assertTrue(fake_win.native.ShowInTaskbar)
            self.assertEqual(dwm_hwnds, [22222])

        captured_ps: list[str] = []
        def _fake_run(cmd, **_kw):
            captured_ps.append(cmd[-1])
            return types.SimpleNamespace(returncode=0, stdout="")

        with (
            patch.object(anna_tray.os, "name", "nt"),
            patch.object(anna_tray.subprocess, "run", side_effect=_fake_run),
        ):
            self.assertFalse(anna_tray._stop_external_uvicorn_on_port(8090, "server:app"))
            self.assertTrue(captured_ps)
            self.assertIn("^(python|uvicorn)", captured_ps[0])
            self.assertIn(r'(?:^|[\s"\x27=])server:app(?:$|[\s"\x27])', captured_ps[0])

        # Verify desktop_app passes UTF-8 env when redirecting pet.log
        da_src = (REPO_ROOT / "desktop_app.py").read_text(encoding="utf-8")
        self.assertIn('pet_env["PYTHONIOENCODING"] = "utf-8"', da_src)
        self.assertIn('pet_env["PYTHONUTF8"] = "1"', da_src)

        # Verify ManagedService.restart handles external uvicorn only when unmanaged + port open
        svc = anna_tray.ManagedService(
            name="TestBrain",
            port=8080,
            cmd=["python"],
            cwd=REPO_ROOT,
            log_path=REPO_ROOT / "data" / "logs" / "test.log",
            cmd_match_marker="brain.app.main:app",
        )
        with (
            patch.object(svc, "is_managed_running", return_value=False),
            patch.object(svc, "stop"),
            patch.object(svc, "start", return_value=True) as mock_start,
            patch("anna_tray.is_port_open", side_effect=[True, False]),
            patch("anna_tray._stop_external_uvicorn_on_port", return_value=True) as mock_ext_stop,
        ):
            self.assertTrue(svc.restart())
            mock_ext_stop.assert_called_once_with(8080, "brain.app.main:app")
            mock_start.assert_called_once()

        # Verify /api/desktop/settings persists quiet_mode & active_session_id and rejects bad session IDs
        with tempfile.TemporaryDirectory() as tmp:
            tc = TestClient(
                create_app(
                    BrainConfig(
                        bedlight_url="",
                        tts_worker_url="",
                        gemini_api_key="",
                        room_brain_token="",
                        fft_stream_enabled=False,
                        sqlite_path=os.path.join(tmp, "s.db"),
                        voice_cache_dir=os.path.join(tmp, "vc"),
                        desktop_settings_path=os.path.join(tmp, "ds.json"),
                    )
                )
            )
            init_s = tc.get("/api/desktop/settings").json()["settings"]
            self.assertFalse(init_s["start_minimized"])
            self.assertFalse(init_s["quiet_mode"])
            self.assertEqual(init_s["active_session_id"], "default")

            bad = tc.post("/api/desktop/settings", json={"active_session_id": "incog_abc123"})
            self.assertEqual(bad.status_code, 400)
            bad2 = tc.post("/api/desktop/settings", json={"active_session_id": "../evil"})
            self.assertEqual(bad2.status_code, 400)

            upd = tc.post(
                "/api/desktop/settings",
                json={"start_minimized": True, "quiet_mode": True, "active_session_id": "sess_abc123"},
            )
            self.assertEqual(upd.status_code, 200)
            got = tc.get("/api/desktop/settings").json()["settings"]
            self.assertTrue(got["start_minimized"])
            self.assertTrue(got["quiet_mode"])
            self.assertEqual(got["active_session_id"], "sess_abc123")


if __name__ == "__main__":
    unittest.main()
