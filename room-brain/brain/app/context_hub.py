"""Read-only inventory snapshot storage & zero-bloat selective context retrieval."""

from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import time
from typing import Any, Optional

from .pc_tools import PcToolsManager, is_sensitive_filename, read_notes_summary, redact_sensitive_text


_FORBIDDEN_KEY_RE = re.compile(r"(secret|token|password|passwd|api_?key|auth|cookie|credential|enc_?key|mac_?key)", re.I)

_INVENTORY_KEYWORDS = (
    "linh kiện", "kho", "còn mấy", "hộp", "ngăn", "tồn", "ic ", "cảm biến", "module",
    "điện trở", "tụ điện", "transistor", "mosfet", "op-amp", "opamp", "esp32", "arduino",
    "sắp hết", "thiếu", "cần mua", "bom", "ngân sách", "dự án", "project", "lộ trình",
    "roadmap", "room brain", "hologram", "còn hàng", "hết hàng", "ở đâu", "inventory",
)
_LOW_STOCK_KEYWORDS = ("thiếu", "sắp hết", "hết hàng", "cần mua", "mua thêm", "low stock")
_PROJECT_KEYWORDS = ("dự án", "project", "bom", "ngân sách", "lộ trình", "roadmap", "mua sắm", "tiến độ")
_WORKSPACE_KEYWORDS = (
    "repo", "git", "code", "commit", "workspace", "bedlight", "esp32", "ee-lab",
    "room-brain", "thư mục", "readme", "branch", "diff",
)
_SLEEP_KEYWORDS = (
    "giấc ngủ", "ngủ mấy tiếng", "hôm qua ngủ", "lịch sử ngủ", "phiên ngủ",
    "sleep log", "ngủ ngon", "thức khuya", "ngủ sâu",
)
_PC_STATS_KEYWORDS = (
    "cpu", "ram", "gpu", "rtx", "vram", "pin", "battery", "ổ cứng", "disk",
    "nóng máy", "lag", "tiến trình", "process", "máy tính", "laptop", "tài nguyên",
)
_NOTES_KEYWORDS = ("ghi chú", "note", "todo", "nhắc việc", "việc cần làm")
_CLIPBOARD_KEYWORDS = ("clipboard", "vừa copy", "bộ nhớ tạm", "mới copy", "copy cái")

_PROFILE_TOPIC_KEYWORDS: dict[str, tuple[str, ...]] = {
    "lab": (
        "mạch", "op-amp", "opamp", "fpga", "verilog", "systemverilog", "quartus", "breadboard",
        "oscilloscope", "dao động ký", "máy phát", "nguồn", "đồ đo", "bàn lab", "74hc", "74ls",
        "at28c64", "sst39", "6264", "62256", "mcp602", "tl074", "ad633", "dg412", "cd4066",
        "de10", "de23", "esp32", "esp8266", "arduino", "raspberry", "zt-703", "fy6900",
        "udp3305", "ut39e", "zk-4kx", "hub75", "ne555", "sram", "eeprom",
    ),
    "software": (
        "proteus", "ltspice", "matlab", "latex", "overleaf", "autohotkey", "platformio",
        "vs code", "vscode", "mô phỏng", "numpy", "matplotlib", "smart ee lab", "home assistant",
    ),
    "racing_games": (
        "f1", "formula 1", "đua xe", "sim racing", "g923", "assetto", "spa", "monaco",
        "jeddah", "red bull ring", "le mans", "nürburgring", "nurburgring", "chiến thuật",
        "telemetry", "dark souls", "minecraft", "atm10", "fabric", "satisfactory", "cyberpunk",
        "chơi game", "game",
    ),
    "puzzles_media": (
        "minesweeper", "sudoku", "nonogram", "wordle", "binary puzzle", "domino", "yahtzee",
        "puzzle", "giải đố", "harry potter", "mcu", "marvel", "tam thể", "all tomorrows",
        "rusty lake", "death note", "money heist", "manga", "truyện", "ocr",
    ),
}

_MAX_TOTAL_CHARS = 1800
_WORKSPACE_CACHE_TTL = 30.0
_SLEEP_CACHE_TTL = 60.0


