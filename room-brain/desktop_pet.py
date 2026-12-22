"""Optional Phase 4 3D Anna Taskbar Desktop Pet overlay window (Three.js PMX + Taskbar walking + JP voice & Vietsub).

Off by default (0 CPU/RAM when unused). Launched on demand from Anna Tray / Desktop Settings.
"""

from __future__ import annotations

import argparse
import base64
import ctypes
from ctypes import wintypes
import json
import math
import os
from pathlib import Path
import socket
import sys
import threading
import time
from typing import Any, Callable, Optional
from urllib.parse import urlparse

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "data"
NONCE_FILE = DATA_DIR / ".desktop_nonce"
DESKTOP_SETTINGS_PATH = DATA_DIR / "desktop_settings.json"
PET_WEBVIEW_PROFILE_DIR = DATA_DIR / "webview2_pet_profile"
LOCK_PORT = 48089
PET_IPC_PORT = 48090

_WIN32_STYLE_LOCK = threading.Lock()
_PREFS_WRITE_LOCK = threading.Lock()
_LAYERED_ADDED_HWNDS: set[int] = set()
_USER32_DLL = None
_DWMAPI_DLL = None

DEFAULT_PET_PREFS: dict[str, Any] = {
    "size": 210,
    "mode": "wander",
    "show_jp": True,
    "anchor_x_ratio": 0.82,
}


class _RECT(ctypes.Structure):
    _fields_ = [
        ("left", wintypes.LONG),
        ("top", wintypes.LONG),
        ("right", wintypes.LONG),
        ("bottom", wintypes.LONG),
    ]


class _POINT(ctypes.Structure):
    _fields_ = [
        ("x", wintypes.LONG),
        ("y", wintypes.LONG),
    ]


class _MONITORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", _RECT),
        ("rcWork", _RECT),
        ("dwFlags", wintypes.DWORD),
    ]


def _get_win32_user32():
    """Return a module-private 64-bit-safe user32 WinDLL without mutating ctypes.windll.user32."""
    global _USER32_DLL
    if _USER32_DLL is None and sys.platform == "win32":
        u = ctypes.WinDLL("user32", use_last_error=True)
        u.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
        u.GetWindowLongW.restype = ctypes.c_long
        u.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
        u.SetWindowLongW.restype = ctypes.c_long
        u.SetLayeredWindowAttributes.argtypes = [wintypes.HWND, wintypes.COLORREF, ctypes.c_byte, wintypes.DWORD]
        u.SetLayeredWindowAttributes.restype = wintypes.BOOL
        u.SetWindowPos.argtypes = [
            wintypes.HWND,
            wintypes.HWND,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_uint,
        ]
        u.SetWindowPos.restype = wintypes.BOOL
        u.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        u.FindWindowW.restype = wintypes.HWND
        u.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(_RECT)]
        u.GetWindowRect.restype = wintypes.BOOL
        u.GetCursorPos.argtypes = [ctypes.POINTER(_POINT)]
        u.GetCursorPos.restype = wintypes.BOOL
        u.SystemParametersInfoW.argtypes = [wintypes.UINT, wintypes.UINT, ctypes.c_void_p, wintypes.UINT]
        u.SystemParametersInfoW.restype = wintypes.BOOL
        u.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
        u.MonitorFromWindow.restype = wintypes.HMONITOR
        u.MonitorFromPoint.argtypes = [_POINT, wintypes.DWORD]
        u.MonitorFromPoint.restype = wintypes.HMONITOR
        u.GetMonitorInfoW.argtypes = [wintypes.HMONITOR, ctypes.POINTER(_MONITORINFO)]
        u.GetMonitorInfoW.restype = wintypes.BOOL
        u.SetForegroundWindow.argtypes = [wintypes.HWND]
        u.SetForegroundWindow.restype = wintypes.BOOL
        u.GetWindow.argtypes = [wintypes.HWND, wintypes.UINT]
        u.GetWindow.restype = wintypes.HWND
        if hasattr(u, "SetProcessDPIAware"):
            u.SetProcessDPIAware.argtypes = []
            u.SetProcessDPIAware.restype = wintypes.BOOL
        if hasattr(u, "GetDpiForWindow"):
            u.GetDpiForWindow.argtypes = [wintypes.HWND]
            u.GetDpiForWindow.restype = wintypes.UINT
        if hasattr(u, "GetDpiForSystem"):
            u.GetDpiForSystem.argtypes = []
            u.GetDpiForSystem.restype = wintypes.UINT
        _USER32_DLL = u
    return _USER32_DLL


