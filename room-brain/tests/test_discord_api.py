import base64
from dataclasses import asdict
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
TTS_DIR = REPO_ROOT / "tts_worker"
for p in (str(REPO_ROOT), str(TTS_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from discord_audio_engine import DiscordAppConfig, SoundboardStore, VoiceModeState  # noqa: E402
import server as tts_server  # noqa: E402


class _MockDiscordEngine:
    """In-memory mock of DiscordVoiceEngine for deterministic API tests (zero audio hardware)."""

    def __init__(self, tmp_dir: Path) -> None:
        self.cfg = DiscordAppConfig()
        self.soundboard = SoundboardStore(
            json_path=tmp_dir / "sb.json",
            wav_dir=tmp_dir / "sb_wav",
        )
        self.mode = VoiceModeState()
        self.streams_active = False
        self.hotkeys_enabled = False
        self.has_vbcable = True
        self.actions_called: list[str] = []
        self.tts_calls: list[tuple[str, str]] = []

    def get_status_snapshot(self):
        txt, col = self.mode.mode_badge
        return {
            "streams_active": self.streams_active,
            "hotkeys_enabled": self.hotkeys_enabled,
            "has_vbcable": self.has_vbcable,
            "mode_badge": txt,
            "mode_color": col,
            "live_enabled": self.mode.live_enabled,
            "ptt_recording": self.mode.ptt_recording,
            "monitor_enabled": self.cfg.monitor_enabled,
            "vu_db": -32.0,
            "effective_gate_db": -46.0,
            "noise_floor_db": -58.0,
            "gate_open": True,
            "last_latency_sec": 0.42,
            "status_message": "Mock Ready",
        }

    def get_level_meters(self):
        return self.get_status_snapshot()

    def get_devices(self):
        return {
            "devices": [
                {"id": 1, "name": "USB Mic", "kind": "input", "hostapi": "Windows WASAPI"},
                {"id": 2, "name": "CABLE Input (VB-Audio Virtual Cable)", "kind": "output", "hostapi": "Windows WASAPI"},
            ],
            "selected": {"mic_in_id": 1, "discord_out_id": 2, "monitor_out_id": None},
            "has_vbcable": True,
        }

    def refresh_devices(self):
        self.actions_called.append("refresh_devices")
        return self.get_devices()

    def get_config_dict(self):
        return asdict(self.cfg)

    def update_config(self, patch_data):
        if "live_delay_ms" in patch_data:
            self.cfg.live_delay_ms = max(280, min(900, int(patch_data["live_delay_ms"])))
        if "pitch" in patch_data:
            try:
                p = int(patch_data["pitch"])
            except (TypeError, ValueError) as exc:
                raise ValueError("Invalid numeric value for 'pitch'") from exc
            self.cfg.pitch = max(-16, min(16, p))
        return self.get_config_dict()

    def start_streams(self):
        self.streams_active = True
        self.actions_called.append("start_streams")

    def stop_streams(self):
        self.streams_active = False
        self.actions_called.append("stop_streams")

    def start_hotkeys(self):
        self.hotkeys_enabled = True
        self.actions_called.append("start_hotkeys")

    def stop_hotkeys(self):
        self.hotkeys_enabled = False
        self.actions_called.append("stop_hotkeys")

    def set_live(self, enabled):
        self.mode.set_live(enabled)
        self.actions_called.append(f"live:{enabled}")

    def toggle_live(self):
        self.mode.set_live(not self.mode.live_enabled)

    def set_monitor(self, enabled):
        self.cfg.monitor_enabled = bool(enabled)

    def toggle_monitor(self):
        self.cfg.monitor_enabled = not self.cfg.monitor_enabled

    def start_ptt(self):
        self.mode.start_ptt()

    def stop_ptt_and_send(self):
        self.mode.stop_ptt()

    def panic_stop(self):
        self.mode.panic_stop()
        self.actions_called.append("panic_stop")

    def test_monitor_tone(self):
        self.actions_called.append("test_tone")

    def speak_tts(self, text, language="vietnamese", speed=None):
        self.tts_calls.append((text, language))

    def play_soundboard_item(self, item_id, force_regen=False):
        self.actions_called.append(f"play:{item_id}:{force_regen}")

    def precache_soundboard_item(self, item_id, force_regen=False):
        self.actions_called.append(f"precache_item:{item_id}:{force_regen}")

    def precache_all_soundboard(self):
        self.actions_called.append("precache")

    def import_audio_clip_sync(self, label, src_path, run_rvc=False):
        assert Path(src_path).is_file(), "Temporary upload file deleted before synchronous import!"
        self.actions_called.append(f"import_sync:{label}:{run_rvc}")
        return self.soundboard.add_file_item(label, Path(src_path).read_bytes())

    def import_audio_clip(self, label, src_path, run_rvc=False):
        raise AssertionError("Upload API must use synchronous import_audio_clip_sync before TemporaryDirectory cleanup")


class DiscordApiTests(unittest.TestCase):
    def test_discord_api_auth_controls_sse_and_soundboard_crud(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            mock_eng = _MockDiscordEngine(tmp_path)
            app = tts_server.create_tts_app(
                backend="stub",
                preset_path=tmp_path / "preset.json",
                cache_dir=tmp_path / "cache",
                discord_engine=mock_eng,
            )
            client = TestClient(app)

            with patch.dict(os.environ, {"ROOM_BRAIN_TOKEN": "dc-secret"}, clear=False):
                hdrs = {"Authorization": "Bearer dc-secret"}
                # Auth enforced
                self.assertEqual(client.get("/discord/status").status_code, 401)
                self.assertEqual(client.post("/discord/mode", json={"action": "live_on"}).status_code, 401)

                # Devices & Config
                devs = client.get("/discord/devices", headers=hdrs)
                self.assertEqual(devs.status_code, 200)
                self.assertTrue(devs.json()["has_vbcable"])

                cfg_up = client.post("/discord/config", headers=hdrs, json={"live_delay_ms": 9999, "pitch": 10})
                self.assertEqual(cfg_up.status_code, 200)
                self.assertEqual(cfg_up.json()["config"]["live_delay_ms"], 900)
                self.assertEqual(cfg_up.json()["config"]["pitch"], 10)
                # Malformed numeric value returns 400 (never 500)
                self.assertEqual(client.post("/discord/config", headers=hdrs, json={"pitch": "not-a-number"}).status_code, 400)

                # Mode toggles auto-start streams & panic stop resets
                m1 = client.post("/discord/mode", headers=hdrs, json={"action": "live_on"})
                self.assertEqual(m1.status_code, 200)
                self.assertTrue(m1.json()["status"]["streams_active"])
                self.assertTrue(m1.json()["status"]["live_enabled"])

                m2 = client.post("/discord/mode", headers=hdrs, json={"action": "panic_stop"})
                self.assertEqual(m2.status_code, 200)
                self.assertFalse(m2.json()["status"]["live_enabled"])

                # SSE VU meter stream
                ev_resp = client.get("/discord/events?hz=20&max_events=2", headers=hdrs)
                self.assertEqual(ev_resp.status_code, 200)
                self.assertGreaterEqual(ev_resp.text.count("event: meter"), 2)

                # Quick TTS
                tts_r = client.post("/discord/tts", headers=hdrs, json={"text": "Hello Discord!", "language": "vietnamese"})
                self.assertEqual(tts_r.status_code, 200)
                self.assertEqual(mock_eng.tts_calls, [("Hello Discord!", "vietnamese")])

                # Soundboard CRUD (text + upload + play + delete)
                sb_add = client.post(
                    "/discord/soundboard/text",
                    headers=hdrs,
                    json={"label": "Test Cue", "text": "Xin chào mọi người", "language": "vietnamese", "pregenerate": False},
                )
                self.assertEqual(sb_add.status_code, 200)
                new_id = sb_add.json()["item"]["id"]

                self.assertEqual(client.post(f"/discord/soundboard/{new_id}/play", headers=hdrs).status_code, 200)
                self.assertEqual(client.post("/discord/soundboard/nonexistent/play", headers=hdrs).status_code, 404)

                fake_wav = b"RIFF0000WAVEfmt " + b"\x00" * 40
                up_r = client.post(
                    "/discord/soundboard/upload",
                    headers=hdrs,
                    json={"label": "Upload Clip", "filename": "clip.wav", "data_b64": base64.b64encode(fake_wav).decode("ascii")},
                )
                self.assertEqual(up_r.status_code, 200)
                self.assertTrue(any(it["label"] == "Upload Clip" for it in up_r.json()["items"]))

                # Invalid base64 rejected with 400
                bad_up = client.post(
                    "/discord/soundboard/upload",
                    headers=hdrs,
                    json={"label": "Bad", "filename": "x.wav", "data_b64": "!!!not-base64!!!"},
                )
                self.assertEqual(bad_up.status_code, 400)

                # Soundboard text with pregenerate=True must precache silently, NEVER play live into Discord
                sb_pre = client.post(
                    "/discord/soundboard/text",
                    headers=hdrs,
                    json={"label": "Silent Cue", "text": "Chuẩn bị sẵn", "language": "vietnamese", "pregenerate": True},
                )
                self.assertEqual(sb_pre.status_code, 200)
                silent_id = sb_pre.json()["item"]["id"]
                self.assertIn(f"precache_item:{silent_id}:True", mock_eng.actions_called)
                self.assertNotIn(f"play:{silent_id}:True", mock_eng.actions_called)

                # Non-WAV upload uses synchronous import before TemporaryDirectory cleanup
                up_mp3 = client.post(
                    "/discord/soundboard/upload",
                    headers=hdrs,
                    json={"label": "MP3 Clip", "filename": "clip.mp3", "data_b64": base64.b64encode(b"ID3FAKEAUDIO").decode("ascii")},
                )
                self.assertEqual(up_mp3.status_code, 200)
                self.assertIn("import_sync:MP3 Clip:False", mock_eng.actions_called)
                self.assertTrue(any(it["label"] == "MP3 Clip" for it in up_mp3.json()["items"]))

                self.assertEqual(client.delete(f"/discord/soundboard/{new_id}", headers=hdrs).status_code, 200)
                self.assertEqual(client.delete(f"/discord/soundboard/{new_id}", headers=hdrs).status_code, 404)


if __name__ == "__main__":
    unittest.main()