def _safe_str(val: Any, max_len: int = 160) -> str:
    if val is None:
        return ""
    return " ".join(redact_sensitive_text(str(val)).split())[:max_len]


def _safe_num(val: Any, default: int = 0) -> int:
    if isinstance(val, bool):
        return default
    try:
        return max(0, int(round(float(val))))
    except (TypeError, ValueError, OverflowError):
        return default


def _strip_forbidden_dict(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: _strip_forbidden_dict(v) for k, v in obj.items() if not _FORBIDDEN_KEY_RE.search(str(k))}
    if isinstance(obj, list):
        return [_strip_forbidden_dict(x) for x in obj[:50]]
    return obj


def sanitize_inventory_snapshot(raw: Any) -> dict[str, Any]:
    """Strictly allowlist read-only lab/project fields and drop every secret/token/key."""
    src = raw if isinstance(raw, dict) else {}
    now_iso = datetime.now().isoformat(timespec="seconds")

    boxes: list[dict[str, Any]] = []
    for b in (src.get("boxes") or [])[:100]:
        if not isinstance(b, dict):
            continue
        bid = _safe_str(b.get("id"), 60)
        name = _safe_str(b.get("name"), 100)
        if not bid and not name:
            continue
        boxes.append({"id": bid, "name": name, "note": _safe_str(b.get("note"), 160)})

    box_name_by_id = {b["id"]: b["name"] for b in boxes if b["id"]}

    parts: list[dict[str, Any]] = []
    for p in (src.get("parts") or [])[:2000]:
        if not isinstance(p, dict):
            continue
        pid = _safe_str(p.get("id"), 60)
        if pid.startswith("__ext_") or pid == "__temp_form__":
            continue
        name = _safe_str(p.get("name"), 120)
        if not name:
            continue
        box_id = _safe_str(p.get("boxId") or p.get("box_id"), 60)
        box_name = _safe_str(p.get("box_name"), 100) or box_name_by_id.get(box_id, "")
        location = _safe_str(p.get("location"), 160)
        if not location:
            cell = _safe_str(p.get("cell"), 20)
            sub = _safe_str(p.get("subCell") or p.get("sub_cell"), 20)
            loc_bits = [x for x in (box_name, cell, f"Ngăn {sub}" if sub else "") if x]
            location = " • ".join(loc_bits)
        parts.append(
            {
                "id": pid,
                "name": name,
                "category": _safe_str(p.get("category"), 60),
                "package": _safe_str(p.get("package"), 40),
                "qty": _safe_num(p.get("qty"), 0),
                "inUse": _safe_num(p.get("inUse") if p.get("inUse") is not None else p.get("in_use"), 0),
                "minQty": _safe_num(p.get("minQty") if p.get("minQty") is not None else p.get("min_qty"), 0),
                "box_name": box_name,
                "location": location,
                "project": _safe_str(p.get("project"), 120),
                "desc": _safe_str(p.get("desc"), 180),
                "notes": _safe_str(p.get("notes"), 180),
            }
        )

    projects: list[dict[str, Any]] = []
    for pr in (src.get("projects") or [])[:200]:
        if not isinstance(pr, dict):
            continue
        name = _safe_str(pr.get("name") or pr.get("title"), 120)
        if not name:
            continue
        projects.append(
            {
                "id": _safe_str(pr.get("id"), 60),
                "name": name,
                "status": _safe_str(pr.get("status"), 40),
                "note": _safe_str(pr.get("note") or pr.get("desc"), 200),
            }
        )

    rb_clean: dict[str, Any] = {}
    rb_raw = src.get("room_brain_progress")
    if isinstance(rb_raw, dict):
        stripped = _strip_forbidden_dict(rb_raw)
        if isinstance(stripped, dict):
            rb_clean = {
                "done_steps": _safe_num(stripped.get("done_steps"), 0),
                "total_steps": _safe_num(stripped.get("total_steps"), 0),
                "pct": _safe_num(stripped.get("pct"), 0),
                "active_tasks": [
                    _safe_str(t, 100) for t in (stripped.get("active_tasks") or [])[:12] if _safe_str(t, 100)
                ],
                "unbought_bom": [
                    {
                        "name": _safe_str(it.get("name"), 100),
                        "price_vnd": _safe_num(it.get("price_vnd") or it.get("priceVnd"), 0),
                        "qty": max(1, _safe_num(it.get("qty"), 1)),
                        "batch": _safe_num(it.get("batch"), 1),
                    }
                    for it in (stripped.get("unbought_bom") or [])[:20]
                    if isinstance(it, dict) and _safe_str(it.get("name"), 100)
                ],
            }

    return {
        "updated_at": _safe_str(src.get("updated_at"), 40) or now_iso,
        "boxes": boxes,
        "parts": parts,
        "projects": projects,
        "room_brain_progress": rb_clean,
    }


