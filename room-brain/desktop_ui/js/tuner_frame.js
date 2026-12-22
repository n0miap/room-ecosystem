/**
 * Embedded Anna Voice Tuner (/tuner served directly from TTS Worker :8090).
 * Passes Bearer token securely via postMessage to validated loopback origin (never URL query).
 */
import { apiState, isTrustedLoopbackOrigin } from "./api.js";
import { escapeHtml } from "./markdown.js";

let mounted = false;
let mountedTunerUrl = "";
let msgListenerBound = false;

function getTunerTargetOrigin() {
  try {
    const origin = new URL(apiState.ttsUrl).origin;
    return isTrustedLoopbackOrigin(origin) ? origin : "";
  } catch (_) {
    return "";
  }
}

export function postTunerAuthToken() {
  const iframe = document.getElementById("tunerIframe");
  const targetOrigin = getTunerTargetOrigin();
  if (!iframe || !iframe.contentWindow || !targetOrigin || !apiState.token) return;
  try {
    iframe.contentWindow.postMessage({ type: "anna-tuner-auth", token: apiState.token }, targetOrigin);
  } catch (_) {}
}

export function mountTunerFrame() {
  const tunerUrl = `${apiState.ttsUrl}/tuner`;
  if (mounted) {
    if (mountedTunerUrl !== tunerUrl) {
      mountedTunerUrl = tunerUrl;
      const f = document.getElementById("tunerIframe");
      const badge = document.getElementById("tunerUrlBadge");
      if (badge) badge.textContent = tunerUrl;
      if (f) f.src = tunerUrl;
    } else {
      postTunerAuthToken();
    }
    return;
  }
  const root = document.getElementById("tunerRoot");
  if (!root) return;
  mounted = true;
  mountedTunerUrl = tunerUrl;

  const safeUrl = escapeHtml(tunerUrl);
  root.innerHTML =
    `<div style="height:42px;padding:0 14px;border-bottom:1px solid var(--border);background:var(--bg-elev);display:flex;align-items:center;justify-content:space-between;gap:8px;">` +
    `  <div style="display:flex;align-items:center;gap:8px;">` +
    `    <strong>🎚 Anna Voice Tuner</strong>` +
    `    <span class="pill rose mono-text" id="tunerUrlBadge">${safeUrl}</span>` +
    `  </div>` +
    `  <button class="btn btn-xs" id="btnReloadTuner">↻ Tải lại</button>` +
    `</div>` +
    `<iframe class="full-iframe" id="tunerIframe" src="${safeUrl}" allow="microphone" title="Anna Voice Tuner"></iframe>`;

  const iframe = document.getElementById("tunerIframe");
  iframe?.addEventListener("load", () => postTunerAuthToken());

  if (!msgListenerBound) {
    msgListenerBound = true;
    window.addEventListener("message", (event) => {
      const f = document.getElementById("tunerIframe");
      const targetOrigin = getTunerTargetOrigin();
      if (!f || !targetOrigin || event.source !== f.contentWindow) return;
      if (event.origin !== targetOrigin) return;
      if (event.data && event.data.type === "anna-tuner-request-auth") {
        postTunerAuthToken();
      }
    });
  }

  document.getElementById("btnReloadTuner")?.addEventListener("click", () => {
    const f = document.getElementById("tunerIframe");
    if (f) f.src = `${apiState.ttsUrl}/tuner?t=${Date.now()}`;
  });
}
