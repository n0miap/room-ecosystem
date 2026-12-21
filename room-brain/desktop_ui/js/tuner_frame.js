/**
 * Embedded Anna Voice Tuner (/tuner served directly from TTS Worker :8090).
 */
import { apiState } from "./api.js";
import { escapeHtml } from "./markdown.js";

let mounted = false;

export function mountTunerFrame() {
  if (mounted) return;
  const root = document.getElementById("tunerRoot");
  if (!root) return;
  mounted = true;

  const tunerUrl = `${apiState.ttsUrl}/tuner`;
  const safeUrl = escapeHtml(tunerUrl);
  root.innerHTML =
    `<div style="height:42px;padding:0 14px;border-bottom:1px solid var(--border);background:var(--bg-elev);display:flex;align-items:center;justify-content:space-between;gap:8px;">` +
    `  <div style="display:flex;align-items:center;gap:8px;">` +
    `    <strong>🎚 Anna Voice Tuner</strong>` +
    `    <span class="pill rose mono-text">${safeUrl}</span>` +
    `  </div>` +
    `  <button class="btn btn-xs" id="btnReloadTuner">↻ Tải lại</button>` +
    `</div>` +
    `<iframe class="full-iframe" id="tunerIframe" src="${safeUrl}" allow="microphone" title="Anna Voice Tuner"></iframe>`;

  document.getElementById("btnReloadTuner")?.addEventListener("click", () => {
    const f = document.getElementById("tunerIframe");
    if (f) f.src = `${apiState.ttsUrl}/tuner?t=${Date.now()}`;
  });
}
