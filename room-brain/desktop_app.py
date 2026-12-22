"""Anna Hub Unified Windows Desktop Application (pywebview/WebView2 + Dark Title Bar + Hotkeys + Toasts)."""

from __future__ import annotations

import argparse
import base64
import ctypes
from ctypes import wintypes
from datetime import datetime
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import threading
import time
from typing import IO, Any, Callable, Optional
from urllib.parse import urlparse
import webbrowser

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "data"
LOG_DIR = DATA_DIR / "logs"
MAX_PET_LOG_BYTES = 2 * 1024 * 1024
ICON_PATH = DATA_DIR / "anna_hub.ico"
NONCE_FILE = DATA_DIR / ".desktop_nonce"
DESKTOP_SETTINGS_PATH = DATA_DIR / "desktop_settings.json"
WEBVIEW_PROFILE_DIR = DATA_DIR / "webview2_profile"
PET_SCRIPT = ROOT_DIR / "desktop_pet.py"
TTS_DIR = ROOT_DIR / "tts_worker"
VENV_SCRIPTS = TTS_DIR / ".venv" / "Scripts"
PYTHON_EXE = VENV_SCRIPTS / "python.exe"
PYTHONW_EXE = VENV_SCRIPTS / "pythonw.exe"
CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0
WINDOW_TITLE = "Anna Hub — Room Ecosystem Studio"
PET_IPC_PORT = 48090
FOCUS_ROUTES = frozenset({"chat", "control", "discord", "tuner", "lab", "avatar"})


