import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib import error as urllib_error

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from brain.app.config import BrainConfig  # noqa: E402
from brain.app.context_hub import UserProfileStore, parse_user_profile_md  # noqa: E402
from brain.app.llm_anna import (  # noqa: E402
    _build_system_instruction,
    ask_gemini_anna_bilingual,
    select_gemini_model,
)
from brain.app.main import create_app  # noqa: E402


_SAMPLE_PROFILE = """# Hồ sơ cá nhân
> ghi chú bỏ qua

## Core
- Gọi người dùng là `nomiap`.
- SV năm 2 KT Điện - Điện tử.

## Chi tiết theo chủ đề

### Lab & Phần cứng
- DE10-Lite, MCP602, AD633, ZT-703S.

### Đua xe & Game
- Logitech G923, Assetto Corsa, Spa-Francorchamps.
"""


class ProfileAndRoutingTests(unittest.TestCase):
    def test_parse_and_mtime_reload_user_profile(self):
        parsed = parse_user_profile_md(_SAMPLE_PROFILE)
        self.assertIn("nomiap", parsed["core"])
        self.assertNotIn("DE10-Lite", parsed["core"])
        self.assertEqual(len(parsed["topics"]), 2)

        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "user_profile.md"
            p.write_text(_SAMPLE_PROFILE, encoding="utf-8")
            store = UserProfileStore(str(p))

            # Casual chat => 0 topic blocks
            self.assertEqual(store.match_topic_blocks("Hôm nay trời đẹp quá"), [])
            # Matching lab keyword => Lab section only
            lab_hits = store.match_topic_blocks("Mạch op-amp MCP602 bị nhiễu")
            self.assertEqual(len(lab_hits), 1)
            self.assertIn("ZT-703S", lab_hits[0])
            self.assertNotIn("Assetto Corsa", lab_hits[0])
            # Matching racing keyword => Racing section only
            f1_hits = store.match_topic_blocks("Chiến thuật lốp ở Spa sao?")
            self.assertEqual(len(f1_hits), 1)
            self.assertIn("G923", f1_hits[0])

            # Hot-reload on mtime update
            p.write_text(_SAMPLE_PROFILE.replace("ZT-703S.", "ZT-703S, FY6900."), encoding="utf-8")
            future = time.time() + 2.0
            os.utime(p, (future, future))
            lab_hits_2 = store.match_topic_blocks("Mạch test với FY6900")
            self.assertIn("FY6900", "\n".join(lab_hits_2))

    def test_profile_core_injected_into_system_instruction(self):
        txt = _build_system_instruction(
            lang="vi",
            room_context={},
            user_profile_core="Gọi người dùng là nomiap.",
        )
        self.assertIn("Gọi người dùng là nomiap.", txt)

    def test_select_gemini_model_modes_and_auto_heuristics(self):
        fast, smart = "gemini-3.5-flash-lite", "gemini-4-helium"
        self.assertEqual(select_gemini_model("chào bạn", "auto", fast, smart), (fast, "fast"))
        self.assertEqual(select_gemini_model("bật đèn 30%", "auto", fast, smart), (fast, "fast"))
        self.assertEqual(select_gemini_model("phân tích kỹ mạch op-amp", "auto", fast, smart), (smart, "smart"))
        self.assertEqual(select_gemini_model("chào bạn", "smart", fast, smart), (smart, "smart"))
        self.assertEqual(select_gemini_model("phân tích kỹ FPGA Verilog", "fast", fast, smart), (fast, "fast"))
        self.assertEqual(select_gemini_model("a" * 200, "auto", fast, smart), (smart, "smart"))

    def test_ask_gemini_anna_bilingual_falls_back_from_smart_to_fast(self):
        called_urls = []

        class _FakeResp:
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
                                            "text": json.dumps(
                                                {"reply": "Trả lời bằng fast fallback.", "emotion": "butler", "action": None, "remember": None}
                                            )
                                        }
                                    ]
                                }
                            }
                        ]
                    }
                ).encode("utf-8")

        def fake_urlopen(req, timeout=12.0):
            called_urls.append(req.full_url)
            if "gemini-4-helium" in req.full_url:
                raise urllib_error.URLError("quota or temporary failure")
            return _FakeResp()

        with patch("brain.app.llm_anna.urllib_request.urlopen", side_effect=fake_urlopen):
            res = ask_gemini_anna_bilingual(
                user_text="phân tích kỹ mạch",
                history=[],
                room_context={},
                api_key="test-key",
                language="vi",
                model="gemini-4-helium",
                fallback_model="gemini-3.5-flash-lite",
                model_tier="smart",
            )
        self.assertEqual(len(called_urls), 2)
        self.assertIn("gemini-4-helium", called_urls[0])
        self.assertIn("gemini-3.5-flash-lite", called_urls[1])
        self.assertEqual(res["model_used"], "gemini-3.5-flash-lite")
        self.assertEqual(res["model_tier"], "fast")
        self.assertEqual(res["reply_text"] if "reply_text" in res else res["subtitle_text"], "Trả lời bằng fast fallback.")

    def test_api_health_and_voice_text_expose_model_used_and_profile(self):
        with tempfile.TemporaryDirectory() as tmp:
            prof = Path(tmp) / "user_profile.md"
            prof.write_text(_SAMPLE_PROFILE, encoding="utf-8")
            cfg = BrainConfig(
                sqlite_path=str(Path(tmp) / "brain.db"),
                voice_cache_dir=str(Path(tmp) / "cache"),
                pc_tools_path=str(Path(tmp) / "pc_tools.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv.json"),
                user_profile_path=str(prof),
                bedlight_url="",
                tts_worker_url="",
                gemini_api_key="fake-key",
                gemini_model="gemini-3.5-flash-lite",
                gemini_smart_model="gemini-4-helium",
                room_brain_token="",
            )
            app = create_app(cfg)
            client = TestClient(app)

            h = client.get("/health").json()
            self.assertTrue(h["profile_loaded"])
            self.assertEqual(h["gemini_model"], "gemini-3.5-flash-lite")
            self.assertEqual(h["gemini_smart_model"], "gemini-4-helium")

            fake_bi = {
                "speak_text": "Ok",
                "subtitle_text": "Ok",
                "preset": "butler",
                "language": "vi",
                "action": None,
                "remember": "",
                "model_used": "gemini-4-helium",
                "model_tier": "smart",
            }
            with patch("brain.app.main.ask_gemini_anna_bilingual", return_value=fake_bi) as mock_llm:
                r = client.post("/api/voice/text", json={"text": "chào bạn", "model_mode": "smart", "speak": False})
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertEqual(body["model_used"], "gemini-4-helium")
            self.assertEqual(body["model_tier"], "smart")
            self.assertEqual(mock_llm.call_args.kwargs["model"], "gemini-4-helium")
            self.assertIn("nomiap", mock_llm.call_args.kwargs["user_profile_core"])


if __name__ == "__main__":
    unittest.main()
