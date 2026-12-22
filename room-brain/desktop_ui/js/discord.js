/**
 * Native Headless Discord Voice Studio UI (talks to TTS Worker :8090 /discord/*).
 * Keeps audio streams & global hotkeys running in background even when window is hidden to tray!
 */
import { apiState, showUiToast, streamSseGet, ttsFetch } from "./api.js";
import { escapeHtml } from "./markdown.js";

const dState = {
  mounted: false,
  meterActive: false,
  sseAbort: null,
  sseReconnectTimer: null,
  pttHeld: false,
  pttChain: Promise.resolve(),
  config: {},
  status: {},
  devices: [],
  includeAllDrivers: false,
  soundboard: [],
  models: [],
};

export async function mountDiscordStudio() {
  const root = document.getElementById("discordRoot");
  if (!root) return;
  if (!dState.mounted) {
    dState.mounted = true;
    renderSkeleton(root);
  }
  dState.meterActive = true;
  await refreshAllDiscord();
  startMeterSse();
}

export function unmountDiscordMeter() {
  if (dState.pttHeld) {
    dState.pttHeld = false;
    dState.pttChain = dState.pttChain.then(() =>
      ttsFetch("/discord/mode", { method: "POST", body: JSON.stringify({ action: "ptt_stop" }) }).catch(() => {})
    );
  }
  dState.meterActive = false;
  if (dState.sseReconnectTimer) {
    clearTimeout(dState.sseReconnectTimer);
    dState.sseReconnectTimer = null;
  }
  if (dState.sseAbort) {
    dState.sseAbort.abort();
    dState.sseAbort = null;
  }
}

