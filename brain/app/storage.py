from contextlib import closing
import hashlib
import os
import sqlite3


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


def voice_cache_key(text: str, preset: str) -> str:
    return hashlib.sha256(f"{preset}:{text.strip()}".encode("utf-8")).hexdigest()[:24]