def get_desktop_work_area(hwnd: int = 0) -> dict[str, int]:
    """Return desktop work area excluding the Windows Taskbar (physical pixels on Windows)."""
    fallback = {
        "left": 0,
        "top": 0,
        "right": 1920,
        "bottom": 1040,
        "monitor_left": 0,
        "monitor_top": 0,
        "monitor_right": 1920,
        "monitor_bottom": 1080,
    }
    if sys.platform != "win32":
        return fallback
    try:
        user32 = _get_win32_user32()
        if user32 is None:
            return fallback
        hmon = None
        if hwnd:
            hmon = user32.MonitorFromWindow(wintypes.HWND(hwnd), 2)  # MONITOR_DEFAULTTONEAREST
        if not hmon:
            pt = _POINT(0, 0)
            user32.GetCursorPos(ctypes.byref(pt))
            hmon = user32.MonitorFromPoint(pt, 1)  # MONITOR_DEFAULTTOPRIMARY
        if hmon:
            mi = _MONITORINFO()
            mi.cbSize = ctypes.sizeof(_MONITORINFO)
            if user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
                w = mi.rcWork
                m = mi.rcMonitor
                if w.right > w.left and w.bottom > w.top:
                    return {
                        "left": int(w.left),
                        "top": int(w.top),
                        "right": int(w.right),
                        "bottom": int(w.bottom),
                        "monitor_left": int(m.left),
                        "monitor_top": int(m.top),
                        "monitor_right": int(m.right),
                        "monitor_bottom": int(m.bottom),
                    }
        rc = _RECT()
        if user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(rc), 0):  # SPI_GETWORKAREA
            if rc.right > rc.left and rc.bottom > rc.top:
                return {
                    "left": int(rc.left),
                    "top": int(rc.top),
                    "right": int(rc.right),
                    "bottom": int(rc.bottom),
                    "monitor_left": int(rc.left),
                    "monitor_top": int(rc.top),
                    "monitor_right": int(rc.right),
                    "monitor_bottom": int(rc.bottom),
                }
    except Exception:
        pass
    return fallback


def get_window_dpi_scale(hwnd: int = 0) -> float:
    """Return DPI scale factor (e.g. 1.0, 1.25, 1.5) for the given HWND."""
    if sys.platform != "win32":
        return 1.0
    try:
        user32 = _get_win32_user32()
        if user32 is None:
            return 1.0
        dpi = 0
        if hwnd and hasattr(user32, "GetDpiForWindow"):
            dpi = int(user32.GetDpiForWindow(wintypes.HWND(hwnd)) or 0)
        if not dpi and hasattr(user32, "GetDpiForSystem"):
            dpi = int(user32.GetDpiForSystem() or 0)
        if dpi >= 96:
            return max(1.0, min(4.0, round(dpi / 96.0, 4)))
    except Exception:
        pass
    return 1.0


def get_cursor_pos() -> tuple[int, int]:
    """Return global desktop cursor position in physical screen pixels."""
    if sys.platform != "win32":
        return (0, 0)
    try:
        user32 = _get_win32_user32()
        if user32 is None:
            return (0, 0)
        pt = _POINT(0, 0)
        if user32.GetCursorPos(ctypes.byref(pt)):
            return (int(pt.x), int(pt.y))
    except Exception:
        pass
    return (0, 0)


def get_window_rect(hwnd: int) -> tuple[int, int, int, int]:
    """Return (x, y, width, height) of a Win32 window in physical screen pixels."""
    if sys.platform != "win32" or not hwnd:
        return (0, 0, 0, 0)
    try:
        user32 = _get_win32_user32()
        if user32 is None:
            return (0, 0, 0, 0)
        rc = _RECT()
        if user32.GetWindowRect(wintypes.HWND(hwnd), ctypes.byref(rc)):
            return (int(rc.left), int(rc.top), max(0, int(rc.right - rc.left)), max(0, int(rc.bottom - rc.top)))
    except Exception:
        pass
    return (0, 0, 0, 0)


def set_window_bounds_win32(
    hwnd: int,
    x: int,
    y: int,
    width: int,
    height: int,
    *,
    activate: bool = False,
) -> bool:
    """Atomically position & resize the pet window while preserving HWND_TOPMOST and avoiding focus steal."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        user32 = _get_win32_user32()
        if user32 is None:
            return False
        w = max(80, min(2400, int(round(width))))
        h = max(80, min(2400, int(round(height))))
        hwnd_topmost = wintypes.HWND(-1)
        flags = 0x0040  # SWP_SHOWWINDOW
        if not activate:
            flags |= 0x0010  # SWP_NOACTIVATE
        return bool(user32.SetWindowPos(wintypes.HWND(hwnd), hwnd_topmost, int(round(x)), int(round(y)), w, h, flags))
    except Exception:
        return False


def ensure_topmost_above_taskbar(hwnd: int) -> bool:
    """Re-assert HWND_TOPMOST gently only when Windows Taskbar (Shell_TrayWnd) jumped above the pet."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        user32 = _get_win32_user32()
        if user32 is None:
            return False
        tray_hwnd = int(user32.FindWindowW("Shell_TrayWnd", None) or 0)
        if not tray_hwnd:
            return False
        # Walk windows above hwnd (GW_HWNDPREV=3); if Shell_TrayWnd is above us, raise pet back to TOPMOST
        gw_hwndprev = 3
        cur = int(user32.GetWindow(wintypes.HWND(hwnd), gw_hwndprev) or 0)
        steps = 0
        tray_is_above = False
        while cur and steps < 64:
            if cur == tray_hwnd:
                tray_is_above = True
                break
            cur = int(user32.GetWindow(wintypes.HWND(cur), gw_hwndprev) or 0)
            steps += 1
        if not tray_is_above:
            return False
        hwnd_topmost = wintypes.HWND(-1)
        flags = 0x0002 | 0x0001 | 0x0010  # NOMOVE | NOSIZE | NOACTIVATE
        return bool(user32.SetWindowPos(wintypes.HWND(hwnd), hwnd_topmost, 0, 0, 0, 0, flags))
    except Exception:
        return False


