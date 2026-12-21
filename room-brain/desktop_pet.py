"""Optional Phase 4 transparent click-through Desktop Pet overlay window (2D Sprite + click-to-talk bubble).

Off by default (0 CPU/RAM when unused). Launched on demand from Anna Tray / Desktop Settings.
"""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import os
from pathlib import Path
import socket
import sys
import threading
from typing import Callable, Optional

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "data"
NONCE_FILE = DATA_DIR / ".desktop_nonce"
LOCK_PORT = 48089
PET_IPC_PORT = 48090

_WIN32_STYLE_LOCK = threading.Lock()
_LAYERED_ADDED_HWNDS: set[int] = set()
_USER32_DLL = None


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
        _USER32_DLL = u
    return _USER32_DLL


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
    """Apply WS_EX_TOOLWINDOW | WS_EX_TOPMOST (+ WS_EX_LAYERED | WS_EX_TRANSPARENT when click_through=True)."""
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
    """Tiny JS API bridge exposed to desktop_ui/pet.html."""

    def __init__(self, window_title: str, lock_port: int = LOCK_PORT) -> None:
        self._title = window_title
        self._lock_port = lock_port
        self._window = None
        self._click_through = False
        self._lock = threading.Lock()

    def bind_window(self, window) -> None:
        self._window = window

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

    def set_click_through(
        self,
        enabled: bool,
        *,
        notify_tray: bool = True,
        notify_ui: bool = False,
    ) -> bool:
        flag = bool(enabled)
        hwnd = _get_window_hwnd(self._window, self._title)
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
    url = f"{brain_url.rstrip('/')}/studio/pet.html"
    if boot_nonce:
        url += f"?boot={boot_nonce}"

    bridge = PetOverlayBridge(window_title=title)
    # pywebview 6.2.1 EdgeChromium overrides DefaultBackgroundColor=Color.Transparent when transparent=True;
    # omit background_color so no opaque color is requested on WinForms/WebView2.
    # Use easy_drag=False so ONLY .pywebview-drag-region (#spriteStage) drags the window (buttons/chat stay clickable).
    win = webview.create_window(
        title=title,
        url=url,
        js_api=bridge,
        width=320,
        height=390,
        frameless=True,
        transparent=True,
        on_top=True,
        easy_drag=False,
        shadow=False,
        resizable=False,
    )
    bridge.bind_window(win)
    ipc_server = PetIpcServer(bridge, port=ipc_port)
    ipc_server.start()

    def _on_shown():
        def _style_later():
            import time

            time.sleep(0.25)
            hwnd = _get_window_hwnd(win, title)
            _apply_win32_overlay_styles(hwnd, click_through=bridge.is_click_through())

        threading.Thread(target=_style_later, daemon=True).start()

    win.events.shown += _on_shown
    cur_wv = os.environ.get("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "").strip()
    if "--autoplay-policy=" not in cur_wv:
        os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = (
            f"{cur_wv} --autoplay-policy=no-user-gesture-required".strip()
        )
    try:
        webview.start(gui="edgechromium" if sys.platform == "win32" else None, private_mode=False)
    finally:
        ipc_server.stop()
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
