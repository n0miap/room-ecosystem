"""Bridges from Room Brain -> Bedlight LAN HTTP API, TTS Worker, and ESP32-S3 FFT UDP :12345."""

from __future__ import annotations

import csv
import io
import json
import socket
import struct
import threading
import time
from typing import Any, Optional
from urllib import error as urllib_error
from urllib import parse as urllib_parse
from urllib import request as urllib_request
import wave


class BedlightClient:
    """Thin stdlib HTTP client talking to Bedlight ESP32-S3 WebDashboard endpoints."""

    def __init__(self, base_url: str, token: str = "") -> None:
        self.base_url = (base_url or "").rstrip("/")
        self.token = (token or "").strip()

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        hdrs: dict[str, str] = {}
        if self.token:
            hdrs["X-Device-Token"] = self.token
        if extra:
            hdrs.update(extra)
        return hdrs

    def fetch_status(self, timeout: float = 2.5) -> dict[str, Any] | None:
        if not self.base_url:
            return None
        req = urllib_request.Request(
            f"{self.base_url}/api/status",
            headers=self._headers(),
            method="GET",
        )
        try:
            with urllib_request.urlopen(req, timeout=timeout) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
        except (urllib_error.URLError, TimeoutError, json.JSONDecodeError, OSError):
            return None

        room = raw.get("room") or {}
        slp = raw.get("sleep") or {}
        return {
            "online": True,
            "lamp_pwm": raw.get("bri") if raw.get("bri") is not None else room.get("lampActualPct"),
            "fan_on": raw.get("fan"),
            "fft_on": raw.get("fftOn"),
            "sleep_state": slp.get("stateTxt") or "AWAKE",
            "temp_c": room.get("temp") if room.get("hasTemp") or room.get("valid") else None,
            "hum": room.get("hum") if room.get("valid") else None,
            "co2_ppm": room.get("co2") if room.get("valid") else None,
            "lux": room.get("lux") if room.get("vemlOk") else None,
        }

    def fetch_sleep_sessions(self, limit: int = 5, timeout: float = 1.5) -> list[dict[str, Any]]:
        if not self.base_url:
            return []
        safe_limit = max(1, min(30, int(limit or 5)))
        req = urllib_request.Request(
            f"{self.base_url}/api/sleep_sessions",
            headers=self._headers(),
            method="GET",
        )
        try:
            with urllib_request.urlopen(req, timeout=timeout) as resp:
                raw_csv = resp.read().decode("utf-8", errors="replace")
        except (urllib_error.URLError, TimeoutError, OSError):
            return []

        rows: list[dict[str, Any]] = []
        try:
            reader = csv.DictReader(io.StringIO(raw_csv))
            for row in reader:
                if not row:
                    continue
                start_ts = str(row.get("StartTS") or "").strip()
                end_ts = str(row.get("EndTS") or "").strip()
                dur_raw = str(row.get("DurMin") or "").strip()
                if not start_ts and not end_ts and not dur_raw:
                    continue
                try:
                    dur_min = int(round(float(dur_raw))) if dur_raw else 0
                except (TypeError, ValueError):
                    continue
                rows.append(
                    {
                        "start_ts": start_ts,
                        "end_ts": end_ts,
                        "dur_min": dur_min,
                        "type": str(row.get("Type") or "").strip(),
                        "avg_temp_c": str(row.get("AvgTempC") or "").strip(),
                        "avg_hum_pct": str(row.get("AvgHumPct") or "").strip(),
                        "avg_co2_ppm": str(row.get("AvgCo2Ppm") or "").strip(),
                        "max_co2_ppm": str(row.get("MaxCo2Ppm") or "").strip(),
                        "fan_pct": str(row.get("FanPct") or "").strip(),
                        "still_pct": str(row.get("StillPct") or "").strip(),
                    }
                )
        except csv.Error:
            return []
        return rows[-safe_limit:]

    def execute_action(self, action: str, params: dict[str, Any], timeout: float = 3.0) -> dict[str, Any]:
        if not self.base_url:
            return {"executed": False, "offline": True, "reason": "BEDLIGHT_BASE_URL not configured"}

        endpoint: str | None = None
        form: dict[str, str] = {}

        if action == "bedlight.power":
            endpoint = "/api/control"
            form = {"lamp": "255" if params.get("on") else "0"}
        elif action == "bedlight.set_brightness":
            pct = max(0, min(100, int(params.get("pct", 50))))
            endpoint = "/api/control"
            form = {"lamp": str(round(pct * 255 / 100))}
        elif action == "bedlight.fan":
            endpoint = "/api/control"
            form = {"fan": "1" if params.get("on") else "0"}
        elif action == "bedlight.fft_power":
            endpoint = "/api/control"
            form = {"fft_power": "1" if params.get("on") else "0"}
        elif action == "bedlight.fft_brightness":
            pct = max(0, min(100, int(params.get("pct", 50))))
            hw = 10 if pct == 0 else max(10, min(255, round(pct * 255 / 100)))
            endpoint = "/api/control"
            form = {"fft_br": str(hw)}
        elif action == "bedlight.scene":
            endpoint = "/api/scene"
            form = {"scene": str(params.get("scene", "chill"))}
        elif action == "bedlight.sleep_timer":
            mins = max(0, min(180, int(params.get("minutes", 30))))
            endpoint = "/api/sleeptimer"
            form = {"min": str(mins)}
        else:
            return {"executed": False, "offline": False, "reason": f"No Bedlight mapping for {action}"}

        encoded = urllib_parse.urlencode(form).encode("utf-8")
        req = urllib_request.Request(
            f"{self.base_url}{endpoint}",
            data=encoded,
            headers=self._headers({"Content-Type": "application/x-www-form-urlencoded"}),
            method="POST",
        )
        try:
            with urllib_request.urlopen(req, timeout=timeout) as resp:
                body = resp.read().decode("utf-8", errors="replace")
                return {"executed": 200 <= resp.status < 300, "offline": False, "status": resp.status, "response": body}
        except (urllib_error.URLError, TimeoutError, OSError) as exc:
            return {"executed": False, "offline": True, "reason": str(exc)}


