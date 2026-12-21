"""Audio DSP, VB-Cable dual-output mixer, soundboard store, and voice mode engine for Anna Discord Voice Studio."""

from __future__ import annotations

import atexit
from collections import deque
from concurrent.futures import Future
import ctypes
from dataclasses import asdict, dataclass, field
import io
import json
import math
import os
from pathlib import Path
import queue
import re
import shutil
import sys
import threading
import time
from typing import Any, Callable, Optional
import uuid
import wave

import httpx
import numpy as np
from scipy import signal
import soundfile as sf

TTS_DIR = Path(__file__).resolve().parent
CONFIG_PATH = TTS_DIR / "discord_config.json"
SOUNDBOARD_PATH = TTS_DIR / "discord_soundboard.json"
SOUNDBOARD_DIR = TTS_DIR / "outputs" / "soundboard"
DEFAULT_SERVER_URL = "http://127.0.0.1:8090"

CAPTURE_SR = 48000
OUTPUT_SR = 48000
RVC_SR = 16000
BLOCK_SIZE = 480  # 10ms @ 48kHz for crisp low-latency passthrough

HOSTAPI_PRIORITY = {
    "windows wasapi": 0,
    "windows directsound": 1,
    "mme": 2,
    "windows wdm-ks": 3,
}


# ---------------------------------------------------------------------------
# Pure DSP Helpers
# ---------------------------------------------------------------------------

def db_to_linear(db: float) -> float:
    return float(10.0 ** (float(db) / 20.0))


def rms_db(pcm: np.ndarray) -> float:
    if pcm.size == 0:
        return -100.0
    x = np.asarray(pcm, dtype=np.float32)
    rms = float(np.sqrt(np.mean(x * x) + 1e-12))
    if rms <= 1e-6:
        return -100.0
    return float(max(-100.0, 20.0 * math.log10(rms)))


def max_frame_rms_db(pcm: np.ndarray, sr: int = RVC_SR, frame_ms: float = 25.0) -> float:
    """Loudest short-frame RMS dBFS in a chunk so brief words/syllables aren't averaged away."""
    x = np.asarray(pcm, dtype=np.float32).reshape(-1)
    if x.size == 0:
        return -100.0
    win = max(64, int(round(sr * (float(frame_ms) / 1000.0))))
    if x.size <= win:
        return rms_db(x)
    n_frames = x.size // win
    trimmed = x[: n_frames * win].reshape(n_frames, win)
    frame_rms = np.sqrt(np.mean(trimmed * trimmed, axis=1) + 1e-12)
    peak_rms = float(np.max(frame_rms))
    if peak_rms <= 1e-6:
        return -100.0
    return float(max(-100.0, 20.0 * math.log10(peak_rms)))


def compute_live_window_params(delay_ms: int) -> dict[str, Any]:
    """Scale Live RVC chunk/context/padding/fade cleanly from one delay slider (280..900ms)."""
    ms = max(280, min(900, int(round(delay_ms))))
    chunk_sec = round(ms / 1000.0, 3)
    context_sec = round(max(0.80, min(1.20, 0.55 + 1.05 * chunk_sec)), 2)
    pad_sec = 0.15 if ms <= 450 else 0.20
    fade_sec = 0.05 if ms <= 350 else 0.06
    if ms <= 420:
        tier_label = "Nhanh"
    elif ms <= 620:
        tier_label = "Cân bằng"
    else:
        tier_label = "Rõ chữ"
    est_total_sec = round(chunk_sec + (0.26 if ms <= 550 else 0.31), 2)
    return {
        "delay_ms": ms,
        "chunk_sec": chunk_sec,
        "context_sec": context_sec,
        "pad_sec": pad_sec,
        "fade_sec": fade_sec,
        "tier_label": tier_label,
        "est_total_sec": est_total_sec,
    }


def resolve_f0_method(configured: str, mode: str) -> str:
    """Resolve 'auto' to accurate rmvpe for all modes (fcpe remains opt-in for speed)."""
    val = str(configured or "auto").strip().lower()
    if val in ("rmvpe", "fcpe"):
        return val
    return "rmvpe"


class AdaptiveInputSensitivity:
    """Discord-style automatic ambient noise-floor tracker for speech activity detection."""

    def __init__(self, initial_floor_db: float = -60.0, hangover_sec: float = 0.22) -> None:
        self.noise_floor_db: float = float(initial_floor_db)
        self.effective_threshold_db: float = max(-60.0, min(-34.0, self.noise_floor_db + 5.5))
        self._hangover_sec = max(0.02, float(hangover_sec))
        self._hangover_left = 0.0
        self._seed_samples: list[float] = []

    def reset(self, floor_db: float = -60.0) -> None:
        self.noise_floor_db = float(floor_db)
        self.effective_threshold_db = max(-60.0, min(-34.0, self.noise_floor_db + 5.5))
        self._hangover_left = 0.0
        self._seed_samples.clear()

    def update(
        self,
        frame_db: float,
        dt_sec: float,
        auto_enabled: bool,
        manual_gate_db: float,
    ) -> tuple[float, bool]:
        fdb = float(frame_db)
        dt = max(0.001, float(dt_sec))
        if auto_enabled:
            if len(self._seed_samples) < 12 and fdb > -98.0:
                self._seed_samples.append(fdb)
                self.noise_floor_db = float(np.percentile(self._seed_samples, 30))
            elif fdb < self.noise_floor_db:
                self.noise_floor_db += 0.08 * (fdb - self.noise_floor_db)
            elif fdb < self.noise_floor_db + 4.5:
                # Quiet ambient drift only — active speech never pulls floor up
                self.noise_floor_db += 0.006 * (fdb - self.noise_floor_db)
            self.noise_floor_db = max(-78.0, min(-40.0, self.noise_floor_db))
            eff_thresh = max(-60.0, min(-34.0, self.noise_floor_db + 5.5))
        else:
            eff_thresh = float(manual_gate_db)

        if fdb >= eff_thresh:
            self._hangover_left = self._hangover_sec
            is_open = True
        elif self._hangover_left > 0.0:
            self._hangover_left = max(0.0, self._hangover_left - dt)
            is_open = True
        else:
            is_open = False

        self.effective_threshold_db = eff_thresh
        return eff_thresh, is_open


class HighPassNoiseGate:
    """Stateful 85Hz Butterworth high-pass filter + smooth RMS noise gate."""

    def __init__(
        self,
        sample_rate: int = CAPTURE_SR,
        cutoff_hz: float = 85.0,
        gate_db: float = -38.0,
        attack_ms: float = 10.0,
        release_ms: float = 120.0,
    ) -> None:
        self.sample_rate = int(sample_rate)
        self.gate_db = float(gate_db)
        nyq = 0.5 * self.sample_rate
        norm_cut = max(0.001, min(0.95, float(cutoff_hz) / nyq))
        self._sos = signal.butter(2, norm_cut, btype="highpass", output="sos")
        self._zi = signal.sosfilt_zi(self._sos) * 0.0
        self._gain = 0.0
        self._attack_ms = max(1.0, float(attack_ms))
        self._release_ms = max(10.0, float(release_ms))
        self._hangover_sec = 0.14
        self._hangover_left = 0.0

    def reset(self) -> None:
        self._zi = signal.sosfilt_zi(self._sos) * 0.0
        self._gain = 0.0
        self._hangover_left = 0.0

    def process(self, pcm: np.ndarray, gate_db: Optional[float] = None) -> tuple[np.ndarray, float, bool]:
        if pcm.size == 0:
            return np.zeros(0, dtype=np.float32), -100.0, False
        thresh = float(self.gate_db if gate_db is None else gate_db)
        x = np.asarray(pcm, dtype=np.float32).reshape(-1)
        filtered, self._zi = signal.sosfilt(self._sos, x, zi=self._zi)
        filtered = np.asarray(filtered, dtype=np.float32)

        level_db = rms_db(filtered)
        dt = float(filtered.shape[0]) / float(self.sample_rate)
        if level_db >= thresh:
            self._hangover_left = self._hangover_sec
            target = 1.0
        elif self._hangover_left > 0.0:
            self._hangover_left = max(0.0, self._hangover_left - dt)
            target = 1.0
        else:
            target = 0.0

        tau = (self._attack_ms if target > self._gain else self._release_ms) / 1000.0
        alpha = 1.0 - math.exp(-dt / max(1e-4, tau))
        start_g = self._gain
        end_g = start_g + alpha * (target - start_g)
        if abs(end_g - start_g) < 1e-4:
            if end_g < 1e-3:
                end_g = 0.0
            out = filtered * end_g
        else:
            ramp = np.linspace(start_g, end_g, filtered.shape[0], dtype=np.float32)
            out = filtered * ramp
        self._gain = float(end_g)
        return out.astype(np.float32, copy=False), level_db, target > 0.5


def apply_autogain_limiter(
    pcm: np.ndarray,
    target_rms: float = 0.14,
    max_gain_db: float = 12.0,
    ceiling: float = 0.92,
) -> np.ndarray:
    """Gentle RMS auto-gain (keeps quiet speech audible, ignores silence) + tanh soft limiter."""
    if pcm.size == 0:
        return np.zeros(0, dtype=np.float32)
    x = np.asarray(pcm, dtype=np.float32).reshape(-1)
    rms = float(np.sqrt(np.mean(x * x) + 1e-12))
    silence_thresh = db_to_linear(-52.0)
    if rms > silence_thresh:
        desired_gain = float(target_rms) / rms
        max_lin = db_to_linear(max_gain_db)
        gain = max(0.35, min(max_lin, desired_gain))
        x = x * gain
    # Soft saturation so shouts never clip harshly
    ceil = max(0.1, float(ceiling))
    limited = np.tanh(x / ceil) * ceil
    return limited.astype(np.float32, copy=False)


