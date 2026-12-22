"""SQLite WAL storage for Room Brain: multi-session chat, pinned/categorized memories, token usage, and audit log."""

from __future__ import annotations

from contextlib import closing
from datetime import datetime, timedelta
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import threading
from typing import Any, Optional
import uuid

MAX_VOICE_CACHE_BYTES = 200 * 1024 * 1024
MAX_VOICE_CACHE_FILES = 500
_CACHE_PRUNE_LOCK = threading.Lock()

MEMORY_CATEGORIES = frozenset({"pref", "study", "room", "pc", "general"})
DEFAULT_SESSION_ID = "default"
DEFAULT_SESSION_TITLE = "Lịch sử cũ"

# Configurable USD per 1M tokens estimate (input, output)
GEMINI_PRICE_TABLE_USD_PER_1M: dict[str, tuple[float, float]] = {
    "gemini-3.5-flash-lite": (0.075, 0.30),
    "gemini-4-helium": (0.35, 1.40),
    "gemini-3.5-transcribe": (0.10, 0.30),
    "gemini-2.5-flash": (0.15, 0.60),
    "default": (0.15, 0.60),
}


def _now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _table_columns(conn: sqlite3.Connection, table: str) -> set[str]:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return {str(r[1]) for r in rows}


def _ensure_column(conn: sqlite3.Connection, table: str, col: str, ddl: str) -> None:
    if col not in _table_columns(conn, table):
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}")