def _is_loopback_uri(uri: str) -> bool:
    try:
        host = (urlparse(str(uri or "").strip()).hostname or "").strip().lower()
        return host in ("127.0.0.1", "localhost", "::1")
    except ValueError:
        return False


class _MARGINS(ctypes.Structure):
    _fields_ = [
        ("cxLeftWidth", ctypes.c_int),
        ("cxRightWidth", ctypes.c_int),
        ("cyTopHeight", ctypes.c_int),
        ("cyBottomHeight", ctypes.c_int),
    ]


def _get_win32_dwmapi():
    global _DWMAPI_DLL
    if _DWMAPI_DLL is None and sys.platform == "win32":
        dwm = ctypes.WinDLL("dwmapi", use_last_error=True)
        dwm.DwmExtendFrameIntoClientArea.argtypes = [wintypes.HWND, ctypes.POINTER(_MARGINS)]
        dwm.DwmExtendFrameIntoClientArea.restype = ctypes.c_long
        _DWMAPI_DLL = dwm
    return _DWMAPI_DLL


def hide_form_from_taskbar(window: Any) -> bool:
    """Hide overlay from Windows Taskbar via pure Win32 WS_EX_TOOLWINDOW | ~WS_EX_APPWINDOW.

    Avoid mutating WinForms ShowInTaskbar after WebView2 EnsureCoreWebView2Async has started,
    because RecreateHandle() destroys the parent HWND and aborts WebView2 with E_ABORT (0x80004004).
    """
    if sys.platform != "win32" or window is None:
        return False
    hwnd = _get_window_hwnd(window, "")
    if not hwnd:
        return False
    return _apply_win32_overlay_styles(hwnd, click_through=False)


def apply_win32_transparency(window: Any, hwnd: int) -> bool:
    """Enable true per-pixel alpha transparency for WinForms + WebView2 via DWM glass margins."""
    if sys.platform != "win32":
        return False
    ok = False
    native = getattr(window, "native", None) if window is not None else None
    if native is not None:
        try:
            import clr  # noqa: F401
            from System import Action  # type: ignore
            from System.Drawing import Color  # type: ignore

            def _apply_form():
                native.BackColor = Color.FromArgb(255, 0, 0, 0)
                wv = getattr(native, "webview", None)
                if wv is not None:
                    wv.DefaultBackgroundColor = Color.Transparent

            if getattr(native, "InvokeRequired", False):
                native.Invoke(Action(_apply_form))
            else:
                _apply_form()
            ok = True
        except Exception:
            pass
    target_hwnd = _get_window_hwnd(window, "") if window is not None else 0
    if not target_hwnd:
        target_hwnd = hwnd
    if target_hwnd:
        try:
            dwm = _get_win32_dwmapi()
            if dwm is not None:
                margins = _MARGINS(-1, -1, -1, -1)
                hr = int(dwm.DwmExtendFrameIntoClientArea(wintypes.HWND(target_hwnd), ctypes.byref(margins)))
                if hr == 0:
                    ok = True
        except Exception:
            pass
    return ok


def attach_loopback_mic_permission_handler(window: Any) -> Optional[Any]:
    """Auto-allow WebView2 Microphone permission for loopback Studio/Pet URLs on the WinForms UI thread."""
    if sys.platform != "win32" or window is None:
        return None
    native = getattr(window, "native", None)
    if native is None:
        return None
    holder: dict[str, Any] = {"handler": None}
    try:
        import clr  # noqa: F401
        from System import Action  # type: ignore
        from Microsoft.Web.WebView2.Core import (  # type: ignore
            CoreWebView2PermissionKind,
            CoreWebView2PermissionState,
        )

        def _hook():
            wv = getattr(native, "webview", None)
            core = getattr(wv, "CoreWebView2", None) if wv is not None else None
            if core is None:
                return

            def _on_perm(_sender, args):
                try:
                    if args.PermissionKind == CoreWebView2PermissionKind.Microphone and _is_loopback_uri(str(args.Uri)):
                        args.State = CoreWebView2PermissionState.Allow
                        args.Handled = True
                except Exception:
                    pass

            core.PermissionRequested += _on_perm
            holder["handler"] = _on_perm

        if getattr(native, "InvokeRequired", False):
            native.Invoke(Action(_hook))
        else:
            _hook()
    except Exception:
        return None
    return holder["handler"]


