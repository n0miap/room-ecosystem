"""Anna Discord Voice Studio — Dark-mode desktop app (PTT + Live Streaming RVC + Passthrough + Soundboard + TTS)."""

from __future__ import annotations

import argparse
from pathlib import Path
import subprocess
import sys
import threading
import time
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
from typing import Any, Optional

import httpx

TTS_DIR = Path(__file__).resolve().parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

from discord_audio_engine import (  # noqa: E402
    DEFAULT_SERVER_URL,
    DiscordAppConfig,
    DiscordVoiceEngine,
    SoundboardStore,
    compute_live_window_params,
    load_discord_config,
    save_discord_config,
)

# Catppuccin / Discord-inspired dark palette
BG = "#0f111a"
CARD = "#181b28"
CARD_ALT = "#202436"
BORDER = "#2a3048"
FG = "#e8ecf4"
MUTED = "#8c96b0"
ACCENT = "#ff4d79"
CYAN = "#38bdf8"
GREEN = "#22c55e"
PURPLE = "#a855f7"
AMBER = "#f59e0b"
RED = "#ef4444"

INSTALL_VBCABLE_PS1 = TTS_DIR / "install_vbcable.ps1"


def _normalize_pynput_key(key: Any) -> str:
    """Convert a pynput Key / KeyCode into a canonical lowercase name like 'f7', 'ctrl', '1'."""
    name = getattr(key, "name", None)
    if name:
        n = str(name).lower()
        if n in ("ctrl_l", "ctrl_r"):
            return "ctrl"
        if n in ("alt_l", "alt_r", "alt_gr"):
            return "alt"
        if n in ("shift_l", "shift_r"):
            return "shift"
        return n
    ch = getattr(key, "char", None)
    if ch:
        return str(ch).lower()
    vk = getattr(key, "vk", None)
    if vk is not None and 48 <= int(vk) <= 57:
        return chr(int(vk))
    return ""