def _ensure_default_session_locked(conn: sqlite3.Connection) -> None:
    row = conn.execute("SELECT id FROM chat_sessions WHERE id = ?", (DEFAULT_SESSION_ID,)).fetchone()
    if row is None:
        now = _now_iso()
        conn.execute(
            """
            INSERT INTO chat_sessions (id, title, pinned, incognito, language, model_mode, tts_enabled, created_at, updated_at)
            VALUES (?, ?, 0, 0, 'vi', 'auto', 1, ?, ?)
            """,
            (DEFAULT_SESSION_ID, DEFAULT_SESSION_TITLE, now, now),
        )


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
                CREATE TABLE IF NOT EXISTS chat_sessions (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    pinned INTEGER NOT NULL DEFAULT 0,
                    incognito INTEGER NOT NULL DEFAULT 0,
                    language TEXT NOT NULL DEFAULT 'vi',
                    model_mode TEXT NOT NULL DEFAULT 'auto',
                    tts_enabled INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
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
                    action TEXT DEFAULT '',
                    session_id TEXT NOT NULL DEFAULT 'default',
                    parent_id INTEGER,
                    model_used TEXT DEFAULT '',
                    route TEXT DEFAULT '',
                    latency_ms INTEGER DEFAULT 0,
                    attachments_json TEXT DEFAULT '[]',
                    audio_cache_id TEXT DEFAULT '',
                    speak_text TEXT DEFAULT '',
                    prompt_tokens INTEGER DEFAULT 0,
                    output_tokens INTEGER DEFAULT 0
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS memories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    fact TEXT NOT NULL,
                    source TEXT DEFAULT 'auto',
                    category TEXT NOT NULL DEFAULT 'general',
                    pinned INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT DEFAULT ''
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS token_usage (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    date_key TEXT NOT NULL,
                    model TEXT NOT NULL,
                    endpoint TEXT NOT NULL DEFAULT 'chat',
                    prompt_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    thinking_tokens INTEGER NOT NULL DEFAULT 0,
                    est_cost_usd REAL NOT NULL DEFAULT 0.0
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'anna_llm',
                    action TEXT NOT NULL,
                    params_json TEXT NOT NULL DEFAULT '{}',
                    status TEXT NOT NULL,
                    result_summary TEXT NOT NULL DEFAULT ''
                )
                """
            )

            # Safe in-place migration for legacy DBs
            _ensure_column(conn, "chat_turns", "session_id", "TEXT NOT NULL DEFAULT 'default'")
            _ensure_column(conn, "chat_turns", "parent_id", "INTEGER")
            _ensure_column(conn, "chat_turns", "model_used", "TEXT DEFAULT ''")
            _ensure_column(conn, "chat_turns", "route", "TEXT DEFAULT ''")
            _ensure_column(conn, "chat_turns", "latency_ms", "INTEGER DEFAULT 0")
            _ensure_column(conn, "chat_turns", "attachments_json", "TEXT DEFAULT '[]'")
            _ensure_column(conn, "chat_turns", "audio_cache_id", "TEXT DEFAULT ''")
            _ensure_column(conn, "chat_turns", "speak_text", "TEXT DEFAULT ''")
            _ensure_column(conn, "chat_turns", "prompt_tokens", "INTEGER DEFAULT 0")
            _ensure_column(conn, "chat_turns", "output_tokens", "INTEGER DEFAULT 0")

            _ensure_column(conn, "memories", "category", "TEXT NOT NULL DEFAULT 'general'")
            _ensure_column(conn, "memories", "pinned", "INTEGER NOT NULL DEFAULT 0")
            _ensure_column(conn, "memories", "updated_at", "TEXT DEFAULT ''")

            conn.execute("UPDATE chat_turns SET session_id = 'default' WHERE session_id IS NULL OR session_id = ''")
            conn.execute("UPDATE memories SET category = 'general' WHERE category IS NULL OR category = ''")
            conn.execute("UPDATE memories SET updated_at = ts WHERE updated_at IS NULL OR updated_at = ''")

            conn.execute("CREATE INDEX IF NOT EXISTS idx_chat_turns_session_id ON chat_turns(session_id, id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_token_usage_date ON token_usage(date_key)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_id ON audit_log(id DESC)")

            # Backfill legacy turns into 'default' session so zero history is ever lost
            has_legacy_turns = conn.execute(
                "SELECT 1 FROM chat_turns WHERE session_id = ? LIMIT 1", (DEFAULT_SESSION_ID,)
            ).fetchone()
            if has_legacy_turns:
                _ensure_default_session_locked(conn)


# ---------------------------------------------------------------------------
# Sessions & Chat Turns
# ---------------------------------------------------------------------------

def _session_row_to_dict(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": str(row[0]),
        "title": str(row[1]),
        "pinned": bool(row[2]),
        "incognito": bool(row[3]),
        "language": str(row[4] or "vi"),
        "model_mode": str(row[5] or "auto"),
        "tts_enabled": bool(row[6]),
        "created_at": str(row[7] or ""),
        "updated_at": str(row[8] or ""),
    }


def list_sessions(db_path: str, include_incognito: bool = True) -> list[dict[str, Any]]:
    if not os.path.isfile(db_path):
        return []
    init_db(db_path)
    with closing(sqlite3.connect(db_path)) as conn:
        where = "" if include_incognito else "WHERE s.incognito = 0"
        rows = conn.execute(
            f"""
            SELECT
                s.id, s.title, s.pinned, s.incognito, s.language, s.model_mode,
                s.tts_enabled, s.created_at, s.updated_at,
                COUNT(t.id) AS turn_count,
                COALESCE((SELECT text FROM chat_turns ct WHERE ct.session_id = s.id ORDER BY ct.id DESC LIMIT 1), '') AS last_preview
            FROM chat_sessions s
            LEFT JOIN chat_turns t ON t.session_id = s.id
            {where}
            GROUP BY s.id
            ORDER BY s.pinned DESC, s.updated_at DESC, s.rowid DESC
            """
        ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        item = _session_row_to_dict(r[:9])
        item["turn_count"] = int(r[9] or 0)
        item["last_preview"] = str(r[10] or "")[:120]
        out.append(item)
    return out


def get_session(db_path: str, session_id: str) -> Optional[dict[str, Any]]:
    if not os.path.isfile(db_path):
        return None
    init_db(db_path)
    with closing(sqlite3.connect(db_path)) as conn:
        row = conn.execute(
            """
            SELECT id, title, pinned, incognito, language, model_mode, tts_enabled, created_at, updated_at
            FROM chat_sessions WHERE id = ?
            """,
            (session_id,),
        ).fetchone()
    return _session_row_to_dict(row) if row else None


def create_session(
    db_path: str,
    title: str = "Cuộc trò chuyện mới",
    *,
    incognito: bool = False,
    language: str = "vi",
    model_mode: str = "auto",
    tts_enabled: bool = True,
    session_id: Optional[str] = None,
) -> dict[str, Any]:
    init_db(db_path)
    sid = (session_id or "").strip() or (f"incog_{uuid.uuid4().hex[:10]}" if incognito else f"sess_{uuid.uuid4().hex[:12]}")
    clean_title = " ".join(str(title or "").strip().split())[:100] or ("Phiên Ẩn danh" if incognito else "Cuộc trò chuyện mới")
    lang = "ja" if str(language or "vi").strip().lower().startswith("ja") else "vi"
    mmode = str(model_mode or "auto").strip().lower()
    if mmode not in ("auto", "fast", "smart"):
        mmode = "auto"
    now = _now_iso()
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            conn.execute(
                """
                INSERT INTO chat_sessions (id, title, pinned, incognito, language, model_mode, tts_enabled, created_at, updated_at)
                VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)
                """,
                (sid, clean_title, int(bool(incognito)), lang, mmode, int(bool(tts_enabled)), now, now),
            )
    return {
        "id": sid,
        "title": clean_title,
        "pinned": False,
        "incognito": bool(incognito),
        "language": lang,
        "model_mode": mmode,
        "tts_enabled": bool(tts_enabled),
        "created_at": now,
        "updated_at": now,
        "turn_count": 0,
        "last_preview": "",
    }


def update_session(
    db_path: str,
    session_id: str,
    *,
    title: Optional[str] = None,
    pinned: Optional[bool] = None,
    language: Optional[str] = None,
    model_mode: Optional[str] = None,
    tts_enabled: Optional[bool] = None,
) -> Optional[dict[str, Any]]:
    if not os.path.isfile(db_path):
        return None
    init_db(db_path)
    updates: list[str] = []
    params: list[Any] = []
    if title is not None:
        clean = " ".join(str(title).strip().split())[:100]
        if clean:
            updates.append("title = ?")
            params.append(clean)
    if pinned is not None:
        updates.append("pinned = ?")
        params.append(int(bool(pinned)))
    if language is not None:
        lang = "ja" if str(language).strip().lower().startswith("ja") else "vi"
        updates.append("language = ?")
        params.append(lang)
    if model_mode is not None:
        mmode = str(model_mode).strip().lower()
        if mmode in ("auto", "fast", "smart"):
            updates.append("model_mode = ?")
            params.append(mmode)
    if tts_enabled is not None:
        updates.append("tts_enabled = ?")
        params.append(int(bool(tts_enabled)))
    if not updates:
        return get_session(db_path, session_id)
    updates.append("updated_at = ?")
    params.append(_now_iso())
    params.append(session_id)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            cur = conn.execute(f"UPDATE chat_sessions SET {', '.join(updates)} WHERE id = ?", params)
            if not cur.rowcount:
                return None
    return get_session(db_path, session_id)


def delete_session(db_path: str, session_id: str) -> bool:
    if not os.path.isfile(db_path):
        return False
    init_db(db_path)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            conn.execute("DELETE FROM chat_turns WHERE session_id = ?", (session_id,))
            cur = conn.execute("DELETE FROM chat_sessions WHERE id = ?", (session_id,))
            return int(cur.rowcount or 0) > 0


def branch_session(
    db_path: str,
    source_session_id: str,
    *,
    up_to_turn_id: Optional[int] = None,
    new_title: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    src = get_session(db_path, source_session_id)
    if src is None:
        return None
    title = (new_title or "").strip() or f"{src['title']} (Nhánh)"
    new_sess = create_session(
        db_path,
        title=title[:100],
        incognito=False,
        language=src["language"],
        model_mode=src["model_mode"],
        tts_enabled=src["tts_enabled"],
    )
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            if up_to_turn_id is not None:
                rows = conn.execute(
                    """
                    SELECT ts, role, text, action, model_used, route, latency_ms, attachments_json, audio_cache_id, speak_text, prompt_tokens, output_tokens
                    FROM chat_turns WHERE session_id = ? AND id <= ? ORDER BY id ASC
                    """,
                    (source_session_id, int(up_to_turn_id)),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT ts, role, text, action, model_used, route, latency_ms, attachments_json, audio_cache_id, speak_text, prompt_tokens, output_tokens
                    FROM chat_turns WHERE session_id = ? ORDER BY id ASC
                    """,
                    (source_session_id,),
                ).fetchall()
            for r in rows:
                conn.execute(
                    """
                    INSERT INTO chat_turns (
                        ts, role, text, action, session_id, model_used, route, latency_ms,
                        attachments_json, audio_cache_id, speak_text, prompt_tokens, output_tokens
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (r[0], r[1], r[2], r[3], new_sess["id"], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11]),
                )
            conn.execute("UPDATE chat_sessions SET updated_at = ? WHERE id = ?", (_now_iso(), new_sess["id"]))
    new_sess["turn_count"] = len(rows)
    return new_sess


def append_chat_turn(
    db_path: str,
    role: str,
    text: str,
    action: str = "",
    *,
    session_id: str = DEFAULT_SESSION_ID,
    parent_id: Optional[int] = None,
    model_used: str = "",
    route: str = "",
    latency_ms: int = 0,
    attachments: Optional[list[dict[str, Any]]] = None,
    audio_cache_id: str = "",
    speak_text: str = "",
    prompt_tokens: int = 0,
    output_tokens: int = 0,
) -> int:
    init_db(db_path)
    sid = (session_id or DEFAULT_SESSION_ID).strip() or DEFAULT_SESSION_ID
    now = _now_iso()
    att_json = json.dumps(attachments or [], ensure_ascii=False)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            if sid == DEFAULT_SESSION_ID:
                _ensure_default_session_locked(conn)
            else:
                exists = conn.execute("SELECT id FROM chat_sessions WHERE id = ?", (sid,)).fetchone()
                if exists is None:
                    conn.execute(
                        """
                        INSERT INTO chat_sessions (id, title, pinned, incognito, language, model_mode, tts_enabled, created_at, updated_at)
                        VALUES (?, ?, 0, 0, 'vi', 'auto', 1, ?, ?)
                        """,
                        (sid, "Cuộc trò chuyện mới", now, now),
                    )
            cur = conn.execute(
                """
                INSERT INTO chat_turns (
                    ts, role, text, action, session_id, parent_id, model_used, route,
                    latency_ms, attachments_json, audio_cache_id, speak_text, prompt_tokens, output_tokens
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    now,
                    role,
                    text,
                    action or "",
                    sid,
                    parent_id,
                    model_used or "",
                    route or "",
                    int(latency_ms or 0),
                    att_json,
                    audio_cache_id or "",
                    speak_text or "",
                    int(prompt_tokens or 0),
                    int(output_tokens or 0),
                ),
            )
            conn.execute("UPDATE chat_sessions SET updated_at = ? WHERE id = ?", (now, sid))
            return int(cur.lastrowid)


