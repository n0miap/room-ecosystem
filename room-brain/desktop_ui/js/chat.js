/**
 * Anna Studio Multi-Session Chat (Gemini / Antigravity style):
 * - Session CRUD, Pin, Rename, Branch, Search, Incognito
 * - Real-time SSE streaming with Markdown, Code Copy/Artifact, LaTeX, JP+Vietsub
 * - Edit & Regenerate, Drag/Drop & Ctrl+V Attachments, /slash & @context chips
 * - Voice Mic recording -> Gemini Transcribe (review-before-send) + Per-session TTS playback
 */
import {
  apiState,
  authHeaders,
  brainFetch,
  fetchAuthorizedAudioBlobUrl,
  showUiToast,
  streamSsePost,
} from "./api.js";
import { openArtifact } from "./artifact.js";
import { escapeHtml, renderMarkdown } from "./markdown.js";

const SLASH_COMMANDS = [
  { cmd: "/den 50", desc: "Chỉnh độ sáng đèn giường 0–100% (hoặc /den bat, /den tat)" },
  { cmd: "/quat bat", desc: "Bật / tắt quạt phòng (/quat bat | /quat tat)" },
  { cmd: "/ngu", desc: "Chế độ ngủ êm dịu (hoặc /ngu 30 để hẹn giờ 30 phút)" },
  { cmd: "/lab ", desc: "Tra cứu kho linh kiện, BOM & dự án EE Lab" },
  { cmd: "/pc ", desc: "Xem CPU/RAM/GPU RTX 5050 & git status workspace" },
  { cmd: "/sleep ", desc: "Tóm tắt lịch sử giấc ngủ Bedlight gần nhất" },
  { cmd: "/incognito", desc: "Mở nhanh phiên Ẩn danh (không lưu lịch sử/memory)" },
];

const chatState = {
  sessions: [],
  activeSession: null,
  turns: [],
  incognitoTurns: [],
  forcedContext: new Set(),
  attachments: [],
  streaming: false,
  abortCtrl: null,
  language: "vi",
  modelMode: "auto",
  ttsEnabled: true,
  searchQuery: "",
  recording: false,
  mediaRecorder: null,
  audioChunks: [],
  activeAudioEl: null,
  onApprovalsChanged: null,
};

export async function initChatStudio({ onApprovalsChanged } = {}) {
  chatState.onApprovalsChanged = onApprovalsChanged || null;
  bindChatEvents();
  await refreshSessions(true);
}

export function focusChatInput() {
  const input = document.getElementById("chatInput");
  if (input) input.focus();
}