class InventorySnapshotStore:
    """Thread-safe mtime-cached JSON snapshot store for sanitized EE Lab inventory."""

    def __init__(self, path: str) -> None:
        self.path = Path(path)
        self._lock = threading.Lock()
        self._cached_mtime: float = -1.0
        self._cached_data: Optional[dict[str, Any]] = None

    def save(self, raw_payload: Any) -> dict[str, Any]:
        clean = sanitize_inventory_snapshot(raw_payload)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        with self._lock:
            tmp.write_text(json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, self.path)
            self._cached_data = clean
            try:
                self._cached_mtime = self.path.stat().st_mtime
            except OSError:
                self._cached_mtime = time.time()
        return self.get_status()

    def load(self) -> Optional[dict[str, Any]]:
        with self._lock:
            if not self.path.is_file():
                self._cached_data = None
                self._cached_mtime = -1.0
                return None
            try:
                mtime = self.path.stat().st_mtime
            except OSError:
                return self._cached_data
            if self._cached_data is not None and mtime == self._cached_mtime:
                return self._cached_data
            try:
                parsed = json.loads(self.path.read_text(encoding="utf-8"))
                self._cached_data = sanitize_inventory_snapshot(parsed)
                self._cached_mtime = mtime
                return self._cached_data
            except (OSError, json.JSONDecodeError, ValueError):
                return None

    def get_status(self) -> dict[str, Any]:
        data = self.load()
        if not data:
            return {
                "synced": False,
                "updated_at": "",
                "counts": {"parts": 0, "boxes": 0, "projects": 0, "unbought_bom": 0},
            }
        rb = data.get("room_brain_progress") or {}
        return {
            "synced": True,
            "updated_at": str(data.get("updated_at") or ""),
            "counts": {
                "parts": len(data.get("parts") or []),
                "boxes": len(data.get("boxes") or []),
                "projects": len(data.get("projects") or []),
                "unbought_bom": len(rb.get("unbought_bom") or []),
            },
        }


def _match_part_in_text(text_low: str, parts: list[dict[str, Any]]) -> bool:
    for p in parts:
        nm = str(p.get("name") or "").strip().lower()
        if len(nm) >= 4 and nm in text_low:
            return True
    return False


