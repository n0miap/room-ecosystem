/**
 * Control Center ("Bộ não & Quyền của Anna"):
 * 1. Memories Manager (categories, permanent pin, search, export/import)
 * 2. Persona & 2-Tier Profile Editors (hot-reload, reset, token estimate)
 * 3. PC Agent & Permissions (10 toggles, Apps/Scripts CRUD, Approvals, Audit Log)
 * 4. Context Hub & Gemini Token/Cost Dashboard
 */
import { brainFetch, pcFetch, showConfirmModal, showPromptModal, showUiToast } from "./api.js";
import { escapeHtml } from "./markdown.js";

const PERMISSION_META = [
  ["inventory_read", "Đọc kho linh kiện EE Lab", "Cho phép Anna tra cứu tồn kho, hộp, BOM (chỉ đọc)."],
  ["workspace_read", "Đọc trạng thái Git Workspace", "Xem git status & commit gần nhất trong thư mục code."],
  ["sleep_history_read", "Đọc lịch sử giấc ngủ Bedlight", "Đọc bảng phiên ngủ 10 cột từ Bedlight SD."],
  ["pc_stats_read", "Đọc thông số CPU / RAM / GPU", "Xem tải hệ thống RTX 5050 & top app ăn RAM."],
  ["pc_notes_read", "Đọc ghi chú cục bộ (.md/.txt)", "Chỉ đọc trong các thư mục Notes đã cấp phép (bỏ qua file bí mật)."],
  ["pc_clipboard_read", "Đọc Clipboard (Tắt mặc định)", "Đọc văn bản clipboard (đã tự động ẩn token/API key)."],
  ["pc_media_control", "Điều khiển Media & Âm lượng", "Play/Pause, Next, Prev, Mute, tăng/giảm âm lượng."],
  ["pc_open_app", "Mở ứng dụng / URL / Thư mục whitelist", "Chỉ mở các app nằm trong danh sách cho phép."],
  ["pc_power_control", "Điều khiển nguồn PC (Cần duyệt)", "Khóa máy, Sleep, hẹn giờ tắt máy (luôn yêu cầu bấm Duyệt)."],
  ["pc_run_script", "Chạy Script preset (Cần duyệt)", "Chạy lệnh shell=False trong whitelist (luôn yêu cầu bấm Duyệt)."],
];

const MEM_CATS = ["general", "pref", "study", "room", "pc"];

let activeSubtab = "memories";
let initialized = false;
let renderSeq = 0;
let onApprovalsChangedCb = null;

export async function mountControlCenter(subtab = null, { onApprovalsChanged } = {}) {
  if (subtab) activeSubtab = subtab;
  if (typeof onApprovalsChanged === "function") onApprovalsChangedCb = onApprovalsChanged;
  const root = document.getElementById("controlRoot");
  if (!root) return;

  if (!initialized) {
    initialized = true;
    root.innerHTML =
      `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">` +
      `  <div><h2 style="margin:0;font-size:19px;">🧠 Bộ não & Quyền của Anna</h2><div class="small muted">Quản lý ký ức dài hạn, nhân cách, quyền PC Agent, whitelist và thống kê Gemini token.</div></div>` +
      `  <button class="btn btn-sm" id="btnControlRefresh">↻ Làm mới</button>` +
      `</div>` +
      `<div class="subtab-bar" id="controlSubtabs">` +
      `  <button class="subtab-btn" data-sub="memories">🧠 Memories</button>` +
      `  <button class="subtab-btn" data-sub="persona">🎭 Persona & Profile</button>` +
      `  <button class="subtab-btn" data-sub="pc">🛡 PC Agent & Quyền</button>` +
      `  <button class="subtab-btn" data-sub="context">📊 Context Hub & Tokens</button>` +
      `</div>` +
      `<div id="controlBody"></div>`;

    root.querySelectorAll("#controlSubtabs .subtab-btn").forEach((b) => {
      b.addEventListener("click", () => {
        activeSubtab = b.dataset.sub;
        renderActiveSubtab();
      });
    });
    document.getElementById("btnControlRefresh")?.addEventListener("click", () => renderActiveSubtab());
  }
  await renderActiveSubtab();
}