def crossfade_append(prev_tail: Optional[np.ndarray], new_chunk: np.ndarray, fade_samples: int) -> np.ndarray:
    """Raised-cosine overlap-add crossfade between consecutive live RVC chunks."""
    new_arr = np.asarray(new_chunk, dtype=np.float32).reshape(-1)
    if new_arr.size == 0:
        return np.zeros(0, dtype=np.float32)
    if prev_tail is None or prev_tail.size == 0 or fade_samples <= 0:
        return new_arr.copy()
    tail = np.asarray(prev_tail, dtype=np.float32).reshape(-1)
    fade = min(int(fade_samples), int(tail.shape[0]), int(new_arr.shape[0]))
    if fade <= 0:
        return new_arr.copy()
    t = np.linspace(0.0, 1.0, fade, dtype=np.float32)
    fade_in = 0.5 * (1.0 - np.cos(np.pi * t))
    fade_out = 1.0 - fade_in
    blended = tail[-fade:] * fade_out + new_arr[:fade] * fade_in
    if fade < new_arr.shape[0]:
        return np.concatenate([blended, new_arr[fade:]]).astype(np.float32, copy=False)
    return blended.astype(np.float32, copy=False)


def resample_mono_f32(pcm: np.ndarray, src_sr: int, dst_sr: int) -> np.ndarray:
    x = np.asarray(pcm, dtype=np.float32).reshape(-1)
    src_sr = int(src_sr)
    dst_sr = int(dst_sr)
    if x.size == 0 or src_sr == dst_sr:
        return x.copy()
    g = math.gcd(src_sr, dst_sr)
    up = dst_sr // g
    down = src_sr // g
    y = signal.resample_poly(x, up, down)
    return np.asarray(y, dtype=np.float32)


def wav_bytes_to_f32(wav_bytes: bytes, target_sr: int = OUTPUT_SR) -> np.ndarray:
    if not wav_bytes:
        return np.zeros(0, dtype=np.float32)
    data, sr = sf.read(io.BytesIO(wav_bytes), dtype="float32", always_2d=True)
    mono = np.mean(data, axis=1).astype(np.float32)
    if sr != target_sr:
        mono = resample_mono_f32(mono, sr, target_sr)
    return mono


def f32_to_wav_bytes(pcm: np.ndarray, sr: int = RVC_SR) -> bytes:
    x = np.asarray(pcm, dtype=np.float32).reshape(-1)
    x = np.clip(x, -1.0, 1.0)
    int16 = (x * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sr))
        wf.writeframes(int16.tobytes())
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Dedicated COM-MTA PortAudio Control Worker (Prevents PaErrorCode -9999 / WdmSyncIoctl)
# ---------------------------------------------------------------------------

_COINIT_MULTITHREADED = 0x0
_S_OK = 0x00000000
_S_FALSE = 0x00000001
_RPC_E_CHANGED_MODE = -2147417850  # 0x80010106 signed 32-bit


def _init_windows_com_mta() -> tuple[bool, int]:
    """Initialize COM in MTA mode on the dedicated audio-control thread (safe on S_OK/S_FALSE/RPC_E_CHANGED_MODE)."""
    if sys.platform != "win32":
        return False, 0
    try:
        ole32 = ctypes.windll.ole32
        ole32.CoInitializeEx.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        ole32.CoInitializeEx.restype = ctypes.c_long
        hr = int(ole32.CoInitializeEx(None, _COINIT_MULTITHREADED))
        if hr in (_S_OK, _S_FALSE):
            return True, hr
        if hr == _RPC_E_CHANGED_MODE:
            return False, hr
        return False, hr
    except Exception:
        return False, -1


def _uninit_windows_com(should_uninit: bool) -> None:
    if not should_uninit or sys.platform != "win32":
        return
    try:
        ctypes.windll.ole32.CoUninitialize()
    except Exception:
        pass


class _ComMtaAudioWorker:
    """Routes all PortAudio queries & stream start/stop calls through one COM-MTA thread."""

    def __init__(self) -> None:
        self._q: queue.Queue[Optional[tuple[Callable[..., Any], tuple[Any, ...], dict[str, Any], Future]]] = queue.Queue()
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._thread_id: Optional[int] = None
        self._com_hr: Optional[int] = None

    def _ensure_started(self) -> None:
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return
            t = threading.Thread(target=self._loop, name="AnnaPortAudioMTA", daemon=True)
            self._thread = t
            t.start()

    def _loop(self) -> None:
        self._thread_id = threading.get_ident()
        should_uninit, hr = _init_windows_com_mta()
        self._com_hr = hr
        try:
            while True:
                item = self._q.get()
                if item is None:
                    break
                fn, args, kwargs, fut = item
                if fut.set_running_or_notify_cancel():
                    try:
                        res = fn(*args, **kwargs)
                    except BaseException as exc:
                        fut.set_exception(exc)
                    else:
                        fut.set_result(res)
        finally:
            self._thread_id = None
            _uninit_windows_com(should_uninit)

    def run(self, fn: Callable[..., Any], *args: Any, timeout: float = 15.0, **kwargs: Any) -> Any:
        if self._thread_id is not None and threading.get_ident() == self._thread_id:
            return fn(*args, **kwargs)
        self._ensure_started()
        fut: Future = Future()
        self._q.put((fn, args, kwargs, fut))
        return fut.result(timeout=timeout)

    def shutdown(self) -> None:
        with self._lock:
            t = self._thread
            self._thread = None
        if t is not None and t.is_alive():
            self._q.put(None)
            t.join(timeout=1.5)


_AUDIO_WORKER = _ComMtaAudioWorker()
atexit.register(_AUDIO_WORKER.shutdown)