function renderSkeleton(root) {
  root.innerHTML =
    `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">` +
    `  <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">` +
    `    <h2 style="margin:0;font-size:19px;">🎙 Anna Discord Voice Changer (Headless)</h2>` +
    `    <span class="pill emerald" id="dcModePill">ĐANG TẢI...</span>` +
    `    <span class="pill" id="dcLatencyPill">Latency: --</span>` +
    `  </div>` +
    `  <div style="display:flex;gap:8px;flex-wrap:wrap;">` +
    `    <button class="btn btn-sm btn-emerald" id="dcStartStreams">▶ Bật Audio + Hotkeys</button>` +
    `    <button class="btn btn-sm" id="dcStopStreams">⏹ Dừng Audio</button>` +
    `    <button class="btn btn-sm" id="dcRefreshAll">↻ Làm mới</button>` +
    `  </div>` +
    `</div>` +
    `<div id="dcVbcableWarn" class="card" style="display:none;border-color:var(--amber);background:rgba(251,191,36,0.08);">` +
    `  ⚠ Chưa phát hiện <b>VB-Audio Virtual Cable (CABLE Input)</b>. Cài VB-Cable rồi bấm "Quét lại thiết bị" để gửi giọng vào Discord.` +
    `</div>` +
    `<div class="card">` +
    `  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px;">` +
    `    <button class="btn btn-purple" id="dcBtnLive" style="padding:12px;">⚡ Live Anna: TẮT</button>` +
    `    <button class="btn btn-rose" id="dcBtnPtt" style="padding:12px;">🎙 Giữ để nói (PTT)</button>` +
    `    <button class="btn" id="dcBtnMonitor" style="padding:12px;">🎧 Monitor: BẬT</button>` +
    `    <button class="btn" id="dcBtnPanic" style="padding:12px;border-color:var(--red);color:var(--red);">🛑 Panic Stop</button>` +
    `  </div>` +
    `  <canvas id="dcVuCanvas" class="vu-canvas" width="780" height="32"></canvas>` +
    `  <div class="dc-status-bar small muted">` +
    `    <span id="dcStatusMsg" class="dc-status-msg">Sẵn sàng — chạy ngầm khi ẩn xuống khay hệ thống</span>` +
    `    <span id="dcSensText" class="dc-sens-text">Auto Sensitivity</span>` +
    `  </div>` +
    `</div>` +
    `<div class="grid-2">` +
    `  <div class="card">` +
    `    <div class="card-title"><span>🔊 Thiết bị âm thanh & Âm lượng</span><button class="btn btn-xs" id="dcRefreshDevs">↻ Quét lại</button></div>` +
    `    <div style="display:flex;flex-direction:column;gap:8px;">` +
    `      <label class="small muted">Micro đầu vào:<select class="select" id="dcMicSel" style="width:100%;margin-top:3px;"></select></label>` +
    `      <label class="small muted">Đầu ra Discord (VB-Cable Input):<select class="select" id="dcOutSel" style="width:100%;margin-top:3px;"></select></label>` +
    `      <label class="small muted">Tai nghe Monitor:<select class="select" id="dcMonSel" style="width:100%;margin-top:3px;"></select></label>` +
    `      <label class="small muted" style="display:flex;align-items:center;gap:6px;cursor:pointer;">` +
    `        <input type="checkbox" id="dcShowAllDrivers" /> Hiện tất cả driver (WDM-KS / MME)` +
    `      </label>` +
    `      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">` +
    `        <button class="btn btn-xs" id="dcTestTone">🔔 Beep thử Monitor</button>` +
    `        <button class="btn btn-xs" id="dcRestartStreams">↻ Khởi động lại Stream</button>` +
    `      </div>` +
    `    </div>` +
    `  </div>` +
    `  <div class="card">` +
    `    <div class="card-title"><span>🎚 Tinh chỉnh RVC & Độ trễ Live</span><span class="pill cyan" id="dcDelayLabel">550ms</span></div>` +
    `    <div style="display:flex;gap:6px;margin-bottom:8px;">` +
    `      <button class="btn btn-xs" data-delay="400">⚡ Nhanh 400ms</button>` +
    `      <button class="btn btn-xs" data-delay="550">⚖ Cân bằng 550ms</button>` +
    `      <button class="btn btn-xs" data-delay="750">✨ Rõ chữ 750ms</button>` +
    `    </div>` +
    `    <div id="dcSliders"></div>` +
    `    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;" class="small">` +
    `      <label><input type="checkbox" id="dcAutoSens" /> Auto Sensitivity</label>` +
    `      <label><input type="checkbox" id="dcAutoGain" /> Auto-Gain Limiter</label>` +
    `      <label><input type="checkbox" id="dcDenoise" /> Lọc ồn PTT</label>` +
    `    </div>` +
    `  </div>` +
    `</div>` +
    `<div class="grid-2">` +
    `  <div class="card">` +
    `    <div class="card-title"><span>💬 Nói TTS thẳng vào Discord</span></div>` +
    `    <div style="display:flex;gap:8px;margin-bottom:8px;">` +
    `      <select class="select" id="dcTtsLang"><option value="vietnamese">🇻🇳 Tiếng Việt</option><option value="japanese">🇯🇵 Tiếng Nhật (Nanami→Anna)</option></select>` +
    `      <input class="input" id="dcTtsSpeed" type="number" step="0.05" min="0.7" max="1.35" value="1.05" style="width:82px;" title="Tốc độ" />` +
    `      <button class="btn btn-primary btn-sm" id="dcSendTts">🔊 Phát vào Discord</button>` +
    `    </div>` +
    `    <textarea class="textarea" id="dcTtsInput" rows="2" style="width:100%;" placeholder="Nhập câu thoại để Anna nói thẳng vào voice Discord..."></textarea>` +
    `  </div>` +
    `  <div class="card">` +
    `    <div class="card-title"><span>⌨ Phím tắt toàn cục (chạy nền)</span><span class="pill" id="dcHkBadge">OFF</span></div>` +
    `    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">` +
    `      <label class="small muted">PTT:<input class="input mono-text" id="hkPtt" style="width:100%;" /></label>` +
    `      <label class="small muted">Live Toggle:<input class="input mono-text" id="hkLive" style="width:100%;" /></label>` +
    `      <label class="small muted">Monitor:<input class="input mono-text" id="hkMon" style="width:100%;" /></label>` +
    `      <label class="small muted">Panic Stop:<input class="input mono-text" id="hkPanic" style="width:100%;" /></label>` +
    `    </div>` +
    `    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">` +
    `      <span class="small muted">Soundboard nhanh: Ctrl + 1..8</span>` +
    `      <button class="btn btn-xs btn-primary" id="dcSaveHotkeys">💾 Lưu phím tắt</button>` +
    `    </div>` +
    `  </div>` +
    `</div>` +
    `<div class="card">` +
    `  <div class="card-title">` +
    `    <span>⚡ Soundboard Anna (0ms)</span>` +
    `    <div style="display:flex;gap:6px;">` +
    `      <button class="btn btn-xs btn-purple" id="dcPrecache">⚡ Pre-cache toàn bộ</button>` +
    `      <button class="btn btn-xs" id="dcPickAudio">📁 Import WAV/MP3</button>` +
    `      <input type="file" id="dcFileUpload" accept=".wav,.mp3,.m4a,.ogg,.flac" style="display:none;" />` +
    `    </div>` +
    `  </div>` +
    `  <div class="grid-4" id="dcSoundboardGrid" style="margin-bottom:12px;"></div>` +
    `  <div style="display:flex;gap:8px;flex-wrap:wrap;">` +
    `    <input class="input" id="dcSbLabel" placeholder="Tên nút..." style="width:160px;" />` +
    `    <input class="input" id="dcSbText" placeholder="Câu thoại mới..." style="flex:1;min-width:200px;" />` +
    `    <select class="select" id="dcSbLang"><option value="vietnamese">VN</option><option value="japanese">JP</option></select>` +
    `    <button class="btn btn-rose btn-sm" id="dcSbAdd">+ Thêm nút</button>` +
    `  </div>` +
    `</div>`;

  bindDiscordEvents();
}