class ServerSupervisor:
    """Auto-starts local uvicorn :8090 if not already running and tears it down cleanly on exit."""

    def __init__(self, server_url: str = DEFAULT_SERVER_URL) -> None:
        self.server_url = server_url.rstrip("/")
        self._proc: Optional[subprocess.Popen[Any]] = None
        self._lock = threading.Lock()
        self._stopped = False

    def is_healthy(self, timeout: float = 0.8) -> bool:
        try:
            r = httpx.get(f"{self.server_url}/health", timeout=timeout)
            return r.status_code == 200
        except Exception:
            return False

    def fetch_health(self, timeout: float = 2.0) -> Optional[dict[str, Any]]:
        try:
            r = httpx.get(f"{self.server_url}/health", timeout=timeout)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        return None

    def ensure_running(self, on_status) -> None:
        with self._lock:
            if self._stopped:
                return
        if self.is_healthy():
            on_status("Đã kết nối TTS/RVC server (:8090).")
            return
        if not (self.server_url.startswith("http://127.0.0.1:") or self.server_url.startswith("http://localhost:")):
            on_status(f"⚠ Không kết nối được {self.server_url}")
            return
        uvicorn_exe = TTS_DIR / ".venv" / "Scripts" / "uvicorn.exe"
        port = self.server_url.rsplit(":", 1)[-1].split("/")[0]
        if not port.isdigit():
            port = "8090"
        cmd = (
            [str(uvicorn_exe), "server:app", "--host", "127.0.0.1", "--port", port]
            if uvicorn_exe.is_file()
            else [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", port]
        )
        on_status("Đang tự khởi động TTS/RVC server (:8090)...")
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        with self._lock:
            if self._stopped:
                return
            proc = subprocess.Popen(
                cmd,
                cwd=str(TTS_DIR),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=creationflags,
            )
            self._proc = proc
        for _ in range(45):
            with self._lock:
                if self._stopped:
                    break
            if self.is_healthy(timeout=0.5):
                on_status("Đã khởi động & kết nối server (:8090)!")
                return
            if proc.poll() is not None:
                on_status("⚠ Server :8090 thoát sớm — kiểm tra port hoặc venv.")
                return
            time.sleep(0.5)
        with self._lock:
            if self._stopped and proc.poll() is None:
                try:
                    proc.terminate()
                except Exception:
                    pass
                return
        on_status("⚠ Chờ server :8090 lâu hơn dự kiến (vẫn đang nạp).")

    def stop(self) -> None:
        with self._lock:
            self._stopped = True
            proc = self._proc
            self._proc = None
        if proc is None:
            return
        try:
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


class AnnaDiscordStudioApp:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("Anna Discord Voice Studio")
        self.root.geometry("920x700")
        self.root.minsize(780, 580)
        self.root.configure(bg=BG)

        self.cfg: DiscordAppConfig = load_discord_config()
        self.soundboard = SoundboardStore()
        self.supervisor = ServerSupervisor(self.cfg.server_url)
        self.status_var = tk.StringVar(value="Đang khởi tạo thiết bị âm thanh...")
        self.server_var = tk.StringVar(value="Server: đang kiểm tra...")
        self.latency_var = tk.StringVar(value="Latency: --")
        self.mini_mode = False
        self._normal_geom = "920x700"
        self._rebind_target: Optional[str] = None
        self._ctrl_down = False
        self._ptt_key_held = False
        self._held_keys: set[str] = set()
        self._available_models: list[dict[str, Any]] = []
        self._listener = None

        self.engine = DiscordVoiceEngine(
            config=self.cfg,
            soundboard=self.soundboard,
            on_status=lambda msg: self.root.after(0, lambda m=msg: self.status_var.set(m)),
            on_soundboard_change=lambda: self.root.after(0, self._render_soundboard_grid),
        )

        self._setup_styles()
        self._build_ui()
        self._refresh_devices_ui()
        self._render_soundboard_grid()
        self._render_tts_history()
        self._start_hotkeys()

        # Start audio streams + server bootstrap asynchronously
        threading.Thread(target=self._bootstrap_async, daemon=True).start()
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)
        self._tick_ui()

    def _setup_styles(self) -> None:
        style = ttk.Style(self.root)
        try:
            style.theme_use("clam")
        except tk.TclError:
            pass
        style.configure(".", background=BG, foreground=FG, fieldbackground=CARD_ALT, font=("Segoe UI", 9))
        style.configure("TFrame", background=BG)
        style.configure("Card.TFrame", background=CARD)
        style.configure("TLabel", background=BG, foreground=FG)
        style.configure("Card.TLabel", background=CARD, foreground=FG)
        style.configure("Muted.TLabel", background=CARD, foreground=MUTED, font=("Segoe UI", 8))
        style.configure("TCheckbutton", background=CARD, foreground=FG, focuscolor=CARD)
        style.map("TCheckbutton", background=[("active", CARD)], foreground=[("active", FG)])
        style.configure("TRadiobutton", background=CARD, foreground=FG, focuscolor=CARD)
        style.map("TRadiobutton", background=[("active", CARD)])
        style.configure("TCombobox", fieldbackground=CARD_ALT, background=CARD_ALT, foreground=FG, arrowcolor=FG)
        style.map(
            "TCombobox",
            fieldbackground=[("readonly", CARD_ALT)],
            selectbackground=[("readonly", CARD_ALT)],
            selectforeground=[("readonly", FG)],
        )
        style.configure("TNotebook", background=BG, borderwidth=0)
        style.configure("TNotebook.Tab", background=CARD_ALT, foreground=MUTED, padding=(14, 7), font=("Segoe UI", 9, "bold"))
        style.map(
            "TNotebook.Tab",
            background=[("selected", ACCENT), ("active", BORDER)],
            foreground=[("selected", "#ffffff"), ("active", FG)],
        )
        style.configure("Horizontal.TScale", background=CARD, troughcolor=CARD_ALT)

    def _btn(self, parent, text: str, command, bg: str = CARD_ALT, fg: str = FG, font_size: int = 9, padx: int = 10, pady: int = 6):
        return tk.Button(
            parent,
            text=text,
            command=command,
            bg=bg,
            fg=fg,
            activebackground=bg,
            activeforeground="#ffffff",
            relief="flat",
            bd=0,
            cursor="hand2",
            font=("Segoe UI", font_size, "bold"),
            padx=padx,
            pady=pady,
        )

    def _build_ui(self) -> None:
        # VB-Cable warning banner (hidden when installed)
        self.vbcable_banner = tk.Frame(self.root, bg="#3b1d1e", padx=12, pady=8, highlightbackground=AMBER, highlightthickness=1)
        tk.Label(
            self.vbcable_banner,
            text="⚠ Chưa phát hiện VB-Cable! Cài 1 click → Chọn 'CABLE Output' làm Input Device trong Discord → Bấm 'Làm mới thiết bị'.",
            bg="#3b1d1e",
            fg="#fde68a",
            font=("Segoe UI", 9, "bold"),
            anchor="w",
        ).pack(side="left", fill="x", expand=True)
        self._btn(self.vbcable_banner, "Cài VB-Cable (1 click)", self._launch_vbcable_installer, bg=AMBER, fg="#111827", pady=4).pack(side="right", padx=(8, 0))
        self._btn(self.vbcable_banner, "Làm mới", self._refresh_devices_and_restart, bg=CARD_ALT, fg=FG, pady=4).pack(side="right", padx=(6, 0))

        # Persistent top control bar
        self.top_bar = tk.Frame(self.root, bg=CARD, padx=12, pady=10, highlightbackground=BORDER, highlightthickness=1)
        self.top_bar.pack(fill="x", padx=10, pady=(10, 6))

        row1 = tk.Frame(self.top_bar, bg=CARD)
        row1.pack(fill="x")
        self.mode_pill = tk.Label(
            row1,
            text="GIỌNG THẬT (THÔNG)",
            bg=GREEN,
            fg="#052e16",
            font=("Segoe UI", 9, "bold"),
            padx=12,
            pady=5,
        )
        self.mode_pill.pack(side="left")

        self.vu_canvas = tk.Canvas(row1, height=22, width=210, bg=CARD_ALT, highlightthickness=1, highlightbackground=BORDER)
        self.vu_canvas.pack(side="left", padx=10, fill="x", expand=True)

        self.mini_btn = self._btn(row1, "📌 Mini", self._toggle_mini_mode, bg=CARD_ALT, fg=CYAN, pady=4)
        self.mini_btn.pack(side="right")

        row2 = tk.Frame(self.top_bar, bg=CARD)
        row2.pack(fill="x", pady=(8, 0))
        self.ptt_btn = self._btn(row2, f"[{self.cfg.hotkey_ptt.upper()}] Giữ nói Anna", lambda: None, bg=ACCENT, fg="#ffffff")
        self.ptt_btn.pack(side="left", padx=(0, 6))
        self.ptt_btn.bind("<ButtonPress-1>", lambda _e: self.engine.start_ptt())
        self.ptt_btn.bind("<ButtonRelease-1>", lambda _e: self.engine.stop_ptt_and_send())

        self.live_btn = self._btn(row2, f"[{self.cfg.hotkey_live.upper()}] Live Anna: TẮT", self._on_toggle_live, bg=CARD_ALT, fg=FG)
        self.live_btn.pack(side="left", padx=(0, 6))

        self.mon_btn = self._btn(row2, f"[{self.cfg.hotkey_monitor.upper()}] Monitor: {'BẬT' if self.cfg.monitor_enabled else 'TẮT'}", self._on_toggle_monitor, bg=CYAN if self.cfg.monitor_enabled else CARD_ALT, fg="#082f49" if self.cfg.monitor_enabled else FG)
        self.mon_btn.pack(side="left", padx=(0, 6))

        self.panic_btn = self._btn(row2, f"[{self.cfg.hotkey_panic.upper()}] Stop", self.engine.panic_stop, bg=RED, fg="#ffffff")
        self.panic_btn.pack(side="left")

        # Main notebook (hidden in Mini mode)
        self.notebook = ttk.Notebook(self.root)
        self.notebook.pack(fill="both", expand=True, padx=10, pady=(2, 6))

        self.tab_mixer = ttk.Frame(self.notebook)
        self.tab_sb = ttk.Frame(self.notebook)
        self.tab_tts = ttk.Frame(self.notebook)
        self.notebook.add(self.tab_mixer, text="🎛 Voice & Mixer")
        self.notebook.add(self.tab_sb, text="⚡ Soundboard (0ms)")
        self.notebook.add(self.tab_tts, text="💬 TTS Gõ chữ & Lịch sử")

        self._build_tab_mixer()
        self._build_tab_soundboard()
        self._build_tab_tts()

        # Footer status bar
        self.footer = tk.Frame(self.root, bg=CARD, padx=12, pady=5, highlightbackground=BORDER, highlightthickness=1)
        self.footer.pack(fill="x", side="bottom")
        tk.Label(self.footer, textvariable=self.status_var, bg=CARD, fg=FG, font=("Segoe UI", 8), anchor="w").pack(side="left", fill="x", expand=True)
        tk.Label(self.footer, textvariable=self.latency_var, bg=CARD, fg=CYAN, font=("Segoe UI", 8, "bold")).pack(side="right", padx=(10, 0))
        tk.Label(self.footer, textvariable=self.server_var, bg=CARD, fg=MUTED, font=("Segoe UI", 8)).pack(side="right")

    # ------------------------------------------------------------------
    # Tab 1: Voice & Mixer
    # ------------------------------------------------------------------

    def _build_tab_mixer(self) -> None:
        container = tk.Frame(self.tab_mixer, bg=BG)
        container.pack(fill="both", expand=True, padx=4, pady=6)
        container.columnconfigure(0, weight=1)
        container.columnconfigure(1, weight=1)

        # Card A: Audio Devices & Volume
        dev_card = tk.Frame(container, bg=CARD, padx=12, pady=10, highlightbackground=BORDER, highlightthickness=1)
        dev_card.grid(row=0, column=0, sticky="nsew", padx=(0, 6), pady=(0, 8))
        tk.Label(dev_card, text="Thiết bị âm thanh & Âm lượng", bg=CARD, fg=CYAN, font=("Segoe UI", 10, "bold")).pack(anchor="w", pady=(0, 6))

        self.mic_var = tk.StringVar(value=self.cfg.mic_in_name)
        self.disc_var = tk.StringVar(value=self.cfg.discord_out_name)
        self.mon_var = tk.StringVar(value=self.cfg.monitor_out_name)

        for lbl, var in (("Mic vào:", self.mic_var), ("Xuất Discord (CABLE Input):", self.disc_var), ("Tai nghe Monitor:", self.mon_var)):
            tk.Label(dev_card, text=lbl, bg=CARD, fg=MUTED, font=("Segoe UI", 8)).pack(anchor="w", pady=(4, 1))
            cb = ttk.Combobox(dev_card, textvariable=var, state="readonly")
            cb.pack(fill="x")
            cb.bind("<<ComboboxSelected>>", lambda _e: self._apply_device_selection())
            if var is self.mic_var:
                self.mic_cb = cb
            elif var is self.disc_var:
                self.disc_cb = cb
            else:
                self.mon_cb = cb

        vol_row = tk.Frame(dev_card, bg=CARD)
        vol_row.pack(fill="x", pady=(8, 0))
        self.disc_vol_var = tk.DoubleVar(value=self.cfg.discord_volume)
        self.disc_vol_lbl = tk.Label(vol_row, text=f"Âm lượng Discord: {int(self.cfg.discord_volume * 100)}%", bg=CARD, fg=FG, font=("Segoe UI", 8))
        self.disc_vol_lbl.pack(anchor="w")
        ttk.Scale(vol_row, from_=0.0, to=2.0, variable=self.disc_vol_var, command=self._on_disc_vol).pack(fill="x")

        mon_row = tk.Frame(dev_card, bg=CARD)
        mon_row.pack(fill="x", pady=(8, 0))
        self.mon_en_var = tk.BooleanVar(value=self.cfg.monitor_enabled)
        ttk.Checkbutton(mon_row, text="Tự nghe lại giọng Anna (Monitor)", variable=self.mon_en_var, command=self._on_cfg_toggle).pack(side="left")
        self._btn(mon_row, "Test loa", self.engine.test_monitor_tone, bg=CARD_ALT, fg=CYAN, font_size=8, pady=3).pack(side="right")

        self.mon_vol_var = tk.DoubleVar(value=self.cfg.monitor_volume)
        self.mon_vol_lbl = tk.Label(dev_card, text=f"Âm lượng Monitor: {int(self.cfg.monitor_volume * 100)}%", bg=CARD, fg=FG, font=("Segoe UI", 8))
        self.mon_vol_lbl.pack(anchor="w", pady=(4, 0))
        ttk.Scale(dev_card, from_=0.0, to=1.5, variable=self.mon_vol_var, command=self._on_mon_vol).pack(fill="x")

        self._btn(dev_card, "↻ Làm mới danh sách thiết bị", self._refresh_devices_and_restart, bg=CARD_ALT, fg=FG, font_size=8, pady=4).pack(fill="x", pady=(10, 0))

        # Card B: Hotkeys & DSP Guards
        hk_card = tk.Frame(container, bg=CARD, padx=12, pady=10, highlightbackground=BORDER, highlightthickness=1)
        hk_card.grid(row=1, column=0, sticky="nsew", padx=(0, 6))
        tk.Label(hk_card, text="Phím tắt toàn cục & Lọc âm", bg=CARD, fg=AMBER, font=("Segoe UI", 10, "bold")).pack(anchor="w", pady=(0, 6))

        self.hk_btns: dict[str, tk.Button] = {}
        hk_grid = tk.Frame(hk_card, bg=CARD)
        hk_grid.pack(fill="x")
        for idx, (field_key, label) in enumerate(
            [
                ("hotkey_ptt", "Giữ nói PTT Anna"),
                ("hotkey_live", "Đổi Giọng thật ↔ Live"),
                ("hotkey_monitor", "Bật/Tắt Monitor tai nghe"),
                ("hotkey_panic", "Panic Stop"),
            ]
        ):
            r, c = divmod(idx, 2)
            cell = tk.Frame(hk_grid, bg=CARD)
            cell.grid(row=r, column=c, sticky="ew", padx=3, pady=3)
            hk_grid.columnconfigure(c, weight=1)
            tk.Label(cell, text=label, bg=CARD, fg=MUTED, font=("Segoe UI", 8)).pack(anchor="w")
            b = self._btn(
                cell,
                getattr(self.cfg, field_key).upper(),
                lambda fk=field_key: self._begin_rebind(fk),
                bg=CARD_ALT,
                fg=CYAN,
                font_size=8,
                pady=4,
            )
            b.pack(fill="x")
            self.hk_btns[field_key] = b

        self.agl_var = tk.BooleanVar(value=self.cfg.auto_gain_limiter)
        self.denoise_var = tk.BooleanVar(value=self.cfg.ptt_denoise)
        ttk.Checkbutton(hk_card, text="Auto-Gain + Limiter chống vỡ tiếng khi hét", variable=self.agl_var, command=self._on_cfg_toggle).pack(anchor="w", pady=(8, 2))
        ttk.Checkbutton(hk_card, text="Lọc quạt / nhiễu nền cho PTT (afftdn)", variable=self.denoise_var, command=self._on_cfg_toggle).pack(anchor="w")

        # Card C: Hot RVC Tuning (Right column)
        rvc_card = tk.Frame(container, bg=CARD, padx=12, pady=10, highlightbackground=BORDER, highlightthickness=1)
        rvc_card.grid(row=0, column=1, rowspan=2, sticky="nsew", padx=(6, 0))
        tk.Label(rvc_card, text="Chỉnh nóng RVC Anna", bg=CARD, fg=ACCENT, font=("Segoe UI", 10, "bold")).pack(anchor="w", pady=(0, 6))

        top_sel = tk.Frame(rvc_card, bg=CARD)
        top_sel.pack(fill="x")
        top_sel.columnconfigure(0, weight=2)
        top_sel.columnconfigure(1, weight=1)
        tk.Label(top_sel, text="Model RVC", bg=CARD, fg=MUTED, font=("Segoe UI", 8)).grid(row=0, column=0, sticky="w")
        tk.Label(top_sel, text="Epoch", bg=CARD, fg=MUTED, font=("Segoe UI", 8)).grid(row=0, column=1, sticky="w", padx=(6, 0))
        self.model_var = tk.StringVar(value=self.cfg.model_name)
        self.model_cb = ttk.Combobox(top_sel, textvariable=self.model_var, values=["anna_yanami_v2_cv", "anna_yanami_v2_spinv2"], state="readonly")
        self.model_cb.grid(row=1, column=0, sticky="ew")
        self.model_cb.bind("<<ComboboxSelected>>", lambda _e: self._on_model_change())
        self.epoch_var = tk.StringVar(value=str(self.cfg.epoch))
        self.epoch_cb = ttk.Combobox(top_sel, textvariable=self.epoch_var, values=["200", "250", "300", "350", "400"], state="readonly")
        self.epoch_cb.grid(row=1, column=1, sticky="ew", padx=(6, 0))
        self.epoch_cb.bind("<<ComboboxSelected>>", lambda _e: self._on_tune_change())

        mid_sel = tk.Frame(rvc_card, bg=CARD)
        mid_sel.pack(fill="x", pady=(6, 6))
        mid_sel.columnconfigure(0, weight=1)
        mid_sel.columnconfigure(1, weight=1)
        tk.Label(mid_sel, text="F0 (auto=rmvpe chuẩn · fcpe nhanh)", bg=CARD, fg=MUTED, font=("Segoe UI", 8)).grid(row=0, column=0, sticky="w")
        tk.Label(mid_sel, text="EQ hậu kỳ (PTT)", bg=CARD, fg=MUTED, font=("Segoe UI", 8)).grid(row=0, column=1, sticky="w", padx=(6, 0))
        self.f0_var = tk.StringVar(value=self.cfg.f0_method)
        f0_cb = ttk.Combobox(mid_sel, textvariable=self.f0_var, values=["auto", "fcpe", "rmvpe"], state="readonly")
        f0_cb.grid(row=1, column=0, sticky="ew")
        f0_cb.bind("<<ComboboxSelected>>", lambda _e: self._on_tune_change())
        self.eq_var = tk.StringVar(value=self.cfg.eq_preset)
        eq_cb = ttk.Combobox(mid_sel, textvariable=self.eq_var, values=["clear", "balanced", "warm", "raw"], state="readonly")
        eq_cb.grid(row=1, column=1, sticky="ew", padx=(6, 0))
        eq_cb.bind("<<ComboboxSelected>>", lambda _e: self._on_tune_change())

        preset_row = tk.Frame(rvc_card, bg=CARD)
        preset_row.pack(fill="x", pady=(2, 6))
        self._btn(preset_row, "Nam → Anna (+12)", lambda: self._quick_pitch(12, 0.35), bg="#312e81", fg="#e0e7ff", font_size=8, pady=4).pack(side="left", fill="x", expand=True, padx=(0, 3))
        self._btn(preset_row, "Nữ / TTS (+2)", lambda: self._quick_pitch(2, 0.40), bg="#1e3a5f", fg="#dbeafe", font_size=8, pady=4).pack(side="left", fill="x", expand=True, padx=(3, 0))

        self.pitch_var = tk.IntVar(value=int(self.cfg.pitch))
        self.index_var = tk.DoubleVar(value=float(self.cfg.index_rate))
        self.protect_var = tk.DoubleVar(value=float(self.cfg.protect))
        self.env_var = tk.DoubleVar(value=float(self.cfg.volume_envelope))
        self.mic_gain_var = tk.DoubleVar(value=float(self.cfg.mic_gain_db))
        self.gate_var = tk.DoubleVar(value=float(self.cfg.gate_db))
        self.delay_var = tk.IntVar(value=int(self.cfg.live_delay_ms))

        self._slider_labels: dict[str, tk.Label] = {}
        self._add_slider(rvc_card, "pitch", "Pitch (nửa cung)", self.pitch_var, -4, 16, lambda v: f"{int(round(float(v))):+d}", is_int=True)
        self._add_slider(rvc_card, "index_rate", "Index Rate (pha màu Anna)", self.index_var, 0.0, 1.0, lambda v: f"{float(v):.2f}")
        self._add_slider(rvc_card, "protect", "Protect (thấp 0.15–0.33 = giữ phụ âm TV)", self.protect_var, 0.0, 0.5, lambda v: f"{float(v):.2f}")
        self._add_slider(rvc_card, "volume_envelope", "Volume Envelope (thấp = giữ hơi gốc)", self.env_var, 0.0, 1.0, lambda v: f"{float(v):.2f}")
        self._add_slider(rvc_card, "mic_gain_db", "Tăng âm mic cho Anna (HyperX nhỏ tiếng)", self.mic_gain_var, 0.0, 18.0, lambda v: f"+{float(v):.0f} dB")

        # Discord-style Auto Input Sensitivity (Live Anna)
        sens_row = tk.Frame(rvc_card, bg=CARD)
        sens_row.pack(fill="x", pady=(6, 0))
        self.auto_sens_var = tk.BooleanVar(value=bool(self.cfg.auto_sensitivity))
        ttk.Checkbutton(
            sens_row,
            text="Tự động độ nhạy đầu vào (Live, giống Discord)",
            variable=self.auto_sens_var,
            command=self._on_auto_sens_toggle,
        ).pack(side="left")
        self.sens_status_lbl = tk.Label(sens_row, text="AUTO", bg=CARD, fg=CYAN, font=("Segoe UI", 8, "bold"))
        self.sens_status_lbl.pack(side="right")

        self.gate_scale = self._add_slider(rvc_card, "gate_db", "Ngưỡng cắt im lặng (tay khi tắt Auto)", self.gate_var, -65.0, -25.0, lambda v: f"{float(v):.0f} dB")
        self._sync_gate_slider_state()

        # Unified Live Delay Slider (240ms -> 900ms) + 3 Quick Buttons
        self.delay_scale = self._add_slider(
            rvc_card,
            "live_delay_ms",
            "Độ trễ Live Anna (ms)",
            self.delay_var,
            280,
            900,
            self._format_delay_label,
            is_int=True,
        )
        delay_btns = tk.Frame(rvc_card, bg=CARD)
        delay_btns.pack(fill="x", pady=(3, 0))
        self._btn(delay_btns, "⚡ Nhanh 400ms", lambda: self._set_live_delay(400), bg=CARD_ALT, fg=AMBER, font_size=8, pady=3).pack(side="left", fill="x", expand=True, padx=(0, 2))
        self._btn(delay_btns, "⚖ Cân bằng 550ms", lambda: self._set_live_delay(550), bg=CARD_ALT, fg=GREEN, font_size=8, pady=3).pack(side="left", fill="x", expand=True, padx=2)
        self._btn(delay_btns, "✨ Rõ chữ 750ms", lambda: self._set_live_delay(750), bg=CARD_ALT, fg=CYAN, font_size=8, pady=3).pack(side="left", fill="x", expand=True, padx=(2, 0))

        self._btn(rvc_card, "💾 Lưu cấu hình hiện tại", self._save_config_now, bg=GREEN, fg="#052e16", pady=6).pack(fill="x", pady=(10, 0))

    def _add_slider(self, parent, key: str, title: str, var, lo: float, hi: float, fmt, is_int: bool = False):
        hdr = tk.Frame(parent, bg=CARD)
        hdr.pack(fill="x", pady=(5, 0))
        tk.Label(hdr, text=title, bg=CARD, fg=MUTED, font=("Segoe UI", 8)).pack(side="left")
        val_lbl = tk.Label(hdr, text=fmt(var.get()), bg=CARD, fg=ACCENT, font=("Segoe UI", 8, "bold"))
        val_lbl.pack(side="right")
        self._slider_labels[key] = val_lbl

        def _on_move(raw_val: str):
            val = int(round(float(raw_val))) if is_int else float(raw_val)
            val_lbl.config(text=fmt(val))
            setattr(self.cfg, key, val)

        scale = ttk.Scale(parent, from_=lo, to=hi, variable=var, command=_on_move)
        scale.pack(fill="x")
        scale.bind("<ButtonRelease-1>", lambda _e: self._save_config_now(silent=True))
        return scale

    def _format_delay_label(self, raw_val) -> str:
        lp = compute_live_window_params(int(round(float(raw_val))))
        return f"{lp['delay_ms']}ms · {lp['tier_label']} (~{lp['est_total_sec']:.2f}s)"

    def _set_live_delay(self, ms: int) -> None:
        lp = compute_live_window_params(ms)
        self.delay_var.set(lp["delay_ms"])
        self.cfg.live_delay_ms = lp["delay_ms"]
        self._slider_labels["live_delay_ms"].config(text=self._format_delay_label(lp["delay_ms"]))
        self._save_config_now(silent=True)
        self.status_var.set(f"Đã chỉnh độ trễ Live: {lp['delay_ms']}ms ({lp['tier_label']}, tổng ~{lp['est_total_sec']:.2f}s)")

    def _on_auto_sens_toggle(self) -> None:
        self.cfg.auto_sensitivity = bool(self.auto_sens_var.get())
        self._sync_gate_slider_state()
        self._save_config_now(silent=True)

    def _sync_gate_slider_state(self) -> None:
        if self.cfg.auto_sensitivity:
            self.gate_scale.state(["disabled"])
        else:
            self.gate_scale.state(["!disabled"])

    # ------------------------------------------------------------------
    # Tab 2: Soundboard (0ms)
    # ------------------------------------------------------------------

    def _build_tab_soundboard(self) -> None:
        wrap = tk.Frame(self.tab_sb, bg=BG)
        wrap.pack(fill="both", expand=True, padx=4, pady=6)

        hdr = tk.Frame(wrap, bg=CARD, padx=12, pady=8, highlightbackground=BORDER, highlightthickness=1)
        hdr.pack(fill="x", pady=(0, 6))
        tk.Label(
            hdr,
            text="Bấm nút (hoặc Ctrl+1..8) để bắn ngay · Chuột phải lên nút để Tạo lại / Xóa",
            bg=CARD,
            fg=MUTED,
            font=("Segoe UI", 8),
        ).pack(side="left")
        self._btn(hdr, "⚡ Tạo sẵn toàn bộ bộ mẫu", self.engine.precache_all_soundboard, bg=PURPLE, fg="#ffffff", font_size=8, pady=4).pack(side="right")

        self.sb_grid = tk.Frame(wrap, bg=CARD, padx=10, pady=10, highlightbackground=BORDER, highlightthickness=1)
        self.sb_grid.pack(fill="both", expand=True, pady=(0, 6))

        add_card = tk.Frame(wrap, bg=CARD, padx=12, pady=10, highlightbackground=BORDER, highlightthickness=1)
        add_card.pack(fill="x")
        tk.Label(add_card, text="Thêm nút Soundboard mới", bg=CARD, fg=CYAN, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 4))

        row_a = tk.Frame(add_card, bg=CARD)
        row_a.pack(fill="x", pady=2)
        tk.Label(row_a, text="Tên nút:", bg=CARD, fg=MUTED, font=("Segoe UI", 8)).pack(side="left")
        self.sb_label_entry = tk.Entry(row_a, bg=CARD_ALT, fg=FG, insertbackground=FG, relief="flat", width=18)
        self.sb_label_entry.pack(side="left", padx=6, ipady=3)
        tk.Label(row_a, text="Nội dung:", bg=CARD, fg=MUTED, font=("Segoe UI", 8)).pack(side="left")
        self.sb_text_entry = tk.Entry(row_a, bg=CARD_ALT, fg=FG, insertbackground=FG, relief="flat")
        self.sb_text_entry.pack(side="left", fill="x", expand=True, padx=6, ipady=3)
        self.sb_lang_var = tk.StringVar(value="vietnamese")
        ttk.Combobox(row_a, textvariable=self.sb_lang_var, values=["vietnamese", "japanese"], width=11, state="readonly").pack(side="left", padx=(0, 6))
        self._btn(row_a, "+ Thêm từ Text", self._add_sb_from_text, bg=ACCENT, fg="#ffffff", font_size=8, pady=4).pack(side="left")

        row_b = tk.Frame(add_card, bg=CARD)
        row_b.pack(fill="x", pady=(6, 0))
        self.sb_rvc_file_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(row_b, text="Chuyển file tải lên qua giọng Anna (RVC)", variable=self.sb_rvc_file_var).pack(side="left")
        self._btn(row_b, "📁 Thêm từ file WAV / MP3...", self._add_sb_from_file, bg=CARD_ALT, fg=CYAN, font_size=8, pady=4).pack(side="right")

    def _render_soundboard_grid(self) -> None:
        for child in self.sb_grid.winfo_children():
            child.destroy()
        items = self.soundboard.list_items()
        cols = 4
        for c in range(cols):
            self.sb_grid.columnconfigure(c, weight=1)
        for idx, item in enumerate(items):
            r, c = divmod(idx, cols)
            cached = self.soundboard.is_cached(item.id)
            badge = "⚡" if cached else "⏳"
            hotkey_hint = f"Ctrl+{idx + 1} · " if idx < 8 else ""
            bg_col = "#1e293b" if item.language == "japanese" else "#2a1f36"
            if item.kind == "file":
                bg_col = "#1b2e26"
            btn = tk.Button(
                self.sb_grid,
                text=f"{badge} {item.label}\n{hotkey_hint}{item.language.upper() if item.kind == 'tts' else 'FILE'}",
                command=lambda iid=item.id: self.engine.play_soundboard_item(iid),
                bg=bg_col,
                fg=FG,
                activebackground=ACCENT,
                activeforeground="#ffffff",
                relief="flat",
                bd=0,
                cursor="hand2",
                font=("Segoe UI", 9, "bold"),
                pady=12,
                wraplength=175,
                justify="center",
            )
            btn.grid(row=r, column=c, sticky="nsew", padx=4, pady=4)
            btn.bind("<Button-3>", lambda e, it=item: self._show_sb_menu(e, it))

    def _show_sb_menu(self, event, item) -> None:
        menu = tk.Menu(self.root, tearoff=0, bg=CARD_ALT, fg=FG, activebackground=ACCENT, activeforeground="#ffffff")
        menu.add_command(label="Phát ngay", command=lambda: self.engine.play_soundboard_item(item.id))
        if item.kind == "tts":
            menu.add_command(label="Tạo lại âm thanh (Re-gen)", command=lambda: self.engine.play_soundboard_item(item.id, force_regen=True))
        menu.add_separator()
        menu.add_command(label="Xóa nút này", command=lambda: self._delete_sb_item(item.id))
        menu.tk_popup(event.x_root, event.y_root)

    def _delete_sb_item(self, item_id: str) -> None:
        if self.soundboard.delete_item(item_id):
            self._render_soundboard_grid()
            self.status_var.set("Đã xóa nút Soundboard.")

    def _add_sb_from_text(self) -> None:
        lbl = self.sb_label_entry.get().strip()
        txt = self.sb_text_entry.get().strip()
        if not txt:
            self.status_var.set("⚠ Nhập nội dung câu thoại trước khi thêm.")
            return
        lang = self.sb_lang_var.get()
        item = self.soundboard.add_text_item(lbl or txt[:20], txt, language=lang)
        self.sb_label_entry.delete(0, "end")
        self.sb_text_entry.delete(0, "end")
        self._render_soundboard_grid()
        self.engine.play_soundboard_item(item.id, force_regen=True)

    def _add_sb_from_file(self) -> None:
        path_str = filedialog.askopenfilename(
            title="Chọn file âm thanh",
            filetypes=[("Audio files", "*.wav *.mp3 *.m4a *.ogg *.flac"), ("All files", "*.*")],
        )
        if not path_str:
            return
        src = Path(path_str)
        lbl = self.sb_label_entry.get().strip() or src.stem[:24]
        self.engine.import_audio_clip(lbl, src, run_rvc=bool(self.sb_rvc_file_var.get()))

    # ------------------------------------------------------------------
    # Tab 3: TTS Live & History
    # ------------------------------------------------------------------

    def _build_tab_tts(self) -> None:
        wrap = tk.Frame(self.tab_tts, bg=BG)
        wrap.pack(fill="both", expand=True, padx=4, pady=6)

        card = tk.Frame(wrap, bg=CARD, padx=12, pady=10, highlightbackground=BORDER, highlightthickness=1)
        card.pack(fill="x", pady=(0, 8))

        opt_row = tk.Frame(card, bg=CARD)
        opt_row.pack(fill="x", pady=(0, 6))
        self.tts_lang_var = tk.StringVar(value=self.cfg.tts_lang)
        ttk.Radiobutton(opt_row, text="🇻🇳 Tiếng Việt (Mỹ Duyên e250 đã lưu)", value="vietnamese", variable=self.tts_lang_var, command=self._on_cfg_toggle).pack(side="left", padx=(0, 14))
        ttk.Radiobutton(opt_row, text="🇯🇵 Tiếng Nhật (Nanami → Anna Anime)", value="japanese", variable=self.tts_lang_var, command=self._on_cfg_toggle).pack(side="left")

        self.tts_speed_var = tk.DoubleVar(value=float(self.cfg.tts_speed))
        self.tts_speed_lbl = tk.Label(opt_row, text=f"Tốc độ: {self.cfg.tts_speed:.2f}x", bg=CARD, fg=CYAN, font=("Segoe UI", 8, "bold"))
        self.tts_speed_lbl.pack(side="right", padx=(8, 0))
        ttk.Scale(
            opt_row,
            from_=0.75,
            to=1.30,
            length=120,
            variable=self.tts_speed_var,
            command=lambda v: (self.tts_speed_lbl.config(text=f"Tốc độ: {float(v):.2f}x"), setattr(self.cfg, "tts_speed", round(float(v), 2))),
        ).pack(side="right")

        self.tts_text = tk.Text(card, height=4, bg=CARD_ALT, fg=FG, insertbackground=FG, relief="flat", font=("Segoe UI", 10), wrap="word", padx=8, pady=6)
        self.tts_text.pack(fill="x", pady=(2, 8))
        self.tts_text.insert("1.0", "Hello etou, Anna tới chơi cùng mọi người nè!")
        self.tts_text.bind("<Control-Return>", lambda _e: (self._speak_tts_now(), "break")[1])

        btn_row = tk.Frame(card, bg=CARD)
        btn_row.pack(fill="x")
        self._btn(btn_row, "🔊 Nói vào Discord (Ctrl+Enter)", self._speak_tts_now, bg=ACCENT, fg="#ffffff", pady=6).pack(side="left", padx=(0, 8))
        self._btn(btn_row, "⭐ Lưu thành nút Soundboard", self._save_tts_to_soundboard, bg=PURPLE, fg="#ffffff", pady=6).pack(side="left")

        hist_card = tk.Frame(wrap, bg=CARD, padx=12, pady=10, highlightbackground=BORDER, highlightthickness=1)
        hist_card.pack(fill="both", expand=True)
        tk.Label(hist_card, text="Lịch sử câu đã đọc (bấm đúp để phát lại)", bg=CARD, fg=MUTED, font=("Segoe UI", 8, "bold")).pack(anchor="w", pady=(0, 4))
        self.history_list = tk.Listbox(
            hist_card,
            bg=CARD_ALT,
            fg=FG,
            selectbackground=ACCENT,
            selectforeground="#ffffff",
            relief="flat",
            font=("Segoe UI", 9),
        )
        self.history_list.pack(fill="both", expand=True)
        self.history_list.bind("<Double-Button-1>", lambda _e: self._replay_history_selected())

    def _speak_tts_now(self) -> None:
        text = self.tts_text.get("1.0", "end").strip()
        if not text:
            return
        lang = self.tts_lang_var.get()
        entry = {"text": text, "language": lang}
        self.cfg.tts_history = [h for h in self.cfg.tts_history if not (h.get("text") == text and h.get("language") == lang)]
        self.cfg.tts_history.insert(0, entry)
        self.cfg.tts_history = self.cfg.tts_history[:25]
        save_discord_config(self.cfg)
        self._render_tts_history()
        self.engine.speak_tts(text, language=lang, speed=float(self.tts_speed_var.get()))

    def _save_tts_to_soundboard(self) -> None:
        text = self.tts_text.get("1.0", "end").strip()
        if not text:
            return
        lang = self.tts_lang_var.get()
        item = self.soundboard.add_text_item(text[:20], text, language=lang)
        self._render_soundboard_grid()
        self.status_var.set(f"⭐ Đã lưu '{item.label}' vào Soundboard!")

    def _render_tts_history(self) -> None:
        self.history_list.delete(0, "end")
        for h in self.cfg.tts_history:
            tag = "JP" if str(h.get("language", "")).startswith("ja") else "VN"
            self.history_list.insert("end", f"[{tag}] {h.get('text', '')}")

    def _replay_history_selected(self) -> None:
        sel = self.history_list.curselection()
        if not sel:
            return
        idx = sel[0]
        if 0 <= idx < len(self.cfg.tts_history):
            h = self.cfg.tts_history[idx]
            lang = str(h.get("language", "vietnamese"))
            txt = str(h.get("text", ""))
            self.tts_lang_var.set(lang)
            self.tts_text.delete("1.0", "end")
            self.tts_text.insert("1.0", txt)
            self.engine.speak_tts(txt, language=lang, speed=float(self.tts_speed_var.get()))

    # ------------------------------------------------------------------
    # Handlers & Hotkeys
    # ------------------------------------------------------------------

    def _bootstrap_async(self) -> None:
        self.root.after(0, self.engine.start_streams)
        self.supervisor.ensure_running(lambda msg: self.root.after(0, lambda m=msg: self.server_var.set(m)))
        health = self.supervisor.fetch_health()
        if health:
            self._available_models = list(health.get("models") or [])
            self.root.after(0, self._sync_models_from_server)

    def _sync_models_from_server(self) -> None:
        if not self._available_models:
            return
        names = [str(m["name"]) for m in self._available_models]
        self.model_cb["values"] = names
        if self.cfg.model_name not in names:
            self.cfg.model_name = names[0]
            self.model_var.set(self.cfg.model_name)
        self._on_model_change(save=False)

    def _on_model_change(self, save: bool = True) -> None:
        chosen = self.model_var.get()
        self.cfg.model_name = chosen
        meta = next((m for m in self._available_models if m["name"] == chosen), None)
        if meta and meta.get("epochs"):
            eps = [str(e) for e in meta["epochs"]]
            self.epoch_cb["values"] = eps
            if str(self.cfg.epoch) not in eps:
                self.cfg.epoch = int(meta["epochs"][-1])
                self.epoch_var.set(str(self.cfg.epoch))
        if save:
            self._save_config_now(silent=True)

    def _on_tune_change(self) -> None:
        try:
            self.cfg.epoch = int(self.epoch_var.get())
        except ValueError:
            pass
        self.cfg.f0_method = self.f0_var.get()
        self.cfg.eq_preset = self.eq_var.get()
        self._save_config_now(silent=True)

    def _quick_pitch(self, pitch: int, index_rate: float) -> None:
        self.pitch_var.set(pitch)
        self.index_var.set(index_rate)
        self.cfg.pitch = pitch
        self.cfg.index_rate = index_rate
        self._slider_labels["pitch"].config(text=f"{pitch:+d}")
        self._slider_labels["index_rate"].config(text=f"{index_rate:.2f}")
        self._save_config_now(silent=True)
        self.status_var.set(f"Áp nhanh: Pitch {pitch:+d}, Index {index_rate:.2f}")

    def _on_disc_vol(self, val: str) -> None:
        v = float(val)
        self.cfg.discord_volume = round(v, 2)
        self.disc_vol_lbl.config(text=f"Âm lượng Discord: {int(v * 100)}%")

    def _on_mon_vol(self, val: str) -> None:
        v = float(val)
        self.cfg.monitor_volume = round(v, 2)
        self.mon_vol_lbl.config(text=f"Âm lượng Monitor: {int(v * 100)}%")

    def _on_cfg_toggle(self) -> None:
        self.cfg.monitor_enabled = bool(self.mon_en_var.get())
        self.cfg.auto_gain_limiter = bool(self.agl_var.get())
        self.cfg.ptt_denoise = bool(self.denoise_var.get())
        self.cfg.tts_lang = self.tts_lang_var.get()
        self._save_config_now(silent=True)

    def _save_config_now(self, silent: bool = False) -> None:
        save_discord_config(self.cfg)
        if not silent:
            self.status_var.set("💾 Đã lưu cấu hình Discord Voice.")

    def _refresh_devices_ui(self) -> None:
        info = self.engine.refresh_devices()
        devs = info["devices"]
        in_names = [d["name"] for d in devs if d["kind"] == "input"]
        out_names = [d["name"] for d in devs if d["kind"] == "output"]
        self.mic_cb["values"] = in_names
        self.disc_cb["values"] = out_names
        self.mon_cb["values"] = out_names
        self.mic_var.set(self.cfg.mic_in_name)
        self.disc_var.set(self.cfg.discord_out_name)
        self.mon_var.set(self.cfg.monitor_out_name)
        if self.engine.has_vbcable:
            self.vbcable_banner.pack_forget()
        else:
            self.vbcable_banner.pack(fill="x", side="top", before=self.top_bar)

    def _refresh_devices_and_restart(self) -> None:
        self._refresh_devices_ui()
        self.engine.start_streams()

    def _apply_device_selection(self) -> None:
        self.cfg.mic_in_name = self.mic_var.get()
        self.cfg.discord_out_name = self.disc_var.get()
        self.cfg.monitor_out_name = self.mon_var.get()
        save_discord_config(self.cfg)
        self._refresh_devices_and_restart()

    def _launch_vbcable_installer(self) -> None:
        if not INSTALL_VBCABLE_PS1.is_file():
            messagebox.showerror("Thiếu file", f"Không tìm thấy {INSTALL_VBCABLE_PS1}")
            return
        try:
            subprocess.Popen(
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(INSTALL_VBCABLE_PS1), "-LaunchInstaller"]
            )
            self.status_var.set("Đang mở trình cài VB-Cable — bấm 'Install Driver' rồi bấm 'Làm mới'.")
        except Exception as exc:
            self.status_var.set(f"⚠ Không mở được VB-Cable installer: {exc}")

    def _on_toggle_live(self) -> None:
        self.engine.toggle_live()
        self._sync_mode_buttons()

    def _on_toggle_monitor(self) -> None:
        nxt = self.engine.toggle_monitor()
        self.mon_en_var.set(nxt)
        self._save_config_now(silent=True)
        self._sync_mode_buttons()

    def _toggle_mini_mode(self) -> None:
        self.mini_mode = not self.mini_mode
        if self.mini_mode:
            self._normal_geom = self.root.geometry()
            self.notebook.pack_forget()
            self.footer.pack_forget()
            self.vbcable_banner.pack_forget()
            self.root.attributes("-topmost", True)
            self.root.minsize(520, 108)
            self.root.geometry("600x114")
            self.mini_btn.config(text="↗ Mở rộng")
        else:
            self.root.attributes("-topmost", False)
            self.root.minsize(780, 580)
            self.root.geometry(self._normal_geom)
            if not self.engine.has_vbcable:
                self.vbcable_banner.pack(fill="x", side="top", before=self.top_bar)
            self.notebook.pack(fill="both", expand=True, padx=10, pady=(2, 6))
            self.footer.pack(fill="x", side="bottom")
            self.mini_btn.config(text="📌 Mini")

    def _begin_rebind(self, field_key: str) -> None:
        self._rebind_target = field_key
        self.hk_btns[field_key].config(text="Nhấn phím mới...", fg=AMBER)
        self.status_var.set("Nhấn phím muốn gán (Esc để hủy)...")

    def _refresh_hotkey_labels(self) -> None:
        for fk, btn in self.hk_btns.items():
            btn.config(text=getattr(self.cfg, fk).upper(), fg=CYAN)
        self.ptt_btn.config(text=f"[{self.cfg.hotkey_ptt.upper()}] Giữ nói Anna")
        self.panic_btn.config(text=f"[{self.cfg.hotkey_panic.upper()}] Stop")
        self._sync_mode_buttons()

    def _sync_mode_buttons(self) -> None:
        live_on = self.engine.mode.live_enabled
        mon_on = bool(self.cfg.monitor_enabled)
        self.live_btn.config(
            text=f"[{self.cfg.hotkey_live.upper()}] Live Anna: {'BẬT' if live_on else 'TẮT'}",
            bg=PURPLE if live_on else CARD_ALT,
            fg="#ffffff" if live_on else FG,
        )
        self.mon_btn.config(
            text=f"[{self.cfg.hotkey_monitor.upper()}] Monitor: {'BẬT' if mon_on else 'TẮT'}",
            bg=CYAN if mon_on else CARD_ALT,
            fg="#082f49" if mon_on else FG,
        )

    def _start_hotkeys(self) -> None:
        try:
            from pynput import keyboard
        except Exception as exc:
            self.status_var.set(f"⚠ Không khởi động được hotkey toàn cục: {exc}")
            return

        def _on_press(key):
            k = _normalize_pynput_key(key)
            if not k:
                return
            if k == "ctrl":
                self._ctrl_down = True
                return
            if self._rebind_target is not None:
                if k == "esc":
                    self._rebind_target = None
                    self.root.after(0, self._refresh_hotkey_labels)
                    return
                fk = self._rebind_target
                self._rebind_target = None
                setattr(self.cfg, fk, k)
                save_discord_config(self.cfg)
                self.root.after(0, self._refresh_hotkey_labels)
                self.root.after(0, lambda key_name=k: self.status_var.set(f"Đã gán phím tắt: {key_name.upper()}"))
                return

            if k in self._held_keys:
                return
            self._held_keys.add(k)

            if self._ctrl_down and k in ("1", "2", "3", "4", "5", "6", "7", "8"):
                idx = int(k) - 1
                items = self.soundboard.list_items()
                if idx < len(items):
                    self.engine.play_soundboard_item(items[idx].id)
                return

            if k == self.cfg.hotkey_ptt.lower():
                if not self._ptt_key_held:
                    self._ptt_key_held = True
                    self.root.after(0, self.engine.start_ptt)
            elif k == self.cfg.hotkey_live.lower():
                self.root.after(0, self._on_toggle_live)
            elif k == self.cfg.hotkey_monitor.lower():
                self.root.after(0, self._on_toggle_monitor)
            elif k == self.cfg.hotkey_panic.lower():
                self.root.after(0, self.engine.panic_stop)

        def _on_release(key):
            k = _normalize_pynput_key(key)
            if not k:
                return
            self._held_keys.discard(k)
            if k == "ctrl":
                self._ctrl_down = False
            elif k == self.cfg.hotkey_ptt.lower() and self._ptt_key_held:
                self._ptt_key_held = False
                self.root.after(0, self.engine.stop_ptt_and_send)

        self._listener = keyboard.Listener(on_press=_on_press, on_release=_on_release)
        self._listener.daemon = True
        self._listener.start()

    def _tick_ui(self) -> None:
        # Mode badge
        txt, col = self.engine.mode.mode_badge
        self.mode_pill.config(text=txt, bg=col)
        self._sync_mode_buttons()
        if self.engine.last_latency_sec > 0:
            self.latency_var.set(f"Latency: {self.engine.last_latency_sec:.2f}s")

        # VU meter with dynamic Auto/Manual Input Sensitivity marker
        c = self.vu_canvas
        w = max(100, c.winfo_width())
        h = max(18, c.winfo_height())
        c.delete("all")
        db = max(-65.0, min(0.0, float(self.engine.current_vu_db)))
        ratio = (db + 65.0) / 65.0
        fill_w = int(ratio * w)
        bar_col = GREEN if self.engine.gate_open else "#475569"
        if db > -6.0:
            bar_col = RED
        elif db > -14.0:
            bar_col = AMBER
        c.create_rectangle(0, 0, fill_w, h, fill=bar_col, width=0)
        eff_gate = max(-65.0, min(0.0, float(self.engine.effective_gate_db)))
        gate_ratio = (eff_gate + 65.0) / 65.0
        gx = int(gate_ratio * w)
        is_auto = bool(self.cfg.auto_sensitivity)
        c.create_line(gx, 0, gx, h, fill=CYAN if is_auto else RED, width=2)
        c.create_text(8, h // 2, text=f"{db:+.0f} dB", fill="#ffffff", anchor="w", font=("Segoe UI", 8, "bold"))
        tag_txt = f"AUTO {eff_gate:.0f} dB" if is_auto else f"TAY {eff_gate:.0f} dB"
        c.create_text(w - 8, h // 2, text=tag_txt, fill=CYAN if is_auto else "#fca5a5", anchor="e", font=("Segoe UI", 8, "bold"))
        if hasattr(self, "sens_status_lbl"):
            if is_auto:
                self.sens_status_lbl.config(
                    text=f"Nền {self.engine.sensitivity.noise_floor_db:.0f} → Cắt {eff_gate:.0f} dB",
                    fg=CYAN,
                )
            else:
                self.sens_status_lbl.config(text=f"TAY {eff_gate:.0f} dB", fg="#fca5a5")

        self.root.after(60, self._tick_ui)

    def _on_close(self) -> None:
        try:
            save_discord_config(self.cfg)
        except Exception:
            pass
        if self._listener is not None:
            try:
                self._listener.stop()
            except Exception:
                pass
        self.engine.close()
        self.supervisor.stop()
        self.root.destroy()


def run_smoke_check() -> int:
    cfg = load_discord_config()
    sb = SoundboardStore()
    eng = DiscordVoiceEngine(cfg, sb)
    try:
        info = eng.refresh_devices()
        print(
            f"SMOKE_OK devices={len(info['devices'])} has_vbcable={info['has_vbcable']} "
            f"soundboard_items={len(sb.list_items())} mic='{cfg.mic_in_name}' mon='{cfg.monitor_out_name}'"
        )
        return 0
    finally:
        eng.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Anna Discord Voice Studio")
    parser.add_argument("--smoke-check", action="store_true", help="Verify imports, devices, and soundboard without opening UI")
    args = parser.parse_args()
    if args.smoke_check:
        return run_smoke_check()
    root = tk.Tk()
    AnnaDiscordStudioApp(root)
    root.mainloop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
