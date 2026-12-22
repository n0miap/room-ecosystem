"""Safe, whitelisted Windows PC Agent tools with PWA-only approval gate."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading
import time
from typing import Any, Callable, Optional
import uuid

try:
    import psutil  # type: ignore
except ImportError:  # pragma: no cover
    psutil = None


DEFAULT_PERMISSIONS: dict[str, bool] = {
    "inventory_read": True,
    "workspace_read": True,
    "sleep_history_read": True,
    "pc_stats_read": True,
    "pc_media_control": True,
    "pc_open_app": True,
    "pc_power_control": True,
    "pc_run_script": True,
    "pc_notes_read": True,
    "pc_clipboard_read": False,
}

SENSITIVE_ACTIONS = frozenset({"pc.lock", "pc.sleep", "pc.shutdown_timer", "pc.run_script"})
SAFE_PC_ACTIONS = frozenset({"pc.media", "pc.open_app", "pc.cancel_shutdown"})
MEDIA_COMMANDS = frozenset({"play_pause", "next", "prev", "mute", "vol_up", "vol_down"})

_ACTION_TO_PERM: dict[str, str] = {
    "pc.media": "pc_media_control",
    "pc.open_app": "pc_open_app",
    "pc.cancel_shutdown": "pc_power_control",
    "pc.lock": "pc_power_control",
    "pc.sleep": "pc_power_control",
    "pc.shutdown_timer": "pc_power_control",
    "pc.run_script": "pc_run_script",
}

_MEDIA_VK_CODES: dict[str, int] = {
    "play_pause": 0xB3,  # VK_MEDIA_PLAY_PAUSE
    "next": 0xB0,        # VK_MEDIA_NEXT_TRACK
    "prev": 0xB1,        # VK_MEDIA_PREV_TRACK
    "mute": 0xAD,        # VK_VOLUME_MUTE
    "vol_up": 0xAF,      # VK_VOLUME_UP
    "vol_down": 0xAE,    # VK_VOLUME_DOWN
}

_SENSITIVE_NAME_TOKENS = ("secret", "token", "credential", "password", "passwd")
_SENSITIVE_EXACT_NAMES = frozenset(
    {".env", "secrets.h", "discord_config.json", "discord_soundboard.json", "id_rsa", "id_ed25519"}
)
_SENSITIVE_EXTS = frozenset({".key", ".pem", ".pfx", ".p12", ".kdbx"})

_REDACT_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z_\-]{20,}"),
    re.compile(r"sk-[0-9A-Za-z_\-]{20,}"),
    re.compile(r"gh[pousr]_[0-9A-Za-z]{20,}"),
    re.compile(r"eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+"),
    re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._\-+/=]{8,}"),
    re.compile(r"(?i)\b(api[_-]?key|token|password|passwd|secret)\s*[:=]\s*['\"]?[^\s'\",;]{4,}"),
)

_APPROVAL_TTL_SEC = 60.0
_MAX_PENDING_APPROVALS = 10
_SAFE_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,39}$")
_SHELL_META_RE = re.compile(r"[;&|`$><\r\n]")
_URL_FORBIDDEN_RE = re.compile(r"[;|`$><\r\n\"']")
_BLOCKED_EXECUTABLES = frozenset(
    {
        "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe",
        "wscript", "wscript.exe", "cscript", "cscript.exe", "mshta", "mshta.exe",
        "format", "format.com", "diskpart", "diskpart.exe", "reg", "reg.exe",
        "bcdedit", "bcdedit.exe", "takeown", "takeown.exe", "icacls", "icacls.exe",
        "del", "erase", "rd", "rmdir", "rm", "sh", "bash", "wsl", "wsl.exe",
    }
)


def _default_discord_app() -> dict[str, Any]:
    local_app = os.environ.get("LOCALAPPDATA", "")
    updater = Path(local_app) / "Discord" / "Update.exe" if local_app else None
    if updater and updater.is_file():
        return {
            "id": "discord",
            "label": "Discord",
            "kind": "command",
            "target": str(updater),
            "args": ["--processStart", "Discord.exe"],
        }
    return {"id": "discord", "label": "Discord", "kind": "url", "target": "discord://"}


def _default_chrome_app() -> dict[str, Any]:
    candidates = [
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Google" / "Chrome" / "Application" / "chrome.exe",
    ]
    for exe in candidates:
        if exe.is_file():
            return {"id": "chrome", "label": "Google Chrome", "kind": "command", "target": str(exe), "args": []}
    return {"id": "chrome", "label": "Google Chrome", "kind": "url", "target": "https://www.google.com"}


def _default_vscode_app() -> dict[str, Any]:
    exe = shutil.which("code.cmd") or shutil.which("code") or "code.cmd"
    return {
        "id": "vscode",
        "label": "VS Code (Room Ecosystem)",
        "kind": "command",
        "target": exe,
        "args": [r"C:\Projects\room-ecosystem\room-ecosystem.code-workspace"],
    }


def default_pc_tools_config(config_path: str | Path) -> dict[str, Any]:
    """Build default safe pc_tools.json configuration anchored next to config_path."""
    data_dir = Path(config_path).resolve().parent
    notes_dir = str(data_dir / "notes")
    git_check_code = (
        "import pathlib, subprocess; "
        "root = pathlib.Path(r'C:\\Projects\\room-ecosystem'); "
        "mono = (root / '.git').exists(); "
        "[print(f'=== {r} ===\\n' + (subprocess.run("
        "['git','-C',str(root if mono else root/r),'status','--short', *(['--', r] if mono else [])],"
        "capture_output=True,text=True,timeout=5).stdout.strip() or '(clean)')) "
        "for r in ('bedlight','esp32s3-fft','ee-lab-pwa','room-brain','aerial-hologram-s31') if (root/r).is_dir()]"
    )
    return {
        "permissions": dict(DEFAULT_PERMISSIONS),
        "apps": [
            _default_vscode_app(),
            _default_discord_app(),
            _default_chrome_app(),
            {"id": "youtube", "label": "YouTube", "kind": "url", "target": "https://www.youtube.com"},
            {"id": "pwa", "label": "EE Lab PWA", "kind": "url", "target": "https://n0miap.github.io/room-ecosystem/"},
            {"id": "tuner", "label": "Anna Voice Tuner", "kind": "url", "target": "http://127.0.0.1:8090/tuner"},
            {"id": "room_ecosystem", "label": "Thư mục Room Ecosystem", "kind": "folder", "target": r"C:\Projects\room-ecosystem"},
            {"id": "notes_folder", "label": "Thư mục Ghi chú (Notes)", "kind": "folder", "target": notes_dir},
            {"id": "notepad", "label": "Notepad", "kind": "command", "target": "notepad.exe", "args": []},
            {"id": "calculator", "label": "Calculator", "kind": "command", "target": "calc.exe", "args": []},
            {"id": "taskmgr", "label": "Task Manager", "kind": "command", "target": "taskmgr.exe", "args": []},
        ],
        "scripts": [
            {
                "id": "test_pwa",
                "label": "Chạy unit test EE Lab PWA",
                "description": "Chạy `node --test` trong C:\\Projects\\room-ecosystem\\ee-lab-pwa",
                "argv": ["node", "--test"],
                "cwd": r"C:\Projects\room-ecosystem\ee-lab-pwa",
                "timeout_sec": 45,
            },
            {
                "id": "test_brain",
                "label": "Chạy unit test Room Brain",
                "description": "Chạy unittest discovery trong C:\\Projects\\room-ecosystem\\room-brain",
                "argv": [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"],
                "cwd": r"C:\Projects\room-ecosystem\room-brain",
                "timeout_sec": 45,
            },
            {
                "id": "git_status_all",
                "label": "Xem git status 4 repo",
                "description": "Kiểm tra git status --short (chỉ đọc) trên bedlight, esp32s3-fft, ee-lab-pwa, room-brain",
                "argv": [sys.executable, "-c", git_check_code],
                "cwd": r"C:\Projects\room-ecosystem",
                "timeout_sec": 15,
            },
        ],
        "notes_dirs": [notes_dir],
        "workspace_dirs": [r"C:\Projects\room-ecosystem"],
    }


def is_sensitive_filename(path: Path) -> bool:
    """Return True if path looks like a secret/credential/config file that Anna must never read."""
    name = path.name.lower()
    parts_lower = [p.lower() for p in path.parts]
    if ".git" in parts_lower and name == "config":
        return True
    if name in _SENSITIVE_EXACT_NAMES or name.startswith(".env") or name.startswith("id_rsa") or name.startswith("id_ed25519"):
        return True
    if path.suffix.lower() in _SENSITIVE_EXTS:
        return True
    return any(tok in name for tok in _SENSITIVE_NAME_TOKENS)


def is_path_within_roots(target: Path, roots: list[str]) -> bool:
    """Check resolved target path stays inside at least one allowed root directory."""
    try:
        resolved_target = target.resolve()
    except OSError:
        return False
    for raw_root in roots:
        if not raw_root:
            continue
        try:
            resolved_root = Path(raw_root).resolve()
            if resolved_target.is_relative_to(resolved_root):
                return True
        except (OSError, ValueError):
            continue
    return False


def redact_sensitive_text(text: str) -> str:
    """Mask API keys, tokens, JWTs, Bearer headers and key=value secrets."""
    cleaned = str(text or "")
    for pat in _REDACT_PATTERNS:
        if pat.pattern.startswith("(?i)\\b(api"):
            cleaned = pat.sub(r"\1=[REDACTED]", cleaned)
        else:
            cleaned = pat.sub("[REDACTED]", cleaned)
    return cleaned


def _query_nvidia_gpu() -> Optional[dict[str, Any]]:
    smi = shutil.which("nvidia-smi")
    if not smi:
        return None
    try:
        res = subprocess.run(
            [
                smi,
                "--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total",
                "--format=csv,noheader,nounits",
            ],
            shell=False,
            capture_output=True,
            text=True,
            timeout=2.0,
        )
        if res.returncode != 0 or not res.stdout.strip():
            return None
        line = res.stdout.strip().splitlines()[0]
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 5:
            return None
        return {
            "name": parts[0],
            "temp_c": int(float(parts[1])),
            "util_pct": int(float(parts[2])),
            "vram_used_mb": int(float(parts[3])),
            "vram_total_mb": int(float(parts[4])),
        }
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def get_pc_stats() -> dict[str, Any]:
    """Read lightweight PC telemetry via psutil + nvidia-smi (strictly read-only)."""
    stats: dict[str, Any] = {"ok": True}
    if psutil is not None:
        try:
            stats["cpu_pct"] = round(float(psutil.cpu_percent(interval=0.1)), 1)
        except Exception:
            pass
        try:
            vm = psutil.virtual_memory()
            stats["ram_used_gb"] = round(vm.used / (1024 ** 3), 1)
            stats["ram_total_gb"] = round(vm.total / (1024 ** 3), 1)
            stats["ram_pct"] = round(float(vm.percent), 1)
        except Exception:
            pass
        try:
            disk_root = "C:\\" if sys.platform == "win32" else "/"
            dk = psutil.disk_usage(disk_root)
            stats["disk_free_gb"] = round(dk.free / (1024 ** 3), 1)
            stats["disk_total_gb"] = round(dk.total / (1024 ** 3), 1)
            stats["disk_pct"] = round(float(dk.percent), 1)
        except Exception:
            pass
        try:
            bat = psutil.sensors_battery()
            if bat is not None:
                stats["battery_pct"] = round(float(bat.percent), 0)
                stats["battery_plugged"] = bool(bat.power_plugged)
        except Exception:
            pass
        try:
            procs = []
            for p in psutil.process_iter(attrs=["name", "memory_percent"]):
                info = p.info
                nm = str(info.get("name") or "").strip()
                mp = info.get("memory_percent")
                if nm and isinstance(mp, (int, float)) and mp > 0.1:
                    procs.append({"name": nm, "ram_pct": round(float(mp), 1)})
            procs.sort(key=lambda x: x["ram_pct"], reverse=True)
            stats["top_processes"] = procs[:3]
        except Exception:
            pass
    gpu = _query_nvidia_gpu()
    if gpu:
        stats["gpu"] = gpu
    return stats


def read_clipboard_safe(max_chars: int = 500) -> str:
    """Read Windows clipboard Unicode text via ctypes with redaction (safe on non-Windows)."""
    if sys.platform != "win32":
        return ""
    cf_unicodetext = 13
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.GetClipboardData.argtypes = [wintypes.UINT]
    user32.GetClipboardData.restype = wintypes.HANDLE
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = wintypes.BOOL
    kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalUnlock.restype = wintypes.BOOL

    if not user32.OpenClipboard(None):
        return ""
    try:
        handle = user32.GetClipboardData(cf_unicodetext)
        if not handle:
            return ""
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            return ""
        try:
            raw = ctypes.wstring_at(ptr)
        finally:
            kernel32.GlobalUnlock(handle)
    finally:
        user32.CloseClipboard()
    clean = " ".join(redact_sensitive_text(raw).split())
    return clean[: max(1, int(max_chars))]


def read_notes_summary(notes_dirs: list[str], query: str = "", max_chars: int = 700) -> str:
    """Read safe .md/.txt snippets inside whitelisted notes_dirs only."""
    q_low = (query or "").strip().lower()
    q_tokens = [tok for tok in re.split(r"\s+", q_low) if len(tok) >= 2]
    candidates: list[tuple[int, float, Path]] = []

    for raw_dir in notes_dirs:
        if not raw_dir:
            continue
        root = Path(raw_dir)
        try:
            root.mkdir(parents=True, exist_ok=True)
        except OSError:
            continue
        if not root.is_dir():
            continue
        for item in root.rglob("*"):
            if not item.is_file():
                continue
            if item.suffix.lower() not in (".md", ".txt"):
                continue
            if is_sensitive_filename(item) or not is_path_within_roots(item, notes_dirs):
                continue
            try:
                mtime = item.stat().st_mtime
            except OSError:
                continue
            name_low = item.name.lower()
            score = sum(3 for tok in q_tokens if tok in name_low)
            candidates.append((score, mtime, item))

    if not candidates:
        return ""
    candidates.sort(key=lambda x: (x[0], x[1]), reverse=True)
    snippets: list[str] = []
    used = 0
    for _score, _mtime, fpath in candidates[:4]:
        try:
            raw = fpath.read_text(encoding="utf-8", errors="replace").strip()
        except OSError:
            continue
        if not raw:
            continue
        compact = " ".join(redact_sensitive_text(raw).split())
        remain = max_chars - used
        if remain <= 40:
            break
        piece = f"[{fpath.name}] {compact[: max(60, remain - len(fpath.name) - 8)]}"
        snippets.append(piece)
        used += len(piece) + 1
    return "\n".join(snippets)[:max_chars]


def list_notes_files(notes_dirs: list[str], limit: int = 80) -> list[dict[str, Any]]:
    """List readable .md/.txt note files inside whitelisted notes_dirs (skipping secrets)."""
    out: list[dict[str, Any]] = []
    for raw_dir in notes_dirs:
        if not raw_dir:
            continue
        root = Path(raw_dir)
        if not root.is_dir():
            continue
        for item in root.rglob("*"):
            if not item.is_file() or item.suffix.lower() not in (".md", ".txt"):
                continue
            if is_sensitive_filename(item) or not is_path_within_roots(item, notes_dirs):
                continue
            try:
                st = item.stat()
            except OSError:
                continue
            try:
                rel = str(item.resolve().relative_to(root.resolve()))
            except ValueError:
                rel = item.name
            out.append(
                {
                    "name": item.name,
                    "rel_path": rel,
                    "root": str(root),
                    "size_bytes": int(st.st_size),
                    "mtime": int(st.st_mtime),
                }
            )
    out.sort(key=lambda x: x["mtime"], reverse=True)
    return out[: max(1, min(200, int(limit or 80)))]


def send_media_key(cmd: str, steps: int = 3) -> dict[str, Any]:
    """Send Windows media/volume virtual keys via ctypes user32.keybd_event."""
    norm = str(cmd or "").strip().lower()
    if norm not in MEDIA_COMMANDS:
        return {"executed": False, "reason": f"Unsupported media cmd: {norm}"}
    count = 1 if norm in ("play_pause", "next", "prev", "mute") else max(1, min(15, int(steps or 3)))
    if sys.platform != "win32":
        return {"executed": False, "reason": "Media keys are only supported on Windows"}
    vk = _MEDIA_VK_CODES[norm]
    keyeventf_keyup = 0x0002
    try:
        user32 = ctypes.windll.user32
        for _ in range(count):
            user32.keybd_event(vk, 0, 0, 0)
            user32.keybd_event(vk, 0, keyeventf_keyup, 0)
        return {"executed": True, "cmd": norm, "steps": count}
    except Exception as exc:
        return {"executed": False, "reason": str(exc)}


def open_whitelisted_app(app_entry: dict[str, Any]) -> dict[str, Any]:
    """Open strictly whitelisted URL, folder, or command (never shell=True)."""
    kind = str(app_entry.get("kind") or "").strip().lower()
    target = str(app_entry.get("target") or "").strip()
    label = str(app_entry.get("label") or app_entry.get("id") or "")
    if not target:
        return {"executed": False, "reason": "Empty target"}

    try:
        if kind == "url":
            if not re.match(r"^(https?://|discord://|vscode://|ms-settings:)", target, flags=re.IGNORECASE):
                return {"executed": False, "reason": f"Blocked URL scheme for {label}"}
            if sys.platform == "win32":
                os.startfile(target)  # type: ignore[attr-defined]
            else:
                return {"executed": False, "reason": "os.startfile requires Windows"}
            return {"executed": True, "app_id": app_entry.get("id"), "label": label, "kind": kind}

        if kind == "folder":
            folder = Path(target)
            folder.mkdir(parents=True, exist_ok=True) if label == "Thư mục Ghi chú (Notes)" else None
            if not folder.is_dir():
                return {"executed": False, "reason": f"Folder not found: {target}"}
            if sys.platform == "win32":
                os.startfile(str(folder))  # type: ignore[attr-defined]
            else:
                return {"executed": False, "reason": "os.startfile requires Windows"}
            return {"executed": True, "app_id": app_entry.get("id"), "label": label, "kind": kind}

        if kind == "command":
            args = app_entry.get("args") if isinstance(app_entry.get("args"), list) else []
            resolved_exe = target if Path(target).is_file() else (shutil.which(target) or target)
            argv = [str(resolved_exe)] + [str(a) for a in args]
            subprocess.Popen(argv, shell=False, close_fds=True)
            return {"executed": True, "app_id": app_entry.get("id"), "label": label, "kind": kind}

        return {"executed": False, "reason": f"Unsupported app kind: {kind}"}
    except Exception as exc:
        return {"executed": False, "reason": str(exc)}


def execute_cancel_shutdown() -> dict[str, Any]:
    if sys.platform != "win32":
        return {"executed": False, "reason": "shutdown /a requires Windows"}
    try:
        res = subprocess.run(["shutdown.exe", "/a"], shell=False, capture_output=True, text=True, timeout=5.0)
        out = (res.stdout or res.stderr or "").strip()
        return {"executed": res.returncode == 0, "returncode": res.returncode, "output": out[:400]}
    except Exception as exc:
        return {"executed": False, "reason": str(exc)}


def execute_sensitive_action(
    action: str,
    params: dict[str, Any],
    scripts_by_id: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Execute an already-approved sensitive PC action with strict bounds & shell=False."""
    if action == "pc.lock":
        if sys.platform != "win32":
            return {"executed": False, "reason": "LockWorkStation requires Windows"}
        ok = bool(ctypes.windll.user32.LockWorkStation())
        return {"executed": ok, "action": action}

    if action == "pc.sleep":
        if sys.platform != "win32":
            return {"executed": False, "reason": "Sleep requires Windows"}
        powrprof = ctypes.windll.powrprof
        powrprof.SetSuspendState.argtypes = [wintypes.BOOLEAN, wintypes.BOOLEAN, wintypes.BOOLEAN]
        powrprof.SetSuspendState.restype = wintypes.BOOLEAN
        ok = bool(powrprof.SetSuspendState(False, False, False))
        return {"executed": ok, "action": action}

    if action == "pc.shutdown_timer":
        if sys.platform != "win32":
            return {"executed": False, "reason": "shutdown.exe requires Windows"}
        mins = max(1, min(240, int(params.get("minutes") or 30)))
        secs = mins * 60
        res = subprocess.run(["shutdown.exe", "/s", "/t", str(secs)], shell=False, capture_output=True, text=True, timeout=5.0)
        out = (res.stdout or res.stderr or "").strip()
        return {"executed": res.returncode == 0, "action": action, "minutes": mins, "output": out[:400]}

    if action == "pc.run_script":
        script_id = str(params.get("script_id") or "").strip()
        entry = scripts_by_id.get(script_id)
        if not entry:
            return {"executed": False, "reason": f"Script not in whitelist: {script_id}"}
        argv = entry.get("argv")
        if not isinstance(argv, list) or not argv:
            return {"executed": False, "reason": f"Invalid argv for script: {script_id}"}
        cwd = str(entry.get("cwd") or "").strip() or None
        timeout_sec = max(5.0, min(90.0, float(entry.get("timeout_sec") or 30.0)))
        try:
            res = subprocess.run(
                [str(a) for a in argv],
                cwd=cwd,
                shell=False,
                capture_output=True,
                text=True,
                timeout=timeout_sec,
            )
            stdout = redact_sensitive_text((res.stdout or "").strip())[:800]
            stderr = redact_sensitive_text((res.stderr or "").strip())[:800]
            return {
                "executed": res.returncode == 0,
                "action": action,
                "script_id": script_id,
                "returncode": res.returncode,
                "stdout": stdout,
                "stderr": stderr,
            }
        except subprocess.TimeoutExpired:
            return {"executed": False, "action": action, "script_id": script_id, "reason": f"Timeout >{int(timeout_sec)}s"}
        except Exception as exc:
            return {"executed": False, "action": action, "script_id": script_id, "reason": str(exc)}

    return {"executed": False, "reason": f"Unsupported sensitive action: {action}"}


