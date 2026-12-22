"""Unified Windows System Tray + Desktop App Hub for Anna Room Brain (:8080), TTS Worker (:8090) & Discord Voice.

Runs completely headless (via pythonw.exe) with zero CMD console windows, manages child
server processes safely, launches the unified pywebview Desktop Studio on double-click or Alt+Space,
handles single-instance activation pings, and toggles Windows Startup shortcut.
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import threading
import time
from typing import IO, Optional
import webbrowser

ROOT_DIR = Path(__file__).resolve().parent
TTS_DIR = ROOT_DIR / "tts_worker"
VENV_SCRIPTS = TTS_DIR / ".venv" / "Scripts"
PYTHON_EXE = VENV_SCRIPTS / "python.exe"
PYTHONW_EXE = VENV_SCRIPTS / "pythonw.exe"
LOG_DIR = ROOT_DIR / "data" / "logs"
PERSONA_PATH = ROOT_DIR / "brain" / "anna_persona.md"
DISCORD_APP = TTS_DIR / "discord_voice_app.py"

BRAIN_PORT = 8080
TTS_PORT = 8090
LOCK_PORT = 48089
MAX_LOG_BYTES = 2 * 1024 * 1024
PWA_URL = "https://n0miap.github.io/room-ecosystem/"
TUNER_URL = f"http://127.0.0.1:{TTS_PORT}/tuner"
STUDIO_URL = f"http://127.0.0.1:{BRAIN_PORT}/studio/"
CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0
STARTUP_SHORTCUT_NAME = "AnnaRoomBrain.lnk"


def get_startup_shortcut_path() -> Path:
    appdata = os.environ.get("APPDATA", "")
    return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / STARTUP_SHORTCUT_NAME


def is_autostart_enabled(shortcut_path: Optional[Path] = None) -> bool:
    p = shortcut_path or get_startup_shortcut_path()
    return p.is_file()


def set_autostart_enabled(enable: bool, shortcut_path: Optional[Path] = None) -> bool:
    """Create or remove the Windows Startup .lnk shortcut cleanly (minimized to tray)."""
    p = shortcut_path or get_startup_shortcut_path()
    if not enable:
        try:
            p.unlink(missing_ok=True)
            return True
        except OSError:
            return False

    if os.name != "nt":
        return False
    target = str(PYTHONW_EXE if PYTHONW_EXE.is_file() else PYTHON_EXE)
    script = str(Path(__file__).resolve())
    workdir = str(ROOT_DIR)
    p.parent.mkdir(parents=True, exist_ok=True)

    def _ps_quote(s: str) -> str:
        return "'" + s.replace("'", "''") + "'"

    ps_cmd = (
        f"$ws = New-Object -ComObject WScript.Shell; "
        f"$sc = $ws.CreateShortcut({_ps_quote(str(p))}); "
        f"$sc.TargetPath = {_ps_quote(target)}; "
        f"$sc.Arguments = {_ps_quote(chr(34) + script + chr(34) + ' --minimized')}; "
        f"$sc.WorkingDirectory = {_ps_quote(workdir)}; "
        f"$sc.WindowStyle = 7; "
        f"$sc.Description = 'Anna Room Brain Desktop & Tray Hub'; "
        f"$sc.Save()"
    )
    res = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_cmd],
        creationflags=CREATE_NO_WINDOW,
        capture_output=True,
        text=True,
    )
    return res.returncode == 0 and p.is_file()


def is_port_open(port: int, host: str = "127.0.0.1", timeout: float = 0.35) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def send_single_instance_command(command: str = "SHOW", port: int = LOCK_PORT) -> bool:
    """Send an activation command to an already-running AnnaTrayHub instance."""
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.6) as s:
            s.sendall((command.strip() + "\n").encode("utf-8"))
        return True
    except OSError:
        return False


def _rotate_log_if_large(path: Path, max_bytes: int = MAX_LOG_BYTES) -> None:
    try:
        if path.is_file() and path.stat().st_size > max_bytes:
            old = path.with_suffix(path.suffix + ".old")
            old.unlink(missing_ok=True)
            path.replace(old)
    except OSError:
        pass


def build_tray_icon_image(brain_up: bool, tts_up: bool):
    """Render a crisp 64x64 Anna hub badge with live status dot."""
    from PIL import Image, ImageDraw

    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.ellipse((4, 4, 60, 60), fill=(15, 23, 42, 255), outline=(56, 189, 248, 255), width=4)
    draw.polygon([(32, 16), (18, 46), (25, 46), (32, 30), (39, 46), (46, 46)], fill=(251, 113, 133, 255))
    draw.rectangle((25, 36, 39, 41), fill=(251, 113, 133, 255))
    if brain_up and tts_up:
        dot = (52, 211, 153, 255)
    elif brain_up or tts_up:
        dot = (251, 191, 36, 255)
    else:
        dot = (148, 163, 184, 255)
    draw.ellipse((42, 42, 61, 61), fill=(15, 23, 42, 255))
    draw.ellipse((45, 45, 58, 58), fill=dot)
    return img


def _stop_external_uvicorn_on_port(port: int, cmd_marker: str, timeout_sec: float = 4.0) -> bool:
    """Safely terminate an externally started loopback uvicorn process matching `cmd_marker` on `port`."""
    if os.name != "nt" or not cmd_marker or port <= 0:
        return False
    marker_escaped = re.escape(cmd_marker).replace("'", "''")
    ps_script = (
        f"$pids = @(Get-NetTCPConnection -LocalPort {int(port)} -State Listen -ErrorAction SilentlyContinue "
        f"| Where-Object {{ $_.LocalAddress -in @('127.0.0.1','::1','0.0.0.0','::') }} "
        f"| Select-Object -ExpandProperty OwningProcess -Unique); "
        f"foreach ($p in $pids) {{ "
        f"if (-not $p -or $p -eq {os.getpid()}) {{ continue }}; "
        f"$pr = Get-CimInstance Win32_Process -Filter \"ProcessId=$p\" -ErrorAction SilentlyContinue; "
        f"if ($pr -and $pr.Name -match '^(python|uvicorn)' -and $pr.CommandLine -match 'uvicorn' -and $pr.CommandLine -match '(?:^|[\\s\"\\x27=]){marker_escaped}(?:$|[\\s\"\\x27])') {{ "
        f"Write-Output $p }} }}"
    )
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script],
            creationflags=CREATE_NO_WINDOW,
            capture_output=True,
            text=True,
            timeout=8.0,
        )
    except Exception:
        return False
    if res.returncode != 0:
        return False
    pids: list[int] = []
    for line in res.stdout.splitlines():
        tok = line.strip()
        if tok.isdigit():
            pid = int(tok)
            if pid > 0 and pid != os.getpid():
                pids.append(pid)
    if not pids:
        return False
    for pid in pids:
        try:
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/T"],
                creationflags=CREATE_NO_WINDOW,
                capture_output=True,
                timeout=3.0,
            )
        except Exception:
            pass
    deadline = time.monotonic() + timeout_sec
    while time.monotonic() < deadline:
        if not is_port_open(port, timeout=0.15):
            return True
        time.sleep(0.15)
    for pid in pids:
        try:
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/T", "/F"],
                creationflags=CREATE_NO_WINDOW,
                capture_output=True,
                timeout=3.0,
            )
        except Exception:
            pass
    for _ in range(10):
        if not is_port_open(port, timeout=0.15):
            return True
        time.sleep(0.15)
    return not is_port_open(port, timeout=0.15)


class ManagedService:
    """Thread-safe subprocess supervisor for a single local uvicorn service."""

    def __init__(
        self,
        name: str,
        port: int,
        cmd: list[str],
        cwd: Path,
        log_path: Path,
        extra_env: Optional[dict[str, str]] = None,
        cmd_match_marker: str = "",
    ) -> None:
        self.name = name
        self.port = port
        self.cmd = cmd
        self.cwd = cwd
        self.log_path = log_path
        self.extra_env = dict(extra_env or {})
        self.cmd_match_marker = cmd_match_marker
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen] = None
        self._log_fh: Optional[IO[bytes]] = None

    def is_managed_running(self) -> bool:
        with self._lock:
            return self._proc is not None and self._proc.poll() is None

    def is_online(self) -> bool:
        return is_port_open(self.port)

    def start(self) -> bool:
        with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                return True
            if is_port_open(self.port):
                return True
            self.log_path.parent.mkdir(parents=True, exist_ok=True)
            _rotate_log_if_large(self.log_path)
            self._close_log_locked()
            fh = open(self.log_path, "ab", buffering=0)
            fh.write(f"\n=== [{time.strftime('%Y-%m-%d %H:%M:%S')}] Starting {self.name} (:{self.port}) ===\n".encode("utf-8"))
            env = dict(os.environ)
            env.update(self.extra_env)
            try:
                proc = subprocess.Popen(
                    self.cmd,
                    cwd=str(self.cwd),
                    stdout=fh,
                    stderr=subprocess.STDOUT,
                    stdin=subprocess.DEVNULL,
                    env=env,
                    creationflags=CREATE_NO_WINDOW,
                )
            except OSError:
                fh.close()
                return False
            self._proc = proc
            self._log_fh = fh
            return True

    def stop(self, timeout_sec: float = 4.0) -> None:
        with self._lock:
            proc = self._proc
            self._proc = None
        if proc is not None and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=timeout_sec)
            except subprocess.TimeoutExpired:
                try:
                    proc.kill()
                    proc.wait(timeout=2.0)
                except OSError:
                    pass
            except OSError:
                pass
        with self._lock:
            self._close_log_locked()

    def restart(self) -> bool:
        had_managed = self.is_managed_running()
        self.stop()
        if not had_managed and is_port_open(self.port, timeout=0.2) and self.cmd_match_marker:
            _stop_external_uvicorn_on_port(self.port, self.cmd_match_marker)
        for _ in range(15):
            if not is_port_open(self.port, timeout=0.15):
                break
            time.sleep(0.15)
        return self.start()

    def _close_log_locked(self) -> None:
        if self._log_fh is not None:
            try:
                self._log_fh.close()
            except OSError:
                pass
            self._log_fh = None


class AnnaTrayHub:
    def __init__(self, *, start_minimized: bool = False, no_gui: bool = False) -> None:
        from brain.app.config import load_env_file
        from desktop_app import AnnaDesktopWindowController, NONCE_FILE, generate_and_save_nonce

        load_env_file()
        self._nonce = generate_and_save_nonce()
        self._no_gui = no_gui
        self._start_minimized = start_minimized
        py = str(PYTHON_EXE if PYTHON_EXE.is_file() else sys.executable)
        self.brain = ManagedService(
            name="Room Brain",
            port=BRAIN_PORT,
            cmd=[py, "-m", "uvicorn", "brain.app.main:app", "--host", "127.0.0.1", "--port", str(BRAIN_PORT)],
            cwd=ROOT_DIR,
            log_path=LOG_DIR / "brain.log",
            extra_env={"ANNA_DESKTOP_NONCE": "", "ANNA_DESKTOP_NONCE_FILE": str(NONCE_FILE)},
            cmd_match_marker="brain.app.main:app",
        )
        self.tts = ManagedService(
            name="Anna TTS Worker",
            port=TTS_PORT,
            cmd=[py, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(TTS_PORT)],
            cwd=TTS_DIR,
            log_path=LOG_DIR / "tts.log",
            cmd_match_marker="server:app",
        )
        self._stop_ev = threading.Event()
        self._brain_up = False
        self._tts_up = False
        self._pet_up = False
        self._pet_ct = False
        self._pending_approvals = 0
        self._icon = None
        self._desktop = None
        if not no_gui:
            self._desktop = AnnaDesktopWindowController(
                brain_url=f"http://127.0.0.1:{BRAIN_PORT}",
                nonce=self._nonce,
                bearer_token=os.getenv("ROOM_BRAIN_TOKEN", "").strip(),
                start_hidden=start_minimized,
                on_autostart_get=is_autostart_enabled,
                on_autostart_set=set_autostart_enabled,
                on_approval_count=self._on_approval_count,
                on_pet_state_change=self._on_pet_state_change,
            )

    def _on_pet_state_change(self) -> None:
        if self._desktop is not None:
            self._pet_up = self._desktop.is_pet_running()
            self._pet_ct = self._desktop.is_pet_click_through()
        if self._icon is not None:
            try:
                self._icon.update_menu()
            except Exception:
                pass

    def _on_approval_count(self, count: int) -> None:
        if count != self._pending_approvals:
            self._pending_approvals = count
            if self._icon is not None:
                try:
                    self._icon.update_menu()
                except Exception:
                    pass

    def _open_studio(self, route: str = "chat") -> None:
        if self._desktop is not None:
            self._desktop.show(route=route, focus_chat=(route == "chat"))
        else:
            clean = str(route or "chat").strip().lower()
            target = f"{STUDIO_URL}#{clean}" if clean and clean != "chat" else STUDIO_URL
            webbrowser.open(target)

    def _open_path(self, path: Path) -> None:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            if path.is_dir() or path.is_file():
                os.startfile(str(path))
        except OSError:
            pass

    def _refresh_status(self) -> None:
        b_up = self.brain.is_online()
        t_up = self.tts.is_online()
        pet_up = bool(self._desktop and self._desktop.is_pet_running())
        pet_ct = bool(self._desktop and self._desktop.is_pet_click_through())
        srv_changed = (b_up != self._brain_up) or (t_up != self._tts_up)
        pet_changed = (pet_up != self._pet_up) or (pet_ct != self._pet_ct)
        self._brain_up = b_up
        self._tts_up = t_up
        self._pet_up = pet_up
        self._pet_ct = pet_ct
        if self._icon is not None and (srv_changed or pet_changed):
            if srv_changed:
                self._icon.icon = build_tray_icon_image(b_up, t_up)
                self._icon.title = f"Anna Hub | Brain: {'ON' if b_up else 'OFF'} | TTS: {'ON' if t_up else 'OFF'}"
            try:
                self._icon.update_menu()
            except Exception:
                pass

    def _monitor_loop(self) -> None:
        while not self._stop_ev.wait(4.0):
            self._refresh_status()

    def _ipc_loop(self, lock_sock: Optional[socket.socket]) -> None:
        if lock_sock is None:
            return
        lock_sock.settimeout(1.0)
        while not self._stop_ev.is_set():
            try:
                conn, _addr = lock_sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            try:
                raw = conn.recv(128).decode("utf-8", errors="ignore").strip()
            except OSError:
                raw = ""
            finally:
                try:
                    conn.close()
                except OSError:
                    pass
            if raw.startswith("SHOW:"):
                route = raw.split(":", 1)[1].strip() or "chat"
                self._open_studio(route)
            elif raw == "SHOW":
                self._open_studio("chat")
            elif raw == "TOGGLE_PET" and self._desktop is not None:
                self._desktop.set_pet_enabled(not self._desktop.is_pet_running())
                if self._icon is not None:
                    try:
                        self._icon.update_menu()
                    except Exception:
                        pass
            elif raw.startswith("PET_CLICK_THROUGH:") and self._desktop is not None:
                val = raw.split(":", 1)[1].strip().lower() in ("1", "true", "on")
                self._desktop.sync_pet_click_through_state(val)
            elif raw == "PET_CLOSED" and self._desktop is not None:
                self._desktop.notify_pet_exited()

    def _run_bg(self, fn) -> None:
        threading.Thread(target=fn, daemon=True).start()

    def _on_restart_brain(self, icon, item) -> None:
        def _job():
            self.brain.restart()
            time.sleep(1.0)
            self._refresh_status()
        self._run_bg(_job)

    def _on_restart_tts(self, icon, item) -> None:
        def _job():
            self.tts.restart()
            time.sleep(1.0)
            self._refresh_status()
        self._run_bg(_job)

    def _on_restart_all(self, icon, item) -> None:
        def _job():
            self.brain.restart()
            self.tts.restart()
            time.sleep(1.0)
            self._refresh_status()
        self._run_bg(_job)

    def _on_toggle_autostart(self, icon, item) -> None:
        cur = is_autostart_enabled()
        set_autostart_enabled(not cur)
        try:
            icon.update_menu()
        except Exception:
            pass

    def _on_toggle_pet(self, icon, item) -> None:
        if self._desktop is None:
            return
        target = not self._desktop.is_pet_running()

        def _job():
            self._desktop.set_pet_enabled(target)
            try:
                icon.update_menu()
            except Exception:
                pass

        self._run_bg(_job)

    def _on_toggle_pet_click_through(self, icon, item) -> None:
        if self._desktop is None or not self._desktop.is_pet_running():
            return

        def _job():
            if self._desktop.is_pet_running():
                self._desktop.set_pet_click_through(not self._desktop.is_pet_click_through())
                try:
                    icon.update_menu()
                except Exception:
                    pass

        self._run_bg(_job)

    def _on_quit(self, icon, item) -> None:
        self._stop_ev.set()
        if self._desktop is not None:
            self._desktop.request_quit()
        self.brain.stop()
        self.tts.stop()
        try:
            icon.stop()
        except Exception:
            pass

    def _wait_for_brain_briefly(self, timeout_sec: float = 8.0) -> None:
        deadline = time.monotonic() + timeout_sec
        while time.monotonic() < deadline and not self._stop_ev.is_set():
            if is_port_open(BRAIN_PORT, timeout=0.25):
                return
            time.sleep(0.25)

    def run(self, lock_sock: Optional[socket.socket] = None) -> None:
        import pystray

        LOG_DIR.mkdir(parents=True, exist_ok=True)
        self._run_bg(self.tts.start)
        self._run_bg(self.brain.start)
        self._wait_for_brain_briefly(timeout_sec=6.0)
        self._brain_up = self.brain.is_online()
        self._tts_up = self.tts.is_online()

        menu = pystray.Menu(
            pystray.MenuItem(lambda _: f"Brain (:8080): {'ĐANG CHẠY' if self._brain_up else 'ĐÃ TẮT'}", None, enabled=False),
            pystray.MenuItem(lambda _: f"TTS (:8090): {'ĐANG CHẠY' if self._tts_up else 'ĐÃ TẮT'}", None, enabled=False),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Mở Anna Studio", lambda i, it: self._open_studio("chat"), default=True),
            pystray.MenuItem("Mở Discord Voice", lambda i, it: self._open_studio("discord")),
            pystray.MenuItem("Voice Tuner (/tuner)", lambda i, it: self._open_studio("tuner")),
            pystray.MenuItem(
                lambda _: f"Duyệt lệnh PC ({self._pending_approvals})" if self._pending_approvals else "Duyệt lệnh PC",
                lambda i, it: self._open_studio("control"),
            ),
            pystray.MenuItem(
                "Desktop Pet Overlay",
                self._on_toggle_pet,
                checked=lambda _: bool(self._desktop and self._desktop.is_pet_running()),
            ),
            pystray.MenuItem(
                "Xuyên chuột Desktop Pet",
                self._on_toggle_pet_click_through,
                checked=lambda _: bool(self._desktop and self._desktop.is_pet_click_through()),
                enabled=lambda _: bool(self._desktop and self._desktop.is_pet_running()),
            ),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Khởi động lại Brain (:8080)", self._on_restart_brain),
            pystray.MenuItem("Khởi động lại TTS (:8090)", self._on_restart_tts),
            pystray.MenuItem("Khởi động lại cả 2", self._on_restart_all),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Tự bật cùng Windows", self._on_toggle_autostart, checked=lambda _: is_autostart_enabled()),
            pystray.MenuItem("Xem log", lambda i, it: self._open_path(LOG_DIR)),
            pystray.MenuItem("Thoát hẳn", self._on_quit),
        )

        self._icon = pystray.Icon(
            "anna_room_brain",
            build_tray_icon_image(self._brain_up, self._tts_up),
            f"Anna Hub | Brain: {'ON' if self._brain_up else 'OFF'} | TTS: {'ON' if self._tts_up else 'OFF'}",
            menu,
        )
        threading.Thread(target=self._monitor_loop, daemon=True).start()
        if lock_sock is not None:
            threading.Thread(target=self._ipc_loop, args=(lock_sock,), daemon=True).start()

        try:
            if self._desktop is not None:
                self._icon.run_detached()
                self._desktop.start_blocking()
            else:
                self._icon.run()
        finally:
            self._stop_ev.set()
            try:
                self._icon.stop()
            except Exception:
                pass
            self.brain.stop()
            self.tts.stop()


def acquire_single_instance(port: int = LOCK_PORT) -> Optional[socket.socket]:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        sock.bind(("127.0.0.1", port))
        sock.listen(4)
        return sock
    except OSError:
        sock.close()
        return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Anna Room Brain Desktop & Windows Tray Hub")
    parser.add_argument("--smoke-check", action="store_true", help="Verify deps, icon rendering & paths without launching GUI")
    parser.add_argument("--enable-autostart", action="store_true", help="Install Windows Startup shortcut and exit")
    parser.add_argument("--disable-autostart", action="store_true", help="Remove Windows Startup shortcut and exit")
    parser.add_argument("--minimized", action="store_true", help="Start minimized to system tray")
    parser.add_argument("--no-gui", action="store_true", help="Run tray + servers without pywebview desktop window")
    args = parser.parse_args()

    if args.enable_autostart:
        ok = set_autostart_enabled(True)
        print(f"AUTOSTART_ENABLE={'OK' if ok else 'FAIL'} path={get_startup_shortcut_path()}")
        return 0 if ok else 1
    if args.disable_autostart:
        ok = set_autostart_enabled(False)
        print(f"AUTOSTART_DISABLE={'OK' if ok else 'FAIL'}")
        return 0 if ok else 1
    if args.smoke_check:
        img = build_tray_icon_image(True, True)
        studio_ok = (ROOT_DIR / "desktop_ui" / "index.html").is_file()
        print(
            f"TRAY_SMOKE_OK size={img.size} brain_open={is_port_open(BRAIN_PORT)} "
            f"tts_open={is_port_open(TTS_PORT)} autostart={is_autostart_enabled()} "
            f"persona_exists={PERSONA_PATH.is_file()} studio_exists={studio_ok}"
        )
        return 0

    lock_sock = acquire_single_instance()
    if lock_sock is None:
        send_single_instance_command("SHOW")
        return 0
    try:
        from desktop_app import load_local_desktop_settings

        start_min = bool(args.minimized or load_local_desktop_settings().get("start_minimized", False))
        hub = AnnaTrayHub(start_minimized=start_min, no_gui=args.no_gui)
        hub.run(lock_sock=lock_sock)
    finally:
        try:
            lock_sock.close()
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
