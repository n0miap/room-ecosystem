/**
 * Safe offline-first Markdown + Syntax Highlighter + LaTeX Math renderer for Anna Studio.
 * Zero external CDN dependencies required; strictly escapes HTML to prevent XSS.
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const LATEX_SYMBOLS = {
  "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\epsilon": "ε",
  "\\theta": "θ", "\\lambda": "λ", "\\mu": "μ", "\\pi": "π", "\\rho": "ρ",
  "\\sigma": "σ", "\\tau": "τ", "\\phi": "φ", "\\omega": "ω", "\\Omega": "Ω",
  "\\Delta": "Δ", "\\Sigma": "Σ", "\\Pi": "Π", "\\infty": "∞", "\\pm": "±",
  "\\times": "×", "\\cdot": "·", "\\div": "÷", "\\leq": "≤", "\\geq": "≥",
  "\\neq": "≠", "\\approx": "≈", "\\to": "→", "\\rightarrow": "→", "\\Rightarrow": "⇒",
  "\\leftrightarrow": "↔", "\\int": "∫", "\\sum": "∑", "\\partial": "∂", "\\nabla": "∇",
  "\\deg": "°", "\\angle": "∠", "\\parallel": "∥", "\\circ": "°",
};

function renderLatexExpr(raw) {
  let s = escapeHtml(raw.trim());
  s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1) / ($2)");
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");
  s = s.replace(/\\text\{([^{}]+)\}/g, "$1");
  s = s.replace(/\\mathrm\{([^{}]+)\}/g, "$1");
  for (const [k, v] of Object.entries(LATEX_SYMBOLS)) {
    const escapedKey = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(`${escapedKey}(?![a-zA-Z])`, "g"), v);
  }
  s = s.replace(/\^\{([^{}]+)\}/g, "<sup>$1</sup>");
  s = s.replace(/_\{([^{}]+)\}/g, "<sub>$1</sub>");
  s = s.replace(/\^([0-9a-zA-Z+-])/g, "<sup>$1</sup>");
  s = s.replace(/_([0-9a-zA-Z]+)/g, "<sub>$1</sub>");
  return s;
}

const KEYWORDS_RE = /\b(def|class|return|import|from|as|if|elif|else|for|while|try|except|finally|with|async|await|yield|pass|break|continue|True|False|None|const|let|var|function|export|default|new|switch|case|int|float|double|void|bool|uint8_t|uint16_t|uint32_t|struct|enum|module|endmodule|wire|reg|always|input|output|assign|localparam)\b/g;

const HASH_COMMENT_LANGS = new Set(["", "py", "python", "sh", "bash", "zsh", "yaml", "yml", "toml", "ini", "rb", "ruby", "r", "perl", "ps1", "powershell", "conf", "dockerfile", "makefile", "txt", "text"]);

export function highlightCode(code, lang = "") {
  const src = String(code ?? "");
  const normLang = String(lang || "").trim().toLowerCase();
  const useHashComment = HASH_COMMENT_LANGS.has(normLang);
  // Single left-to-right pass on RAW code so strings protect URLs (//) and quotes never collide with HTML entities (&#39;)
  const tokenRe = useHashComment
    ? /("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|#[^\r\n]*)/g
    : /("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)/g;

  const highlightPlain = (plain) => {
    let esc = escapeHtml(plain);
    esc = esc.replace(KEYWORDS_RE, '<span class="tok-kw">$1</span>');
    esc = esc.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
    return esc;
  };

  let out = "";
  let lastIdx = 0;
  let m;
  while ((m = tokenRe.exec(src)) !== null) {
    if (m.index > lastIdx) {
      out += highlightPlain(src.slice(lastIdx, m.index));
    }
    const tok = m[0];
    const isComment = tok.startsWith("//") || tok.startsWith("/*") || tok.startsWith("#");
    out += `<span class="${isComment ? "tok-com" : "tok-str"}">${escapeHtml(tok)}</span>`;
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < src.length) {
    out += highlightPlain(src.slice(lastIdx));
  }
  return out;
}

function renderInline(line) {
  const slots = [];
  const hold = (html) => {
    const id = slots.length;
    slots.push(html);
    return `\u0001I${id}\u0001`;
  };

  let raw = String(line ?? "");
  // Extract inline code, inline LaTeX, and safe links BEFORE escapeHtml so nothing is double-escaped
  raw = raw.replace(/`([^`\r\n]+)`/g, (_m, c) => hold(`<code class="inline-code">${escapeHtml(c)}</code>`));
  raw = raw.replace(/\$([^$\r\n]{1,160})\$/g, (_m, expr) => hold(`<span class="math-inline">${renderLatexExpr(expr)}</span>`));
  raw = raw.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, lbl, href) =>
    hold(`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:var(--cyan);">${escapeHtml(lbl)}</a>`)
  );

  let s = escapeHtml(raw);
  // Bold & italic
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  s = s.replace(/\u0001I(\d+)\u0001/g, (_m, i) => slots[Number(i)] || "");
  return s;
}

function renderTable(lines) {
  if (lines.length < 2) return lines.map((l) => `<p>${renderInline(l)}</p>`).join("");
  const parseCells = (ln) => ln.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const headers = parseCells(lines[0]);
  const bodyRows = lines.slice(2).map(parseCells);
  let html = '<table class="md-table"><thead><tr>';
  for (const h of headers) html += `<th>${renderInline(h)}</th>`;
  html += "</tr></thead><tbody>";
  for (const row of bodyRows) {
    html += "<tr>";
    for (let i = 0; i < headers.length; i++) {
      html += `<td>${renderInline(row[i] || "")}</td>`;
    }
    html += "</tr>";
  }
  html += "</tbody></table>";
  return html;
}

/**
 * Render safe Markdown with fenced code blocks, LaTeX display math, tables, and lists.
 * Returns { html, codeBlocks: [{ lang, code }] }.
 */
