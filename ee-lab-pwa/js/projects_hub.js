// =========================================================================
// MODULE: PROJECTS HUB (KHÔNG GIAN DỰ ÁN LAB: LÝ THUYẾT, KHO IC, CHECKLIST, TRA CỨU IC & NÚT BẤM)
// =========================================================================

let phActiveProjectId = localStorage.getItem('ee_ph_active_project') || 'sap1_8bit';
let phSubTab = localStorage.getItem('ee_ph_active_subtab') || 'overview'; // 'overview' | 'theory' | 'bom' | 'checklist' | 'ic'
let phTheoryQuery = '';
let phTheoryAllOpen = false;
let phBomFilter = 'all'; // 'all' | 'missing' | 'ready' | 'inuse'
let phBomSearch = '';
let phChecklistView = 'all'; // 'all' | 'safety' | 'roadmap' | 'acceptance'
let phChecklistStatusFilter = 'all';
let phChecklistPhaseFilter = 'all';
let phIcSearch = '';
let phSelectedIcByProj = {};
let phSelectedPinByProj = {};
let phDetailsOpenMap = {};
let phSap1SimMode = 'PROG';
let phSap1AluSel = { op1: 0, op0: 0, su: 0, s1: 0, s0: 0, shld: 0 };
let phAnalogIntMode = 'OP';
let phAnalogCapMode = '100nF';
let _phSaveTimer = null;
let _phRefreshing = false;

function phGetBlueprints() {
  return Array.isArray(window.PROJECT_BLUEPRINTS) ? window.PROJECT_BLUEPRINTS : [];
}

function phGetBlueprint(projId = phActiveProjectId) {
  const list = phGetBlueprints();
  return list.find(b => b.id === projId) || list[0] || null;
}

function phFindBestWarehouseProjectName(bp) {
  if (!bp) return '';
  const list = Array.isArray(projects) ? projects : [];
  const def = String(bp.defaultWarehouseProject || '').trim();
  if (def && list.some(p => p.name.toLowerCase() === def.toLowerCase())) return def;
  if (bp.id === 'sap1_8bit') {
    const match = list.find(p => /8-?bit|sap-?1|ttl/i.test(p.name));
    if (match) return match.name;
  }
  if (bp.id === 'analog_comp') {
    const match = list.find(p => /analog|lorenz|chua|tl074/i.test(p.name));
    if (match) return match.name;
  }
  return def || bp.shortName;
}

function phGetProjectState(projId = phActiveProjectId) {
  const bp = phGetBlueprint(projId);
  if (!bp) return {};
  if (typeof projectWorkspaceState === 'undefined' || !projectWorkspaceState || typeof projectWorkspaceState !== 'object') {
    window.projectWorkspaceState = {};
  }
  if (!projectWorkspaceState[bp.id]) {
    const safetyChecks = {};
    (bp.safetyChecklist || []).forEach(it => { safetyChecks[it.id] = false; });

    const acceptanceChecks = {};
    (bp.acceptanceChecklist || []).forEach(it => { acceptanceChecks[it.id] = false; });

    const taskStatus = {};
    const stepChecks = {};
    const taskNotes = {};
    (bp.roadmapTasks || []).forEach(t => {
      taskStatus[t.id] = t.defaultStatus || 'Chưa làm';
      taskNotes[t.id] = '';
      (t.steps || []).forEach(s => { stepChecks[s.id] = !!s.defaultDone; });
    });

    const bomBought = {};
    (bp.bomItems || []).forEach(b => { bomBought[b.id] = !!b.defaultBought; });

    projectWorkspaceState[bp.id] = {
      linkedWarehouseProject: phFindBestWarehouseProjectName(bp),
      safetyChecks,
      acceptanceChecks,
      taskStatus,
      stepChecks,
      taskNotes,
      bomBought,
      customTasks: []
    };
  }
  const st = projectWorkspaceState[bp.id];
  if (!st.safetyChecks) st.safetyChecks = {};
  if (!st.acceptanceChecks) st.acceptanceChecks = {};
  if (!st.taskStatus) st.taskStatus = {};
  if (!st.stepChecks) st.stepChecks = {};
  if (!st.taskNotes) st.taskNotes = {};
  if (!st.bomBought) st.bomBought = {};
  if (!Array.isArray(st.customTasks)) st.customTasks = [];
  if (!st.linkedWarehouseProject) st.linkedWarehouseProject = phFindBestWarehouseProjectName(bp);
  return st;
}

function phPersistState(debounced = false) {
  if (typeof projectWorkspaceState !== 'undefined') {
    try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState || {})); } catch (_) {}
  }
  if (debounced) {
    clearTimeout(_phSaveTimer);
    _phSaveTimer = setTimeout(() => {
      if (typeof saveData === 'function') saveData();
    }, 550);
  } else if (typeof saveData === 'function') {
    saveData();
  }
}