async function renderActiveSubtab() {
  const mySeq = ++renderSeq;
  const sub = activeSubtab;
  document.querySelectorAll("#controlSubtabs .subtab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.sub === sub);
  });
  const body = document.getElementById("controlBody");
  if (!body) return;
  body.innerHTML = `<div class="muted small">Đang tải dữ liệu...</div>`;

  try {
    const isStale = () => mySeq !== renderSeq || activeSubtab !== sub;
    if (sub === "memories") await renderMemoriesTab(body, isStale);
    else if (sub === "persona") await renderPersonaProfileTab(body, isStale);
    else if (sub === "pc") await renderPcAgentTab(body, isStale);
    else if (sub === "context") await renderContextHubTab(body, isStale);
  } catch (err) {
    if (mySeq !== renderSeq) return;
    body.innerHTML = `<div class="card" style="border-color:var(--rose);">Lỗi tải dữ liệu: ${escapeHtml(err.message)}</div>`;
  }
}

// ------------------------------------------------------------------
// 1. Memories Manager
// ------------------------------------------------------------------

async function renderMemoriesTab(body, isStale = () => false) {
  const res = await brainFetch("/api/memories?limit=200");
  if (isStale()) return;
  let memories = res.memories || [];

  body.innerHTML =
    `<div class="card" style="margin-bottom:14px;">` +
    `  <div class="card-title"><span>Thêm ký ức mới</span>` +
    `    <div style="display:flex;gap:6px;">` +
    `      <button class="btn btn-xs" id="btnMemExport">⬇ Export JSON</button>` +
    `      <button class="btn btn-xs" id="btnMemImport">⬆ Import JSON</button>` +
    `      <input type="file" id="memImportFile" accept=".json" style="display:none;" />` +
    `    </div>` +
    `  </div>` +
    `  <div style="display:flex;gap:8px;flex-wrap:wrap;">` +
    `    <input class="input" id="newMemFact" placeholder="VD: nomiap thích uống trà sữa ít đường..." style="flex:1;min-width:240px;" />` +
    `    <select class="select" id="newMemCat">${MEM_CATS.map((c) => `<option value="${c}">${c}</option>`).join("")}</select>` +
    `    <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;"><input type="checkbox" id="newMemPin" /> Ghim vĩnh viễn</label>` +
    `    <button class="btn btn-primary" id="btnAddMem">+ Thêm</button>` +
    `  </div>` +
    `</div>` +
    `<div class="card">` +
    `  <div class="card-title">` +
    `    <span>Danh sách ký ức (<span id="memCount">${memories.length}</span>) · Ký ức đã ghim không bao giờ bị FIFO xóa</span>` +
    `    <div style="display:flex;gap:6px;flex-wrap:wrap;">` +
    `      <input class="input" id="memSearch" placeholder="Lọc theo từ khóa..." style="width:190px;padding:5px 9px;" />` +
    `      <select class="select" id="memCatFilter" style="padding:5px 8px;"><option value="">Tất cả nhóm</option>${MEM_CATS.map((c) => `<option value="${c}">${c}</option>`).join("")}</select>` +
    `    </div>` +
    `  </div>` +
    `  <div id="memListHost"></div>` +
    `</div>`;

  const paintList = () => {
    const q = (document.getElementById("memSearch")?.value || "").trim().toLowerCase();
    const cat = document.getElementById("memCatFilter")?.value || "";
    const filtered = memories.filter((m) => {
      if (cat && m.category !== cat) return false;
      if (q && !String(m.fact || "").toLowerCase().includes(q)) return false;
      return true;
    });
    const host = document.getElementById("memListHost");
    if (!host) return;
    document.getElementById("memCount").textContent = String(filtered.length);
    if (!filtered.length) {
      host.innerHTML = `<div class="muted small" style="padding:12px;">Chưa có ký ức khớp bộ lọc.</div>`;
      return;
    }
    host.innerHTML = filtered
      .map(
        (m) =>
          `<div class="toggle-row" data-mid="${m.id}">` +
          `  <div style="flex:1;min-width:0;">` +
          `    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">` +
          `      ${m.pinned ? '<span class="pill rose">📌 Ghim</span>' : ""}` +
          `      <span class="pill cyan">${escapeHtml(m.category || "general")}</span>` +
          `      <span>${escapeHtml(m.fact)}</span>` +
          `    </div>` +
          `    <div class="small muted">${escapeHtml(m.source)} · ${escapeHtml(m.updated_at || m.ts)}</div>` +
          `  </div>` +
          `  <div style="display:flex;gap:4px;">` +
          `    <button class="btn btn-xs" data-act="pin">${m.pinned ? "Bỏ ghim" : "📌 Ghim"}</button>` +
          `    <button class="btn btn-xs" data-act="edit">✎ Sửa</button>` +
          `    <button class="btn btn-xs btn-rose" data-act="del">🗑</button>` +
          `  </div>` +
          `</div>`
      )
      .join("");

    host.querySelectorAll("[data-mid]").forEach((row) => {
      const mid = Number(row.dataset.mid);
      const item = memories.find((x) => x.id === mid);
      row.querySelector('[data-act="pin"]')?.addEventListener("click", async () => {
        try {
          await brainFetch(`/api/memories/${mid}`, { method: "PATCH", body: JSON.stringify({ pinned: !item.pinned }) });
          if (!isStale()) await renderActiveSubtab();
        } catch (err) {
          showUiToast(`Lỗi ghim ký ức: ${err.message}`, true);
        }
      });
      row.querySelector('[data-act="edit"]')?.addEventListener("click", async () => {
        const resModal = await showPromptModal({
          title: "Sửa ký ức dài hạn",
          defaultValue: item.fact,
          placeholder: "Nội dung ký ức (tối thiểu 3 ký tự)...",
          multiline: true,
          confirmText: "Cập nhật",
          selectLabel: "Nhóm ký ức:",
          selectOptions: MEM_CATS,
          selectDefault: item.category || "general",
        });
        if (!resModal || !resModal.value || resModal.value.trim().length < 3) return;
        try {
          await brainFetch(`/api/memories/${mid}`, {
            method: "PATCH",
            body: JSON.stringify({ fact: resModal.value.trim(), category: resModal.selectValue || item.category || "general" }),
          });
          showUiToast("Đã cập nhật ký ức.");
          if (!isStale()) await renderActiveSubtab();
        } catch (err) {
          showUiToast(`Lỗi cập nhật ký ức: ${err.message}`, true);
        }
      });
      row.querySelector('[data-act="del"]')?.addEventListener("click", async () => {
        try {
          await brainFetch(`/api/memories/${mid}`, { method: "DELETE" });
          if (!isStale()) await renderActiveSubtab();
        } catch (err) {
          showUiToast(`Lỗi xóa ký ức: ${err.message}`, true);
        }
      });
    });
  };

  paintList();
  document.getElementById("memSearch")?.addEventListener("input", paintList);
  document.getElementById("memCatFilter")?.addEventListener("change", paintList);

  document.getElementById("btnAddMem")?.addEventListener("click", async () => {
    const fact = (document.getElementById("newMemFact")?.value || "").trim();
    const category = document.getElementById("newMemCat")?.value || "general";
    const pinned = Boolean(document.getElementById("newMemPin")?.checked);
    if (fact.length < 3) {
      showUiToast("Nhập ít nhất 3 ký tự.", true);
      return;
    }
    try {
      await brainFetch("/api/memories", { method: "POST", body: JSON.stringify({ fact, category, pinned }) });
      showUiToast("Đã thêm ký ức mới!");
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(`Lỗi thêm ký ức: ${err.message}`, true);
    }
  });

  document.getElementById("btnMemExport")?.addEventListener("click", async () => {
    try {
      const exp = await brainFetch("/api/memories/export");
      const blob = new Blob([JSON.stringify(exp, null, 2)], { type: "application/json" });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = `anna_memories_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
    } catch (err) {
      showUiToast(`Lỗi Export JSON: ${err.message}`, true);
    }
  });

  const impFile = document.getElementById("memImportFile");
  document.getElementById("btnMemImport")?.addEventListener("click", () => impFile?.click());
  impFile?.addEventListener("change", async () => {
    const f = impFile.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const arr = Array.isArray(parsed) ? parsed : parsed.memories || [];
      const r = await brainFetch("/api/memories/import", { method: "POST", body: JSON.stringify({ memories: arr }) });
      showUiToast(`Import xong: thêm ${r.added}, bỏ qua ${r.skipped}.`);
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(`Lỗi Import JSON: ${err.message}`, true);
    } finally {
      impFile.value = "";
    }
  });
}

// ------------------------------------------------------------------
// 2. Persona & 2-Tier Profile Editors
// ------------------------------------------------------------------

async function renderPersonaProfileTab(body, isStale = () => false) {
  const [persona, profile] = await Promise.all([brainFetch("/api/persona"), brainFetch("/api/profile")]);
  if (isStale()) return;

  body.innerHTML =
    `<div class="grid-2">` +
    `  <div class="card" style="display:flex;flex-direction:column;gap:10px;">` +
    `    <div class="card-title">` +
    `      <span>🎭 Nhân cách Anna (anna_persona.md)</span>` +
    `      <span class="pill cyan" id="personaTokBadge">~${persona.est_tokens} tokens</span>` +
    `    </div>` +
    `    <div class="small muted mono-text">${escapeHtml(persona.path)}</div>` +
    `    <textarea class="textarea mono" id="personaEditor" rows="18">${escapeHtml(persona.content)}</textarea>` +
    `    <div style="display:flex;justify-content:space-between;gap:8px;">` +
    `      <button class="btn btn-sm" id="btnResetPersona">↺ Reset mặc định (.bak)</button>` +
    `      <button class="btn btn-primary btn-sm" id="btnSavePersona">💾 Lưu & Hot-Reload</button>` +
    `    </div>` +
    `  </div>` +
    `  <div class="card" style="display:flex;flex-direction:column;gap:10px;">` +
    `    <div class="card-title">` +
    `      <span>👤 Hồ sơ 2 tầng (user_profile.md)</span>` +
    `      <span class="pill emerald" id="profileTokBadge">Core ~${profile.core_est_tokens} · Tổng ~${profile.est_tokens} tok</span>` +
    `    </div>` +
    `    <div class="small muted mono-text">${escapeHtml(profile.path)}</div>` +
    `    <textarea class="textarea mono" id="profileEditor" rows="18">${escapeHtml(profile.content)}</textarea>` +
    `    <div class="small muted">Các nhóm chủ đề đã nhận diện: ${(profile.parsed?.topics || []).map((t) => `<span class="pill">${escapeHtml(t.title)}</span>`).join(" ") || "Chưa có"}</div>` +
    `    <div style="display:flex;justify-content:space-between;gap:8px;">` +
    `      <button class="btn btn-sm" id="btnResetProfile">↺ Reset từ mẫu (.bak)</button>` +
    `      <button class="btn btn-primary btn-sm" id="btnSaveProfile">💾 Lưu & Hot-Reload</button>` +
    `    </div>` +
    `  </div>` +
    `</div>`;

  const estTok = (s) => Math.max(0, Math.round(String(s || "").length / 3.5));
  document.getElementById("personaEditor")?.addEventListener("input", (e) => {
    document.getElementById("personaTokBadge").textContent = `~${estTok(e.target.value)} tokens`;
  });
  document.getElementById("profileEditor")?.addEventListener("input", (e) => {
    document.getElementById("profileTokBadge").textContent = `~${estTok(e.target.value)} tokens (chưa lưu)`;
  });

  document.getElementById("btnSavePersona")?.addEventListener("click", async () => {
    try {
      const content = document.getElementById("personaEditor").value;
      const r = await brainFetch("/api/persona", { method: "PUT", body: JSON.stringify({ content }) });
      showUiToast(`Đã lưu anna_persona.md (~${r.est_tokens} tok) — có hiệu lực ngay!`);
    } catch (err) {
      showUiToast(`Lỗi lưu Persona: ${err.message}`, true);
    }
  });
  document.getElementById("btnResetPersona")?.addEventListener("click", async () => {
    const ok = await showConfirmModal({
      title: "Reset Nhân cách Anna",
      message: "Reset anna_persona.md về mặc định? (Bản cũ sẽ được tự động sao lưu .bak)",
      confirmText: "Reset mặc định",
      danger: true,
    });
    if (!ok) return;
    try {
      await brainFetch("/api/persona/reset", { method: "POST" });
      showUiToast("Đã reset Persona (đã sao lưu .bak).");
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(`Lỗi reset Persona: ${err.message}`, true);
    }
  });

  document.getElementById("btnSaveProfile")?.addEventListener("click", async () => {
    try {
      const content = document.getElementById("profileEditor").value;
      const r = await brainFetch("/api/profile", { method: "PUT", body: JSON.stringify({ content }) });
      showUiToast(`Đã lưu user_profile.md (Core ~${r.core_est_tokens} tok) — có hiệu lực ngay!`);
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(`Lỗi lưu Profile: ${err.message}`, true);
    }
  });
  document.getElementById("btnResetProfile")?.addEventListener("click", async () => {
    const ok = await showConfirmModal({
      title: "Reset Hồ sơ người dùng",
      message: "Reset user_profile.md về file mẫu? (Bản cũ sẽ được sao lưu .bak)",
      confirmText: "Reset từ mẫu",
      danger: true,
    });
    if (!ok) return;
    try {
      await brainFetch("/api/profile/reset", { method: "POST" });
      showUiToast("Đã reset Profile.");
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(`Lỗi reset Profile: ${err.message}`, true);
    }
  });
}

// ------------------------------------------------------------------
// 3. PC Agent & Permissions + Whitelist CRUD + Approvals + Audit Log
// ------------------------------------------------------------------

async function renderPcAgentTab(body, isStale = () => false) {
  const [tools, audit] = await Promise.all([pcFetch("/api/pc/tools"), pcFetch("/api/pc/audit?limit=80")]);
  if (isStale()) return;
  const perms = tools.permissions || {};
  const pending = tools.pending_approvals || [];

  body.innerHTML =
    `<div class="grid-2" style="margin-bottom:14px;">` +
    `  <div class="card">` +
    `    <div class="card-title"><span>🛡 10 Quyền truy cập PC Agent</span></div>` +
    `    <div id="permList">${PERMISSION_META.map(
           ([key, title, desc]) =>
             `<div class="toggle-row">` +
             `  <div><strong>${escapeHtml(title)}</strong><div class="small muted">${escapeHtml(desc)}</div></div>` +
             `  <input type="checkbox" class="switch" data-perm="${key}" ${perms[key] ? "checked" : ""} />` +
             `</div>`
         ).join("")}</div>` +
    `  </div>` +
    `  <div style="display:flex;flex-direction:column;gap:14px;">` +
    `    <div class="card">` +
    `      <div class="card-title"><span>⏳ Hàng đợi duyệt lệnh nhạy cảm (TTL 60s)</span><span class="pill rose">${pending.length} chờ</span></div>` +
    `      <div id="pcApprovalList">${
             pending.length
               ? pending
                   .map(
                     (a) =>
                       `<div class="toggle-row">` +
                       `  <div><strong>${escapeHtml(a.label)}</strong><div class="small muted">${escapeHtml(a.details)} · còn ${a.expires_in_sec}s</div></div>` +
                       `  <div style="display:flex;gap:6px;">` +
                       `    <button class="btn btn-xs btn-emerald" data-approve="${escapeHtml(a.id)}">✓ Duyệt</button>` +
                       `    <button class="btn btn-xs btn-rose" data-reject="${escapeHtml(a.id)}">✕ Hủy</button>` +
                       `  </div>` +
                       `</div>`
                   )
                   .join("")
               : '<div class="muted small">Không có lệnh nhạy cảm nào đang chờ duyệt.</div>'
           }</div>` +
    `    </div>` +
    `    <div class="card">` +
    `      <div class="card-title"><span>📁 Thư mục Notes & Workspace</span></div>` +
    `      <label class="small muted">Notes dirs (mỗi dòng 1 đường dẫn tuyệt đối):</label>` +
    `      <textarea class="textarea mono" id="notesDirsInput" rows="2" style="width:100%;margin:4px 0 8px;">${escapeHtml((tools.notes_dirs || []).join("\n"))}</textarea>` +
    `      <label class="small muted">Workspace dirs (mỗi dòng 1 thư mục tồn tại):</label>` +
    `      <textarea class="textarea mono" id="wsDirsInput" rows="2" style="width:100%;margin:4px 0 8px;">${escapeHtml((tools.workspace_dirs || []).join("\n"))}</textarea>` +
    `      <button class="btn btn-sm btn-primary" id="btnSaveDirs">💾 Lưu thư mục</button>` +
    `    </div>` +
    `  </div>` +
    `</div>` +
    `<div class="grid-2" style="margin-bottom:14px;">` +
    `  <div class="card">` +
    `    <div class="card-title"><span>🚀 Whitelist Ứng dụng / URL / Thư mục (${(tools.apps || []).length})</span></div>` +
    `    <div style="max-height:240px;overflow-y:auto;margin-bottom:10px;">${(tools.apps || [])
           .map(
             (a) =>
               `<div class="toggle-row">` +
               `  <div style="min-width:0;"><strong>${escapeHtml(a.label)}</strong> <span class="pill cyan mono-text">${escapeHtml(a.id)}</span> <span class="pill">${escapeHtml(a.kind)}</span><div class="small muted mono-text" style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(a.target)}</div></div>` +
               `  <button class="btn btn-xs btn-rose" data-del-app="${escapeHtml(a.id)}">🗑</button>` +
               `</div>`
           )
           .join("")}</div>` +
    `    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">` +
    `      <input class="input" id="appId" placeholder="id (vd: spotify)" />` +
    `      <input class="input" id="appLabel" placeholder="Tên hiển thị" />` +
    `      <select class="select" id="appKind"><option value="command">command (exe)</option><option value="url">url</option><option value="folder">folder</option></select>` +
    `      <input class="input" id="appTarget" placeholder="Đường dẫn exe / https://... / folder" />` +
    `    </div>` +
    `    <button class="btn btn-sm btn-primary" id="btnAddApp" style="margin-top:8px;">+ Lưu vào Whitelist App</button>` +
    `  </div>` +
    `  <div class="card">` +
    `    <div class="card-title"><span>📜 Whitelist Script (shell=False · Luôn cần duyệt)</span></div>` +
    `    <div style="max-height:240px;overflow-y:auto;margin-bottom:10px;">${(tools.scripts || [])
           .map(
             (s) =>
               `<div class="toggle-row">` +
               `  <div style="min-width:0;"><strong>${escapeHtml(s.label)}</strong> <span class="pill purple mono-text">${escapeHtml(s.id)}</span><div class="small muted mono-text">${escapeHtml((s.argv || []).join(" "))}</div><div class="small muted">cwd: ${escapeHtml(s.cwd)}</div></div>` +
               `  <button class="btn btn-xs btn-rose" data-del-script="${escapeHtml(s.id)}">🗑</button>` +
               `</div>`
           )
           .join("")}</div>` +
    `    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">` +
    `      <input class="input" id="scrId" placeholder="id (vd: pio_check)" />` +
    `      <input class="input" id="scrLabel" placeholder="Tên mô tả" />` +
    `      <input class="input" id="scrArgv" placeholder="argv JSON hoặc cách nhau (vd: node --test)" />` +
    `      <input class="input" id="scrCwd" placeholder="Thư mục chạy (trong workspace_dirs)" />` +
    `    </div>` +
    `    <button class="btn btn-sm btn-primary" id="btnAddScript" style="margin-top:8px;">+ Lưu Script Preset</button>` +
    `  </div>` +
    `</div>` +
    `<div class="card">` +
    `  <div class="card-title"><span>📋 Nhật ký Kiểm toán (Audit Log)</span><span class="small muted">${(audit.entries || []).length} dòng gần nhất</span></div>` +
    `  <div style="max-height:260px;overflow-y:auto;">` +
    `    <table class="md-table"><thead><tr><th>Thời gian</th><th>Nguồn</th><th>Hành động</th><th>Trạng thái</th><th>Chi tiết</th></tr></thead><tbody>` +
    `      ${(audit.entries || [])
             .map(
               (e) =>
                 `<tr><td class="mono-text">${escapeHtml(e.ts)}</td><td>${escapeHtml(e.source)}</td><td class="mono-text">${escapeHtml(e.action)}</td>` +
                 `<td><span class="pill ${e.status === "approved" || e.status === "executed" ? "emerald" : e.status === "pending" ? "amber" : "rose"}">${escapeHtml(e.status)}</span></td>` +
                 `<td class="small">${escapeHtml(e.result_summary)}</td></tr>`
             )
             .join("") || '<tr><td colspan="5" class="muted">Chưa có sự kiện nào.</td></tr>'}` +
    `    </tbody></table>` +
    `  </div>` +
    `</div>`;

  body.querySelectorAll("[data-perm]").forEach((cb) => {
    cb.addEventListener("change", async () => {
      try {
        await pcFetch("/api/pc/permissions", {
          method: "POST",
          body: JSON.stringify({ permissions: { [cb.dataset.perm]: cb.checked } }),
        });
        showUiToast(`Đã cập nhật quyền ${cb.dataset.perm}.`);
      } catch (err) {
        cb.checked = !cb.checked;
        showUiToast(`Lỗi cập nhật quyền: ${err.message}`, true);
      }
    });
  });

  body.querySelectorAll("[data-approve]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        const r = await pcFetch(`/api/pc/approvals/${encodeURIComponent(btn.dataset.approve)}/approve`, { method: "POST" });
        showUiToast(r.ok ? `Đã thực thi ${r.action}!` : `Thất bại: ${r.result?.reason || ""}`, !r.ok);
        if (onApprovalsChangedCb) onApprovalsChangedCb();
        if (!isStale()) await renderActiveSubtab();
      } catch (err) {
        btn.disabled = false;
        showUiToast(`Lỗi duyệt lệnh: ${err.message}`, true);
      }
    });
  });
  body.querySelectorAll("[data-reject]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        await pcFetch(`/api/pc/approvals/${encodeURIComponent(btn.dataset.reject)}/reject`, { method: "POST" });
        showUiToast("Đã hủy lệnh chờ duyệt.");
        if (onApprovalsChangedCb) onApprovalsChangedCb();
        if (!isStale()) await renderActiveSubtab();
      } catch (err) {
        btn.disabled = false;
        showUiToast(`Lỗi hủy lệnh: ${err.message}`, true);
      }
    });
  });

  document.getElementById("btnSaveDirs")?.addEventListener("click", async () => {
    const notes_dirs = document.getElementById("notesDirsInput").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const workspace_dirs = document.getElementById("wsDirsInput").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    try {
      await pcFetch("/api/pc/dirs", { method: "POST", body: JSON.stringify({ notes_dirs, workspace_dirs }) });
      showUiToast("Đã lưu danh sách thư mục!");
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(err.message, true);
    }
  });

  document.getElementById("btnAddApp")?.addEventListener("click", async () => {
    try {
      await pcFetch("/api/pc/apps", {
        method: "POST",
        body: JSON.stringify({
          id: document.getElementById("appId").value.trim(),
          label: document.getElementById("appLabel").value.trim(),
          kind: document.getElementById("appKind").value,
          target: document.getElementById("appTarget").value.trim(),
          args: [],
        }),
      });
      showUiToast("Đã thêm App vào whitelist!");
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(err.message, true);
    }
  });
  body.querySelectorAll("[data-del-app]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await pcFetch(`/api/pc/apps/${encodeURIComponent(btn.dataset.delApp)}`, { method: "DELETE" });
        if (!isStale()) await renderActiveSubtab();
      } catch (err) {
        showUiToast(`Lỗi xóa App: ${err.message}`, true);
      }
    });
  });

  document.getElementById("btnAddScript")?.addEventListener("click", async () => {
    const rawArgv = document.getElementById("scrArgv").value.trim();
    let argv = [];
    if (rawArgv.startsWith("[")) {
      try {
        argv = JSON.parse(rawArgv);
      } catch (_) {
        showUiToast('JSON argv không hợp lệ (VD: ["node", "--test"]).', true);
        return;
      }
    } else {
      argv = rawArgv.split(/\s+/).filter(Boolean);
    }
    try {
      await pcFetch("/api/pc/scripts", {
        method: "POST",
        body: JSON.stringify({
          id: document.getElementById("scrId").value.trim(),
          label: document.getElementById("scrLabel").value.trim(),
          argv,
          cwd: document.getElementById("scrCwd").value.trim(),
          timeout_sec: 30,
        }),
      });
      showUiToast("Đã lưu Script preset (shell=False)!");
      if (!isStale()) await renderActiveSubtab();
    } catch (err) {
      showUiToast(err.message, true);
    }
  });
  body.querySelectorAll("[data-del-script]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await pcFetch(`/api/pc/scripts/${encodeURIComponent(btn.dataset.delScript)}`, { method: "DELETE" });
        if (!isStale()) await renderActiveSubtab();
      } catch (err) {
        showUiToast(`Lỗi xóa Script: ${err.message}`, true);
      }
    });
  });
}