function bindDiscordEvents() {
  const modeCall = async (action) => {
    try {
      const r = await ttsFetch("/discord/mode", { method: "POST", body: JSON.stringify({ action }) });
      if (r.status) applyDiscordStatus(r.status);
      if (r.ok === false) {
        showUiToast(r.error || r.status?.status_message || "Không mở được thiết bị âm thanh.", true);
      }
    } catch (err) {
      showUiToast(`Discord mode lỗi: ${err.message}`, true);
    }
  };

  document.getElementById("dcStartStreams")?.addEventListener("click", () => modeCall("start_streams"));
  document.getElementById("dcStopStreams")?.addEventListener("click", () => modeCall("stop_streams"));
  document.getElementById("dcRestartStreams")?.addEventListener("click", () => modeCall("restart_streams"));
  document.getElementById("dcRefreshAll")?.addEventListener("click", refreshAllDiscord);
  document.getElementById("dcBtnLive")?.addEventListener("click", () => modeCall("live_toggle"));
  document.getElementById("dcBtnMonitor")?.addEventListener("click", () => modeCall("monitor_toggle"));
  document.getElementById("dcBtnPanic")?.addEventListener("click", () => modeCall("panic_stop"));
  document.getElementById("dcTestTone")?.addEventListener("click", () => modeCall("test_tone"));

  const pttBtn = document.getElementById("dcBtnPtt");
  const enqueuePtt = (action) => {
    dState.pttChain = dState.pttChain.then(() => modeCall(action));
    return dState.pttChain;
  };
  const releasePtt = () => {
    if (!dState.pttHeld && !dState.status?.ptt_recording) return;
    dState.pttHeld = false;
    enqueuePtt("ptt_stop");
  };
  pttBtn?.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    dState.pttHeld = true;
    enqueuePtt("ptt_start");
  });
  pttBtn?.addEventListener("mouseup", releasePtt);
  pttBtn?.addEventListener("mouseleave", releasePtt);
  window.addEventListener("mouseup", () => {
    if (dState.pttHeld) releasePtt();
  });
  window.addEventListener("blur", () => {
    if (dState.pttHeld) releasePtt();
  });

  document.getElementById("dcRefreshDevs")?.addEventListener("click", async () => {
    try {
      const qs = dState.includeAllDrivers ? "?all_drivers=true" : "?all_drivers=false";
      const r = await ttsFetch(`/discord/devices/refresh${qs}`, { method: "POST" });
      dState.devices = r.devices || [];
      populateDevices();
      showUiToast(`Đã quét ${dState.devices.length} thiết bị âm thanh.`);
    } catch (err) {
      showUiToast(`Lỗi quét thiết bị: ${err.message}`, true);
    }
  });

  document.getElementById("dcShowAllDrivers")?.addEventListener("change", async (e) => {
    dState.includeAllDrivers = Boolean(e.target.checked);
    try {
      const qs = dState.includeAllDrivers ? "?all_drivers=true" : "?all_drivers=false";
      const r = await ttsFetch(`/discord/devices${qs}`);
      dState.devices = r.devices || [];
      populateDevices();
    } catch (err) {
      showUiToast(`Lỗi tải danh sách driver: ${err.message}`, true);
    }
  });

  const devFieldMap = {
    dcMicSel: "mic_in_name",
    dcOutSel: "discord_out_name",
    dcMonSel: "monitor_out_name",
  };
  Object.entries(devFieldMap).forEach(([id, field]) => {
    document.getElementById(id)?.addEventListener("change", async () => {
      const val = document.getElementById(id)?.value || "";
      await patchDiscordConfig({ [field]: val });
    });
  });

  document.querySelectorAll("[data-delay]").forEach((btn) => {
    btn.addEventListener("click", () => patchDiscordConfig({ live_delay_ms: Number(btn.dataset.delay) }));
  });

  ["dcAutoSens", "dcAutoGain", "dcDenoise"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", () => {
      patchDiscordConfig({
        auto_sensitivity: document.getElementById("dcAutoSens").checked,
        auto_gain_limiter: document.getElementById("dcAutoGain").checked,
        ptt_denoise: document.getElementById("dcDenoise").checked,
      });
    });
  });

  document.getElementById("dcSaveHotkeys")?.addEventListener("click", async () => {
    const ok = await patchDiscordConfig({
      hotkey_ptt: document.getElementById("hkPtt").value.trim().toLowerCase(),
      hotkey_live: document.getElementById("hkLive").value.trim().toLowerCase(),
      hotkey_monitor: document.getElementById("hkMon").value.trim().toLowerCase(),
      hotkey_panic: document.getElementById("hkPanic").value.trim().toLowerCase(),
    });
    if (ok) showUiToast("Đã lưu phím tắt Discord Voice!");
  });

  document.getElementById("dcSendTts")?.addEventListener("click", async () => {
    const text = document.getElementById("dcTtsInput").value.trim();
    if (!text) return;
    const language = document.getElementById("dcTtsLang").value;
    const speed = Number(document.getElementById("dcTtsSpeed").value) || 1.05;
    try {
      await ttsFetch("/discord/tts", { method: "POST", body: JSON.stringify({ text, language, speed }) });
      showUiToast("Đang phát TTS vào Discord...");
    } catch (err) {
      showUiToast(`Lỗi phát TTS Discord: ${err.message}`, true);
    }
  });

  document.getElementById("dcPrecache")?.addEventListener("click", async () => {
    try {
      await ttsFetch("/discord/soundboard/precache", { method: "POST" });
      showUiToast("Đang pre-cache toàn bộ Soundboard...");
    } catch (err) {
      showUiToast(`Lỗi pre-cache Soundboard: ${err.message}`, true);
    }
  });

  document.getElementById("dcSbAdd")?.addEventListener("click", async () => {
    const label = document.getElementById("dcSbLabel").value.trim();
    const text = document.getElementById("dcSbText").value.trim();
    const language = document.getElementById("dcSbLang").value;
    if (!text) return;
    try {
      const r = await ttsFetch("/discord/soundboard/text", {
        method: "POST",
        body: JSON.stringify({ label: label || text.slice(0, 22), text, language, pregenerate: true }),
      });
      dState.soundboard = r.items || [];
      document.getElementById("dcSbLabel").value = "";
      document.getElementById("dcSbText").value = "";
      renderSoundboard();
    } catch (err) {
      showUiToast(`Lỗi thêm nút Soundboard: ${err.message}`, true);
    }
  });

  const fileIn = document.getElementById("dcFileUpload");
  document.getElementById("dcPickAudio")?.addEventListener("click", async () => {
    if (window.pywebview?.api?.pick_audio_file) {
      try {
        const picked = await window.pywebview.api.pick_audio_file();
        if (!picked) return;
        const label = document.getElementById("dcSbLabel").value.trim() || picked.filename.replace(/\.[^.]+$/, "");
        const r = await ttsFetch("/discord/soundboard/upload", {
          method: "POST",
          body: JSON.stringify({ label, filename: picked.filename, data_b64: picked.data_b64, run_rvc: false }),
        });
        dState.soundboard = r.items || [];
        renderSoundboard();
        showUiToast(`Đã thêm Soundboard: ${label}`);
      } catch (err) {
        showUiToast(`Lỗi import audio: ${err.message}`, true);
      }
      return;
    }
    fileIn?.click();
  });
  fileIn?.addEventListener("change", async () => {
    const f = fileIn.files?.[0];
    fileIn.value = "";
    if (!f) return;
    if (f.size > 12 * 1024 * 1024) {
      showUiToast("Tệp âm thanh vượt quá giới hạn 12 MB.", true);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const b64 = String(reader.result || "").split(",")[1] || "";
        const label = document.getElementById("dcSbLabel").value.trim() || f.name.replace(/\.[^.]+$/, "");
        const r = await ttsFetch("/discord/soundboard/upload", {
          method: "POST",
          body: JSON.stringify({ label, filename: f.name, data_b64: b64, run_rvc: false }),
        });
        dState.soundboard = r.items || [];
        renderSoundboard();
        showUiToast(`Đã thêm Soundboard: ${label}`);
      } catch (err) {
        showUiToast(`Lỗi upload Soundboard: ${err.message}`, true);
      }
    };
    reader.onerror = () => showUiToast("Không đọc được tệp âm thanh.", true);
    reader.readAsDataURL(f);
  });
}

