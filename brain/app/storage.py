from contextlib import closing
from datetime import datetime
import hashlib
import os
import sqlite3
from typing import Any


def init_db(db_path: str) -> None:
    os.makedirs(os.path.dirname(db_path) or ".", exist_ok=True)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS telemetry_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    node_id TEXT NOT NULL,
                    sleep_state TEXT,
                    lux REAL,
                    temp_c REAL,
                    co2_ppm INTEGER
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS voice_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    utterance TEXT NOT NULL,
                    action TEXT,
                    muted_by_quiet_hours INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS chat_turns (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    role TEXT NOT NULL,
                    text TEXT NOT NULL,
                    action TEXT DEFAULT ''
                )
                """
            )


def append_chat_turn(db_path: str, role: str, text: str, action: str = "") -> None:
    now = datetime.now().isoformat(timespec="seconds")
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            conn.execute(
                "INSERT INTO chat_turns (ts, role, text, action) VALUES (?, ?, ?, ?)",
                (now, role, text, action),
            )


def get_recent_chat_turns(db_path: str, limit: int = 10) -> list[dict[str, Any]]:
    if limit <= 0 or not os.path.isfile(db_path):
        return []
    with closing(sqlite3.connect(db_path)) as conn:
        rows = conn.execute(
            "SELECT role, text, action, ts FROM chat_turns ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    rows.reverse()
    return [{"role": r[0], "text": r[1], "action": r[2], "ts": r[3]} for r in rows]


def voice_cache_key(text: str, preset: str, voice_sig: str = "", language: str = "vi") -> str:
    lang_norm = (language or "vi").strip().lower()
    lang_prefix = "ja:" if lang_norm.startswith("ja") else ""
    base_prefix = f"{preset}:{voice_sig}" if voice_sig else preset
    return hashlib.sha256(f"{lang_prefix}{base_prefix}:{text.strip()}".encode("utf-8")).hexdigest()[:24]