def _turn_row_to_dict(r: tuple[Any, ...]) -> dict[str, Any]:
    try:
        atts = json.loads(r[8] or "[]")
        if not isinstance(atts, list):
            atts = []
    except (ValueError, TypeError):
        atts = []
    return {
        "id": int(r[0]),
        "role": str(r[1]),
        "text": str(r[2]),
        "action": str(r[3] or ""),
        "ts": str(r[4] or ""),
        "session_id": str(r[5] or DEFAULT_SESSION_ID),
        "model_used": str(r[6] or ""),
        "route": str(r[7] or ""),
        "attachments": atts,
        "latency_ms": int(r[9] or 0),
        "audio_cache_id": str(r[10] or ""),
        "audio_url": f"/api/voice/audio/{r[10]}.wav" if r[10] else None,
        "speak_text": str(r[11] or ""),
        "prompt_tokens": int(r[12] or 0),
        "output_tokens": int(r[13] or 0),
    }


def get_session_turns(db_path: str, session_id: str = DEFAULT_SESSION_ID, limit: int = 200) -> list[dict[str, Any]]:
    if limit <= 0 or not os.path.isfile(db_path):
        return []
    init_db(db_path)
    with closing(sqlite3.connect(db_path)) as conn:
        rows = conn.execute(
            """
            SELECT id, role, text, action, ts, session_id, model_used, route, attachments_json,
                   latency_ms, audio_cache_id, speak_text, prompt_tokens, output_tokens
            FROM chat_turns
            WHERE session_id = ?
            ORDER BY id DESC LIMIT ?
            """,
            (session_id, int(limit)),
        ).fetchall()
    rows.reverse()
    return [_turn_row_to_dict(r) for r in rows]