function bindChatEvents() {
  document.getElementById("btnToggleSidebar")?.addEventListener("click", () => {
    document.getElementById("sessionSidebar")?.classList.toggle("collapsed");
  });

  document.getElementById("btnNewSession")?.addEventListener("click", () => createNewSession(false));
  document.getElementById("btnIncognitoSession")?.addEventListener("click", () => createNewSession(true));
  document.getElementById("btnBranchSession")?.addEventListener("click", branchCurrentSession);

  let searchTimer = null;
  document.getElementById("sessionSearchInput")?.addEventListener("input", (e) => {
    chatState.searchQuery = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (chatState.searchQuery) {
        runSessionSearch(chatState.searchQuery);
      } else {
        renderSessionList(chatState.sessions);
      }
    }, 220);
  });

  // Context pills
  document.querySelectorAll("#contextChips .ctx-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tag = btn.dataset.ctx;
      if (chatState.forcedContext.has(tag)) {
        chatState.forcedContext.delete(tag);
        btn.classList.remove("active");
      } else {
        chatState.forcedContext.add(tag);
        btn.classList.add("active");
      }
    });
  });

  // Language & Model segmented controls
  document.querySelectorAll("#langSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      chatState.language = btn.dataset.lang;
      syncComposerToggles();
      persistSessionPrefs();
    });
  });
  document.querySelectorAll("#modelSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      chatState.modelMode = btn.dataset.model;
      syncComposerToggles();
      persistSessionPrefs();
    });
  });
  document.getElementById("btnTtsToggle")?.addEventListener("click", () => {
    chatState.ttsEnabled = !chatState.ttsEnabled;
    syncComposerToggles();
    persistSessionPrefs();
  });

  // Composer input & slash popup
  const input = document.getElementById("chatInput");
  input?.addEventListener("input", () => {
    autoResizeTextarea(input);
    updateSlashPopup(input.value);
  });
  input?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideSlashPopup();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      hideSlashPopup();
      sendCurrentMessage();
    }
  });
  input?.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of items) {
      if (it.kind === "file") {
        const file = it.getAsFile();
        if (file) {
          e.preventDefault();
          addAttachmentFile(file);
        }
      }
    }
  });

  // Drag & drop attachments
  const box = document.getElementById("composerBox");
  box?.addEventListener("dragover", (e) => {
    e.preventDefault();
    box.classList.add("drag-over");
  });
  box?.addEventListener("dragleave", () => box.classList.remove("drag-over"));
  box?.addEventListener("drop", (e) => {
    e.preventDefault();
    box.classList.remove("drag-over");
    const files = e.dataTransfer?.files;
    if (files) {
      for (const f of files) addAttachmentFile(f);
    }
  });

  // File picker
  const fileIn = document.getElementById("hiddenFileInput");
  document.getElementById("btnAttachFile")?.addEventListener("click", () => fileIn?.click());
  fileIn?.addEventListener("change", () => {
    if (fileIn.files) {
      for (const f of fileIn.files) addAttachmentFile(f);
      fileIn.value = "";
    }
  });

  // Send / Stop
  document.getElementById("btnSendChat")?.addEventListener("click", () => {
    if (chatState.streaming && chatState.abortCtrl) {
      chatState.abortCtrl.abort();
      return;
    }
    sendCurrentMessage();
  });

  // Mic record (review-before-send via Gemini Transcribe)
  document.getElementById("btnMicRecord")?.addEventListener("click", toggleMicRecording);
}

function autoResizeTextarea(el) {
  el.style.height = "auto";
  el.style.height = Math.min(180, Math.max(26, el.scrollHeight)) + "px";
}

function updateSlashPopup(val) {
  const pop = document.getElementById("slashPopup");
  if (!pop) return;
  const trimmed = val.trimStart();
  if (!trimmed.startsWith("/") || trimmed.includes(" ")) {
    hideSlashPopup();
    return;
  }
  const needle = trimmed.toLowerCase();
  const hits = SLASH_COMMANDS.filter((c) => c.cmd.toLowerCase().startsWith(needle));
  if (!hits.length) {
    hideSlashPopup();
    return;
  }
  pop.innerHTML = hits
    .map(
      (c, i) =>
        `<div class="slash-item" data-slash-idx="${i}"><strong style="color:var(--cyan);">${escapeHtml(c.cmd)}</strong><span class="muted small">${escapeHtml(c.desc)}</span></div>`
    )
    .join("");
  pop.querySelectorAll(".slash-item").forEach((el) => {
    el.addEventListener("click", () => {
      const cmd = hits[Number(el.dataset.slashIdx)].cmd;
      hideSlashPopup();
      if (cmd === "/incognito") {
        document.getElementById("chatInput").value = "";
        createNewSession(true);
        return;
      }
      const input = document.getElementById("chatInput");
      input.value = cmd;
      input.focus();
      autoResizeTextarea(input);
    });
  });
  pop.classList.add("visible");
}

function hideSlashPopup() {
  document.getElementById("slashPopup")?.classList.remove("visible");
}

function syncComposerToggles() {
  document.querySelectorAll("#langSeg .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.lang === chatState.language);
  });
  document.querySelectorAll("#modelSeg .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.model === chatState.modelMode);
  });
  const ttsBtn = document.getElementById("btnTtsToggle");
  if (ttsBtn) {
    ttsBtn.textContent = chatState.ttsEnabled ? "🔊 TTS: BẬT" : "🔇 TTS: TẮT";
    ttsBtn.classList.toggle("btn-primary", chatState.ttsEnabled);
  }
}

