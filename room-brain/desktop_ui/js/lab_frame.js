/**
 * Single-source embedded EE Lab & Bedlight PWA (/pwa/) — zero code duplication.
 */
import { apiState } from "./api.js";
import { escapeHtml } from "./markdown.js";

let mounted = false;

export function mountLabFrame() {
  if (mounted) return;
  const root = document.getElementById("labRoot");
  if (!root) return;
  mounted = true;

  const pwaUrl = `${apiState.brainUrl}/pwa/`;
  const safeUrl = escapeHtml(pwaUrl);
  root.innerHTML =
    `<div style="height:42px;padding:0 14px;border-bottom:1px solid var(--border);background:var(--bg-elev);display:flex;align-items:center;justify-content:space-between;gap:8px;">` +
    `  <div style="display:flex;align-items:center;gap:8px;">` +
    `    <strong>⚡ EE Lab & Bedlight PWA (Single Source)</strong>` +
    `    <span class="pill cyan mono-text">${safeUrl}</span>` +
    `  </div>` +
    `  <div style="display:flex;gap:6px;">` +
    `    <button class="btn btn-xs" id="btnReloadPwa">↻ Tải lại</button>` +
    `    <button class="btn btn-xs" id="btnOpenMobilePwa">🌐 Mở GitHub Pages</button>` +
    `  </div>` +
    `</div>` +
    `<iframe class="full-iframe" id="labPwaIframe" src="${safeUrl}" allow="microphone; clipboard-read; clipboard-write" title="EE Lab & Bedlight PWA"></iframe>`;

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
