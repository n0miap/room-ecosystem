/**
 * Runtime API registry (Mini PC / Pi 5 split ready), loopback bootstrap nonce auth, and SSE streaming client.
 */

const LS_CFG_KEY = "anna_desktop_endpoints_v1";
const SS_AUTH_KEY = "anna_desktop_session_auth_v1";

export const apiState = {
  brainUrl: window.location.origin,
  ttsUrl: "http://127.0.0.1:8090",
  pcAgentUrl: window.location.origin,
  bedlightUrl: "",
  token: "",
  settings: {},
  avatarModels: [],
  bootstrapped: false,
};

function loadSavedEndpoints() {
  try {
    const raw = localStorage.getItem(LS_CFG_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object") {
      if (obj.brainUrl) apiState.brainUrl = String(obj.brainUrl).replace(/\/+$/, "");
      if (obj.ttsUrl) apiState.ttsUrl = String(obj.ttsUrl).replace(/\/+$/, "");
      if (obj.pcAgentUrl) apiState.pcAgentUrl = String(obj.pcAgentUrl).replace(/\/+$/, "");
      if (obj.token && !apiState.token) apiState.token = String(obj.token);
    }
  } catch (_) {}
}

export function saveLocalEndpoints(patch = {}) {
  if (patch.brainUrl) apiState.brainUrl = String(patch.brainUrl).replace(/\/+$/, "");
  if (patch.ttsUrl) apiState.ttsUrl = String(patch.ttsUrl).replace(/\/+$/, "");
  if (patch.pcAgentUrl) apiState.pcAgentUrl = String(patch.pcAgentUrl).replace(/\/+$/, "");
  if (patch.token !== undefined) apiState.token = String(patch.token || "");
  try {
    localStorage.setItem(
      LS_CFG_KEY,
      JSON.stringify({
        brainUrl: apiState.brainUrl,
        ttsUrl: apiState.ttsUrl,
        pcAgentUrl: apiState.pcAgentUrl,
      })
    );
  } catch (_) {}
  try {
    const raw = sessionStorage.getItem(SS_AUTH_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") {
        obj.brainUrl = apiState.brainUrl;
        obj.ttsUrl = apiState.ttsUrl;
        obj.pcAgentUrl = apiState.pcAgentUrl;
        if (patch.token !== undefined) obj.token = apiState.token;
        sessionStorage.setItem(SS_AUTH_KEY, JSON.stringify(obj));
      }
    }
  } catch (_) {}
}

export async function bootstrapDesktopAuth() {
  loadSavedEndpoints();
  const params = new URLSearchParams(window.location.search);
  const bootNonce = (params.get("boot") || "").trim();
  if (bootNonce) {
    // Strip nonce from URL bar immediately
    try {
      params.delete("boot");
      const cleanUrl = window.location.pathname + (params.toString() ? "?" + params.toString() : "") + window.location.hash;
      window.history.replaceState({}, "", cleanUrl);
    } catch (_) {}

    try {
      const resp = await fetch(`${window.location.origin}/api/desktop/bootstrap`, {
        method: "GET",
        headers: { "X-Anna-Desktop-Nonce": bootNonce },
      });
      if (resp.ok) {
        const data = await resp.json();
        apiState.token = data.token || "";
        apiState.brainUrl = (data.brain_url || window.location.origin).replace(/\/+$/, "");
        apiState.ttsUrl = (data.tts_url || "http://127.0.0.1:8090").replace(/\/+$/, "");
        apiState.pcAgentUrl = (data.pc_agent_url || apiState.brainUrl).replace(/\/+$/, "");
        apiState.bedlightUrl = data.bedlight_url || "";
        apiState.settings = data.settings || {};
        apiState.avatarModels = data.avatar_models || [];
        apiState.bootstrapped = true;
        try {
          sessionStorage.setItem(
            SS_AUTH_KEY,
            JSON.stringify({
              token: apiState.token,
              brainUrl: apiState.brainUrl,
              ttsUrl: apiState.ttsUrl,
              pcAgentUrl: apiState.pcAgentUrl,
              bedlightUrl: apiState.bedlightUrl,
              settings: apiState.settings,
              avatarModels: apiState.avatarModels,
            })
          );
        } catch (_) {}
        return true;
      }
    } catch (_) {}
  }
  // Restore ephemeral session auth after F5 / Ctrl+R once ?boot= was stripped
  try {
    const raw = sessionStorage.getItem(SS_AUTH_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === "object") {
        if (typeof data.token === "string") apiState.token = data.token;
        if (data.brainUrl) apiState.brainUrl = String(data.brainUrl).replace(/\/+$/, "");
        if (data.ttsUrl) apiState.ttsUrl = String(data.ttsUrl).replace(/\/+$/, "");
        if (data.pcAgentUrl) apiState.pcAgentUrl = String(data.pcAgentUrl).replace(/\/+$/, "");
        if (typeof data.bedlightUrl === "string") apiState.bedlightUrl = data.bedlightUrl;
        if (data.settings && typeof data.settings === "object") apiState.settings = data.settings;
        if (Array.isArray(data.avatarModels)) apiState.avatarModels = data.avatarModels;
        apiState.bootstrapped = true;
        return true;
      }
    }
  } catch (_) {}
  return false;
}