async function persistSessionPrefs() {
  const s = chatState.activeSession;
  if (!s || s.incognito) return;
  try {
    const res = await brainFetch(`/api/sessions/${s.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        language: chatState.language,
        model_mode: chatState.modelMode,
        tts_enabled: chatState.ttsEnabled,
      }),
    });
    if (res.session) chatState.activeSession = res.session;
  } catch (_) {}
}

async function refreshSessions(selectFirst = false) {
  try {
    const res = await brainFetch("/api/sessions");
    chatState.sessions = res.sessions || [];
    renderSessionList(chatState.sessions);
    if (selectFirst) {
      if (chatState.sessions.length > 0) {
        await selectSession(chatState.sessions[0]);
      } else {
        await createNewSession(false);
      }
    }
  } catch (err) {
    showUiToast(`Không tải được danh sách phiên: ${err.message}`, true);
  }
}

async function runSessionSearch(q) {
  try {
    const res = await brainFetch(`/api/sessions/search?q=${encodeURIComponent(q)}`);
    renderSessionList(res.results || [], true);
  } catch (_) {}
}

function groupSessionsByDate(sessions) {
  const groups = { pinned: [], today: [], yesterday: [], week: [], older: [] };
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 86400 * 1000;

  for (const s of sessions) {
    if (s.pinned) {
      groups.pinned.push(s);
      continue;
    }
    const ts = Date.parse(s.updated_at || s.created_at || "") || 0;
    if (ts >= startOfToday) groups.today.push(s);
    else if (ts >= startOfToday - dayMs) groups.yesterday.push(s);
    else if (ts >= startOfToday - 7 * dayMs) groups.week.push(s);
    else groups.older.push(s);
  }
  return groups;
}

function renderSessionList(sessions, isSearch = false) {
  const listEl = document.getElementById("sessionList");
  if (!listEl) return;
  if (!sessions.length) {
    listEl.innerHTML = `<div class="muted small" style="padding:14px;text-align:center;">${isSearch ? "Không tìm thấy kết quả." : "Chưa có phiên nào."}</div>`;
    return;
  }

  const renderRow = (s) => {
    const active = chatState.activeSession && chatState.activeSession.id === s.id;
    const pinIcon = s.pinned ? "📌 " : "";
    return (
      `<div class="session-item ${active ? "active" : ""}" data-sid="${escapeHtml(s.id)}">` +
      `  <div class="session-item-title" title="${escapeHtml(s.title)}">${pinIcon}${escapeHtml(s.title)}</div>` +
      `  <div class="session-item-menu">` +
      `    <button class="icon-mini" data-act="pin" title="Ghim/Bỏ ghim">📌</button>` +
      `    <button class="icon-mini" data-act="rename" title="Đổi tên">✎</button>` +
      `    <button class="icon-mini" data-act="delete" title="Xóa phiên">🗑</button>` +
      `  </div>` +
      `</div>`
    );
  };

  if (isSearch) {
    listEl.innerHTML = `<div class="session-group-label">Kết quả tìm kiếm</div>` + sessions.map(renderRow).join("");
  } else {
    const g = groupSessionsByDate(sessions);
    const sections = [
      ["Đã ghim", g.pinned],
      ["Hôm nay", g.today],
      ["Hôm qua", g.yesterday],
      ["7 ngày qua", g.week],
      ["Cũ hơn", g.older],
    ];
    listEl.innerHTML = sections
      .filter(([, arr]) => arr.length > 0)
      .map(([lbl, arr]) => `<div class="session-group-label">${lbl}</div>` + arr.map(renderRow).join(""))
      .join("");
  }

  listEl.querySelectorAll(".session-item").forEach((el) => {
    const sid = el.dataset.sid;
    el.addEventListener("click", (e) => {
      if (e.target.closest(".icon-mini")) return;
      const found = chatState.sessions.find((x) => x.id === sid) || { id: sid, title: el.querySelector(".session-item-title")?.textContent || "Phiên" };
      selectSession(found);
    });
    el.querySelectorAll(".icon-mini").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        const found = chatState.sessions.find((x) => x.id === sid);
        if (act === "pin" && found) {
          await brainFetch(`/api/sessions/${sid}`, { method: "PATCH", body: JSON.stringify({ pinned: !found.pinned }) });
          await refreshSessions(false);
        } else if (act === "rename" && found) {
          const nxt = window.prompt("Đổi tên cuộc trò chuyện:", found.title);
          if (nxt && nxt.trim()) {
            await brainFetch(`/api/sessions/${sid}`, { method: "PATCH", body: JSON.stringify({ title: nxt.trim() }) });
            if (chatState.activeSession?.id === sid) {
              chatState.activeSession.title = nxt.trim();
              document.getElementById("activeSessionTitle").textContent = nxt.trim();
            }
            await refreshSessions(false);
          }
        } else if (act === "delete") {
          if (!window.confirm("Xóa toàn bộ lịch sử phiên này?")) return;
          await brainFetch(`/api/sessions/${sid}`, { method: "DELETE" });
          const wasActive = chatState.activeSession?.id === sid;
          await refreshSessions(wasActive);
        }
      });
    });
  });
}

async function createNewSession(incognito = false) {
  try {
    const res = await brainFetch("/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        title: incognito ? "Phiên Ẩn danh" : "Cuộc trò chuyện mới",
        incognito,
        language: chatState.language,
        model_mode: chatState.modelMode,
        tts_enabled: chatState.ttsEnabled,
      }),
    });
    const sess = res.session;
    if (incognito) {
      chatState.activeSession = sess;
      chatState.turns = [];
      chatState.incognitoTurns = [];
      updateSessionHeader();
      renderMessages();
      showUiToast("Đã bật Phiên Ẩn danh — không lưu lịch sử & ký ức.");
    } else {
      await refreshSessions(false);
      await selectSession(sess);
    }
  } catch (err) {
    showUiToast(`Lỗi tạo phiên: ${err.message}`, true);
  }
}

async function selectSession(sess) {
  chatState.activeSession = sess;
  chatState.language = sess.language || "vi";
  chatState.modelMode = sess.model_mode || "auto";
  chatState.ttsEnabled = sess.tts_enabled !== false;
  syncComposerToggles();
  updateSessionHeader();
  renderSessionList(chatState.sessions);
  if (sess.incognito) {
    chatState.turns = [];
    renderMessages();
    return;
  }
  try {
    const res = await brainFetch(`/api/sessions/${sess.id}/turns?limit=200`);
    chatState.turns = res.turns || [];
    if (res.session) {
      chatState.activeSession = res.session;
      chatState.language = res.session.language || chatState.language;
      chatState.modelMode = res.session.model_mode || chatState.modelMode;
      chatState.ttsEnabled = res.session.tts_enabled !== false;
      syncComposerToggles();
    }
    updateSessionHeader();
    renderMessages();
  } catch (err) {
    showUiToast(`Không tải được lịch sử: ${err.message}`, true);
  }
}

async function branchCurrentSession() {
  const s = chatState.activeSession;
  if (!s || s.incognito) {
    showUiToast("Không thể nhân nhánh phiên Ẩn danh.", true);
    return;
  }
  try {
    const res = await brainFetch(`/api/sessions/${s.id}/branch`, { method: "POST", body: JSON.stringify({}) });
    await refreshSessions(false);
    await selectSession(res.session);
    showUiToast(`Đã tạo nhánh mới: ${res.session.title}`);
  } catch (err) {
    showUiToast(`Lỗi nhân nhánh: ${err.message}`, true);
  }
}

function updateSessionHeader() {
  const s = chatState.activeSession;
  const titleEl = document.getElementById("activeSessionTitle");
  const incogPill = document.getElementById("incognitoPill");
  if (titleEl) titleEl.textContent = s?.title || "Anna Studio";
  if (incogPill) incogPill.style.display = s?.incognito ? "inline-flex" : "none";
}

function renderAttachmentsStrip() {
  const strip = document.getElementById("attachmentStrip");
  if (!strip) return;
  if (!chatState.attachments.length) {
    strip.innerHTML = "";
    return;
  }
  strip.innerHTML = chatState.attachments
    .map((att, idx) => {
      const safeMime = escapeHtml(att.mime_type || "application/octet-stream");
      const thumb = (att.mime_type || "").startsWith("image/")
        ? `<img src="data:${safeMime};base64,${att.data_b64}" alt="" />`
        : "📄";
      return `<div class="att-thumb">${thumb}<span>${escapeHtml(att.name)}</span><button class="icon-mini" data-rm-att="${idx}">✕</button></div>`;
    })
    .join("");
  strip.querySelectorAll("[data-rm-att]").forEach((btn) => {
    btn.addEventListener("click", () => {
      chatState.attachments.splice(Number(btn.dataset.rmAtt), 1);
      renderAttachmentsStrip();
    });
  });
}

function addAttachmentFile(file) {
  if (chatState.attachments.length >= 4) {
    showUiToast("Tối đa 4 tệp đính kèm mỗi lượt.", true);
    return;
  }
  if (file.size > 4 * 1024 * 1024) {
    showUiToast(`Tệp ${file.name} vượt quá 4 MB.`, true);
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const res = String(reader.result || "");
    const b64 = res.includes(",") ? res.split(",")[1] : res;
    chatState.attachments.push({
      name: file.name || "pasted_image.png",
      mime_type: file.type || "application/octet-stream",
      data_b64: b64,
    });
    renderAttachmentsStrip();
  };
  reader.readAsDataURL(file);
}

function renderMessages() {
  const host = document.getElementById("chatMessages");
  if (!host) return;
  const turns = chatState.activeSession?.incognito ? chatState.incognitoTurns : chatState.turns;

  if (!turns.length) {
    host.innerHTML =
      `<div class="welcome-hero">` +
      `  <h1>Chào nomiap! Anna Studio đã sẵn sàng</h1>` +
      `  <p>Trò chuyện đa phiên, phân tích mạch/code/LaTeX, điều khiển Bedlight & PC Agent, hoặc gắn ngữ cảnh <span class="pill cyan">@lab</span> <span class="pill cyan">@pc</span> <span class="pill cyan">@sleep</span>.</p>` +
      `  <div class="quick-chips">` +
      `    <button class="quick-chip" data-q="/den 40">💡 /den 40 — Đèn 40%</button>` +
      `    <button class="quick-chip" data-q="@lab Linh kiện nào sắp hết cần mua?">📦 @lab Kiểm tra kho thiếu</button>` +
      `    <button class="quick-chip" data-q="@pc Xem CPU, RAM, GPU RTX 5050 và git status giúp mình">🖥 @pc Kiểm tra PC & Git</button>` +
      `    <button class="quick-chip" data-q="@sleep Hôm qua mình ngủ mấy tiếng?">😴 @sleep Lịch sử giấc ngủ</button>` +
      `    <button class="quick-chip" data-q="Giải thích nguyên lý mạch lọc thông thấp RC bậc 1 kèm công thức LaTeX và code Python vẽ Bode">📐 Thử LaTeX + Code</button>` +
      `  </div>` +
      `</div>`;
    host.querySelectorAll(".quick-chip").forEach((c) => {
      c.addEventListener("click", () => {
        const inp = document.getElementById("chatInput");
        inp.value = c.dataset.q;
        sendCurrentMessage();
      });
    });
    return;
  }

  host.innerHTML = "";
  turns.forEach((turn, idx) => {
    host.appendChild(buildMessageRow(turn, idx));
  });
  host.scrollTop = host.scrollHeight;
}

function buildMessageRow(turn, idx) {
  const row = document.createElement("div");
  row.className = `msg-row ${turn.role === "user" ? "user" : "assistant"}`;
  if (turn.id) row.dataset.turnId = String(turn.id);

  const avatar = document.createElement("div");
  avatar.className = "msg-avatar";
  avatar.textContent = turn.role === "user" ? "N" : "A";

  const bodyWrap = document.createElement("div");
  bodyWrap.className = "msg-body-wrap";

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble md-content";

  const rendered = fillBubbleContent(bubble, turn.text, turn.attachments);

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const badges = [];
  if (turn.model_used) badges.push(`<span class="pill">${escapeHtml(turn.model_used)}</span>`);
  if (turn.route) badges.push(`<span class="pill cyan">${escapeHtml(turn.route)}</span>`);
  if (turn.action && turn.action !== "gemini.chat") badges.push(`<span class="pill rose">⚡ ${escapeHtml(turn.action)}</span>`);
  if (turn.latency_ms) badges.push(`<span>${(turn.latency_ms / 1000).toFixed(2)}s</span>`);
  meta.innerHTML = badges.join("");

  const actions = document.createElement("div");
  actions.className = "msg-actions";

  if (turn.role === "user") {
    const editBtn = makeMiniBtn("✎ Sửa & gửi lại", () => startEditTurn(turn, idx));
    actions.appendChild(editBtn);
  } else {
    if (turn.audio_url) {
      actions.appendChild(makeMiniBtn("🔊 Nghe", () => playAudioUrl(turn.audio_url)));
    }
    actions.appendChild(
      makeMiniBtn("📋 Copy", async () => {
        await navigator.clipboard.writeText(turn.text || "");
        showUiToast("Đã copy câu trả lời.");
      })
    );
    if (idx === (chatState.activeSession?.incognito ? chatState.incognitoTurns.length : chatState.turns.length) - 1) {
      actions.appendChild(makeMiniBtn("↻ Tạo lại", () => regenerateLastTurn()));
    }
    actions.appendChild(
      makeMiniBtn("🧠 Lưu Memory", async () => {
        const fact = window.prompt("Lưu điều này vào ký ức dài hạn của Anna:", (turn.text || "").slice(0, 140));
        if (fact && fact.trim().length >= 3) {
          await brainFetch("/api/memories", {
            method: "POST",
            body: JSON.stringify({ fact: fact.trim(), category: "general", pinned: false }),
          });
          showUiToast("Đã lưu vào Memory!");
        }
      })
    );
    if (rendered.codeBlocks.length === 0 && (turn.text || "").includes("|")) {
      actions.appendChild(
        makeMiniBtn("📄 Artifact", () => openArtifact({ title: "Bảng / Markdown", kind: "markdown", content: turn.text }))
      );
    }
  }

  meta.appendChild(actions);
  bodyWrap.appendChild(bubble);
  bodyWrap.appendChild(meta);
  row.appendChild(avatar);
  row.appendChild(bodyWrap);
  return row;
}

function fillBubbleContent(bubble, text, attachments = []) {
  let attHtml = "";
  if (attachments && attachments.length) {
    attHtml =
      `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">` +
      attachments.map((a) => `<span class="pill">📎 ${escapeHtml(a.name || "file")}</span>`).join("") +
      `</div>`;
  }
  let mainTxt = String(text || "");
  let subTxt = "";
  if (mainTxt.includes("---VIETSUB---")) {
    const parts = mainTxt.split("---VIETSUB---");
    mainTxt = parts[0].trim();
    subTxt = parts.slice(1).join("---VIETSUB---").trim();
  }
  const rendered = renderMarkdown(mainTxt);
  const subHtml = subTxt ? `<div class="vietsub-box"><strong>Vietsub:</strong> ${renderMarkdown(subTxt).html}</div>` : "";
  bubble.innerHTML = attHtml + rendered.html + subHtml;

  bubble.querySelectorAll("[data-copy-code]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cb = rendered.codeBlocks[Number(btn.dataset.copyCode)];
      if (!cb) return;
      await navigator.clipboard.writeText(cb.code);
      showUiToast("Đã sao chép code!");
    });
  });
  bubble.querySelectorAll("[data-open-artifact]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cb = rendered.codeBlocks[Number(btn.dataset.openArtifact)];
      if (!cb) return;
      const isSvg = cb.lang.toLowerCase() === "svg" || cb.code.trim().startsWith("<svg");
      openArtifact({
        title: isSvg ? "SVG Preview" : `Code (${cb.lang})`,
        kind: isSvg ? "svg" : "code",
        lang: cb.lang,
        content: cb.code,
      });
    });
  });
  return rendered;
}