async function patchDiscordConfig(patch) {
  try {
    const r = await ttsFetch("/discord/config", { method: "POST", body: JSON.stringify(patch) });
    if (r.config) {
      dState.config = r.config;
      renderConfigControls();
    }
    if (r.status) applyDiscordStatus(r.status);
    return true;
  } catch (err) {
    showUiToast(`Lỗi lưu config Discord: ${err.message}`, true);
    populateDevices();
    renderConfigControls();
    return false;
  }
}

async function refreshAllDiscord() {
  try {
    const qs = dState.includeAllDrivers ? "?all_drivers=true" : "?all_drivers=false";
    const [st, cfg, dev, sb] = await Promise.all([
      ttsFetch("/discord/status"),
      ttsFetch("/discord/config"),
      ttsFetch(`/discord/devices${qs}`),
      ttsFetch("/discord/soundboard"),
    ]);
    dState.status = st.status || {};
    dState.config = cfg.config || {};
    dState.devices = dev.devices || [];
    if (typeof dev.include_all_drivers === "boolean") {
      dState.includeAllDrivers = dev.include_all_drivers;
      const cb = document.getElementById("dcShowAllDrivers");
      if (cb) cb.checked = dState.includeAllDrivers;
    }
    dState.soundboard = sb.items || [];
    populateDevices();
    renderConfigControls();
    applyDiscordStatus(dState.status);
    renderSoundboard();
  } catch (err) {
    const msg = document.getElementById("dcStatusMsg");
    if (msg) msg.textContent = `⚠ TTS Worker (:8090) đang offline: ${err.message}`;
  }
}