export function renderMarkdown(rawText) {
  const src = String(rawText || "");
  const codeBlocks = [];
  const blockSlots = [];

  const stashBlock = (html) => {
    const id = blockSlots.length;
    blockSlots.push(html);
    return `\n\u0002B${id}\u0002\n`;
  };

  // 1. Extract fenced code blocks ```lang ... ``` (supports both LF and CRLF)
  let work = src.replace(/```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```/g, (_m, lang, code) => {
    const idx = codeBlocks.length;
    const cleanCode = code.replace(/\r?\n$/, "");
    codeBlocks.push({ lang: lang || "text", code: cleanCode });
    const hl = highlightCode(cleanCode, lang);
    const label = escapeHtml(lang || "code");
    return stashBlock(
      `<div class="code-block-wrap" data-code-idx="${idx}">` +
        `<div class="code-block-hdr"><span>${label}</span>` +
        `<div style="display:flex;gap:6px;">` +
        `<button class="btn btn-xs" data-copy-code="${idx}">Copy</button>` +
        `<button class="btn btn-xs" data-open-artifact="${idx}">Mở ở Artifact</button>` +
        `</div></div>` +
        `<pre class="code-block-pre"><code>${hl}</code></pre></div>`
    );
  });

  // 2. Extract block LaTeX $$...$$
  work = work.replace(/\$\$([\s\S]*?)\$\$/g, (_m, expr) => {
    return stashBlock(`<div class="math-block">${renderLatexExpr(expr)}</div>`);
  });

  // 3. Process line-by-line (headings, tables, lists, paragraphs)
  const lines = work.split(/\r?\n/);
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const ln = lines[i];
    const trimmed = ln.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    const bm = trimmed.match(/^\u0002B(\d+)\u0002$/);
    if (bm) {
      out.push(blockSlots[Number(bm[1])] || "");
      i++;
      continue;
    }
    // Headings
    const hm = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (hm) {
      const lvl = hm[1].length;
      out.push(`<h${lvl}>${renderInline(hm[2])}</h${lvl}>`);
      i++;
      continue;
    }
    // Markdown Table
    if (trimmed.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const tLines = [trimmed, lines[i + 1].trim()];
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|")) {
        tLines.push(lines[i].trim());
        i++;
      }
      out.push(renderTable(tLines));
      continue;
    }
    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }
    // Paragraph
    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\u0002B\d+\u0002$/.test(lines[i].trim()) &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !(lines[i].trim().includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
    ) {
      pLines.push(renderInline(lines[i]));
      i++;
    }
    out.push(`<p>${pLines.join("<br/>")}</p>`);
  }

  return { html: out.join("\n"), codeBlocks };
}
