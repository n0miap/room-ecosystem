/**
 * Collapsible right-hand Artifact / Side Preview pane (code, SVG, Markdown, BOM tables).
 */
import { escapeHtml, highlightCode, renderMarkdown } from "./markdown.js";
import { showUiToast } from "./api.js";

let currentRawContent = "";

export function initArtifactPane() {
  const pane = document.getElementById("artifactPane");
  const btnToggle = document.getElementById("btnToggleArtifact");
  const btnClose = document.getElementById("btnCloseArtifact");
  const btnCopy = document.getElementById("btnCopyArtifact");

  btnToggle?.addEventListener("click", () => {
    pane?.classList.toggle("open");
  });
  btnClose?.addEventListener("click", () => {
    pane?.classList.remove("open");
  });
  btnCopy?.addEventListener("click", async () => {
    if (!currentRawContent) return;
    try {
      await navigator.clipboard.writeText(currentRawContent);
      showUiToast("Đã sao chép Artifact vào Clipboard!");
    } catch (_) {
      showUiToast("Không sao chép được.", true);
    }
  });
}

export function openArtifact({ title = "Artifact", kind = "code", lang = "text", content = "" }) {
  const pane = document.getElementById("artifactPane");
  const titleEl = document.getElementById("artifactTitle");
  const bodyEl = document.getElementById("artifactBody");
  if (!pane || !bodyEl) return;

  currentRawContent = String(content || "");
  if (titleEl) titleEl.textContent = title;

  if (kind === "markdown") {
    const rendered = renderMarkdown(currentRawContent);
    bodyEl.innerHTML = `<div class="md-content">${rendered.html}</div>`;
  } else if (kind === "svg" && currentRawContent.trim().startsWith("<svg")) {
    // Render SVG safely inside sandboxed iframe data URL (no script execution)
    const safeSvg = currentRawContent.replace(/<script[\s\S]*?<\/script>/gi, "");
    const dataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(safeSvg);
    bodyEl.innerHTML =
      `<div style="background:#0f172a;border-radius:10px;padding:12px;text-align:center;margin-bottom:12px;">` +
      `<img src="${dataUrl}" alt="SVG Preview" style="max-width:100%;height:auto;" /></div>` +
      `<pre class="code-block-pre"><code>${highlightCode(currentRawContent, "xml")}</code></pre>`;
  } else {
    bodyEl.innerHTML =
      `<div class="small muted" style="margin-bottom:8px;">Ngôn ngữ: <span class="pill cyan">${escapeHtml(lang)}</span></div>` +
      `<pre class="code-block-pre" style="border:1px solid var(--border);border-radius:10px;"><code>${highlightCode(currentRawContent, lang)}</code></pre>`;
  }
  pane.classList.add("open");
}