function populateDevices() {
  const ins = dState.devices.filter((d) => d.kind === "input");
  const outs = dState.devices.filter((d) => d.kind === "output");
  const fill = (id, list, selected) => {
    const el = document.getElementById(id);
    if (!el) return;
    const hasSelected = Boolean(selected) && list.some((d) => d.name === selected);
    const extraOpt =
      selected && !hasSelected
        ? `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)} [không khả dụng]</option>`
        : "";
    el.innerHTML =
      extraOpt +
      list
        .map((d) => `<option value="${escapeHtml(d.name)}" ${d.name === selected ? "selected" : ""}>${escapeHtml(d.name)} [${escapeHtml(d.hostapi)}]</option>`)
        .join("");
  };
  fill("dcMicSel", ins, dState.config.mic_in_name);
  fill("dcOutSel", outs, dState.config.discord_out_name);
  fill("dcMonSel", outs, dState.config.monitor_out_name);
}

function renderConfigControls() {
  const c = dState.config;
  const host = document.getElementById("dcSliders");
  if (!host) return;
  const specs = [
    ["live_delay_ms", "Độ trễ / Cửa sổ Live (ms)", 280, 900, 10, (v) => `${Math.round(Number(v))}ms`],
    ["pitch", "Pitch (semitones)", -12, 16, 1, (v) => `${Number(v) > 0 ? "+" : ""}${Math.round(Number(v))}`],
    ["index_rate", "Index Rate", 0, 1, 0.05, (v) => Number(v).toFixed(2)],
    ["protect", "Protect", 0, 0.5, 0.05, (v) => Number(v).toFixed(2)],
    ["mic_gain_db", "Mic Gain (dB)", 0, 18, 0.5, (v) => `+${Number(v).toFixed(1)} dB`],
    ["gate_db", "Noise Gate thủ công (dB)", -65, -20, 0.5, (v) => `${Number(v).toFixed(1)} dB`],
  ];
  host.innerHTML = specs
    .map(
      ([k, lbl, lo, hi, step, fmt]) =>
        `<div style="margin-bottom:6px;">` +
        `  <div style="display:flex;justify-content:space-between;" class="small"><span>${lbl}</span><strong style="color:var(--cyan);" id="lbl_${k}">${fmt(c[k] ?? lo)}</strong></div>` +
        `  <input type="range" min="${lo}" max="${hi}" step="${step}" value="${c[k] ?? lo}" data-slider="${k}" style="width:100%;" />` +
        `</div>`
    )
    .join("");
  host.querySelectorAll("[data-slider]").forEach((sl) => {
    const key = sl.dataset.slider;
    const spec = specs.find((x) => x[0] === key);
    sl.addEventListener("input", () => {
      const lbl = document.getElementById(`lbl_${key}`);
      if (lbl && spec) lbl.textContent = spec[5](sl.value);
    });
    sl.addEventListener("change", () => {
      patchDiscordConfig({ [key]: Number(sl.value) });
    });
  });

  document.getElementById("dcDelayLabel").textContent = `${c.live_delay_ms || 550}ms`;
  document.getElementById("dcAutoSens").checked = Boolean(c.auto_sensitivity);
  document.getElementById("dcAutoGain").checked = Boolean(c.auto_gain_limiter);
  document.getElementById("dcDenoise").checked = Boolean(c.ptt_denoise);
  document.getElementById("hkPtt").value = c.hotkey_ptt || "f7";
  document.getElementById("hkLive").value = c.hotkey_live || "f8";
  document.getElementById("hkMon").value = c.hotkey_monitor || "f9";
  document.getElementById("hkPanic").value = c.hotkey_panic || "f10";
}

