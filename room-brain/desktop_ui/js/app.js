/**
 * Anna Hub Unified Desktop App Shell Coordinator.
 * Handles auth bootstrap, rail navigation, global approval banner, health polling & settings modal.
 */
import { apiState, bootstrapDesktopAuth, brainFetch, pcFetch, saveLocalEndpoints, showUiToast, syncSessionSettings, ttsFetch } from "./api.js";
import { initArtifactPane } from "./artifact.js";
import { focusChatInput, initChatStudio } from "./chat.js";
import { mountControlCenter } from "./control.js";
import { mountDiscordStudio, unmountDiscordMeter } from "./discord.js";
import { mountLabFrame, postLabAuthToken } from "./lab_frame.js";
import { escapeHtml } from "./markdown.js";
import { mountTunerFrame, postTunerAuthToken } from "./tuner_frame.js";

let currentRoute = "chat";
let avatarMounted = false;
let approvalList = [];
let windowHidden = false;
let roomPollInFlight = false;
const ROOM_TELEMETRY_POLL_MS = 25000;

async function boot() {
  await bootstrapDesktopAuth();
  initArtifactPane();
  bindNavigation();
  bindSettingsModal();

  // Expose hooks for pywebview / Win32 hotkey / Tray menu
  window.annaNavigate = (route) => navigateTo(route);
  window.annaFocusChat = () => {
    navigateTo("chat");
    focusChatInput();
  };
  window.annaOnWindowHidden = () => {
    windowHidden = true;
    unmountDiscordMeter();
    unmountAvatarFrame();
  };
  window.annaOnWindowShown = () => {
    windowHidden = false;
    if (currentRoute === "discord") mountDiscordStudio();
    else if (currentRoute === "avatar") mountAvatarFrame();
    pollRoomStatusBackground();
  };
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !windowHidden) {
      pollRoomStatusBackground();
    }
  });

  await initChatStudio({ onApprovalsChanged: pollApprovalsAndHealth });
  const initialHash = window.location.hash.replace(/^#/, "").trim();
  if (initialHash && initialHash !== "chat") {
    navigateTo(initialHash);
  }
  await pollApprovalsAndHealth();
  await pollRoomStatusBackground();
  setInterval(pollApprovalsAndHealth, 6000);
  setInterval(() => {
    if (!windowHidden && !document.hidden) {
      pollRoomStatusBackground();
    }
  }, ROOM_TELEMETRY_POLL_MS);
  setInterval(tickApprovalCountdown, 1000);
}

function bindNavigation() {
  document.querySelectorAll(".rail-btn[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => navigateTo(btn.dataset.route));
  });
  document.getElementById("railBrand")?.addEventListener("click", () => navigateTo("chat"));

  window.addEventListener("keydown", (e) => {
    const anyModalOpen =
      document.getElementById("settingsModal")?.classList.contains("open") ||
      document.getElementById("appDialogModal")?.classList.contains("open");
    if (anyModalOpen) return;
    if (!e.altKey) return;
    const map = { "1": "chat", "2": "control", "3": "discord", "4": "tuner", "5": "lab", "6": "avatar" };
    if (map[e.key]) {
      e.preventDefault();
      navigateTo(map[e.key]);
    }
  });
}

function mountAvatarFrame() {
  if (avatarMounted) return;
  const frame = document.getElementById("avatarFrame");
  if (!frame) return;
  avatarMounted = true;
  frame.src = `./avatar_preview.html`;
}

export function unmountAvatarFrame() {
  const frame = document.getElementById("avatarFrame");
  if (frame) {
    try {
      frame.contentWindow?.annaDisposeAvatar?.();
    } catch (_) {}
    try {
      frame.contentWindow?.postMessage({ type: "anna-avatar-dispose" }, window.location.origin);
    } catch (_) {}
    if (frame.getAttribute("src") && frame.getAttribute("src") !== "about:blank") {
      frame.src = "about:blank";
    }
  }
  avatarMounted = false;
}

export function navigateTo(route) {
  const clean = ["chat", "control", "discord", "tuner", "lab", "avatar"].includes(route) ? route : "chat";
  if (currentRoute === "discord" && clean !== "discord") {
    unmountDiscordMeter();
  }
  if (currentRoute === "avatar" && clean !== "avatar") {
    unmountAvatarFrame();
  }
  currentRoute = clean;

  document.querySelectorAll(".rail-btn[data-route]").forEach((b) => {
    b.classList.toggle("active", b.dataset.route === clean);
  });
  document.querySelectorAll(".view-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `view-${clean}`);
  });

  if (clean === "control") mountControlCenter(null, { onApprovalsChanged: pollApprovalsAndHealth });
  else if (clean === "discord") mountDiscordStudio();
  else if (clean === "tuner") mountTunerFrame();
  else if (clean === "lab") mountLabFrame();
  else if (clean === "avatar") mountAvatarFrame();
}