def _run_in_audio_thread(fn: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
    return _AUDIO_WORKER.run(fn, *args, **kwargs)


# ---------------------------------------------------------------------------
# Audio Device Discovery & Selection
# ---------------------------------------------------------------------------

def _is_cable_input(name: str) -> bool:
    low = str(name or "").lower()
    if "cable input" in low or re.search(r"\bcable\s+in\b", low):
        return True
    return "vb-audio" in low and ("input" in low or (re.search(r"\bin\b", low) is not None and "out" not in low))


def _is_cable_output(name: str) -> bool:
    low = str(name or "").lower()
    if "cable output" in low or re.search(r"\bcable\s+out\b", low):
        return True
    return "vb-audio" in low and ("output" in low or re.search(r"\bout\b", low) is not None)


_CLEAN_WINDOWS_HOSTAPIS = frozenset({"windows wasapi", "windows directsound"})
_NOISY_WINDOWS_HOSTAPIS = frozenset({"windows wdm-ks", "mme"})


def list_audio_devices(include_all_drivers: bool = False) -> list[dict[str, Any]]:
    """Query PortAudio devices on the COM-MTA thread; filters noisy WDM-KS/MME by default."""

    def _query() -> list[dict[str, Any]]:
        import sounddevice as sd

        hostapis = list(sd.query_hostapis())
        raw_devices = list(sd.query_devices())
        default_in, default_out = sd.default.device if isinstance(sd.default.device, (tuple, list)) else (-1, -1)

        def _collect(allow_mme: bool, allow_wdmks: bool) -> list[dict[str, Any]]:
            best_inputs: dict[str, dict[str, Any]] = {}
            best_outputs: dict[str, dict[str, Any]] = {}

            for idx, dev in enumerate(raw_devices):
                api_idx = int(dev.get("hostapi", 0))
                api_name = str(hostapis[api_idx]["name"]) if 0 <= api_idx < len(hostapis) else "Unknown"
                api_low = api_name.lower()
                if not allow_wdmks and api_low == "windows wdm-ks":
                    continue
                if not allow_mme and api_low == "mme":
                    continue
                prio = HOSTAPI_PRIORITY.get(api_low, 10)
                name = str(dev.get("name", "")).strip()
                if not name:
                    continue
                norm_name = re.sub(r"\s+", " ", name.lower())
                base_entry = {
                    "id": int(idx),
                    "name": name,
                    "hostapi": api_name,
                    "prio": prio,
                    "max_input_channels": int(dev.get("max_input_channels", 0)),
                    "max_output_channels": int(dev.get("max_output_channels", 0)),
                    "default_samplerate": float(dev.get("default_samplerate", 48000.0)),
                    "is_default_input": idx == default_in,
                    "is_default_output": idx == default_out,
                }
                if base_entry["max_input_channels"] > 0:
                    prev = best_inputs.get(norm_name)
                    if prev is None or prio < prev["prio"] or (prio == prev["prio"] and base_entry["is_default_input"]):
                        best_inputs[norm_name] = dict(base_entry, kind="input")
                if base_entry["max_output_channels"] > 0:
                    prev = best_outputs.get(norm_name)
                    if prev is None or prio < prev["prio"] or (prio == prev["prio"] and base_entry["is_default_output"]):
                        best_outputs[norm_name] = dict(base_entry, kind="output")

            items = list(best_inputs.values()) + list(best_outputs.values())
            items.sort(key=lambda d: (d["kind"], d["prio"], d["name"].lower()))
            return items

        if include_all_drivers:
            return _collect(allow_mme=True, allow_wdmks=True)
        filtered = _collect(allow_mme=False, allow_wdmks=False)
        has_in = any(d["kind"] == "input" for d in filtered)
        has_out = any(d["kind"] == "output" for d in filtered)
        if not has_in or not has_out:
            # Graceful fallback to MME (still excluding unstable WDM-KS) if a host lacks WASAPI/DS for a direction
            mme_fallback = _collect(allow_mme=True, allow_wdmks=False)
            if not has_in:
                filtered.extend(d for d in mme_fallback if d["kind"] == "input")
            if not has_out:
                filtered.extend(d for d in mme_fallback if d["kind"] == "output")
            filtered.sort(key=lambda d: (d["kind"], d["prio"], d["name"].lower()))
        return filtered

    return _run_in_audio_thread(_query)


def select_default_devices(devices: list[dict[str, Any]]) -> dict[str, Any]:
    """Select mic, Discord VB-Cable input, and headphone monitor output deterministically."""
    inputs = [d for d in devices if int(d.get("max_input_channels", 0)) > 0 and d.get("kind", "input") == "input"]
    outputs = [d for d in devices if int(d.get("max_output_channels", 0)) > 0 and d.get("kind", "output") == "output"]

    # Discord output target MUST be VB-Audio "CABLE Input" (prefer primary CABLE Input over 16ch variant)
    cable_outs = [d for d in outputs if _is_cable_input(str(d.get("name", "")))]
    discord_dev = next((d for d in cable_outs if "cable input" in str(d.get("name", "")).lower()), None)
    if discord_dev is None and cable_outs:
        discord_dev = cable_outs[0]
    has_vbcable = discord_dev is not None

    # Monitor output: prefer non-cable system default, else first non-cable output (exclude ALL VB-Cable variants!)
    non_cable_outs = [d for d in outputs if not _is_cable_input(str(d.get("name", ""))) and "vb-audio" not in str(d.get("name", "")).lower()]
    monitor_dev = next((d for d in non_cable_outs if d.get("is_default_output")), None)
    if monitor_dev is None and non_cable_outs:
        monitor_dev = non_cable_outs[0]

    # Mic input: never pick "CABLE Output" as mic (causes feedback loop!)
    non_cable_ins = [d for d in inputs if not _is_cable_output(str(d.get("name", ""))) and "vb-audio" not in str(d.get("name", "")).lower()]
    mic_dev = next((d for d in non_cable_ins if d.get("is_default_input")), None)
    if mic_dev is None:
        mic_dev = next(
            (
                d
                for d in non_cable_ins
                if any(k in str(d.get("name", "")).lower() for k in ("usb", "headset", "fifine", "hyperx", "microphone"))
            ),
            None,
        )
    if mic_dev is None and non_cable_ins:
        mic_dev = non_cable_ins[0]

    return {
        "mic_in_id": int(mic_dev["id"]) if mic_dev else None,
        "mic_in_name": str(mic_dev["name"]) if mic_dev else "",
        "discord_out_id": int(discord_dev["id"]) if discord_dev else None,
        "discord_out_name": str(discord_dev["name"]) if discord_dev else "",
        "monitor_out_id": int(monitor_dev["id"]) if monitor_dev else None,
        "monitor_out_name": str(monitor_dev["name"]) if monitor_dev else "",
        "has_vbcable": has_vbcable,
    }


# ---------------------------------------------------------------------------
# Pure Voice Mode State Machine
# ---------------------------------------------------------------------------

class VoiceModeState:
    """Two-way switch (Real Voice always flows unless PTT / Live Anna / clip is active)."""

    def __init__(self) -> None:
        self.live_enabled: bool = False
        self.ptt_recording: bool = False
        self.clip_playing: bool = False
        self.active_tts_label: str = ""

    def set_live(self, enabled: bool) -> None:
        self.live_enabled = bool(enabled)
        if enabled:
            self.ptt_recording = False

    def start_ptt(self) -> None:
        if self.live_enabled:
            self.live_enabled = False
        self.ptt_recording = True

    def stop_ptt(self) -> None:
        self.ptt_recording = False

    def set_clip_playing(self, playing: bool, label: str = "") -> None:
        self.clip_playing = bool(playing)
        self.active_tts_label = label if playing else ""

    def panic_stop(self) -> None:
        self.live_enabled = False
        self.ptt_recording = False
        self.clip_playing = False
        self.active_tts_label = ""

    @property
    def should_passthrough(self) -> bool:
        return (
            not self.live_enabled
            and not self.ptt_recording
            and not self.clip_playing
        )

    @property
    def mode_badge(self) -> tuple[str, str]:
        if self.ptt_recording:
            return "PTT ĐANG THU", "#ff4d79"
        if self.live_enabled:
            return "LIVE ANNA ON", "#a855f7"
        if self.clip_playing:
            return f"ĐANG PHÁT: {self.active_tts_label[:18]}", "#38bdf8"
        return "GIỌNG THẬT (THÔNG)", "#22c55e"


# ---------------------------------------------------------------------------
# Persistent Config & Soundboard Store
# ---------------------------------------------------------------------------

@dataclass
class DiscordAppConfig:
    server_url: str = DEFAULT_SERVER_URL
    mic_in_name: str = ""
    discord_out_name: str = ""
    monitor_out_name: str = ""
    discord_volume: float = 1.0
    monitor_enabled: bool = True
    monitor_volume: float = 0.75
    model_name: str = "anna_yanami_v2_cv"
    epoch: int = 250
    f0_method: str = "auto"
    eq_preset: str = "clear"
    pitch: int = 12
    index_rate: float = 0.35
    protect: float = 0.15
    volume_envelope: float = 0.20
    auto_sensitivity: bool = True
    gate_db: float = -46.0
    mic_gain_db: float = 6.0
    live_delay_ms: int = 550
    auto_gain_limiter: bool = True
    ptt_denoise: bool = True
    hotkey_ptt: str = "f7"
    hotkey_live: str = "f8"
    hotkey_monitor: str = "f9"
    hotkey_panic: str = "f10"
    tts_lang: str = "vietnamese"
    tts_speed: float = 1.05
    tts_history: list[dict[str, str]] = field(default_factory=list)


def load_discord_config(path: Path = CONFIG_PATH) -> DiscordAppConfig:
    defaults = DiscordAppConfig()
    if not path.is_file():
        return defaults
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return defaults
        if "live_delay_ms" not in raw and "live_chunk_sec" in raw:
            try:
                raw["live_delay_ms"] = max(240, min(900, int(round(float(raw["live_chunk_sec"]) * 1000.0))))
            except (ValueError, TypeError):
                pass
        known = {k: raw[k] for k in asdict(defaults).keys() if k in raw}
        cfg = DiscordAppConfig(**known)
        cfg.live_delay_ms = max(240, min(900, int(cfg.live_delay_ms)))
        if not isinstance(cfg.tts_history, list):
            cfg.tts_history = []
        cfg.tts_history = cfg.tts_history[:25]
        return cfg
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        return defaults


def save_discord_config(cfg: DiscordAppConfig, path: Path = CONFIG_PATH) -> None:
    cfg.tts_history = cfg.tts_history[:25]
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(asdict(cfg), ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


@dataclass
class SoundboardItem:
    id: str
    label: str
    kind: str  # "tts" | "file"
    text: str = ""
    language: str = "japanese"  # "japanese" | "vietnamese"
    filename: str = ""


def default_starter_soundboard() -> list[SoundboardItem]:
    return [
        SoundboardItem(id="jp_ehh", label="🇯🇵 Ehh?! Nani sore?!", kind="tts", text="えっ！？何それ！？", language="japanese"),
        SoundboardItem(id="jp_onaka", label="🇯🇵 Onaka suita~", kind="tts", text="お腹すいた〜！何か食べるものない？", language="japanese"),
        SoundboardItem(id="jp_majide", label="🇯🇵 Maji de?!", kind="tts", text="えー、マジで！？信じられないんだけど！", language="japanese"),
        SoundboardItem(id="jp_baka", label="🇯🇵 Baka!", kind="tts", text="もう、バカじゃないの！？", language="japanese"),
        SoundboardItem(id="jp_ohayou", label="🇯🇵 Ohayou~", kind="tts", text="おはよう！今日もいい一日にしようね！", language="japanese"),
        SoundboardItem(id="vn_hello", label="🇻🇳 Hello Ê tô!", kind="tts", text="Hello etou, Anna tới chơi cùng mọi người nè!", language="vietnamese"),
        SoundboardItem(id="vn_ancom", label="🇻🇳 Ăn cơm chưa?", kind="tts", text="Ê mấy bạn ơi, ăn cơm chưa đó, Anna đói bụng quá trời luôn nè!", language="vietnamese"),
        SoundboardItem(id="vn_dinh", label="🇻🇳 Đỉnh quá trời!", kind="tts", text="Trời ơi đỉnh quá trời luôn á, mọi người vỗ tay nhiệt liệt đi nào!", language="vietnamese"),
    ]


class SoundboardStore:
    """Manages starter + custom soundboard items and local WAV cache."""

    def __init__(self, json_path: Path = SOUNDBOARD_PATH, wav_dir: Path = SOUNDBOARD_DIR) -> None:
        self.json_path = Path(json_path)
        self.wav_dir = Path(wav_dir)
        self.wav_dir.mkdir(parents=True, exist_ok=True)
        self._items: list[SoundboardItem] = []
        self.load()

    def load(self) -> list[SoundboardItem]:
        if not self.json_path.is_file():
            self._items = default_starter_soundboard()
            self.save()
            return list(self._items)
        try:
            raw = json.loads(self.json_path.read_text(encoding="utf-8"))
            if not isinstance(raw, list):
                raise ValueError("Invalid soundboard format")
            loaded: list[SoundboardItem] = []
            for entry in raw:
                if not isinstance(entry, dict) or not entry.get("id") or not entry.get("label"):
                    continue
                loaded.append(
                    SoundboardItem(
                        id=str(entry["id"]),
                        label=str(entry["label"]),
                        kind=str(entry.get("kind") or "tts"),
                        text=str(entry.get("text") or ""),
                        language=str(entry.get("language") or "vietnamese"),
                        filename=str(entry.get("filename") or f"{entry['id']}.wav"),
                    )
                )
            self._items = loaded if loaded else default_starter_soundboard()
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            self._items = default_starter_soundboard()
        return list(self._items)

    def save(self) -> None:
        self.json_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.json_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps([asdict(it) for it in self._items], ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, self.json_path)

    def list_items(self) -> list[SoundboardItem]:
        return list(self._items)

    def get_item(self, item_id: str) -> Optional[SoundboardItem]:
        return next((it for it in self._items if it.id == item_id), None)

    def get_wav_path(self, item_id: str) -> Path:
        item = self.get_item(item_id)
        if item and item.filename:
            return self.wav_dir / item.filename
        return self.wav_dir / f"{item_id}.wav"

    def is_cached(self, item_id: str) -> bool:
        p = self.get_wav_path(item_id)
        return p.is_file() and p.stat().st_size > 44

    def add_text_item(self, label: str, text: str, language: str = "vietnamese") -> SoundboardItem:
        item_id = f"sb_{uuid.uuid4().hex[:8]}"
        item = SoundboardItem(
            id=item_id,
            label=label.strip()[:42] or text.strip()[:24],
            kind="tts",
            text=text.strip(),
            language=language,
            filename=f"{item_id}.wav",
        )
        self._items.append(item)
        self.save()
        return item

    def add_file_item(self, label: str, wav_bytes: bytes) -> SoundboardItem:
        item_id = f"file_{uuid.uuid4().hex[:8]}"
        filename = f"{item_id}.wav"
        dst = self.wav_dir / filename
        dst.write_bytes(wav_bytes)
        item = SoundboardItem(
            id=item_id,
            label=label.strip()[:42] or item_id,
            kind="file",
            text="",
            language="custom",
            filename=filename,
        )
        self._items.append(item)
        self.save()
        return item

    def delete_item(self, item_id: str) -> bool:
        prev_len = len(self._items)
        item = self.get_item(item_id)
        self._items = [it for it in self._items if it.id != item_id]
        if len(self._items) == prev_len:
            return False
        if item is not None:
            p = self.wav_dir / (item.filename or f"{item.id}.wav")
            p.unlink(missing_ok=True)
        self.save()
        return True


# ---------------------------------------------------------------------------
# Thread-Safe Mono Ring Buffer for Output Streams
# ---------------------------------------------------------------------------

class _Float32RingBuffer:
    def __init__(self, max_samples: int = OUTPUT_SR * 40) -> None:
        self._buf = np.zeros(int(max_samples), dtype=np.float32)
        self._cap = int(max_samples)
        self._read = 0
        self._write = 0
        self._count = 0
        self._lock = threading.Lock()

    def clear(self) -> None:
        with self._lock:
            self._read = 0
            self._write = 0
            self._count = 0

    def available(self) -> int:
        with self._lock:
            return self._count

    def push(self, samples: np.ndarray) -> None:
        x = np.asarray(samples, dtype=np.float32).reshape(-1)
        if x.size == 0:
            return
        with self._lock:
            if x.size >= self._cap:
                x = x[-self._cap :]
                self._buf[:] = x
                self._read = 0
                self._write = 0
                self._count = self._cap
                return
            overflow = (self._count + x.size) - self._cap
            if overflow > 0:
                self._read = (self._read + overflow) % self._cap
                self._count -= overflow
            first = min(x.size, self._cap - self._write)
            self._buf[self._write : self._write + first] = x[:first]
            rem = x.size - first
            if rem > 0:
                self._buf[0:rem] = x[first:]
            self._write = (self._write + x.size) % self._cap
            self._count += x.size

    def pop(self, n: int) -> np.ndarray:
        n = int(n)
        out = np.zeros(n, dtype=np.float32)
        with self._lock:
            take = min(n, self._count)
            if take == 0:
                return out
            first = min(take, self._cap - self._read)
            out[:first] = self._buf[self._read : self._read + first]
            rem = take - first
            if rem > 0:
                out[first:take] = self._buf[0:rem]
            self._read = (self._read + take) % self._cap
            self._count -= take
            return out


# ---------------------------------------------------------------------------
# Full 4-Mode Discord Voice Engine
# ---------------------------------------------------------------------------

class DiscordVoiceEngine:
    """Manages mic capture, dual outputs (VB-Cable + Monitor), PTT, Live RVC, Passthrough, TTS & Soundboard."""

    def __init__(
        self,
        config: DiscordAppConfig,
        soundboard: SoundboardStore,
        on_status: Optional[Callable[[str], None]] = None,
        on_soundboard_change: Optional[Callable[[], None]] = None,
        config_path: Optional[Path] = None,
    ) -> None:
        self.cfg = config
        self._config_path = config_path
        self.soundboard = soundboard
        self.on_status = on_status or (lambda _msg: None)
        self.on_soundboard_change = on_soundboard_change or (lambda: None)
        self._include_all_drivers: bool = False
        self._last_stream_error: str = ""

        self.mode = VoiceModeState()
        self.current_vu_db: float = -100.0
        self.effective_gate_db: float = float(config.gate_db)
        self.gate_open: bool = False
        self._last_mic_gain_db: float = max(0.0, min(18.0, float(config.mic_gain_db)))
        self.has_vbcable: bool = False
        self.last_latency_sec: float = 0.0
        self.capture_sr: int = CAPTURE_SR
        self.last_status_message: str = "Sẵn sàng (chưa mở stream mic)"
        self._hotkeys_enabled: bool = False
        self._hotkey_listener = None
        self._hk_ctrl_down: bool = False
        self._hk_ptt_held: bool = False
        self._hk_held_keys: set[str] = set()

        self._discord_buf = _Float32RingBuffer()
        self._monitor_buf = _Float32RingBuffer()
        self._gate = HighPassNoiseGate(sample_rate=CAPTURE_SR, gate_db=config.gate_db)
        self.sensitivity = AdaptiveInputSensitivity()
        bearer = os.getenv("ROOM_BRAIN_TOKEN", "").strip()
        default_hdrs = {"Authorization": f"Bearer {bearer}"} if bearer else {}
        self._http = httpx.Client(base_url=config.server_url.rstrip("/"), headers=default_hdrs, timeout=45.0)
        self._http_lock = threading.Lock()
        self._cancel_gen: int = 0

        # Audio streams
        self._in_stream = None
        self._discord_stream = None
        self._monitor_stream = None
        self._discord_ch = 2
        self._monitor_ch = 2
        self._devices: list[dict[str, Any]] = []
        self._active_ids: dict[str, Optional[int]] = {
            "mic_in_id": None,
            "discord_out_id": None,
            "monitor_out_id": None,
        }

        # PTT buffer
        self._ptt_frames: list[np.ndarray] = []
        self._ptt_lock = threading.Lock()

        # Live RVC streaming state (accumulate native capture_sr, resample ONCE per chunk)
        self._live_accum: list[np.ndarray] = []
        self._live_accum_samples = 0
        self._live_context = np.zeros(int(1.13 * RVC_SR), dtype=np.float32)
        self._live_hangover = 0
        self._live_stream_seq: int = 0
        self._live_job_queue: deque[tuple[np.ndarray, float, float, float, int, int]] = deque(maxlen=2)
        self._live_warm_key: tuple[str, int, str] = ("", -1, "")
        self._live_job_event = threading.Event()
        self._live_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._live_worker_thread = threading.Thread(target=self._live_worker_loop, daemon=True)
        self._live_worker_thread.start()

        # Clip playback watcher
        self._clip_watcher_thread = threading.Thread(target=self._clip_watch_loop, daemon=True)
        self._clip_watcher_thread.start()

    def _emit_status(self, msg: str) -> None:
        self.last_status_message = str(msg or "")
        try:
            self.on_status(msg)
        except Exception:
            pass

    @property
    def streams_active(self) -> bool:
        return bool(
            self._in_stream is not None
            or self._discord_stream is not None
            or self._monitor_stream is not None
        )

    def get_devices(self, include_all_drivers: Optional[bool] = None) -> dict[str, Any]:
        if include_all_drivers is not None and bool(include_all_drivers) != self._include_all_drivers:
            return self.refresh_devices(include_all_drivers=bool(include_all_drivers), reinit_portaudio=False)
        if not self._devices:
            return self.refresh_devices(reinit_portaudio=False)
        return {
            "devices": list(self._devices),
            "selected": dict(self._active_ids),
            "has_vbcable": self.has_vbcable,
            "include_all_drivers": self._include_all_drivers,
        }

    def get_config_dict(self) -> dict[str, Any]:
        return asdict(self.cfg)

    def get_level_meters(self) -> dict[str, Any]:
        badge_text, badge_color = self.mode.mode_badge
        return {
            "vu_db": round(float(self.current_vu_db), 1),
            "effective_gate_db": round(float(self.effective_gate_db), 1),
            "noise_floor_db": round(float(self.sensitivity.noise_floor_db), 1),
            "gate_open": bool(self.gate_open),
            "auto_sensitivity": bool(self.cfg.auto_sensitivity),
            "mode_badge": badge_text,
            "mode_color": badge_color,
            "live_enabled": bool(self.mode.live_enabled),
            "ptt_recording": bool(self.mode.ptt_recording),
            "clip_playing": bool(self.mode.clip_playing),
            "monitor_enabled": bool(self.cfg.monitor_enabled),
            "streams_active": self.streams_active,
            "last_latency_sec": round(float(self.last_latency_sec), 3),
            "status_message": self.last_status_message,
        }

    def get_status_snapshot(self) -> dict[str, Any]:
        badge_text, badge_color = self.mode.mode_badge
        return {
            "streams_active": self.streams_active,
            "hotkeys_enabled": self._hotkeys_enabled,
            "has_vbcable": bool(self.has_vbcable),
            "capture_sr": int(self.capture_sr),
            "mode_badge": badge_text,
            "mode_color": badge_color,
            "live_enabled": bool(self.mode.live_enabled),
            "ptt_recording": bool(self.mode.ptt_recording),
            "clip_playing": bool(self.mode.clip_playing),
            "active_tts_label": self.mode.active_tts_label,
            "passthrough": bool(self.mode.should_passthrough and self.streams_active),
            "monitor_enabled": bool(self.cfg.monitor_enabled),
            "vu_db": round(float(self.current_vu_db), 1),
            "effective_gate_db": round(float(self.effective_gate_db), 1),
            "noise_floor_db": round(float(self.sensitivity.noise_floor_db), 1),
            "gate_open": bool(self.gate_open),
            "last_latency_sec": round(float(self.last_latency_sec), 3),
            "live_window": compute_live_window_params(self.cfg.live_delay_ms),
            "status_message": self.last_status_message,
            "selected_devices": dict(self._active_ids),
        }

    def update_config(self, patch: dict[str, Any], *, save_path: Optional[Path] = None, restart_if_needed: bool = True) -> dict[str, Any]:
        if not isinstance(patch, dict):
            return self.get_config_dict()
        device_keys = {"mic_in_name", "discord_out_name", "monitor_out_name"}
        dev_changed = False
        allowed_fields = set(asdict(self.cfg).keys())
        def _finite_float(key_name: str, val: Any) -> float:
            if isinstance(val, bool):
                raise ValueError(f"Invalid numeric value for '{key_name}'")
            try:
                num = float(val)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Invalid numeric value for '{key_name}'") from exc
            if not math.isfinite(num):
                raise ValueError(f"Non-finite numeric value for '{key_name}'")
            return num

        for k, v in patch.items():
            if k not in allowed_fields or v is None:
                continue
            if k in device_keys:
                s = str(v)
                if getattr(self.cfg, k) != s:
                    setattr(self.cfg, k, s)
                    dev_changed = True
            elif k == "live_delay_ms":
                self.cfg.live_delay_ms = max(280, min(900, int(round(_finite_float(k, v)))))
            elif k == "pitch":
                self.cfg.pitch = max(-16, min(16, int(round(_finite_float(k, v)))))
            elif k == "epoch":
                self.cfg.epoch = max(0, min(5000, int(round(_finite_float(k, v)))))
            elif k in ("discord_volume", "monitor_volume"):
                setattr(self.cfg, k, max(0.0, min(2.0, _finite_float(k, v))))
            elif k in ("index_rate", "volume_envelope"):
                setattr(self.cfg, k, max(0.0, min(1.0, _finite_float(k, v))))
            elif k == "protect":
                self.cfg.protect = max(0.0, min(0.5, _finite_float(k, v)))
            elif k == "gate_db":
                self.cfg.gate_db = max(-70.0, min(-10.0, _finite_float(k, v)))
            elif k == "mic_gain_db":
                self.cfg.mic_gain_db = max(0.0, min(18.0, _finite_float(k, v)))
            elif k == "tts_speed":
                self.cfg.tts_speed = max(0.65, min(1.40, round(_finite_float(k, v), 2)))
            elif k in ("monitor_enabled", "auto_sensitivity", "auto_gain_limiter", "ptt_denoise"):
                setattr(self.cfg, k, bool(v))
                if k == "monitor_enabled" and not bool(v):
                    self._monitor_buf.clear()
            elif k in ("hotkey_ptt", "hotkey_live", "hotkey_monitor", "hotkey_panic"):
                hk = str(v).strip().lower()[:24]
                if hk:
                    setattr(self.cfg, k, hk)
            elif k in ("model_name", "f0_method", "eq_preset", "tts_lang"):
                setattr(self.cfg, k, str(v).strip()[:64])
        target_save_path = save_path if save_path is not None else (self._config_path or CONFIG_PATH)
        try:
            save_discord_config(self.cfg, path=target_save_path)
        except OSError:
            pass
        if dev_changed:
            was_active = self.streams_active
            if restart_if_needed and was_active:
                self.stop_streams()
            self.refresh_devices()
            if restart_if_needed and was_active:
                self.start_streams()
        return self.get_config_dict()

    def save_config(self) -> None:
        save_discord_config(self.cfg, path=self._config_path or CONFIG_PATH)

    def set_live(self, enabled: bool) -> bool:
        if bool(enabled) == bool(self.mode.live_enabled):
            return self.mode.live_enabled
        return self.toggle_live()

    def set_monitor(self, enabled: bool) -> bool:
        if bool(enabled) == bool(self.cfg.monitor_enabled):
            return bool(self.cfg.monitor_enabled)
        return self.toggle_monitor()

    @staticmethod
    def _normalize_pynput_key(key: Any) -> str:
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

    def start_hotkeys(self) -> bool:
        if self._hotkey_listener is not None:
            self._hotkeys_enabled = True
            return True
        try:
            from pynput import keyboard
        except Exception as exc:
            self._emit_status(f"⚠ Không bật được hotkey toàn cục: {exc}")
            return False

        def _on_press(key):
            k = self._normalize_pynput_key(key)
            if not k:
                return
            if k == "ctrl":
                self._hk_ctrl_down = True
                return
            if k in self._hk_held_keys:
                return
            self._hk_held_keys.add(k)
            if self._hk_ctrl_down and k in ("1", "2", "3", "4", "5", "6", "7", "8"):
                idx = int(k) - 1
                items = self.soundboard.list_items()
                if idx < len(items):
                    self.play_soundboard_item(items[idx].id)
                return
            if k == self.cfg.hotkey_ptt.lower():
                if not self._hk_ptt_held:
                    if not self.streams_active or self._in_stream is None:
                        if not self.start_streams():
                            return
                    self._hk_ptt_held = True
                    self.start_ptt()
            elif k == self.cfg.hotkey_live.lower():
                if not self.mode.live_enabled and (not self.streams_active or self._in_stream is None):
                    if not self.start_streams():
                        return
                self.toggle_live()
            elif k == self.cfg.hotkey_monitor.lower():
                self.toggle_monitor()
            elif k == self.cfg.hotkey_panic.lower():
                self.panic_stop()

        def _on_release(key):
            k = self._normalize_pynput_key(key)
            if not k:
                return
            self._hk_held_keys.discard(k)
            if k == "ctrl":
                self._hk_ctrl_down = False
            elif k == self.cfg.hotkey_ptt.lower() and self._hk_ptt_held:
                self._hk_ptt_held = False
                self.stop_ptt_and_send()

        listener = keyboard.Listener(on_press=_on_press, on_release=_on_release)
        listener.daemon = True
        listener.start()
        self._hotkey_listener = listener
        self._hotkeys_enabled = True
        return True

    def stop_hotkeys(self) -> None:
        self._hotkeys_enabled = False
        listener = self._hotkey_listener
        self._hotkey_listener = None
        if listener is not None:
            try:
                listener.stop()
            except Exception:
                pass

    def _bump_gen(self) -> int:
        self._cancel_gen += 1
        return self._cancel_gen

    def refresh_devices(
        self,
        include_all_drivers: Optional[bool] = None,
        *,
        reinit_portaudio: bool = True,
    ) -> dict[str, Any]:
        if include_all_drivers is not None:
            self._include_all_drivers = bool(include_all_drivers)

        def _do_refresh() -> list[dict[str, Any]]:
            if reinit_portaudio and not self.streams_active:
                try:
                    import sounddevice as sd

                    term = getattr(sd, "_terminate", None)
                    init = getattr(sd, "_initialize", None)
                    if callable(term) and callable(init):
                        term()
                        init()
                except Exception:
                    pass
            return list_audio_devices(include_all_drivers=self._include_all_drivers)

        self._devices = _run_in_audio_thread(_do_refresh)
        auto = select_default_devices(self._devices)
        self.has_vbcable = bool(auto["has_vbcable"])

        def _resolve(saved_name: str, kind: str, fallback_id: Optional[int], fallback_name: str):
            if saved_name:
                hit = next(
                    (d for d in self._devices if d["kind"] == kind and d["name"] == saved_name),
                    None,
                )
                if hit is not None:
                    return int(hit["id"]), str(hit["name"])
            return fallback_id, fallback_name

        mic_id, mic_name = _resolve(self.cfg.mic_in_name, "input", auto["mic_in_id"], auto["mic_in_name"])
        disc_id, disc_name = _resolve(self.cfg.discord_out_name, "output", auto["discord_out_id"], auto["discord_out_name"])
        mon_id, mon_name = _resolve(self.cfg.monitor_out_name, "output", auto["monitor_out_id"], auto["monitor_out_name"])

        self.cfg.mic_in_name = mic_name
        self.cfg.discord_out_name = disc_name
        self.cfg.monitor_out_name = mon_name
        self._active_ids = {
            "mic_in_id": mic_id,
            "discord_out_id": disc_id,
            "monitor_out_id": mon_id,
        }
        return {
            "devices": self._devices,
            "selected": dict(self._active_ids),
            "has_vbcable": self.has_vbcable,
            "include_all_drivers": self._include_all_drivers,
        }

    def _stop_streams_on_audio_thread(self) -> None:
        for attr in ("_in_stream", "_discord_stream", "_monitor_stream"):
            st = getattr(self, attr, None)
            setattr(self, attr, None)
            if st is not None:
                try:
                    st.stop()
                    st.close()
                except Exception:
                    pass
        self._discord_buf.clear()
        self._monitor_buf.clear()
        self.mode.set_clip_playing(False)

    def stop_streams(self) -> None:
        _run_in_audio_thread(self._stop_streams_on_audio_thread)

    def _open_output_stream(self, dev_id: Optional[int], ring: _Float32RingBuffer, vol_attr: str, label: str):
        import sounddevice as sd

        if dev_id is None:
            return None, 2
        info = sd.query_devices(dev_id)
        max_ch = int(info.get("max_output_channels", 0))
        if max_ch <= 0:
            return None, 2
        ch = min(2, max_ch)

        def _cb(outdata, frames, _time_info, _status):
            mono = ring.pop(frames)
            vol = float(getattr(self.cfg, vol_attr, 1.0))
            if vol != 1.0:
                mono = mono * vol
            np.clip(mono, -1.0, 1.0, out=mono)
            if outdata.shape[1] == 1:
                outdata[:, 0] = mono
            else:
                outdata[:, 0] = mono
                outdata[:, 1] = mono

        stream = sd.OutputStream(
            device=dev_id,
            samplerate=OUTPUT_SR,
            blocksize=BLOCK_SIZE,
            channels=ch,
            dtype="float32",
            callback=_cb,
        )
        stream.start()
        return stream, ch

    def start_streams(self) -> bool:
        def _do_start() -> bool:
            import sounddevice as sd

            self._stop_streams_on_audio_thread()
            if not self._devices:
                self.refresh_devices(reinit_portaudio=False)

            errors: list[str] = []
            # Discord VB-Cable Output
            disc_id = self._active_ids.get("discord_out_id")
            if disc_id is not None:
                try:
                    self._discord_stream, self._discord_ch = self._open_output_stream(
                        disc_id, self._discord_buf, "discord_volume", "Discord"
                    )
                except Exception as exc:
                    errors.append(f"Discord VB-Cable: {exc}")

            # Monitor Headphones Output
            mon_id = self._active_ids.get("monitor_out_id")
            if mon_id is not None:
                try:
                    self._monitor_stream, self._monitor_ch = self._open_output_stream(
                        mon_id, self._monitor_buf, "monitor_volume", "Monitor"
                    )
                except Exception as exc:
                    errors.append(f"Monitor: {exc}")

            # Mic Input Stream (native 48kHz with fallback to device default_samplerate)
            mic_id = self._active_ids.get("mic_in_id")
            if mic_id is not None:
                try:
                    info = sd.query_devices(mic_id)
                    fallback_sr = int(round(float(info.get("default_samplerate", 48000.0))))
                    tried = [CAPTURE_SR] if fallback_sr == CAPTURE_SR else [CAPTURE_SR, fallback_sr]
                    last_err = None
                    for sr in tried:
                        try:
                            self.capture_sr = sr
                            self._gate = HighPassNoiseGate(sample_rate=sr, gate_db=self.cfg.gate_db)
                            in_stream = sd.InputStream(
                                device=mic_id,
                                samplerate=sr,
                                blocksize=max(160, int(round(sr * 0.01))),
                                channels=1,
                                dtype="float32",
                                callback=self._input_callback,
                            )
                            in_stream.start()
                            self._in_stream = in_stream
                            last_err = None
                            break
                        except Exception as exc:
                            last_err = exc
                    if last_err is not None:
                        errors.append(f"Mic: {last_err}")
                except Exception as exc:
                    errors.append(f"Mic: {exc}")

            if errors:
                self._last_stream_error = " | ".join(errors)
                self._emit_status("⚠ Lỗi mở thiết bị âm thanh: " + self._last_stream_error)
            elif not self.streams_active:
                self._last_stream_error = "Không tìm thấy thiết bị âm thanh hợp lệ."
                self._emit_status("⚠ " + self._last_stream_error)
            elif not self.has_vbcable:
                self._last_stream_error = ""
                self._emit_status("⚠ Chưa cài VB-Cable — âm thanh đang phát ra Monitor để bạn nghe thử.")
            else:
                self._last_stream_error = ""
                self._emit_status(f"Sẵn sàng · Mic {self.capture_sr}Hz → VB-Cable + Monitor")
            return bool(self.streams_active and not errors)

        return bool(_run_in_audio_thread(_do_start))

    def _input_callback(self, indata, _frames, _time_info, _status) -> None:
        raw = indata[:, 0].copy()
        dt_sec = float(raw.shape[0]) / float(max(1, self.capture_sr))
        gain_db = max(0.0, min(18.0, float(self.cfg.mic_gain_db)))
        if abs(gain_db - self._last_mic_gain_db) >= 0.5:
            delta_db = gain_db - self._last_mic_gain_db
            self._last_mic_gain_db = gain_db
            self.sensitivity.noise_floor_db = max(-78.0, min(-40.0, self.sensitivity.noise_floor_db + delta_db))
        gain_lin = db_to_linear(gain_db)
        boosted = np.clip(raw * gain_lin, -1.0, 1.0).astype(np.float32, copy=False) if gain_lin > 1.001 else raw
        _gated, level_db, _hp_open = self._gate.process(boosted, gate_db=self.effective_gate_db)
        eff_db, is_open = self.sensitivity.update(
            level_db,
            dt_sec=dt_sec,
            auto_enabled=bool(self.cfg.auto_sensitivity),
            manual_gate_db=float(self.cfg.gate_db),
        )
        self.current_vu_db = level_db
        self.effective_gate_db = eff_db
        self.gate_open = is_open

        # Real voice passthrough -> Discord ONLY, raw & gate-free so Discord Krisp handles denoising
        if self.mode.should_passthrough and self._discord_stream is not None:
            out_48 = raw if self.capture_sr == OUTPUT_SR else resample_mono_f32(raw, self.capture_sr, OUTPUT_SR)
            np.clip(out_48, -1.0, 1.0, out=out_48)
            self._discord_buf.push(out_48)

        # PTT recording buffer (native capture_sr; resampled ONCE on release for zero block artifacts)
        if self.mode.ptt_recording:
            with self._ptt_lock:
                self._ptt_frames.append(boosted)

        # Live streaming chunk accumulator (native capture_sr; resampled ONCE per chunk for zero block artifacts)
        if self.mode.live_enabled:
            lp = compute_live_window_params(self.cfg.live_delay_ms)
            chunk_target_16k = max(1600, (int(round(lp["chunk_sec"] * RVC_SR)) // 160) * 160)
            chunk_target_cap = max(1600, int(round((float(chunk_target_16k) / RVC_SR) * self.capture_sr)))
            ctx_len = max(1600, (int(round(lp["context_sec"] * RVC_SR)) // 160) * 160)
            notify_worker = False
            with self._live_lock:
                if not self.mode.live_enabled:
                    return
                if self._live_context.shape[0] != ctx_len:
                    new_ctx = np.zeros(ctx_len, dtype=np.float32)
                    copy_n = min(ctx_len, self._live_context.shape[0])
                    if copy_n > 0:
                        new_ctx[-copy_n:] = self._live_context[-copy_n:]
                    self._live_context = new_ctx
                self._live_accum.append(boosted)
                self._live_accum_samples += int(boosted.shape[0])
                if self._live_accum_samples >= chunk_target_cap:
                    buf = np.concatenate(self._live_accum)
                    new_chunk_cap = buf[:chunk_target_cap]
                    leftover = buf[chunk_target_cap:]
                    self._live_accum = [leftover] if leftover.size > 0 else []
                    self._live_accum_samples = int(leftover.shape[0])

                    new_chunk = (
                        resample_mono_f32(new_chunk_cap, self.capture_sr, RVC_SR)
                        if self.capture_sr != RVC_SR
                        else new_chunk_cap
                    )
                    if new_chunk.shape[0] > chunk_target_16k:
                        new_chunk = new_chunk[:chunk_target_16k]
                    elif new_chunk.shape[0] < chunk_target_16k:
                        new_chunk = np.pad(new_chunk, (0, chunk_target_16k - new_chunk.shape[0]), mode="constant")

                    full_win = np.concatenate([self._live_context, new_chunk])
                    self._live_context = full_win[-ctx_len:].copy()

                    # Use loudest 25ms frame RMS so short words inside a longer chunk are NEVER dropped
                    chunk_active_db = max_frame_rms_db(new_chunk, sr=RVC_SR, frame_ms=25.0)
                    if chunk_active_db >= float(self.effective_gate_db) - 1.5:
                        self._live_hangover = 1
                        active = True
                    elif self._live_hangover > 0:
                        self._live_hangover -= 1
                        active = True
                    else:
                        active = False

                    self._live_stream_seq += 1
                    seq = self._live_stream_seq
                    if active:
                        gen = self._cancel_gen
                        self._live_job_queue.append(
                            (
                                full_win.astype(np.float32, copy=True),
                                float(chunk_target_16k) / RVC_SR,
                                float(lp["pad_sec"]),
                                float(lp["fade_sec"]),
                                gen,
                                seq,
                            )
                        )
                        notify_worker = True
            if notify_worker:
                self._live_job_event.set()

    def _warmup_live_model(self, gen: int) -> None:
        model = str(self.cfg.model_name)
        epoch = int(self.cfg.epoch)
        f0 = resolve_f0_method(self.cfg.f0_method, "live")
        key = (model, epoch, f0)
        if self._live_warm_key == key:
            return
        self._emit_status(f"⏳ Đang nạp GPU cho Live Anna ({model} e{epoch} · {f0}) — chờ xíu rồi nói...")
        try:
            silent = np.zeros(int(1.0 * RVC_SR), dtype="<f4").tobytes()
            with self._http_lock:
                resp = self._http.post(
                    "/rvc-stream-chunk",
                    params={
                        "keep_sec": "0.200",
                        "pad_sec": "0.150",
                        "model_name": model,
                        "epoch": epoch,
                        "pitch": int(self.cfg.pitch),
                        "protect": float(self.cfg.protect),
                        "index_rate": float(self.cfg.index_rate),
                        "volume_envelope": float(self.cfg.volume_envelope),
                        "f0_method": f0,
                    },
                    content=silent,
                    headers={"Content-Type": "application/octet-stream"},
                    timeout=90.0,
                )
            if gen != self._cancel_gen or not self.mode.live_enabled:
                return
            if resp.status_code == 200:
                self._live_warm_key = key
                self._emit_status(f"✅ Live Anna SẴN SÀNG ({self.cfg.live_delay_ms}ms · {f0}) — nói đi!")
            else:
                self._emit_status(f"⚠ Warmup GPU lỗi HTTP {resp.status_code}: {resp.text[:120]}")
        except Exception as exc:
            self._emit_status(f"⚠ Warmup GPU lỗi: {exc}")

    def _live_worker_loop(self) -> None:
        prev_tail: Optional[np.ndarray] = None
        last_gen = -1
        last_seq = -1
        while not self._stop_event.is_set():
            self._live_job_event.wait(timeout=0.25)
            with self._live_lock:
                job = self._live_job_queue.popleft() if self._live_job_queue else None
                if not self._live_job_queue:
                    self._live_job_event.clear()
            if job is None:
                continue
            win_16k, chunk_sec, pad_sec, fade_sec, gen, seq = job
            if not self.mode.live_enabled or gen != self._cancel_gen:
                prev_tail = None
                continue
            fade_samples = int(round(fade_sec * OUTPUT_SR))
            keep_sec = min(4.8, chunk_sec + fade_sec)
            f0_live = resolve_f0_method(self.cfg.f0_method, "live")
            params = {
                "keep_sec": f"{keep_sec:.3f}",
                "pad_sec": f"{pad_sec:.3f}",
                "model_name": self.cfg.model_name,
                "epoch": int(self.cfg.epoch),
                "pitch": int(self.cfg.pitch),
                "protect": float(self.cfg.protect),
                "index_rate": float(self.cfg.index_rate),
                "volume_envelope": float(self.cfg.volume_envelope),
                "f0_method": f0_live,
            }
            try:
                t0 = time.perf_counter()
                with self._http_lock:
                    resp = self._http.post(
                        "/rvc-stream-chunk",
                        params=params,
                        content=win_16k.astype("<f4", copy=False).tobytes(),
                        headers={"Content-Type": "application/octet-stream"},
                        timeout=30.0,
                    )
                if gen != self._cancel_gen or not self.mode.live_enabled:
                    prev_tail = None
                    continue
                if resp.status_code != 200:
                    prev_tail = None
                    self._emit_status(f"⚠ Live RVC lỗi HTTP {resp.status_code}: {resp.text[:120]}")
                    continue
                self._live_warm_key = (str(self.cfg.model_name), int(self.cfg.epoch), f0_live)
                sr = int(resp.headers.get("X-Sample-Rate", str(OUTPUT_SR)))
                out_pcm = np.frombuffer(resp.content, dtype="<f4").copy()
                if sr != OUTPUT_SR:
                    out_pcm = resample_mono_f32(out_pcm, sr, OUTPUT_SR)
                if self.cfg.auto_gain_limiter:
                    out_pcm = apply_autogain_limiter(out_pcm)
                if gen != last_gen or seq != last_seq + 1:
                    prev_tail = None
                target_len = int(round(chunk_sec * OUTPUT_SR))
                if out_pcm.shape[0] > fade_samples:
                    body_and_fade = crossfade_append(prev_tail, out_pcm, fade_samples)
                    if body_and_fade.shape[0] > target_len:
                        emit = body_and_fade[:target_len]
                        prev_tail = body_and_fade[target_len:].copy()
                    else:
                        emit = body_and_fade
                        prev_tail = None
                else:
                    emit = out_pcm
                    prev_tail = None
                last_gen = gen
                last_seq = seq

                self.last_latency_sec = time.perf_counter() - t0
                self._push_anna_output(emit)
            except Exception as exc:
                prev_tail = None
                self._emit_status(f"⚠ Live RVC lỗi: {exc}")

    def _clip_watch_loop(self) -> None:
        while not self._stop_event.is_set():
            if self.mode.clip_playing:
                if self._discord_buf.available() == 0 and self._monitor_buf.available() == 0:
                    self.mode.set_clip_playing(False)
            time.sleep(0.08)

    def _push_anna_output(self, pcm_48k: np.ndarray) -> bool:
        if pcm_48k.size == 0:
            return False
        pushed = False
        if self._discord_stream is not None:
            self._discord_buf.push(pcm_48k)
            pushed = True
        if self.cfg.monitor_enabled and self._monitor_stream is not None:
            self._monitor_buf.push(pcm_48k)
            pushed = True
        return pushed

    @staticmethod
    def _write_wav_atomic(path: Path, data: bytes) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:6]}.tmp")
        try:
            tmp.write_bytes(data)
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)

    # ------------------------------------------------------------------
    # User Actions (Hotkeys & UI Buttons)
    # ------------------------------------------------------------------

    def toggle_monitor(self) -> bool:
        nxt = not bool(self.cfg.monitor_enabled)
        self.cfg.monitor_enabled = nxt
        if not nxt:
            self._monitor_buf.clear()
        try:
            self.save_config()
        except OSError:
            pass
        self._emit_status("🎧 Monitor tai nghe BẬT (nghe lại giọng Anna)" if nxt else "🎧 Monitor tai nghe TẮT")
        return nxt

    def toggle_live(self) -> bool:
        nxt = not self.mode.live_enabled
        if nxt and (not self.streams_active or self._in_stream is None):
            self.mode.set_live(False)
            detail = self._last_stream_error or ("chưa mở được Micro đầu vào" if self.streams_active else "")
            self._emit_status(
                "⚠ Không thể bật Live Anna vì chưa mở được thiết bị âm thanh."
                + (f" ({detail})" if detail else "")
            )
            return False
        with self._live_lock:
            self._live_accum.clear()
            self._live_accum_samples = 0
            self._live_context[:] = 0.0
            self._live_hangover = 0
            self._live_job_queue.clear()
            self._live_stream_seq += 1
        gen = self._bump_gen()
        if nxt:
            lp = compute_live_window_params(self.cfg.live_delay_ms)
            self.mode.set_live(True)
            f0_live = resolve_f0_method(self.cfg.f0_method, "live")
            if self._live_warm_key != (str(self.cfg.model_name), int(self.cfg.epoch), f0_live):
                threading.Thread(target=self._warmup_live_model, args=(gen,), daemon=True).start()
            else:
                self._emit_status(f"Live Anna BẬT ({lp['delay_ms']}ms · {lp['tier_label']} · {f0_live})")
        else:
            self.mode.set_live(False)
            self._emit_status("Live Anna TẮT → Giọng thật thông thẳng")
        return nxt

    def start_ptt(self) -> None:
        if self.mode.ptt_recording:
            return
        with self._ptt_lock:
            self._ptt_frames.clear()
        self.mode.start_ptt()
        self._emit_status("🎙 Đang thu PTT Anna... (thả phím để gửi)")

    def stop_ptt_and_send(self) -> None:
        if not self.mode.ptt_recording:
            return
        self.mode.stop_ptt()
        with self._ptt_lock:
            frames = list(self._ptt_frames)
            self._ptt_frames.clear()
        if not frames:
            self._emit_status("PTT trống, bỏ qua.")
            return
        raw_cap = np.concatenate(frames).astype(np.float32, copy=False)
        pcm_16 = resample_mono_f32(raw_cap, self.capture_sr, RVC_SR) if self.capture_sr != RVC_SR else raw_cap
        if pcm_16.shape[0] < int(0.18 * RVC_SR):
            self._emit_status("Câu nói quá ngắn (<0.18s), bỏ qua.")
            return
        gen = self._cancel_gen
        self._emit_status(f"Đang chuyển giọng Anna ({pcm_16.shape[0] / RVC_SR:.1f}s)...")
        threading.Thread(target=self._run_ptt_convert, args=(pcm_16, gen), daemon=True).start()

    def _run_ptt_convert(self, pcm_16: np.ndarray, gen: int) -> None:
        try:
            t0 = time.perf_counter()
            if self.cfg.auto_gain_limiter:
                pcm_16 = apply_autogain_limiter(pcm_16, target_rms=0.14, max_gain_db=14.0, ceiling=0.92)
            wav_in = f32_to_wav_bytes(pcm_16, sr=RVC_SR)
            params = {
                "ext": "wav",
                "model_name": self.cfg.model_name,
                "epoch": int(self.cfg.epoch),
                "pitch": int(self.cfg.pitch),
                "protect": float(self.cfg.protect),
                "index_rate": float(self.cfg.index_rate),
                "volume_envelope": float(self.cfg.volume_envelope),
                "eq_preset": str(self.cfg.eq_preset),
                "f0_method": resolve_f0_method(self.cfg.f0_method, "ptt"),
                "denoise": "true" if self.cfg.ptt_denoise else "false",
            }
            with self._http_lock:
                resp = self._http.post(
                    "/rvc-convert",
                    params=params,
                    content=wav_in,
                    headers={"Content-Type": "audio/wav"},
                )
            if gen != self._cancel_gen:
                return
            if resp.status_code != 200:
                self._emit_status(f"⚠ PTT lỗi HTTP {resp.status_code}: {resp.text[:140]}")
                return
            out_48 = wav_bytes_to_f32(resp.content, target_sr=OUTPUT_SR)
            if self.cfg.auto_gain_limiter:
                out_48 = apply_autogain_limiter(out_48)
            self.last_latency_sec = time.perf_counter() - t0
            if self._push_anna_output(out_48):
                self.mode.set_clip_playing(True, "PTT Anna")
            self._emit_status(f"🔊 Đã phát PTT Anna ({self.last_latency_sec:.2f}s)")
        except Exception as exc:
            self._emit_status(f"⚠ PTT lỗi: {exc}")

    def panic_stop(self) -> None:
        self._bump_gen()
        self.mode.panic_stop()
        with self._ptt_lock:
            self._ptt_frames.clear()
        with self._live_lock:
            self._live_job_queue.clear()
            self._live_accum.clear()
            self._live_accum_samples = 0
            self._live_context[:] = 0.0
            self._live_hangover = 0
            self._live_stream_seq += 1
        self._discord_buf.clear()
        self._monitor_buf.clear()
        self._emit_status("🛑 Panic Stop: Đã ngắt toàn bộ âm thanh & Live Anna.")

    def test_monitor_tone(self) -> None:
        if self._monitor_stream is None:
            self._emit_status("⚠ Chưa mở được loa Monitor.")
            return
        t = np.linspace(0.0, 0.35, int(0.35 * OUTPUT_SR), endpoint=False, dtype=np.float32)
        env = np.hanning(t.size).astype(np.float32)
        tone = (0.18 * np.sin(2.0 * np.pi * 523.25 * t) * env).astype(np.float32)
        self._monitor_buf.push(tone)
        self._emit_status("🔔 Đã phát tiếng beep thử ra loa Monitor.")

    def _synthesize_tts_wav(self, text: str, language: str, speed: Optional[float] = None) -> bytes:
        is_ja = language.lower().startswith("ja")
        payload: dict[str, Any] = {
            "text": text.strip(),
            "preset": "playful",
            "language": "japanese" if is_ja else "vietnamese",
            "speed": float(speed if speed is not None else self.cfg.tts_speed),
        }
        if is_ja:
            payload.update(
                {
                    "base_voice": "edge_ja_nanami",
                    "model_name": self.cfg.model_name,
                    "epoch": int(self.cfg.epoch),
                    "pitch": 0,
                    "index_rate": 0.75,
                    "protect": 0.25,
                    "volume_envelope": 0.20,
                    "eq_preset": "raw",
                    "f0_method": "rmvpe",
                }
            )
        else:
            # Use user's saved default Vietnamese preset (myduyen e250 clear)
            payload["base_voice"] = "myduyen"
        with self._http_lock:
            resp = self._http.post("/tts", json=payload, timeout=90.0)
        if resp.status_code != 200:
            raise RuntimeError(f"TTS HTTP {resp.status_code}: {resp.text[:160]}")
        return resp.content

    def speak_tts(self, text: str, language: str = "vietnamese", speed: Optional[float] = None) -> None:
        clean = text.strip()
        if not clean:
            return
        gen = self._cancel_gen
        self._emit_status(f"Đang tạo giọng TTS ({'JP' if language.startswith('ja') else 'VN'})...")

        def _worker():
            try:
                t0 = time.perf_counter()
                wav_bytes = self._synthesize_tts_wav(clean, language, speed=speed)
                if gen != self._cancel_gen:
                    return
                out_48 = wav_bytes_to_f32(wav_bytes, target_sr=OUTPUT_SR)
                if self.cfg.auto_gain_limiter:
                    out_48 = apply_autogain_limiter(out_48)
                self.last_latency_sec = time.perf_counter() - t0
                if self._push_anna_output(out_48):
                    self.mode.set_clip_playing(True, clean[:18])
                self._emit_status(f"🔊 Đang đọc TTS ({self.last_latency_sec:.2f}s)")
            except Exception as exc:
                self._emit_status(f"⚠ TTS lỗi: {exc}")

        threading.Thread(target=_worker, daemon=True).start()

    def play_soundboard_item(self, item_id: str, force_regen: bool = False) -> None:
        item = self.soundboard.get_item(item_id)
        if item is None:
            return
        gen = self._cancel_gen

        def _worker():
            try:
                wav_path = self.soundboard.get_wav_path(item.id)
                if (force_regen and item.kind == "tts") or not wav_path.is_file() or wav_path.stat().st_size <= 44:
                    if item.kind != "tts":
                        self._emit_status(f"⚠ Không tìm thấy file cho '{item.label}'.")
                        return
                    self._emit_status(f"⏳ Đang tạo mẫu Soundboard '{item.label}'...")
                    wav_bytes = self._synthesize_tts_wav(item.text, item.language, speed=1.0)
                    self._write_wav_atomic(wav_path, wav_bytes)
                    self.on_soundboard_change()
                if gen != self._cancel_gen:
                    return
                wav_bytes = wav_path.read_bytes()
                out_48 = wav_bytes_to_f32(wav_bytes, target_sr=OUTPUT_SR)
                if self.cfg.auto_gain_limiter:
                    out_48 = apply_autogain_limiter(out_48)
                if self._push_anna_output(out_48):
                    self.mode.set_clip_playing(True, item.label)
                self._emit_status(f"⚡ Soundboard: {item.label}")
            except Exception as exc:
                self._emit_status(f"⚠ Soundboard lỗi: {exc}")

        threading.Thread(target=_worker, daemon=True).start()

    def precache_soundboard_item(self, item_id: str, force_regen: bool = False) -> None:
        """Synthesize and cache a single TTS soundboard item silently (without playing live into Discord)."""
        item = self.soundboard.get_item(item_id)
        if item is None or item.kind != "tts":
            return

        def _worker():
            try:
                wav_path = self.soundboard.get_wav_path(item.id)
                if force_regen or not wav_path.is_file() or wav_path.stat().st_size <= 44:
                    self._emit_status(f"⏳ Đang pre-cache Soundboard '{item.label}'...")
                    wav_bytes = self._synthesize_tts_wav(item.text, item.language, speed=1.0)
                    self._write_wav_atomic(wav_path, wav_bytes)
                    self.on_soundboard_change()
                    self._emit_status(f"✅ Đã sẵn sàng nút Soundboard '{item.label}' (0ms).")
            except Exception as exc:
                self._emit_status(f"⚠ Pre-cache '{item.label}' lỗi: {exc}")

        threading.Thread(target=_worker, daemon=True).start()

    def precache_all_soundboard(self) -> None:
        def _worker():
            items = [it for it in self.soundboard.list_items() if it.kind == "tts"]
            total = len(items)
            done = 0
            for it in items:
                if self._stop_event.is_set():
                    break
                p = self.soundboard.get_wav_path(it.id)
                if p.is_file() and p.stat().st_size > 44:
                    done += 1
                    continue
                self._emit_status(f"⏳ Pre-cache ({done + 1}/{total}): {it.label}")
                try:
                    wav_bytes = self._synthesize_tts_wav(it.text, it.language, speed=1.0)
                    self._write_wav_atomic(p, wav_bytes)
                    done += 1
                    self.on_soundboard_change()
                except Exception as exc:
                    self._emit_status(f"⚠ Lỗi tạo '{it.label}': {exc}")
            self._emit_status(f"✅ Đã sẵn sàng {done}/{total} nút Soundboard (0ms).")

        threading.Thread(target=_worker, daemon=True).start()

    def import_audio_clip_sync(self, label: str, src_path: Path, run_rvc: bool = False):
        """Synchronously convert/normalize and save an audio file into the soundboard."""
        raw_bytes = Path(src_path).read_bytes()
        ext = Path(src_path).suffix.lstrip(".").lower() or "wav"
        if run_rvc:
            self._emit_status(f"Đang chuyển giọng Anna cho '{label}'...")
            params = {
                "ext": ext,
                "model_name": self.cfg.model_name,
                "epoch": int(self.cfg.epoch),
                "pitch": int(self.cfg.pitch),
                "protect": float(self.cfg.protect),
                "index_rate": float(self.cfg.index_rate),
                "volume_envelope": float(self.cfg.volume_envelope),
                "eq_preset": str(self.cfg.eq_preset),
                "f0_method": resolve_f0_method(self.cfg.f0_method, "ptt"),
                "denoise": "true" if self.cfg.ptt_denoise else "false",
            }
            with self._http_lock:
                resp = self._http.post("/rvc-convert", params=params, content=raw_bytes, timeout=90.0)
            if resp.status_code != 200:
                raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:120]}")
            wav_bytes = resp.content
        else:
            # Normalize to WAV bytes via soundfile when possible
            try:
                pcm = wav_bytes_to_f32(raw_bytes, target_sr=OUTPUT_SR)
                wav_bytes = f32_to_wav_bytes(pcm, sr=OUTPUT_SR)
            except Exception:
                import subprocess, tempfile

                with tempfile.TemporaryDirectory() as tmp:
                    t_in = Path(tmp) / f"in.{ext}"
                    t_out = Path(tmp) / "out.wav"
                    t_in.write_bytes(raw_bytes)
                    subprocess.run(
                        ["ffmpeg", "-y", "-v", "error", "-i", str(t_in), "-ar", str(OUTPUT_SR), "-ac", "1", "-c:a", "pcm_s16le", str(t_out)],
                        check=True,
                    )
                    wav_bytes = t_out.read_bytes()
        item = self.soundboard.add_file_item(label, wav_bytes)
        self.on_soundboard_change()
        self._emit_status(f"✅ Đã thêm Soundboard '{label}'.")
        return item

    def import_audio_clip(self, label: str, src_path: Path, run_rvc: bool = False) -> None:
        def _worker():
            try:
                self.import_audio_clip_sync(label, src_path, run_rvc=run_rvc)
            except Exception as exc:
                self._emit_status(f"⚠ Lỗi thêm file: {exc}")

        threading.Thread(target=_worker, daemon=True).start()

    def close(self) -> None:
        self.stop_hotkeys()
        self._stop_event.set()
        self._live_job_event.set()
        self.panic_stop()
        self.stop_streams()
        try:
            self._http.close()
        except Exception:
            pass