def ensure_webview2_autoplay_args() -> str:
    """Ensure WebView2 allows programmatic TTS audio playback after async SSE responses."""
    flag = "--autoplay-policy=no-user-gesture-required"
    cur = os.environ.get("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "").strip()
    parts = cur.split() if cur else []
    if not any(p.startswith("--autoplay-policy=") for p in parts):
        parts.append(flag)
    merged = " ".join(parts)
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = merged
    return merged


def _is_loopback_url(url: str) -> bool:
    try:
        host = (urlparse(str(url or "").strip()).hostname or "").strip().lower()
        return host in ("127.0.0.1", "localhost", "::1")
    except ValueError:
        return False


def build_focus_url(brain_url: str, route: str = "chat") -> str:
    clean_route = str(route or "chat").strip().lower()
    if clean_route not in FOCUS_ROUTES:
        clean_route = "chat"
    base = str(brain_url or "http://127.0.0.1:8080").strip().rstrip("/")
    return f"{base}/api/desktop/focus?route={clean_route}"

# Win32 Hotkey Modifiers
_MOD_ALT = 0x0001
_MOD_CONTROL = 0x0002
_MOD_SHIFT = 0x0004
_MOD_WIN = 0x0008
_MOD_NOREPEAT = 0x4000
_WM_HOTKEY = 0x0312
_WM_QUIT = 0x0012

_SPECIAL_VK: dict[str, int] = {
    "space": 0x20,
    "tab": 0x09,
    "enter": 0x0D,
    "return": 0x0D,
    "esc": 0x1B,
    "escape": 0x1B,
    "backspace": 0x08,
    "insert": 0x2D,
    "delete": 0x2E,
    "home": 0x24,
    "end": 0x23,
    "pageup": 0x21,
    "pagedown": 0x22,
    "`": 0xC0,
    "grave": 0xC0,
}
for _i in range(1, 13):
    _SPECIAL_VK[f"f{_i}"] = 0x6F + _i

_SETTINGS_WRITE_LOCK = threading.Lock()
_USER32_DLL = None


def _get_user32():
    """Return a module-private 64-bit-safe user32 WinDLL without mutating ctypes.windll.user32."""
    global _USER32_DLL
    if _USER32_DLL is None and sys.platform == "win32":
        u = ctypes.WinDLL("user32", use_last_error=True)
        u.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        u.FindWindowW.restype = wintypes.HWND
        u.IsZoomed.argtypes = [wintypes.HWND]
        u.IsZoomed.restype = wintypes.BOOL
        u.IsIconic.argtypes = [wintypes.HWND]
        u.IsIconic.restype = wintypes.BOOL
        u.IsWindowVisible.argtypes = [wintypes.HWND]
        u.IsWindowVisible.restype = wintypes.BOOL
        u.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        u.ShowWindow.restype = wintypes.BOOL
        u.BringWindowToTop.argtypes = [wintypes.HWND]
        u.BringWindowToTop.restype = wintypes.BOOL
        u.SetForegroundWindow.argtypes = [wintypes.HWND]
        u.SetForegroundWindow.restype = wintypes.BOOL
        u.GetForegroundWindow.argtypes = []
        u.GetForegroundWindow.restype = wintypes.HWND
        u.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        u.GetWindowThreadProcessId.restype = wintypes.DWORD
        u.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
        u.AttachThreadInput.restype = wintypes.BOOL
        u.RegisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT]
        u.RegisterHotKey.restype = wintypes.BOOL
        u.UnregisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int]
        u.UnregisterHotKey.restype = wintypes.BOOL
        u.PostThreadMessageW.argtypes = [wintypes.DWORD, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
        u.PostThreadMessageW.restype = wintypes.BOOL
        u.PeekMessageW.argtypes = [
            ctypes.POINTER(wintypes.MSG),
            wintypes.HWND,
            wintypes.UINT,
            wintypes.UINT,
            wintypes.UINT,
        ]
        u.PeekMessageW.restype = wintypes.BOOL
        u.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
        u.GetMessageW.restype = ctypes.c_int
        _USER32_DLL = u
    return _USER32_DLL


def generate_and_save_nonce(nonce_file: Path = NONCE_FILE) -> str:
    """Generate a per-launch cryptographic nonce for /api/desktop/bootstrap."""
    nonce = secrets.token_urlsafe(32)
    nonce_file.parent.mkdir(parents=True, exist_ok=True)
    tmp = nonce_file.with_suffix(".tmp")
    tmp.write_text(nonce, encoding="utf-8")
    os.replace(tmp, nonce_file)
    return nonce


def load_local_desktop_settings(path: Optional[Path] = None) -> dict[str, Any]:
    target = path or DESKTOP_SETTINGS_PATH
    defaults: dict[str, Any] = {
        "brain_url": "http://127.0.0.1:8080",
        "tts_url": "http://127.0.0.1:8090",
        "pc_agent_url": "http://127.0.0.1:8080",
        "global_hotkey": "alt+space",
        "close_to_tray": True,
        "start_minimized": False,
        "quiet_mode": False,
        "active_session_id": "default",
        "toast_approvals": True,
        "toast_co2": True,
        "toast_errors": True,
        "pet_enabled": False,
        "pet_prefs": {},
        "window_bounds": {"width": 1360, "height": 860},
    }
    if target.is_file():
        try:
            raw = json.loads(target.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for k in defaults:
                    if k in raw and raw[k] is not None:
                        defaults[k] = raw[k]
        except (OSError, ValueError):
            pass
    return defaults


def save_local_desktop_settings(data: dict[str, Any], path: Optional[Path] = None) -> None:
    target = path or DESKTOP_SETTINGS_PATH
    with _SETTINGS_WRITE_LOCK:
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}.tmp")
        replaced = False
        try:
            tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            for attempt in range(3):
                try:
                    os.replace(tmp, target)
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


def parse_hotkey_combo(combo: str) -> Optional[tuple[int, int]]:
    """Parse a combo like 'alt+space' or 'ctrl+shift+a' into Win32 (modifiers, vk_code)."""
    raw = str(combo or "").strip().lower()
    if not raw:
        return None
    parts = [p.strip() for p in raw.split("+") if p.strip()]
    if not parts:
        return None
    mods = _MOD_NOREPEAT
    key_tok = ""
    for p in parts:
        if p in ("alt", "option"):
            mods |= _MOD_ALT
        elif p in ("ctrl", "control"):
            mods |= _MOD_CONTROL
        elif p == "shift":
            mods |= _MOD_SHIFT
        elif p in ("win", "meta", "super"):
            mods |= _MOD_WIN
        else:
            if key_tok:
                return None
            key_tok = p
    if not key_tok:
        return None
    if key_tok in _SPECIAL_VK:
        vk = _SPECIAL_VK[key_tok]
    elif len(key_tok) == 1 and ("a" <= key_tok <= "z" or "0" <= key_tok <= "9"):
        vk = ord(key_tok.upper())
    else:
        return None
    return mods, vk


def apply_windows_dark_titlebar(hwnd: int) -> bool:
    """Enable Windows 11 dark immersive title bar via DwmSetWindowAttribute."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        dwmapi = ctypes.windll.dwmapi
        value = ctypes.c_int(1)
        for attr in (20, 19):  # DWMWA_USE_IMMUTABLE_DARK_MODE (Win11 / Win10 1903)
            hr = dwmapi.DwmSetWindowAttribute(
                wintypes.HWND(hwnd),
                ctypes.c_uint(attr),
                ctypes.byref(value),
                ctypes.sizeof(value),
            )
            if hr == 0:
                return True
    except Exception:
        pass
    return False


def _find_hwnd_by_title(title: str) -> int:
    if sys.platform != "win32":
        return 0
    try:
        u = _get_user32()
        return int(u.FindWindowW(None, title) or 0) if u is not None else 0
    except Exception:
        return 0


def _get_window_hwnd(window: Any, title: str = WINDOW_TITLE) -> int:
    if window is not None:
        native = getattr(window, "native", None)
        handle = getattr(native, "Handle", None) if native is not None else None
        if handle is not None:
            for attr in ("ToInt64", "ToInt32"):
                fn = getattr(handle, attr, None)
                if callable(fn):
                    try:
                        val = int(fn())
                        if val:
                            return val
                    except Exception:
                        pass
    return _find_hwnd_by_title(title)


def _is_window_maximized(hwnd: int) -> bool:
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        u = _get_user32()
        return bool(u.IsZoomed(wintypes.HWND(hwnd))) if u is not None else False
    except Exception:
        return False


def _is_window_minimized(hwnd: int) -> bool:
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        u = _get_user32()
        return bool(u.IsIconic(wintypes.HWND(hwnd))) if u is not None else False
    except Exception:
        return False


def _maximize_and_focus_hwnd(hwnd: int, *, focus: bool = True) -> bool:
    """Maximize a Win32 HWND (SW_SHOWMAXIMIZED) and reliably bring it to the foreground."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        u = _get_user32()
        if u is None:
            return False

        hwnd_obj = wintypes.HWND(hwnd)
        sw_showmaximized = 3
        u.ShowWindow(hwnd_obj, sw_showmaximized)
        if not focus:
            return True

        u.BringWindowToTop(hwnd_obj)
        if not u.SetForegroundWindow(hwnd_obj):
            fg = u.GetForegroundWindow()
            if fg and int(fg) != hwnd:
                cur_tid = ctypes.windll.kernel32.GetCurrentThreadId()
                fg_tid = int(u.GetWindowThreadProcessId(fg, None) or 0)
                win_tid = int(u.GetWindowThreadProcessId(hwnd_obj, None) or 0)
                attached_pairs: list[tuple[int, int]] = []
                try:
                    if fg_tid and win_tid and fg_tid != win_tid:
                        if u.AttachThreadInput(fg_tid, win_tid, True):
                            attached_pairs.append((fg_tid, win_tid))
                    if fg_tid and cur_tid and fg_tid != cur_tid and cur_tid != win_tid:
                        if u.AttachThreadInput(fg_tid, cur_tid, True):
                            attached_pairs.append((fg_tid, cur_tid))
                    u.ShowWindow(hwnd_obj, sw_showmaximized)
                    u.BringWindowToTop(hwnd_obj)
                    u.SetForegroundWindow(hwnd_obj)
                finally:
                    for t_a, t_b in reversed(attached_pairs):
                        u.AttachThreadInput(t_a, t_b, False)
        return True
    except Exception:
        return False


def show_windows_toast(
    title: str,
    body: str,
    icon_path: Optional[Path] = ICON_PATH,
    launch_url: str = "",
) -> bool:
    """Show a native Windows Toast notification via winotify (fails silently on headless/non-Windows)."""
    if sys.platform != "win32":
        return False
    try:
        from winotify import Notification  # type: ignore

        icon_str = str(icon_path) if (icon_path and Path(icon_path).is_file()) else ""
        toast = Notification(
            app_id="Anna Hub · Room Ecosystem",
            title=str(title)[:80],
            msg=str(body)[:220],
            icon=icon_str,
            duration="short",
            launch=launch_url or "",
        )
        toast.show()
        return True
    except Exception:
        return False


class Win32GlobalHotkeyThread:
    """Zero-polling Win32 RegisterHotKey listener running on a dedicated thread."""

    def __init__(self, combo: str, on_trigger: Callable[[], None]) -> None:
        self._combo = combo
        self._on_trigger = on_trigger
        self._thread: Optional[threading.Thread] = None
        self._tid: Optional[int] = None
        self._stop_ev = threading.Event()
        self._ready_ev = threading.Event()
        self._registered_ok = False
        self._lock = threading.Lock()

    def start(self) -> bool:
        if sys.platform != "win32":
            return True
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return self._registered_ok
            self._stop_ev.clear()
            self._ready_ev.clear()
            self._registered_ok = False
            self._thread = threading.Thread(target=self._run, daemon=True)
            self._thread.start()
        self._ready_ev.wait(timeout=0.6)
        return self._registered_ok

    def set_combo(self, new_combo: str) -> bool:
        if parse_hotkey_combo(new_combo) is None:
            return False
        prev_combo = self._combo
        self.stop()
        self._combo = new_combo
        ok = self.start()
        if not ok and prev_combo and prev_combo != new_combo:
            # Roll back to previous working hotkey if OS rejected the new combo
            self.stop()
            self._combo = prev_combo
            self.start()
            return False
        return ok

    def stop(self) -> None:
        self._stop_ev.set()
        if sys.platform == "win32" and self._tid:
            try:
                u = _get_user32()
                if u is not None:
                    u.PostThreadMessageW(wintypes.DWORD(self._tid), _WM_QUIT, 0, 0)
            except Exception:
                pass
        t = self._thread
        if t is not None and t.is_alive():
            t.join(timeout=1.0)
        self._thread = None
        self._tid = None

    def _run(self) -> None:
        parsed = parse_hotkey_combo(self._combo)
        if not parsed:
            self._ready_ev.set()
            return
        mods, vk = parsed
        user32 = _get_user32()
        kernel32 = ctypes.windll.kernel32
        if user32 is None:
            self._ready_ev.set()
            return
        self._tid = int(kernel32.GetCurrentThreadId())
        hotkey_id = 0xA11A
        if not user32.RegisterHotKey(None, hotkey_id, mods, vk):
            self._registered_ok = False
            self._ready_ev.set()
            return
        msg = wintypes.MSG()
        # Force OS message queue creation before signalling ready so immediate stop() PostThreadMessageW never drops WM_QUIT
        user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0)
        self._registered_ok = True
        self._ready_ev.set()
        try:
            while not self._stop_ev.is_set():
                ret = user32.GetMessageW(ctypes.byref(msg), None, 0, 0)
                if ret <= 0:
                    break
                if msg.message == _WM_HOTKEY and msg.wParam == hotkey_id:
                    try:
                        self._on_trigger()
                    except Exception:
                        pass
        finally:
            try:
                user32.UnregisterHotKey(None, hotkey_id)
            except Exception:
                pass