export function syncSessionSettings(nextSettings = null) {
  if (nextSettings && typeof nextSettings === "object") {
    apiState.settings = nextSettings;
  }
  try {
    const raw = sessionStorage.getItem(SS_AUTH_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") {
        obj.settings = apiState.settings || {};
        sessionStorage.setItem(SS_AUTH_KEY, JSON.stringify(obj));
      }
    }
  } catch (_) {}
}

export function authHeaders(extra = {}) {
  const hdrs = { ...extra };
  if (apiState.token) {
    hdrs["Authorization"] = `Bearer ${apiState.token}`;
  }
  return hdrs;
}

export async function brainFetch(path, options = {}) {
  const url = `${apiState.brainUrl}${path}`;
  const hdrs = authHeaders(options.headers || {});
  if (options.body && typeof options.body === "string" && !hdrs["Content-Type"]) {
    hdrs["Content-Type"] = "application/json";
  }
  const resp = await fetch(url, { ...options, headers: hdrs });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const j = await resp.json();
      detail = j.detail || j.error || detail;
    } catch (_) {}
    throw new Error(detail);
  }
  const ct = resp.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return resp.json();
  }
  return resp;
}

export async function pcFetch(path, options = {}) {
  const base = apiState.pcAgentUrl || apiState.brainUrl;
  const url = `${base}${path}`;
  const hdrs = authHeaders(options.headers || {});
  if (options.body && typeof options.body === "string" && !hdrs["Content-Type"]) {
    hdrs["Content-Type"] = "application/json";
  }
  const resp = await fetch(url, { ...options, headers: hdrs });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const j = await resp.json();
      detail = j.detail || j.error || detail;
    } catch (_) {}
    throw new Error(detail);
  }
  const ct = resp.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return resp.json();
  }
  return resp;
}

export async function ttsFetch(path, options = {}) {
  const url = `${apiState.ttsUrl}${path}`;
  const hdrs = authHeaders(options.headers || {});
  if (options.body && typeof options.body === "string" && !hdrs["Content-Type"]) {
    hdrs["Content-Type"] = "application/json";
  }
  const resp = await fetch(url, { ...options, headers: hdrs });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const j = await resp.json();
      detail = j.detail || j.error || detail;
    } catch (_) {}
    throw new Error(detail);
  }
  const ct = resp.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return resp.json();
  }
  return resp;
}

/**
 * Fetch-based SSE parser (supports Authorization Bearer header unlike native EventSource).
 */
export async function streamSsePost(baseUrl, path, bodyObj, onEvent, signal = undefined) {
  const resp = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json", Accept: "text/event-stream" }),
    body: JSON.stringify(bodyObj),
    signal,
  });
  if (!resp.ok || !resp.body) {
    let detail = `HTTP ${resp.status}`;
    try {
      const j = await resp.json();
      detail = j.detail || detail;
    } catch (_) {}
    const err = new Error(detail);
    err.status = resp.status;
    throw err;
  }
  await consumeSseBody(resp.body, onEvent);
}

export async function streamSseGet(baseUrl, path, onEvent, signal = undefined) {
  const resp = await fetch(`${baseUrl}${path}`, {
    method: "GET",
    headers: authHeaders({ Accept: "text/event-stream" }),
    signal,
  });
  if (!resp.ok || !resp.body) {
    throw new Error(`SSE HTTP ${resp.status}`);
  }
  await consumeSseBody(resp.body, onEvent);
}