def _describe_pending_action(
    action: str,
    params: dict[str, Any],
    scripts_by_id: dict[str, dict[str, Any]],
) -> tuple[str, str]:
    if action == "pc.lock":
        return "Khóa màn hình PC", "Khóa phiên Windows ngay lập tức (LockWorkStation)."
    if action == "pc.sleep":
        return "Đưa PC vào chế độ Sleep", "Tạm ngủ máy tính Windows (Suspend)."
    if action == "pc.shutdown_timer":
        mins = max(1, min(240, int(params.get("minutes") or 30)))
        return f"Hẹn giờ tắt máy sau {mins} phút", f"Chạy `shutdown /s /t {mins * 60}` (có thể hủy bằng lệnh hủy tắt máy)."
    if action == "pc.run_script":
        sid = str(params.get("script_id") or "").strip()
        entry = scripts_by_id.get(sid) or {}
        label = str(entry.get("label") or sid)
        desc = str(entry.get("description") or f"Chạy script whitelist: {sid}")
        return f"Chạy script: {label}", desc
    return action, json.dumps(params, ensure_ascii=False)


class PendingApprovalStore:
    """In-memory approval queue (60s TTL, max 10 active, never voice-approved)."""

    def __init__(
        self,
        ttl_sec: float = _APPROVAL_TTL_SEC,
        max_items: int = _MAX_PENDING_APPROVALS,
        on_expire: Optional[Callable[[dict[str, Any]], None]] = None,
    ) -> None:
        self._ttl_sec = ttl_sec
        self._max_items = max_items
        self._on_expire = on_expire
        self._lock = threading.Lock()
        self._items: dict[str, dict[str, Any]] = {}
        self._expired_ids: set[str] = set()

    def _prune_locked(self, now: float) -> list[dict[str, Any]]:
        expired_items: list[dict[str, Any]] = []
        expired = [aid for aid, item in self._items.items() if now >= item["_expires_mono"]]
        for aid in expired:
            popped = self._items.pop(aid, None)
            self._expired_ids.add(aid)
            if popped is not None:
                expired_items.append(popped)
        if len(self._expired_ids) > 200:
            self._expired_ids = set(list(self._expired_ids)[-100:])
        return expired_items

    def _notify_expired(self, expired_items: list[dict[str, Any]]) -> None:
        if not expired_items or self._on_expire is None:
            return
        for it in expired_items:
            try:
                self._on_expire(it)
            except Exception:
                pass

    def _public_view(self, item: dict[str, Any], now: float) -> dict[str, Any]:
        return {
            "id": item["id"],
            "action": item["action"],
            "params": dict(item["params"]),
            "label": item["label"],
            "details": item["details"],
            "created_at": item["created_at"],
            "expires_in_sec": max(0, int(round(item["_expires_mono"] - now))),
            "ttl_sec": int(self._ttl_sec),
        }

    def create(self, action: str, params: dict[str, Any], label: str, details: str) -> dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            expired_items = self._prune_locked(now)
            if len(self._items) >= self._max_items:
                oldest_id = min(self._items.items(), key=lambda kv: kv[1]["_expires_mono"])[0]
                self._items.pop(oldest_id, None)
            aid = uuid.uuid4().hex[:12]
            item = {
                "id": aid,
                "action": action,
                "params": dict(params),
                "label": label,
                "details": details,
                "created_at": int(time.time()),
                "_expires_mono": now + self._ttl_sec,
            }
            self._items[aid] = item
            view = self._public_view(item, now)
        self._notify_expired(expired_items)
        return view

    def list_active(self) -> list[dict[str, Any]]:
        now = time.monotonic()
        with self._lock:
            expired_items = self._prune_locked(now)
            views = [self._public_view(it, now) for it in self._items.values()]
        self._notify_expired(expired_items)
        return views

    def pop_for_decision(self, approval_id: str) -> tuple[str, Optional[dict[str, Any]]]:
        now = time.monotonic()
        with self._lock:
            expired_items = self._prune_locked(now)
            if approval_id in self._items:
                res = ("ok", self._items.pop(approval_id))
            elif approval_id in self._expired_ids:
                res = ("expired", None)
            else:
                res = ("missing", None)
        self._notify_expired(expired_items)
        return res