def _normalize_pet_prefs(raw: Any, base: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """Validate and clamp pet_prefs fields onto a base preference dict."""
    prefs = dict(base) if isinstance(base, dict) else dict(DEFAULT_PET_PREFS)
    if isinstance(raw, dict):
        size_val = raw.get("size")
        if isinstance(size_val, (int, float)) and not isinstance(size_val, bool) and math.isfinite(size_val):
            prefs["size"] = max(120, min(340, int(round(size_val))))
        if raw.get("mode") in ("wander", "follow", "stay"):
            prefs["mode"] = str(raw["mode"])
        if isinstance(raw.get("show_jp"), bool):
            prefs["show_jp"] = raw["show_jp"]
        ratio_val = raw.get("anchor_x_ratio")
        if isinstance(ratio_val, (int, float)) and not isinstance(ratio_val, bool) and math.isfinite(ratio_val):
            prefs["anchor_x_ratio"] = max(0.05, min(0.95, float(ratio_val)))
    return prefs


def load_pet_prefs(path: Optional[Path] = None) -> dict[str, Any]:
    """Load persisted 3D Desktop Pet preferences from desktop_settings.json."""
    target = path or DESKTOP_SETTINGS_PATH
    if target.is_file():
        try:
            raw = json.loads(target.read_text(encoding="utf-8"))
            saved = raw.get("pet_prefs") if isinstance(raw, dict) else None
            return _normalize_pet_prefs(saved)
        except (OSError, ValueError):
            pass
    return dict(DEFAULT_PET_PREFS)


def save_pet_prefs(patch: dict[str, Any], path: Optional[Path] = None) -> dict[str, Any]:
    """Safely merge pet_prefs updates into desktop_settings.json without clobbering other keys."""
    target = path or DESKTOP_SETTINGS_PATH
    with _PREFS_WRITE_LOCK:
        current_file: dict[str, Any] = {}
        if target.is_file():
            parsed_ok = False
            for attempt in range(3):
                try:
                    parsed = json.loads(target.read_text(encoding="utf-8"))
                    if isinstance(parsed, dict):
                        current_file = parsed
                        parsed_ok = True
                        break
                except (OSError, ValueError):
                    pass
                if attempt < 2:
                    time.sleep(0.025)
            if not parsed_ok:
                # Never clobber an existing settings file if reading/parsing failed transiently or was corrupt.
                return _normalize_pet_prefs(patch)

        prefs = _normalize_pet_prefs(current_file.get("pet_prefs"))
        prefs = _normalize_pet_prefs(patch, base=prefs)

        current_file["pet_prefs"] = prefs
        tmp = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}.pet.tmp")
        replaced = False
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp.write_text(json.dumps(current_file, ensure_ascii=False, indent=2), encoding="utf-8")
            for attempt in range(3):
                try:
                    os.replace(tmp, target)
                    replaced = True
                    break
                except OSError:
                    if attempt < 2:
                        time.sleep(0.025)
        except OSError:
            pass
        finally:
            if not replaced:
                try:
                    tmp.unlink(missing_ok=True)
                except OSError:
                    pass
        return prefs


def send_pet_ipc_command(
    command: str,
    port: int = PET_IPC_PORT,
    timeout: float = 0.6,
    expect_reply: bool = True,
) -> Optional[str]:
    """Send a local loopback IPC command to a running Desktop Pet overlay process."""
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout) as sock:
            sock.settimeout(timeout)
            sock.sendall((command.strip() + "\n").encode("utf-8"))
            if not expect_reply:
                return "OK"
            try:
                data = sock.recv(128).decode("utf-8", errors="ignore").strip()
                return data or "OK"
            except OSError:
                return "OK"
    except OSError:
        return None