def _format_inventory_block(user_text_low: str, data: dict[str, Any]) -> str:
    parts: list[dict[str, Any]] = data.get("parts") or []
    boxes: list[dict[str, Any]] = data.get("boxes") or []
    projects: list[dict[str, Any]] = data.get("projects") or []
    rb: dict[str, Any] = data.get("room_brain_progress") or {}

    tokens = [t for t in re.findall(r"[0-9a-zA-Zà-ỹÀ-Ỹ_\-]+", user_text_low) if len(t) >= 2]
    stop = {"còn", "mấy", "con", "cái", "trong", "kho", "không", "linh", "kiện", "nào", "đang", "của", "mình", "cho", "hỏi", "với", "lại", "xem", "nằm", "đâu"}
    q_tokens = [t for t in tokens if t not in stop]

    scored: list[tuple[int, dict[str, Any]]] = []
    for p in parts:
        nm = str(p.get("name") or "").lower()
        blob = " ".join(
            [
                nm,
                str(p.get("category") or "").lower(),
                str(p.get("desc") or "").lower(),
                str(p.get("project") or "").lower(),
                str(p.get("location") or "").lower(),
                str(p.get("notes") or "").lower(),
            ]
        )
        score = 0
        if len(nm) >= 3 and nm in user_text_low:
            score += 10
        for tok in q_tokens:
            if tok in nm:
                score += 4
            elif tok in blob:
                score += 1
        if score > 0:
            scored.append((score, p))
    scored.sort(key=lambda x: (-x[0], str(x[1].get("name") or "")))

    lines = [
        f"Kho EE Lab (cập nhật {data.get('updated_at', '')}: {len(parts)} linh kiện, {len(boxes)} hộp, {len(projects)} dự án):"
    ]
    if scored:
        lines.append("Khớp truy vấn:")
        for _s, p in scored[:8]:
            loc = p.get("location") or p.get("box_name") or "chưa rõ hộp"
            proj = f" | dự án: {p['project']}" if p.get("project") else ""
            lines.append(
                f"- {p['name']}: còn {p['qty']} (đang dùng {p['inUse']}, tối thiểu {p['minQty']}) | {loc}{proj}"
            )

    if any(k in user_text_low for k in _LOW_STOCK_KEYWORDS):
        low = [p for p in parts if p.get("minQty", 0) > 0 and p.get("qty", 0) <= p.get("minQty", 0)]
        if low:
            lines.append("Linh kiện sắp hết/thiếu:")
            for p in low[:8]:
                lines.append(f"- {p['name']}: {p['qty']}/{p['minQty']} ({p.get('location') or 'chưa rõ hộp'})")
        else:
            lines.append("Hiện không có linh kiện nào dưới mức tối thiểu.")

    if any(k in user_text_low for k in _PROJECT_KEYWORDS):
        if projects:
            lines.append("Dự án EE Lab: " + "; ".join(f"{pr['name']}" + (f" ({pr['status']})" if pr.get("status") else "") for pr in projects[:6]))
        if rb:
            prog_txt = f"Tiến độ Room Brain: {rb.get('done_steps', 0)}/{rb.get('total_steps', 0)} bước ({rb.get('pct', 0)}%)"
            active = rb.get("active_tasks") or []
            if active:
                prog_txt += " | Đang làm: " + ", ".join(active[:4])
            lines.append(prog_txt)
            unbought = rb.get("unbought_bom") or []
            if unbought:
                lines.append(
                    "BOM chưa mua: " + "; ".join(f"{b['name']} (~{b['price_vnd']}đ)" for b in unbought[:6])
                )

    if len(lines) == 1 and parts:
        lines.append("Một số linh kiện trong kho: " + ", ".join(p["name"] for p in parts[:8]))
    return "\n".join(lines)[:900]


