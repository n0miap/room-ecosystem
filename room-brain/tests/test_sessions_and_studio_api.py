from contextlib import closing
import base64
from datetime import datetime
import json
import os
from pathlib import Path
import socket
import sqlite3
import sys
import tempfile
import threading
import unittest
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from brain.app.config import BrainConfig  # noqa: E402
from brain.app.llm_anna import (  # noqa: E402
    ask_gemini_anna_stream,
    parse_slash_and_context_tags,
    sanitize_attachments_for_gemini,
    strip_markdown_for_tts,
)
from brain.app.main import create_app  # noqa: E402
from brain.app.pc_tools import PcToolsManager  # noqa: E402
from brain.app.storage import (  # noqa: E402
    add_memory,
    append_chat_turn,
    branch_session,
    create_session,
    export_memories,
    get_session_turns,
    get_token_usage_summary,
    import_memories,
    init_db,
    list_audit_log,
    list_memories,
    list_sessions,
    record_token_usage,
    search_sessions_and_turns,
    update_memory,
)
import desktop_app  # noqa: E402
import desktop_pet  # noqa: E402


def _parse_sse_events(raw_text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in raw_text.split("\n\n"):
        block = block.strip()
        if not block:
            continue
        ev = "message"
        data_lines = []
        for ln in block.splitlines():
            if ln.startswith("event:"):
                ev = ln[6:].strip()
            elif ln.startswith("data:"):
                data_lines.append(ln[5:].strip())
        if data_lines:
            try:
                events.append((ev, json.loads("\n".join(data_lines))))
            except ValueError:
                pass
    return events


class SessionsAndStudioApiTests(unittest.TestCase):
    def test_legacy_db_migration_preserves_all_rows_and_backfills_default_session(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = str(Path(tmp) / "legacy.db")
            with closing(sqlite3.connect(db)) as conn:
                with conn:
                    conn.execute(
                        "CREATE TABLE chat_turns (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, action TEXT DEFAULT '')"
                    )
                    conn.execute(
                        "CREATE TABLE memories (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, fact TEXT NOT NULL, source TEXT DEFAULT 'auto')"
                    )
                    conn.execute("INSERT INTO chat_turns (ts, role, text, action) VALUES ('2026-12-01T10:00:00', 'user', 'Xin chào cũ', '')")
                    conn.execute("INSERT INTO chat_turns (ts, role, text, action) VALUES ('2026-12-01T10:00:02', 'assistant', 'Chào bạn cũ!', '')")
                    conn.execute("INSERT INTO memories (ts, fact, source) VALUES ('2026-12-01T10:00:02', 'nomiap thích uống cà phê sữa', 'manual')")

            init_db(db)
            sessions = list_sessions(db)
            self.assertEqual(len(sessions), 1)
            self.assertEqual(sessions[0]["id"], "default")
            self.assertEqual(sessions[0]["title"], "Lịch sử cũ")
            self.assertEqual(sessions[0]["turn_count"], 2)

            turns = get_session_turns(db, "default")
            self.assertEqual([t["text"] for t in turns], ["Xin chào cũ", "Chào bạn cũ!"])

            mems = list_memories(db)
            self.assertEqual(len(mems), 1)
            self.assertEqual(mems[0]["fact"], "nomiap thích uống cà phê sữa")
            self.assertEqual(mems[0]["category"], "general")
            self.assertFalse(mems[0]["pinned"])

    def test_pinned_memories_survive_fifo_eviction_and_export_import_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = str(Path(tmp) / "mem.db")
            init_db(db)
            p1 = add_memory(db, "nomiap là sinh viên Kỹ thuật Điện - Điện tử", source="manual", max_items=10, category="study", pinned=True)
            p2 = add_memory(db, "Phòng dùng ESP32-S3 Bedlight + FFT", source="manual", max_items=10, category="room", pinned=True)
            self.assertIsNotNone(p1)
            self.assertIsNotNone(p2)

            for i in range(25):
                add_memory(db, f"Ghi nhớ tạm thời số {i:02d}", source="auto", max_items=10, category="general", pinned=False)

            all_mems = list_memories(db, limit=100)
            pinned_facts = {m["fact"] for m in all_mems if m["pinned"]}
            unpinned_count = sum(1 for m in all_mems if not m["pinned"])
            self.assertEqual(pinned_facts, {"nomiap là sinh viên Kỹ thuật Điện - Điện tử", "Phòng dùng ESP32-S3 Bedlight + FFT"})
            self.assertEqual(unpinned_count, 10)

            # Filter by category
            study_mems = list_memories(db, category="study")
            self.assertEqual(len(study_mems), 1)
            self.assertEqual(study_mems[0]["id"], p1["id"])

            # Update memory fact & pin
            upd = update_memory(db, p2["id"], category="pc", pinned=True)
            self.assertEqual(upd["category"], "pc")

            # Export -> Import into fresh DB
            exported = export_memories(db)
            db2 = str(Path(tmp) / "mem_import.db")
            imp1 = import_memories(db2, exported)
            self.assertEqual(imp1["added"], len(exported))
            imp2 = import_memories(db2, exported)
            self.assertEqual(imp2["added"], 0)
            self.assertEqual(imp2["skipped"], len(exported))

    def test_multi_session_branch_search_and_token_usage_aggregation(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = str(Path(tmp) / "sess.db")
            s1 = create_session(db, title="Mạch Op-Amp")
            t1 = append_chat_turn(db, "user", "Thiết kế mạch khuếch đại đảo với MCP602", session_id=s1["id"])
            t2 = append_chat_turn(db, "assistant", "Gain = -R2/R1", session_id=s1["id"], model_used="gemini-4-helium")
            append_chat_turn(db, "user", "Câu hỏi sau không nằm trong nhánh", session_id=s1["id"])

            br = branch_session(db, s1["id"], up_to_turn_id=t2, new_title="Nhánh MCP602")
            self.assertIsNotNone(br)
            self.assertEqual(br["turn_count"], 2)
            br_turns = get_session_turns(db, br["id"])
            self.assertEqual(len(br_turns), 2)
            self.assertEqual(br_turns[0]["text"], "Thiết kế mạch khuếch đại đảo với MCP602")

            hits = search_sessions_and_turns(db, "MCP602")
            self.assertEqual(len(hits), 2)

            record_token_usage(db, "gemini-3.5-flash-lite", "chat_stream", 1000, 500, 0)
            record_token_usage(db, "gemini-4-helium", "chat_stream", 2000, 1000, 200)
            summary = get_token_usage_summary(db, days=14)
            self.assertEqual(summary["totals"]["calls"], 2)
            self.assertEqual(summary["totals"]["prompt_tokens"], 3000)
            self.assertEqual(summary["totals"]["output_tokens"], 1500)
            self.assertGreater(summary["totals"]["est_cost_usd"], 0.0)
            self.assertEqual(len(summary["by_model"]), 2)

    def test_slash_context_parser_attachments_and_stream_meta_stripping(self):
        p = parse_slash_and_context_tags("/den 45")
        self.assertEqual(p["rewritten_intent_text"], "chỉnh đèn 45%")
        self.assertIn("room", p["forced_tags"])

        p2 = parse_slash_and_context_tags("@lab @pc kiểm tra giúp mình")
        self.assertEqual(p2["forced_tags"], {"lab", "pc"})
        self.assertEqual(p2["effective_text"], "kiểm tra giúp mình")

        self.assertEqual(strip_markdown_for_tts("**Xin chào** `code` $$V=IR$$ ```py\nx=1\n```"), "Xin chào code")

        png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nFAKE").decode("ascii")
        parts, meta = sanitize_attachments_for_gemini([
            {"name": "circuit.png", "mime_type": "image/png", "data_b64": png_b64},
            {"name": "bad.exe", "mime_type": "application/x-msdownload", "data_b64": png_b64},
        ])
        self.assertEqual(len(parts), 1)
        self.assertEqual(meta[0]["name"], "circuit.png")

        # Streaming SSE parser strips <ANNA_META> cleanly before yielding deltas
        sse_lines = [
            'data: {"candidates":[{"content":{"parts":[{"text":"Chào bạn! "}]}}]}\n'.encode("utf-8"),
            'data: {"candidates":[{"content":{"parts":[{"text":"Đây là $V=IR$.\\n<ANNA_"}]}}]}\n'.encode("utf-8"),
            'data: {"candidates":[{"content":{"parts":[{"text":"META>{\\"emotion\\":\\"tease\\",\\"action\\":{\\"name\\":\\"bedlight.power\\",\\"params\\":{\\"on\\":true}},\\"remember\\":\\"nomiap đang học mạch điện\\"}</ANNA_META>"}]}}],"usageMetadata":{"promptTokenCount":120,"candidatesTokenCount":45}}\n'.encode("utf-8"),
        ]

        class _FakeStreamResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def __iter__(self):
                return iter(sse_lines)

        with patch("brain.app.llm_anna.urllib_request.urlopen", return_value=_FakeStreamResp()):
            evts = list(ask_gemini_anna_stream("test", [], {}, api_key="key", model="gemini-3.5-flash-lite"))

        deltas = "".join(e["text"] for e in evts if e["type"] == "delta")
        done = next(e for e in evts if e["type"] == "done")
        self.assertNotIn("<ANNA_META>", deltas)
        self.assertIn("Chào bạn!", deltas)
        self.assertIn("$V=IR$", deltas)
        self.assertEqual(done["preset"], "tease")
        self.assertEqual(done["action"], {"name": "bedlight.power", "params": {"on": True}})
        self.assertEqual(done["remember"], "nomiap đang học mạch điện")
        self.assertEqual(done["usage"]["prompt_tokens"], 120)

        # Lowercase <anna_meta> must also be stripped cleanly (case-insensitive)
        lower_lines = [
            'data: {"candidates":[{"content":{"parts":[{"text":"Xin chào nhé! <anna_meta>{\\"emotion\\":\\"night\\",\\"action\\":null,\\"remember\\":null}</anna_meta>"}]}}]}\n'.encode("utf-8"),
        ]

        class _LowerStreamResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def __iter__(self):
                return iter(lower_lines)

        with patch("brain.app.llm_anna.urllib_request.urlopen", return_value=_LowerStreamResp()):
            evts_low = list(ask_gemini_anna_stream("test", [], {}, api_key="key", model="gemini-3.5-flash-lite"))
        low_deltas = "".join(e["text"] for e in evts_low if e["type"] == "delta")
        low_done = next(e for e in evts_low if e["type"] == "done")
        self.assertNotIn("<anna_meta>", low_deltas.lower())
        self.assertEqual(low_done["preset"], "night")

        # Valid URL with '&' query params accepted; ';' still rejected
        # (checked inside test_pc_tools_whitelist_crud_validation_and_audit_log below)

    def test_pc_tools_whitelist_crud_validation_and_audit_log(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "workspace"
            ws_dir.mkdir()
            db_path = str(Path(tmp) / "audit.db")
            cfg_path = str(Path(tmp) / "pc_tools.json")
            pm = PcToolsManager(
                cfg_path,
                audit_fn=lambda a, s, p, src, sm: __import__("brain.app.storage", fromlist=["append_audit_log"]).append_audit_log(
                    db_path, a, s, source=src, params=p, result_summary=sm
                ),
            )
            pm.update_dirs(workspace_dirs=[str(ws_dir)])

            # Valid app CRUD (including URL with '&' query params)
            saved_app = pm.upsert_app({"id": "my_docs", "label": "Docs", "kind": "url", "target": "https://example.com/watch?v=1&t=30s"})
            self.assertEqual(saved_app["id"], "my_docs")
            self.assertIn("my_docs", pm.get_apps_by_id())
            self.assertTrue(pm.delete_app("my_docs"))

            # Reject shell interpreters & metacharacters
            with self.assertRaises(ValueError):
                pm.upsert_app({"id": "bad_ps", "label": "PS", "kind": "command", "target": "powershell.exe"})
            with self.assertRaises(ValueError):
                pm.upsert_app({"id": "bad_meta", "label": "Bad", "kind": "url", "target": "https://x.com;calc"})
            with self.assertRaises(ValueError):
                pm.upsert_script({"id": "bad_cmd", "label": "Cmd", "argv": ["cmd.exe", "/c", "dir"], "cwd": str(ws_dir)})
            with self.assertRaises(ValueError):
                pm.upsert_script({"id": "outside_cwd", "label": "Out", "argv": ["node", "--version"], "cwd": str(Path(tmp))})

            # Valid shell=False script inside workspace_dirs
            sc = pm.upsert_script({"id": "node_ver", "label": "Node Version", "argv": ["node", "--version"], "cwd": str(ws_dir)})
            self.assertEqual(sc["id"], "node_ver")
            self.assertTrue(pm.delete_script("node_ver"))

            logs = list_audit_log(db_path, limit=50)
            self.assertGreaterEqual(len(logs), 4)
            self.assertTrue(any(e["action"] == "pc.whitelist_script.upsert" for e in logs))

    def test_studio_fastapi_endpoints_streaming_incognito_persona_bootstrap_and_avatar(self):
        with tempfile.TemporaryDirectory() as tmp:
            persona_file = Path(tmp) / "anna_persona.md"
            persona_file.write_text("# Anna Persona Test Content Long Enough To Pass Validation", encoding="utf-8")
            profile_file = Path(tmp) / "user_profile.md"
            profile_file.write_text("## Core\n- nomiap test\n\n## Chi tiết theo chủ đề\n### Lab\n- ESP32\n", encoding="utf-8")
            avatar_dir = Path(tmp) / "avatar"
            (avatar_dir / "anna").mkdir(parents=True)
            (avatar_dir / "anna" / "model.pmx").write_bytes(b"PMX \x00\x00\x00@")
            (avatar_dir / ".env").write_text("SECRET=nope", encoding="utf-8")

            cfg = BrainConfig(
                sqlite_path=str(Path(tmp) / "brain.db"),
                voice_cache_dir=str(Path(tmp) / "vcache"),
                pc_tools_path=str(Path(tmp) / "pc_tools.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv.json"),
                desktop_settings_path=str(Path(tmp) / "desktop_settings.json"),
                persona_path=str(persona_file),
                user_profile_path=str(profile_file),
                persona_backup_dir=str(Path(tmp) / "backups"),
                avatar_dir=str(avatar_dir),
                desktop_bootstrap_nonce="secret-launch-nonce-123",
                desktop_nonce_file=str(Path(tmp) / ".desktop_nonce"),
                bedlight_url="",
                tts_worker_url="",
                gemini_api_key="test-key",
                room_brain_token="bearer-tok-xyz",
                fft_stream_enabled=False,
            )
            client = TestClient(create_app(cfg))
            hdrs = {"Authorization": "Bearer bearer-tok-xyz"}

            # 1. Bootstrap nonce & proxy-header security
            self.assertEqual(client.get("/api/desktop/bootstrap").status_code, 403)
            self.assertEqual(client.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": "wrong"}).status_code, 403)
            self.assertEqual(
                client.get(
                    "/api/desktop/bootstrap",
                    headers={"X-Anna-Desktop-Nonce": "secret-launch-nonce-123", "CF-Connecting-IP": "1.2.3.4"},
                ).status_code,
                403,
            )
            boot = client.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": "secret-launch-nonce-123"})
            self.assertEqual(boot.status_code, 200)
            self.assertEqual(boot.json()["token"], "bearer-tok-xyz")
            self.assertIn("anna/model.pmx", boot.json()["avatar_models"])

            # 2. Avatar path confinement + local-only proxy/tunnel guard
            self.assertEqual(client.get("/api/avatar/anna/model.pmx").status_code, 200)
            self.assertEqual(
                client.get("/api/avatar/anna/model.pmx", headers={"CF-Connecting-IP": "1.2.3.4"}).status_code,
                403,
            )
            self.assertEqual(
                client.get("/api/avatar/anna/model.pmx", headers={"X-Forwarded-For": "1.2.3.4"}).status_code,
                403,
            )
            self.assertEqual(client.get("/api/avatar/.env").status_code, 403)
            self.assertIn(client.get("/api/avatar/../../brain.db").status_code, (403, 404))

            # 3. Persona & Profile CRUD + .bak backup + reset
            p_get = client.get("/api/persona", headers=hdrs)
            self.assertEqual(p_get.status_code, 200)
            self.assertGreater(p_get.json()["est_tokens"], 0)
            p_put = client.put("/api/persona", headers=hdrs, json={"content": "# Updated Anna Persona Content For Studio Testing"})
            self.assertEqual(p_put.status_code, 200)
            self.assertTrue(Path(p_put.json()["backup_path"]).is_file())
            self.assertEqual(client.post("/api/persona/reset", headers=hdrs).status_code, 200)

            pr_put = client.put("/api/profile", headers=hdrs, json={"content": "## Core\n- nomiap updated\n"})
            self.assertEqual(pr_put.status_code, 200)
            self.assertIn("nomiap updated", pr_put.json()["parsed"]["core"])

            # 4. Session CRUD + Streaming + Approval event + Auto-title
            s_res = client.post("/api/sessions", headers=hdrs, json={"title": "Cuộc trò chuyện mới"})
            self.assertEqual(s_res.status_code, 200)
            sid = s_res.json()["session"]["id"]

            def _fake_stream(*args, **kwargs):
                yield {"type": "delta", "text": "Mình đã tạo thẻ duyệt khóa máy."}
                yield {
                    "type": "done",
                    "reply_text": "Mình đã tạo thẻ duyệt khóa máy.",
                    "speak_text": "Mình đã tạo thẻ duyệt khóa máy.",
                    "subtitle_text": "Mình đã tạo thẻ duyệt khóa máy.",
                    "preset": "butler",
                    "language": "vi",
                    "action": {"name": "pc.lock", "params": {}},
                    "remember": "nomiap thích giao diện tối",
                    "model_used": "gemini-3.5-flash-lite",
                    "model_tier": "fast",
                    "usage": {"prompt_tokens": 80, "output_tokens": 20, "thinking_tokens": 0},
                }

            with patch("brain.app.main.ask_gemini_anna_stream", side_effect=_fake_stream):
                st_res = client.post(f"/api/sessions/{sid}/stream", headers=hdrs, json={"text": "Khóa máy tính giúp mình", "tts_enabled": False})
            self.assertEqual(st_res.status_code, 200)
            evts = _parse_sse_events(st_res.text)
            ev_names = [e[0] for e in evts]
            self.assertIn("meta", ev_names)
            self.assertIn("delta", ev_names)
            self.assertIn("approval", ev_names)
            self.assertIn("done", ev_names)
            done_payload = dict(evts)["done"]
            self.assertEqual(done_payload["session_title"], "Khóa máy tính giúp mình")
            self.assertEqual(done_payload["remembered_fact"], "nomiap thích giao diện tối")

            # Verify persisted turns + token usage + audit log
            turns_res = client.get(f"/api/sessions/{sid}/turns", headers=hdrs).json()
            self.assertEqual(len(turns_res["turns"]), 2)
            self.assertEqual(client.get("/api/usage/tokens", headers=hdrs).json()["totals"]["calls"], 1)
            self.assertGreaterEqual(len(client.get("/api/pc/audit", headers=hdrs).json()["entries"]), 1)

            # 5. Edit & Regenerate + /den slash command + Static mounts (/studio & /pwa)
            turn_list = turns_res["turns"]
            first_user_id = turn_list[0]["id"]
            with patch("brain.app.main.ask_gemini_anna_stream", side_effect=_fake_stream):
                ed_res = client.post(
                    f"/api/sessions/{sid}/stream",
                    headers=hdrs,
                    json={"text": "Tin nhắn đã sửa", "edit_from_turn_id": first_user_id, "tts_enabled": False},
                )
            self.assertEqual(ed_res.status_code, 200)
            after_edit = client.get(f"/api/sessions/{sid}/turns", headers=hdrs).json()["turns"]
            self.assertEqual(len(after_edit), 2)
            self.assertEqual(after_edit[0]["text"], "Tin nhắn đã sửa")

            with patch("brain.app.main.ask_gemini_anna_stream", side_effect=_fake_stream):
                reg_res = client.post(
                    f"/api/sessions/{sid}/stream",
                    headers=hdrs,
                    json={"text": "", "regenerate": True, "tts_enabled": False},
                )
            self.assertEqual(reg_res.status_code, 200)
            after_regen = client.get(f"/api/sessions/{sid}/turns", headers=hdrs).json()["turns"]
            self.assertEqual(len(after_regen), 2)
            self.assertEqual(after_regen[0]["text"], "Tin nhắn đã sửa")

            # Slash command /den 45 hits local_fast without calling Gemini
            slash_res = client.post(f"/api/sessions/{sid}/stream", headers=hdrs, json={"text": "/den 45", "tts_enabled": False})
            self.assertEqual(slash_res.status_code, 200)
            slash_done = dict(_parse_sse_events(slash_res.text))["done"]
            self.assertEqual(slash_done["route"], "local_fast")
            self.assertEqual(slash_done["action"], "bedlight.set_brightness")
            self.assertEqual(slash_done["params"]["pct"], 45)

            # Static mounts serve unified Desktop Studio (/studio/) & single-source PWA (/pwa/)
            self.assertEqual(client.get("/studio/").status_code, 200)
            self.assertEqual(client.get("/pwa/").status_code, 200)

            # 6. Incognito stream MUST NOT persist turns or memories
            with patch("brain.app.main.ask_gemini_anna_stream", side_effect=_fake_stream):
                inc_res = client.post(
                    "/api/sessions/incog_test1/stream",
                    headers=hdrs,
                    json={"text": "Bí mật ẩn danh", "incognito": True, "tts_enabled": False},
                )
            self.assertEqual(inc_res.status_code, 200)
            self.assertEqual(dict(_parse_sse_events(inc_res.text))["done"]["remembered_fact"], "")
            self.assertEqual(len(client.get("/api/memories", headers=hdrs).json()["memories"]), 1)

            # 7. Transcribe endpoint records token usage
            before_calls = client.get("/api/usage/tokens", headers=hdrs).json()["totals"]["calls"]
            with patch(
                "brain.app.main.transcribe_audio_gemini_with_usage",
                return_value=("Bật đèn 50 phần trăm", {"prompt_tokens": 55, "output_tokens": 12, "thinking_tokens": 0}),
            ):
                tr_res = client.post("/api/voice/transcribe?lang=vi", headers=hdrs, content=b"FAKEWEBM")
            self.assertEqual(tr_res.status_code, 200)
            self.assertEqual(tr_res.json()["text"], "Bật đèn 50 phần trăm")
            usage_after = client.get("/api/usage/tokens", headers=hdrs).json()
            self.assertEqual(usage_after["totals"]["calls"], before_calls + 1)
            self.assertTrue(any(m["model"] == cfg.gemini_transcribe_model for m in usage_after["by_model"]))

            # 8. desktop_app settings merge never clobbers UI-updated settings on close/pet teardown
            ds_path = Path(tmp) / "desktop_settings_merge.json"
            desktop_app.save_local_desktop_settings({"brain_url": "http://192.168.1.99:8080", "pet_enabled": True, "close_to_tray": False}, path=ds_path)
            with patch.object(desktop_app, "DESKTOP_SETTINGS_PATH", ds_path):
                ctrl = desktop_app.AnnaDesktopWindowController(nonce="n1")
                # Simulate external UI update via /api/desktop/settings after __init__
                desktop_app.save_local_desktop_settings(
                    {**desktop_app.load_local_desktop_settings(ds_path), "tts_url": "http://127.0.0.1:9999", "pet_enabled": True},
                    path=ds_path,
                )
                ctrl._merge_and_save_settings(window_bounds={"width": 1400, "height": 900})
                ctrl.set_pet_enabled(False, persist=False)
                final_ds = desktop_app.load_local_desktop_settings(ds_path)
            self.assertEqual(final_ds["tts_url"], "http://127.0.0.1:9999")
            self.assertTrue(final_ds["pet_enabled"])
            self.assertEqual(final_ds["window_bounds"], {"width": 1400, "height": 900})

            # 9. Hotkey combo parser sanity
            self.assertIsNotNone(desktop_app.parse_hotkey_combo("alt+space"))
            self.assertIsNotNone(desktop_app.parse_hotkey_combo("ctrl+shift+a"))
            self.assertIsNone(desktop_app.parse_hotkey_combo("invalid+++key"))

    def test_bootstrap_nonce_live_file_refresh_when_server_already_running(self):
        with tempfile.TemporaryDirectory() as tmp:
            nonce_file = Path(tmp) / ".desktop_nonce"
            nonce_file.write_text("nonce-launch-1", encoding="utf-8")

            # Case A: live NONCE_FILE mode (desktop_bootstrap_nonce="") — how anna_tray launches :8080
            cfg_live = BrainConfig(
                sqlite_path=str(Path(tmp) / "brain_live.db"),
                voice_cache_dir=str(Path(tmp) / "vcache1"),
                pc_tools_path=str(Path(tmp) / "pc1.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv1.json"),
                desktop_settings_path=str(Path(tmp) / "ds1.json"),
                desktop_bootstrap_nonce="",
                desktop_nonce_file=str(nonce_file),
                bedlight_url="",
                tts_worker_url="",
                room_brain_token="tok-live",
                fft_stream_enabled=False,
            )
            client_live = TestClient(create_app(cfg_live))
            self.assertEqual(
                client_live.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": "nonce-launch-1"}).status_code,
                200,
            )
            # Relaunch writes a fresh nonce while :8080 stays up
            new_nonce = desktop_app.generate_and_save_nonce(nonce_file)
            self.assertEqual(
                client_live.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": "nonce-launch-1"}).status_code,
                403,
            )
            self.assertEqual(
                client_live.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": new_nonce}).status_code,
                200,
            )

            # Case B: legacy server started with frozen desktop_bootstrap_nonce still picks up later NONCE_FILE update
            nonce_file2 = Path(tmp) / ".desktop_nonce_2"
            nonce_file2.write_text("initial-file-nonce", encoding="utf-8")
            cfg_frozen = BrainConfig(
                sqlite_path=str(Path(tmp) / "brain_frozen.db"),
                voice_cache_dir=str(Path(tmp) / "vcache2"),
                pc_tools_path=str(Path(tmp) / "pc2.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv2.json"),
                desktop_settings_path=str(Path(tmp) / "ds2.json"),
                desktop_bootstrap_nonce="frozen-env-nonce",
                desktop_nonce_file=str(nonce_file2),
                bedlight_url="",
                tts_worker_url="",
                room_brain_token="tok-frozen",
                fft_stream_enabled=False,
            )
            client_frozen = TestClient(create_app(cfg_frozen))
            self.assertEqual(
                client_frozen.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": "frozen-env-nonce"}).status_code,
                200,
            )
            rotated = desktop_app.generate_and_save_nonce(nonce_file2)
            self.assertEqual(
                client_frozen.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": "frozen-env-nonce"}).status_code,
                403,
            )
            self.assertEqual(
                client_frozen.get("/api/desktop/bootstrap", headers={"X-Anna-Desktop-Nonce": rotated}).status_code,
                200,
            )

    def test_desktop_focus_endpoint_security_validation_and_lock_port_ping(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = BrainConfig(
                sqlite_path=str(Path(tmp) / "focus.db"),
                voice_cache_dir=str(Path(tmp) / "vcache"),
                pc_tools_path=str(Path(tmp) / "pc.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv.json"),
                desktop_settings_path=str(Path(tmp) / "ds.json"),
                bedlight_url="",
                tts_worker_url="",
                fft_stream_enabled=False,
            )
            client = TestClient(create_app(cfg))

            # Proxy/tunnel headers must be blocked
            for hdr in ("CF-Connecting-IP", "X-Forwarded-For", "X-Real-IP", "Forwarded"):
                res = client.get("/api/desktop/focus?route=control", headers={hdr: "1.2.3.4"})
                self.assertEqual(res.status_code, 403)

            # Invalid route rejected with 400
            self.assertEqual(client.get("/api/desktop/focus?route=bad_route").status_code, 400)

            # Real loopback TCP listener receives SHOW:<route>
            received: list[str] = []
            srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            srv.bind(("127.0.0.1", 0))
            port = srv.getsockname()[1]
            srv.listen(2)
            srv.settimeout(2.0)

            def _accept_once():
                try:
                    conn, _ = srv.accept()
                    with conn:
                        received.append(conn.recv(128).decode("utf-8", errors="ignore").strip())
                except OSError:
                    pass
                finally:
                    srv.close()

            t = threading.Thread(target=_accept_once, daemon=True)
            t.start()
            with patch("brain.app.main._DESKTOP_LOCK_PORT", port):
                res = client.get("/api/desktop/focus?route=control")
            t.join(timeout=2.0)

            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.headers.get("x-anna-focused"), "1")
            self.assertIn("window.close()", res.text)
            self.assertEqual(received, ["SHOW:control"])

    def test_pet_click_through_ipc_and_sprite_html_contract(self):
        pet_html = (REPO_ROOT / "desktop_ui" / "pet.html").read_text(encoding="utf-8")
        pet_py = (REPO_ROOT / "desktop_pet.py").read_text(encoding="utf-8")
        self.assertIn("/api/avatar/pet_", pet_html)
        self.assertIn("btnClickThrough", pet_html)
        self.assertIn("annaSetClickThroughState", pet_html)
        self.assertIn("annaSvg", pet_html)
        self.assertIn('class="mini-bar"', pet_html)
        self.assertNotIn("mini-bar pywebview-drag-region", pet_html)
        self.assertIn("easy_drag=False", pet_py)

        # Verify PetIpcServer toggles click-through cleanly over loopback TCP
        ui_notified = threading.Event()
        fake_win = MagicMock()
        fake_win.evaluate_js.side_effect = lambda _js: ui_notified.set()
        bridge = desktop_pet.PetOverlayBridge(window_title="Test Pet")
        bridge.bind_window(fake_win)
        closed_flag = {"closed": False}
        ipc = desktop_pet.PetIpcServer(
            bridge,
            port=0,
            on_close=lambda: closed_flag.__setitem__("closed", True),
        )
        self.assertTrue(ipc.start())
        try:
            port = ipc.bound_port
            self.assertIsNotNone(port)
            with patch("desktop_pet._apply_win32_overlay_styles", return_value=True) as mock_style:
                # Direct JS RPC call defaults to notify_ui=False (no re-entrant evaluate_js)
                self.assertTrue(bridge.set_click_through(True, notify_tray=False))
                self.assertFalse(ui_notified.wait(timeout=0.05))
                self.assertFalse(bridge.set_click_through(False, notify_tray=False))

                self.assertEqual(desktop_pet.send_pet_ipc_command("STATUS", port=port), "CLICK_THROUGH=0")
                self.assertEqual(desktop_pet.send_pet_ipc_command("CLICK_THROUGH:1", port=port), "CLICK_THROUGH=1")
                self.assertTrue(bridge.is_click_through())
                mock_style.assert_called()
                self.assertTrue(ui_notified.wait(timeout=1.0))

                self.assertEqual(desktop_pet.send_pet_ipc_command("CLICK_THROUGH:TOGGLE", port=port), "CLICK_THROUGH=0")
                self.assertFalse(bridge.is_click_through())

                # Controller helper integrates with live PetIpcServer and emits tray state change
                with tempfile.TemporaryDirectory() as tmp:
                    ds_path = Path(tmp) / "ds.json"
                    tray_updates: list[int] = []
                    with patch.object(desktop_app, "DESKTOP_SETTINGS_PATH", ds_path):
                        ctrl = desktop_app.AnnaDesktopWindowController(
                            nonce="pet-nonce",
                            on_pet_state_change=lambda: tray_updates.append(1),
                        )
                        fake_proc = MagicMock()
                        fake_proc.poll.return_value = None
                        ctrl._pet_proc = fake_proc
                        self.assertTrue(ctrl.set_pet_click_through(True, ipc_port=port))
                        self.assertTrue(ctrl.is_pet_click_through())
                        self.assertFalse(ctrl.set_pet_click_through(False, ipc_port=port))
                        self.assertFalse(ctrl.is_pet_click_through())
                        self.assertGreaterEqual(len(tray_updates), 2)

                self.assertEqual(desktop_pet.send_pet_ipc_command("CLOSE", port=port), "CLOSING")
                self.assertTrue(closed_flag["closed"])
        finally:
            ipc.stop()

    def test_notification_watcher_clickable_toasts_dynamic_url_late_night_and_errors(self):
        class _FakeResp:
            def __init__(self, status_code: int, payload: dict):
                self.status_code = status_code
                self._payload = payload

            def json(self):
                return self._payload

        with tempfile.TemporaryDirectory() as tmp:
            ds_path = Path(tmp) / "desktop_settings.json"
            desktop_app.save_local_desktop_settings(
                {
                    "brain_url": "http://127.0.0.1:8085",
                    "toast_approvals": True,
                    "toast_co2": True,
                    "toast_errors": True,
                },
                path=ds_path,
            )

            seen_urls: list[str] = []
            health_payload = {"sleep_state": "AWAKE", "nodes": {"fft": {"co2_ppm": 1350}}}
            approvals_payload = {
                "pending_approvals": [
                    {"id": "apr-1", "label": "Lock PC", "action": "pc.lock", "details": "Khoa may"}
                ]
            }

            class _FakeClient:
                def __init__(self):
                    self.fail = False

                def get(self, url: str):
                    seen_urls.append(url)
                    if self.fail:
                        raise RuntimeError("offline")
                    if url.endswith("/api/pc/approvals"):
                        return _FakeResp(200, approvals_payload)
                    if url.endswith("/health"):
                        return _FakeResp(200, health_payload)
                    return _FakeResp(404, {})

            client = _FakeClient()
            watcher = desktop_app.DesktopNotificationWatcher(
                brain_url="http://127.0.0.1:8080",
                bearer_token="",
            )
            toasts: list[tuple[str, str, str]] = []

            def _capture_toast(title: str, body: str, icon_path=None, launch_url: str = ""):
                toasts.append((title, body, launch_url))
                return True

            with patch.object(desktop_app, "DESKTOP_SETTINGS_PATH", ds_path), patch.object(
                desktop_app, "show_windows_toast", side_effect=_capture_toast
            ):
                # 02:30 AM, AWAKE, CO2=1350, 1 pending approval -> all 3 clickable toasts using dynamic :8085 URL
                watcher.poll_once(client, now_m=100.0, now_dt=datetime(2026, 12, 22, 2, 30))
                self.assertTrue(any(u.startswith("http://127.0.0.1:8085/") for u in seen_urls))
                self.assertEqual(len(toasts), 3)
                self.assertEqual(toasts[0][2], "http://127.0.0.1:8085/api/desktop/focus?route=control")
                self.assertEqual(toasts[1][2], "http://127.0.0.1:8085/api/desktop/focus?route=lab")
                self.assertEqual(toasts[2][2], "http://127.0.0.1:8085/api/desktop/focus?route=chat")

                # 10 minutes later -> cooldown suppresses duplicate CO2 & late-night toasts
                toasts.clear()
                watcher.poll_once(client, now_m=700.0, now_dt=datetime(2026, 12, 22, 2, 40))
                self.assertEqual(len(toasts), 0)

                # 65 minutes later while SLEEPING -> late-night toast must NOT fire (CO2 still >1800s so fires)
                health_payload["sleep_state"] = "SLEEPING"
                health_payload["nodes"]["fft"]["co2_ppm"] = 700
                watcher.poll_once(client, now_m=4000.0, now_dt=datetime(2026, 12, 22, 3, 35))
                self.assertEqual(len(toasts), 0)

                # Back to AWAKE at 03:40 -> late-night toast fires again after 1h cooldown
                health_payload["sleep_state"] = "AWAKE"
                watcher.poll_once(client, now_m=4010.0, now_dt=datetime(2026, 12, 22, 3, 40))
                self.assertEqual(len(toasts), 1)
                self.assertIn("route=chat", toasts[0][2])

                # Brain goes offline with toast_errors=False -> no error toast
                toasts.clear()
                desktop_app.save_local_desktop_settings(
                    {
                        "brain_url": "http://127.0.0.1:8085",
                        "toast_approvals": True,
                        "toast_co2": True,
                        "toast_errors": False,
                    },
                    path=ds_path,
                )
                client.fail = True
                watcher.poll_once(client, now_m=4020.0, now_dt=datetime(2026, 12, 22, 3, 41))
                self.assertEqual(len(toasts), 0)

                # Enable toast_errors=True -> offline error toast fires
                desktop_app.save_local_desktop_settings(
                    {
                        "brain_url": "http://127.0.0.1:8085",
                        "toast_approvals": True,
                        "toast_co2": True,
                        "toast_errors": True,
                    },
                    path=ds_path,
                )
                watcher.poll_once(client, now_m=4030.0, now_dt=datetime(2026, 12, 22, 3, 42))
                self.assertEqual(len(toasts), 1)
                self.assertIn("offline", toasts[0][0].lower())
                self.assertIn("127.0.0.1:8085", toasts[0][0])

                # Remote LAN brain_url still routes clickable Toast focus URL to local loopback :8080
                toasts.clear()
                client.fail = False
                approvals_payload["pending_approvals"].append(
                    {"id": "apr-lan", "label": "Sleep PC", "action": "pc.sleep", "details": "Ngu may"}
                )
                desktop_app.save_local_desktop_settings(
                    {
                        "brain_url": "http://192.168.1.50:8080",
                        "toast_approvals": True,
                        "toast_co2": False,
                        "toast_errors": True,
                    },
                    path=ds_path,
                )
                watcher.poll_once(client, now_m=4040.0, now_dt=datetime(2026, 12, 22, 12, 0))
                self.assertTrue(any(u.startswith("http://192.168.1.50:8080/") for u in seen_urls))
                self.assertEqual(len(toasts), 1)
                self.assertEqual(toasts[0][2], "http://127.0.0.1:8080/api/desktop/focus?route=control")

    def test_win32_overlay_styles_topmost_no_layered_leak_and_live_pet_nonce(self):
        # 1. Verify live NONCE_FILE is used when spawning Desktop Pet & tray callback fires
        with tempfile.TemporaryDirectory() as tmp:
            ds_path = Path(tmp) / "ds.json"
            nonce_path = Path(tmp) / ".desktop_nonce"
            nonce_path.write_text("fresh-rotated-nonce", encoding="utf-8")
            tray_cb_calls: list[int] = []
            spawned_cmds: list[list[str]] = []

            class _FakePopen:
                def __init__(self, cmd, **_kw):
                    spawned_cmds.append(list(cmd))
                    self._alive = True

                def poll(self):
                    return None if self._alive else 0

                def terminate(self):
                    self._alive = False

            with patch.object(desktop_app, "DESKTOP_SETTINGS_PATH", ds_path), patch.object(
                desktop_app, "NONCE_FILE", nonce_path
            ), patch.object(desktop_app.subprocess, "Popen", side_effect=_FakePopen):
                ctrl = desktop_app.AnnaDesktopWindowController(
                    nonce="stale-startup-nonce",
                    on_pet_state_change=lambda: tray_cb_calls.append(1),
                )
                self.assertTrue(ctrl.set_pet_enabled(True, persist=False))
                self.assertEqual(len(spawned_cmds), 1)
                self.assertIn("fresh-rotated-nonce", spawned_cmds[0])
                self.assertNotIn("stale-startup-nonce", spawned_cmds[0])
                self.assertEqual(len(tray_cb_calls), 1)
                self.assertFalse(ctrl.set_pet_enabled(False, persist=False))
                self.assertEqual(len(tray_cb_calls), 2)

        # 2. On Windows, verify real Win32 HWND gets WS_EX_TOPMOST + WS_EX_TRANSPARENT without leaking WS_EX_LAYERED
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            u = ctypes.WinDLL("user32", use_last_error=True)
            u.CreateWindowExW.argtypes = [
                wintypes.DWORD,
                wintypes.LPCWSTR,
                wintypes.LPCWSTR,
                wintypes.DWORD,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                wintypes.HWND,
                wintypes.HMENU,
                wintypes.HINSTANCE,
                wintypes.LPVOID,
            ]
            u.CreateWindowExW.restype = wintypes.HWND
            u.DestroyWindow.argtypes = [wintypes.HWND]
            u.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
            u.GetWindowLongW.restype = ctypes.c_long
            ws_popup = 0x80000000
            ws_ex_topmost = 0x00000008  # Matches pywebview create_window(..., on_top=True)
            hwnd = int(
                u.CreateWindowExW(
                    ws_ex_topmost,
                    "STATIC",
                    "AnnaTestOverlayStyle",
                    ws_popup,
                    0,
                    0,
                    100,
                    100,
                    None,
                    None,
                    None,
                    None,
                )
                or 0
            )
            self.assertNotEqual(hwnd, 0)
            try:
                self.assertTrue(desktop_pet._apply_win32_overlay_styles(hwnd, click_through=True))
                ex_on = int(u.GetWindowLongW(wintypes.HWND(hwnd), -20))
                self.assertTrue(ex_on & 0x00000008, f"WS_EX_TOPMOST missing: {hex(ex_on)}")
                self.assertTrue(ex_on & 0x00000020, f"WS_EX_TRANSPARENT missing: {hex(ex_on)}")
                self.assertTrue(ex_on & 0x00080000, f"WS_EX_LAYERED missing: {hex(ex_on)}")

                self.assertTrue(desktop_pet._apply_win32_overlay_styles(hwnd, click_through=False))
                ex_off = int(u.GetWindowLongW(wintypes.HWND(hwnd), -20))
                self.assertTrue(ex_off & 0x00000008, f"WS_EX_TOPMOST lost after disable: {hex(ex_off)}")
                self.assertFalse(ex_off & 0x00000020, f"WS_EX_TRANSPARENT leaked: {hex(ex_off)}")
                self.assertFalse(ex_off & 0x00080000, f"WS_EX_LAYERED leaked: {hex(ex_off)}")
            finally:
                u.DestroyWindow(wintypes.HWND(hwnd))

    def test_desktop_quiet_hours_bypass_on_demand_speak_favicon_autoplay_and_hide_hook(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = BrainConfig(
                sqlite_path=str(Path(tmp) / "brain.db"),
                voice_cache_dir=str(Path(tmp) / "vcache"),
                pc_tools_path=str(Path(tmp) / "pc_tools.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv.json"),
                desktop_settings_path=str(Path(tmp) / "desktop_settings.json"),
                bedlight_url="",
                tts_worker_url="http://127.0.0.1:8090",
                gemini_api_key="test-key",
                room_brain_token="tok-audio",
                fft_stream_enabled=False,
            )
            client = TestClient(create_app(cfg))
            hdrs = {"Authorization": "Bearer tok-audio"}
            fake_wav = b"RIFF0000WAVEfmt " + b"\x00" * 40

            # 1. Desktop audio plays at 02:00 when AWAKE & ignore_clock_quiet_hours=True
            with patch("brain.app.main.request_tts_wav", return_value=(fake_wav, {"X-Preset-Sig": "sig1"})), \
                 patch("brain.app.main.fetch_tts_preset_sig", return_value="sig1"):
                r_night = client.post(
                    "/api/sessions/default/stream",
                    headers=hdrs,
                    json={"text": "/den 50", "tts_enabled": True, "ignore_clock_quiet_hours": True, "quiet_mode": False, "hour_override": 2},
                )
            self.assertEqual(r_night.status_code, 200)
            done_night = dict(_parse_sse_events(r_night.text))["done"]
            self.assertFalse(done_night["audio_muted"])
            self.assertEqual(done_night["audio_muted_reason"], "")
            self.assertTrue(str(done_night["audio_url"] or "").startswith("/api/voice/audio/"))

            # 2. Manual quiet mode mutes with clear reason
            r_qm = client.post(
                "/api/sessions/default/stream",
                headers=hdrs,
                json={"text": "/den 40", "tts_enabled": True, "ignore_clock_quiet_hours": True, "quiet_mode": True, "hour_override": 14},
            )
            done_qm = dict(_parse_sse_events(r_qm.text))["done"]
            self.assertTrue(done_qm["audio_muted"])
            self.assertEqual(done_qm["audio_muted_reason"], "manual_quiet_mode")
            self.assertIsNone(done_qm["audio_url"])

            # 3. Bedlight SLEEPING still mutes even with ignore_clock_quiet_hours=True
            client.post("/api/telemetry", headers=hdrs, json={"node_id": "bedlight", "sleep_state": "SLEEPING"})
            r_slp = client.post(
                "/api/sessions/default/stream",
                headers=hdrs,
                json={"text": "/den 30", "tts_enabled": True, "ignore_clock_quiet_hours": True, "quiet_mode": False, "hour_override": 14},
            )
            done_slp = dict(_parse_sse_events(r_slp.text))["done"]
            self.assertTrue(done_slp["audio_muted"])
            self.assertEqual(done_slp["audio_muted_reason"], "sleep_state")

            # 4. On-demand /api/voice/speak bypasses quiet lock and returns audio_url (or 503 if TTS offline)
            with patch("brain.app.main.request_tts_wav", return_value=(fake_wav, {"X-Preset-Sig": "sig1"})), \
                 patch("brain.app.main.fetch_tts_preset_sig", return_value="sig1"):
                r_sp = client.post("/api/voice/speak", headers=hdrs, json={"text": "Xin chào chủ nhân", "language": "vi"})
            self.assertEqual(r_sp.status_code, 200)
            self.assertTrue(r_sp.json()["audio_url"].startswith("/api/voice/audio/"))

            with patch("brain.app.main.request_tts_wav", return_value=None):
                r_sp_off = client.post("/api/voice/speak", headers=hdrs, json={"text": "Câu mới chưa cache", "language": "vi"})
            self.assertEqual(r_sp_off.status_code, 503)

            # 5. /favicon.ico returns 200 or 204 (never 404)
            self.assertIn(client.get("/favicon.ico").status_code, (200, 204))

            # 6. Default pc_tools.py PWA URL uses room-ecosystem (not stale vui-vui)
            from brain.app.pc_tools import default_pc_tools_config

            pc_defaults = default_pc_tools_config(Path(tmp) / "pc_def.json")
            pwa_app = next(a for a in pc_defaults["apps"] if a["id"] == "pwa")
            self.assertEqual(pwa_app["target"], "https://n0miap.github.io/room-ecosystem/")

            # 7. WebView2 autoplay arg helper + hide() invokes annaOnWindowHidden
            with patch.dict(os.environ, {"WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS": ""}, clear=False):
                merged = desktop_app.ensure_webview2_autoplay_args()
                self.assertIn("--autoplay-policy=no-user-gesture-required", merged)
                merged2 = desktop_app.ensure_webview2_autoplay_args()
                self.assertEqual(merged2.count("--autoplay-policy="), 1)

            ctrl = desktop_app.AnnaDesktopWindowController(nonce="n-hide")
            fake_win = MagicMock()
            ctrl._window = fake_win
            ctrl.hide()
            fake_win.evaluate_js.assert_called_once()
            self.assertIn("annaOnWindowHidden", fake_win.evaluate_js.call_args[0][0])
            fake_win.hide.assert_called_once()

    def test_hub_always_maximizes_on_show_restore_and_launch(self):
        desktop_src = (REPO_ROOT / "desktop_app.py").read_text(encoding="utf-8")
        self.assertIn("maximized=not self.start_hidden", desktop_src)
        self.assertNotIn("win.restore()", desktop_src)

        with tempfile.TemporaryDirectory() as tmp:
            ds_path = Path(tmp) / "desktop_settings.json"
            desktop_app.save_local_desktop_settings(
                {"brain_url": "http://127.0.0.1:8080", "window_bounds": {"width": 1360, "height": 860}, "pet_prefs": {"size": 240}},
                path=ds_path,
            )
            with patch.object(desktop_app, "DESKTOP_SETTINGS_PATH", ds_path):
                loaded = desktop_app.load_local_desktop_settings(ds_path)
                self.assertEqual(loaded["pet_prefs"], {"size": 240})

                ctrl = desktop_app.AnnaDesktopWindowController(nonce="n-max")
                fake_win = MagicMock()
                fake_win.width = 1936
                fake_win.height = 1056
                ctrl._window = fake_win

                with patch.object(desktop_app, "_get_window_hwnd", return_value=12345), \
                     patch.object(desktop_app, "_maximize_and_focus_hwnd", return_value=True) as mock_max_hwnd:
                    ctrl.show(route="chat", focus_chat=True)
                    fake_win.show.assert_called_once()
                    fake_win.maximize.assert_called()
                    fake_win.restore.assert_not_called()
                    mock_max_hwnd.assert_called_with(12345, focus=True)

                    # Taskbar restore event (Minimized -> Normal) enforces maximized state
                    fake_win.maximize.reset_mock()
                    ctrl._on_minimized()
                    ctrl._on_restored()
                    fake_win.maximize.assert_called_once()

                    # Titlebar manual unmaximize while already viewing Hub (not minimized) is not fought
                    fake_win.maximize.reset_mock()
                    ctrl._on_restored()
                    fake_win.maximize.assert_not_called()

                    # Reopening via show() after hide() cancels pending hide timer and ALWAYS maximizes again
                    ctrl.hide()
                    fake_win.maximize.reset_mock()
                    ctrl.show(route="chat", focus_chat=True)
                    fake_win.maximize.assert_called()
                    mock_max_hwnd.assert_called_with(12345, focus=True)

                # Closing while maximized must NOT overwrite normal window_bounds with oversized maximized rect
                ctrl._force_quit = True
                with patch.object(desktop_app, "_get_window_hwnd", return_value=12345), \
                     patch.object(desktop_app, "_is_window_maximized", return_value=True):
                    self.assertTrue(ctrl._on_closing())
                after_close = desktop_app.load_local_desktop_settings(ds_path)
                self.assertEqual(after_close["window_bounds"], {"width": 1360, "height": 860})

            # Saving Hub settings via FastAPI /api/desktop/settings must preserve pet_prefs
            cfg_prefs = BrainConfig(
                sqlite_path=str(Path(tmp) / "prefs.db"),
                voice_cache_dir=str(Path(tmp) / "vcache"),
                pc_tools_path=str(Path(tmp) / "pc.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv.json"),
                desktop_settings_path=str(ds_path),
                bedlight_url="",
                tts_worker_url="",
                room_brain_token="tok-prefs",
                fft_stream_enabled=False,
            )
            client_prefs = TestClient(create_app(cfg_prefs))
            save_res = client_prefs.post(
                "/api/desktop/settings",
                headers={"Authorization": "Bearer tok-prefs"},
                json={"toast_co2": False},
            )
            self.assertEqual(save_res.status_code, 200)
            self.assertEqual(save_res.json()["settings"]["pet_prefs"], {"size": 240})
            self.assertEqual(desktop_pet.load_pet_prefs(ds_path)["size"], 240)

        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            u = ctypes.WinDLL("user32", use_last_error=True)
            u.CreateWindowExW.argtypes = [
                wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID,
            ]
            u.CreateWindowExW.restype = wintypes.HWND
            u.DestroyWindow.argtypes = [wintypes.HWND]
            ws_overlappedwindow = 0x00CF0000
            hwnd = int(
                u.CreateWindowExW(
                    0, "STATIC", "AnnaHubMaxTest", ws_overlappedwindow,
                    100, 100, 640, 480, None, None, None, None,
                )
                or 0
            )
            self.assertNotEqual(hwnd, 0)
            try:
                self.assertFalse(desktop_app._is_window_maximized(hwnd))
                self.assertTrue(desktop_app._maximize_and_focus_hwnd(hwnd, focus=False))
                self.assertTrue(desktop_app._is_window_maximized(hwnd))
            finally:
                u.DestroyWindow(wintypes.HWND(hwnd))

    def test_pet_3d_desktop_geometry_prefs_and_bounds_bridge(self):
        with tempfile.TemporaryDirectory() as tmp:
            ds_path = Path(tmp) / "desktop_settings.json"
            desktop_app.save_local_desktop_settings(
                {"brain_url": "http://127.0.0.1:8088", "tts_url": "http://127.0.0.1:8091"},
                path=ds_path,
            )
            saved = desktop_pet.save_pet_prefs({"size": 999, "mode": "follow", "show_jp": False, "anchor_x_ratio": 0.45}, path=ds_path)
            self.assertEqual(saved["size"], 340)
            self.assertEqual(saved["mode"], "follow")
            self.assertFalse(saved["show_jp"])
            self.assertAlmostEqual(saved["anchor_x_ratio"], 0.45, places=3)

            # Unrelated desktop settings keys remain untouched
            full_ds = desktop_app.load_local_desktop_settings(ds_path)
            self.assertEqual(full_ds["brain_url"], "http://127.0.0.1:8088")
            self.assertEqual(full_ds["tts_url"], "http://127.0.0.1:8091")

            # Invalid mode / low size safely clamped/ignored
            saved2 = desktop_pet.save_pet_prefs({"size": 40, "mode": "flying_invalid"}, path=ds_path)
            self.assertEqual(saved2["size"], 120)
            self.assertEqual(saved2["mode"], "follow")

            # Transient read/parse failures must NEVER clobber unrelated desktop_settings.json keys
            ds_locked = Path(tmp) / "desktop_settings_locked.json"
            original_payload = {
                "brain_url": "http://127.0.0.1:8088",
                "tts_url": "http://127.0.0.1:8091",
                "global_hotkey": "alt+space",
                "pet_enabled": True,
                "close_to_tray": True,
                "window_bounds": {"width": 1440, "height": 900},
                "pet_prefs": {"size": 220, "mode": "wander", "show_jp": True, "anchor_x_ratio": 0.7},
            }
            ds_locked.write_text(json.dumps(original_payload), encoding="utf-8")

            # Case 1: Persistent OSError (Windows sharing violation) across all 3 retries -> abort without clobbering
            real_read_text = Path.read_text

            def _always_locked(self_path, *args, **kwargs):
                if self_path == ds_locked:
                    raise PermissionError("sharing violation")
                return real_read_text(self_path, *args, **kwargs)

            with patch.object(Path, "read_text", _always_locked), patch.object(desktop_pet.time, "sleep"):
                desktop_pet.save_pet_prefs({"size": 300, "mode": "stay"}, path=ds_locked)
            self.assertEqual(json.loads(ds_locked.read_text(encoding="utf-8")), original_payload)

            # Case 2: Transient OSError on first read attempt, valid JSON on retry -> merges cleanly without clobbering
            attempts = {"n": 0}

            def _transient_locked(self_path, *args, **kwargs):
                if self_path == ds_locked:
                    attempts["n"] += 1
                    if attempts["n"] == 1:
                        raise PermissionError("transient lock")
                return real_read_text(self_path, *args, **kwargs)

            with patch.object(Path, "read_text", _transient_locked), patch.object(desktop_pet.time, "sleep"):
                merged = desktop_pet.save_pet_prefs({"size": 280, "mode": "stay"}, path=ds_locked)
            self.assertEqual(attempts["n"], 2)
            self.assertEqual(merged["size"], 280)
            self.assertEqual(merged["mode"], "stay")
            after_retry = json.loads(ds_locked.read_text(encoding="utf-8"))
            self.assertEqual(after_retry["brain_url"], "http://127.0.0.1:8088")
            self.assertEqual(after_retry["global_hotkey"], "alt+space")
            self.assertEqual(after_retry["window_bounds"], {"width": 1440, "height": 900})
            self.assertEqual(after_retry["pet_prefs"]["size"], 280)

            # Case 3: Corrupt / truncated JSON on disk -> abort without wiping existing file
            ds_corrupt = Path(tmp) / "desktop_settings_corrupt.json"
            ds_corrupt.write_text("{truncated", encoding="utf-8")
            with patch.object(desktop_pet.time, "sleep"):
                desktop_pet.save_pet_prefs({"size": 250}, path=ds_corrupt)
            self.assertEqual(ds_corrupt.read_text(encoding="utf-8"), "{truncated")

            # Case 4: Non-dict JSON on disk -> abort without clobbering
            ds_list = Path(tmp) / "desktop_settings_list.json"
            ds_list.write_text("[1, 2, 3]", encoding="utf-8")
            with patch.object(desktop_pet.time, "sleep"):
                desktop_pet.save_pet_prefs({"size": 250}, path=ds_list)
            self.assertEqual(ds_list.read_text(encoding="utf-8"), "[1, 2, 3]")

            # Case 5: Non-finite numeric inputs (NaN / Inf) and bools must not crash _normalize_pet_prefs or save_pet_prefs
            norm_bad = desktop_pet._normalize_pet_prefs(
                {"size": float("nan"), "anchor_x_ratio": float("inf")},
                base={"size": 230, "mode": "stay", "show_jp": False, "anchor_x_ratio": 0.6},
            )
            self.assertEqual(norm_bad["size"], 230)
            self.assertAlmostEqual(norm_bad["anchor_x_ratio"], 0.6, places=3)
            norm_inf = desktop_pet._normalize_pet_prefs({"size": float("inf"), "anchor_x_ratio": float("nan")})
            self.assertEqual(norm_inf["size"], desktop_pet.DEFAULT_PET_PREFS["size"])
            self.assertAlmostEqual(norm_inf["anchor_x_ratio"], desktop_pet.DEFAULT_PET_PREFS["anchor_x_ratio"], places=3)
            norm_bool = desktop_pet._normalize_pet_prefs({"size": True, "anchor_x_ratio": False})
            self.assertEqual(norm_bool["size"], desktop_pet.DEFAULT_PET_PREFS["size"])
            self.assertAlmostEqual(norm_bool["anchor_x_ratio"], desktop_pet.DEFAULT_PET_PREFS["anchor_x_ratio"], places=3)

            # Case 6: Transient os.replace PermissionError retries cleanly, and persistent failure cleans up temp file
            real_replace = desktop_pet.os.replace
            replace_attempts = {"n": 0}

            def _transient_replace(src, dst):
                replace_attempts["n"] += 1
                if replace_attempts["n"] == 1:
                    raise PermissionError("sharing violation on replace")
                return real_replace(src, dst)

            with patch.object(desktop_pet.os, "replace", _transient_replace), patch.object(desktop_pet.time, "sleep"):
                saved_retry = desktop_pet.save_pet_prefs({"size": 265}, path=ds_locked)
            self.assertEqual(replace_attempts["n"], 2)
            self.assertEqual(saved_retry["size"], 265)
            self.assertEqual(json.loads(ds_locked.read_text(encoding="utf-8"))["pet_prefs"]["size"], 265)

            def _always_fail_replace(src, dst):
                raise PermissionError("persistent replace lock")

            with patch.object(desktop_pet.os, "replace", _always_fail_replace), patch.object(desktop_pet.time, "sleep"):
                desktop_pet.save_pet_prefs({"size": 310}, path=ds_locked)
            leftover_tmps = list(Path(tmp).glob("*.pet.tmp"))
            self.assertEqual(leftover_tmps, [], "Failed os.replace must clean up temporary .pet.tmp files")

        work = desktop_pet.get_desktop_work_area(0)
        self.assertGreater(work["right"], work["left"])
        self.assertGreater(work["bottom"], work["top"])
        self.assertGreaterEqual(desktop_pet.get_window_dpi_scale(0), 1.0)

        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            u = ctypes.WinDLL("user32", use_last_error=True)
            u.CreateWindowExW.argtypes = [
                wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID,
            ]
            u.CreateWindowExW.restype = wintypes.HWND
            u.DestroyWindow.argtypes = [wintypes.HWND]
            ws_popup = 0x80000000
            hwnd = int(
                u.CreateWindowExW(
                    0x00000008, "STATIC", "AnnaPetBoundsTest", ws_popup,
                    0, 0, 120, 120, None, None, None, None,
                )
                or 0
            )
            self.assertNotEqual(hwnd, 0)
            try:
                self.assertTrue(desktop_pet.set_window_bounds_win32(hwnd, 120, 180, 260, 310, activate=False))
                rx, ry, rw, rh = desktop_pet.get_window_rect(hwnd)
                self.assertEqual((rx, ry, rw, rh), (120, 180, 260, 310))
            finally:
                u.DestroyWindow(wintypes.HWND(hwnd))

    def test_audit_fixes_hotkey_validation_sta_audio_picker_pet_guards_and_brain_api(self):
        # 1. parse_hotkey_combo rejects multi-key invalid strings
        self.assertIsNone(desktop_app.parse_hotkey_combo("alt+a+b"))
        self.assertIsNotNone(desktop_app.parse_hotkey_combo("ctrl+shift+f12"))

        # 2. save_local_desktop_settings retries transient PermissionError & cleans up tmp on persistent failure
        with tempfile.TemporaryDirectory() as tmp:
            ds = Path(tmp) / "desktop_settings.json"
            real_replace = desktop_app.os.replace
            tries = {"n": 0}

            def _flaky_replace(src, dst):
                tries["n"] += 1
                if tries["n"] == 1:
                    raise PermissionError("locked once")
                return real_replace(src, dst)

            with patch.object(desktop_app.os, "replace", _flaky_replace), patch.object(desktop_app.time, "sleep"):
                desktop_app.save_local_desktop_settings({"global_hotkey": "ctrl+space"}, path=ds)
            self.assertEqual(tries["n"], 2)
            self.assertEqual(json.loads(ds.read_text(encoding="utf-8"))["global_hotkey"], "ctrl+space")

            with patch.object(desktop_app.os, "replace", side_effect=PermissionError("always locked")), patch.object(
                desktop_app.time, "sleep"
            ):
                with self.assertRaises(PermissionError):
                    desktop_app.save_local_desktop_settings({"global_hotkey": "alt+space"}, path=ds)
            self.assertEqual(list(Path(tmp).glob("*.tmp")), [])

        # 3. pick_audio_file marshals create_file_dialog onto WinForms STA thread when InvokeRequired=True
        # Mock clr/System in sys.modules so unittest doesn't spin up the full .NET CLR runtime in-process
        if sys.platform == "win32":
            import types as _types

            with tempfile.TemporaryDirectory() as tmp:
                wav_file = Path(tmp) / "clip.wav"
                wav_file.write_bytes(b"RIFF\x24\x00\x00\x00WAVEfmt ")
                invoked = {"called": False}

                class _FakeNative:
                    InvokeRequired = True

                    def Invoke(self, delegate):
                        invoked["called"] = True
                        delegate()

                class _FakeWin:
                    native = _FakeNative()

                    def create_file_dialog(self, *_a, **_kw):
                        return (str(wav_file),)

                fake_clr = _types.ModuleType("clr")
                fake_sys = _types.ModuleType("System")
                fake_sys.Action = lambda fn: fn

                ctrl = desktop_app.AnnaDesktopWindowController()
                ctrl._window = _FakeWin()
                with patch.dict(sys.modules, {"clr": fake_clr, "System": fake_sys}):
                    picked = ctrl.pick_audio_file()
                self.assertTrue(invoked["called"], "pick_audio_file must STA-marshal via native.Invoke")
                self.assertIsNotNone(picked)
                self.assertEqual(picked["filename"], "clip.wav")

        # 4. desktop_pet single-instance IPC guard + Win32 Named Mutex + loopback Brain readiness check
        b1 = desktop_pet.PetOverlayBridge(window_title="t1")
        ipc1 = desktop_pet.PetIpcServer(b1, port=0)
        self.assertTrue(ipc1.start())
        open_port = int(ipc1.bound_port)
        try:
            b2 = desktop_pet.PetOverlayBridge(window_title="t2")
            ipc2 = desktop_pet.PetIpcServer(b2, port=open_port)
            self.assertFalse(ipc2.start(), "Second PetIpcServer must fail to co-bind the same loopback IPC port on Windows")
            self.assertTrue(desktop_pet._wait_for_loopback_brain_ready(f"http://127.0.0.1:{open_port}", timeout_sec=0.5))
            if sys.platform == "win32":
                ok_m1, h_m1 = desktop_pet._acquire_pet_single_instance_mutex(open_port)
                self.assertTrue(ok_m1)
                try:
                    ok_m2, h_m2 = desktop_pet._acquire_pet_single_instance_mutex(open_port)
                    self.assertFalse(ok_m2, "Second Win32 Named Mutex acquire must fail while first holds it")
                    self.assertIsNone(h_m2)
                    # Mutex already held -> run_pet_overlay exits cleanly (0) without spawning duplicate window
                    self.assertEqual(desktop_pet.run_pet_overlay(brain_url=f"http://127.0.0.1:{open_port}", ipc_port=open_port), 0)
                finally:
                    desktop_pet._release_pet_single_instance_mutex(h_m1)
                # After release, mutex immediately re-acquires cleanly (no TIME_WAIT stall)
                ok_m3, h_m3 = desktop_pet._acquire_pet_single_instance_mutex(open_port)
                self.assertTrue(ok_m3)
                desktop_pet._release_pet_single_instance_mutex(h_m3)
            else:
                self.assertEqual(desktop_pet.run_pet_overlay(brain_url=f"http://127.0.0.1:{open_port}", ipc_port=open_port), 0)
        finally:
            ipc1.stop()
        self.assertFalse(desktop_pet._wait_for_loopback_brain_ready(f"http://127.0.0.1:{open_port}", timeout_sec=0.25))

        # 4b. DesktopNotificationWatcher detects CO2 >= 1200 from /health 'room' snapshot even when 'nodes' is empty
        class _FakeResp:
            def __init__(self, code, payload):
                self.status_code = code
                self._payload = payload

            def json(self):
                return self._payload

        class _FakeClient:
            def get(self, url):
                if url.endswith("/api/pc/approvals"):
                    return _FakeResp(200, {"pending_approvals": []})
                return _FakeResp(200, {"sleep_state": "AWAKE", "room": {"co2_ppm": 1350}, "nodes": {}})

        toasts = []
        watcher = desktop_app.DesktopNotificationWatcher("http://127.0.0.1:8080", "")
        with patch.object(desktop_app, "load_local_desktop_settings", return_value={"toast_co2": True, "toast_approvals": False}), patch.object(
            desktop_app, "show_windows_toast", side_effect=lambda title, body, **kw: toasts.append((title, body)) or True
        ):
            watcher.poll_once(_FakeClient(), now_m=100.0, now_dt=datetime(2026, 4, 20, 14, 0, 0))
        self.assertTrue(any("1350 ppm" in t[0] for t in toasts), f"Expected CO2 toast from hdata['room'], got {toasts}")

        # 5. Brain API: literal /api/sessions/incognito/turns, /health room snapshot, strict hotkey validation,
        # non-destructive empty edit_from_turn_id, and /api/voice/text audio_cache_id
        with tempfile.TemporaryDirectory() as tmp:
            cfg = BrainConfig(
                sqlite_path=str(Path(tmp) / "brain.db"),
                voice_cache_dir=str(Path(tmp) / "voice_cache"),
                pc_tools_path=str(Path(tmp) / "pc_tools.json"),
                inventory_snapshot_path=str(Path(tmp) / "inv.json"),
                desktop_settings_path=str(Path(tmp) / "desktop_settings.json"),
                room_brain_token="",
                bedlight_url="",
                tts_worker_url="http://127.0.0.1:8090",
                fft_stream_enabled=False,
            )
            app = create_app(cfg)
            client = TestClient(app)

            # Literal 'incognito' matches /stream incognito logic
            inc_r = client.get("/api/sessions/incognito/turns")
            self.assertEqual(inc_r.status_code, 200)
            self.assertTrue(inc_r.json()["session"]["incognito"])
            self.assertEqual(inc_r.json()["turns"], [])

            # /health includes merged 'room' dict
            client.post("/api/telemetry", json={"node_id": "fft", "temp_c": 26.4, "co2_ppm": 650, "lux": 42.0})
            h = client.get("/health").json()
            self.assertIn("room", h)
            self.assertAlmostEqual(h["room"]["temp_c"], 26.4, places=1)
            self.assertEqual(h["room"]["co2_ppm"], 650)

            # Strict hotkey validation matching desktop_app.parse_hotkey_combo
            for bad_combo in ("alt+$$$", "alt+a+b", "space", "ctrl+", "foo"):
                bad_hk = client.post("/api/desktop/settings", json={"global_hotkey": bad_combo})
                self.assertEqual(bad_hk.status_code, 400, f"Expected 400 for invalid hotkey {bad_combo!r}")
            good_hk = client.post("/api/desktop/settings", json={"global_hotkey": "ctrl+shift+f12"})
            self.assertEqual(good_hk.status_code, 200)

            # /api/voice/text saves audio_cache_id onto assistant turn
            with patch("brain.app.main.request_tts_wav", return_value=(b"RIFF\x24\x00\x00\x00WAVEfmt ", {"X-Preset-Sig": "sig1"})):
                vr = client.post("/api/voice/text", json={"text": "Bật đèn", "speak": True, "hour_override": 14})
            self.assertEqual(vr.status_code, 200)
            vdata = vr.json()
            self.assertTrue(vdata["audio_url"])
            turns = client.get("/api/sessions/default/turns").json()["turns"]
            asst_turn = next(t for t in reversed(turns) if t["role"] == "assistant")
            self.assertEqual(asst_turn["audio_cache_id"], vdata["cache_key"])

            # Empty edit_from_turn_id must return 400 WITHOUT deleting existing turns from SQLite
            first_tid = turns[0]["id"]
            bad_edit = client.post("/api/sessions/default/stream", json={"text": "", "edit_from_turn_id": first_tid})
            self.assertEqual(bad_edit.status_code, 400)
            turns_after = client.get("/api/sessions/default/turns").json()["turns"]
            self.assertEqual(len(turns_after), len(turns), "Empty edit_from_turn_id must not truncate DB history")

        # 6. TTS worker /rvc-convert rejects empty body cleanly with HTTP 400
        from tts_worker.server import create_tts_app

        tts_client = TestClient(create_tts_app(backend="stub"))
        with patch.dict(os.environ, {"ROOM_BRAIN_TOKEN": ""}):
            empty_rvc = tts_client.post("/rvc-convert", content=b"")
        self.assertEqual(empty_rvc.status_code, 400)


if __name__ == "__main__":
    unittest.main()