function applyDiscordStatus(st) {
  dState.status = st;
  const pill = document.getElementById("dcModePill");
  if (pill) {
    pill.textContent = st.streams_active ? st.mode_badge || "ONLINE" : "CHƯA BẬT AUDIO";
    pill.style.borderColor = st.streams_active ? st.mode_color || "var(--emerald)" : "var(--border)";
    pill.style.color = st.streams_active ? st.mode_color || "var(--emerald)" : "var(--text-dim)";
  }
  const lat = document.getElementById("dcLatencyPill");
  if (lat) lat.textContent = st.last_latency_sec ? `Latency: ${st.last_latency_sec.toFixed(2)}s` : "Latency: --";
  const warn = document.getElementById("dcVbcableWarn");
  if (warn) warn.style.display = st.has_vbcable === false ? "block" : "none";
  const liveBtn = document.getElementById("dcBtnLive");
  if (liveBtn) liveBtn.textContent = st.live_enabled ? "⚡ Live Anna: BẬT" : "⚡ Live Anna: TẮT";
  const monBtn = document.getElementById("dcBtnMonitor");
  if (monBtn) monBtn.textContent = st.monitor_enabled ? "🎧 Monitor: BẬT" : "🎧 Monitor: TẮT";
  const hk = document.getElementById("dcHkBadge");
  if (hk) hk.textContent = st.hotkeys_enabled ? "HOTKEYS ON" : "HOTKEYS OFF";
  const msg = document.getElementById("dcStatusMsg");
  if (msg && st.status_message) msg.textContent = st.status_message;
}