class DesktopNotificationWatcher:
    """Polls local Room Brain health, pending PC approvals, CO2, and late-night awake state to fire clickable Toasts."""

    CO2_COOLDOWN_SEC = 1800.0
    LATE_NIGHT_COOLDOWN_SEC = 3600.0
    ERROR_COOLDOWN_SEC = 120.0

    def __init__(
        self,
        brain_url: str,
        bearer_token: str,
        on_approval_count: Optional[Callable[[int], None]] = None,
    ) -> None:
        self.brain_url = brain_url.rstrip("/")
        self.bearer_token = bearer_token.strip()
        self._on_approval_count = on_approval_count
        self._stop_ev = threading.Event()
        self._seen_approvals: set[str] = set()
        self._last_co2_toast: Optional[float] = None
        self._last_late_toast: Optional[float] = None
        self._last_err_toast: Optional[float] = None
        self._brain_was_up: bool = True

    def start(self) -> None:
        threading.Thread(target=self._loop, daemon=True).start()

    def stop(self) -> None:
        self._stop_ev.set()

    def _resolve_brain_url(self, settings: dict[str, Any]) -> str:
        raw = str(settings.get("brain_url") or self.brain_url or "http://127.0.0.1:8080").strip().rstrip("/")
        return raw if re.match(r"^https?://", raw, flags=re.IGNORECASE) else self.brain_url

    def _resolve_focus_base_url(self, cur_brain_url: str) -> str:
        """/api/desktop/focus is loopback-only and pings local :48089; keep remote LAN brain_url from 403ing."""
        if _is_loopback_url(cur_brain_url):
            return cur_brain_url
        if _is_loopback_url(self.brain_url):
            return self.brain_url
        return "http://127.0.0.1:8080"

    def poll_once(
        self,
        client: Any,
        *,
        now_m: Optional[float] = None,
        now_dt: Optional[datetime] = None,
    ) -> None:
        settings = load_local_desktop_settings()
        cur_brain_url = self._resolve_brain_url(settings)
        focus_base_url = self._resolve_focus_base_url(cur_brain_url)
        now_mono = time.monotonic() if now_m is None else float(now_m)
        cur_dt = datetime.now() if now_dt is None else now_dt

        try:
            r = client.get(f"{cur_brain_url}/api/pc/approvals")
            if r.status_code == 200:
                self._brain_was_up = True
                pending = r.json().get("pending_approvals") or []
                if self._on_approval_count:
                    self._on_approval_count(len(pending))
                if settings.get("toast_approvals", True):
                    focus_control = build_focus_url(focus_base_url, "control")
                    for item in pending:
                        aid = str(item.get("id") or "")
                        if aid and aid not in self._seen_approvals:
                            self._seen_approvals.add(aid)
                            show_windows_toast(
                                "Anna cần bạn duyệt lệnh PC (60s)",
                                f"{item.get('label') or item.get('action')}: {item.get('details') or ''}",
                                launch_url=focus_control,
                            )
                if len(self._seen_approvals) > 100:
                    self._seen_approvals = {str(x.get("id") or "") for x in pending}
        except Exception:
            err_ready = self._last_err_toast is None or (now_mono - self._last_err_toast) > self.ERROR_COOLDOWN_SEC
            if self._brain_was_up and settings.get("toast_errors", True) and err_ready:
                self._brain_was_up = False
                self._last_err_toast = now_mono
                parsed = urlparse(cur_brain_url)
                host_label = parsed.netloc or cur_brain_url
                show_windows_toast(
                    f"Room Brain ({host_label}) đang offline",
                    "Bấm khay hệ thống để khởi động lại dịch vụ.",
                )
            return

        alerts_enabled = bool(settings.get("toast_co2", True))
        need_co2 = alerts_enabled and (
            self._last_co2_toast is None or (now_mono - self._last_co2_toast) >= self.CO2_COOLDOWN_SEC
        )
        in_late_window = 1 <= cur_dt.hour < 5
        need_late = (
            alerts_enabled
            and in_late_window
            and (self._last_late_toast is None or (now_mono - self._last_late_toast) >= self.LATE_NIGHT_COOLDOWN_SEC)
        )
        if not (need_co2 or need_late):
            return

        try:
            h = client.get(f"{cur_brain_url}/health")
            if h.status_code != 200:
                return
            hdata = h.json()
            if need_co2:
                co2_sources = []
                room_obj = hdata.get("room")
                if isinstance(room_obj, dict):
                    co2_sources.append(room_obj)
                co2_sources.extend((hdata.get("nodes") or {}).values())
                for n in co2_sources:
                    co2 = n.get("co2_ppm") if isinstance(n, dict) else None
                    if isinstance(co2, (int, float)) and co2 >= 1200:
                        self._last_co2_toast = now_mono
                        show_windows_toast(
                            f"Cảnh báo CO2 phòng cao ({int(co2)} ppm)",
                            "Không khí hơi bí — mở hé cửa hoặc bật quạt nhé!",
                            launch_url=build_focus_url(focus_base_url, "lab"),
                        )
                        break
            if need_late:
                sleep_state = str(hdata.get("sleep_state") or "").strip().upper()
                if sleep_state == "AWAKE":
                    self._last_late_toast = now_mono
                    show_windows_toast(
                        f"Đã {cur_dt.strftime('%H:%M')} rồi — ngủ sớm nhé!",
                        "Phòng vẫn đang thức. Nghỉ ngơi sớm giữ sức cho ngày mai nào~",
                        launch_url=build_focus_url(focus_base_url, "chat"),
                    )
        except Exception:
            pass

    def _loop(self) -> None:
        import httpx

        hdrs = {"Authorization": f"Bearer {self.bearer_token}"} if self.bearer_token else {}
        client = httpx.Client(timeout=2.0, headers=hdrs)
        try:
            while not self._stop_ev.wait(5.0):
                self.poll_once(client)
        finally:
            client.close()