def get_recent_chat_turns(db_path: str, limit: int = 24, session_id: str = DEFAULT_SESSION_ID) -> list[dict[str, Any]]:
    return get_session_turns(db_path, session_id=session_id, limit=limit)


def truncate_session_turns_from(db_path: str, session_id: str, from_turn_id: int) -> int:
    if not os.path.isfile(db_path):
        return 0
    init_db(db_path)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            cur = conn.execute(
                "DELETE FROM chat_turns WHERE session_id = ? AND id >= ?",
                (session_id, int(from_turn_id)),
            )
            conn.execute("UPDATE chat_sessions SET updated_at = ? WHERE id = ?", (_now_iso(), session_id))
            return int(cur.rowcount or 0)


def clear_chat_turns(db_path: str, session_id: Optional[str] = None) -> int:
    if not os.path.isfile(db_path):
        return 0
    init_db(db_path)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            if session_id:
                cur = conn.execute("DELETE FROM chat_turns WHERE session_id = ?", (session_id,))
            else:
                cur = conn.execute("DELETE FROM chat_turns")
            return int(cur.rowcount or 0)


def search_sessions_and_turns(db_path: str, query: str, limit: int = 30) -> list[dict[str, Any]]:
    q = (query or "").strip()
    if not q or not os.path.isfile(db_path):
        return []
    init_db(db_path)
    like = f"%{q}%"
    with closing(sqlite3.connect(db_path)) as conn:
        rows = conn.execute(
            """
            SELECT DISTINCT s.id, s.title, s.pinned, s.updated_at,
                   COALESCE((SELECT text FROM chat_turns ct WHERE ct.session_id = s.id AND ct.text LIKE ? ORDER BY ct.id DESC LIMIT 1), '') AS snippet
            FROM chat_sessions s
            LEFT JOIN chat_turns t ON t.session_id = s.id
            WHERE s.incognito = 0 AND (s.title LIKE ? OR t.text LIKE ?)
            ORDER BY s.pinned DESC, s.updated_at DESC
            LIMIT ?
            """,
            (like, like, like, max(1, min(100, int(limit)))),
        ).fetchall()
    return [
        {
            "id": str(r[0]),
            "title": str(r[1]),
            "pinned": bool(r[2]),
            "updated_at": str(r[3] or ""),
            "snippet": str(r[4] or "")[:160],
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Long-term Memories (Categories + Permanent Pinning + Export/Import)
# ---------------------------------------------------------------------------

def _norm_category(category: Optional[str]) -> str:
    c = str(category or "general").strip().lower()
    return c if c in MEMORY_CATEGORIES else "general"


def list_memories(
    db_path: str,
    limit: int = 50,
    *,
    q: str = "",
    category: str = "",
    pinned: Optional[bool] = None,
) -> list[dict[str, Any]]:
    if limit <= 0 or not os.path.isfile(db_path):
        return []
    init_db(db_path)
    clauses: list[str] = []
    params: list[Any] = []
    if q and q.strip():
        clauses.append("fact LIKE ?")
        params.append(f"%{q.strip()}%")
    if category and category.strip().lower() in MEMORY_CATEGORIES:
        clauses.append("category = ?")
        params.append(category.strip().lower())
    if pinned is not None:
        clauses.append("pinned = ?")
        params.append(int(bool(pinned)))
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    params.append(int(limit))
    with closing(sqlite3.connect(db_path)) as conn:
        rows = conn.execute(
            f"""
            SELECT id, fact, source, ts, category, pinned, updated_at
            FROM memories
            {where}
            ORDER BY pinned DESC, id DESC
            LIMIT ?
            """,
            params,
        ).fetchall()
    return [
        {
            "id": int(r[0]),
            "fact": str(r[1]),
            "source": str(r[2] or "auto"),
            "ts": str(r[3] or ""),
            "category": str(r[4] or "general"),
            "pinned": bool(r[5]),
            "updated_at": str(r[6] or r[3] or ""),
        }
        for r in rows
    ]


def add_memory(
    db_path: str,
    fact: str,
    source: str = "auto",
    max_items: int = 50,
    *,
    category: str = "general",
    pinned: bool = False,
) -> Optional[dict[str, Any]]:
    clean = " ".join(str(fact or "").strip().split())[:200]
    if len(clean) < 3:
        return None
    norm = clean.lower()
    cat = _norm_category(category)
    now = _now_iso()
    init_db(db_path)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            existing = conn.execute("SELECT id, fact FROM memories").fetchall()
            for _eid, efact in existing:
                if " ".join(str(efact or "").strip().split()).lower() == norm:
                    return None
            cur = conn.execute(
                "INSERT INTO memories (ts, fact, source, category, pinned, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                (now, clean, (source or "auto")[:16], cat, int(bool(pinned)), now),
            )
            new_id = int(cur.lastrowid)
            if max_items > 0:
                # Pinned memories are PERMANENT and NEVER evicted by FIFO!
                conn.execute(
                    """
                    DELETE FROM memories
                    WHERE pinned = 0
                      AND id NOT IN (
                          SELECT id FROM memories WHERE pinned = 0 ORDER BY id DESC LIMIT ?
                      )
                    """,
                    (int(max_items),),
                )
    return {
        "id": new_id,
        "fact": clean,
        "source": (source or "auto")[:16],
        "ts": now,
        "category": cat,
        "pinned": bool(pinned),
        "updated_at": now,
    }


def update_memory(
    db_path: str,
    mem_id: int,
    *,
    fact: Optional[str] = None,
    category: Optional[str] = None,
    pinned: Optional[bool] = None,
) -> Optional[dict[str, Any]]:
    if not os.path.isfile(db_path):
        return None
    init_db(db_path)
    updates: list[str] = []
    params: list[Any] = []
    if fact is not None:
        clean = " ".join(str(fact).strip().split())[:200]
        if len(clean) < 3:
            raise ValueError("Memory fact must be at least 3 non-space characters")
        updates.append("fact = ?")
        params.append(clean)
    if category is not None:
        updates.append("category = ?")
        params.append(_norm_category(category))
    if pinned is not None:
        updates.append("pinned = ?")
        params.append(int(bool(pinned)))
    if not updates:
        with closing(sqlite3.connect(db_path)) as conn:
            row = conn.execute(
                "SELECT id, fact, source, ts, category, pinned, updated_at FROM memories WHERE id = ?",
                (int(mem_id),),
            ).fetchone()
    else:
        now = _now_iso()
        updates.append("updated_at = ?")
        params.append(now)
        params.append(int(mem_id))
        with closing(sqlite3.connect(db_path)) as conn:
            with conn:
                cur = conn.execute(f"UPDATE memories SET {', '.join(updates)} WHERE id = ?", params)
                if not cur.rowcount:
                    return None
                row = conn.execute(
                    "SELECT id, fact, source, ts, category, pinned, updated_at FROM memories WHERE id = ?",
                    (int(mem_id),),
                ).fetchone()
    if not row:
        return None
    return {
        "id": int(row[0]),
        "fact": str(row[1]),
        "source": str(row[2] or "auto"),
        "ts": str(row[3] or ""),
        "category": str(row[4] or "general"),
        "pinned": bool(row[5]),
        "updated_at": str(row[6] or row[3] or ""),
    }


def delete_memory(db_path: str, mem_id: int) -> bool:
    if not os.path.isfile(db_path):
        return False
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            cur = conn.execute("DELETE FROM memories WHERE id = ?", (int(mem_id),))
            return int(cur.rowcount or 0) > 0


def export_memories(db_path: str) -> list[dict[str, Any]]:
    return list_memories(db_path, limit=5000)


def import_memories(db_path: str, items: list[dict[str, Any]], max_items: int = 100) -> dict[str, int]:
    added = 0
    skipped = 0
    for it in items[:500]:
        if not isinstance(it, dict):
            skipped += 1
            continue
        fact = str(it.get("fact") or "").strip()
        if len(" ".join(fact.split())) < 3:
            skipped += 1
            continue
        saved = add_memory(
            db_path,
            fact,
            source=str(it.get("source") or "import")[:16],
            max_items=max_items,
            category=str(it.get("category") or "general"),
            pinned=bool(it.get("pinned", False)),
        )
        if saved:
            added += 1
        else:
            skipped += 1
    return {"added": added, "skipped": skipped}


# ---------------------------------------------------------------------------
# Gemini Token Usage & Cost Estimation
# ---------------------------------------------------------------------------

def estimate_gemini_cost_usd(
    model: str,
    prompt_tokens: int,
    output_tokens: int,
    thinking_tokens: int = 0,
) -> float:
    m = (model or "").strip().lower()
    rates = GEMINI_PRICE_TABLE_USD_PER_1M.get(m)
    if rates is None:
        for k, v in GEMINI_PRICE_TABLE_USD_PER_1M.items():
            if k != "default" and k in m:
                rates = v
                break
    if rates is None:
        rates = GEMINI_PRICE_TABLE_USD_PER_1M["default"]
    in_rate, out_rate = rates
    pt = max(0, int(prompt_tokens or 0))
    ot = max(0, int(output_tokens or 0)) + max(0, int(thinking_tokens or 0))
    return round((pt * in_rate + ot * out_rate) / 1_000_000.0, 6)


def record_token_usage(
    db_path: str,
    model: str,
    endpoint: str = "chat",
    prompt_tokens: int = 0,
    output_tokens: int = 0,
    thinking_tokens: int = 0,
) -> dict[str, Any]:
    init_db(db_path)
    now_dt = datetime.now()
    ts = now_dt.isoformat(timespec="seconds")
    date_key = now_dt.strftime("%Y-%m-%d")
    pt = max(0, int(prompt_tokens or 0))
    ot = max(0, int(output_tokens or 0))
    tt = max(0, int(thinking_tokens or 0))
    cost = estimate_gemini_cost_usd(model, pt, ot, tt)
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            conn.execute(
                """
                INSERT INTO token_usage (ts, date_key, model, endpoint, prompt_tokens, output_tokens, thinking_tokens, est_cost_usd)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (ts, date_key, model or "unknown", endpoint or "chat", pt, ot, tt, cost),
            )
    return {
        "ts": ts,
        "date_key": date_key,
        "model": model or "unknown",
        "endpoint": endpoint or "chat",
        "prompt_tokens": pt,
        "output_tokens": ot,
        "thinking_tokens": tt,
        "est_cost_usd": cost,
    }


def get_token_usage_summary(db_path: str, days: int = 14) -> dict[str, Any]:
    safe_days = max(1, min(90, int(days or 14)))
    if not os.path.isfile(db_path):
        return {
            "days": safe_days,
            "daily": [],
            "by_model": [],
            "totals": {"calls": 0, "prompt_tokens": 0, "output_tokens": 0, "thinking_tokens": 0, "est_cost_usd": 0.0},
            "price_table": {k: {"input_per_1m": v[0], "output_per_1m": v[1]} for k, v in GEMINI_PRICE_TABLE_USD_PER_1M.items()},
        }
    init_db(db_path)
    cutoff = (datetime.now() - timedelta(days=safe_days - 1)).strftime("%Y-%m-%d")
    with closing(sqlite3.connect(db_path)) as conn:
        daily_rows = conn.execute(
            """
            SELECT date_key, COUNT(*), SUM(prompt_tokens), SUM(output_tokens), SUM(thinking_tokens), SUM(est_cost_usd)
            FROM token_usage
            WHERE date_key >= ?
            GROUP BY date_key
            ORDER BY date_key ASC
            """,
            (cutoff,),
        ).fetchall()
        model_rows = conn.execute(
            """
            SELECT model, COUNT(*), SUM(prompt_tokens), SUM(output_tokens), SUM(thinking_tokens), SUM(est_cost_usd)
            FROM token_usage
            WHERE date_key >= ?
            GROUP BY model
            ORDER BY SUM(est_cost_usd) DESC, COUNT(*) DESC
            """,
            (cutoff,),
        ).fetchall()

    daily = [
        {
            "date": str(r[0]),
            "calls": int(r[1] or 0),
            "prompt_tokens": int(r[2] or 0),
            "output_tokens": int(r[3] or 0),
            "thinking_tokens": int(r[4] or 0),
            "est_cost_usd": round(float(r[5] or 0.0), 6),
        }
        for r in daily_rows
    ]
    by_model = [
        {
            "model": str(r[0]),
            "calls": int(r[1] or 0),
            "prompt_tokens": int(r[2] or 0),
            "output_tokens": int(r[3] or 0),
            "thinking_tokens": int(r[4] or 0),
            "est_cost_usd": round(float(r[5] or 0.0), 6),
        }
        for r in model_rows
    ]
    totals = {
        "calls": sum(x["calls"] for x in daily),
        "prompt_tokens": sum(x["prompt_tokens"] for x in daily),
        "output_tokens": sum(x["output_tokens"] for x in daily),
        "thinking_tokens": sum(x["thinking_tokens"] for x in daily),
        "est_cost_usd": round(sum(x["est_cost_usd"] for x in daily), 6),
    }
    return {
        "days": safe_days,
        "daily": daily,
        "by_model": by_model,
        "totals": totals,
        "price_table": {k: {"input_per_1m": v[0], "output_per_1m": v[1]} for k, v in GEMINI_PRICE_TABLE_USD_PER_1M.items()},
    }


# ---------------------------------------------------------------------------
# PC Agent & Action Audit Log
# ---------------------------------------------------------------------------

def append_audit_log(
    db_path: str,
    action: str,
    status: str,
    *,
    source: str = "anna_llm",
    params: Optional[dict[str, Any]] = None,
    result_summary: str = "",
    max_rows: int = 500,
) -> dict[str, Any]:
    init_db(db_path)
    now = _now_iso()
    p_json = json.dumps(params or {}, ensure_ascii=False)[:1000]
    summary = str(result_summary or "")[:500]
    with closing(sqlite3.connect(db_path)) as conn:
        with conn:
            cur = conn.execute(
                """
                INSERT INTO audit_log (ts, source, action, params_json, status, result_summary)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (now, (source or "anna_llm")[:32], (action or "")[:80], p_json, (status or "")[:32], summary),
            )
            new_id = int(cur.lastrowid)
            if max_rows > 0:
                conn.execute(
                    "DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY id DESC LIMIT ?)",
                    (int(max_rows),),
                )
    return {
        "id": new_id,
        "ts": now,
        "source": (source or "anna_llm")[:32],
        "action": (action or "")[:80],
        "params": params or {},
        "status": (status or "")[:32],
        "result_summary": summary,
    }


def list_audit_log(
    db_path: str,
    limit: int = 100,
    *,
    status: str = "",
    action: str = "",
) -> list[dict[str, Any]]:
    if limit <= 0 or not os.path.isfile(db_path):
        return []
    init_db(db_path)
    clauses: list[str] = []
    params: list[Any] = []
    if status and status.strip():
        clauses.append("status = ?")
        params.append(status.strip())
    if action and action.strip():
        clauses.append("action LIKE ?")
        params.append(f"%{action.strip()}%")
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    params.append(max(1, min(500, int(limit))))
    with closing(sqlite3.connect(db_path)) as conn:
        rows = conn.execute(
            f"SELECT id, ts, source, action, params_json, status, result_summary FROM audit_log {where} ORDER BY id DESC LIMIT ?",
            params,
        ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        try:
            p_obj = json.loads(r[4] or "{}")
            if not isinstance(p_obj, dict):
                p_obj = {}
        except (ValueError, TypeError):
            p_obj = {}
        out.append(
            {
                "id": int(r[0]),
                "ts": str(r[1]),
                "source": str(r[2]),
                "action": str(r[3]),
                "params": p_obj,
                "status": str(r[5]),
                "result_summary": str(r[6]),
            }
        )
    return out


def voice_cache_key(text: str, preset: str, voice_sig: str = "", language: str = "vi") -> str:
    lang_norm = (language or "vi").strip().lower()
    lang_prefix = "ja:" if lang_norm.startswith("ja") else ""
    base_prefix = f"{preset}:{voice_sig}" if voice_sig else preset
    return hashlib.sha256(f"{lang_prefix}{base_prefix}:{text.strip()}".encode("utf-8")).hexdigest()[:24]


def touch_wav_cache_entry(path: str | Path) -> None:
    """Refresh mtime/atime on cache hit so LRU eviction preserves hot WAV clips."""
    try:
        os.utime(path, None)
    except OSError:
        pass


def prune_wav_cache_lru(
    cache_dir: str | Path,
    *,
    max_bytes: int = MAX_VOICE_CACHE_BYTES,
    max_files: int = MAX_VOICE_CACHE_FILES,
    protect_paths: tuple[str | Path, ...] = (),
) -> int:
    """Evict oldest `.wav` cache files strictly inside `cache_dir` until within size & count budgets.

    Skips non-`.wav`, symlinks, and active `_tmp_*` / `*.tmp` files mid-write.
    """
    root = Path(cache_dir).resolve()
    if not root.is_dir():
        return 0
    protected: set[Path] = set()
    for p in protect_paths:
        try:
            protected.add(Path(p).resolve())
        except OSError:
            continue

    entries: list[tuple[int, str, Path, int]] = []
    total_bytes = 0
    total_files = 0
    deleted = 0
    with _CACHE_PRUNE_LOCK:
        try:
            with os.scandir(root) as it:
                for de in it:
                    name_low = de.name.lower()
                    if not name_low.endswith(".wav") or name_low.startswith("_tmp_") or ".tmp" in name_low:
                        continue
                    try:
                        if not de.is_file(follow_symlinks=False):
                            continue
                        st = de.stat(follow_symlinks=False)
                        fp = Path(de.path).resolve()
                    except OSError:
                        continue
                    if fp.parent != root:
                        continue
                    total_bytes += st.st_size
                    total_files += 1
                    if fp not in protected:
                        entries.append((st.st_mtime_ns, de.name, fp, st.st_size))
        except OSError:
            return 0

        if total_bytes <= max_bytes and total_files <= max_files:
            return 0

        entries.sort(key=lambda item: (item[0], item[1]))
        for _mtime, _name, fp, sz in entries:
            if total_bytes <= max_bytes and total_files <= max_files:
                break
            try:
                fp.unlink(missing_ok=True)
                total_bytes -= sz
                total_files -= 1
                deleted += 1
            except OSError:
                continue
    return deleted