function phEsc(str) {
  if (typeof escapeHtml === 'function') return escapeHtml(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function phSafeUrl(url) {
  if (typeof safeHttpUrl === 'function') return safeHttpUrl(url);
  const s = String(url ?? '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

let _phToastTimer = null;
function phShowToast(msg) {
  if (typeof showKdbToast === 'function') {
    showKdbToast(msg);
    return;
  }
  if (typeof document === 'undefined' || !document.body) return;
  let el = document.getElementById('phTransientToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'phTransientToast';
    el.className = 'fixed bottom-5 right-5 z-[90] max-w-sm px-4 py-2.5 rounded-xl bg-slate-900/95 border border-emerald-500/50 text-emerald-200 text-xs font-semibold shadow-2xl backdrop-blur transition-opacity';
    document.body.appendChild(el);
  }
  el.textContent = String(msg || '');
  el.style.opacity = '1';
  el.style.display = 'block';
  clearTimeout(_phToastTimer);
  _phToastTimer = setTimeout(() => {
    if (el) el.style.display = 'none';
  }, 3200);
}

// ================= SMART WAREHOUSE MATCHING (KHO IC ↔ BOM / IC TRA CỨU) =================
function phNormalizeIcToken(raw) {
  let s = String(raw || '').toUpperCase().trim();
  s = s.replace(/\(.*?\)|\[.*?\]/g, ' ');
  s = s.replace(/\b(DIP|PDIP|CDIP|SOIC|SOP|TSSOP|QFP|TO-?92|TO-?220|DO-?35|DO-?41|1\/4W|METAL FILM|CERAMIC|MYLAR|POLYPROPYLENE)[-\s0-9A-Z]*\b/g, ' ');
  s = s.replace(/[\-\/](?:I\/P|E\/P|P|N|\d{2,3})(?=$|[\s,])/g, '');
  const firstToken = s.split(/[\s,\/]+/).filter(Boolean)[0] || s;
  let clean = firstToken.replace(/[^A-Z0-9]/g, '');
  clean = clean.replace(/^(SN|MC|HD|DM|TC|HCF|HEF|MM|TI|GD|HM|UM|CY|BS|HY|KM)/, '');
  if (/^CD74/.test(clean)) clean = clean.slice(2);
  clean = clean.replace(/(?:LP|CN|CP|IN|BE|DR|CDR|IDR|EP|IP|AP|[NPD])$/, '');
  return clean;
}

function phCore74Code(norm) {
  const m = String(norm || '').match(/^74(?:LS|HC|HCT|ALS|ACT|F|S|C)?(\d{2,4})$/);
  return m ? `74${m[1]}` : '';
}

function phMatchCodesToWarehouse(matchCodes = [], linkedProjName = '', primaryPkg = '') {
  const allParts = Array.isArray(parts) ? parts : [];
  const cleanCodes = (Array.isArray(matchCodes) ? matchCodes : [matchCodes]).filter(Boolean);
  const exactMatched = [];
  const familyMatched = [];

  allParts.forEach(p => {
    const pNameUp = String(p.name || '').toUpperCase().trim();
    const pTextUp = `${pNameUp} ${String(p.desc || '').toUpperCase()} ${String(p.package || '').toUpperCase()}`;
    const pNorm = phNormalizeIcToken(pNameUp);
    const pCore74 = phCore74Code(pNorm);
    let isExact = false;
    let isFamily = false;

    for (const rawCode of cleanCodes) {
      const codeUp = String(rawCode).toUpperCase().trim();
      const codeNorm = phNormalizeIcToken(codeUp);

      // Special handling for passive/value codes like 10K, 1K, 100K, 4.7K, 1M, 100NF, 10NF, 1UF, 22UF, 220, 330, FILM
      if (/^(10K|1K|100K|4\.7K|4K7|1M|220|330|100NF|10NF|1UF|22UF|104|103|105|FILM|MYLAR|3590S|3296W?|DIP SWITCH|LED|BREADBOARD|BANANA|JUMPER)/.test(codeUp)) {
        const escapedCode = codeUp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(^|[^A-Z0-9.])${escapedCode}([^A-Z0-9]|$)`, 'i');
        if (re.test(pTextUp)) {
          // Ensure Film 100nF vs Ceramic 100nF don't collide if package/desc specifies
          if (codeUp.includes('FILM') && !/FILM|MYLAR|POLY/i.test(pTextUp)) continue;
          if (/CERAMIC/i.test(primaryPkg) && /\b(FILM|MYLAR|POLY)\b/i.test(pTextUp) && !/CERAMIC|GỐM/i.test(pTextUp)) continue;
          isExact = true;
          break;
        }
        continue;
      }

      if (!codeNorm) continue;
      if (pNameUp === codeUp || pNorm === codeNorm) {
        isExact = true;
        break;
      }
      if (codeNorm.length >= 4 && pNameUp.replace(/[^A-Z0-9]/g, '').startsWith(codeNorm)) {
        isExact = true;
        break;
      }
      const cCore74 = phCore74Code(codeNorm);
      if (cCore74 && pCore74 && cCore74 === pCore74) {
        isFamily = true;
      }
    }

    if (isExact) exactMatched.push(p);
    else if (isFamily) familyMatched.push(p);
  });

  const usedList = exactMatched.length > 0 ? exactMatched : familyMatched;
  const variantOnly = exactMatched.length === 0 && familyMatched.length > 0;

  // Prefer part assigned to linked project or highest stock
  const sorted = [...usedList].sort((a, b) => {
    const aProj = linkedProjName && a.project && a.project.toLowerCase() === linkedProjName.toLowerCase() ? 1 : 0;
    const bProj = linkedProjName && b.project && b.project.toLowerCase() === linkedProjName.toLowerCase() ? 1 : 0;
    if (aProj !== bProj) return bProj - aProj;
    return (Number(b.qty || 0) + Number(b.inUse || 0)) - (Number(a.qty || 0) + Number(a.inUse || 0));
  });

  const totalInBox = sorted.reduce((s, x) => s + Number(x.qty || 0), 0);
  const totalInUse = sorted.reduce((s, x) => s + Number(x.inUse || 0), 0);

  return {
    found: sorted.length > 0,
    variantOnly,
    matchedParts: sorted,
    primaryPart: sorted[0] || null,
    totalInBox,
    totalInUse,
    totalAvailable: totalInBox + totalInUse
  };
}

function phMatchBomToInventory(bomItem, linkedProjName = '') {
  const match = phMatchCodesToWarehouse(bomItem.matchCodes || [bomItem.name], linkedProjName, bomItem.pkg || '');
  const needed = Number(bomItem.qtyNeeded || 0);
  const deficit = needed > 0 ? Math.max(0, needed - match.totalAvailable) : 0;
  return { ...match, needed, deficit };
}

function phMatchIcToInventory(icProfile, bp) {
  const st = bp ? phGetProjectState(bp.id) : {};
  const bom = (bp?.bomItems || []).find(b => b.icId === icProfile.id);
  const codes = bom ? bom.matchCodes : [icProfile.code];
  return phMatchCodesToWarehouse(codes, st.linkedWarehouseProject || '', icProfile.pkg || '');
}

function phEvalBomRow(b, st) {
  const inv = phMatchBomToInventory(b, st?.linkedWarehouseProject || '');
  const bought = !!(st?.bomBought && st.bomBought[b.id]);
  const isReady = (inv.found && (inv.needed === 0 || inv.totalAvailable >= inv.needed)) || bought;
  const isMissing = !isReady;
  return { b, inv, bought, isReady, isMissing };
}

// ================= PROJECT STATS & PROGRESS =================
function phComputeProjectStats(bp) {
  const st = phGetProjectState(bp.id);
  const allTasks = [...(bp.roadmapTasks || []), ...(st.customTasks || [])];
  const doneTasks = allTasks.filter(t => (st.taskStatus[t.id] || t.defaultStatus) === 'Hoàn thành').length;
  const activeTasks = allTasks.filter(t => (st.taskStatus[t.id] || t.defaultStatus) === 'Đang làm').length;
  const totalSteps = allTasks.reduce((s, t) => s + (t.steps ? t.steps.length : 0), 0);
  const doneSteps = allTasks.reduce((s, t) => s + (t.steps ? t.steps.filter(sp => !!st.stepChecks[sp.id]).length : 0), 0);

  const safetyTotal = (bp.safetyChecklist || []).length;
  const safetyDone = (bp.safetyChecklist || []).filter(it => !!st.safetyChecks[it.id]).length;

  const accTotal = (bp.acceptanceChecklist || []).length;
  const accDone = (bp.acceptanceChecklist || []).filter(it => !!st.acceptanceChecks[it.id]).length;

  let bomReadyCount = 0;
  let bomMissingCount = 0;
  let bomInUseTotal = 0;
  (bp.bomItems || []).forEach(b => {
    const row = phEvalBomRow(b, st);
    bomInUseTotal += row.inv.totalInUse;
    if (row.isReady) bomReadyCount++;
    else bomMissingCount++;
  });

  const taskPct = allTasks.length > 0 ? Math.round((doneTasks / allTasks.length) * 100) : 0;
  return {
    allTasks, doneTasks, activeTasks, totalSteps, doneSteps,
    safetyTotal, safetyDone,
    accTotal, accDone,
    bomTotal: (bp.bomItems || []).length,
    bomReadyCount, bomMissingCount, bomInUseTotal,
    taskPct
  };
}

// ================= MAIN RENDERER & STATE/SCROLL HYGIENE =================
function phBindDelegatedToggleListener(container) {
  if (!container || container.dataset.phToggleBound === '1') return;
  container.dataset.phToggleBound = '1';
  container.addEventListener('toggle', (ev) => {
    const det = ev && ev.target;
    if (det && det.dataset && det.dataset.phDetKey) {
      phDetailsOpenMap[det.dataset.phDetKey] = !!det.open;
    }
  }, true);
}

function phScrollTabHorizontally(tabId) {
  const tabBtn = document.getElementById(`phTab_${tabId}`);
  const tabList = tabBtn ? tabBtn.parentElement : null;
  if (!tabBtn || !tabList || typeof tabList.scrollWidth !== 'number') return;
  const targetLeft = tabBtn.offsetLeft - Math.max(0, (tabList.clientWidth - tabBtn.offsetWidth) / 2);
  if (typeof tabList.scrollTo === 'function') {
    try { tabList.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' }); } catch (_) { tabList.scrollLeft = Math.max(0, targetLeft); }
  } else {
    tabList.scrollLeft = Math.max(0, targetLeft);
  }
}

function renderProjectsWorkspace() {
  const container = document.getElementById('projectsAppView');
  if (!container) return;

  phBindDelegatedToggleListener(container);

  // Snapshot current UI state (window scroll, <details> open states, inner scrollboxes, active input focus)
  const hadContent = container.childElementCount > 0;
  const winX = typeof window !== 'undefined' ? (window.scrollX || window.pageXOffset || 0) : 0;
  const winY = typeof window !== 'undefined' ? (window.scrollY || window.pageYOffset || 0) : 0;

  if (hadContent) {
    container.querySelectorAll('details[data-ph-det-key]').forEach(d => {
      phDetailsOpenMap[d.dataset.phDetKey] = !!d.open;
    });
  }

  const innerScrollMap = {};
  container.querySelectorAll('[data-ph-scroll-id]').forEach(el => {
    innerScrollMap[el.dataset.phScrollId] = { top: el.scrollTop || 0, left: el.scrollLeft || 0 };
  });

  let focusSnap = null;
  const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
  if (activeEl && activeEl.id && container.contains(activeEl)) {
    focusSnap = {
      id: activeEl.id,
      start: typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null,
      end: typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null
    };
  }

  const prevHeight = container.offsetHeight || 0;
  if (hadContent && prevHeight > 0) {
    container.style.minHeight = `${prevHeight}px`;
  }

  const blueprints = phGetBlueprints();
  const bp = phGetBlueprint(phActiveProjectId);
  if (!bp) {
    if (typeof phStopSimLoop === 'function') phStopSimLoop();
    container.innerHTML = `<div class="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-slate-400">Chưa tải được dữ liệu Dự Án Lab.</div>`;
    container.style.minHeight = '';
    return;
  }
  phActiveProjectId = bp.id;
  localStorage.setItem('ee_ph_active_project', bp.id);
  const st = phGetProjectState(bp.id);

  const headerBadge = document.getElementById('phHeaderBadge');
  if (headerBadge) headerBadge.textContent = String(blueprints.length);

  const switcherHtml = blueprints.map(item => {
    const isAct = item.id === bp.id;
    const stats = phComputeProjectStats(item);
    const isSky = item.accent === 'sky';
    const ringCls = isAct
      ? (isSky ? 'border-sky-400 bg-sky-950/35 shadow-lg shadow-sky-950/40' : 'border-violet-400 bg-violet-950/35 shadow-lg shadow-violet-950/40')
      : 'border-slate-800 bg-slate-900/80 hover:border-slate-700';
    const iconCls = isSky ? 'bg-sky-500/20 text-sky-400 border-sky-500/30' : 'bg-violet-500/20 text-violet-400 border-violet-500/30';
    const barCls = isSky ? 'bg-sky-400' : 'bg-violet-400';

    return `
      <button type="button" onclick="phSelectProject('${item.id}')" class="text-left rounded-2xl border p-3.5 transition flex flex-col gap-2 ${ringCls}">
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="p-2 rounded-xl border shrink-0 ${iconCls}">
              <i data-lucide="${item.icon}" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="font-bold text-sm text-white truncate">${phEsc(item.title)}</div>
              <div class="text-[11px] text-slate-400 truncate">${phEsc(item.subtitle)}</div>
            </div>
          </div>
          <span class="shrink-0 text-[11px] font-mono px-2 py-0.5 rounded-full ${isAct ? 'bg-white/10 text-white font-semibold' : 'bg-slate-800 text-slate-400'}">
            ${stats.doneTasks}/${stats.allTasks.length} task
          </span>
        </div>
        <div class="flex items-center gap-2 text-[11px] text-slate-300">
          <div class="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div class="h-full ${barCls} transition-all" style="width:${stats.taskPct}%"></div>
          </div>
          <span class="font-mono text-[10px] text-slate-400">${stats.safetyDone}/${stats.safetyTotal} An toàn • ${stats.bomReadyCount}/${stats.bomTotal} BOM</span>
        </div>
      </button>
    `;
  }).join('');

  const subTabs = [
    { id: 'overview', label: 'Tổng quan', icon: 'layout-dashboard' },
    { id: 'theory', label: 'Lý thuyết & Sổ tay', icon: 'book-open-text' },
    { id: 'bom', label: 'Linh kiện & Kho IC', icon: 'package-check' },
    { id: 'checklist', label: 'Checklist làm việc', icon: 'list-checks' },
    { id: 'ic', label: 'Tra cứu IC & Nút bấm', icon: 'cpu' },
    { id: 'sim', label: 'Mô phỏng', icon: 'activity' }
  ];

  const tabsHtml = subTabs.map(t => {
    const selected = phSubTab === t.id;
    return `
      <button type="button" role="tab" id="phTab_${t.id}" aria-selected="${selected ? 'true' : 'false'}"
        onclick="phSelectSubTab('${t.id}')"
        class="ph-subtab relative flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 rounded-t-lg transition ${selected ? 'text-white bg-slate-800/80' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'}">
        <i data-lucide="${t.icon}" class="w-3.5 h-3.5 ${selected ? (bp.accent === 'sky' ? 'text-sky-400' : 'text-violet-400') : ''}"></i>
        <span>${t.label}</span>
      </button>
    `;
  }).join('');

  const projOptions = Array.isArray(projects) ? projects : [];
  const linkedExists = projOptions.some(p => p.name.toLowerCase() === (st.linkedWarehouseProject || '').toLowerCase());
  const selectOptionsHtml = [
    ...(!linkedExists && st.linkedWarehouseProject ? [`<option value="${phEsc(st.linkedWarehouseProject)}">${phEsc(st.linkedWarehouseProject)} (Gợi ý)</option>`] : []),
    ...projOptions.map(p => `<option value="${phEsc(p.name)}" ${p.name.toLowerCase() === (st.linkedWarehouseProject || '').toLowerCase() ? 'selected' : ''}>${phEsc(p.name)}</option>`)
  ].join('');

  if (phSubTab !== 'sim' && typeof phStopSimLoop === 'function') {
    phStopSimLoop();
  }

  let panelHtml = '';
  if (phSubTab === 'overview') panelHtml = phRenderOverviewTab(bp, st);
  else if (phSubTab === 'theory') panelHtml = phRenderTheoryTab(bp, st);
  else if (phSubTab === 'bom') panelHtml = phRenderBomTab(bp, st);
  else if (phSubTab === 'checklist') panelHtml = phRenderChecklistTab(bp, st);
  else if (phSubTab === 'ic') panelHtml = phRenderIcControlsTab(bp, st);
  else panelHtml = typeof phRenderSimTab === 'function' ? phRenderSimTab(bp, st) : `<div class="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">Đang tải module mô phỏng...</div>`;

  container.innerHTML = `
    <div class="flex flex-col gap-4">
      <!-- Project Switcher (2 Flagship Projects) -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">${switcherHtml}</div>

      <!-- Active Project Header Bar -->
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="font-bold text-base sm:text-lg text-white">${phEsc(bp.title)}</h2>
              <span class="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-amber-500/30">${phEsc(bp.powerSummary)}</span>
            </div>
            <p class="text-xs text-slate-400 mt-1">${phEsc(bp.manualTitle)}</p>
          </div>
          <div class="flex items-center gap-2 flex-wrap shrink-0">
            <div class="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
              <span class="text-slate-400 whitespace-nowrap">Kho IC:</span>
              <select onchange="phChangeLinkedWarehouseProject(this.value)" class="bg-transparent text-sky-300 font-semibold focus:outline-none max-w-[180px]" aria-label="Chọn dự án liên kết trong Kho IC">
                ${selectOptionsHtml}
              </select>
            </div>
            <button type="button" data-project="${phEsc(st.linkedWarehouseProject)}" onclick="openBomModal(this.dataset.project)" class="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-xs font-medium flex items-center gap-1.5 transition">
              <i data-lucide="clipboard-list" class="w-3.5 h-3.5"></i> Bảng BoM Kho
            </button>
            <a href="${phEsc(phSafeUrl(bp.notionUrl))}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 transition">
              <i data-lucide="external-link" class="w-3.5 h-3.5 text-amber-400"></i> Mở Notion
            </a>
            <button type="button" onclick="phCopyProgressReport()" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-xs font-medium flex items-center gap-1.5 transition" title="Sao chép báo cáo tiến độ Markdown (dán vào Notion / báo cáo Lab)">
              <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i> Copy Báo Cáo
            </button>
          </div>
        </div>

        <!-- Sub-Tab Navigation -->
        <div role="tablist" aria-label="Các mục trong dự án ${phEsc(bp.shortName)}" onkeydown="phHandleTabKeydown(event)" class="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-slate-800 -mx-1 px-1">
          ${tabsHtml}
        </div>
      </div>

      <!-- Active Sub-Tab Panel -->
      <div role="tabpanel" aria-labelledby="phTab_${phSubTab}" tabindex="0" class="focus:outline-none">
        ${panelHtml}
      </div>
    </div>
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();

  if (phSubTab === 'theory' && typeof phMountTheoryDiagrams === 'function') {
    phMountTheoryDiagrams(bp.id);
  } else if (phSubTab === 'sim' && typeof phMountActiveSimulator === 'function') {
    phMountActiveSimulator(bp.id);
  }

  // Restore inner scroll positions
  Object.entries(innerScrollMap).forEach(([sid, pos]) => {
    const el = container.querySelector(`[data-ph-scroll-id="${sid}"]`);
    if (el) {
      el.scrollTop = pos.top;
      el.scrollLeft = pos.left;
    }
  });

  // Restore focus without scrolling the viewport
  if (focusSnap) {
    const targetEl = document.getElementById(focusSnap.id);
    if (targetEl && typeof targetEl.focus === 'function') {
      try { targetEl.focus({ preventScroll: true }); } catch (_) {}
      if (focusSnap.start !== null && typeof targetEl.setSelectionRange === 'function') {
        try { targetEl.setSelectionRange(focusSnap.start, focusSnap.end ?? focusSnap.start); } catch (_) {}
      }
    }
  }

  // Preserve vertical scroll position (do NOT call scrollIntoView here)
  if (hadContent && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo(winX, winY);
  }
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      container.style.minHeight = '';
      if (hadContent && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo(winX, winY);
      }
    });
  } else {
    container.style.minHeight = '';
  }
}

function phSelectProject(projId) {
  if (typeof phStopSimLoop === 'function') phStopSimLoop();
  phActiveProjectId = projId;
  localStorage.setItem('ee_ph_active_project', projId);
  phChecklistPhaseFilter = 'all';
  phBomFilter = 'all';
  phBomSearch = '';
  phIcSearch = '';
  renderProjectsWorkspace();
}

function phSelectSubTab(tabId) {
  phSubTab = tabId;
  localStorage.setItem('ee_ph_active_subtab', tabId);
  renderProjectsWorkspace();
  phScrollTabHorizontally(tabId);
}

function phHandleTabKeydown(e) {
  const order = ['overview', 'theory', 'bom', 'checklist', 'ic', 'sim'];
  const idx = order.indexOf(phSubTab);
  if (idx < 0) return;
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    const next = order[(idx + 1) % order.length];
    phSelectSubTab(next);
    setTimeout(() => { try { document.getElementById(`phTab_${next}`)?.focus({ preventScroll: true }); } catch (_) {} }, 0);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    const prev = order[(idx - 1 + order.length) % order.length];
    phSelectSubTab(prev);
    setTimeout(() => { try { document.getElementById(`phTab_${prev}`)?.focus({ preventScroll: true }); } catch (_) {} }, 0);
  }
}

function phChangeLinkedWarehouseProject(projName) {
  const st = phGetProjectState(phActiveProjectId);
  st.linkedWarehouseProject = projName;
  if (projName && Array.isArray(projects) && !projects.some(p => p.name.toLowerCase() === projName.toLowerCase())) {
    projects.push({ id: 'proj_' + Date.now(), name: projName, note: `Dự án ${phGetBlueprint()?.shortName || ''}` });
    if (typeof populateProjectDatalist === 'function') populateProjectDatalist();
    if (typeof renderProjectQuickChips === 'function') renderProjectQuickChips();
  }
  phPersistState(false);
  renderProjectsWorkspace();
}

// ================= TAB 1: TỔNG QUAN =================
function phRenderOverviewTab(bp, st) {
  const stats = phComputeProjectStats(bp);
  const nextTasks = stats.allTasks
    .filter(t => (st.taskStatus[t.id] || t.defaultStatus) !== 'Hoàn thành')
    .slice(0, 4);

  return `
    <div class="flex flex-col gap-4">
      <!-- Safety Callout -->
      <div class="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-4">
        <div class="flex items-center gap-2 text-amber-300 font-bold text-sm mb-2">
          <i data-lucide="zap" class="w-4 h-4 shrink-0"></i>
          <span>${phEsc(bp.safetyCallout.title)}</span>
        </div>
        <ul class="space-y-1.5 text-xs text-amber-100/90 leading-relaxed">
          ${bp.safetyCallout.rules.map(r => `<li class="flex items-start gap-2"><span class="text-amber-400 mt-0.5">•</span><span>${phEsc(r)}</span></li>`).join('')}
        </ul>
      </div>

      <!-- 4 Live KPI Cards -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button type="button" onclick="phChecklistView='roadmap'; phSelectSubTab('checklist');" class="text-left bg-slate-900 border border-slate-800 hover:border-sky-500/40 rounded-xl p-3.5 transition">
          <p class="text-[11px] text-slate-400">Tiến độ Roadmap</p>
          <p class="text-xl font-bold text-white mt-0.5">${stats.doneTasks}/${stats.allTasks.length} <span class="text-xs font-mono text-sky-400">(${stats.taskPct}%)</span></p>
          <p class="text-[11px] text-slate-400 mt-1">${stats.doneSteps}/${stats.totalSteps} bước con • ${stats.activeTasks} đang làm</p>
        </button>
        <button type="button" onclick="phChecklistView='safety'; phSelectSubTab('checklist');" class="text-left bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-xl p-3.5 transition">
          <p class="text-[11px] text-slate-400">An toàn trước cấp nguồn</p>
          <p class="text-xl font-bold ${stats.safetyDone === stats.safetyTotal ? 'text-emerald-400' : 'text-amber-300'} mt-0.5">${stats.safetyDone}/${stats.safetyTotal}</p>
          <p class="text-[11px] text-slate-400 mt-1">${stats.safetyDone === stats.safetyTotal ? 'Đã kiểm đủ mục an toàn ✓' : 'Bấm để rà soát trước khi bật điện'}</p>
        </button>
        <button type="button" onclick="phSelectSubTab('bom')" class="text-left bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-xl p-3.5 transition">
          <p class="text-[11px] text-slate-400">BOM ↔ Kho IC</p>
          <p class="text-xl font-bold text-emerald-400 mt-0.5">${stats.bomReadyCount}/${stats.bomTotal} <span class="text-xs font-normal text-slate-400">mục đủ</span></p>
          <p class="text-[11px] text-slate-400 mt-1">${stats.bomMissingCount} mục thiếu/chưa gắn kho • ${stats.bomInUseTotal} con cắm mạch</p>
        </button>
        <button type="button" onclick="phChecklistView='acceptance'; phSelectSubTab('checklist');" class="text-left bg-slate-900 border border-slate-800 hover:border-violet-500/40 rounded-xl p-3.5 transition">
          <p class="text-[11px] text-slate-400">Nghiệm thu phần cứng</p>
          <p class="text-xl font-bold text-violet-300 mt-0.5">${stats.accDone}/${stats.accTotal}</p>
          <p class="text-[11px] text-slate-400 mt-1">Các bài test sống & nghiệm thu</p>
        </button>
      </div>

      <!-- 2-Column Architecture & Equipment Summary -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${bp.quickOverview.map(col => `
          <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
            <h3 class="font-bold text-sm text-white mb-2.5 flex items-center gap-2">
              <i data-lucide="layers" class="w-4 h-4 text-sky-400"></i>
              <span>${phEsc(col.heading)}</span>
            </h3>
            <ul class="space-y-2 text-xs text-slate-300 leading-relaxed">
              ${col.items.map(line => `<li class="flex items-start gap-2"><span class="text-slate-500 mt-0.5">▸</span><span>${phEsc(line)}</span></li>`).join('')}
            </ul>
          </div>
        `).join('')}
      </div>

      <!-- Next P0/Active Tasks & Quick IC Shortcuts -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div class="lg:col-span-2 bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-sm text-white flex items-center gap-2">
              <i data-lucide="list-todo" class="w-4 h-4 text-emerald-400"></i>
              <span>Việc ưu tiên tiếp theo</span>
            </h3>
            <button type="button" onclick="phSelectSubTab('checklist')" class="text-xs text-sky-400 hover:underline">Mở toàn bộ Checklist →</button>
          </div>
          <div class="space-y-2">
            ${nextTasks.length === 0
              ? `<p class="text-xs text-emerald-400 py-2">Tuyệt vời! Tất cả đầu việc đã hoàn thành.</p>`
              : nextTasks.map(t => {
                const status = st.taskStatus[t.id] || t.defaultStatus;
                const doneS = (t.steps || []).filter(s => !!st.stepChecks[s.id]).length;
                return `
                  <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-[10px] px-1.5 py-0.5 rounded font-semibold ${t.priority.startsWith('P0') ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'}">${phEsc(t.priority)}</span>
                        <span class="text-[10px] px-1.5 py-0.5 rounded ${status === 'Đang làm' ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-800 text-slate-400'}">${phEsc(status)}</span>
                        <span class="text-xs font-semibold text-white truncate">${phEsc(t.title)}</span>
                      </div>
                      <p class="text-[11px] text-slate-400 mt-1 truncate">DoD: ${phEsc(t.dod)}</p>
                    </div>
                    <button type="button" onclick="phOpenRoadmapTask('${phEsc(t.id)}')" class="shrink-0 text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono">
                      ${doneS}/${(t.steps || []).length}
                    </button>
                  </div>
                `;
              }).join('')}
          </div>
        </div>

        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div>
            <h3 class="font-bold text-sm text-white mb-2.5 flex items-center gap-2">
              <i data-lucide="cpu" class="w-4 h-4 text-violet-400"></i>
              <span>Tra cứu nhanh IC & Nút bấm</span>
            </h3>
            <p class="text-xs text-slate-400 mb-3">Bấm vào mã IC bất kỳ để xem sơ đồ chân SVG tương tác, cạm bẫy chân và tồn kho:</p>
            <div class="flex flex-wrap gap-1.5">
              ${(bp.icProfiles || []).map(ic => `
                <button type="button" onclick="phJumpToIc('${ic.id}')" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-mono transition">
                  ${phEsc(ic.code)}
                </button>
              `).join('')}
            </div>
          </div>
          <button type="button" onclick="phSelectSubTab('ic')" class="w-full py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-200 text-xs font-semibold transition">
            Mở Bảng Nút bấm, Công tắc & Chân IC →
          </button>
        </div>
      </div>
    </div>
  `;
}

function phOpenRoadmapTask(taskId) {
  const bp = phGetBlueprint(phActiveProjectId);
  phChecklistView = 'roadmap';
  phChecklistPhaseFilter = 'all';
  phChecklistStatusFilter = 'all';
  if (bp) phDetailsOpenMap[`task_${bp.id}_${taskId}`] = true;
  phSelectSubTab('checklist');
  setTimeout(() => {
    const card = document.getElementById(`phTaskCard_${taskId}`);
    if (card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 40);
}

function phBuildProgressReportText(bp) {
  const target = bp || phGetBlueprint(phActiveProjectId);
  if (!target) return '';
  const st = phGetProjectState(target.id);
  const stats = phComputeProjectStats(target);
  const missingRows = (target.bomItems || []).map(b => phEvalBomRow(b, st)).filter(r => r.isMissing);
  const activeNotes = stats.allTasks
    .filter(t => String(st.taskNotes[t.id] || '').trim().length > 0)
    .map(t => `- **${t.title}** (${st.taskStatus[t.id] || t.defaultStatus}): ${String(st.taskNotes[t.id]).trim()}`);
  const lines = [
    `# Báo cáo Tiến độ Lab — ${target.title}`,
    `- **Roadmap:** ${stats.doneTasks}/${stats.allTasks.length} việc (${stats.taskPct}%) • ${stats.doneSteps}/${stats.totalSteps} bước con`,
    `- **An toàn trước bật nguồn:** ${stats.safetyDone}/${stats.safetyTotal}`,
    `- **Nghiệm thu phần cứng:** ${stats.accDone}/${stats.accTotal}`,
    `- **BOM ↔ Kho IC:** ${stats.bomReadyCount}/${stats.bomTotal} đủ (${stats.bomMissingCount} mục thiếu • ${stats.bomInUseTotal} linh kiện đang cắm mạch)`,
    '',
    '## Mục BOM còn thiếu / chưa có',
    ...(missingRows.length
      ? missingRows.map((r, i) => `${i + 1}. ${r.b.name} [${r.b.pkg}] — ${r.inv.found ? `Thiếu ${r.inv.deficit} (có ${r.inv.totalAvailable}/${r.b.qtyNeeded})` : `Cần ${r.b.qtyLabel}`}`)
      : ['- Đã đủ toàn bộ BOM!']),
    '',
    '## Ghi chú Bench / Kết quả đo',
    ...(activeNotes.length ? activeNotes : ['- Chưa có ghi chú đo đạc.'])
  ];
  return lines.join('\n');
}

function phCopyProgressReport() {
  const text = phBuildProgressReportText();
  if (!text) return;
  if (navigator?.clipboard?.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => phShowToast('Đã sao chép Báo cáo Tiến độ Markdown vào Clipboard!'))
      .catch(() => { if (typeof prompt === 'function') prompt('Copy báo cáo:', text); });
  } else {
    phShowToast('Đã tạo báo cáo tiến độ (Clipboard không khả dụng).');
  }
}

// ================= TAB 2: LÝ THUYẾT & SỔ TAY PDF =================
function phRenderTheoryListInner(bp, st) {
  const q = phTheoryQuery.trim().toLowerCase();
  const sections = (bp.theorySections || []).filter(sec => {
    if (!q) return true;
    const blob = [
      sec.chapter, sec.title, sec.summary,
      ...(sec.formulas || []).map(f => f.label + ' ' + f.expr),
      ...(sec.blocks || []).map(b => b.heading + ' ' + (b.bullets || []).join(' ')),
      ...(sec.tables || []).map(t => t.caption + ' ' + t.rows.flat().join(' ')),
      ...(sec.schematics || []).map(s => s.title + ' ' + s.code)
    ].join(' ').toLowerCase();
    return blob.includes(q);
  });

  if (sections.length === 0) {
    return `<div class="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">Không tìm thấy mục lý thuyết nào khớp "${phEsc(phTheoryQuery)}".</div>`;
  }
  return sections.map((sec, idx) => {
    const detKey = `theory_${bp.id}_${sec.id}`;
    const hasSaved = Object.prototype.hasOwnProperty.call(phDetailsOpenMap, detKey);
    const isOpen = !!q || (hasSaved ? phDetailsOpenMap[detKey] : (phTheoryAllOpen || idx === 0));
    return `
      <details id="phTheorySec_${sec.id}" data-ph-det-key="${phEsc(detKey)}" ${isOpen ? 'open' : ''} class="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <summary class="ph-summary px-4 py-3.5 cursor-pointer hover:bg-slate-800/50 transition select-none flex items-center gap-2.5">
          <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">${phEsc(sec.chapter)}</span>
          <span class="font-bold text-sm text-white flex-1">${phEsc(sec.title)}</span>
          <span class="text-[11px] text-slate-400 hidden md:inline max-w-xs truncate">${phEsc(sec.summary)}</span>
        </summary>
        <div class="p-4 pt-2 border-t border-slate-800/80 flex flex-col gap-4 text-xs text-slate-200 leading-relaxed">
          <p class="text-slate-400">${phEsc(sec.summary)}</p>

          ${(sec.formulas || []).length ? `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              ${sec.formulas.map(f => `
                <div class="bg-slate-950/90 border border-indigo-500/30 rounded-xl p-3">
                  <div class="text-[11px] font-semibold text-indigo-300 mb-1">${phEsc(f.label)}</div>
                  <div class="font-mono text-xs text-emerald-300 break-words">${phEsc(f.expr)}</div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${(sec.blocks || []).map(blk => `
            <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
              <h4 class="font-bold text-xs text-sky-300 mb-2">${phEsc(blk.heading)}</h4>
              <ul class="space-y-1.5 text-slate-200">
                ${(blk.bullets || []).map(b => `<li class="flex items-start gap-2"><span class="text-sky-400 mt-0.5">•</span><span>${phEsc(b)}</span></li>`).join('')}
              </ul>
            </div>
          `).join('')}

          ${(sec.tables || []).map((tbl) => `
            <div class="ph-table-wrap bg-slate-950/60 border border-slate-800 rounded-xl" tabindex="0" role="region" aria-label="${phEsc(tbl.caption)}">
              <table class="w-full text-left border-collapse text-xs">
                <caption class="text-left px-3 py-2 font-bold text-amber-300 bg-slate-900/90 border-b border-slate-800">${phEsc(tbl.caption)}</caption>
                <thead>
                  <tr class="bg-slate-900 text-slate-300 border-b border-slate-800">
                    ${tbl.headers.map(h => `<th class="px-3 py-2 font-semibold whitespace-nowrap">${phEsc(h)}</th>`).join('')}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-800/80">
                  ${tbl.rows.map(row => `
                    <tr class="hover:bg-slate-800/40">
                      ${row.map((cell, cIdx) => cIdx === 0
                        ? `<th class="px-3 py-2 font-semibold text-white align-top">${phEsc(cell)}</th>`
                        : `<td class="px-3 py-2 text-slate-300 align-top" data-label="${phEsc(tbl.headers[cIdx] || '')}">${phEsc(cell)}</td>`
                      ).join('')}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `).join('')}

          ${(sec.interactiveDiagrams || []).length ? `
            <div class="flex flex-col gap-3">
              ${sec.interactiveDiagrams.map(diagId => `
                <div id="phDiagMount_${phEsc(diagId)}" data-ph-diag="${phEsc(diagId)}" class="rounded-xl overflow-hidden"></div>
              `).join('')}
            </div>
          ` : ''}

          ${(sec.schematics || []).map((sch, sIdx) => {
            const asciiDetKey = `ascii_${bp.id}_${sec.id}_${sIdx}`;
            const hasInteractive = (sec.interactiveDiagrams || []).length > 0;
            const asciiOpen = Object.prototype.hasOwnProperty.call(phDetailsOpenMap, asciiDetKey)
              ? phDetailsOpenMap[asciiDetKey]
              : !hasInteractive;
            return `
              <details data-ph-det-key="${phEsc(asciiDetKey)}" ${asciiOpen ? 'open' : ''} class="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                <summary class="ph-summary px-3 py-2 bg-slate-900/90 hover:bg-slate-800/80 cursor-pointer select-none flex items-center justify-between gap-2 text-xs">
                  <span class="font-bold text-emerald-300">${hasInteractive ? `Xem sơ đồ ASCII gốc & Copy — ${phEsc(sch.title)}` : phEsc(sch.title)}</span>
                  <span class="text-[11px] text-slate-400">Nhấn để mở/thu gọn</span>
                </summary>
                <div class="border-t border-slate-800">
                  <div class="flex items-center justify-end px-3 py-1.5 bg-slate-900/60 border-b border-slate-800/80">
                    <button type="button" onclick="phCopyTextById('phSch_${sec.id}_${sIdx}')" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1">
                      <i data-lucide="copy" class="w-3 h-3"></i> Copy sơ đồ
                    </button>
                  </div>
                  <pre id="phSch_${sec.id}_${sIdx}" class="p-3 overflow-x-auto text-[11px] leading-snug font-mono text-emerald-200/95">${phEsc(sch.code)}</pre>
                </div>
              </details>
            `;
          }).join('')}
        </div>
      </details>
    `;
  }).join('');
}

function phRefreshTheoryListOnly() {
  const bp = phGetBlueprint(phActiveProjectId);
  const mount = document.getElementById('phTheoryListMount');
  const clearBtn = document.getElementById('phTheoryClearBtn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !phTheoryQuery);
  if (!mount || !bp) { renderProjectsWorkspace(); return; }
  mount.innerHTML = phRenderTheoryListInner(bp, phGetProjectState(bp.id));
  if (typeof lucide !== 'undefined') lucide.createIcons();
  if (typeof phMountTheoryDiagrams === 'function') phMountTheoryDiagrams(bp.id);
}

function phRenderTheoryTab(bp, st) {
  return `
    <div class="flex flex-col gap-3">
      <!-- Search & Chapter Jump (kept stable for Vietnamese IME composition!) -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div class="flex flex-col sm:flex-row gap-2">
          <div class="relative flex-1">
            <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-2.5"></i>
            <input id="phTheorySearchInput" type="text" value="${phEsc(phTheoryQuery)}" oninput="phTheoryQuery=this.value; phRefreshTheoryListOnly();"
              placeholder="Tìm trong sổ tay PDF (VD: Tri-State, 6264, 74LS195, Kelvin, AD633, Opcode, Chua)..."
              class="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-8 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500">
            <button id="phTheoryClearBtn" type="button" onclick="phTheoryQuery=''; const inp=document.getElementById('phTheorySearchInput'); if(inp){inp.value='';inp.focus();} phRefreshTheoryListOnly();"
              class="${phTheoryQuery ? '' : 'hidden'} absolute right-2 top-1.5 w-5 h-5 rounded text-slate-400 hover:text-white hover:bg-slate-800 text-xs font-bold" title="Xóa tìm kiếm">×</button>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" onclick="phToggleAllTheory(!phTheoryAllOpen)" aria-expanded="${phTheoryAllOpen ? 'true' : 'false'}"
              class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition">
              ${phTheoryAllOpen ? 'Thu gọn tất cả' : 'Mở rộng tất cả'}
            </button>
          </div>
        </div>
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          ${(bp.theorySections || []).map(sec => `
            <button type="button" onclick="phJumpTheorySection('${sec.id}')" class="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] whitespace-nowrap shrink-0">
              ${phEsc(sec.chapter)}: ${phEsc(sec.title.split('—')[0].slice(0, 32))}${sec.title.length > 32 ? '…' : ''}
            </button>
          `).join('')}
        </div>
      </div>

      <!-- Theory Accordions (Accessible native <details>/<summary>, NO headings inside <summary>) -->
      <section id="phTheoryListMount" class="ph-accordion flex flex-col gap-3" aria-label="Nội dung sổ tay lý thuyết ${phEsc(bp.shortName)}">
        ${phRenderTheoryListInner(bp, st)}
      </section>
    </div>
  `;
}

function phToggleAllTheory(expand) {
  phTheoryAllOpen = !!expand;
  const bp = phGetBlueprint(phActiveProjectId);
  if (bp) {
    (bp.theorySections || []).forEach(sec => {
      phDetailsOpenMap[`theory_${bp.id}_${sec.id}`] = phTheoryAllOpen;
    });
  }
  renderProjectsWorkspace();
}

function phJumpTheorySection(secId) {
  let el = document.getElementById(`phTheorySec_${secId}`);
  if (!el && phTheoryQuery) {
    phTheoryQuery = '';
    const inp = document.getElementById('phTheorySearchInput');
    if (inp) inp.value = '';
    phRefreshTheoryListOnly();
    el = document.getElementById(`phTheorySec_${secId}`);
  }
  if (el) {
    el.open = true;
    const bp = phGetBlueprint(phActiveProjectId);
    if (bp) phDetailsOpenMap[`theory_${bp.id}_${secId}`] = true;
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function phCopyTextById(elId) {
  const el = document.getElementById(elId);
  if (!el) return;
  const text = el.textContent || '';
  navigator.clipboard?.writeText(text).then(() => {
    phShowToast('Đã sao chép sơ đồ vào Clipboard!');
  }).catch(() => { if (typeof prompt === 'function') prompt('Copy nội dung:', text); });
}

// ================= TAB 3: LINH KIỆN & KHO IC =================
function phRenderBomTableInner(bp, st) {
  const q = phBomSearch.trim().toLowerCase();
  const rows = (bp.bomItems || []).map(b => phEvalBomRow(b, st));
  const filtered = rows.filter(({ b, inv, bought, isReady, isMissing }) => {
    if (phBomFilter === 'missing' && !isMissing) return false;
    if (phBomFilter === 'ready' && !isReady) return false;
    if (phBomFilter === 'inuse' && inv.totalInUse <= 0) return false;
    if (q) {
      const hay = `${b.name} ${b.group} ${b.pkg} ${b.module} ${b.note} ${inv.primaryPart?.name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return `
    <table class="w-full text-left border-collapse text-xs">
      <thead>
        <tr class="bg-slate-950/90 text-slate-400 border-b border-slate-800">
          <th class="py-2.5 px-3 font-semibold">Linh kiện & Module</th>
          <th class="py-2.5 px-2 font-semibold text-center">Cần</th>
          <th class="py-2.5 px-2 font-semibold">Đối chiếu Kho IC</th>
          <th class="py-2.5 px-2 font-semibold text-center">Trong hộp / Cắm</th>
          <th class="py-2.5 px-2 font-semibold text-center">Tình trạng</th>
          <th class="py-2.5 px-3 font-semibold text-right">Thao tác nhanh</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-800/80">
        ${filtered.length === 0 ? `
          <tr><td colspan="6" class="py-8 text-center text-slate-500">Không có linh kiện nào khớp bộ lọc.</td></tr>
        ` : filtered.map(({ b, inv, bought }) => {
          const p = inv.primaryPart;
          let statusBadge = '';
          if (inv.found && (inv.needed === 0 || inv.totalAvailable >= inv.needed)) {
            statusBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">✓ Đủ dùng${inv.variantOnly ? ' (Họ thay thế)' : ''}</span>`;
          } else if (bought) {
            statusBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-semibold">✓ Đã đánh dấu có</span>`;
          } else if (inv.found && inv.deficit > 0) {
            statusBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">Thiếu ${inv.deficit}</span>`;
          } else {
            statusBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-semibold">Chưa có trong kho</span>`;
          }

          const khoHtml = p ? `
            <div class="flex flex-col gap-0.5">
              <span class="font-mono font-semibold text-emerald-300">${phEsc(p.name)}</span>
              ${p.boxId ? `
                <button type="button" onclick="locateInBox('${phEsc(p.boxId)}','${phEsc(p.cell)}','${phEsc(p.subCell || '')}')" class="text-[11px] text-amber-300 hover:underline flex items-center gap-1 text-left">
                  <i data-lucide="map-pin" class="w-3 h-3 shrink-0"></i>
                  <span class="truncate max-w-[170px]">${phEsc(p.location || 'Đã lưu kho')}</span>
                </button>
              ` : `<span class="text-[11px] text-amber-400">Chưa xếp ô hộp</span>`}
            </div>
          ` : `<span class="text-[11px] text-slate-500">Chưa tìm thấy trong Kho IC</span>`;

          const qtyHtml = p ? `
            <div class="inline-flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-lg p-0.5">
              <button type="button" onclick="phAdjustBomPartBoard('${phEsc(p.id)}','to_box','${phEsc(b.id)}')" class="w-5 h-5 rounded hover:bg-slate-800 text-slate-300 font-bold" title="Rút 1 về hộp">-</button>
              <span class="font-mono font-bold px-1 text-emerald-400" title="Trong hộp">${inv.totalInBox}</span>
              <span class="text-slate-600">/</span>
              <span class="font-mono font-bold px-1 text-sky-400" title="Đang cắm">${inv.totalInUse}</span>
              <button type="button" onclick="phAdjustBomPartBoard('${phEsc(p.id)}','to_board','${phEsc(b.id)}')" class="w-5 h-5 rounded hover:bg-slate-800 text-slate-300 font-bold" title="Cắm thêm 1 lên mạch">+</button>
            </div>
          ` : `<span class="text-slate-500 font-mono">0 / 0</span>`;

          return `
            <tr class="hover:bg-slate-800/35 transition">
              <th class="py-2.5 px-3 align-top font-normal">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <label class="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" ${bought ? 'checked' : ''} onchange="phToggleBomBought('${b.id}', this.checked)" class="rounded accent-emerald-500" title="Đánh dấu đã có / đã mua">
                    <span class="font-bold text-white">${phEsc(b.name)}</span>
                  </label>
                  <span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">${phEsc(b.pkg)}</span>
                  ${b.critical ? `<span class="text-[10px] px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">Lưu ý</span>` : ''}
                </div>
                <div class="text-[11px] text-sky-300/90 mt-0.5">${phEsc(b.group)} • ${phEsc(b.module)}</div>
                <div class="text-[11px] text-slate-400 mt-0.5">${phEsc(b.note)}</div>
              </th>
              <td class="py-2.5 px-2 text-center align-top font-mono font-bold text-slate-200" data-label="Cần">${phEsc(b.qtyLabel)}</td>
              <td class="py-2.5 px-2 align-top" data-label="Kho IC">${khoHtml}</td>
              <td class="py-2.5 px-2 text-center align-top" data-label="Hộp / Cắm">${qtyHtml}</td>
              <td class="py-2.5 px-2 text-center align-top" data-label="Tình trạng">${statusBadge}</td>
              <td class="py-2.5 px-3 text-right align-top" data-label="Thao tác">
                <div class="inline-flex items-center gap-1 flex-wrap justify-end">
                  ${b.icId ? `
                    <button type="button" onclick="phJumpToIc('${b.icId}')" class="px-2 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border border-violet-500/30 text-[11px] font-medium flex items-center gap-1" title="Xem sơ đồ chân SVG & dây nối">
                      <i data-lucide="cpu" class="w-3 h-3"></i> Chân IC
                    </button>
                  ` : ''}
                  ${p ? `
                    <button type="button" onclick="openPinoutModal('${phEsc(p.id)}')" class="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300" title="Pinout & Datasheet trong kho">
                      <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
                    </button>
                    <button type="button" onclick="openBuyModal('${phEsc(p.id)}')" class="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30" title="So sánh giá & Mua 4 Shop">
                      <i data-lucide="shopping-bag" class="w-3.5 h-3.5"></i>
                    </button>
                  ` : `
                    <button type="button" onclick="phAddBomItemToWarehouse('${b.id}')" class="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium" title="Thêm vào Kho IC (tab Cần mua)">
                      + Kho
                    </button>
                    <button type="button" onclick="openBuyModalForExternal('${phEsc(b.name.split('(')[0].trim()).replace(/'/g, "\\'")}')" class="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30" title="Tìm mua 4 Shop">
                      <i data-lucide="shopping-bag" class="w-3.5 h-3.5"></i>
                    </button>
                  `}
                </div>
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

function phRefreshBomTableOnly() {
  const bp = phGetBlueprint(phActiveProjectId);
  const mount = document.getElementById('phBomTableMount');
  const clearBtn = document.getElementById('phBomClearBtn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !phBomSearch);
  if (!mount || !bp) { renderProjectsWorkspace(); return; }
  mount.innerHTML = phRenderBomTableInner(bp, phGetProjectState(bp.id));
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function phRenderBomTab(bp, st) {
  const rows = (bp.bomItems || []).map(b => phEvalBomRow(b, st));
  const totalTypes = rows.length;
  const readyCount = rows.filter(r => r.isReady).length;
  const missingCount = rows.filter(r => r.isMissing).length;
  const totalPlugged = rows.reduce((s, r) => s + r.inv.totalInUse, 0);

  return `
    <div class="flex flex-col gap-3">
      <!-- BOM Toolbar & Batch Sync -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-3">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
            <div class="text-[11px] text-slate-400">Tổng mục BOM</div>
            <div class="text-lg font-bold text-white">${totalTypes}</div>
          </div>
          <div class="bg-slate-950/80 border border-emerald-500/25 rounded-xl p-2.5">
            <div class="text-[11px] text-slate-400">Đã đủ / Đã mua</div>
            <div class="text-lg font-bold text-emerald-400">${readyCount}/${totalTypes}</div>
          </div>
          <div class="bg-slate-950/80 border border-rose-500/25 rounded-xl p-2.5">
            <div class="text-[11px] text-slate-400">Thiếu / Cần mua</div>
            <div class="text-lg font-bold text-rose-400">${missingCount}</div>
          </div>
          <div class="bg-slate-950/80 border border-sky-500/25 rounded-xl p-2.5">
            <div class="text-[11px] text-slate-400">Đang cắm mạch (Kho IC)</div>
            <div class="text-lg font-bold text-sky-400">${totalPlugged}</div>
          </div>
        </div>

        <div class="flex flex-col md:flex-row gap-2 items-stretch md:items-center justify-between">
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            ${[
              ['all', `Tất cả (${totalTypes})`],
              ['missing', `Thiếu / Cần mua (${missingCount})`],
              ['ready', `Đủ / Đã đánh dấu (${readyCount})`],
              ['inuse', 'Đang cắm mạch']
            ].map(([id, lbl]) => `
              <button type="button" onclick="phBomFilter='${id}'; renderProjectsWorkspace();" class="px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition ${phBomFilter === id ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}">
                ${lbl}
              </button>
            `).join('')}
          </div>
          <div class="relative flex-1 max-w-sm">
            <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5"></i>
            <input id="phBomSearchInput" type="text" value="${phEsc(phBomSearch)}" oninput="phBomSearch=this.value; phRefreshBomTableOnly();" placeholder="Lọc linh kiện BOM (74LS245, AD633, 100nF...)"
              class="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-8 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500">
            <button id="phBomClearBtn" type="button" onclick="phBomSearch=''; const inp=document.getElementById('phBomSearchInput'); if(inp){inp.value='';inp.focus();} phRefreshBomTableOnly();"
              class="${phBomSearch ? '' : 'hidden'} absolute right-2 top-1.5 w-5 h-5 rounded text-slate-400 hover:text-white hover:bg-slate-800 text-xs font-bold" title="Xóa bộ lọc">×</button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
          <button type="button" onclick="phPushMissingBomToWarehouse()" class="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="shopping-cart" class="w-3.5 h-3.5"></i> Đẩy mục thiếu → Cần mua Kho IC
          </button>
          <button type="button" onclick="phCopyMissingBomList()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 transition">
            <i data-lucide="copy" class="w-3.5 h-3.5 text-amber-400"></i> Sao chép danh sách mua
          </button>
          <button type="button" onclick="openBomModal('${phEsc(st.linkedWarehouseProject).replace(/'/g, "\\'")}')" class="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 text-xs font-medium flex items-center gap-1.5 transition ml-auto">
            <i data-lucide="boxes" class="w-3.5 h-3.5"></i> Mở BoM Kho (${phEsc(st.linkedWarehouseProject)})
          </button>
        </div>
      </div>

      <!-- BOM Table -->
      <div id="phBomTableMount" class="ph-table-wrap bg-slate-900 border border-slate-800 rounded-2xl" tabindex="0" role="region" aria-label="Bảng kê vật tư BOM dự án ${phEsc(bp.shortName)}">
        ${phRenderBomTableInner(bp, st)}
      </div>
    </div>
  `;
}

function phToggleBomBought(bomId, checked) {
  const st = phGetProjectState(phActiveProjectId);
  st.bomBought[bomId] = !!checked;
  phPersistState(false);
  renderProjectsWorkspace();
}

function phAdjustBomPartBoard(partId, direction, bomId) {
  const st = phGetProjectState(phActiveProjectId);
  const bp = phGetBlueprint(phActiveProjectId);
  let p = parts.find(x => x.id === partId);
  if (bomId && bp) {
    const bomItem = (bp.bomItems || []).find(b => b.id === bomId);
    if (bomItem) {
      const inv = phMatchBomToInventory(bomItem, st.linkedWarehouseProject);
      if (direction === 'to_board' && (!p || Number(p.qty || 0) <= 0)) {
        p = inv.matchedParts.find(x => Number(x.qty || 0) > 0) || p;
      } else if (direction !== 'to_board' && (!p || Number(p.inUse || 0) <= 0)) {
        p = inv.matchedParts.find(x => Number(x.inUse || 0) > 0) || p;
      }
    }
  }
  if (!p) return;
  if (direction === 'to_board') {
    if (Number(p.qty || 0) <= 0) {
      phShowToast('Trong hộp đã hết linh kiện này để cắm thêm lên mạch!');
      return;
    }
    p.qty = Number(p.qty) - 1;
    p.inUse = Number(p.inUse || 0) + 1;
    if (!p.project && st.linkedWarehouseProject) p.project = st.linkedWarehouseProject;
  } else {
    if (Number(p.inUse || 0) <= 0) return;
    p.inUse = Number(p.inUse) - 1;
    p.qty = Number(p.qty || 0) + 1;
  }
  if (typeof saveData === 'function') saveData();
  if (typeof renderParts === 'function') renderParts();
  renderProjectsWorkspace();
}

function phCreatePartObjectFromBom(b, st) {
  const cleanName = b.icId || (b.matchCodes && b.matchCodes[0]) || b.name;
  const knowledge = typeof lookupComponentKnowledge === 'function' ? lookupComponentKnowledge(cleanName) : null;
  const autoCat = typeof detectSmartCategory === 'function' ? detectSmartCategory(cleanName, b.pkg) : (knowledge?.cat || 'Thụ động / Khác');
  const buyShops = typeof generateShopLinksForPart === 'function' ? generateShopLinksForPart(cleanName, b.pkg || '') : undefined;
  return {
    id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    name: cleanName,
    category: autoCat,
    package: b.pkg || (knowledge ? knowledge.pkg : ''),
    project: st.linkedWarehouseProject || '',
    location: 'Chưa có trong kho',
    boxId: '',
    cell: '',
    subCell: '',
    qty: 0,
    inUse: 0,
    minQty: Math.max(1, Number(b.qtyNeeded || 1)),
    desc: knowledge?.desc || `${b.name} — ${b.module}`,
    pinout: knowledge?.pinout || '',
    datasheet: '',
    buyUrl: '',
    buyShops,
    notes: b.note || '',
    favorite: !!b.critical
  };
}

function phAddBomItemToWarehouse(bomId) {
  const bp = phGetBlueprint(phActiveProjectId);
  if (!bp) return;
  const st = phGetProjectState(bp.id);
  const b = (bp.bomItems || []).find(x => x.id === bomId);
  if (!b) return;
  const inv = phMatchBomToInventory(b, st.linkedWarehouseProject);
  if (inv.found && inv.primaryPart) {
    if (!inv.primaryPart.project && st.linkedWarehouseProject) inv.primaryPart.project = st.linkedWarehouseProject;
    inv.primaryPart.minQty = Math.max(Number(inv.primaryPart.minQty || 0), Number(b.qtyNeeded || 1));
    if (typeof saveData === 'function') saveData();
    if (typeof renderParts === 'function') renderParts();
    renderProjectsWorkspace();
    return;
  }
  const newPart = phCreatePartObjectFromBom(b, st);
  parts.unshift(newPart);
  if (Array.isArray(categories) && newPart.category && !categories.includes(newPart.category)) {
    categories.push(newPart.category);
  }
  if (st.linkedWarehouseProject && Array.isArray(projects) && !projects.some(pr => pr.name.toLowerCase() === st.linkedWarehouseProject.toLowerCase())) {
    projects.push({ id: 'proj_' + Date.now(), name: st.linkedWarehouseProject, note: bp.subtitle });
  }
  if (typeof saveData === 'function') saveData();
  if (typeof renderCategories === 'function') renderCategories();
  if (typeof renderParts === 'function') renderParts();
  renderProjectsWorkspace();
}

function phPushMissingBomToWarehouse() {
  const bp = phGetBlueprint(phActiveProjectId);
  if (!bp) return;
  const st = phGetProjectState(bp.id);
  let added = 0;
  let updated = 0;
  (bp.bomItems || []).forEach(b => {
    const inv = phMatchBomToInventory(b, st.linkedWarehouseProject);
    if (!inv.found && !st.bomBought[b.id]) {
      const newPart = phCreatePartObjectFromBom(b, st);
      parts.unshift(newPart);
      added++;
    } else if (inv.found && inv.deficit > 0 && inv.primaryPart) {
      inv.primaryPart.minQty = Math.max(Number(inv.primaryPart.minQty || 0), Number(b.qtyNeeded || 1));
      if (!inv.primaryPart.project && st.linkedWarehouseProject) inv.primaryPart.project = st.linkedWarehouseProject;
      updated++;
    }
  });
  if (added === 0 && updated === 0) {
    phShowToast('Tất cả mục thiếu đều đã có sẵn hoặc đã được đánh dấu có!');
    return;
  }
  if (typeof saveData === 'function') saveData();
  if (typeof renderParts === 'function') renderParts();
  renderProjectsWorkspace();
  phShowToast(`Đã thêm ${added} linh kiện mới vào tab "Cần mua" Kho IC & cập nhật ${updated} định mức!`);
}

function phCopyMissingBomList() {
  const bp = phGetBlueprint(phActiveProjectId);
  if (!bp) return;
  const st = phGetProjectState(bp.id);
  const missing = (bp.bomItems || []).filter(b => phEvalBomRow(b, st).isMissing);
  if (missing.length === 0) {
    phShowToast('Không còn mục nào cần mua thêm!');
    return;
  }
  const text = `DANH SÁCH CẦN MUA - ${bp.title}\n` +
    missing.map((b, i) => {
      const inv = phMatchBomToInventory(b, st.linkedWarehouseProject);
      const needTxt = inv.found ? `Thiếu ${inv.deficit} (Đang có ${inv.totalAvailable}/${b.qtyNeeded})` : `Cần ${b.qtyLabel}`;
      return `${i + 1}. ${b.name} [${b.pkg}] — ${needTxt} (${b.note})`;
    }).join('\n');
  navigator.clipboard?.writeText(text).then(() => phShowToast('Đã sao chép danh sách cần mua vào Clipboard!')).catch(() => { if (typeof prompt === 'function') prompt('Copy danh sách:', text); });
}

// ================= TAB 4: CHECKLIST LÀM VIỆC =================
function phRenderChecklistTab(bp, st) {
  const stats = phComputeProjectStats(bp);
  const phases = Array.from(new Set(stats.allTasks.map(t => t.phase)));

  const visibleTasks = stats.allTasks.filter(t => {
    const status = st.taskStatus[t.id] || t.defaultStatus;
    if (phChecklistStatusFilter !== 'all' && status !== phChecklistStatusFilter) return false;
    if (phChecklistPhaseFilter !== 'all' && t.phase !== phChecklistPhaseFilter) return false;
    return true;
  });

  const groupedByPhase = {};
  visibleTasks.forEach(t => {
    if (!groupedByPhase[t.phase]) groupedByPhase[t.phase] = [];
    groupedByPhase[t.phase].push(t);
  });

  const showSafety = phChecklistView === 'all' || phChecklistView === 'safety';
  const showRoadmap = phChecklistView === 'all' || phChecklistView === 'roadmap';
  const showAcc = phChecklistView === 'all' || phChecklistView === 'acceptance';

  return `
    <div class="flex flex-col gap-4">
      <!-- Filter strip -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          ${[
            ['all', `Tất cả (3 tầng)`],
            ['safety', `An toàn nguồn (${stats.safetyDone}/${stats.safetyTotal})`],
            ['roadmap', `Roadmap (${stats.doneTasks}/${stats.allTasks.length})`],
            ['acceptance', `Nghiệm thu (${stats.accDone}/${stats.accTotal})`]
          ].map(([id, lbl]) => `
            <button type="button" onclick="phChecklistView='${id}'; renderProjectsWorkspace();" class="px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition ${phChecklistView === id ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}">
              ${lbl}
            </button>
          `).join('')}
        </div>
        ${showRoadmap ? `
          <div class="flex items-center gap-2 flex-wrap">
            <select onchange="phChecklistPhaseFilter=this.value; renderProjectsWorkspace();" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none">
              <option value="all" ${phChecklistPhaseFilter === 'all' ? 'selected' : ''}>Tất cả giai đoạn</option>
              ${phases.map(p => `<option value="${phEsc(p)}" ${phChecklistPhaseFilter === p ? 'selected' : ''}>${phEsc(p)}</option>`).join('')}
            </select>
            <select onchange="phChecklistStatusFilter=this.value; renderProjectsWorkspace();" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none">
              <option value="all" ${phChecklistStatusFilter === 'all' ? 'selected' : ''}>Mọi trạng thái</option>
              ${['Chưa làm', 'Đang làm', 'Bị chặn', 'Hoàn thành'].map(s => `<option value="${s}" ${phChecklistStatusFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        ` : ''}
      </div>

      ${showSafety ? `
        <div class="bg-slate-900 border border-amber-500/35 rounded-2xl p-4">
          <div class="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 class="font-bold text-sm text-amber-300 flex items-center gap-2">
                <i data-lucide="shield-alert" class="w-4 h-4"></i>
                <span>Checklist An toàn trước mỗi lần bật nguồn (${stats.safetyDone}/${stats.safetyTotal})</span>
              </h3>
              <p class="text-[11px] text-slate-400">Rà soát kỹ trước khi cấp điện để bảo vệ IC</p>
            </div>
            <button type="button" onclick="phResetSafetyChecklist()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs">
              Reset lượt mới
            </button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
            ${(bp.safetyChecklist || []).map(it => {
              const checked = !!st.safetyChecks[it.id];
              return `
                <label class="flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${checked ? 'bg-emerald-950/30 border-emerald-500/35 text-emerald-100' : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:border-slate-700'}">
                  <input type="checkbox" ${checked ? 'checked' : ''} onchange="phToggleSafetyItem('${it.id}', this.checked)" class="mt-0.5 rounded accent-emerald-500">
                  <span class="text-xs leading-relaxed ${checked ? 'line-through opacity-75' : ''}">${phEsc(it.text)}</span>
                </label>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      ${showRoadmap ? `
        <div class="flex flex-col gap-3">
          ${Object.keys(groupedByPhase).length === 0 ? `
            <div class="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">Không có công việc nào khớp bộ lọc hiện tại.</div>
          ` : Object.entries(groupedByPhase).map(([phaseName, tList]) => `
            <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
              <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 class="font-bold text-sm text-sky-300">${phEsc(phaseName)}</h3>
                <span class="text-[11px] font-mono text-slate-400">${tList.filter(x => (st.taskStatus[x.id] || x.defaultStatus) === 'Hoàn thành').length}/${tList.length} xong</span>
              </div>
              <div class="flex flex-col gap-2.5">
                ${tList.map(t => {
                  const status = st.taskStatus[t.id] || t.defaultStatus;
                  const steps = t.steps || [];
                  const doneSteps = steps.filter(s => !!st.stepChecks[s.id]).length;
                  const noteVal = st.taskNotes[t.id] || '';
                  const isCustom = !!t.custom;
                  const statusBadgeCls = status === 'Hoàn thành'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : status === 'Đang làm'
                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                      : status === 'Bị chặn'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : 'bg-slate-800 text-slate-300 border-slate-700';

                  return `
                    <div id="phTaskCard_${phEsc(t.id)}" class="bg-slate-950/75 border ${status === 'Hoàn thành' ? 'border-emerald-500/30' : status === 'Đang làm' ? 'border-sky-500/35' : 'border-slate-800'} rounded-xl p-3 flex flex-col gap-2.5">
                      <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div class="min-w-0 flex-1">
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[10px] px-1.5 py-0.5 rounded font-semibold ${t.priority.startsWith('P0') ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' : t.priority.startsWith('P1') ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-slate-800 text-slate-300'}">${phEsc(t.priority)}</span>
                            ${(t.modules || []).map(m => `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">${phEsc(m)}</span>`).join('')}
                            ${t.notionUrl && phSafeUrl(t.notionUrl) ? `<a href="${phEsc(phSafeUrl(t.notionUrl))}" target="_blank" rel="noopener noreferrer" class="text-[10px] text-amber-300 hover:underline inline-flex items-center gap-0.5"><i data-lucide="external-link" class="w-2.5 h-2.5"></i> Notion</a>` : ''}
                          </div>
                          <div class="font-bold text-sm text-white mt-1">${phEsc(t.title)}</div>
                          <div class="text-[11px] text-slate-400 mt-0.5"><b class="text-slate-300">DoD:</b> ${phEsc(t.dod || 'Hoàn thành kiểm thử')}</div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <select onchange="phSetTaskStatus('${phEsc(t.id)}', this.value)" class="rounded-lg px-2.5 py-1 text-xs font-semibold border focus:outline-none ${statusBadgeCls}">
                            ${['Chưa làm', 'Đang làm', 'Bị chặn', 'Hoàn thành'].map(opt => `<option class="bg-slate-900 text-white" value="${opt}" ${status === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                          </select>
                          ${isCustom ? `
                            <button type="button" onclick="phDeleteCustomTask('${phEsc(t.id)}')" class="p-1.5 rounded-lg hover:bg-slate-800 text-slate-500 hover:text-rose-400" title="Xóa công việc tự thêm">
                              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                            </button>
                          ` : ''}
                        </div>
                      </div>

                      ${(t.ics || []).length ? `
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="text-[10px] text-slate-500">IC liên quan:</span>
                          ${t.ics.map(icId => `<button type="button" onclick="phJumpToIc('${phEsc(icId)}')" class="text-[11px] px-2 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border border-violet-500/30 font-mono">${phEsc(icId)}</button>`).join('')}
                        </div>
                      ` : ''}

                      ${(() => {
                        const taskDetKey = `task_${bp.id}_${t.id}`;
                        const taskOpen = Object.prototype.hasOwnProperty.call(phDetailsOpenMap, taskDetKey)
                          ? phDetailsOpenMap[taskDetKey]
                          : (status === 'Đang làm');
                        return `
                          <details data-ph-det-key="${phEsc(taskDetKey)}" ${taskOpen ? 'open' : ''} class="bg-slate-900/80 border border-slate-800 rounded-lg overflow-hidden">
                            <summary class="ph-summary px-3 py-2 cursor-pointer text-xs font-semibold text-slate-300 hover:text-white flex items-center gap-2">
                              <span>Các bước đấu nối & test chi tiết</span>
                              <span class="ml-auto text-[11px] font-mono px-1.5 py-0.2 rounded ${doneSteps === steps.length && steps.length > 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}">${doneSteps}/${steps.length}</span>
                            </summary>
                            <div class="p-3 pt-2 border-t border-slate-800/80 flex flex-col gap-2">
                              ${steps.map(sp => {
                                const sDone = !!st.stepChecks[sp.id];
                                return `
                                  <label class="flex items-start gap-2 cursor-pointer text-xs ${sDone ? 'text-slate-400' : 'text-slate-200'}">
                                    <input type="checkbox" ${sDone ? 'checked' : ''} onchange="phToggleTaskStep('${phEsc(t.id)}','${phEsc(sp.id)}', this.checked)" class="mt-0.5 rounded accent-sky-500">
                                    <span class="leading-relaxed ${sDone ? 'line-through' : ''}">${phEsc(sp.text)}</span>
                                  </label>
                                `;
                              }).join('')}
                              <div class="pt-2 border-t border-slate-800/80">
                                <label class="text-[10px] text-slate-400 block mb-1">Ghi chú bench / kết quả đo:</label>
                                <textarea id="phTaskNote_${phEsc(t.id)}" rows="2" oninput="phUpdateTaskNote('${phEsc(t.id)}', this.value)" placeholder="Ghi lại điện áp đo được, chân cắm sửa đổi hoặc lỗi cần lưu ý..."
                                  class="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-sky-500">${phEsc(noteVal)}</textarea>
                              </div>
                            </div>
                          </details>
                        `;
                      })()}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}

          <!-- Add Custom Task -->
          <form onsubmit="phAddCustomTask(event)" class="bg-slate-900 border border-dashed border-slate-700 rounded-2xl p-4 flex flex-col sm:flex-row gap-2">
            <input id="phCustomTaskTitle" type="text" required placeholder="+ Thêm công việc / ghi chú lắp mạch mới cho ${phEsc(bp.shortName)}..."
              class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500">
            <select id="phCustomTaskPhase" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200">
              ${phases.map(p => `<option value="${phEsc(p)}">${phEsc(p)}</option>`).join('')}
            </select>
            <button type="submit" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0">
              Thêm việc
            </button>
          </form>
        </div>
      ` : ''}

      ${showAcc ? `
        <div class="bg-slate-900 border border-violet-500/35 rounded-2xl p-4">
          <h3 class="font-bold text-sm text-violet-300 flex items-center gap-2 mb-3">
            <i data-lucide="award" class="w-4 h-4"></i>
            <span>Checklist Nghiệm thu Module / Thí nghiệm (${stats.accDone}/${stats.accTotal})</span>
          </h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
            ${(bp.acceptanceChecklist || []).map(it => {
              const checked = !!st.acceptanceChecks[it.id];
              return `
                <label class="flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${checked ? 'bg-violet-950/30 border-violet-500/35 text-violet-100' : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:border-slate-700'}">
                  <input type="checkbox" ${checked ? 'checked' : ''} onchange="phToggleAcceptanceItem('${it.id}', this.checked)" class="mt-0.5 rounded accent-violet-500">
                  <span class="text-xs leading-relaxed ${checked ? 'line-through opacity-75' : ''}">${phEsc(it.text)}</span>
                </label>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function phToggleSafetyItem(itemId, checked) {
  const st = phGetProjectState(phActiveProjectId);
  st.safetyChecks[itemId] = !!checked;
  phPersistState(false);
  renderProjectsWorkspace();
}

function phResetSafetyChecklist() {
  const bp = phGetBlueprint(phActiveProjectId);
  const st = phGetProjectState(phActiveProjectId);
  (bp?.safetyChecklist || []).forEach(it => { st.safetyChecks[it.id] = false; });
  phPersistState(false);
  renderProjectsWorkspace();
}

function phToggleAcceptanceItem(itemId, checked) {
  const st = phGetProjectState(phActiveProjectId);
  st.acceptanceChecks[itemId] = !!checked;
  phPersistState(false);
  renderProjectsWorkspace();
}

function phSetTaskStatus(taskId, newStatus) {
  const st = phGetProjectState(phActiveProjectId);
  st.taskStatus[taskId] = newStatus;
  phPersistState(false);
  renderProjectsWorkspace();
}

function phToggleTaskStep(taskId, stepId, checked) {
  const bp = phGetBlueprint(phActiveProjectId);
  const st = phGetProjectState(phActiveProjectId);
  st.stepChecks[stepId] = !!checked;
  const allTasks = [...(bp?.roadmapTasks || []), ...(st.customTasks || [])];
  const t = allTasks.find(x => x.id === taskId);
  if (t && Array.isArray(t.steps) && t.steps.length > 0) {
    const doneCount = t.steps.filter(s => !!st.stepChecks[s.id]).length;
    if (doneCount === t.steps.length) st.taskStatus[taskId] = 'Hoàn thành';
    else if (doneCount > 0 && (st.taskStatus[taskId] || t.defaultStatus) === 'Chưa làm') st.taskStatus[taskId] = 'Đang làm';
  }
  phPersistState(false);
  renderProjectsWorkspace();
}

function phUpdateTaskNote(taskId, val) {
  const st = phGetProjectState(phActiveProjectId);
  st.taskNotes[taskId] = val;
  phPersistState(true);
}

function phAddCustomTask(e) {
  e.preventDefault();
  const titleEl = document.getElementById('phCustomTaskTitle');
  const phaseEl = document.getElementById('phCustomTaskPhase');
  const title = (titleEl?.value || '').trim();
  const phase = phaseEl?.value || 'GĐ mở rộng';
  if (!title) return;
  const st = phGetProjectState(phActiveProjectId);
  const id = 'custom_' + Date.now();
  const stepId = id + '_s1';
  st.customTasks.push({
    id,
    custom: true,
    phase,
    title,
    priority: 'P1 - Quan trọng',
    defaultStatus: 'Chưa làm',
    modules: ['Tùy chỉnh'],
    ics: [],
    dod: 'Đã lắp đặt & kiểm tra đạt yêu cầu thực tế.',
    steps: [{ id: stepId, text: title, defaultDone: false }]
  });
  st.taskStatus[id] = 'Chưa làm';
  st.stepChecks[stepId] = false;
  phPersistState(false);
  renderProjectsWorkspace();
}

function phDeleteCustomTask(taskId) {
  if (!confirm('Xóa công việc tùy chỉnh này?')) return;
  const st = phGetProjectState(phActiveProjectId);
  const victim = (st.customTasks || []).find(t => t.id === taskId);
  if (victim && Array.isArray(victim.steps)) {
    victim.steps.forEach(sp => { if (sp && sp.id) delete st.stepChecks[sp.id]; });
  }
  st.customTasks = (st.customTasks || []).filter(t => t.id !== taskId);
  delete st.taskStatus[taskId];
  delete st.taskNotes[taskId];
  phPersistState(false);
  renderProjectsWorkspace();
}

// ================= TAB 5: TRA CỨU IC (SVG PINOUT) & NÚT BẤM / CÔNG TẮC =================
function phRenderIcSvg(icProfile, selectedPinNum) {
  const pins = Array.isArray(icProfile?.pins) ? icProfile.pins : [];
  if (pins.length === 0) return '';

  const colorMap = {
    vcc: { fill: '#9f1239', stroke: '#fb7185', text: '#fecdd3' },
    vneg: { fill: '#5b21b6', stroke: '#a78bfa', text: '#ede9fe' },
    gnd: { fill: '#1e293b', stroke: '#94a3b8', text: '#cbd5e1' },
    ctrl: { fill: '#78350f', stroke: '#fbbf24', text: '#fef3c7' },
    io: { fill: '#0c4a6e', stroke: '#38bdf8', text: '#e0f2fe' },
    trap: { fill: '#7c2d12', stroke: '#fb923c', text: '#ffedd5' },
    nc: { fill: '#0f172a', stroke: '#475569', text: '#64748b' }
  };

  if (icProfile.pkg === 'TO-92' || pins.length === 3) {
    const svgW = 420;
    const svgH = 210;
    const legs = [
      { pin: pins[0], x: 145 },
      { pin: pins[1], x: 210 },
      { pin: pins[2], x: 275 }
    ];
    return `
      <svg viewBox="0 0 ${svgW} ${svgH}" class="w-full max-w-[420px] h-auto mx-auto select-none" role="img" aria-label="Sơ đồ chân ${phEsc(icProfile.code)} TO-92">
        <rect x="0" y="0" width="${svgW}" height="${svgH}" rx="12" fill="#020617" stroke="#1e293b"/>
        <text x="${svgW / 2}" y="22" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="monospace">${phEsc(icProfile.code)} (${phEsc(icProfile.pkg)}) — Mặt phẳng hướng trước</text>
        <rect x="120" y="38" width="180" height="62" rx="10" fill="#1e293b" stroke="#64748b" stroke-width="2"/>
        <text x="${svgW / 2}" y="74" text-anchor="middle" fill="#f8fafc" font-size="16" font-weight="bold" font-family="monospace">${phEsc(icProfile.code)}</text>
        ${legs.map(({ pin, x }) => {
          const c = colorMap[pin.type] || colorMap.io;
          const isSel = Number(selectedPinNum) === Number(pin.num);
          return `
            <g class="cursor-pointer" onclick="phSelectPin(${pin.num})">
              <rect x="${x - 5}" y="100" width="10" height="44" fill="${isSel ? '#38bdf8' : '#64748b'}"/>
              <circle cx="${x}" cy="152" r="14" fill="${c.fill}" stroke="${isSel ? '#ffffff' : c.stroke}" stroke-width="${isSel ? 3 : 1.5}"/>
              <text x="${x}" y="156" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="bold" font-family="monospace">${pin.num}</text>
              <text x="${x}" y="182" text-anchor="middle" fill="${c.text}" font-size="11" font-weight="bold" font-family="monospace">${phEsc(pin.name)}</text>
            </g>
          `;
        }).join('')}
      </svg>
    `;
  }

  const half = Math.ceil(pins.length / 2);
  const pinStep = 28;
  const topPad = 42;
  const bottomPad = 24;
  const svgW = 540;
  const svgH = topPad + half * pinStep + bottomPad;
  const bodyW = half >= 12 ? 124 : 114;
  const bodyX = (svgW - bodyW) / 2;
  const bodyY = topPad - 10;
  const bodyH = half * pinStep + 12;

  let pinElements = '';
  for (let i = 0; i < half; i++) {
    const y = topPad + i * pinStep + 10;
    const leftPin = pins[i];
    const rightPin = pins[pins.length - 1 - i];

    if (leftPin) {
      const c = colorMap[leftPin.type] || colorMap.io;
      const isSel = Number(selectedPinNum) === Number(leftPin.num);
      const dash = leftPin.type === 'trap' ? 'stroke-dasharray="3 2"' : '';
      pinElements += `
        <g class="cursor-pointer" onclick="phSelectPin(${leftPin.num})">
          <rect x="${bodyX - 24}" y="${y - 9}" width="24" height="18" rx="3" fill="${c.fill}" stroke="${isSel ? '#ffffff' : c.stroke}" stroke-width="${isSel ? 2.5 : 1.2}" ${dash}/>
          <text x="${bodyX - 12}" y="${y + 4}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="bold" font-family="monospace">${leftPin.num}</text>
          <text x="${bodyX - 31}" y="${y + 4}" text-anchor="end" fill="${isSel ? '#ffffff' : c.text}" font-size="11" font-weight="${isSel ? 'bold' : 'normal'}" font-family="monospace">${phEsc(leftPin.name)}</text>
        </g>
      `;
    }
    if (rightPin && rightPin !== leftPin) {
      const c = colorMap[rightPin.type] || colorMap.io;
      const isSel = Number(selectedPinNum) === Number(rightPin.num);
      const dash = rightPin.type === 'trap' ? 'stroke-dasharray="3 2"' : '';
      pinElements += `
        <g class="cursor-pointer" onclick="phSelectPin(${rightPin.num})">
          <rect x="${bodyX + bodyW}" y="${y - 9}" width="24" height="18" rx="3" fill="${c.fill}" stroke="${isSel ? '#ffffff' : c.stroke}" stroke-width="${isSel ? 2.5 : 1.2}" ${dash}/>
          <text x="${bodyX + bodyW + 12}" y="${y + 4}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="bold" font-family="monospace">${rightPin.num}</text>
          <text x="${bodyX + bodyW + 31}" y="${y + 4}" text-anchor="start" fill="${isSel ? '#ffffff' : c.text}" font-size="11" font-weight="${isSel ? 'bold' : 'normal'}" font-family="monospace">${phEsc(rightPin.name)}</text>
        </g>
      `;
    }
  }

  return `
    <svg viewBox="0 0 ${svgW} ${svgH}" class="w-full max-w-[540px] h-auto mx-auto select-none" role="img" aria-label="Sơ đồ chân ${phEsc(icProfile.code)} ${phEsc(icProfile.pkg)} Top View">
      <rect x="0" y="0" width="${svgW}" height="${svgH}" rx="12" fill="#020617" stroke="#1e293b"/>
      <text x="${svgW / 2}" y="20" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-family="monospace">${phEsc(icProfile.code)} • ${phEsc(icProfile.pkg)} (Top View — Bấm vào chân để soi)</text>
      <rect x="${bodyX}" y="${bodyY}" width="${bodyW}" height="${bodyH}" rx="8" fill="#0f172a" stroke="#475569" stroke-width="2"/>
      <path d="M ${svgW / 2 - 14} ${bodyY} A 14 14 0 0 0 ${svgW / 2 + 14} ${bodyY}" fill="#020617" stroke="#64748b" stroke-width="1.5"/>
      <circle cx="${bodyX + 14}" cy="${bodyY + 14}" r="3.5" fill="#38bdf8"/>
      <text x="${svgW / 2}" y="${bodyY + bodyH / 2 + 5}" text-anchor="middle" fill="#e2e8f0" font-size="13" font-weight="bold" font-family="monospace">${phEsc(icProfile.code)}</text>
      ${pinElements}
    </svg>
  `;
}

function phRenderIcBrowserInner(bp, st) {
  const q = phIcSearch.trim().toLowerCase();
  const ics = (bp.icProfiles || []).filter(ic => {
    if (!q) return true;
    const pinBlob = (ic.pins || []).map(p => `${p.num} ${p.name} ${p.wireTo}`).join(' ');
    const hay = `${ic.code} ${ic.title} ${ic.module} ${ic.role} ${ic.traps.join(' ')} ${pinBlob}`.toLowerCase();
    return hay.includes(q);
  });

  if (!phSelectedIcByProj[bp.id] || !ics.some(x => x.id === phSelectedIcByProj[bp.id])) {
    phSelectedIcByProj[bp.id] = ics[0]?.id || bp.icProfiles[0]?.id || '';
  }
  const activeIc = (bp.icProfiles || []).find(x => x.id === phSelectedIcByProj[bp.id]) || bp.icProfiles[0];

  return `
      <!-- IC Selector Strip -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
        <div class="text-xs font-semibold text-slate-300 mb-2 flex items-center justify-between">
          <span>Chọn IC trong dự án (${ics.length}/${(bp.icProfiles || []).length}):</span>
          <span class="text-[10px] text-slate-400">Chấm xanh = Có trong Kho IC • Chấm đỏ = Chưa có</span>
        </div>
        <div id="phIcSelectorMount" class="flex flex-wrap gap-1.5">
          ${ics.length === 0 ? `<span class="text-xs text-slate-500">Không có IC nào khớp "${phEsc(phIcSearch)}".</span>` : ics.map(ic => {
            const inv = phMatchIcToInventory(ic, bp);
            const isSel = activeIc && activeIc.id === ic.id;
            const dotCls = inv.found && inv.totalAvailable > 0 ? 'bg-emerald-400' : inv.found ? 'bg-amber-400' : 'bg-rose-400';
            return `
              <button type="button" data-ph-ic-btn="${phEsc(ic.id)}" onclick="phSelectIc('${ic.id}')" class="px-2.5 py-1.5 rounded-lg text-xs font-mono border transition flex items-center gap-1.5 ${isSel ? 'bg-violet-600 text-white border-violet-400 font-bold shadow' : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'}">
                <span class="w-1.5 h-1.5 rounded-full ${dotCls}"></span>
                <span>${phEsc(ic.code)}</span>
                <span class="text-[10px] opacity-75">(${phEsc(ic.pkg)})</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div id="phIcDetailMount">${activeIc ? phRenderIcDetailInner(bp, activeIc, q) : ''}</div>

      <!-- INTERACTIVE CONTROLS, SWITCHES & BUTTONS SECTION -->
      <div id="phControlsSection" class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-4">
        <h3 class="font-bold text-base text-white flex items-center gap-2">
          <i data-lucide="toggle-right" class="w-5 h-5 text-amber-400"></i>
          <span>Tra cứu Nút bấm, Công tắc, Biến trở & Tín hiệu điều khiển — ${phEsc(bp.shortName)}</span>
        </h3>
        <div id="phControlsMount">
          ${bp.controls?.kind === 'sap1' ? phRenderSap1Controls(bp.controls, q) : phRenderAnalogControls(bp.controls, q)}
        </div>
      </div>
  `;
}

function phRefreshIcBrowserOnly() {
  const bp = phGetBlueprint(phActiveProjectId);
  const mount = document.getElementById('phIcBrowserMount');
  const clearBtn = document.getElementById('phIcClearBtn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !phIcSearch);
  if (!mount || !bp) { renderProjectsWorkspace(); return; }
  mount.innerHTML = phRenderIcBrowserInner(bp, phGetProjectState(bp.id));
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function phRenderIcControlsTab(bp, st) {
  return `
    <div class="flex flex-col gap-4">
      <!-- Unified Search Bar (stable DOM for Vietnamese IME) -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
        <div class="relative flex-1">
          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-2.5"></i>
          <input id="phIcSearchInput" type="text" value="${phEsc(phIcSearch)}" oninput="phIcSearch=this.value; phRefreshIcBrowserOnly();"
            placeholder="Tìm mã IC, tên chân, hoặc nút/tín hiệu (VD: 74LS195, ~WE, Pin 4, TL074, AD633, ~K, PROG)..."
            class="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-8 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-violet-500">
          <button id="phIcClearBtn" type="button" onclick="phIcSearch=''; const inp=document.getElementById('phIcSearchInput'); if(inp){inp.value='';inp.focus();} phRefreshIcBrowserOnly();"
            class="${phIcSearch ? '' : 'hidden'} absolute right-2 top-1.5 w-5 h-5 rounded text-slate-400 hover:text-white hover:bg-slate-800 text-xs font-bold" title="Xóa tìm kiếm">×</button>
        </div>
        <button type="button" onclick="document.getElementById('phControlsSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' })" class="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-xs font-semibold whitespace-nowrap text-center">
          ↓ Xuống mục Nút bấm & Công tắc
        </button>
      </div>

      <div id="phIcBrowserMount" class="flex flex-col gap-4">${phRenderIcBrowserInner(bp, st)}</div>
    </div>
  `;
}

function phRenderIcDetailInner(bp, activeIc, q) {
  if (!activeIc) return '';
  const selPinNum = phSelectedPinByProj[bp.id]?.[activeIc.id] || null;
  const selPinObj = activeIc?.pins?.find(p => Number(p.num) === Number(selPinNum)) || null;
  const activeInv = phMatchIcToInventory(activeIc, bp);

  return `
    <!-- Selected IC Interactive Pinout + Table + Live Kho IC -->
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-4">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="font-bold text-base text-white">${phEsc(activeIc.title)}</h3>
            <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700">${phEsc(activeIc.pkg)}</span>
          </div>
          <p class="text-xs text-amber-300 font-mono mt-1">${phEsc(activeIc.powerPins)} • ${phEsc(activeIc.module)}</p>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button type="button" onclick="phJumpToIcSimulator('${phEsc(activeIc.id)}')" class="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 border border-sky-500/40 text-xs font-bold flex items-center gap-1">
            <i data-lucide="zap" class="w-3.5 h-3.5"></i> Giả lập IC này (Proteus)
          </button>
          ${activeInv?.primaryPart ? `
            ${activeInv.primaryPart.boxId ? `
              <button type="button" onclick="locateInBox('${phEsc(activeInv.primaryPart.boxId)}','${phEsc(activeInv.primaryPart.cell)}','${phEsc(activeInv.primaryPart.subCell || '')}')" class="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-xs font-medium flex items-center gap-1">
                <i data-lucide="map-pin" class="w-3.5 h-3.5"></i> Hộp: ${phEsc(activeInv.primaryPart.location || 'Xem ô')} (${activeInv.totalInBox} hộp / ${activeInv.totalInUse} cắm)
              </button>
            ` : ''}
            <button type="button" onclick="openPinoutModal('${phEsc(activeInv.primaryPart.id)}')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1">
              <i data-lucide="image" class="w-3.5 h-3.5 text-emerald-400"></i> Ảnh Pinout & PDF
            </button>
            <button type="button" onclick="openBuyModal('${phEsc(activeInv.primaryPart.id)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium flex items-center gap-1">
              <i data-lucide="shopping-bag" class="w-3.5 h-3.5"></i> Mua 4 Shop
            </button>
          ` : `
            <button type="button" onclick="phOpenIcPinoutPreview('${activeIc.id}')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1">
              <i data-lucide="image" class="w-3.5 h-3.5 text-emerald-400"></i> Ảnh Pinout / Google PDF
            </button>
            <button type="button" onclick="phQuickAddIcToWarehouse('${activeIc.id}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium">
              + Thêm vào Kho IC
            </button>
            <button type="button" onclick="openBuyModalForExternal('${phEsc(activeIc.code)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium flex items-center gap-1">
              <i data-lucide="shopping-bag" class="w-3.5 h-3.5"></i> Mua 4 Shop
            </button>
          `}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <!-- Left: Interactive SVG Chip & Pin Callout -->
        <div class="lg:col-span-5 flex flex-col gap-3">
          ${phRenderIcSvg(activeIc, selPinNum)}
          <div class="flex flex-wrap gap-1.5 justify-center text-[10px] font-mono">
            <span class="px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-500/40">+VCC</span>
            <span class="px-2 py-0.5 rounded bg-violet-950 text-violet-300 border border-violet-500/40">-VEE</span>
            <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-600">GND</span>
            <span class="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-500/40">Điều khiển</span>
            <span class="px-2 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-500/40">Dữ liệu / I/O</span>
            <span class="px-2 py-0.5 rounded bg-orange-950 text-orange-300 border border-dashed border-orange-500/60">Cạm bẫy!</span>
          </div>
          ${selPinObj ? `
            <div class="bg-sky-950/50 border border-sky-400/50 rounded-xl p-3 text-xs">
              <div class="font-bold text-sky-300 font-mono">Chân ${selPinObj.num} — ${phEsc(selPinObj.name)}</div>
              <div class="text-white mt-1 leading-relaxed">→ ${phEsc(selPinObj.wireTo)}</div>
            </div>
          ` : `
            <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 text-[11px] text-slate-400 text-center">
              Bấm trực tiếp vào bất kỳ chân nào trên hình chip hoặc bảng bên cạnh để soi dây nối.
            </div>
          `}
          <div class="bg-rose-950/30 border border-rose-500/35 rounded-xl p-3 text-xs">
            <div class="font-bold text-rose-300 mb-1 flex items-center gap-1.5">
              <i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i> Cạm bẫy chân IC cần nhớ:
            </div>
            <ul class="space-y-1 text-rose-100/90 leading-relaxed">
              ${(activeIc.traps || []).map(tr => `<li>• ${phEsc(tr)}</li>`).join('')}
            </ul>
          </div>
        </div>

        <!-- Right: Role, Principle & Pin-by-Pin Table -->
        <div class="lg:col-span-7 flex flex-col gap-3">
          <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs space-y-1.5">
            <div><b class="text-sky-300">Vai trò:</b> <span class="text-slate-200">${phEsc(activeIc.role)}</span></div>
            <div><b class="text-emerald-300">Nguyên lý:</b> <span class="text-slate-300">${phEsc(activeIc.principle)}</span></div>
          </div>
          <div id="phIcPinTableWrap" data-ph-scroll-id="icPinTable" class="ph-table-wrap bg-slate-950/80 border border-slate-800 rounded-xl max-h-[430px] overflow-y-auto" tabindex="0" role="region" aria-label="Bảng đấu nối chân ${phEsc(activeIc.code)}">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="bg-slate-900 text-slate-400 border-b border-slate-800">
                  <th class="py-2 px-3 w-14">Pin</th>
                  <th class="py-2 px-2 w-32">Tên chân</th>
                  <th class="py-2 px-3">Đấu nối trong dự án ${phEsc(bp.shortName)}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">
                ${activeIc.pins.map(p => {
                  const isSel = Number(selPinNum) === Number(p.num);
                  const matchedQ = q && (`${p.num} ${p.name} ${p.wireTo}`.toLowerCase().includes(q));
                  return `
                    <tr onclick="phSelectPin(${p.num})" class="cursor-pointer transition ${isSel ? 'bg-sky-500/20' : matchedQ ? 'bg-amber-500/10' : 'hover:bg-slate-800/50'}">
                      <th class="py-1.5 px-3 font-mono font-bold ${isSel ? 'text-white' : 'text-sky-300'}">${p.num}</th>
                      <td class="py-1.5 px-2 font-mono font-semibold ${p.type === 'trap' ? 'text-orange-300' : p.type === 'vcc' ? 'text-rose-300' : p.type === 'vneg' ? 'text-violet-300' : 'text-slate-200'}" data-label="Chân">${phEsc(p.name)}</td>
                      <td class="py-1.5 px-3 text-slate-300" data-label="Đấu nối">${phEsc(p.wireTo)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;
}

function phRefreshIcDetailOnly(preserveTableScroll) {
  const mount = document.getElementById('phIcDetailMount');
  const bp = phGetBlueprint(phActiveProjectId);
  if (!mount || !bp) {
    renderProjectsWorkspace();
    return;
  }
  const icId = phSelectedIcByProj[bp.id] || bp.icProfiles?.[0]?.id;
  const activeIc = (bp.icProfiles || []).find(x => x.id === icId) || bp.icProfiles?.[0];
  if (!activeIc) return;

  const selMount = document.getElementById('phIcSelectorMount');
  if (selMount) {
    selMount.querySelectorAll('[data-ph-ic-btn]').forEach(btn => {
      const isSel = btn.dataset.phIcBtn === activeIc.id;
      btn.className = `px-2.5 py-1.5 rounded-lg text-xs font-mono border transition flex items-center gap-1.5 ${isSel ? 'bg-violet-600 text-white border-violet-400 font-bold shadow' : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'}`;
    });
  }

  const prevTable = document.getElementById('phIcPinTableWrap');
  const prevTop = preserveTableScroll && prevTable ? prevTable.scrollTop : 0;

  mount.innerHTML = phRenderIcDetailInner(bp, activeIc, phIcSearch.trim().toLowerCase());
  if (typeof lucide !== 'undefined') lucide.createIcons();

  const nextTable = document.getElementById('phIcPinTableWrap');
  if (preserveTableScroll && nextTable) {
    nextTable.scrollTop = prevTop;
  }
}

function phRefreshControlsOnly() {
  const mount = document.getElementById('phControlsMount');
  const bp = phGetBlueprint(phActiveProjectId);
  if (!mount || !bp) {
    renderProjectsWorkspace();
    return;
  }
  const q = phIcSearch.trim().toLowerCase();
  mount.innerHTML = bp.controls?.kind === 'sap1'
    ? phRenderSap1Controls(bp.controls, q)
    : phRenderAnalogControls(bp.controls, q);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function phSelectIc(icId) {
  phSelectedIcByProj[phActiveProjectId] = icId;
  phRefreshIcDetailOnly(false);
}

function phSelectPin(pinNum) {
  const bp = phGetBlueprint(phActiveProjectId);
  const icId = phSelectedIcByProj[phActiveProjectId] || bp?.icProfiles?.[0]?.id;
  if (!bp || !icId) return;
  if (!phSelectedPinByProj[bp.id]) phSelectedPinByProj[bp.id] = {};
  phSelectedPinByProj[bp.id][icId] = (phSelectedPinByProj[bp.id][icId] === pinNum) ? null : pinNum;
  phRefreshIcDetailOnly(true);
}

function phJumpToIc(icId) {
  const upper = String(icId || '').toUpperCase();
  const allBps = phGetBlueprints();
  let bp = phGetBlueprint(phActiveProjectId);
  let target = (bp?.icProfiles || []).find(ic => ic.id.toUpperCase() === upper || ic.code.toUpperCase() === upper);
  if (!target) {
    for (const candidate of allBps) {
      const found = (candidate.icProfiles || []).find(ic => ic.id.toUpperCase() === upper || ic.code.toUpperCase() === upper);
      if (found) {
        bp = candidate;
        target = found;
        phActiveProjectId = candidate.id;
        localStorage.setItem('ee_ph_active_project', candidate.id);
        break;
      }
    }
  }
  if (!bp) return;
  if (target) {
    phSelectedIcByProj[bp.id] = target.id;
  }
  phIcSearch = '';
  const needSwitch = typeof blCurrentApp !== 'undefined' && blCurrentApp !== 'projects' && typeof switchWorkspaceApp === 'function';
  if (needSwitch) {
    phSubTab = 'ic';
    localStorage.setItem('ee_ph_active_subtab', 'ic');
    switchWorkspaceApp('projects');
    return;
  }
  const wasIcTab = phSubTab === 'ic';
  if (wasIcTab) {
    phRefreshIcDetailOnly(false);
    document.getElementById('phIcDetailMount')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else {
    phSelectSubTab('ic');
  }
}

function phOpenIcPinoutPreview(icId) {
  const bp = phGetBlueprint(phActiveProjectId);
  const ic = (bp?.icProfiles || []).find(x => x.id === icId);
  if (!ic) return;
  const k = typeof lookupComponentKnowledge === 'function' ? lookupComponentKnowledge(ic.code) : null;

  document.getElementById('pinoutTitle').innerText = ic.code;
  document.getElementById('pinoutSub').innerText = `${ic.pkg} • ${ic.module}`;
  document.getElementById('pinoutNotes').innerText =
    `${ic.powerPins}\n\n${ic.role}\n\nCẠM BẪY:\n• ${(ic.traps || []).join('\n• ')}`;

  const imgContainer = document.getElementById('pinoutImgContainer');
  const noImg = document.getElementById('pinoutNoImg');
  const img = document.getElementById('pinoutImg');
  const fallback = document.getElementById('pinoutImgFallback');
  if (fallback) fallback.classList.add('hidden');

  if (k?.pinout && img) {
    delete img.dataset.retried;
    img.classList.remove('hidden');
    img.src = k.pinout.trim().replace(/ /g, '%20');
    imgContainer.classList.remove('hidden');
    noImg.classList.add('hidden');
    const dl = document.getElementById('pinoutDirectLink');
    if (dl) dl.href = img.src;
  } else {
    imgContainer.classList.add('hidden');
    noImg.classList.remove('hidden');
    const gp = document.getElementById('googlePinoutLink');
    if (gp) gp.href = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(ic.code + ' ' + ic.pkg + ' pinout')}`;
  }

  const actions = document.getElementById('pinoutActionLinks');
  if (actions) {
    actions.innerHTML = `
      <a href="https://www.google.com/search?q=${encodeURIComponent(ic.code + ' datasheet pdf')}" target="_blank" rel="noopener noreferrer" class="flex-1 bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5">
        <i data-lucide="file-text" class="w-4 h-4"></i> Tìm Datasheet PDF
      </a>
      <button type="button" onclick="closePinoutModal(); phQuickAddIcToWarehouse('${ic.id}')" class="px-3 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 py-2 rounded-xl text-xs font-medium">
        + Thêm vào Kho IC
      </button>
    `;
  }
  document.getElementById('pinoutModal')?.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function phQuickAddIcToWarehouse(icId) {
  const bp = phGetBlueprint(phActiveProjectId);
  if (!bp) return;
  const bomItem = (bp.bomItems || []).find(b => b.icId === icId);
  if (bomItem) {
    phAddBomItemToWarehouse(bomItem.id);
    return;
  }
  const ic = (bp.icProfiles || []).find(x => x.id === icId);
  if (!ic) return;
  const st = phGetProjectState(bp.id);
  const newPart = phCreatePartObjectFromBom({
    name: ic.code, matchCodes: [ic.code], pkg: ic.pkg, qtyNeeded: 1, module: ic.module, note: ic.powerPins
  }, st);
  parts.unshift(newPart);
  if (typeof saveData === 'function') saveData();
  if (typeof renderParts === 'function') renderParts();
  renderProjectsWorkspace();
}

// ---------- SAP-1 Interactive Controls Panel ----------
function phRenderSap1Controls(ctrl, q) {
  const activeProg = ctrl.progRunModes.find(m => m.mode === phSap1SimMode) || ctrl.progRunModes[0];
  const aluKey = `${phSap1AluSel.op1}${phSap1AluSel.op0}`;
  const aluRow = ctrl.aluDecoderTruth.find(r => `${r.op1}${r.op0}` === aluKey) || ctrl.aluDecoderTruth[0];
  const logicOpLabel = ['AND (I0)', 'OR (I1)', 'XOR (I2)', 'NOT A (I3)'][phSap1AluSel.s1 * 2 + phSap1AluSel.s0];

  return `
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <!-- PROG / RUN Interactive Simulator -->
        <div class="bg-slate-950/80 border border-sky-500/30 rounded-xl p-3.5 flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-xs text-sky-300">1. Công tắc gạt PROG / RUN (Pin 1 của 74LS157 / 257)</span>
            <div class="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
              <button type="button" onclick="phSap1SimMode='PROG'; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-md text-xs font-bold ${phSap1SimMode === 'PROG' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'}">PROG = 0</button>
              <button type="button" onclick="phSap1SimMode='RUN'; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-md text-xs font-bold ${phSap1SimMode === 'RUN' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'}">RUN = 1</button>
            </div>
          </div>
          <div class="text-xs text-slate-200 space-y-1.5 bg-slate-900/90 rounded-lg p-2.5 border border-slate-800">
            <div><b class="text-amber-300">Pin 1 (A/~B):</b> ${phEsc(activeProg.pin1Value)} → Chọn <b class="text-white">${phEsc(activeProg.channel)}</b></div>
            <div><b>Địa chỉ MAR:</b> ${phEsc(activeProg.marDesc)}</div>
            <div><b>Dữ liệu 6264:</b> ${phEsc(activeProg.ramDataDesc)}</div>
            <div><b>Xung ghi ~WE:</b> ${phEsc(activeProg.writePulseDesc)}</div>
            <div class="text-emerald-300 pt-1 border-t border-slate-800">💡 ${phEsc(activeProg.safetyTip)}</div>
          </div>
        </div>

        <!-- Interactive ALU Switchboard -->
        <div class="bg-slate-950/80 border border-violet-500/30 rounded-xl p-3.5 flex flex-col gap-2.5">
          <span class="font-bold text-xs text-violet-300">2. Bảng gạt ALU 3 nhánh (74LS138 + SU + S1/S0 + ~SH/LD)</span>
          <div class="flex flex-wrap gap-1.5 text-xs">
            <button type="button" onclick="phSap1AluSel.op1 ^= 1; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-lg border font-mono ${phSap1AluSel.op1 ? 'bg-violet-600 text-white border-violet-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">OP1 = ${phSap1AluSel.op1}</button>
            <button type="button" onclick="phSap1AluSel.op0 ^= 1; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-lg border font-mono ${phSap1AluSel.op0 ? 'bg-violet-600 text-white border-violet-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">OP0 = ${phSap1AluSel.op0}</button>
            <button type="button" onclick="phSap1AluSel.su ^= 1; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-lg border font-mono ${phSap1AluSel.su ? 'bg-rose-600 text-white border-rose-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">SU = ${phSap1AluSel.su} (${phSap1AluSel.su ? 'Trừ' : 'Cộng'})</button>
            <button type="button" onclick="phSap1AluSel.s1 ^= 1; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-lg border font-mono ${phSap1AluSel.s1 ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">S1 = ${phSap1AluSel.s1}</button>
            <button type="button" onclick="phSap1AluSel.s0 ^= 1; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-lg border font-mono ${phSap1AluSel.s0 ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">S0 = ${phSap1AluSel.s0}</button>
            <button type="button" onclick="phSap1AluSel.shld ^= 1; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-lg border font-mono ${phSap1AluSel.shld ? 'bg-amber-600 text-white border-amber-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">~SH/LD = ${phSap1AluSel.shld} (${phSap1AluSel.shld ? 'Shift' : 'Load'})</button>
          </div>
          <div class="text-xs bg-slate-900/90 rounded-lg p-2.5 border border-slate-800 space-y-1">
            <div><b>74LS138 xuất 0 tại:</b> <span class="font-mono text-emerald-300">${phEsc(aluRow.yPin)} → ${phEsc(aluRow.signal)}</span></div>
            <div><b>Nhánh đang mở ra ALU_OUT:</b> <span class="text-white font-semibold">${phEsc(aluRow.branch)}</span></div>
            <div class="text-sky-300"><b>Chi tiết nhánh chọn:</b> ${aluKey === '00' ? (phSap1AluSel.su ? 'Phép Trừ A - B = A + ~B + 1 (cờ C4 = Borrow đảo)' : 'Phép Cộng A + B (cờ C4 = Carry)') : aluKey === '01' ? `Phép Logic đang chọn: ${logicOpLabel}` : aluKey === '10' ? (phSap1AluSel.shld ? 'Dịch nối tiếp 1 bit mỗi xung CLK↑ (chập J=~K, Pin 12 QD→con 2)' : 'Nạp song song A0–A7 vào 74LS195 ở CLK↑') : 'Cả 3 van 74LS245 đang Hi-Z (cô lập hoàn toàn ALU)'}</div>
            <div class="text-[11px] text-slate-400">Test chuẩn: ${phEsc(aluRow.testVec)}</div>
          </div>
        </div>
      </div>

      <!-- Physical DIP Switches & Buttons -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        ${ctrl.physicalControls.filter(c => !q || `${c.name} ${c.module} ${c.wiring} ${c.behavior}`.toLowerCase().includes(q)).map(c => `
          <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-3 text-xs">
            <div class="font-bold text-amber-300 mb-1">${phEsc(c.name)}</div>
            <div class="text-[11px] text-sky-300 mb-1">${phEsc(c.module)}</div>
            <div class="text-slate-300 leading-relaxed mb-1"><b>Đấu nối:</b> ${phEsc(c.wiring)}</div>
            <div class="text-slate-400 leading-relaxed"><b>Tác dụng:</b> ${phEsc(c.behavior)}</div>
          </div>
        `).join('')}
      </div>

      <!-- Control Signal Polarity Dictionary -->
      <div class="ph-table-wrap bg-slate-950/75 border border-slate-800 rounded-xl" tabindex="0" role="region" aria-label="Bảng cực tính tín hiệu điều khiển SAP-1">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-slate-900 text-slate-400 border-b border-slate-800">
              <th class="py-2 px-3">Tín hiệu</th>
              <th class="py-2 px-2">Tích cực</th>
              <th class="py-2 px-2">Điều khiển IC</th>
              <th class="py-2 px-3">Chức năng</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-800/70">
            ${ctrl.controlSignals.filter(s => !q || `${s.sig} ${s.active} ${s.owner} ${s.desc}`.toLowerCase().includes(q)).map(s => `
              <tr>
                <th class="py-1.5 px-3 font-mono font-bold text-sky-300">${phEsc(s.sig)}</th>
                <td class="py-1.5 px-2 font-mono ${s.active.includes('LOW') ? 'text-amber-300' : 'text-emerald-300'}" data-label="Tích cực">${phEsc(s.active)}</td>
                <td class="py-1.5 px-2 text-slate-300" data-label="IC">${phEsc(s.owner)}</td>
                <td class="py-1.5 px-3 text-slate-400" data-label="Chức năng">${phEsc(s.desc)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ---------- Analog Computer Interactive Controls Panel ----------
function phRenderAnalogControls(ctrl, q) {
  const activeMode = ctrl.integratorModes.find(m => m.mode === phAnalogIntMode) || ctrl.integratorModes[1];
  const capSpecs = {
    '10nF': 'Tụ Film 10nF (103) + R = 10kΩ → τ = 0.1 ms (f₀ ≈ 1.59 kHz) — Chạy nhanh ×10 cho Oscilloscope.',
    '100nF': 'Tụ Film 100nF (104) + R = 10kΩ → τ = 1 ms (f₀ ≈ 159 Hz) — Tần số VÀNG chuẩn toàn hệ thống!',
    '1uF': 'Tụ Film 1µF (105) + R = 10kΩ → τ = 10 ms (f₀ ≈ 15.9 Hz / chạy chậm ~1Hz) — Nhìn trực tiếp LED 2 màu & đồng hồ kim.'
  };

  return `
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <!-- Integrator Mode Switchboard -->
        <div class="bg-slate-950/80 border border-violet-500/30 rounded-xl p-3.5 flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="font-bold text-xs text-violet-300">1. Chế độ Bộ Tích phân DG412DJ (IC / OP / HOLD)</span>
            <div class="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
              ${['IC', 'OP', 'HOLD'].map(m => `
                <button type="button" onclick="phAnalogIntMode='${m}'; phRefreshControlsOnly();" class="px-2.5 py-1 rounded-md text-xs font-bold ${phAnalogIntMode === m ? 'bg-violet-500 text-white' : 'text-slate-400 hover:text-white'}">${m}</button>
              `).join('')}
            </div>
          </div>
          <div class="text-xs text-slate-200 space-y-1.5 bg-slate-900/90 rounded-lg p-2.5 border border-slate-800">
            <div class="font-bold text-white">${phEsc(activeMode.label)}</div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1 font-mono text-[11px]">
              <div class="p-1.5 rounded bg-slate-950 border border-slate-800">SW_OP: <span class="text-sky-300">${phEsc(activeMode.swOp)}</span></div>
              <div class="p-1.5 rounded bg-slate-950 border border-slate-800">SW_IC1: <span class="text-amber-300">${phEsc(activeMode.swIc1)}</span></div>
              <div class="p-1.5 rounded bg-slate-950 border border-slate-800">SW_IC2: <span class="text-amber-300">${phEsc(activeMode.swIc2)}</span></div>
            </div>
            <div class="pt-1">${phEsc(activeMode.behavior)}</div>
            <div class="text-emerald-300 pt-1 border-t border-slate-800">💡 ${phEsc(activeMode.tip)}</div>
          </div>
        </div>

        <!-- Time Scaling Capacitor Selector -->
        <div class="bg-slate-950/80 border border-sky-500/30 rounded-xl p-3.5 flex flex-col gap-2.5">
          <span class="font-bold text-xs text-sky-300">2. Chọn tụ Time-Scaling tích phân (Cấm tụ hóa / MLCC!)</span>
          <div class="flex gap-2">
            ${['10nF', '100nF', '1uF'].map(c => `
              <button type="button" onclick="phAnalogCapMode='${c}'; phRefreshControlsOnly();" class="flex-1 py-1.5 rounded-lg border text-xs font-mono font-bold ${phAnalogCapMode === c ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">${c === '1uF' ? '1µF (105)' : c === '100nF' ? '100nF (104)' : '10nF (103)'}</button>
            `).join('')}
          </div>
          <div class="text-xs bg-slate-900/90 rounded-lg p-3 border border-slate-800 text-slate-200 leading-relaxed">
            ${phEsc(capSpecs[phAnalogCapMode])}
          </div>
          <div class="text-[11px] text-amber-300">Mẹo: Dùng DMM của ZOYI ZT-703S đo 12 tụ Film 100nF, chọn 6 tụ sai lệch &lt; 1% gắn cho 6 kênh tích phân.</div>
        </div>
      </div>

      <!-- Bench Equipment Presets -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        ${ctrl.equipmentPresets.filter(e => !q || `${e.device} ${e.preset} ${e.detail}`.toLowerCase().includes(q)).map(e => `
          <div class="bg-slate-950/75 border border-emerald-500/25 rounded-xl p-3 text-xs">
            <div class="font-bold text-emerald-300 mb-1">${phEsc(e.device)}</div>
            <div class="font-mono text-[11px] text-white bg-slate-900 rounded p-2 border border-slate-800 mb-1.5">${phEsc(e.preset)}</div>
            <div class="text-slate-400 leading-relaxed">${phEsc(e.detail)}</div>
          </div>
        `).join('')}
      </div>

      <!-- Physical Pots & Buttons -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        ${ctrl.physicalControls.filter(c => !q || `${c.name} ${c.role} ${c.detail}`.toLowerCase().includes(q)).map(c => `
          <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-3 text-xs">
            <div class="font-bold text-amber-300 mb-1">${phEsc(c.name)}</div>
            <div class="text-sky-300 text-[11px] mb-1">${phEsc(c.role)}</div>
            <div class="text-slate-300 leading-relaxed">${phEsc(c.detail)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// ================= LIVE SYNC HOOK WITH KHO IC =================
function refreshProjectsHubIfOpen() {
  if (_phRefreshing) return;
  const view = document.getElementById('projectsAppView');
  if (!view || view.classList.contains('hidden')) return;
  _phRefreshing = true;
  try {
    renderProjectsWorkspace();
  } finally {
    _phRefreshing = false;
  }
}