function makeMiniBtn(label, onClick) {
  const b = document.createElement("button");
  b.className = "btn btn-xs btn-ghost";
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

async function playAudioUrl(audioUrl) {
  try {
    if (chatState.activeAudioEl) {
      chatState.activeAudioEl.pause();
      chatState.activeAudioEl = null;
    }
    const blobUrl = await fetchAuthorizedAudioBlobUrl(audioUrl);
    const audio = new Audio(blobUrl);
    chatState.activeAudioEl = audio;
    audio.onended = () => URL.revokeObjectURL(blobUrl);
    await audio.play();
  } catch (err) {
    showUiToast(`Không phát được âm thanh: ${err.message}`, true);
  }
}

async function startEditTurn(turn, idx = -1) {
  const edited = window.prompt("Sửa tin nhắn và gửi lại từ điểm này:", turn.text || "");
  if (!edited || !edited.trim()) return;
  await sendCurrentMessage({ overrideText: edited.trim(), editFromTurnId: turn.id || null, editIndex: idx });
}

async function regenerateLastTurn() {
  if (chatState.activeSession?.incognito) {
    const lastUser = [...chatState.incognitoTurns].reverse().find((t) => t.role === "user");
    if (!lastUser) return;
    while (chatState.incognitoTurns.length && chatState.incognitoTurns[chatState.incognitoTurns.length - 1].role !== "user") {
      chatState.incognitoTurns.pop();
    }
    chatState.incognitoTurns.pop();
    await sendCurrentMessage({ overrideText: lastUser.text });
    return;
  }
  await sendCurrentMessage({ regenerate: true });
}

async function sendCurrentMessage({ overrideText = null, editFromTurnId = null, editIndex = -1, regenerate = false } = {}) {
  if (chatState.streaming) return;
  const input = document.getElementById("chatInput");
  const text = overrideText !== null ? overrideText : (input?.value || "").trim();

  if (text === "/incognito") {
    if (input) input.value = "";
    await createNewSession(true);
    return;
  }
  if (!regenerate && !text && !chatState.attachments.length) return;
  if (!chatState.activeSession) await createNewSession(false);

  const sess = chatState.activeSession;
  const isIncog = Boolean(sess.incognito);
  const atts = [...chatState.attachments];
  if (overrideText === null && input) {
    input.value = "";
    autoResizeTextarea(input);
  }
  chatState.attachments = [];
  renderAttachmentsStrip();

  // Optimistic UI render
  const host = document.getElementById("chatMessages");
  if (!regenerate) {
    const userTurn = { role: "user", text: text || "(Đính kèm tệp)", attachments: atts };
    if (isIncog) {
      if (editIndex >= 0 && editIndex < chatState.incognitoTurns.length) {
        chatState.incognitoTurns = chatState.incognitoTurns.slice(0, editIndex);
      }
      chatState.incognitoTurns.push(userTurn);
    } else {
      if (editFromTurnId) {
        chatState.turns = chatState.turns.filter((t) => !t.id || t.id < editFromTurnId);
      }
      chatState.turns.push(userTurn);
    }
  } else if (!isIncog) {
    while (chatState.turns.length && chatState.turns[chatState.turns.length - 1].role === "assistant") {
      chatState.turns.pop();
    }
  }
  renderMessages();

  // Live streaming assistant bubble
  const liveTurn = { role: "assistant", text: "", model_used: "", route: "streaming", latency_ms: 0 };
  const liveRow = buildMessageRow(liveTurn, 9999);
  const liveBubble = liveRow.querySelector(".msg-bubble");
  liveBubble.innerHTML = `<span class="muted">Anna đang suy nghĩ...</span>`;
  host.appendChild(liveRow);
  host.scrollTop = host.scrollHeight;

  chatState.streaming = true;
  chatState.abortCtrl = new AbortController();
  const sendBtn = document.getElementById("btnSendChat");
  const statusEl = document.getElementById("composerStatus");
  if (sendBtn) sendBtn.textContent = "Dừng ■";
  if (statusEl) statusEl.textContent = "Đang stream từ Anna...";

  let accText = "";
  let doneData = null;

  try {
    await streamSsePost(
      apiState.brainUrl,
      `/api/sessions/${sess.id}/stream`,
      {
        text: regenerate ? "" : text,
        edit_from_turn_id: editFromTurnId,
        regenerate,
        forced_context: Array.from(chatState.forcedContext),
        attachments: atts,
        tts_enabled: chatState.ttsEnabled,
        model_mode: chatState.modelMode,
        language: chatState.language,
        incognito: isIncog,
        incognito_history: isIncog ? chatState.incognitoTurns.slice(0, -1) : [],
      },
      (eventName, data) => {
        if (eventName === "meta" && statusEl) {
          statusEl.textContent = `Model: ${data.model_used || data.route} · đang nhận...`;
        } else if (eventName === "delta") {
          accText += data.text || "";
          fillBubbleContent(liveBubble, accText);
          host.scrollTop = host.scrollHeight;
        } else if (eventName === "approval") {
          showUiToast(`Cần duyệt lệnh PC: ${data.approval?.label || ""}`);
          if (chatState.onApprovalsChanged) chatState.onApprovalsChanged();
        } else if (eventName === "done") {
          doneData = data;
        } else if (eventName === "error") {
          const detail = data?.detail || "unknown";
          liveBubble.innerHTML = `<span style="color:var(--rose);">⚠ Lỗi stream: ${escapeHtml(detail)}</span>`;
          showUiToast(`Lỗi stream: ${detail}`, true);
        }
      },
      chatState.abortCtrl.signal
    );

    if (doneData) {
      if (isIncog) {
        chatState.incognitoTurns.push({
          role: "assistant",
          text: doneData.reply_text || accText,
          action: doneData.action || "",
          model_used: doneData.model_used || "",
          route: doneData.route || "",
          latency_ms: doneData.latency_ms || 0,
          audio_url: doneData.audio_url || null,
        });
        renderMessages();
      } else {
        await selectSession(sess);
        await refreshSessions(false);
      }
      if (doneData.remembered_fact) {
        showUiToast(`🧠 Anna đã ghi nhớ: ${doneData.remembered_fact}`);
      }
      if (doneData.audio_url && chatState.ttsEnabled && !doneData.audio_muted) {
        playAudioUrl(doneData.audio_url);
      }
      if (doneData.pending_approval && chatState.onApprovalsChanged) {
        chatState.onApprovalsChanged();
      }
    }
  } catch (err) {
    if (err.name === "AbortError") {
      if (!accText) liveBubble.innerHTML = `<span class="muted">Đã dừng stream.</span>`;
    } else {
      liveBubble.innerHTML = `<span style="color:var(--rose);">⚠ Lỗi gửi tin nhắn: ${escapeHtml(err.message)}</span>`;
      showUiToast(`Lỗi gửi tin nhắn: ${err.message}`, true);
    }
  } finally {
    chatState.streaming = false;
    chatState.abortCtrl = null;
    if (sendBtn) sendBtn.textContent = "Gửi ↵";
    if (statusEl) statusEl.textContent = "Enter gửi · Shift+Enter xuống dòng";
  }
}

async function toggleMicRecording() {
  const btn = document.getElementById("btnMicRecord");
  const statusEl = document.getElementById("composerStatus");
  if (chatState.recording && chatState.mediaRecorder) {
    chatState.mediaRecorder.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chatState.audioChunks = [];
    const rec = new MediaRecorder(stream);
    chatState.mediaRecorder = rec;
    chatState.recording = true;
    if (btn) {
      btn.textContent = "⏹ Dừng";
      btn.classList.add("btn-rose");
    }
    if (statusEl) statusEl.textContent = "🎙 Đang ghi âm... bấm lại để chuyển văn bản (xem trước khi gửi)";

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chatState.audioChunks.push(ev.data);
    };
    rec.onstop = async () => {
      chatState.recording = false;
      stream.getTracks().forEach((t) => t.stop());
      if (btn) {
        btn.textContent = "🎤";
        btn.classList.remove("btn-rose");
      }
      const blob = new Blob(chatState.audioChunks, { type: rec.mimeType || "audio/webm" });
      if (blob.size < 200) return;
      if (statusEl) statusEl.textContent = "⏳ Đang nhận dạng giọng nói (Gemini Transcribe)...";
      try {
        const resp = await fetch(`${apiState.brainUrl}/api/voice/transcribe?lang=${chatState.language}`, {
          method: "POST",
          headers: authHeaders({ "Content-Type": blob.type || "audio/webm" }),
          body: await blob.arrayBuffer(),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const txt = (data.text || "").trim();
        if (txt) {
          const inp = document.getElementById("chatInput");
          inp.value = (inp.value ? inp.value + " " : "") + txt;
          autoResizeTextarea(inp);
          inp.focus();
          showUiToast("Đã chuyển giọng nói thành chữ — kiểm tra rồi bấm Enter để gửi!");
        } else {
          showUiToast("Không nghe rõ giọng nói.", true);
        }
      } catch (err) {
        showUiToast(`Lỗi Transcribe: ${err.message}`, true);
      } finally {
        if (statusEl) statusEl.textContent = "Enter gửi · Shift+Enter xuống dòng";
      }
    };
    rec.start();
  } catch (err) {
    showUiToast(`Không mở được Micro: ${err.message}`, true);
  }
}