class PcToolsManager:
    """Manages data/pc_tools.json permissions, whitelists, safe dispatch, and approvals."""

    def __init__(
        self,
        config_path: str,
        *,
        media_fn: Optional[Callable[[str, int], dict[str, Any]]] = None,
        open_app_fn: Optional[Callable[[dict[str, Any]], dict[str, Any]]] = None,
        cancel_shutdown_fn: Optional[Callable[[], dict[str, Any]]] = None,
        sensitive_fn: Optional[Callable[[str, dict[str, Any], dict[str, dict[str, Any]]], dict[str, Any]]] = None,
        stats_fn: Optional[Callable[[], dict[str, Any]]] = None,
        clipboard_fn: Optional[Callable[[int], str]] = None,
        approval_ttl_sec: float = _APPROVAL_TTL_SEC,
        audit_fn: Optional[Callable[[str, str, dict[str, Any], str, str], None]] = None,
    ) -> None:
        self.config_path = Path(config_path)
        self._lock = threading.Lock()
        self._media_fn = media_fn or send_media_key
        self._open_app_fn = open_app_fn or open_whitelisted_app
        self._cancel_shutdown_fn = cancel_shutdown_fn or execute_cancel_shutdown
        self._sensitive_fn = sensitive_fn or execute_sensitive_action
        self._stats_fn = stats_fn or get_pc_stats
        self._clipboard_fn = clipboard_fn or read_clipboard_safe
        self._audit_fn = audit_fn
        self.approvals = PendingApprovalStore(
            ttl_sec=approval_ttl_sec,
            on_expire=lambda it: self._emit_audit(
                str(it.get("action") or ""),
                "expired",
                dict(it.get("params") or {}),
                "system",
                f"Hết hạn 60s: {it.get('label') or ''}",
            ),
        )
        self._config: dict[str, Any] = {}
        self._cached_mtime: float = -1.0
        self._load_or_init()

    def _emit_audit(self, action: str, status: str, params: dict[str, Any], source: str = "anna_llm", summary: str = "") -> None:
        if self._audit_fn is None:
            return
        try:
            self._audit_fn(action, status, params, source, summary)
        except Exception:
            pass

    def _save_atomic_locked(self) -> None:
        self.config_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.config_path.with_name(
            f".{self.config_path.name}.{os.getpid()}.{threading.get_ident()}.{uuid.uuid4().hex[:6]}.tmp"
        )
        replaced = False
        try:
            tmp.write_text(json.dumps(self._config, ensure_ascii=False, indent=2), encoding="utf-8")
            for attempt in range(3):
                try:
                    os.replace(tmp, self.config_path)
                    replaced = True
                    break
                except OSError:
                    if attempt < 2:
                        time.sleep(0.025)
                    else:
                        raise
        finally:
            if not replaced:
                try:
                    tmp.unlink(missing_ok=True)
                except OSError:
                    pass
        try:
            self._cached_mtime = self.config_path.stat().st_mtime
        except OSError:
            self._cached_mtime = time.time()

    def _parse_config_file_locked(self, defaults: dict[str, Any]) -> None:
        try:
            mtime = self.config_path.stat().st_mtime
            raw = json.loads(self.config_path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                raise ValueError("Invalid pc_tools.json root")
        except (OSError, json.JSONDecodeError, ValueError):
            if not self._config:
                self._config = defaults
            return

        merged_perms = dict(DEFAULT_PERMISSIONS)
        raw_perms = raw.get("permissions")
        if isinstance(raw_perms, dict):
            for k in DEFAULT_PERMISSIONS:
                if isinstance(raw_perms.get(k), bool):
                    merged_perms[k] = raw_perms[k]

        self._config = {
            "permissions": merged_perms,
            "apps": raw.get("apps") if isinstance(raw.get("apps"), list) else defaults["apps"],
            "scripts": raw.get("scripts") if isinstance(raw.get("scripts"), list) else defaults["scripts"],
            "notes_dirs": raw.get("notes_dirs") if isinstance(raw.get("notes_dirs"), list) else defaults["notes_dirs"],
            "workspace_dirs": raw.get("workspace_dirs") if isinstance(raw.get("workspace_dirs"), list) else defaults["workspace_dirs"],
        }
        self._cached_mtime = mtime

    def _reload_if_changed_locked(self) -> None:
        if not self.config_path.is_file():
            return
        try:
            mtime = self.config_path.stat().st_mtime
        except OSError:
            return
        if mtime != self._cached_mtime:
            self._parse_config_file_locked(default_pc_tools_config(self.config_path))

    def _load_or_init(self) -> None:
        defaults = default_pc_tools_config(self.config_path)
        with self._lock:
            if not self.config_path.is_file():
                self._config = defaults
                try:
                    self._save_atomic_locked()
                except OSError:
                    pass
                return
            self._parse_config_file_locked(defaults)

    def get_permissions(self) -> dict[str, bool]:
        with self._lock:
            self._reload_if_changed_locked()
            return dict(self._config.get("permissions") or DEFAULT_PERMISSIONS)

    def update_permissions(self, patch: dict[str, Any]) -> dict[str, bool]:
        with self._lock:
            self._reload_if_changed_locked()
            perms = dict(self._config.get("permissions") or DEFAULT_PERMISSIONS)
            for key, val in patch.items():
                if key in DEFAULT_PERMISSIONS and isinstance(val, bool):
                    perms[key] = val
            self._config["permissions"] = perms
            self._save_atomic_locked()
            return dict(perms)

    def get_apps_by_id(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            self._reload_if_changed_locked()
            out: dict[str, dict[str, Any]] = {}
            for item in self._config.get("apps") or []:
                if isinstance(item, dict) and item.get("id"):
                    out[str(item["id"]).strip()] = dict(item)
            return out

    def get_scripts_by_id(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            self._reload_if_changed_locked()
            out: dict[str, dict[str, Any]] = {}
            for item in self._config.get("scripts") or []:
                if isinstance(item, dict) and item.get("id"):
                    out[str(item["id"]).strip()] = dict(item)
            return out

    def get_notes_dirs(self) -> list[str]:
        with self._lock:
            self._reload_if_changed_locked()
            return [str(d) for d in (self._config.get("notes_dirs") or []) if d]

    def get_workspace_dirs(self) -> list[str]:
        with self._lock:
            self._reload_if_changed_locked()
            return [str(d) for d in (self._config.get("workspace_dirs") or []) if d]

    def get_stats(self) -> dict[str, Any]:
        return self._stats_fn()

    def get_clipboard(self, max_chars: int = 500) -> str:
        return self._clipboard_fn(max_chars)

    def get_public_config(self) -> dict[str, Any]:
        with self._lock:
            self._reload_if_changed_locked()
            apps_pub = [
                {
                    "id": str(a.get("id") or ""),
                    "label": str(a.get("label") or a.get("id") or ""),
                    "kind": str(a.get("kind") or ""),
                    "target": str(a.get("target") or ""),
                    "args": [str(x) for x in (a.get("args") or [])] if isinstance(a.get("args"), list) else [],
                }
                for a in (self._config.get("apps") or [])
                if isinstance(a, dict) and a.get("id")
            ]
            scripts_pub = [
                {
                    "id": str(s.get("id") or ""),
                    "label": str(s.get("label") or s.get("id") or ""),
                    "description": str(s.get("description") or ""),
                    "argv": [str(x) for x in (s.get("argv") or [])] if isinstance(s.get("argv"), list) else [],
                    "cwd": str(s.get("cwd") or ""),
                    "timeout_sec": int(s.get("timeout_sec") or 30),
                }
                for s in (self._config.get("scripts") or [])
                if isinstance(s, dict) and s.get("id")
            ]
            return {
                "permissions": dict(self._config.get("permissions") or DEFAULT_PERMISSIONS),
                "apps": apps_pub,
                "scripts": scripts_pub,
                "notes_dirs": list(self._config.get("notes_dirs") or []),
                "workspace_dirs": list(self._config.get("workspace_dirs") or []),
                "config_path": str(self.config_path.resolve()),
                "pending_approvals": self.approvals.list_active(),
            }

    @staticmethod
    def _validate_safe_id(raw_id: Any, field_name: str = "id") -> str:
        sid = str(raw_id or "").strip().lower()
        if not _SAFE_ID_RE.match(sid):
            raise ValueError(f"Invalid {field_name}: must match ^[a-z0-9][a-z0-9_-]{{1,39}}$")
        return sid

    @staticmethod
    def _exe_basename(raw_exe: str) -> str:
        return Path(str(raw_exe or "").strip().strip('"').strip("'")).name.lower()

    def upsert_app(self, app_entry: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(app_entry, dict):
            raise ValueError("App entry must be an object")
        app_id = self._validate_safe_id(app_entry.get("id"), "app id")
        label = " ".join(str(app_entry.get("label") or app_id).strip().split())[:60]
        if not label:
            raise ValueError("App label is required")
        raw_kind = str(app_entry.get("kind") or app_entry.get("type") or "").strip().lower()
        kind_map = {"exe": "command", "command": "command", "url": "url", "uri": "url", "folder": "folder"}
        kind = kind_map.get(raw_kind)
        if not kind:
            raise ValueError("App kind must be one of: command, exe, url, uri, folder")
        target = str(app_entry.get("target") or "").strip()
        if not target or len(target) > 400:
            raise ValueError("App target is required (<=400 chars)")
        if kind == "url":
            if _URL_FORBIDDEN_RE.search(target):
                raise ValueError("URL target contains forbidden characters")
        elif _SHELL_META_RE.search(target):
            raise ValueError("App target contains forbidden shell metacharacters")

        args: list[str] = []
        if kind == "url":
            if not re.match(r"^(https?://|discord://|vscode://|ms-settings:)", target, flags=re.IGNORECASE):
                raise ValueError("URL target must use https://, http://, discord://, vscode://, or ms-settings:")
        elif kind == "folder":
            if not Path(target).is_absolute():
                raise ValueError("Folder target must be an absolute path")
        elif kind == "command":
            if self._exe_basename(target) in _BLOCKED_EXECUTABLES:
                raise ValueError(f"Blocked shell/system interpreter in app target: {target}")
            raw_args = app_entry.get("args") or []
            if not isinstance(raw_args, list) or len(raw_args) > 16:
                raise ValueError("App args must be a list of at most 16 strings")
            for a in raw_args:
                s = str(a).strip()
                if len(s) > 260 or _SHELL_META_RE.search(s):
                    raise ValueError("App arg contains forbidden shell metacharacters or exceeds 260 chars")
                args.append(s)

        clean_entry: dict[str, Any] = {"id": app_id, "label": label, "kind": kind, "target": target}
        if kind == "command":
            clean_entry["args"] = args

        with self._lock:
            self._reload_if_changed_locked()
            apps = [a for a in (self._config.get("apps") or []) if isinstance(a, dict) and str(a.get("id") or "").strip() != app_id]
            apps.append(clean_entry)
            self._config["apps"] = apps
            self._save_atomic_locked()
        self._emit_audit("pc.whitelist_app.upsert", "executed", {"app_id": app_id, "kind": kind}, "manual", f"Lưu app: {label}")
        return clean_entry

    def delete_app(self, app_id: str) -> bool:
        sid = str(app_id or "").strip()
        if not sid:
            return False
        with self._lock:
            self._reload_if_changed_locked()
            orig = list(self._config.get("apps") or [])
            nxt = [a for a in orig if not (isinstance(a, dict) and str(a.get("id") or "").strip() == sid)]
            if len(nxt) == len(orig):
                return False
            self._config["apps"] = nxt
            self._save_atomic_locked()
        self._emit_audit("pc.whitelist_app.delete", "executed", {"app_id": sid}, "manual", f"Xóa app: {sid}")
        return True

    def upsert_script(self, script_entry: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(script_entry, dict):
            raise ValueError("Script entry must be an object")
        script_id = self._validate_safe_id(script_entry.get("id"), "script id")
        label = " ".join(str(script_entry.get("label") or script_id).strip().split())[:80]
        desc = " ".join(str(script_entry.get("description") or "").strip().split())[:200]
        raw_argv = script_entry.get("argv")
        if raw_argv is None and script_entry.get("exe"):
            extra = script_entry.get("args") if isinstance(script_entry.get("args"), list) else []
            raw_argv = [script_entry.get("exe")] + list(extra)
        if not isinstance(raw_argv, list) or not raw_argv or len(raw_argv) > 24:
            raise ValueError("Script argv must be a non-empty list of 1..24 strings (shell=False)")

        argv: list[str] = []
        for idx, tok in enumerate(raw_argv):
            s = str(tok).strip()
            if not s or len(s) > 400:
                raise ValueError("Invalid empty or oversized argv token")
            if idx == 0:
                if _SHELL_META_RE.search(s):
                    raise ValueError("Executable contains forbidden shell metacharacters")
                if self._exe_basename(s) in _BLOCKED_EXECUTABLES:
                    raise ValueError(f"Blocked shell or destructive executable: {s}")
            else:
                if _SHELL_META_RE.search(s):
                    raise ValueError("Script arg contains forbidden shell metacharacters")
            argv.append(s)

        cwd = str(script_entry.get("cwd") or "").strip()
        if not cwd or not Path(cwd).is_absolute():
            raise ValueError("Script cwd must be an absolute path inside workspace_dirs")
        ws_dirs = self.get_workspace_dirs()
        if not ws_dirs or not is_path_within_roots(Path(cwd), ws_dirs):
            raise ValueError("Script cwd must stay inside configured workspace_dirs")

        try:
            timeout_sec = max(5, min(90, int(round(float(script_entry.get("timeout_sec") or 30)))))
        except (TypeError, ValueError):
            timeout_sec = 30

        clean_entry = {
            "id": script_id,
            "label": label,
            "description": desc,
            "argv": argv,
            "cwd": cwd,
            "timeout_sec": timeout_sec,
        }
        with self._lock:
            self._reload_if_changed_locked()
            scripts = [
                s for s in (self._config.get("scripts") or [])
                if isinstance(s, dict) and str(s.get("id") or "").strip() != script_id
            ]
            scripts.append(clean_entry)
            self._config["scripts"] = scripts
            self._save_atomic_locked()
        self._emit_audit("pc.whitelist_script.upsert", "executed", {"script_id": script_id, "cwd": cwd}, "manual", f"Lưu script: {label}")
        return clean_entry

    def delete_script(self, script_id: str) -> bool:
        sid = str(script_id or "").strip()
        if not sid:
            return False
        with self._lock:
            self._reload_if_changed_locked()
            orig = list(self._config.get("scripts") or [])
            nxt = [s for s in orig if not (isinstance(s, dict) and str(s.get("id") or "").strip() == sid)]
            if len(nxt) == len(orig):
                return False
            self._config["scripts"] = nxt
            self._save_atomic_locked()
        self._emit_audit("pc.whitelist_script.delete", "executed", {"script_id": sid}, "manual", f"Xóa script: {sid}")
        return True

    def update_dirs(
        self,
        notes_dirs: Optional[list[str]] = None,
        workspace_dirs: Optional[list[str]] = None,
    ) -> dict[str, list[str]]:
        def _clean_dirs(raw_list: list[str], require_exist: bool) -> list[str]:
            cleaned: list[str] = []
            seen: set[str] = set()
            for raw in raw_list[:20]:
                s = str(raw or "").strip()
                if not s:
                    continue
                p = Path(s)
                if not p.is_absolute():
                    raise ValueError(f"Directory path must be absolute: {s}")
                if require_exist and not p.is_dir():
                    raise ValueError(f"Directory does not exist: {s}")
                norm = str(p)
                key = norm.lower()
                if key not in seen:
                    seen.add(key)
                    cleaned.append(norm)
            return cleaned

        with self._lock:
            self._reload_if_changed_locked()
            if notes_dirs is not None:
                self._config["notes_dirs"] = _clean_dirs(notes_dirs, require_exist=False)
            if workspace_dirs is not None:
                self._config["workspace_dirs"] = _clean_dirs(workspace_dirs, require_exist=True)
            self._save_atomic_locked()
            out = {
                "notes_dirs": list(self._config.get("notes_dirs") or []),
                "workspace_dirs": list(self._config.get("workspace_dirs") or []),
            }
        self._emit_audit("pc.dirs.update", "executed", out, "manual", "Cập nhật thư mục Notes/Workspace")
        return out

    def list_pending_approvals(self) -> list[dict[str, Any]]:
        return self.approvals.list_active()

    def dispatch_action(self, action: str, params: dict[str, Any], source: str = "anna_llm") -> dict[str, Any]:
        perm_key = _ACTION_TO_PERM.get(action)
        if not perm_key:
            self._emit_audit(action, "denied", params, source, f"Unknown PC action: {action}")
            return {"executed": False, "reason": f"Unknown PC action: {action}"}
        perms = self.get_permissions()
        if not perms.get(perm_key, False):
            self._emit_audit(action, "denied", params, source, f"Permission '{perm_key}' is disabled")
            return {"executed": False, "denied": True, "reason": f"Permission '{perm_key}' is disabled"}

        if action == "pc.media":
            res = self._media_fn(str(params.get("cmd") or ""), int(params.get("steps") or 3))
            self._emit_audit(action, "executed" if res.get("executed") else "error", params, source, str(res.get("reason") or res.get("cmd") or ""))
            return res
        if action == "pc.open_app":
            app_id = str(params.get("app_id") or "").strip()
            entry = self.get_apps_by_id().get(app_id)
            if not entry:
                self._emit_audit(action, "denied", params, source, f"App not in whitelist: {app_id}")
                return {"executed": False, "denied": True, "reason": f"App not in whitelist: {app_id}"}
            res = self._open_app_fn(entry)
            self._emit_audit(action, "executed" if res.get("executed") else "error", params, source, str(res.get("label") or res.get("reason") or ""))
            return res
        if action == "pc.cancel_shutdown":
            res = self._cancel_shutdown_fn()
            self._emit_audit(action, "executed" if res.get("executed") else "error", params, source, str(res.get("output") or res.get("reason") or ""))
            return res

        if action in SENSITIVE_ACTIONS:
            scripts = self.get_scripts_by_id()
            if action == "pc.run_script":
                sid = str(params.get("script_id") or "").strip()
                if sid not in scripts:
                    self._emit_audit(action, "denied", params, source, f"Script not in whitelist: {sid}")
                    return {"executed": False, "denied": True, "reason": f"Script not in whitelist: {sid}"}
            label, details = _describe_pending_action(action, params, scripts)
            approval = self.approvals.create(action, params, label, details)
            self._emit_audit(action, "pending", params, source, f"Chờ duyệt (60s): {label}")
            return {"executed": False, "requires_approval": True, "approval": approval}

        self._emit_audit(action, "error", params, source, f"Unhandled PC action: {action}")
        return {"executed": False, "reason": f"Unhandled PC action: {action}"}

    def approve_pending(self, approval_id: str) -> tuple[int, dict[str, Any]]:
        status, item = self.approvals.pop_for_decision(approval_id)
        if status == "expired":
            return 410, {"ok": False, "error": "Yêu cầu duyệt đã hết hạn (quá 60 giây)."}
        if status != "ok" or item is None:
            return 404, {"ok": False, "error": "Không tìm thấy yêu cầu duyệt này."}

        action = str(item["action"])
        params = dict(item["params"])
        perm_key = _ACTION_TO_PERM.get(action)
        if perm_key and not self.get_permissions().get(perm_key, False):
            self._emit_audit(action, "denied", params, "manual", f"Quyền '{perm_key}' bị tắt trước khi duyệt")
            return 403, {"ok": False, "error": f"Quyền '{perm_key}' đã bị tắt trước khi duyệt."}

        result = self._sensitive_fn(action, params, self.get_scripts_by_id())
        summary = str(result.get("stdout") or result.get("output") or result.get("reason") or ("OK" if result.get("executed") else "Failed"))[:300]
        self._emit_audit(action, "approved" if result.get("executed") else "error", params, "manual", summary)
        return 200, {"ok": bool(result.get("executed")), "action": action, "params": params, "result": result}

    def reject_pending(self, approval_id: str) -> tuple[int, dict[str, Any]]:
        status, item = self.approvals.pop_for_decision(approval_id)
        if status == "expired":
            return 410, {"ok": False, "error": "Yêu cầu duyệt đã hết hạn."}
        if status != "ok" or item is None:
            return 404, {"ok": False, "error": "Không tìm thấy yêu cầu duyệt."}
        self._emit_audit(str(item["action"]), "rejected", dict(item["params"]), "manual", f"Người dùng từ chối: {item.get('label') or ''}")
        return 200, {"ok": True, "rejected_id": approval_id, "action": item["action"]}

    def build_enabled_actions_prompt(self) -> str:
        perms = self.get_permissions()
        lines: list[str] = []
        if perms.get("pc_media_control"):
            lines.append('- pc.media: {"cmd":"play_pause"|"next"|"prev"|"mute"|"vol_up"|"vol_down","steps":1..15}')
        if perms.get("pc_open_app"):
            app_ids = ", ".join(sorted(self.get_apps_by_id().keys()))
            if app_ids:
                lines.append(f'- pc.open_app: {{"app_id": một trong [{app_ids}]}}')
        if perms.get("pc_power_control"):
            lines.append('- pc.cancel_shutdown: {} (chạy luôn)')
            lines.append('- pc.lock: {} | pc.sleep: {} | pc.shutdown_timer: {"minutes":1..240} (CẦN người dùng bấm Duyệt trên PWA)')
        if perms.get("pc_run_script"):
            script_ids = ", ".join(sorted(self.get_scripts_by_id().keys()))
            if script_ids:
                lines.append(f'- pc.run_script: {{"script_id": một trong [{script_ids}]}} (CẦN người dùng bấm Duyệt trên PWA)')
        if not lines:
            return ""
        return "Lệnh PC Agent hiện đang bật:\n" + "\n".join(lines)