def _read_workspace_summary(workspace_dirs: list[str], user_text_low: str, cache_state: dict[str, Any]) -> str:
    now_m = time.monotonic()
    ws_cache = cache_state.setdefault("ws_cache", {"ts": 0.0, "text": ""})
    summary = str(ws_cache.get("text") or "")
    if not summary or (now_m - float(ws_cache.get("ts") or 0.0)) > _WORKSPACE_CACHE_TTL:
        lines: list[str] = []
        for raw_root in workspace_dirs:
            root = Path(raw_root)
            if not root.is_dir():
                continue
            is_monorepo = (root / ".git").exists()
            for sub in sorted(root.iterdir()):
                if not sub.is_dir() or sub.name.startswith("."):
                    continue
                if not is_monorepo and not (sub / ".git").exists():
                    continue
                repo_dir = root if is_monorepo else sub
                pathspec = ["--", sub.name] if is_monorepo else []
                try:
                    st_res = subprocess.run(
                        ["git", "-C", str(repo_dir), "status", "--short", *pathspec],
                        shell=False,
                        capture_output=True,
                        text=True,
                        timeout=2.0,
                    )
                    log_res = subprocess.run(
                        ["git", "-C", str(repo_dir), "log", "-1", "--pretty=%h %s", *pathspec],
                        shell=False,
                        capture_output=True,
                        text=True,
                        timeout=2.0,
                    )
                    dirty_lines = [ln for ln in (st_res.stdout or "").splitlines() if ln.strip()]
                    st_txt = f"{len(dirty_lines)} thay đổi" if dirty_lines else "sạch"
                    head_txt = (log_res.stdout or "").strip()[:70]
                    lines.append(f"- {sub.name}: {st_txt} | {head_txt}")
                except (OSError, subprocess.SubprocessError):
                    lines.append(f"- {sub.name}: không đọc được git")
        summary = ("Workspace code trên máy:\n" + "\n".join(lines)) if lines else ""
        ws_cache["ts"] = now_m
        ws_cache["text"] = summary

    extra = ""
    if "readme" in user_text_low or "todo" in user_text_low:
        for raw_root in workspace_dirs:
            root = Path(raw_root)
            if not root.is_dir():
                continue
            for fname in ("README.md", "TODO.md"):
                if fname.lower().split(".")[0] not in user_text_low:
                    continue
                cand = root / fname
                if cand.is_file() and not is_sensitive_filename(cand):
                    try:
                        txt = " ".join(redact_sensitive_text(cand.read_text(encoding="utf-8", errors="replace")).split())
                        extra = f"\n[{fname}] {txt[:400]}"
                        break
                    except OSError:
                        continue
            if extra:
                break
    return (summary + extra)[:700]


def _format_sleep_sessions_block(bedlight_client: Any, cache_state: dict[str, Any]) -> str:
    if bedlight_client is None or not hasattr(bedlight_client, "fetch_sleep_sessions"):
        return ""
    now_m = time.monotonic()
    slp_cache = cache_state.setdefault("sleep_cache", {"ts": 0.0, "sessions": []})
    sessions = slp_cache.get("sessions") or []
    if (now_m - float(slp_cache.get("ts") or 0.0)) > _SLEEP_CACHE_TTL:
        fetched = bedlight_client.fetch_sleep_sessions(limit=5, timeout=1.5)
        slp_cache["ts"] = now_m
        slp_cache["sessions"] = fetched
        sessions = fetched
    if not sessions:
        return "Lịch sử giấc ngủ (Bedlight): chưa có dữ liệu hoặc Bedlight đang offline."
    lines = ["Lịch sử giấc ngủ gần nhất (Bedlight SD):"]
    for s in sessions[-5:]:
        lines.append(
            f"- {s.get('start_ts')} → {s.get('end_ts')} | {s.get('dur_min')} phút | {s.get('type') or 'sleep'} "
            f"| TB {s.get('avg_temp_c')}°C, CO2 {s.get('avg_co2_ppm')}ppm"
        )
    return "\n".join(lines)[:550]


def _format_pc_stats_block(stats: dict[str, Any]) -> str:
    if not stats:
        return ""
    bits: list[str] = []
    if stats.get("cpu_pct") is not None:
        bits.append(f"CPU {stats['cpu_pct']}%")
    if stats.get("ram_used_gb") is not None:
        bits.append(f"RAM {stats['ram_used_gb']}/{stats['ram_total_gb']}GB ({stats['ram_pct']}%)")
    gpu = stats.get("gpu")
    if isinstance(gpu, dict):
        bits.append(
            f"GPU {gpu.get('name', '')} {gpu.get('temp_c')}°C / util {gpu.get('util_pct')}% / VRAM {gpu.get('vram_used_mb')}/{gpu.get('vram_total_mb')}MB"
        )
    if stats.get("battery_pct") is not None:
        chg = "đang sạc" if stats.get("battery_plugged") else "dùng pin"
        bits.append(f"Pin {int(stats['battery_pct'])}% ({chg})")
    if stats.get("disk_free_gb") is not None:
        bits.append(f"Ổ đĩa trống {stats['disk_free_gb']}/{stats['disk_total_gb']}GB")
    procs = stats.get("top_processes") or []
    proc_txt = ", ".join(f"{p['name']} ({p['ram_pct']}%)" for p in procs[:3])
    out = "Thông số PC hiện tại: " + " | ".join(bits)
    if proc_txt:
        out += f"\nTop app ăn RAM: {proc_txt}"
    return out[:450]