class AnnaDesktopBridge:
    """JS API bridge exposed to window.pywebview.api inside desktop_ui."""

    def __init__(self, controller: "AnnaDesktopWindowController") -> None:
        self._ctrl = controller

    def hide_to_tray(self) -> bool:
        self._ctrl.hide()
        return True

    def show_window(self, route: str = "") -> bool:
        self._ctrl.show(route=route or None)
        return True

    def toggle_autostart(self, enable: bool) -> bool:
        return self._ctrl.set_autostart(bool(enable))

    def is_autostart_enabled(self) -> bool:
        return self._ctrl.get_autostart()

    def open_external(self, url: str) -> bool:
        u = str(url or "").strip()
        if not re.match(r"^https?://", u, flags=re.IGNORECASE):
            return False
        webbrowser.open(u)
        return True

    def show_toast(self, title: str, body: str, route: str = "") -> bool:
        launch_url = ""
        clean_route = str(route or "").strip().lower()
        if clean_route in FOCUS_ROUTES:
            settings = load_local_desktop_settings()
            candidate = str(settings.get("brain_url") or self._ctrl.brain_url).strip().rstrip("/")
            base = candidate if _is_loopback_url(candidate) else self._ctrl.brain_url
            launch_url = build_focus_url(base, clean_route)
        return show_windows_toast(title, body, launch_url=launch_url)

    def set_global_hotkey(self, combo: str) -> bool:
        return self._ctrl.update_hotkey(combo)

    def toggle_pet_overlay(self, enable: bool) -> bool:
        return self._ctrl.set_pet_enabled(bool(enable))

    def is_pet_running(self) -> bool:
        return self._ctrl.is_pet_running()

    def set_pet_click_through(self, enable: bool) -> bool:
        return self._ctrl.set_pet_click_through(bool(enable))

    def is_pet_click_through(self) -> bool:
        return self._ctrl.is_pet_click_through()

    def pick_audio_file(self) -> Optional[dict[str, str]]:
        return self._ctrl.pick_audio_file()