function applyRoomTelemetry(roomObj, nodesObj, sleepState) {
  const roomPill = document.getElementById("roomTelemetryPill");
  if (!roomPill) return;
  const room = roomObj && typeof roomObj === "object" ? roomObj : null;
  const nodes = Object.values(nodesObj || {});
  const src = room && (room.temp_c != null || room.co2_ppm != null || room.lux != null) ? room : nodes[0] || null;
  const bits = [];
  if (src?.temp_c != null) bits.push(`${Number(src.temp_c).toFixed(1)}°C`);
  if (src?.co2_ppm != null) bits.push(`${src.co2_ppm} ppm`);
  if (src?.lux != null) bits.push(`${Number(src.lux).toFixed(0)} lux`);
  roomPill.textContent = bits.length ? `Phòng: ${bits.join(" · ")}` : `Ngủ: ${room?.sleep_state || sleepState || "AWAKE"}`;
}

async function pollRoomStatusBackground() {
  if (roomPollInFlight || windowHidden || document.hidden) return;
  roomPollInFlight = true;
  try {
    const res = await brainFetch("/api/room/status");
    if (res && res.room) {
      applyRoomTelemetry(res.room, res.nodes, res.room.sleep_state);
    }
  } catch (_) {
  } finally {
    roomPollInFlight = false;
  }
}

async function pollApprovalsAndHealth() {
  const dotBrain = document.getElementById("dotBrain");
  const dotTts = document.getElementById("dotTts");

  try {
    const h = await brainFetch("/health");
    if (dotBrain) dotBrain.className = "status-dot on";
    applyRoomTelemetry(h.room, h.nodes, h.sleep_state);
  } catch (_) {
    if (dotBrain) dotBrain.className = "status-dot off";
  }

  try {
    const ap = await pcFetch("/api/pc/approvals");
    approvalList = (ap.pending_approvals || []).map((a) => ({ ...a, _fetchedAt: Date.now() }));
    renderGlobalApprovals();
  } catch (_) {}

  try {
    await ttsFetch("/health");
    if (dotTts) dotTts.className = "status-dot on";
  } catch (_) {
    if (dotTts) dotTts.className = "status-dot off";
  }
}

function tickApprovalCountdown() {
  if (!approvalList.length) return;
  let changed = false;
  approvalList = approvalList.filter((a) => {
    const left = Math.max(0, a.expires_in_sec - Math.floor((Date.now() - a._fetchedAt) / 1000));
    a._left = left;
    if (left <= 0) changed = true;
    return left > 0;
  });
  renderGlobalApprovals();
  if (changed) pollApprovalsAndHealth();
}

function renderGlobalApprovals() {
  const bar = document.getElementById("globalApprovalBar");
  const badge = document.getElementById("railApprovalBadge");
  if (badge) {
    badge.style.display = approvalList.length ? "flex" : "none";
    badge.textContent = String(approvalList.length);
  }
  if (!bar) return;
  if (!approvalList.length) {
    bar.classList.remove("visible");
    bar.innerHTML = "";
    return;
  }
  bar.classList.add("visible");
  bar.innerHTML = approvalList
    .map((a) => {
      const sec = a._left ?? a.expires_in_sec;
      return (
        `<div class="approval-item">` +
        `  <div><span class="pill rose">⚠ Duyệt PC (${sec}s)</span> <strong>${escapeHtml(a.label)}</strong> <span class="small muted">${escapeHtml(a.details)}</span></div>` +
        `  <div style="display:flex;gap:6px;">` +
        `    <button class="btn btn-xs btn-emerald" data-g-approve="${escapeHtml(a.id)}">✓ Duyệt & Chạy</button>` +
        `    <button class="btn btn-xs btn-rose" data-g-reject="${escapeHtml(a.id)}">✕ Hủy</button>` +
        `  </div>` +
        `</div>`
      );
    })
    .join("");

  bar.querySelectorAll("[data-g-approve]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        const r = await pcFetch(`/api/pc/approvals/${encodeURIComponent(btn.dataset.gApprove)}/approve`, { method: "POST" });
        showUiToast(r.ok ? `Đã chạy thành công: ${r.action}` : `Lỗi: ${r.result?.reason || ""}`, !r.ok);
      } catch (err) {
        showUiToast(err.message, true);
      }
      await pollApprovalsAndHealth();
      if (currentRoute === "control") mountControlCenter(null, { onApprovalsChanged: pollApprovalsAndHealth });
    });
  });
  bar.querySelectorAll("[data-g-reject]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        await pcFetch(`/api/pc/approvals/${encodeURIComponent(btn.dataset.gReject)}/reject`, { method: "POST" });
        showUiToast("Đã hủy yêu cầu PC.");
      } catch (err) {
        showUiToast(`Lỗi hủy yêu cầu PC: ${err.message}`, true);
      }
      await pollApprovalsAndHealth();
      if (currentRoute === "control") mountControlCenter(null, { onApprovalsChanged: pollApprovalsAndHealth });
    });
  });
}