def _classify_profile_section(heading: str) -> str:
    h = (heading or "").strip().lower()
    if any(k in h for k in ("lab", "phần cứng", "điện tử", "hardware")):
        return "lab"
    if any(k in h for k in ("phần mềm", "công cụ", "lập trình", "software", "tool")):
        return "software"
    if any(k in h for k in ("đua xe", "game", "trò chơi", "racing")):
        return "racing_games"
    if any(k in h for k in ("giải đố", "sở thích", "puzzle", "media")):
        return "puzzles_media"
    return h


def parse_user_profile_md(raw_text: str) -> dict[str, Any]:
    """Parse 2-tier markdown profile into always-on `core` and keyword-gated `topics`."""
    core_lines: list[str] = []
    topics: dict[str, list[str]] = {}
    section = ""
    subsection = ""
    for raw_line in (raw_text or "").splitlines():
        line = raw_line.strip()
        if not line or line.startswith(">") or line.startswith("# "):
            continue
        if line.startswith("## "):
            sec_title = line[3:].strip().lower()
            if "core" in sec_title or "cốt lõi" in sec_title:
                section = "core"
            elif "chi tiết" in sec_title or "chủ đề" in sec_title or "topic" in sec_title:
                section = "topics"
            else:
                section = "other"
            subsection = ""
            continue
        if line.startswith("### ") and section == "topics":
            subsection = line[4:].strip()
            topics.setdefault(subsection, [])
            continue
        cleaned = redact_sensitive_text(line)
        if section == "core":
            core_lines.append(cleaned)
        elif section == "topics" and subsection:
            topics[subsection].append(cleaned)

    core_txt = "\n".join(core_lines).strip()[:600]
    topic_entries: list[dict[str, str]] = []
    for title, lines in topics.items():
        body = "\n".join(lines).strip()[:700]
        if body:
            topic_entries.append({"title": title, "bucket": _classify_profile_section(title), "text": body})
    return {"core": core_txt, "topics": topic_entries}


class UserProfileStore:
    """Thread-safe mtime-cached reader for local gitignored data/user_profile.md."""

    def __init__(self, path: str) -> None:
        self.path = Path(path)
        self._lock = threading.Lock()
        self._cached_mtime: float = -1.0
        self._cached: dict[str, Any] = {"core": "", "topics": []}

    def load(self) -> dict[str, Any]:
        with self._lock:
            if not self.path.is_file():
                self._cached_mtime = -1.0
                self._cached = {"core": "", "topics": []}
                return self._cached
            try:
                mtime = self.path.stat().st_mtime
            except OSError:
                return self._cached
            if mtime == self._cached_mtime:
                return self._cached
            try:
                raw = self.path.read_text(encoding="utf-8", errors="replace")
                self._cached = parse_user_profile_md(raw)
                self._cached_mtime = mtime
            except OSError:
                pass
            return self._cached

    def get_core(self) -> str:
        return str(self.load().get("core") or "")

    def match_topic_blocks(self, user_text: str, max_chars: int = 750) -> list[str]:
        t_low = (user_text or "").strip().lower()
        if not t_low:
            return []
        topics = self.load().get("topics") or []
        hits: list[str] = []
        used = 0
        for item in topics:
            bucket = str(item.get("bucket") or "")
            kws = _PROFILE_TOPIC_KEYWORDS.get(bucket, ())
            title_low = str(item.get("title") or "").lower()
            matched = any(kw in t_low for kw in kws) or (len(title_low) >= 4 and title_low in t_low)
            if not matched:
                continue
            chunk = f"Hồ sơ liên quan ({item['title']}):\n{item['text']}"
            remain = max_chars - used
            if remain <= 60:
                break
            piece = chunk[:remain]
            hits.append(piece)
            used += len(piece) + 2
        return hits