// ------------------------------------------------------------------
// 4. Context Hub & Gemini Token / Cost Overview
// ------------------------------------------------------------------

async function renderContextHubTab(body, isStale = () => false) {
  const [inv, notes, sleep, usage] = await Promise.all([
    brainFetch("/api/inventory/status"),
    pcFetch("/api/notes/preview"),
    brainFetch("/api/sleep/recent?limit=10").catch(() => ({ sessions: [] })),
    brainFetch("/api/usage/tokens?days=14"),
  ]);
  if (isStale()) return;

  const totals = usage.totals || { calls: 0, prompt_tokens: 0, output_tokens: 0, est_cost_usd: 0 };
  const daily = usage.daily || [];
  const maxTok = Math.max(1, ...daily.map((d) => (d.prompt_tokens || 0) + (d.output_tokens || 0)));

  body.innerHTML =
    `<div class="grid-2" style="margin-bottom:14px;">` +
    `  <div class="card">` +
    `    <div class="card-title"><span>💎 Gemini Token & Chi phí ước tính (14 ngày)</span><span class="pill cyan">$${Number(totals.est_cost_usd || 0).toFixed(4)}</span></div>` +
    `    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px;">` +
    `      <span class="pill">Lượt gọi: <strong>${totals.calls}</strong></span>` +
    `      <span class="pill cyan">Input: <strong>${(totals.prompt_tokens || 0).toLocaleString()}</strong></span>` +
    `      <span class="pill rose">Output: <strong>${(totals.output_tokens || 0).toLocaleString()}</strong></span>` +
    `    </div>` +
    `    <div style="display:flex;align-items:flex-end;gap:6px;height:110px;padding:8px 4px;border:1px solid var(--border);border-radius:8px;background:var(--bg-elev);">` +
    `      ${daily.length
             ? daily
                 .map((d) => {
                   const tot = (d.prompt_tokens || 0) + (d.output_tokens || 0);
                   const pct = Math.max(6, Math.round((tot / maxTok) * 100));
                   return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end;" title="${d.date}: ${tot.toLocaleString()} tok ($${d.est_cost_usd})">` +
                     `<div style="width:100%;max-width:26px;height:${pct}%;background:linear-gradient(180deg,var(--cyan),#0284c7);border-radius:4px 4px 0 0;"></div>` +
                     `<span class="small muted" style="font-size:10px;">${d.date.slice(5)}</span></div>`;
                 })
                 .join("")
             : '<div class="muted small" style="margin:auto;">Chưa có dữ liệu gọi Gemini trong 14 ngày qua.</div>'}` +
    `    </div>` +
    `    <table class="md-table" style="margin-top:10px;"><thead><tr><th>Model</th><th>Lượt</th><th>Input</th><th>Output</th><th>Ước tính ($)</th></tr></thead><tbody>` +
    `      ${(usage.by_model || [])
             .map((m) => `<tr><td class="mono-text">${escapeHtml(m.model)}</td><td>${m.calls}</td><td>${m.prompt_tokens.toLocaleString()}</td><td>${m.output_tokens.toLocaleString()}</td><td>$${Number(m.est_cost_usd).toFixed(4)}</td></tr>`)
             .join("") || '<tr><td colspan="5" class="muted">Trống</td></tr>'}` +
    `    </tbody></table>` +
    `  </div>` +
    `  <div style="display:flex;flex-direction:column;gap:14px;">` +
    `    <div class="card">` +
    `      <div class="card-title"><span>📦 Trạng thái đồng bộ Kho EE Lab</span><span class="pill ${inv.synced ? "emerald" : "amber"}">${inv.synced ? "Đã đồng bộ" : "Chưa đồng bộ"}</span></div>` +
    `      <div class="small muted">Cập nhật: ${escapeHtml(inv.updated_at || "--")}</div>` +
    `      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">` +
    `        <span class="pill cyan">Linh kiện: ${inv.counts?.parts || 0}</span>` +
    `        <span class="pill">Hộp: ${inv.counts?.boxes || 0}</span>` +
    `        <span class="pill">Dự án: ${inv.counts?.projects || 0}</span>` +
    `        <span class="pill rose">BOM chưa mua: ${inv.counts?.unbought_bom || 0}</span>` +
    `      </div>` +
    `    </div>` +
    `    <div class="card">` +
    `      <div class="card-title"><span>📝 Ghi chú cục bộ Anna có thể đọc</span><span class="pill">${(notes.files || []).length} tệp</span></div>` +
    `      <div style="max-height:150px;overflow-y:auto;">` +
    `        ${(notes.files || [])
               .slice(0, 15)
               .map((f) => `<div class="toggle-row"><span class="mono-text">${escapeHtml(f.rel_path)}</span><span class="small muted">${(f.size_bytes / 1024).toFixed(1)} KB</span></div>`)
               .join("") || '<div class="muted small">Chưa có tệp .md/.txt nào trong thư mục Notes.</div>'}` +
    `      </div>` +
    `    </div>` +
    `  </div>` +
    `</div>` +
    `<div class="card">` +
    `  <div class="card-title"><span>😴 Phiên ngủ gần nhất (Bedlight SD)</span></div>` +
    `  <table class="md-table"><thead><tr><th>Bắt đầu</th><th>Kết thúc</th><th>Thời lượng</th><th>Loại</th><th>TB °C</th><th>TB CO2</th><th>Max CO2</th></tr></thead><tbody>` +
    `    ${(sleep.sessions || [])
           .slice()
           .reverse()
           .map(
             (s) =>
               `<tr><td class="mono-text">${escapeHtml(s.start_ts)}</td><td class="mono-text">${escapeHtml(s.end_ts)}</td>` +
               `<td><strong>${Math.floor(Number(s.dur_min || 0) / 60)}h ${Number(s.dur_min || 0) % 60}m</strong></td><td>${escapeHtml(s.type || "sleep")}</td>` +
               `<td>${escapeHtml(s.avg_temp_c)}°C</td><td>${escapeHtml(s.avg_co2_ppm)} ppm</td><td>${escapeHtml(s.max_co2_ppm)} ppm</td></tr>`
           )
           .join("") || '<tr><td colspan="7" class="muted">Bedlight đang offline hoặc chưa có phiên ngủ.</td></tr>'}` +
    `  </tbody></table>` +
    `</div>`;
}