async function consumeSseBody(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const dispatchBlock = (block) => {
    let curEvent = "message";
    const dataLines = [];
    for (const rawLine of block.split("\n")) {
      if (rawLine.startsWith("event:")) {
        curEvent = rawLine.slice(6).trim();
      } else if (rawLine.startsWith("data:")) {
        dataLines.push(rawLine.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      const rawData = dataLines.join("\n");
      let parsed = rawData;
      try {
        parsed = JSON.parse(rawData);
      } catch (_) {}
      onEvent(curEvent, parsed);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let idx;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      dispatchBlock(block);
    }
  }
  buffer += decoder.decode().replace(/\r\n/g, "\n");
  if (buffer.trim()) {
    dispatchBlock(buffer);
  }
}

export async function fetchAuthorizedAudioBlobUrl(audioPath) {
  const url = audioPath.startsWith("http") ? audioPath : `${apiState.brainUrl}${audioPath}`;
  const resp = await fetch(url, { headers: authHeaders() });
  if (!resp.ok) throw new Error(`Audio HTTP ${resp.status}`);
  const blob = await resp.blob();
  return URL.createObjectURL(blob);
}

export function isTrustedLoopbackOrigin(origin) {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(String(origin || "").trim());
}

export function showUiToast(message, isError = false) {
  const host = document.getElementById("toastHost");
  if (!host) return;
  const el = document.createElement("div");
  el.className = "ui-toast";
  if (isError) el.style.borderColor = "var(--rose)";
  el.textContent = String(message || "");
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

let activeDialogCancel = null;

/**
 * Dark-themed in-app confirmation modal (replaces blocking native window.confirm).
 */
export function showConfirmModal({
  title = "Xác nhận",
  message = "",
  confirmText = "Đồng ý",
  cancelText = "Hủy",
  danger = false,
} = {}) {
  const modal = document.getElementById("appDialogModal");
  const titleEl = document.getElementById("appDialogTitle");
  const bodyEl = document.getElementById("appDialogBody");
  const closeBtn = document.getElementById("appDialogClose");
  if (!modal || !titleEl || !bodyEl) {
    return Promise.resolve(false);
  }
  if (typeof activeDialogCancel === "function") {
    activeDialogCancel();
  }
  return new Promise((resolve) => {
    titleEl.textContent = title;
    bodyEl.innerHTML = "";

    const msgP = document.createElement("p");
    msgP.className = "small muted";
    msgP.style.margin = "0 0 14px 0";
    msgP.style.lineHeight = "1.55";
    msgP.textContent = message;
    bodyEl.appendChild(msgP);

    const footer = document.createElement("div");
    footer.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";
    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "btn btn-sm";
    btnCancel.textContent = cancelText;
    const btnOk = document.createElement("button");
    btnOk.type = "button";
    btnOk.className = `btn btn-sm ${danger ? "btn-rose" : "btn-primary"}`;
    btnOk.textContent = confirmText;
    footer.appendChild(btnCancel);
    footer.appendChild(btnOk);
    bodyEl.appendChild(footer);

    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      if (activeDialogCancel === cancelActive) activeDialogCancel = null;
      modal.classList.remove("open");
      window.removeEventListener("keydown", onKey);
      modal.removeEventListener("click", onBackdrop);
      if (closeBtn) closeBtn.onclick = null;
      resolve(val);
    };
    const cancelActive = () => finish(false);
    activeDialogCancel = cancelActive;
    const onKey = (e) => {
      if (e.key === "Escape") finish(false);
      else if (e.key === "Enter") {
        e.preventDefault();
        if (document.activeElement === btnCancel || document.activeElement === closeBtn) {
          finish(false);
        } else {
          finish(true);
        }
      }
    };
    const onBackdrop = (e) => {
      if (e.target === modal) finish(false);
    };
    btnCancel.onclick = () => finish(false);
    btnOk.onclick = () => finish(true);
    if (closeBtn) closeBtn.onclick = () => finish(false);
    modal.addEventListener("click", onBackdrop);
    window.addEventListener("keydown", onKey);
    modal.classList.add("open");
    setTimeout(() => (danger ? btnCancel : btnOk).focus(), 10);
  });
}

/**
 * Dark-themed in-app text prompt modal (replaces blocking native window.prompt).
 * When selectOptions is provided, resolves to { value, selectValue } (or null on cancel);
 * otherwise resolves to string (or null on cancel).
 */
export function showPromptModal({
  title = "Nhập thông tin",
  message = "",
  defaultValue = "",
  placeholder = "",
  multiline = false,
  confirmText = "Lưu",
  cancelText = "Hủy",
  selectLabel = "",
  selectOptions = null,
  selectDefault = "",
} = {}) {
  const modal = document.getElementById("appDialogModal");
  const titleEl = document.getElementById("appDialogTitle");
  const bodyEl = document.getElementById("appDialogBody");
  const closeBtn = document.getElementById("appDialogClose");
  if (!modal || !titleEl || !bodyEl) {
    return Promise.resolve(null);
  }
  if (typeof activeDialogCancel === "function") {
    activeDialogCancel();
  }
  return new Promise((resolve) => {
    titleEl.textContent = title;
    bodyEl.innerHTML = "";

    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;flex-direction:column;gap:10px;";

    if (message) {
      const msgDiv = document.createElement("div");
      msgDiv.className = "small muted";
      msgDiv.textContent = message;
      wrap.appendChild(msgDiv);
    }

    const field = document.createElement(multiline ? "textarea" : "input");
    field.className = multiline ? "textarea" : "input";
    field.style.width = "100%";
    if (multiline) field.rows = 4;
    else field.type = "text";
    field.value = String(defaultValue ?? "");
    field.placeholder = placeholder;
    wrap.appendChild(field);

    let selEl = null;
    if (Array.isArray(selectOptions) && selectOptions.length > 0) {
      const lbl = document.createElement("label");
      lbl.className = "small muted";
      lbl.textContent = selectLabel || "Chọn nhóm:";
      selEl = document.createElement("select");
      selEl.className = "select";
      selEl.style.cssText = "width:100%;margin-top:4px;";
      for (const optVal of selectOptions) {
        const opt = document.createElement("option");
        opt.value = String(optVal);
        opt.textContent = String(optVal);
        if (String(optVal) === String(selectDefault)) opt.selected = true;
        selEl.appendChild(opt);
      }
      lbl.appendChild(selEl);
      wrap.appendChild(lbl);
    }

    const footer = document.createElement("div");
    footer.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:4px;";
    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "btn btn-sm";
    btnCancel.textContent = cancelText;
    const btnOk = document.createElement("button");
    btnOk.type = "button";
    btnOk.className = "btn btn-sm btn-primary";
    btnOk.textContent = confirmText;
    footer.appendChild(btnCancel);
    footer.appendChild(btnOk);
    wrap.appendChild(footer);
    bodyEl.appendChild(wrap);

    let done = false;
    const submit = () => {
      if (selEl) {
        finish({ value: field.value, selectValue: selEl.value });
      } else {
        finish(field.value);
      }
    };
    const finish = (val) => {
      if (done) return;
      done = true;
      if (activeDialogCancel === cancelActive) activeDialogCancel = null;
      modal.classList.remove("open");
      window.removeEventListener("keydown", onKey);
      modal.removeEventListener("click", onBackdrop);
      if (closeBtn) closeBtn.onclick = null;
      resolve(val);
    };
    const cancelActive = () => finish(null);
    activeDialogCancel = cancelActive;
    const onKey = (e) => {
      if (e.key === "Escape") finish(null);
      else if (e.key === "Enter" && (!multiline || e.ctrlKey)) {
        if (document.activeElement === btnCancel || document.activeElement === closeBtn) {
          e.preventDefault();
          finish(null);
          return;
        }
        e.preventDefault();
        submit();
      }
    };
    const onBackdrop = (e) => {
      if (e.target === modal) finish(null);
    };
    btnCancel.onclick = () => finish(null);
    btnOk.onclick = submit;
    if (closeBtn) closeBtn.onclick = () => finish(null);
    modal.addEventListener("click", onBackdrop);
    window.addEventListener("keydown", onKey);
    modal.classList.add("open");
    setTimeout(() => {
      field.focus();
      if (!multiline && typeof field.select === "function") field.select();
    }, 10);
  });
}