function renderSoundboard() {
  const grid = document.getElementById("dcSoundboardGrid");
  if (!grid) return;
  grid.innerHTML = dState.soundboard
    .map(
      (it) =>
        `<div class="sb-tile" data-play="${escapeHtml(it.id)}">` +
        `  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">` +
        `    <strong style="font-size:13px;">${it.cached ? "⚡" : "⏳"} ${escapeHtml(it.label)}</strong>` +
        `    <button class="icon-mini" data-del-sb="${escapeHtml(it.id)}" title="Xóa">✕</button>` +
        `  </div>` +
        `  <div class="small muted">${escapeHtml(it.hotkey ? it.hotkey + " · " : "")}${escapeHtml(it.kind === "file" ? "FILE" : it.language.toUpperCase())}</div>` +
        `</div>`
    )
    .join("");
  grid.querySelectorAll("[data-play]").forEach((tile) => {
    tile.addEventListener("click", async (e) => {
      if (e.target.closest("[data-del-sb]")) return;
      try {
        await ttsFetch(`/discord/soundboard/${encodeURIComponent(tile.dataset.play)}/play`, { method: "POST" });
      } catch (err) {
        showUiToast(`Lỗi phát Soundboard: ${err.message}`, true);
      }
    });
  });
  grid.querySelectorAll("[data-del-sb]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        const r = await ttsFetch(`/discord/soundboard/${encodeURIComponent(btn.dataset.delSb)}`, { method: "DELETE" });
        dState.soundboard = r.items || [];
        renderSoundboard();
      } catch (err) {
        showUiToast(`Lỗi xóa Soundboard: ${err.message}`, true);
      }
    });
  });
}

function startMeterSse(retryMs = 1200) {
  if (dState.sseReconnectTimer) {
    clearTimeout(dState.sseReconnectTimer);
    dState.sseReconnectTimer = null;
  }
  if (dState.sseAbort) {
    dState.sseAbort.abort();
    dState.sseAbort = null;
  }
  if (!dState.meterActive) return;
  const abort = new AbortController();
  dState.sseAbort = abort;
  let receivedAny = false;
  streamSseGet(
    apiState.ttsUrl,
    "/discord/events?hz=12",
    (ev, data) => {
      if (ev === "meter" && data && typeof data === "object") {
        receivedAny = true;
        drawVuMeter(data);
        applyDiscordStatus({ ...dState.status, ...data });
      }
    },
    abort.signal
  )
    .catch(() => {})
    .finally(() => {
      if (dState.sseAbort === abort) dState.sseAbort = null;
      if (!dState.meterActive || abort.signal.aborted) return;
      const nextDelay = receivedAny ? 1200 : Math.min(8000, Math.round(retryMs * 1.6));
      dState.sseReconnectTimer = setTimeout(() => {
        dState.sseReconnectTimer = null;
        startMeterSse(nextDelay);
      }, nextDelay);
    });
}

function drawVuMeter(m) {
  const canvas = document.getElementById("dcVuCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#090d16";
  ctx.fillRect(0, 0, w, h);

  const db = Math.max(-65, Math.min(0, Number(m.vu_db ?? -100)));
  const ratio = (db + 65) / 65;
  let barColor = m.gate_open ? "#22c55e" : "#475569";
  if (db > -6) barColor = "#ef4444";
  else if (db > -14) barColor = "#f59e0b";
  ctx.fillStyle = barColor;
  ctx.fillRect(0, 0, Math.round(ratio * w), h);

  const gate = Math.max(-65, Math.min(0, Number(m.effective_gate_db ?? -46)));
  const gx = Math.round(((gate + 65) / 65) * w);
  ctx.fillStyle = m.auto_sensitivity ? "#38bdf8" : "#fb7185";
  ctx.fillRect(gx - 1, 0, 3, h);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 12px Segoe UI";
  ctx.fillText(`${db.toFixed(0)} dB`, 10, 20);
  const tag = m.auto_sensitivity ? `AUTO ${gate.toFixed(0)} dB (Nền ${Number(m.noise_floor_db ?? -60).toFixed(0)})` : `TAY ${gate.toFixed(0)} dB`;
  const sensEl = document.getElementById("dcSensText");
  if (sensEl) sensEl.textContent = tag;
}
