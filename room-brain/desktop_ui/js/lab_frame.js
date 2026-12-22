/**
 * Single-source embedded EE Lab & Bedlight PWA (/pwa/) — zero code duplication.
 * Passes Bearer token securely via postMessage to validated loopback origin.
 */
import { apiState, isTrustedLoopbackOrigin } from "./api.js";
import { escapeHtml } from "./markdown.js";

let mounted = false;
let mountedPwaUrl = "";
let msgListenerBound = false;

function getLabTargetOrigin() {
  try {
    const origin = new URL(apiState.brainUrl).origin;
    return isTrustedLoopbackOrigin(origin) ? origin : "";
  } catch (_) {
    return "";
  }
}

export function postLabAuthToken() {
  const iframe = document.getElementById("labPwaIframe");
  const targetOrigin = getLabTargetOrigin();
  if (!iframe || !iframe.contentWindow || !targetOrigin) return;
  try {
    iframe.contentWindow.postMessage(
      {
        type: "anna-pwa-auth",
        token: apiState.token || "",
        brainUrl: apiState.brainUrl || "",
        ttsUrl: apiState.ttsUrl || "",
      },
      targetOrigin
    );
  } catch (_) {}
}

export function mountLabFrame() {
  const pwaUrl = `${apiState.brainUrl}/pwa/`;
  if (mounted) {
    if (mountedPwaUrl !== pwaUrl) {
      mountedPwaUrl = pwaUrl;
      const f = document.getElementById("labPwaIframe");
      const badge = document.getElementById("labUrlBadge");
      if (badge) badge.textContent = pwaUrl;
      if (f) f.src = pwaUrl;
    } else {
      postLabAuthToken();
    }
    return;
  }
  const root = document.getElementById("labRoot");
  if (!root) return;
  mounted = true;
  mountedPwaUrl = pwaUrl;

  const safeUrl = escapeHtml(pwaUrl);
  root.innerHTML =
    `<div style="height:42px;padding:0 14px;border-bottom:1px solid var(--border);background:var(--bg-elev);display:flex;align-items:center;justify-content:space-between;gap:8px;">` +
    `  <div style="display:flex;align-items:center;gap:8px;">` +
    `    <strong>⚡ EE Lab & Bedlight PWA (Single Source)</strong>` +
    `    <span class="pill cyan mono-text" id="labUrlBadge">${safeUrl}</span>` +
    `  </div>` +
    `  <div style="display:flex;gap:6px;">` +
    `    <button class="btn btn-xs" id="btnReloadPwa">↻ Tải lại</button>` +
    `    <button class="btn btn-xs" id="btnOpenMobilePwa">🌐 Mở GitHub Pages</button>` +
    `  </div>` +
    `</div>` +
    `<iframe class="full-iframe" id="labPwaIframe" src="${safeUrl}" allow="microphone; clipboard-read; clipboard-write" title="EE Lab & Bedlight PWA"></iframe>`;

  const iframe = document.getElementById("labPwaIframe");
  iframe?.addEventListener("load", () => postLabAuthToken());

  if (!msgListenerBound) {
    msgListenerBound = true;
    window.addEventListener("message", (event) => {
      const f = document.getElementById("labPwaIframe");
      const targetOrigin = getLabTargetOrigin();
      if (!f || !targetOrigin || event.source !== f.contentWindow) return;
      if (event.origin !== targetOrigin) return;
      if (event.data && event.data.type === "anna-pwa-request-auth") {
        postLabAuthToken();
      }
    });
  }

  document.getElementById("btnReloadPwa")?.addEventListener("click", () => {
    const f = document.getElementById("labPwaIframe");
    if (f) f.src = `${apiState.brainUrl}/pwa/?t=${Date.now()}`;
  });
  document.getElementById("btnOpenMobilePwa")?.addEventListener("click", () => {
    const ext = "https://n0miap.github.io/room-ecosystem/";
    if (window.pywebview?.api?.open_external) {
      window.pywebview.api.open_external(ext);
    } else {
      window.open(ext, "_blank");
    }
  });
}