def _apply_win32_overlay_styles(hwnd: int, click_through: bool = False) -> bool:
    """Apply WS_EX_TOOLWINDOW | WS_EX_TOPMOST (clearing WS_EX_APPWINDOW) so Pet stays off Windows Taskbar."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        user32 = _get_win32_user32()
        if user32 is None:
            return False
        gwl_exstyle = -20
        ws_ex_layered = 0x00080000
        ws_ex_transparent = 0x00000020
        ws_ex_toolwindow = 0x00000080
        ws_ex_appwindow = 0x00040000
        ws_ex_topmost = 0x00000008
        lwa_alpha = 0x00000002
        hwnd_obj = wintypes.HWND(hwnd)
        hwnd_topmost = wintypes.HWND(-1)
        swp_flags = 0x0002 | 0x0001 | 0x0010 | 0x0020  # NOMOVE | NOSIZE | NOACTIVATE | FRAMECHANGED

        with _WIN32_STYLE_LOCK:
            ctypes.set_last_error(0)
            style = int(user32.GetWindowLongW(hwnd_obj, gwl_exstyle))
            if style == 0 and ctypes.get_last_error() != 0:
                return False
            had_layered = bool(style & ws_ex_layered)
            style |= ws_ex_toolwindow | ws_ex_topmost
            style &= ~ws_ex_appwindow
            added_layered_now = False
            if click_through:
                if not had_layered:
                    added_layered_now = True
                style |= ws_ex_layered | ws_ex_transparent
            else:
                style &= ~ws_ex_transparent
                if hwnd in _LAYERED_ADDED_HWNDS:
                    style &= ~ws_ex_layered
                    _LAYERED_ADDED_HWNDS.discard(hwnd)

            ctypes.set_last_error(0)
            prev = int(user32.SetWindowLongW(hwnd_obj, gwl_exstyle, style))
            if prev == 0 and ctypes.get_last_error() != 0:
                return False
            if added_layered_now:
                if not user32.SetLayeredWindowAttributes(hwnd_obj, 0, 255, lwa_alpha):
                    return False
                _LAYERED_ADDED_HWNDS.add(hwnd)
            if not user32.SetWindowPos(hwnd_obj, hwnd_topmost, 0, 0, 0, 0, swp_flags):
                return False
        return True
    except Exception:
        return False


def _find_window_hwnd_by_title(title: str) -> int:
    if sys.platform != "win32":
        return 0
    try:
        user32 = _get_win32_user32()
        return int(user32.FindWindowW(None, title) or 0) if user32 is not None else 0
    except Exception:
        return 0


def _get_window_hwnd(window, title: str) -> int:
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
    return _find_window_hwnd_by_title(title)


class PetOverlayBridge:
    """JS API bridge exposed to desktop_ui/pet.html (3D taskbar pet geometry, cursor, prefs & IPC)."""

    def __init__(self, window_title: str, lock_port: int = LOCK_PORT) -> None:
        self._title = window_title
        self._lock_port = lock_port
        self._window = None
        self._click_through = False
        self._lock = threading.Lock()
        self._cached_hwnd = 0
        self._perm_handler = None

    def bind_window(self, window) -> None:
        self._window = window
        self._cached_hwnd = 0

    def _resolve_hwnd(self) -> int:
        if self._cached_hwnd:
            if sys.platform == "win32":
                try:
                    u = _get_win32_user32()
                    if u is not None and hasattr(u, "IsWindow") and not u.IsWindow(wintypes.HWND(self._cached_hwnd)):
                        self._cached_hwnd = 0
                except Exception:
                    pass
            if self._cached_hwnd:
                return self._cached_hwnd
        hwnd = _get_window_hwnd(self._window, self._title)
        if hwnd:
            self._cached_hwnd = hwnd
        return hwnd

    def is_click_through(self) -> bool:
        with self._lock:
            return self._click_through

    def _send_tray_ipc_async(self, payload: str) -> None:
        def _send():
            try:
                with socket.create_connection(("127.0.0.1", self._lock_port), timeout=0.4) as s:
                    s.sendall((payload.strip() + "\n").encode("utf-8"))
            except OSError:
                pass

        threading.Thread(target=_send, daemon=True).start()

    def _notify_tray_click_through(self, enabled: bool) -> None:
        self._send_tray_ipc_async(f"PET_CLICK_THROUGH:{1 if enabled else 0}")

    def notify_tray_closed(self) -> None:
        try:
            with socket.create_connection(("127.0.0.1", self._lock_port), timeout=0.4) as s:
                s.sendall(b"PET_CLOSED\n")
        except OSError:
            pass

    def get_desktop_state(self) -> dict[str, Any]:
        """Return work area, DPI scale, pet window rect, and global cursor coordinates (physical px)."""
        hwnd = self._resolve_hwnd()
        work = get_desktop_work_area(hwnd)
        scale = get_window_dpi_scale(hwnd)
        cx, cy = get_cursor_pos()
        wx, wy, ww, wh = get_window_rect(hwnd)
        return {
            "work_left": work["left"],
            "work_top": work["top"],
            "work_right": work["right"],
            "work_bottom": work["bottom"],
            "monitor_left": work["monitor_left"],
            "monitor_top": work["monitor_top"],
            "monitor_right": work["monitor_right"],
            "monitor_bottom": work["monitor_bottom"],
            "scale": scale,
            "win_x": wx,
            "win_y": wy,
            "win_w": ww,
            "win_h": wh,
            "cursor_x": cx,
            "cursor_y": cy,
            "click_through": self.is_click_through(),
        }

    def set_window_bounds(
        self,
        x: int,
        y: int,
        width: int,
        height: int,
        activate: bool = False,
    ) -> dict[str, Any]:
        """Move and resize the pet window atomically without stealing focus."""
        hwnd = self._resolve_hwnd()
        ok = set_window_bounds_win32(hwnd, x, y, width, height, activate=bool(activate))
        if not ok and self._window is not None and sys.platform != "win32":
            try:
                self._window.move(int(round(x)), int(round(y)))
                self._window.resize(int(round(width)), int(round(height)))
                ok = True
            except Exception:
                ok = False
        return {
            "ok": ok,
            "x": int(round(x)),
            "y": int(round(y)),
            "w": int(round(width)),
            "h": int(round(height)),
        }

    def focus_pet_window(self) -> bool:
        """Activate pet window so keyboard input in the speech bubble works immediately."""
        hwnd = self._resolve_hwnd()
        if sys.platform != "win32" or not hwnd:
            return False
        try:
            user32 = _get_win32_user32()
            if user32 is not None:
                return bool(user32.SetForegroundWindow(wintypes.HWND(hwnd)))
        except Exception:
            pass
        return False

    def ensure_topmost(self) -> bool:
        """Keep pet above Windows 11 Taskbar if Taskbar was clicked while Anna was stationary."""
        return ensure_topmost_above_taskbar(self._resolve_hwnd())

    def get_pet_prefs(self) -> dict[str, Any]:
        return load_pet_prefs()

    def save_pet_prefs(self, patch: dict[str, Any]) -> dict[str, Any]:
        return save_pet_prefs(patch if isinstance(patch, dict) else {})

    def pick_vmd_file(self) -> Optional[dict[str, Any]]:
        """Open a native file dialog (STA-marshalled on WinForms) for selecting a .vmd MMD motion file."""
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
                    file_types=("MMD Motion (*.vmd)", "All files (*.*)"),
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
                return {"canceled": True}
            fp = Path(paths[0])
            if not fp.is_file() or fp.suffix.lower() != ".vmd" or fp.stat().st_size > 16 * 1024 * 1024:
                return {"error": "invalid_vmd"}
            return {
                "filename": fp.name,
                "data_b64": base64.b64encode(fp.read_bytes()).decode("ascii"),
            }
        except Exception:
            return None

    def set_click_through(
        self,
        enabled: bool,
        *,
        notify_tray: bool = True,
        notify_ui: bool = False,
    ) -> bool:
        flag = bool(enabled)
        hwnd = self._resolve_hwnd()
        ok = _apply_win32_overlay_styles(hwnd, click_through=flag)
        with self._lock:
            if ok or sys.platform != "win32":
                self._click_through = flag
            cur = self._click_through
        if notify_ui and self._window is not None:
            win = self._window
            js_val = "true" if cur else "false"

            def _push_ui():
                try:
                    win.evaluate_js(
                        f"window.annaSetClickThroughState && window.annaSetClickThroughState({js_val})"
                    )
                except Exception:
                    pass

            threading.Thread(target=_push_ui, daemon=True).start()
        if notify_tray:
            self._notify_tray_click_through(cur)
        return cur

    def open_main_studio(self, route: str = "chat") -> bool:
        try:
            with socket.create_connection(("127.0.0.1", self._lock_port), timeout=0.6) as s:
                s.sendall(f"SHOW:{route}\n".encode("utf-8"))
            return True
        except OSError:
            return False

    def close_pet(self) -> None:
        if self._window is not None:
            try:
                self._window.destroy()
            except Exception:
                pass


class PetIpcServer:
    """Lightweight loopback TCP server so AnnaTrayHub can toggle click-through even while mouse-locked."""

    def __init__(
        self,
        bridge: PetOverlayBridge,
        port: int = PET_IPC_PORT,
        on_close: Optional[Callable[[], None]] = None,
    ) -> None:
        self._bridge = bridge
        self._port = port
        self._on_close = on_close
        self._stop_ev = threading.Event()
        self._sock: Optional[socket.socket] = None
        self._thread: Optional[threading.Thread] = None
        self.bound_port: Optional[int] = None

    def start(self) -> bool:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        else:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("127.0.0.1", self._port))
            sock.listen(4)
            sock.settimeout(0.5)
        except OSError:
            sock.close()
            return False
        self._sock = sock
        self.bound_port = int(sock.getsockname()[1])
        self._stop_ev.clear()
        self._thread = threading.Thread(target=self._serve, daemon=True)
        self._thread.start()
        return True

    def stop(self) -> None:
        self._stop_ev.set()
        sock = self._sock
        self._sock = None
        if sock is not None:
            try:
                sock.close()
            except OSError:
                pass
        t = self._thread
        if t is not None and t.is_alive():
            t.join(timeout=1.0)
        self._thread = None

    def _serve(self) -> None:
        while not self._stop_ev.is_set() and self._sock is not None:
            try:
                conn, _addr = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            try:
                raw = conn.recv(128).decode("utf-8", errors="ignore").strip()
                reply = self._handle_command(raw)
                if reply:
                    conn.sendall((reply + "\n").encode("utf-8"))
            except OSError:
                pass
            finally:
                try:
                    conn.close()
                except OSError:
                    pass

    def _handle_command(self, raw: str) -> str:
        cmd = raw.strip().upper()
        if cmd in ("CLICK_THROUGH:1", "CLICK_THROUGH:ON", "CLICK_THROUGH:TRUE"):
            cur = self._bridge.set_click_through(True, notify_tray=False, notify_ui=True)
            return f"CLICK_THROUGH={1 if cur else 0}"
        if cmd in ("CLICK_THROUGH:0", "CLICK_THROUGH:OFF", "CLICK_THROUGH:FALSE"):
            cur = self._bridge.set_click_through(False, notify_tray=False, notify_ui=True)
            return f"CLICK_THROUGH={1 if cur else 0}"
        if cmd == "CLICK_THROUGH:TOGGLE":
            cur = self._bridge.set_click_through(
                not self._bridge.is_click_through(), notify_tray=False, notify_ui=True
            )
            return f"CLICK_THROUGH={1 if cur else 0}"
        if cmd == "STATUS":
            return f"CLICK_THROUGH={1 if self._bridge.is_click_through() else 0}"
        if cmd == "CLOSE":
            if self._on_close is not None:
                self._on_close()
            else:
                self._bridge.close_pet()
            return "CLOSING"
        return "UNKNOWN"


def _acquire_pet_single_instance_mutex(port: int) -> tuple[bool, Optional[int]]:
    """Acquire a per-port Win32 Named Mutex so rapid CLOSE->reopen avoids TIME_WAIT bind failures."""
    if sys.platform != "win32":
        return (True, None)
    try:
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
        k32.CreateMutexW.restype = wintypes.HANDLE
        k32.CloseHandle.argtypes = [wintypes.HANDLE]
        k32.CloseHandle.restype = wintypes.BOOL
        name = f"Local\\AnnaDesktopPetOverlay_{int(port)}"
        ctypes.set_last_error(0)
        handle = k32.CreateMutexW(None, False, name)
        err = ctypes.get_last_error()
        if not handle:
            return (True, None)
        if err == 183:  # ERROR_ALREADY_EXISTS
            k32.CloseHandle(handle)
            return (False, None)
        return (True, int(handle))
    except Exception:
        return (True, None)


def _release_pet_single_instance_mutex(handle: Optional[int]) -> None:
    if sys.platform != "win32" or not handle:
        return
    try:
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CloseHandle.argtypes = [wintypes.HANDLE]
        k32.CloseHandle.restype = wintypes.BOOL
        k32.CloseHandle(wintypes.HANDLE(handle))
    except Exception:
        pass


def _wait_for_loopback_brain_ready(brain_url: str, timeout_sec: float = 6.0) -> bool:
    """Avoid launching WebView2 into an opaque white Edge error page if local Brain is still booting."""
    if not _is_loopback_uri(brain_url):
        return True
    try:
        parsed = urlparse(brain_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError:
        return True
    deadline = time.monotonic() + max(0.2, float(timeout_sec))
    while time.monotonic() < deadline:
        try:
            with socket.create_connection((host, port), timeout=0.25):
                return True
        except OSError:
            time.sleep(0.2)
    return False


def run_pet_overlay(
    brain_url: str = "http://127.0.0.1:8080",
    nonce: str = "",
    ipc_port: int = PET_IPC_PORT,
) -> int:
    import webview

    boot_nonce = nonce.strip()
    if not boot_nonce and NONCE_FILE.is_file():
        try:
            boot_nonce = NONCE_FILE.read_text(encoding="utf-8").strip()
        except OSError:
            pass

    title = "Anna Companion Overlay"
    acquired, mutex_handle = _acquire_pet_single_instance_mutex(ipc_port)
    if not acquired:
        # Another live Desktop Pet overlay already owns the single-instance mutex
        return 0

    bridge = PetOverlayBridge(window_title=title)
    ipc_server = PetIpcServer(bridge, port=ipc_port)
    ipc_started = False
    for _attempt in range(3):
        if ipc_server.start():
            ipc_started = True
            break
        time.sleep(0.15)
    if not ipc_started and sys.platform != "win32":
        _release_pet_single_instance_mutex(mutex_handle)
        return 0

    if not _wait_for_loopback_brain_ready(brain_url, timeout_sec=6.0):
        ipc_server.stop()
        _release_pet_single_instance_mutex(mutex_handle)
        return 1

    url = f"{brain_url.rstrip('/')}/studio/pet.html"
    if boot_nonce:
        url += f"?boot={boot_nonce}"

    if sys.platform == "win32":
        try:
            u = _get_win32_user32()
            if u is not None and hasattr(u, "SetProcessDPIAware"):
                u.SetProcessDPIAware()
        except Exception:
            pass

    prefs = load_pet_prefs()
    pet_size = int(prefs.get("size") or 210)
    css_w = max(216, int(round(pet_size * 0.86)) + 16)
    css_h = pet_size + 22
    work = get_desktop_work_area(0)
    scale = get_window_dpi_scale(0)
    phys_w = int(round(css_w * scale))
    phys_h = int(round(css_h * scale))
    ratio = float(prefs.get("anchor_x_ratio") or 0.82)
    init_x_phys = int(round(work["left"] + (work["right"] - work["left"] - phys_w) * ratio))
    init_x_phys = max(work["left"], min(work["right"] - phys_w, init_x_phys))
    init_y_phys = int(work["bottom"] - phys_h)
    init_x_logical = int(round(init_x_phys / scale))
    init_y_logical = int(round(init_y_phys / scale))

    # pywebview 6.2.1 EdgeChromium overrides DefaultBackgroundColor=Color.Transparent when transparent=True;
    # omit background_color so no opaque color is requested on WinForms/WebView2.
    # Use easy_drag=False so custom pointer drag drives dangling-leg physics & gravity drop cleanly.
    win = webview.create_window(
        title=title,
        url=url,
        js_api=bridge,
        x=init_x_logical,
        y=init_y_logical,
        width=css_w,
        height=css_h,
        frameless=True,
        transparent=True,
        on_top=True,
        easy_drag=False,
        shadow=False,
        resizable=False,
    )
    bridge.bind_window(win)

    def _on_before_show():
        hide_form_from_taskbar(win)

    def _on_shown():
        def _style_later():
            import time

            for _ in range(12):
                hwnd = _get_window_hwnd(win, title)
                if hwnd:
                    apply_win32_transparency(win, hwnd)
                    # Re-fetch live HWND in case ShowInTaskbar triggered WinForms RecreateHandle().
                    live_hwnd = _get_window_hwnd(win, title) or hwnd
                    if live_hwnd != hwnd:
                        bridge._cached_hwnd = 0
                    hwnd = live_hwnd
                    _apply_win32_overlay_styles(hwnd, click_through=bridge.is_click_through())
                    cur_work = get_desktop_work_area(hwnd)
                    cur_scale = get_window_dpi_scale(hwnd)
                    pw = int(round(css_w * cur_scale))
                    ph = int(round(css_h * cur_scale))
                    px = max(
                        cur_work["left"],
                        min(cur_work["right"] - pw, int(round(cur_work["left"] + (cur_work["right"] - cur_work["left"] - pw) * ratio))),
                    )
                    py = int(cur_work["bottom"] - ph)
                    set_window_bounds_win32(hwnd, px, py, pw, ph, activate=False)
                    return
                time.sleep(0.08)

        threading.Thread(target=_style_later, daemon=True).start()

    def _on_loaded():
        if bridge._perm_handler is None:
            bridge._perm_handler = attach_loopback_mic_permission_handler(win)
        hwnd = _get_window_hwnd(win, title)
        apply_win32_transparency(win, hwnd)
        live_hwnd = _get_window_hwnd(win, title)
        if live_hwnd and live_hwnd != hwnd:
            bridge._cached_hwnd = 0

    if hasattr(win.events, "before_show"):
        win.events.before_show += _on_before_show
    win.events.shown += _on_shown
    win.events.loaded += _on_loaded
    cur_wv = os.environ.get("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "").strip()
    if "--autoplay-policy=" not in cur_wv:
        os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = (
            f"{cur_wv} --autoplay-policy=no-user-gesture-required".strip()
        )
    PET_WEBVIEW_PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    try:
        webview.start(
            gui="edgechromium" if sys.platform == "win32" else None,
            private_mode=False,
            storage_path=str(PET_WEBVIEW_PROFILE_DIR),
        )
    finally:
        ipc_server.stop()
        _release_pet_single_instance_mutex(mutex_handle)
        bridge.notify_tray_closed()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Anna Desktop Pet Overlay")
    parser.add_argument("--brain-url", default=os.getenv("ANNA_BRAIN_URL", "http://127.0.0.1:8080"))
    parser.add_argument("--nonce", default=os.getenv("ANNA_DESKTOP_NONCE", ""))
    parser.add_argument("--ipc-port", type=int, default=PET_IPC_PORT)
    parser.add_argument("--smoke-check", action="store_true")
    args = parser.parse_args()

    if args.smoke_check:
        pet_html = ROOT_DIR / "desktop_ui" / "pet.html"
        print(f"PET_SMOKE_OK pet_html_exists={pet_html.is_file()}")
        return 0

    return run_pet_overlay(brain_url=args.brain_url, nonce=args.nonce, ipc_port=args.ipc_port)


if __name__ == "__main__":
    raise SystemExit(main())