def request_tts_wav(
    tts_worker_url: str,
    text: str,
    preset: str = "butler",
    bearer_token: str = "",
    language: str = "vietnamese",
    base_voice: Optional[str] = None,
    pitch: Optional[int] = None,
    index_rate: Optional[float] = None,
    protect: Optional[float] = None,
    volume_envelope: Optional[float] = None,
    eq_preset: Optional[str] = None,
    timeout: float = 90.0,
) -> tuple[bytes, dict[str, str]] | None:
    """Call TTS Worker POST /tts cleanly; returns (wav_bytes, meta_headers) or None if offline."""
    base = (tts_worker_url or "").rstrip("/")
    if not base or not text.strip():
        return None
    headers = {"Content-Type": "application/json"}
    if bearer_token.strip():
        headers["Authorization"] = f"Bearer {bearer_token.strip()}"
    body: dict[str, Any] = {"text": text, "preset": preset, "language": language}
    if base_voice:
        body["base_voice"] = base_voice
    if pitch is not None:
        body["pitch"] = pitch
    if index_rate is not None:
        body["index_rate"] = index_rate
    if protect is not None:
        body["protect"] = protect
    if volume_envelope is not None:
        body["volume_envelope"] = volume_envelope
    if eq_preset:
        body["eq_preset"] = eq_preset
    payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib_request.Request(f"{base}/tts", data=payload, headers=headers, method="POST")
    try:
        with urllib_request.urlopen(req, timeout=timeout) as resp:
            ctype = resp.headers.get("Content-Type", "")
            raw = resp.read()
            if "audio/wav" not in ctype and not raw.startswith(b"RIFF"):
                return None
            return raw, {k: v for k, v in resp.headers.items()}
    except (urllib_error.URLError, TimeoutError, OSError) as exc:
        print(f"[Brain->TTS] request failed ({language}/{base_voice or 'default'}): {exc}", flush=True)
        return None


def fetch_tts_preset_sig(tts_worker_url: str, bearer_token: str = "", timeout: float = 0.6) -> Optional[str]:
    """Fetch active /tuner preset fingerprint from TTS worker /health if reachable."""
    base = (tts_worker_url or "").rstrip("/")
    if not base:
        return None
    headers: dict[str, str] = {}
    if bearer_token.strip():
        headers["Authorization"] = f"Bearer {bearer_token.strip()}"
    req = urllib_request.Request(f"{base}/health", headers=headers, method="GET")
    try:
        with urllib_request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        sig = str(data.get("preset_sig") or "").strip()
        return sig or None
    except (urllib_error.URLError, TimeoutError, json.JSONDecodeError, OSError):
        return None


def stream_wav_to_fft_udp(
    wav_bytes: bytes,
    host: str,
    port: int = 12345,
    track_label: str = "Anna",
    pace_realtime: bool = True,
    cancel_event: Optional[threading.Event] = None,
) -> int:
    """Stream 256-sample float32 frames (+ optional track tag) to esp32s3-fft UDP port 12345."""
    if not wav_bytes or not host:
        return 0
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        sr = wf.getframerate()
        n_ch = wf.getnchannels()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sw != 2:
        return 0
    total_samples = len(raw) // 2
    pcm = struct.unpack(f"<{total_samples}h", raw)
    if n_ch > 1:
        mono = [
            sum(pcm[i + c] for c in range(n_ch)) / (n_ch * 32768.0)
            for i in range(0, total_samples - n_ch + 1, n_ch)
        ]
    else:
        mono = [s / 32768.0 for s in pcm]

    # Downsample/decimate cleanly toward ~22kHz so 256-sample frames sit in ~11.5ms vocal range
    stride = max(1, round(sr / 22050))
    if stride > 1:
        mono = mono[::stride]
        eff_sr = sr / stride
    else:
        eff_sr = float(sr)

    tag_bytes = track_label.encode("utf-8", errors="ignore")[:64] if track_label else b""
    frame_sec = 256.0 / max(8000.0, eff_sr)
    sent = 0
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        for offset in range(0, len(mono) - 255, 256):
            if cancel_event is not None and cancel_event.is_set():
                break
            chunk = mono[offset : offset + 256]
            pkt = struct.pack("<256f", *chunk) + tag_bytes
            sock.sendto(pkt, (host, port))
            sent += 1
            if pace_realtime:
                if cancel_event is not None:
                    if cancel_event.wait(frame_sec):
                        break
                else:
                    time.sleep(frame_sec)
    finally:
        sock.close()
    return sent