def build_selective_context_blocks(
    user_text: str,
    permissions: dict[str, bool],
    inventory_store: InventorySnapshotStore,
    pc_manager: PcToolsManager,
    bedlight_client: Any = None,
    cache_state: Optional[dict[str, Any]] = None,
    user_profile_store: Optional[UserProfileStore] = None,
    forced_tags: Optional[set[str]] = None,
) -> list[str]:
    """Return ONLY relevant read-only context blocks (empty list on casual chat = 0 extra tokens)."""
    t_low = (user_text or "").strip().lower()
    tags = {str(t).strip().lower() for t in (forced_tags or set()) if t}
    if not t_low and not tags:
        return []
    cstate = cache_state if cache_state is not None else {}
    blocks: list[str] = []

    # 1. Inventory & EE Lab Projects
    if permissions.get("inventory_read"):
        snap = inventory_store.load()
        inv_hit = ("lab" in tags) or any(kw in t_low for kw in _INVENTORY_KEYWORDS)
        if snap and (inv_hit or _match_part_in_text(t_low, snap.get("parts") or [])):
            blocks.append(_format_inventory_block(t_low, snap))
        elif inv_hit and (("lab" in tags) or any(k in t_low for k in ("kho", "linh kiện", "bom", "còn mấy"))):
            blocks.append("Kho EE Lab: chưa được đồng bộ từ PWA (nhắc người dùng bấm 'Đồng bộ kho ngay cho Anna').")

    # 2. Local Code Workspace
    if permissions.get("workspace_read") and (("pc" in tags) or ("workspace" in tags) or any(kw in t_low for kw in _WORKSPACE_KEYWORDS)):
        ws_txt = _read_workspace_summary(pc_manager.get_workspace_dirs(), t_low, cstate)
        if ws_txt:
            blocks.append(ws_txt)

    # 3. Bedlight Sleep History
    if permissions.get("sleep_history_read") and (("sleep" in tags) or any(kw in t_low for kw in _SLEEP_KEYWORDS)):
        slp_txt = _format_sleep_sessions_block(bedlight_client, cstate)
        if slp_txt:
            blocks.append(slp_txt)

    # 4. PC Stats
    if permissions.get("pc_stats_read") and (("pc" in tags) or any(kw in t_low for kw in _PC_STATS_KEYWORDS)):
        st_txt = _format_pc_stats_block(pc_manager.get_stats())
        if st_txt:
            blocks.append(st_txt)

    # 5. Notes
    if permissions.get("pc_notes_read") and (("notes" in tags) or any(kw in t_low for kw in _NOTES_KEYWORDS)):
        n_txt = read_notes_summary(pc_manager.get_notes_dirs(), query=user_text, max_chars=500)
        if n_txt:
            blocks.append("Ghi chú cục bộ (chỉ đọc):\n" + n_txt)

    # 6. Clipboard (OFF by default!)
    if ("clipboard" in tags) or any(kw in t_low for kw in _CLIPBOARD_KEYWORDS):
        if permissions.get("pc_clipboard_read"):
            clip = pc_manager.get_clipboard(max_chars=400)
            if clip:
                blocks.append(f"Nội dung clipboard hiện tại (đã lọc key/token): {clip}")
            else:
                blocks.append("Clipboard hiện tại đang trống hoặc không có văn bản.")
        else:
            blocks.append("Quyền đọc clipboard hiện đang TẮT — hãy bảo người dùng bật 'Đọc Clipboard' trong bảng Quyền trên PWA nếu muốn.")

    # 7. On-demand User Profile topic snippets (0 tokens on casual chat)
    if user_profile_store is not None:
        topic_hits = user_profile_store.match_topic_blocks(user_text, max_chars=750)
        if not topic_hits and "profile" in tags:
            topics = user_profile_store.load().get("topics") or []
            for item in topics[:2]:
                topic_hits.append(f"Hồ sơ liên quan ({item['title']}):\n{item['text']}"[:350])
        blocks.extend(topic_hits)

    # Hard total budget guard
    capped: list[str] = []
    used = 0
    for blk in blocks:
        if not blk:
            continue
        remain = _MAX_TOTAL_CHARS - used
        if remain <= 60:
            break
        piece = blk[:remain]
        capped.append(piece)
        used += len(piece) + 2
    return capped