class AnnaDesktopWindowController:
    """Controls the primary pywebview WebView2 window, hotkeys, toasts, and optional Phase 4 Pet overlay."""

    def __init__(
        self,
        *,
        brain_url: str = "http://127.0.0.1:8080",
        nonce: str = "",
        bearer_token: str = "",
        start_hidden: bool = False,
        on_autostart_get: Optional[Callable[[], bool]] = None,
        on_autostart_set: Optional[Callable[[bool], bool]] = None,
        on_approval_count: Optional[Callable[[int], None]] = None,
        on_pet_state_change: Optional[Callable[[], None]] = None,
    ) -> None:
        self.brain_url = brain_url.rstrip("/")
        self.nonce = nonce or generate_and_save_nonce()
        self.bearer_token = bearer_token
        self.start_hidden = start_hidden
        self._on_autostart_get = on_autostart_get
        self._on_autostart_set = on_autostart_set
        self._on_pet_state_change = on_pet_state_change
        self._window = None
        self._force_quit = False
        self._visible = not start_hidden
        self._was_minimized = False
        self._hide_timer: Optional[threading.Timer] = None
        self._reassert_timer: Optional[threading.Timer] = None
        self._timer_lock = threading.Lock()
        self._pet_proc: Optional[subprocess.Popen] = None
        self._pet_log_fh: Optional[IO[bytes]] = None
        self._pet_click_through: bool = False
        self._pet_lock = threading.Lock()
        self._settings = load_local_desktop_settings()
        self._hotkey = Win32GlobalHotkeyThread(
            combo=str(self._settings.get("global_hotkey") or "alt+space"),
            on_trigger=self.toggle_and_focus_chat,
        )
        self._watcher = DesktopNotificationWatcher(
            brain_url=self.brain_url,
            bearer_token=self.bearer_token,
            on_approval_count=on_approval_count,
        )

    def get_autostart(self) -> bool:
        return bool(self._on_autostart_get()) if self._on_autostart_get else False

    def set_autostart(self, enable: bool) -> bool:
        return bool(self._on_autostart_set(enable)) if self._on_autostart_set else False

    def _merge_and_save_settings(self, **updates: Any) -> dict[str, Any]:
        """Reload latest desktop_settings.json before updating keys so web UI saves are never clobbered."""
        fresh = load_local_desktop_settings()
        fresh.update(updates)
        self._settings = fresh
        save_local_desktop_settings(fresh)
        return fresh

    def update_hotkey(self, combo: str) -> bool:
        ok = self._hotkey.set_combo(combo)
        if ok:
            self._merge_and_save_settings(global_hotkey=combo)
        return ok

    def is_pet_running(self) -> bool:
        with self._pet_lock:
            running = self._pet_proc is not None and self._pet_proc.poll() is None
            if not running:
                self._pet_click_through = False
            return running

    def is_pet_click_through(self) -> bool:
        with self._pet_lock:
            running = self._pet_proc is not None and self._pet_proc.poll() is None
            if not running:
                self._pet_click_through = False
                return False
            return self._pet_click_through

    def _emit_pet_state_change(self) -> None:
        cb = self._on_pet_state_change
        if cb is not None:
            try:
                cb()
            except Exception:
                pass

    def _read_live_nonce(self) -> str:
        if NONCE_FILE.is_file():
            try:
                live = NONCE_FILE.read_text(encoding="utf-8").strip()
                if live:
                    return live
            except OSError:
                pass
        return self.nonce

    def sync_pet_click_through_state(self, enabled: bool) -> None:
        with self._pet_lock:
            self._pet_click_through = bool(enabled)
        self._emit_pet_state_change()

    def _close_pet_log_locked(self) -> None:
        if self._pet_log_fh is not None:
            try:
                self._pet_log_fh.close()
            except OSError:
                pass
            self._pet_log_fh = None

    def _rotate_pet_log_if_large(self, path: Path) -> None:
        try:
            if path.is_file() and path.stat().st_size > MAX_PET_LOG_BYTES:
                old = path.with_suffix(path.suffix + ".old")
                old.unlink(missing_ok=True)
                path.replace(old)
        except OSError:
            pass

    def _wait_and_refresh(self, proc: Optional[subprocess.Popen]) -> None:
        if proc is not None:
            try:
                proc.wait(timeout=0.5)
            except Exception:
                pass
            with self._pet_lock:
                if self._pet_proc is proc and proc.poll() is not None:
                    self._pet_proc = None
                    self._close_pet_log_locked()
        self._emit_pet_state_change()

    def notify_pet_exited(self) -> None:
        """Called when desktop_pet.py notifies tray it closed; waits briefly for child exit then refreshes menu."""
        with self._pet_lock:
            self._pet_click_through = False
            proc = self._pet_proc

        threading.Thread(target=self._wait_and_refresh, args=(proc,), daemon=True).start()

    def set_pet_click_through(self, enabled: bool, *, ipc_port: int = PET_IPC_PORT) -> bool:
        if not self.is_pet_running():
            return False
        from desktop_pet import send_pet_ipc_command

        cmd = "CLICK_THROUGH:1" if enabled else "CLICK_THROUGH:0"
        resp = send_pet_ipc_command(cmd, port=ipc_port)
        if resp is not None:
            with self._pet_lock:
                if "CLICK_THROUGH=1" in resp:
                    self._pet_click_through = True
                elif "CLICK_THROUGH=0" in resp:
                    self._pet_click_through = False
                else:
                    self._pet_click_through = bool(enabled)
                cur = self._pet_click_through
            self._emit_pet_state_change()
            return cur
        return self.is_pet_click_through()

    def set_pet_enabled(self, enable: bool, *, persist: bool = True) -> bool:
        changed = False
        result = False
        with self._pet_lock:
            if not enable:
                proc = self._pet_proc
                self._pet_proc = None
                self._pet_click_through = False
                if proc is not None and proc.poll() is None:
                    changed = True
                    closed_gracefully = False
                    try:
                        from desktop_pet import send_pet_ipc_command

                        if send_pet_ipc_command("CLOSE", port=PET_IPC_PORT, timeout=0.25) is not None:
                            if hasattr(proc, "wait"):
                                try:
                                    proc.wait(timeout=1.2)
                                except Exception:
                                    pass
                            closed_gracefully = proc.poll() is not None
                    except Exception:
                        closed_gracefully = False
                    if not closed_gracefully and proc.poll() is None:
                        try:
                            proc.terminate()
                            if hasattr(proc, "wait"):
                                proc.wait(timeout=0.8)
                        except Exception:
                            pass
                self._close_pet_log_locked()
                if persist:
                    self._merge_and_save_settings(pet_enabled=False)
                result = False
            elif self._pet_proc is not None and self._pet_proc.poll() is None:
                result = True
            else:
                py = str(PYTHONW_EXE if PYTHONW_EXE.is_file() else PYTHON_EXE if PYTHON_EXE.is_file() else sys.executable)
                fresh = load_local_desktop_settings()
                pet_brain_url = str(fresh.get("brain_url") or self.brain_url).strip().rstrip("/")
                live_nonce = self._read_live_nonce()
                pet_log_path = LOG_DIR / "pet.log"
                fh: Optional[IO[bytes]] = None
                try:
                    pet_log_path.parent.mkdir(parents=True, exist_ok=True)
                    self._rotate_pet_log_if_large(pet_log_path)
                    self._close_pet_log_locked()
                    fh = open(pet_log_path, "ab", buffering=0)
                    fh.write(f"\n=== [{time.strftime('%Y-%m-%d %H:%M:%S')}] Starting Desktop Pet Overlay ===\n".encode("utf-8"))
                    pet_env = dict(os.environ)
                    pet_env["PYTHONIOENCODING"] = "utf-8"
                    pet_env["PYTHONUTF8"] = "1"
                    self._pet_proc = subprocess.Popen(
                        [py, str(PET_SCRIPT), "--brain-url", pet_brain_url, "--nonce", live_nonce],
                        cwd=str(ROOT_DIR),
                        env=pet_env,
                        stdin=subprocess.DEVNULL,
                        stdout=fh,
                        stderr=subprocess.STDOUT,
                        creationflags=CREATE_NO_WINDOW,
                    )
                    self._pet_log_fh = fh
                    fh = None
                    self._pet_click_through = False
                    changed = True
                    if persist:
                        self._merge_and_save_settings(pet_enabled=True)
                    result = True
                except OSError:
                    if fh is not None:
                        try:
                            fh.close()
                        except OSError:
                            pass
                    result = False
        if changed:
            self._emit_pet_state_change()
        return result

    def pick_audio_file(self) -> Optional[dict[str, str]]:
        if self._window is None:
            return None
        try:
            import webview

            file_dialog = getattr(webview, "FileDialog", None)
            dialog_type = file_dialog.OPEN if file_dialog is not None else webview.OPEN_DIALOG
            paths_box: dict[str, Any] = {"paths": None}

            def _open_dialog():
                paths_box["paths"] = self._window.create_file_dialog(
                    dialog_type,
                    allow_multiple=False,
                    file_types=("Audio Files (*.wav;*.mp3;*.m4a;*.ogg;*.flac)", "All files (*.*)"),
                )

            native = getattr(self._window, "native", None)
            if sys.platform == "win32" and native is not None and getattr(native, "InvokeRequired", False):
                import clr  # noqa: F401
                from System import Action  # type: ignore

                native.Invoke(Action(_open_dialog))
            else:
                _open_dialog()

            paths = paths_box["paths"]
            if not paths:
                return None
            fp = Path(paths[0])
            if not fp.is_file() or fp.stat().st_size > 12 * 1024 * 1024:
                return None
            return {
                "filename": fp.name,
                "data_b64": base64.b64encode(fp.read_bytes()).decode("ascii"),
            }
        except Exception:
            return None

    def _is_window_foreground(self) -> bool:
        if sys.platform != "win32":
            return self._visible
        try:
            hwnd = _get_window_hwnd(self._window, WINDOW_TITLE)
            if not hwnd:
                return self._visible
            user32 = _get_user32()
            if user32 is None:
                return self._visible
            hwnd_obj = wintypes.HWND(hwnd)
            if not user32.IsWindowVisible(hwnd_obj) or user32.IsIconic(hwnd_obj):
                return False
            return int(user32.GetForegroundWindow() or 0) == hwnd
        except Exception:
            return self._visible

    def _cancel_timer_attr(self, attr: str) -> None:
        with self._timer_lock:
            t = getattr(self, attr, None)
            if t is not None:
                try:
                    t.cancel()
                except Exception:
                    pass
                setattr(self, attr, None)

    def _ensure_maximized(self, *, focus: bool = True) -> None:
        win = self._window
        if win is None or self._force_quit:
            return
        try:
            win.maximize()
        except Exception:
            pass
        if sys.platform == "win32":
            hwnd = _get_window_hwnd(win, WINDOW_TITLE)
            if hwnd:
                _maximize_and_focus_hwnd(hwnd, focus=focus)

    def _on_minimized(self) -> None:
        self._was_minimized = True

    def _on_maximized(self) -> None:
        self._was_minimized = False

    def _on_restored(self) -> None:
        # Maximize when restored from the Windows Taskbar (Minimized -> Normal),
        # while allowing the user to intentionally unmaximize via titlebar Restore if already open.
        if self._visible and not self._force_quit and self._was_minimized:
            self._was_minimized = False
            self._ensure_maximized(focus=True)

    def show(self, route: Optional[str] = None, focus_chat: bool = False) -> None:
        win = self._window
        if win is None:
            return
        self._cancel_timer_attr("_hide_timer")
        self._cancel_timer_attr("_reassert_timer")
        try:
            self._visible = True
            self._was_minimized = False
            win.show()
            self._ensure_maximized(focus=True)
            # WinForms occasionally resets WindowState on the message tick right after Show(); re-assert maximized.
            def _reassert_max():
                if self._visible and not self._force_quit and self._window is win:
                    self._ensure_maximized(focus=True)

            t = threading.Timer(0.08, _reassert_max)
            with self._timer_lock:
                self._reassert_timer = t
            t.start()
            win.evaluate_js("window.annaOnWindowShown && window.annaOnWindowShown()")
            if route:
                safe_route = re.sub(r"[^a-zA-Z0-9_/-]", "", str(route))
                win.evaluate_js(f"window.annaNavigate && window.annaNavigate('{safe_route}')")
            if focus_chat:
                win.evaluate_js("window.annaFocusChat && window.annaFocusChat()")
        except Exception:
            pass

    def hide(self) -> None:
        win = self._window
        if win is None:
            return
        self._cancel_timer_attr("_reassert_timer")
        self._cancel_timer_attr("_hide_timer")
        try:
            try:
                win.evaluate_js("window.annaOnWindowHidden && window.annaOnWindowHidden()")
            except Exception:
                pass
            win.hide()
            self._visible = False
        except Exception:
            pass

    def toggle_and_focus_chat(self) -> None:
        if self._visible and self._is_window_foreground():
            self.hide()
        else:
            self.show(route="chat", focus_chat=True)

    def request_quit(self) -> None:
        self._force_quit = True
        self._cancel_timer_attr("_hide_timer")
        self._cancel_timer_attr("_reassert_timer")
        self._hotkey.stop()
        self._watcher.stop()
        self.set_pet_enabled(False, persist=False)
        win = self._window
        if win is not None:
            try:
                win.destroy()
            except Exception:
                pass

    def _on_closing(self) -> bool:
        # Merge normal window dimensions into latest settings on disk (skip maximized/minimized bounds)
        win = self._window
        fresh = load_local_desktop_settings()
        if win is not None:
            try:
                hwnd = _get_window_hwnd(win, WINDOW_TITLE)
                if not _is_window_maximized(hwnd) and not _is_window_minimized(hwnd):
                    w, h = int(win.width), int(win.height)
                    if 400 <= w <= 1480 and 300 <= h <= 920:
                        fresh["window_bounds"] = {"width": w, "height": h}
                        self._settings = fresh
                        save_local_desktop_settings(fresh)
            except Exception:
                pass
        if self._force_quit:
            return True
        if fresh.get("close_to_tray", True):
            # Defer hide() slightly so WinForms FormClosing finishes setting args.Cancel = True cleanly
            self._cancel_timer_attr("_hide_timer")
            t = threading.Timer(0.05, self.hide)
            with self._timer_lock:
                self._hide_timer = t
            t.start()
            return False
        return True

    def start_blocking(self) -> None:
        import webview

        bounds = self._settings.get("window_bounds") or {}
        width = max(980, min(1440, int(bounds.get("width") or 1360)))
        height = max(660, min(860, int(bounds.get("height") or 860)))
        url = f"{self.brain_url}/studio/?boot={self.nonce}"
        bridge = AnnaDesktopBridge(self)

        self._window = webview.create_window(
            title=WINDOW_TITLE,
            url=url,
            js_api=bridge,
            width=width,
            height=height,
            min_size=(960, 640),
            hidden=self.start_hidden,
            maximized=not self.start_hidden,
            background_color="#0b0f19",
            text_select=True,
        )
        self._window.events.closing += self._on_closing
        if hasattr(self._window.events, "minimized"):
            self._window.events.minimized += self._on_minimized
        if hasattr(self._window.events, "maximized"):
            self._window.events.maximized += self._on_maximized
        if hasattr(self._window.events, "restored"):
            self._window.events.restored += self._on_restored

        def _on_shown():
            if not self.start_hidden:
                self._visible = True
            def _style():
                for _ in range(20):
                    hwnd = _get_window_hwnd(self._window, WINDOW_TITLE)
                    if hwnd:
                        apply_windows_dark_titlebar(hwnd)
                        if self._visible and not self._force_quit:
                            self._ensure_maximized(focus=True)
                        return
                    time.sleep(0.1)
            threading.Thread(target=_style, daemon=True).start()

        self._window.events.shown += _on_shown
        self._perm_handler = None

        def _on_loaded():
            if self._perm_handler is None and sys.platform == "win32":
                try:
                    from desktop_pet import attach_loopback_mic_permission_handler

                    self._perm_handler = attach_loopback_mic_permission_handler(self._window)
                except Exception:
                    pass

        self._window.events.loaded += _on_loaded

        self._hotkey.start()
        self._watcher.start()
        if self._settings.get("pet_enabled", False):
            self.set_pet_enabled(True, persist=False)

        WEBVIEW_PROFILE_DIR.mkdir(parents=True, exist_ok=True)
        ensure_webview2_autoplay_args()
        try:
            webview.start(
                gui="edgechromium" if sys.platform == "win32" else None,
                private_mode=False,
                storage_path=str(WEBVIEW_PROFILE_DIR),
                icon=str(ICON_PATH) if ICON_PATH.is_file() else None,
            )
        finally:
            self._hotkey.stop()
            self._watcher.stop()
            self.set_pet_enabled(False, persist=False)


def main() -> int:
    parser = argparse.ArgumentParser(description="Anna Hub Desktop App")
    parser.add_argument("--smoke-check", action="store_true")
    parser.add_argument("--minimized", action="store_true")
    parser.add_argument("--brain-url", default="http://127.0.0.1:8080")
    args = parser.parse_args()

    if args.smoke_check:
        combo_ok = parse_hotkey_combo("alt+space") is not None
        print(f"DESKTOP_APP_SMOKE_OK icon_exists={ICON_PATH.is_file()} hotkey_parse={combo_ok}")
        return 0

    from brain.app.config import load_env_file

    load_env_file()
    local_settings = load_local_desktop_settings()
    start_hidden = bool(args.minimized or local_settings.get("start_minimized", False))
    token = os.getenv("ROOM_BRAIN_TOKEN", "").strip()
    ctrl = AnnaDesktopWindowController(
        brain_url=args.brain_url,
        bearer_token=token,
        start_hidden=start_hidden,
    )
    ctrl.start_blocking()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