function bindSettingsModal() {
  const modal = document.getElementById("settingsModal");
  document.getElementById("btnDesktopSettings")?.addEventListener("click", openSettingsModal);
  document.getElementById("btnCloseSettings")?.addEventListener("click", () => modal?.classList.remove("open"));
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.remove("open");
  });
  window.addEventListener("keydown", (e) => {
    if (
      e.key === "Escape" &&
      modal?.classList.contains("open") &&
      !document.getElementById("appDialogModal")?.classList.contains("open")
    ) {
      modal.classList.remove("open");
    }
  });
}

async function openSettingsModal() {
  const modal = document.getElementById("settingsModal");
  const body = document.getElementById("settingsModalBody");
  if (!modal || !body) return;
  modal.classList.add("open");

  let s = apiState.settings || {};
  try {
    const res = await brainFetch("/api/desktop/settings");
    s = res.settings || s;
    apiState.settings = s;
  } catch (_) {}

  const autoStart = window.pywebview?.api?.is_autostart_enabled ? await window.pywebview.api.is_autostart_enabled() : false;
  const petOn = window.pywebview?.api?.is_pet_running ? await window.pywebview.api.is_pet_running() : Boolean(s.pet_enabled);

  body.innerHTML =
    `<div style="display:flex;flex-direction:column;gap:10px;">` +
    `  <div class="small muted">Sẵn sàng tách Mini PC / Pi 5 sau này: mỗi dịch vụ có URL riêng.</div>` +
    `  <label class="small">Brain URL (:8080):<input class="input mono-text" id="setBrainUrl" value="${escapeHtml(s.brain_url || apiState.brainUrl)}" style="width:100%;margin-top:3px;" /></label>` +
    `  <label class="small">TTS & Discord URL (:8090):<input class="input mono-text" id="setTtsUrl" value="${escapeHtml(s.tts_url || apiState.ttsUrl)}" style="width:100%;margin-top:3px;" /></label>` +
    `  <label class="small">PC Agent URL:<input class="input mono-text" id="setPcUrl" value="${escapeHtml(s.pc_agent_url || apiState.pcAgentUrl)}" style="width:100%;margin-top:3px;" /></label>` +
    `  <label class="small">Phím tắt gọi nhanh Anna:<input class="input mono-text" id="setHotkey" value="${escapeHtml(s.global_hotkey || "alt+space")}" style="width:100%;margin-top:3px;" /></label>` +
    `  <div class="toggle-row"><span>Bấm X ẩn xuống khay hệ thống (chạy ngầm)</span><input type="checkbox" class="switch" id="setCloseTray" ${s.close_to_tray !== false ? "checked" : ""} /></div>` +
    `  <div class="toggle-row"><span>Luôn khởi động ẩn xuống khay</span><input type="checkbox" class="switch" id="setStartMinimized" ${s.start_minimized ? "checked" : ""} /></div>` +
    `  <div class="toggle-row"><span>Tự khởi động cùng Windows (thu nhỏ vào khay)</span><input type="checkbox" class="switch" id="setAutostart" ${autoStart ? "checked" : ""} /></div>` +
    `  <div class="toggle-row"><span>Windows Toast: Duyệt lệnh PC, CO2 & nhắc ngủ khuya</span><input type="checkbox" class="switch" id="setToasts" ${s.toast_approvals !== false ? "checked" : ""} /></div>` +
    `  <div class="toggle-row"><span>Windows Toast: Cảnh báo lỗi / Room Brain offline</span><input type="checkbox" class="switch" id="setToastErrors" ${s.toast_errors !== false ? "checked" : ""} /></div>` +
    `  <div class="toggle-row"><span>🐾 Phase 4: Bật Desktop Pet Overlay (Click-through)</span><input type="checkbox" class="switch" id="setPet" ${petOn ? "checked" : ""} /></div>` +
    `  <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">` +
    `    <button class="btn btn-primary" id="btnSaveDesktopSettings">💾 Lưu cài đặt</button>` +
    `  </div>` +
    `</div>`;

  const saveBtn = document.getElementById("btnSaveDesktopSettings");
  saveBtn?.addEventListener("click", async () => {
    if (saveBtn.disabled) return;
    const prevHotkey = String(s.global_hotkey || "alt+space").trim().toLowerCase();
    const prevTtsUrl = String(s.tts_url || apiState.ttsUrl || "").trim();
    const requestedHotkey = document.getElementById("setHotkey").value.trim().toLowerCase();
    const brainUrlVal = document.getElementById("setBrainUrl").value.trim();
    const ttsUrlVal = document.getElementById("setTtsUrl").value.trim();
    const pcUrlVal = document.getElementById("setPcUrl").value.trim();
    const httpUrlRe = /^https?:\/\/.+/i;
    if (!httpUrlRe.test(brainUrlVal) || !httpUrlRe.test(ttsUrlVal) || !httpUrlRe.test(pcUrlVal)) {
      showUiToast("URL phải bắt đầu bằng http:// hoặc https://", true);
      return;
    }

    saveBtn.disabled = true;
    const hotkeyChanged = requestedHotkey !== prevHotkey;
    let hotkeyApplied = false;
    const patch = {
      brain_url: brainUrlVal,
      tts_url: ttsUrlVal,
      pc_agent_url: pcUrlVal,
      global_hotkey: requestedHotkey,
      close_to_tray: document.getElementById("setCloseTray").checked,
      start_minimized: document.getElementById("setStartMinimized").checked,
      toast_approvals: document.getElementById("setToasts").checked,
      toast_co2: document.getElementById("setToasts").checked,
      toast_errors: document.getElementById("setToastErrors").checked,
      pet_enabled: document.getElementById("setPet").checked,
    };
    try {
      let hotkeyOk = true;
      if (hotkeyChanged && window.pywebview?.api?.set_global_hotkey) {
        hotkeyOk = Boolean(await window.pywebview.api.set_global_hotkey(requestedHotkey));
        if (!hotkeyOk) {
          // Keep previously working hotkey persisted and restore input so UI never drifts from disk
          patch.global_hotkey = prevHotkey;
          const hkEl = document.getElementById("setHotkey");
          if (hkEl) hkEl.value = prevHotkey;
        } else {
          hotkeyApplied = true;
        }
      }
      const saved = await brainFetch("/api/desktop/settings", { method: "POST", body: JSON.stringify(patch) });
      if (saved?.settings) {
        syncSessionSettings(saved.settings);
        s = saved.settings;
      }
      saveLocalEndpoints({ brainUrl: patch.brain_url, ttsUrl: patch.tts_url, pcAgentUrl: patch.pc_agent_url });
      postTunerAuthToken();
      postLabAuthToken();
      if (currentRoute === "tuner") mountTunerFrame();
      if (currentRoute === "lab") mountLabFrame();
      if (currentRoute === "discord" && patch.tts_url !== prevTtsUrl) {
        mountDiscordStudio();
      }
      if (window.pywebview?.api) {
        await window.pywebview.api.toggle_autostart(document.getElementById("setAutostart").checked);
        await window.pywebview.api.toggle_pet_overlay(patch.pet_enabled);
      }
      if (!hotkeyOk) {
        showUiToast(`Đã lưu cài đặt khác, nhưng phím tắt "${requestedHotkey}" không hợp lệ hoặc đang bị app khác chiếm — giữ nguyên "${prevHotkey}"!`, true);
      } else {
        showUiToast("Đã lưu cài đặt Desktop App!");
        modal.classList.remove("open");
      }
    } catch (err) {
      if (hotkeyApplied && window.pywebview?.api?.set_global_hotkey) {
        try { await window.pywebview.api.set_global_hotkey(prevHotkey); } catch (_) {}
      }
      showUiToast(`Lỗi lưu cài đặt: ${err.message}`, true);
    } finally {
      saveBtn.disabled = false;
    }
  });
}

boot();
