// =========================================================================
// MODULE: SMART BEDLIGHT & FFT PRO (3 CHẾ ĐỘ: DIRECT ESP32 / GATEWAY / FIREBASE 24/7)
// =========================================================================

const BL_ACTIONS = [
  [1, '1. Bật/Tắt Đèn'], [2, '2. Bật/Tắt Quạt'], [3, '3. Đèn Ngủ/Max'],
  [4, '4. Giảm sáng (-)'], [5, '5. Tăng sáng (+)'], [6, '6. Đèn Tối đa 100%'],
  [7, '7. Tắt tất cả'], [8, '8. Mở GIF'], [9, '9. Tháo/Đọc SD'],
  [10, '10. FFT Bật/Tắt'], [11, '11. Bật/Tắt Tự động FFT'], [12, '12. FFT Tăng sáng'],
  [13, '13. FFT Giảm sáng'], [14, '14. FFT Tăng tốc'], [15, '15. FFT Giảm tốc'],
  [16, '16. FFT Chủ đề <'], [17, '17. FFT Chủ đề >'], [18, '18. Chủ đề 0: F1'],
  [19, '19. Chủ đề 1: Lửa'], [20, '20. Chủ đề 2: Mưa'], [21, '21. Chủ đề 3: Sóng'],
  [22, '22. Chủ đề 4: Nyan'], [23, '23. Chủ đề 5: Bánh kem'], [24, '24. Bật Quạt ON'],
  [25, '25. FFT Ngủ/Max'], [26, '26. Bật/Tắt Tự động Đèn'],
  [27, '27. Màn hình < Trái'], [28, '28. Màn hình Phải >'],
  [29, '29. Chủ đề 6: Sao băng'], [30, '30. Chủ đề 7: Phòng ngủ'],
  [31, '31. Bảng Trạng thái'],
  [32, '32. Thủ công tạm Đèn/Quạt'], [33, '33. Thủ công tạm LED FFT']
];

let blCurrentApp = sessionStorage.getItem('ee_active_workspace_app') || 'inventory';
let blSubTab = 0; // 0: Điều khiển, 1: Nhật ký & Ngủ, 2: Thời tiết, 3: Cài đặt & Thiết bị
let blSettingsTab = 'lamp'; // lamp | auto | fft | lcd | ir | sd | system
let blLogSubView = 'env'; // env | sleep
let blCachedIrData = null;
let blDomBuilt = false;
let blCfgInit = false;
let blLastIrVer = '';
let blCachedLogs = [];
let blCachedSessions = [];
let blLogBaseRows = [];
let blLogActiveRows = [];
let blLogZoomRange = null;
let blLogDragState = null;
let blDailyLogsCache = {};
let blDailyLogsDates = [];
let blDailyLoading = false;
let blLogVisible = { roomT: true, outT: true, roomH: true, outH: false, rain: true, thresh: true, dist: true, lamp: true, moveEng: false, lux: true };
let blLogHoverIdx = -1;
let blLogChartGroup = (() => {
  try {
    const g = localStorage.getItem('ee_bl_log_chart_group');
    if (g === 'all' || g === 'climate' || g === 'light_radar') return g;
  } catch (e) {}
  return 'all';
})();
let blLogSmooth = (() => {
  try {
    return localStorage.getItem('ee_bl_log_smooth') !== '0';
  } catch (e) {}
  return true;
})();
let blSleepFilter = 'ALL';
let blHourlyMetric = 'temp';
let blLastThresholds = { fanTempOn: 28.5, fanCo2On: 1000, maxDist: 250, sleepMinDist: 0, sleepMaxDist: 0 };
let blLastStatus = null;
let blSse = null;
let blPollTimer = null;
let blLogsTimer = null;
let blWsReconnectTimer = null;
let blHeaderTimer = null;
let blSlideAt = 0;
let blSlideTailTimer = null;
let blWxLoaded = false;
let blLastHealthAt = 0;
let blCfgHoldUntilMs = 0;
let blLcdWxViewIdx = -1;
const blSliderHoldUntil = { lamp: 0, fft_br: 0, fft_spd: 0 };

const BL_PHONE_WX_INTERVAL_MS = 60000;
const BL_DEFAULT_HOME_LOC = { lat: '10.7769', lon: '106.7009', name: 'TP.HCM' };
let blHomeLoc = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('ee_bedlight_home_loc') || 'null');
    if (saved && saved.lat && saved.lon) return Object.assign({}, BL_DEFAULT_HOME_LOC, saved);
  } catch (e) {}
  return Object.assign({}, BL_DEFAULT_HOME_LOC);
})();
let blHomeLocOverrideUntilMs = 0;
let blHomeWxLastAt = 0;
let blPhoneWxTimer = null;
let blPhoneWxBusy = false;
let blPhoneLastCoords = null; // { lat, lon, accuracy, name, updatedAt }
let blGeoNameCache = {};

const BL_MAX_FAV_LOCS = 8;
const BL_FAV_STORAGE_KEY = 'ee_bedlight_fav_locs';
let blFavLocs = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(BL_FAV_STORAGE_KEY) || 'null');
    if (s && Array.isArray(s.items)) return s.items;
    if (Array.isArray(s)) return s;
  } catch (e) {}
  return [];
})();
let blFavUpdatedAt = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(BL_FAV_STORAGE_KEY) || 'null');
    return Number(s?.updatedAt || 0);
  } catch (e) {}
  return 0;
})();
let blFavLoadedRemote = false;
let blFavWeatherCache = {}; // id -> { weather, fetchedAt }
let blFavExpandedIds = {};
let blGeoSearchResults = [];

function blIsHostedRemote() {
  return (
    window.location.protocol === 'https:' &&
    (window.location.hostname.endsWith('.github.io') ||
     window.location.hostname.endsWith('.netlify.app') ||
     window.location.hostname.endsWith('.vercel.app') ||
     window.location.hostname.endsWith('.pages.dev'))
  );
}

function getBedlightTransportMode() {
  if (
    window.location.protocol === 'http:' &&
    window.location.hostname &&
    (!window.location.port || window.location.port === '80') &&
    !window.location.hostname.match(/^(localhost|127\.0\.0\.1)$/i)
  ) {
    return 'direct';
  }
  return 'firebase';
}

function blGetFirebaseBase() {
  const defaultBase = 'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/bedlight';
  const raw = (typeof cloudUrl !== 'undefined' && cloudUrl)
    ? cloudUrl
    : (typeof DEFAULT_CLOUD_URL !== 'undefined' ? DEFAULT_CLOUD_URL : '');
  try {
    if (raw && raw.includes('firebase')) {
      return new URL(raw).origin + '/ee_lab_v2/bedlight';
    }
  } catch (e) {}
  return defaultBase;
}

function getBedlightApiBase() {
  if (getBedlightTransportMode() === 'direct') {
    return window.location.origin;
  }
  return 'http://' + getBedlightFallbackHost();
}

function getBedlightFallbackHost() {
  return (localStorage.getItem('ee_bedlight_last_ip') || localStorage.getItem('ee_bedlight_host') || 'esp32-s3-bedlight.local').trim();
}

function blGetDeviceToken() {
  if (typeof getDeviceApiToken === 'function') return getDeviceApiToken();
  try { return (localStorage.getItem('ee_bedlight_device_token') || '').trim(); } catch (e) { return ''; }
}

function blSetDeviceToken(tok) {
  if (typeof setDeviceApiToken === 'function') return setDeviceApiToken(tok);
  try {
    const clean = String(tok || '').trim();
    if (clean) localStorage.setItem('ee_bedlight_device_token', clean);
    else localStorage.removeItem('ee_bedlight_device_token');
  } catch (e) {}
}

function blAuthHeaders(extra = {}) {
  const h = Object.assign({}, extra || {});
  const tok = blGetDeviceToken();
  if (tok) h['X-Device-Token'] = tok;
  return h;
}

async function blFetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, Object.assign({}, options, { signal: ctrl.signal }));
  } finally {
    clearTimeout(tid);
  }
}

async function blRefreshTunnelFast() {
  return blGetFirebaseBase();
}

function blEl(id) {
  return document.getElementById(id);
}

function blFmtUptime(s) {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (d ? d + 'n ' : '') + h + 'g ' + m + 'p ' + (s % 60) + 's';
}

function blSetSliderFill(el, val) {
  if (!el || !el.style || typeof el.style.setProperty !== 'function') return;
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const v = Number(val);
  const pct = Math.max(0, Math.min(100, ((v - min) * 100) / Math.max(1, max - min)));
  el.style.setProperty('--pct', pct.toFixed(1) + '%');
}

function blCloseDropdowns(exceptEl = null) {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  document.querySelectorAll('details.bl-dropdown[open]').forEach((d) => {
    if (d !== exceptEl) d.open = false;
  });
}

function blBindDropdownDismissOnce() {
  if (typeof document === 'undefined' || !document.addEventListener) return;
  if (typeof window !== 'undefined' && window._blDropDismissBound) return;
  if (typeof window !== 'undefined') window._blDropDismissBound = true;
  document.addEventListener('click', (e) => {
    const inside = e.target && e.target.closest ? e.target.closest('details.bl-dropdown') : null;
    blCloseDropdowns(inside);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') blCloseDropdowns(null);
  });
}

function blSetLampPreset(preset) {
  let targetVal = 0;
  if (preset === 'night') {
    const cfgNight = blLastStatus && blLastStatus.settings && blLastStatus.settings.nightBr !== undefined
      ? Number(blLastStatus.settings.nightBr)
      : Number(blEl('blCNightBr')?.value || 25);
    targetVal = Math.max(1, Math.min(255, Number.isFinite(cfgNight) ? cfgNight : 25));
  } else {
    targetVal = Math.max(0, Math.min(255, Number(preset) || 0));
  }
  blSliderHoldUntil.lamp = Date.now() + 2000;
  const sl = blEl('blLampSlider');
  if (sl) {
    sl.value = targetVal;
    blSetSliderFill(sl, targetVal);
  }
  if (blEl('blLampPct')) blEl('blLampPct').textContent = Math.round(targetVal * 100 / 255) + '%';
  return blCtrl({ lamp: targetVal });
}

function blShowSettingsSection(sec) {
  const valid = ['lamp', 'auto', 'fft', 'lcd', 'ir', 'sd', 'system'];
  const next = valid.includes(sec) ? sec : 'lamp';
  blSettingsTab = next;
  valid.forEach((k) => {
    const pane = blEl('blSetPane_' + k);
    const nav = blEl('blSetNav_' + k);
    const act = k === next;
    if (pane) pane.classList.toggle('hidden', !act);
    if (nav) {
      nav.setAttribute('aria-current', act ? 'page' : 'false');
      nav.className = `bl-nav-item shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-left ${act ? 'bl-nav-active' : ''}`;
    }
  });
  if (next !== 'auto' && typeof blLuxLivePreviewOn !== 'undefined' && blLuxLivePreviewOn && typeof blToggleLuxLivePreview === 'function') {
    blToggleLuxLivePreview(false);
  }
  if (next === 'auto' && typeof blLoadLuxCustomPresets === 'function') blLoadLuxCustomPresets();
  if (next === 'ir' && typeof blLoadIrList === 'function') blLoadIrList();
  if (next === 'sd' && typeof blLoadGifs === 'function') blLoadGifs();
  if (next === 'system') {
    if (typeof blLoadOtaTargets === 'function') blLoadOtaTargets();
    if (typeof blLoadHealth === 'function') blLoadHealth();
  }
}

function blOpenSettingsSection(sec) {
  const valid = ['lamp', 'auto', 'fft', 'lcd', 'ir', 'sd', 'system'];
  if (valid.includes(sec)) blSettingsTab = sec;
  blShowTab(3);
}

function buildBedlightUI() {
  if (blDomBuilt) return;
  const host = blEl('bedlightAppView');
  if (!host) return;
  blBindDropdownDismissOnce();

  const slotOptions = BL_ACTIONS.map(a => `<option value="${a[0]}">${a[1]}</option>`).join('');
  const slotSelectsHtml = [0, 1, 2, 3, 4].map(i =>
    `<div class="bl-inset p-2.5">
      <label for="blSlot${i}" class="block text-[11px] text-slate-400 mb-1">Ô nút ${i + 1}</label>
      <select id="blSlot${i}" class="w-full bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none">${slotOptions}</select>
    </div>`
  ).join('');

  const themesMeta = [
    [0, 'F1', 'flag'],
    [1, 'Lửa', 'flame'],
    [2, 'Mưa', 'cloud-rain'],
    [3, 'Sóng', 'waves'],
    [4, 'Nyan', 'cat'],
    [5, 'Bánh kem', 'cake'],
    [6, 'Sao băng', 'star'],
    [7, 'Phòng', 'home']
  ];
  const themeBtnsHtml = themesMeta.map(([id, lbl, ico]) =>
    `<button type="button" onclick="blCtrl({fft_theme:${id}})" class="bl-theme-tile px-2 py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-medium">
      <i data-lucide="${ico}" class="w-3.5 h-3.5"></i>
      <span class="truncate max-w-full">${lbl}</span>
    </button>`
  ).join('');

  const logSpans = [
    [60, '1g'], [180, '3g'], [360, '6g'], [720, '12g'],
    [1440, '24g'], [4320, '3n'], [10080, '7n'], [0, 'Tất cả']
  ];
  const logSpanPillsHtml = logSpans.map(([val, lbl]) =>
    `<button type="button" data-span="${val}" onclick="blSetLogSpan(${val})" class="bl-span-pill px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${val === 1440 ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'}">${lbl}</button>`
  ).join('');

  const navItem = (id, ico, lbl) =>
    `<button type="button" id="blSetNav_${id}" onclick="blShowSettingsSection('${id}')" aria-current="${id === 'lamp' ? 'page' : 'false'}" class="bl-nav-item shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-left ${id === 'lamp' ? 'bl-nav-active' : ''}">
      <i data-lucide="${ico}" class="w-3.5 h-3.5 shrink-0"></i>
      <span>${lbl}</span>
    </button>`;

  host.innerHTML = `
    <div class="flex flex-col gap-3.5">
      <!-- 1-ROW COMPACT NAVIGATION & CONNECTION HEADER -->
      <div class="bl-card px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div role="tablist" aria-label="Điều khiển Smart Bedlight & FFT" class="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button type="button" role="tab" aria-selected="true" onclick="blShowTab(0)" id="blTabBtn_0" class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-sm">
            <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i><span>Điều khiển</span>
          </button>
          <button type="button" role="tab" aria-selected="false" onclick="blShowTab(1)" id="blTabBtn_1" class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition bg-transparent text-slate-400 border-transparent hover:text-white hover:bg-slate-800/60">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i><span>Nhật ký &amp; Ngủ</span>
          </button>
          <button type="button" role="tab" aria-selected="false" onclick="blShowTab(2)" id="blTabBtn_2" class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition bg-transparent text-slate-400 border-transparent hover:text-white hover:bg-slate-800/60">
            <i data-lucide="cloud-sun" class="w-3.5 h-3.5"></i><span>Thời tiết</span>
          </button>
          <button type="button" role="tab" aria-selected="false" onclick="blShowTab(3)" id="blTabBtn_3" class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition bg-transparent text-slate-400 border-transparent hover:text-white hover:bg-slate-800/60">
            <i data-lucide="settings-2" class="w-3.5 h-3.5"></i><span>Cài đặt &amp; Thiết bị</span>
          </button>
        </div>

        <div class="flex items-center gap-2 ml-auto shrink-0">
          <span id="blTopMeta" class="hidden xl:inline text-[11px] text-slate-400 font-mono">Đang kết nối...</span>
          <span id="blConnBadge" class="text-[11px] px-2.5 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-slate-300 font-medium">Đang kết nối...</span>
          <button type="button" onclick="openSettingsModal('server')" title="Cấu hình Server, IP & Device Token" class="px-2.5 py-1 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs flex items-center gap-1.5 transition">
            <i data-lucide="server" class="w-3.5 h-3.5 text-cyan-400"></i>
            <span class="hidden sm:inline">Server &amp; IP</span>
          </button>
        </div>
      </div>

      <!-- OFFLINE / ERROR BANNER -->
      <div id="blOfflineBanner" class="hidden bg-rose-950/40 border border-rose-500/40 rounded-2xl p-3 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <b class="text-rose-300">Chưa kết nối được ESP32 Bedlight.</b>
          <span id="blOfflineReason" class="text-rose-200/80 ml-1">Kiểm tra nguồn / WiFi của ESP32 hoặc mở trực tiếp LAN.</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" onclick="blManualReconnect()" class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium">Thử lại</button>
          <a id="blLanFallbackLink" href="http://esp32-s3-bedlight.local" target="_blank" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700">Mở trực tiếp LAN</a>
        </div>
      </div>

      <!-- ==================== TAB 0: ĐIỀU KHIỂN (BENTO 3 TẦNG) ==================== -->
      <div id="blPane_0" role="tabpanel" aria-labelledby="blTabBtn_0" class="flex flex-col gap-3.5">
        <!-- TẦNG 1: KỊCH BẢN + HẸN GIỜ | MÔI TRƯỜNG PHÒNG -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
          <!-- Kịch bản & Hẹn giờ ngủ -->
          <div class="xl:col-span-5 bl-card relative z-20 p-3.5 flex flex-col justify-between gap-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <i data-lucide="wand-2" class="w-3.5 h-3.5 text-cyan-400"></i> Kịch bản nhanh
              </span>
              <details id="blSleepDrop" class="bl-dropdown">
                <summary id="blSleepMeta" class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-slate-300 hover:border-slate-500 transition select-none">
                  Hẹn giờ: Tắt
                </summary>
                <div class="bl-dropdown-menu flex flex-col gap-1 text-xs">
                  <div class="px-2 py-1 text-[10px] text-slate-400 border-b border-slate-800">Tự mờ dần 60s cuối</div>
                  <button type="button" onclick="blSetSleep(15);blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex justify-between"><span>15 phút</span><span class="text-slate-500">Nhanh</span></button>
                  <button type="button" onclick="blSetSleep(30);blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex justify-between"><span>30 phút</span><span class="text-slate-500">Vừa</span></button>
                  <button type="button" onclick="blSetSleep(45);blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex justify-between"><span>45 phút</span><span class="text-slate-500">Ngủ sâu</span></button>
                  <button type="button" onclick="blSetSleep(60);blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex justify-between"><span>60 phút</span><span class="text-slate-500">1 giờ</span></button>
                  <button type="button" onclick="blSetSleep(0);blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-950/60 text-rose-300 border-t border-slate-800 mt-0.5">Hủy hẹn giờ</button>
                </div>
              </details>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button type="button" onclick="blScene('work')" class="bl-tile px-2.5 py-2.5 flex flex-col items-center gap-1 text-xs font-medium text-slate-200 hover:border-cyan-500/40 hover:text-cyan-200">
                <i data-lucide="book-open" class="w-4 h-4 text-cyan-400"></i>
                <span>Học tập</span>
              </button>
              <button type="button" onclick="blScene('chill')" class="bl-tile px-2.5 py-2.5 flex flex-col items-center gap-1 text-xs font-medium text-slate-200 hover:border-emerald-500/40 hover:text-emerald-200">
                <i data-lucide="music" class="w-4 h-4 text-emerald-400"></i>
                <span>Thư giãn</span>
              </button>
              <button type="button" onclick="blScene('sleep')" class="bl-tile px-2.5 py-2.5 flex flex-col items-center gap-1 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-200">
                <i data-lucide="moon" class="w-4 h-4 text-amber-400"></i>
                <span>Đi ngủ</span>
              </button>
              <button type="button" onclick="blScene('off')" class="bl-tile px-2.5 py-2.5 flex flex-col items-center gap-1 text-xs font-medium text-slate-200 hover:border-rose-500/40 hover:text-rose-200">
                <i data-lucide="power" class="w-4 h-4 text-rose-400"></i>
                <span>Tắt phòng</span>
              </button>
            </div>
          </div>

          <!-- Môi trường Phòng ngủ -->
          <div class="xl:col-span-7 bl-card p-3.5 flex flex-col justify-between gap-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <i data-lucide="thermometer-sun" class="w-3.5 h-3.5 text-amber-400"></i> Môi trường Phòng
              </span>
              <div class="flex items-center gap-1.5 flex-wrap">
                <span id="blFanAutoLbl" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-slate-800 text-slate-300">Auto Quạt: --</span>
                <span id="blRoomBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-slate-800 text-slate-400">CHỜ DỮ LIỆU</span>
              </div>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div class="bl-inset px-3 py-2 flex flex-col">
                <span class="text-[11px] text-slate-400 flex items-center gap-1"><i data-lucide="thermometer" class="w-3 h-3 text-amber-400"></i> Nhiệt độ</span>
                <b id="blRoomTemp" class="text-lg font-bold text-amber-300 tabular-nums mt-0.5">--</b>
              </div>
              <div class="bl-inset px-3 py-2 flex flex-col">
                <span class="text-[11px] text-slate-400 flex items-center gap-1"><i data-lucide="droplets" class="w-3 h-3 text-sky-400"></i> Độ ẩm</span>
                <b id="blRoomHum" class="text-lg font-bold text-sky-300 tabular-nums mt-0.5">--</b>
              </div>
              <div class="bl-inset px-3 py-2 flex flex-col">
                <span class="text-[11px] text-slate-400 flex items-center gap-1"><i data-lucide="wind" class="w-3 h-3 text-purple-400"></i> CO₂</span>
                <b id="blRoomCo2" class="text-lg font-bold text-white tabular-nums mt-0.5">--</b>
              </div>
              <div class="bl-inset px-3 py-2 flex flex-col">
                <span class="text-[11px] text-slate-400 flex items-center gap-1"><i data-lucide="sun" class="w-3 h-3 text-yellow-300"></i> Ánh sáng</span>
                <b id="blRoomLux" class="text-lg font-bold text-yellow-300 tabular-nums mt-0.5">--</b>
                <div id="blRoomLuxSub" class="text-[10px] text-slate-500 truncate">--</div>
              </div>
            </div>
            <!-- Chỉ hiện khi có cảm biến I2C lỗi / cảnh báo -->
            <div id="blRoomSensorAlertBar" class="hidden flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-[11px]">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-amber-300 font-semibold">Cảnh báo I2C:</span>
                <div id="blRoomSensorAlertChips" class="flex flex-wrap gap-1"></div>
              </div>
              <button type="button" onclick="blOpenSettingsSection('system')" class="text-cyan-300 hover:text-cyan-200 underline underline-offset-2 shrink-0">Xem chẩn đoán</button>
            </div>
          </div>
        </div>

        <!-- TẦNG 2: 2 CARD ĐIỀU KHIỂN LỚN 50/50 -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <!-- CARD TRÁI: ĐÈN NGỦ, QUẠT & RADAR -->
          <div id="blLampCard" class="bl-card p-4 flex flex-col gap-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="text-sm font-bold text-white">Đèn ngủ &amp; Quạt</span>
                <span id="blRadarBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400">--</span>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button id="blBedTempManBtn" type="button" role="switch" aria-checked="false" onclick="blCtrl({action:32})" title="Giữ nguyên trạng thái Đèn/Quạt hiện tại, bỏ qua Radar ngắn & Auto (tự tắt nếu rời phòng >= 1 giờ)" class="bl-toggle-pill bl-toggle-pill-amber">
                  <span class="bl-toggle-pill-track"><span class="bl-toggle-pill-knob"></span></span>
                  <span>Thủ công tạm</span>
                </button>
                <button id="blAutoModeBtn" type="button" role="switch" aria-checked="true" onclick="blCtrl({action:26})" class="bl-toggle-pill">
                  <span class="bl-toggle-pill-track"><span class="bl-toggle-pill-knob"></span></span>
                  <span>Auto Đèn</span>
                </button>
              </div>
            </div>

            <!-- 2 Tile Công tắc thiết bị -->
            <div class="grid grid-cols-2 gap-2.5">
              <button id="blLampToggleTile" type="button" onclick="blCtrl({action:1})" class="bl-tile p-3 flex items-center justify-between text-left">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="w-9 h-9 rounded-xl bg-slate-800/90 border border-slate-700/70 flex items-center justify-center shrink-0">
                    <i data-lucide="lamp-desk" class="w-4 h-4 text-amber-300"></i>
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-slate-200">Đèn ngủ</div>
                    <b id="blLampVal" class="text-xs text-slate-400 tabular-nums">--</b>
                  </div>
                </div>
              </button>
              <button id="blFanToggleTile" type="button" onclick="blCtrl({action:2})" class="bl-tile p-3 flex items-center justify-between text-left">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="w-9 h-9 rounded-xl bg-slate-800/90 border border-slate-700/70 flex items-center justify-center shrink-0">
                    <i id="blFanIcon" data-lucide="fan" class="w-4 h-4 text-sky-300"></i>
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-slate-200">Quạt Senko</div>
                    <b id="blFanVal" class="text-xs text-slate-400">--</b>
                  </div>
                </div>
              </button>
            </div>

            <!-- Thanh kéo độ sáng đèn + Preset -->
            <div class="bl-inset p-3 flex flex-col gap-2">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="text-slate-300 font-medium">Độ sáng đèn</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="blSetLampPreset('night')" class="px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300">Ngủ</button>
                  <button type="button" onclick="blSetLampPreset(128)" class="px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300">50%</button>
                  <button type="button" onclick="blSetLampPreset(255)" class="px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300">100%</button>
                  <b id="blLampPct" class="text-sm font-bold text-amber-300 tabular-nums ml-1 min-w-[38px] text-right">0%</b>
                </div>
              </div>
              <input id="blLampSlider" type="range" min="0" max="255" value="0" oninput="blOnSlide('lamp', this.value)" onchange="blCommitSlide('lamp', this.value)" class="bl-range bl-range-amber">
            </div>

            <!-- Thanh khoảng cách Radar -->
            <div class="bl-inset px-3 py-2.5 flex flex-col gap-1.5">
              <div class="flex items-center justify-between text-[11px]">
                <span class="text-slate-400">Radar HLK-LD2410C</span>
                <span id="blRadarDistTxt" class="text-slate-300 font-mono">Khoảng cách: -- cm</span>
              </div>
              <div class="relative h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
                <div id="blRadarFill" class="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-200" style="width:0%"></div>
                <div id="blRadarMark" class="absolute top-0 bottom-0 w-0.5 bg-amber-400" title="Ngưỡng tối đa"></div>
              </div>
            </div>
          </div>

          <!-- CARD PHẢI: BẢNG LED MATRIX FFT 32x16 -->
          <div id="blFftCard" class="bl-card p-4 flex flex-col gap-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-sm font-bold text-white truncate">LED Matrix FFT 32×16</span>
                <span id="blFftBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 font-mono">--</span>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button id="blFftTempManBtn" type="button" role="switch" aria-checked="false" onclick="blCtrl({action:33})" title="Giữ nguyên trạng thái LED FFT hiện tại, bỏ qua Radar ngắn & Auto (tự tắt nếu rời phòng >= 1 giờ)" class="bl-toggle-pill bl-toggle-pill-amber">
                  <span class="bl-toggle-pill-track"><span class="bl-toggle-pill-knob"></span></span>
                  <span>Thủ công tạm</span>
                </button>
                <button id="blFftAutoBtn" type="button" role="switch" aria-checked="true" onclick="blCtrl({action:11})" class="bl-toggle-pill">
                  <span class="bl-toggle-pill-track"><span class="bl-toggle-pill-knob"></span></span>
                  <span>Auto FFT</span>
                </button>
              </div>
            </div>

            <!-- Nguồn FFT + Chế độ + Ngủ/Max -->
            <div class="flex items-stretch gap-2.5">
              <button id="blFftPowerTile" type="button" onclick="blCtrl({fft_power:'toggle'})" class="bl-tile flex-1 p-3 flex items-center justify-between text-left min-w-0">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="w-9 h-9 rounded-xl bg-slate-800/90 border border-slate-700/70 flex items-center justify-center shrink-0">
                    <i data-lucide="sparkles" class="w-4 h-4 text-cyan-300"></i>
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <span>Bảng LED FFT</span>
                      <span id="blFftMode" class="text-[10px] text-slate-400 font-normal truncate">--</span>
                    </div>
                    <b id="blFftTheme" class="text-xs text-cyan-300 truncate block">--</b>
                  </div>
                </div>
              </button>
              <button type="button" onclick="blCtrl({action:25})" class="bl-tile px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white shrink-0">Ngủ / Max</button>
            </div>

            <!-- Chỉ hiện khi có nhạc đang phát -->
            <div id="blFftTrackWrap" class="hidden bl-inset px-3 py-1.5 text-xs text-amber-300 flex items-center gap-2 truncate">
              <i data-lucide="disc-3" class="w-3.5 h-3.5 shrink-0 text-amber-400"></i>
              <span class="text-slate-400 shrink-0">Đang phát:</span>
              <b id="blFftTrack" class="truncate">--</b>
            </div>

            <!-- 2 Thanh kéo Độ sáng & Tốc độ -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div class="bl-inset p-3 flex flex-col gap-2">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-slate-300">Độ sáng LED</span>
                  <b id="blFftBrLbl" class="text-cyan-300 tabular-nums">180</b>
                </div>
                <input id="blFftBr" type="range" min="10" max="255" value="180" oninput="blOnSlide('fft_br', this.value)" onchange="blCommitSlide('fft_br', this.value)" class="bl-range bl-range-cyan">
              </div>
              <div class="bl-inset p-3 flex flex-col gap-2">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-slate-300">Tốc độ hiệu ứng</span>
                  <b id="blFftSpdLbl" class="text-violet-300 tabular-nums">100%</b>
                </div>
                <input id="blFftSpd" type="range" min="10" max="200" value="100" oninput="blOnSlide('fft_spd', this.value)" onchange="blCommitSlide('fft_spd', this.value)" class="bl-range bl-range-violet">
              </div>
            </div>

            <!-- 8 Chủ đề FFT -->
            <div class="grid grid-cols-4 gap-1.5" id="blThemeBtns">${themeBtnsHtml}</div>
          </div>
        </div>

        <!-- TẦNG 3: MÀN HÌNH LCD 2.8" & GIF (MẶC ĐỊNH THU GỌN) -->
        <details class="bl-details bl-card">
          <summary class="bl-summary px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-300 cursor-pointer select-none">
            <span class="flex items-center gap-2">
              <i data-lucide="monitor" class="w-3.5 h-3.5 text-cyan-400"></i>
              <span>Màn hình LCD 2.8&quot; &amp; Điều khiển GIF nhanh</span>
            </span>
            <span id="blTabMeta" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 font-mono ml-auto">Tab 0</span>
          </summary>
          <div class="px-4 pb-3.5 pt-1 border-t border-slate-800/70 flex flex-col gap-2.5">
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-[11px] text-slate-400 mr-1">Chuyển Tab LCD:</span>
              <button type="button" onclick="blScr('tab',0)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">Chính</button>
              <button type="button" onclick="blScr('tab',5)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">Thời tiết</button>
              <button type="button" onclick="blScr('tab',2)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">GIF</button>
              <button type="button" onclick="blScr('tab',3)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">FFT</button>
              <button type="button" onclick="blScr('tab',1)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">Cài đặt</button>
              <button type="button" onclick="blScr('tab',4)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">Học IR</button>
              <button type="button" onclick="blScr('tab',6)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">Giám sát</button>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-[11px] text-slate-400 mr-1">Thao tác LCD &amp; GIF:</span>
              <button type="button" onclick="blScr('wake')" class="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300">Sáng LCD</button>
              <button type="button" onclick="blScr('blank')" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300">Tắt nền LCD</button>
              <button type="button" onclick="blScr('gif_next')" class="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300">Đổi GIF</button>
              <button type="button" onclick="blScr('gif_pin')" id="blPinBtn" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">Ghim GIF</button>
              <button type="button" onclick="blScr('gif_hud')" id="blHudBtn" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200">HUD GIF</button>
            </div>
          </div>
        </details>
      </div>

      <!-- ==================== TAB 1: NHẬT KÝ & GIẤC NGỦ ==================== -->
      <div id="blPane_1" role="tabpanel" aria-labelledby="blTabBtn_1" class="hidden flex flex-col gap-3.5">
        <!-- Thanh điều hướng con & Trạng thái ngủ Live -->
        <div class="bl-card relative z-20 p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-1 bg-slate-950/80 p-1 rounded-xl border border-slate-800">
            <button type="button" id="blLogSubBtn_env" onclick="blShowLogView('env')" aria-selected="true" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">Biểu đồ Môi trường</button>
            <button type="button" id="blLogSubBtn_sleep" onclick="blShowLogView('sleep')" aria-selected="false" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition text-slate-400 hover:text-white border border-transparent">Phân tích Giấc ngủ</button>
          </div>

          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span id="blSleepStateBadge" class="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold bg-slate-800 border-slate-700 text-slate-300">ĐANG THỨC</span>
            <b id="blSleepDurTxt" class="text-white text-xs">--</b>
            <span id="blSleepLiveReason" class="text-[11px] text-slate-400 max-w-[260px] truncate">Đang chờ dữ liệu...</span>
            <button type="button" id="blSleepDismissBtn" onclick="blDismissSleep()" class="hidden px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-[11px] font-medium">Đang thức / Hủy</button>
          </div>

          <div class="flex items-center gap-1.5 text-xs">
            <button type="button" onclick="blToggleSleepSettings()" class="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center gap-1.5">
              <i data-lucide="bed-double" class="w-3.5 h-3.5 text-indigo-400"></i><span>Cài đặt Giấc ngủ</span>
            </button>
            <button type="button" onclick="blLoadLogs()" title="Tải lại nhật ký" class="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center gap-1">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
            </button>
            <details id="blCsvDrop" class="bl-dropdown">
              <summary class="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 inline-flex items-center gap-1.5 select-none">
                <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5 text-emerald-400"></i>
                <span>CSV / Xóa</span>
                <i data-lucide="chevron-down" class="w-3 h-3 text-slate-400"></i>
              </summary>
              <div class="bl-dropdown-menu flex flex-col gap-1 text-xs">
                <button type="button" onclick="blDownloadCsv();blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-cyan-300">Tải CSV Môi trường</button>
                <button type="button" onclick="blDownloadSessionsCsv();blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-emerald-300">Tải Lịch sử Giấc ngủ</button>
                <div class="border-t border-slate-800 my-0.5"></div>
                <button type="button" onclick="blClearLogs();blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-950/60 text-rose-300">Xóa log thô (/logs/sleep.csv)</button>
                <button type="button" onclick="blClearSleepSessions();blCloseDropdowns()" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-950/60 text-rose-300">Xóa LS Giấc ngủ</button>
              </div>
            </details>
          </div>
        </div>

        <!-- Ngăn kéo Cài đặt Nhận diện Giấc ngủ -->
        <div id="blSleepSettingsDrawer" class="hidden bl-card p-3.5 text-xs flex flex-col gap-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
            <span class="font-bold text-indigo-300 uppercase tracking-wide">Cài đặt Nhận diện Giấc ngủ (Vùng giường &amp; Độ nhạy)</span>
            <span id="blSleepLiveRadar" class="text-[11px] font-mono text-slate-400">Radar Live: --</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <div class="bl-inset p-2">
              <span class="text-slate-400 block mb-1">Giường Min (cm)</span>
              <input id="blCSlpMinDist" type="number" min="0" max="600" step="5" class="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white">
            </div>
            <div class="bl-inset p-2">
              <span class="text-slate-400 block mb-1">Giường Max (0=Chung)</span>
              <input id="blCSlpMaxDist" type="number" min="0" max="600" step="5" class="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white">
            </div>
            <div class="bl-inset p-2">
              <span class="text-slate-400 block mb-1">MoveEnergy Max</span>
              <input id="blCSlpMoveMax" type="number" min="1" max="100" step="1" class="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white">
            </div>
            <div class="bl-inset p-2">
              <span class="text-slate-400 block mb-1">Đèn tối đa đêm</span>
              <input id="blCSlpMaxLampBr" type="number" min="0" max="100" step="1" class="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white">
            </div>
            <div class="bl-inset p-2">
              <span class="text-slate-400 block mb-1">Tối thiểu lưu (phút)</span>
              <input id="blCSlpMinDur" type="number" min="15" max="180" step="5" class="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white">
            </div>
            <label class="bl-inset p-2 flex items-center justify-between gap-2 cursor-pointer">
              <span class="text-slate-200">Ngủ trưa tự động</span>
              <input id="blCSlpDayNap" type="checkbox" role="switch" class="bl-switch">
            </label>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" onclick="blCalibrateBedZone()" class="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-medium">Lấy theo vị trí hiện tại (±40cm)</button>
            <button type="button" onclick="blSaveSleepSettings(false)" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu Giấc ngủ</button>
            <button type="button" onclick="if(confirm('Khôi phục cài đặt nhận diện giấc ngủ mặc định?'))blSaveSleepSettings(true)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-medium">Mặc định</button>
            <span id="blSleepCfgSaveMsg" class="text-[11px] text-emerald-400 ml-1"></span>
          </div>
        </div>

        <!-- GÓC NHÌN A: BIỂU ĐỒ MÔI TRƯỜNG -->
        <div id="blLogView_env" class="bl-card p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-bold text-slate-300 uppercase tracking-wider">Diễn biến Phòng &amp; Cảm biến (/logs/sleep.csv)</span>
            <div class="flex flex-wrap items-center gap-1" id="blLogSpanPills">
              ${logSpanPillsHtml}
              <select id="blLogSpan" onchange="blDrawLogs()" class="hidden" aria-hidden="true">
                <option value="60">1g</option><option value="180">3g</option><option value="360">6g</option><option value="720">12g</option>
                <option value="1440" selected>24g</option><option value="4320">3n</option><option value="10080">7n</option><option value="0">Tất cả</option>
              </select>
            </div>
          </div>

          <div id="blLogStats" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs"></div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div id="blLogGroupPills" class="flex flex-wrap items-center gap-1">
              <button type="button" data-group="all" onclick="blSetLogChartGroup('all')" class="bl-group-pill px-2.5 py-1 rounded-full text-[11px] font-semibold border transition bg-cyan-500/20 border-cyan-400/60 text-cyan-200">Tất cả (5)</button>
              <button type="button" data-group="climate" onclick="blSetLogChartGroup('climate')" class="bl-group-pill px-2.5 py-1 rounded-full text-[11px] font-semibold border transition bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white">Khí hậu (3)</button>
              <button type="button" data-group="light_radar" onclick="blSetLogChartGroup('light_radar')" class="bl-group-pill px-2.5 py-1 rounded-full text-[11px] font-semibold border transition bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white">Ánh sáng &amp; Radar (2)</button>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-[11px]">
              <button type="button" id="blLogZoomResetBtn" onclick="blResetLogZoom()" class="hidden px-2.5 py-1 rounded-full text-[11px] font-semibold border border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 transition">Đặt lại zoom</button>
              <button type="button" id="blLogSmoothBtn" onclick="blToggleLogSmooth()" title="Làm mượt đường cong khi xem khung dài (rê chuột vẫn hiện số gốc)" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition bg-cyan-500/20 border-cyan-400/60 text-cyan-200">Đường mượt</button>
              <span class="hidden sm:inline text-[10px] text-slate-400">Kéo chuột zoom · Nhấp đúp reset</span>
            </div>
          </div>

          <div id="blChartsWrap" class="relative flex flex-col gap-2.5">
            <div id="blChartTooltip" class="hidden pointer-events-none absolute z-20 min-w-[205px] max-w-[260px] rounded-xl border border-cyan-500/40 bg-slate-950/95 px-2.5 py-2 text-[11px] leading-snug text-slate-200 shadow-xl backdrop-blur"></div>
            <div id="blChartSec_climate" class="flex items-center gap-2 px-1 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Khí hậu phòng</span>
              <span class="flex-1 border-t border-slate-800/80"></span>
            </div>
            <div id="blChartCard1" data-chart-group="climate" class="bl-inset p-3">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-amber-300">1. Nhiệt độ (°C) — Phòng SHT45 vs Ngoài trời</span>
                <div id="blLegend1" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart1" width="960" height="175" class="w-full h-[155px] sm:h-[175px] block cursor-crosshair"></canvas>
            </div>
            <div id="blChartCard2" data-chart-group="climate" class="bl-inset p-3">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-sky-300">2. Độ ẩm (%) &amp; Xác suất Mưa</span>
                <div id="blLegend2" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart2" width="960" height="170" class="w-full h-[150px] sm:h-[170px] block cursor-crosshair"></canvas>
            </div>
            <div id="blChartCard3" data-chart-group="climate" class="bl-inset p-3">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-purple-300">3. CO₂ Phòng (SCD40) &amp; Quạt Senko</span>
                <div id="blLegend3" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart3" width="960" height="175" class="w-full h-[155px] sm:h-[175px] block cursor-crosshair"></canvas>
            </div>
            <div id="blChartSec_light_radar" class="flex items-center gap-2 px-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Ánh sáng &amp; Radar</span>
              <span class="flex-1 border-t border-slate-800/80"></span>
            </div>
            <div id="blChartCard4" data-chart-group="light_radar" class="bl-inset p-3">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-yellow-300">4. Ánh sáng (Lux) &amp; Đèn chính (%)</span>
                <div id="blLegend4" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart4" width="960" height="175" class="w-full h-[155px] sm:h-[175px] block cursor-crosshair"></canvas>
            </div>
            <div id="blChartCard5" data-chart-group="light_radar" class="bl-inset p-3">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-emerald-300">5. Radar Hiện diện &amp; Giấc ngủ</span>
                <div id="blLegend5" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart5" width="960" height="180" class="w-full h-[155px] sm:h-[175px] block cursor-crosshair"></canvas>
            </div>
          </div>
          <div id="blLogInfo" class="text-xs text-slate-400">Đang chờ dữ liệu...</div>
        </div>

        <!-- GÓC NHÌN B: PHÂN TÍCH GIẤC NGỦ -->
        <div id="blLogView_sleep" class="hidden bl-card p-4">
          <div id="blSleepAnalysis" class="flex flex-col gap-3"></div>
        </div>
      </div>

      <!-- ==================== TAB 2: THỜI TIẾT ==================== -->
      <div id="blPane_2" role="tabpanel" aria-labelledby="blTabBtn_2" class="hidden flex flex-col gap-3.5">
        <div class="bl-card px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-white flex items-center gap-2">
              <i data-lucide="cloud-sun" class="w-4 h-4 text-cyan-400"></i> Dự báo Thời tiết
            </h3>
            <p class="text-[11px] text-slate-400 mt-0.5">Đồng bộ màn hình LCD Ở nhà · Chi tiết 1 giờ tới (15 phút) &amp; mốc +1 giờ · Dự báo 7 ngày</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <button type="button" onclick="blRefreshAllWeather()" class="px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium transition flex items-center gap-1.5">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Làm mới tất cả
            </button>
            <button type="button" onclick="blToggleAddFavPanel()" class="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold transition flex items-center gap-1">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Thêm vị trí
            </button>
          </div>
        </div>
        <div id="blHomeSyncMsg" class="hidden text-xs px-3 py-2 rounded-xl border"></div>

        <!-- HERO CARD: Ở NHÀ · LCD -->
        <div class="bl-card p-4 flex flex-col gap-3.5">
          <div class="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-800/80">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">Ở NHÀ · LCD</span>
                <span id="blHomeLcdBadge" class="hidden text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">Đang hiện LCD</span>
                <span id="blHomeWxName" class="text-base font-bold text-white truncate">TP.HCM</span>
              </div>
              <div id="blHomeWxMeta" class="text-[11px] text-slate-400 mt-1 font-mono">--</div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 shrink-0 text-xs">
              <button type="button" onclick="blShowLocationOnLcd(0)" title="Xem vị trí Ở nhà trên LCD Bedlight" class="px-2.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold transition">Hiện LCD</button>
              <button type="button" onclick="blToggleHomeCoordDrawer()" class="px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1 transition">
                <i data-lucide="map-pin" class="w-3.5 h-3.5 text-amber-400"></i> Chỉnh tọa độ
              </button>
              <button type="button" id="blHomeRefreshBtn" onclick="blLoadHomeWeather(true)" class="px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 transition">Làm mới</button>
            </div>
          </div>

          <!-- Ngăn kéo chỉnh tọa độ Nhà (gộp gọn từ Cài đặt cũ) -->
          <div id="blHomeCoordDrawer" class="hidden bl-inset p-3 flex flex-col gap-2 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-semibold text-cyan-300">Tọa độ Nhà (Đồng bộ trực tiếp xuống LCD ESP32)</span>
              <button type="button" onclick="blSetBinhTien()" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300">Mặc định TP.HCM</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div class="sm:col-span-4">
                <span class="text-[11px] text-slate-400 block mb-1">Tên khu vực</span>
                <input id="blLocNameIn" type="text" placeholder="TP.HCM" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white">
              </div>
              <div class="sm:col-span-3">
                <span class="text-[11px] text-slate-400 block mb-1">Vĩ độ (Lat)</span>
                <input id="blLatIn" type="text" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              </div>
              <div class="sm:col-span-3">
                <span class="text-[11px] text-slate-400 block mb-1">Kinh độ (Lon)</span>
                <input id="blLonIn" type="text" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              </div>
              <div class="sm:col-span-2 flex gap-1.5">
                <button type="button" onclick="blSaveLoc()" class="flex-1 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold">Lưu</button>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onclick="blSyncHomeToPhoneLocation()" class="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-medium flex items-center gap-1.5">
                <i data-lucide="locate-fixed" class="w-3.5 h-3.5"></i> Lấy tọa độ từ Điện thoại
              </button>
              <div id="blLocMsg" class="text-xs text-emerald-400"></div>
            </div>
          </div>

          <div id="blHomeRainBanner" class="hidden px-3 py-2 rounded-xl bg-sky-900/50 border border-sky-400/50 text-sky-100 text-xs font-medium"></div>
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div class="lg:col-span-7 flex flex-col gap-3">
              <div id="blHomeWxCurrent"></div>
              <div id="blHomeWxNext1h" class="hidden"></div>
              <div id="blHomeWxHourly" class="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-xs"><div class="col-span-full text-slate-400">Đang tải...</div></div>
            </div>
            <div class="lg:col-span-5 flex flex-col gap-1.5">
              <div class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Dự báo 7 ngày</div>
              <div id="blHomeWxDaily" class="flex flex-col gap-1 text-xs"></div>
            </div>
          </div>
        </div>

        <!-- THẺ ĐIỆN THOẠI GPS (MẶC ĐỊNH THU GỌN TRÊN PC) -->
        <details id="blPhoneWxDetails" class="bl-details bl-card">
          <summary class="bl-summary px-4 py-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">ĐIỆN THOẠI · GPS</span>
              <span id="blPhoneWxName" class="text-sm font-bold text-white truncate">Chưa xác định vị trí</span>
              <span id="blPhoneSummaryPill" class="text-xs text-slate-400 truncate">Bấm để mở &amp; định vị</span>
            </div>
            <div class="flex items-center gap-1.5 ml-auto shrink-0">
              <button type="button" id="blPhoneRefreshBtn" onclick="event.preventDefault();event.stopPropagation();const d=blEl('blPhoneWxDetails');if(d)d.open=true;blLoadPhoneWeather(true);" class="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs text-emerald-300 font-medium transition">Định vị</button>
            </div>
          </summary>
          <div class="px-4 pb-4 pt-2 border-t border-slate-800/70 flex flex-col gap-3">
            <div id="blPhoneWxMeta" class="text-[11px] text-slate-400 font-mono">Mở tab để định vị GPS &amp; cập nhật mỗi 1 phút</div>
            <div id="blPhoneWxError" class="hidden px-3 py-2 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs"></div>
            <div id="blPhoneRainBanner" class="hidden px-3 py-2 rounded-xl bg-sky-900/50 border border-sky-400/50 text-sky-100 text-xs font-medium"></div>
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div class="lg:col-span-7 flex flex-col gap-3">
                <div id="blPhoneWxCurrent"></div>
                <div id="blPhoneWxNext1h" class="hidden"></div>
                <div id="blPhoneWxHourly" class="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-xs"><div class="col-span-full text-slate-400">Đang chờ định vị GPS điện thoại...</div></div>
              </div>
              <div class="lg:col-span-5 flex flex-col gap-1.5">
                <div class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Dự báo 7 ngày</div>
                <div id="blPhoneWxDaily" class="flex flex-col gap-1 text-xs"></div>
              </div>
            </div>
            <div class="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
              <span class="text-[11px] text-slate-400">Lưu vị trí hiện tại hoặc đồng bộ Nhà:</span>
              <div class="flex flex-wrap gap-1.5">
                <button type="button" onclick="blPrefillFavFromPhone(true)" class="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs text-emerald-300 font-medium transition">Lưu vào Ưa thích</button>
                <button type="button" onclick="blSyncHomeToPhoneLocation()" class="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-xs text-cyan-200 font-medium transition">Đặt làm Nhà (Đồng bộ LCD)</button>
              </div>
            </div>
          </div>
        </details>

        <!-- VỊ TRÍ ƯA THÍCH (0/8) -->
        <div class="bl-card p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Vị trí ưa thích (Theo dõi từ xa &amp; Xem trên LCD)</span>
                <span id="blFavCountBadge" class="text-[10px] px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-cyan-300 font-mono">0/8</span>
              </div>
              <p class="text-[11px] text-slate-400 mt-0.5">Lưu tối đa 8 địa điểm để theo dõi từ xa và bấm xem trực tiếp trên màn hình LCD Bedlight.</p>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <button type="button" id="blFavRefreshBtn" onclick="blRefreshAllFavorites(true)" class="px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 transition">Làm mới</button>
              <button type="button" onclick="blToggleAddFavPanel()" class="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold transition">+ Thêm vị trí</button>
            </div>
          </div>

          <div id="blFavLcdMsg" class="hidden text-xs px-3 py-2 rounded-xl border"></div>

          <!-- FORM THÊM VỊ TRÍ ƯA THÍCH -->
          <div id="blAddFavPanel" class="hidden bl-inset border-cyan-500/40 p-3 flex flex-col gap-2.5 text-xs">
            <div class="flex flex-wrap items-center gap-2">
              <input id="blFavSearchIn" type="text" placeholder="Tìm theo tên địa điểm (vd: Da Lat, Quan 1, Ha Noi)..." onkeydown="if(event.key==='Enter'){event.preventDefault();blSearchGeoLocations();}" class="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:border-cyan-500 focus:outline-none">
              <button type="button" onclick="blSearchGeoLocations()" class="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium">Tìm</button>
              <button type="button" onclick="blPrefillFavFromPhone(false)" class="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-medium">Lấy từ Điện thoại</button>
            </div>
            <div id="blFavSearchResults" class="hidden flex flex-wrap gap-1.5"></div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <span class="text-slate-400 block mb-1">Tên hiển thị</span>
                <input id="blFavNameIn" type="text" maxlength="40" placeholder="VD: Công ty / Trường học" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white">
              </div>
              <div>
                <span class="text-slate-400 block mb-1">Vĩ độ (Lat)</span>
                <input id="blFavLatIn" type="text" placeholder="10.7721" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              </div>
              <div>
                <span class="text-slate-400 block mb-1">Kinh độ (Lon)</span>
                <input id="blFavLonIn" type="text" placeholder="106.6579" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button type="button" onclick="blToggleAddFavPanel(false)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300">Đóng</button>
              <button type="button" onclick="blAddFavoriteLocation()" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu vị trí ưa thích</button>
            </div>
            <div id="blFavFormMsg" class="hidden text-xs"></div>
          </div>

          <div id="blFavGrid" class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"></div>
        </div>
      </div>

      <!-- ==================== TAB 3: CÀI ĐẶT & THIẾT BỊ (MENU TRÁI / NỘI DUNG PHẢI) ==================== -->
      <div id="blPane_3" role="tabpanel" aria-labelledby="blTabBtn_3" class="hidden">
        <div class="grid grid-cols-1 lg:grid-cols-[232px_1fr] gap-4 items-start">
          <!-- Menu dọc bên trái trên PC / thanh cuộn ngang trên mobile -->
          <aside class="bl-card p-2.5 lg:sticky lg:top-4">
            <nav aria-label="Danh mục cài đặt" class="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
              <div class="hidden lg:block px-2.5 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Cấu hình</div>
              ${navItem('lamp', 'lamp-desk', 'Đèn & Lịch trình')}
              ${navItem('auto', 'sparkles', 'Auto Quạt & Ánh sáng')}
              ${navItem('fft', 'sliders', 'LED Matrix FFT')}
              <div class="hidden lg:block px-2.5 pt-3 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-t border-slate-800/80 mt-1">Thiết bị &amp; Bảo trì</div>
              ${navItem('lcd', 'monitor', 'Màn hình 2.8" & 5 Nút')}
              ${navItem('ir', 'radio', 'Remote IR (30 phím)')}
              ${navItem('sd', 'hard-drive', 'Thẻ SD & GIF')}
              ${navItem('system', 'cpu', 'Hệ thống, Chẩn đoán & OTA')}
            </nav>
          </aside>

          <!-- Khu nội dung chi tiết bên phải -->
          <div class="flex flex-col gap-3.5 min-w-0">
            <!-- 3.1 ĐÈN & LỊCH TRÌNH -->
            <div id="blSetPane_lamp" class="bl-card p-4 flex flex-col gap-4">
              <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                <div>
                  <h3 class="text-sm font-bold text-white">Đèn ngủ, Radar &amp; Lịch trình (NVS Flash)</h3>
                  <p class="text-[11px] text-slate-400">Ngưỡng khoảng cách Radar, khung giờ chuyển sáng và tự tắt LCD</p>
                </div>
                <span id="blCfgLiveDist" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300 font-mono">Radar: --</span>
              </div>

              <div class="flex flex-col gap-2">
                <span class="text-[11px] font-semibold text-cyan-400 uppercase tracking-wide">Radar &amp; Đèn ngủ</span>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div class="bl-inset p-2.5">Ngưỡng Radar (cm)<input id="blCMaxDist" type="number" min="0" max="1000" step="1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                  <div class="bl-inset p-2.5">Trễ tắt Radar (giây)<input id="blCOffDelay" type="number" min="0" max="3600" step="1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                  <div class="bl-inset p-2.5">Sáng đèn ngủ (0..255)<input id="blCNightBr" type="number" min="0" max="255" step="1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                </div>
              </div>

              <div class="flex flex-col gap-2">
                <span class="text-[11px] font-semibold text-cyan-400 uppercase tracking-wide">4 Khung giờ tự động</span>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div class="bl-inset p-2.5">Giờ tối (HH:MM)<input id="blCEveT" type="time" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                  <div class="bl-inset p-2.5">Giờ đêm (HH:MM)<input id="blCNigT" type="time" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                  <div class="bl-inset p-2.5">Giờ tắt hẳn (HH:MM)<input id="blCCurT" type="time" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                  <div class="bl-inset p-2.5">Giờ thức dậy (HH:MM)<input id="blCWakT" type="time" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                </div>
              </div>

              <div class="flex flex-col gap-2">
                <span class="text-[11px] font-semibold text-cyan-400 uppercase tracking-wide">Độ sáng màn hình LCD 2.8&quot;</span>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div class="bl-inset p-2.5">Sáng LCD ngày (0..255)<input id="blCLcdBrAct" type="number" min="0" max="255" step="1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                  <div class="bl-inset p-2.5">Sáng LCD đêm (0..255)<input id="blCLcdBrDim" type="number" min="0" max="255" step="1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                  <div class="bl-inset p-2.5">Tự mờ LCD sau (0=Tắt, s)<input id="blCLcdDimSec" type="number" min="0" max="3600" step="1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></div>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <button type="button" onclick="blSaveSettings(false)" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu vào Flash</button>
                <button type="button" onclick="if(confirm('Khôi phục cấu hình mặc định?'))blSaveSettings(true)" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-medium">Mặc định</button>
                <span id="blCfgSaveMsg" class="text-xs text-emerald-400 ml-1"></span>
              </div>
            </div>

            <!-- 3.2 AUTO QUẠT & ÁNH SÁNG -->
            <div id="blSetPane_auto" class="hidden flex flex-col gap-3.5">
              <!-- Auto Quạt -->
              <div class="bl-card p-4 flex flex-col gap-3">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <span class="text-sm font-bold text-white">Tự động Quạt theo Môi trường (SHT45 + SCD40)</span>
                  <span id="blFanCliBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">--</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <label class="bl-inset p-3 flex items-center justify-between gap-2 cursor-pointer">
                    <span class="text-slate-200 font-medium">Bật Auto Nhiệt/CO₂</span>
                    <input id="blCFanCliEn" type="checkbox" role="switch" class="bl-switch">
                  </label>
                  <label class="bl-inset p-3 flex items-center justify-between gap-2 cursor-pointer">
                    <span class="text-slate-200 font-medium">Chạy lúc Ngủ sâu</span>
                    <input id="blCFanSlpEn" type="checkbox" role="switch" class="bl-switch">
                  </label>
                  <div class="bl-inset p-2.5">Ngưỡng Nhiệt BẬT (°C)<input id="blCFanTempOn" type="number" min="20" max="38" step="0.5" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white"></div>
                  <div class="bl-inset p-2.5">Ngưỡng CO₂ BẬT (ppm)<input id="blCFanCo2On" type="number" min="600" max="2500" step="50" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white"></div>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-xs">
                  <button type="button" onclick="blSaveClimateSettings(false)" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu Auto Quạt</button>
                  <button type="button" onclick="if(confirm('Khôi phục cài đặt Auto Quạt về mặc định?'))blSaveClimateSettings(true)" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-medium">Mặc định</button>
                  <span class="text-[11px] text-slate-400">Hysteresis tắt: -1.0°C &amp; -150 ppm (giữ tối thiểu 3 phút).</span>
                </div>
                <div id="blFanCliSaveMsg" class="text-xs text-emerald-400"></div>
              </div>

              <!-- VEML7700 Adaptive Dimming -->
              <div class="bl-card p-4 flex flex-col gap-3">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <span class="text-sm font-bold text-yellow-300">Ánh sáng Thông minh (VEML7700 Adaptive Curve)</span>
                  <span id="blLuxLiveBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">--</span>
                </div>
                <div id="blLuxCalBanner" class="hidden px-3 py-2 rounded-xl border text-xs"></div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <label class="bl-inset p-3 flex items-center justify-between gap-2 cursor-pointer">
                    <span class="text-slate-200 font-medium">Full Adaptive Đèn Bedlight</span>
                    <input id="blCLuxLampEn" type="checkbox" role="switch" class="bl-switch" style="--sw-bg:#eab308">
                  </label>
                  <label class="bl-inset p-3 flex items-center justify-between gap-2 cursor-pointer">
                    <span class="text-slate-200 font-medium">Auto sáng Bảng LED FFT</span>
                    <input id="blCLuxFftEn" type="checkbox" role="switch" class="bl-switch" style="--sw-bg:#eab308">
                  </label>
                  <label class="bl-inset p-3 flex items-center justify-between gap-2 cursor-pointer">
                    <span class="text-slate-200 font-medium">Hỗ trợ Giấc ngủ 24/7 (Lux)</span>
                    <input id="blCLuxSlpEn" type="checkbox" role="switch" class="bl-switch" style="--sw-bg:#eab308">
                  </label>
                </div>

                <!-- Interactive Log-Lux Curve Graph -->
                <div id="blLuxCurvePanel" class="bl-inset p-3 flex flex-col gap-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <div class="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 mr-1">
                        <button type="button" id="blCurvePerDay" onclick="blSelectLuxCurvePeriod('day')" class="px-2.5 py-1 rounded-md text-xs font-semibold" style="background:rgba(251,191,36,0.18);border:1px solid rgba(251,191,36,0.5);color:#fde68a">☀ Ngày &amp; Tối</button>
                        <button type="button" id="blCurvePerNight" onclick="blSelectLuxCurvePeriod('night')" class="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-400">🌙 Giờ Đêm</button>
                      </div>
                      <button type="button" id="blCurveTabLamp" onclick="blSelectLuxCurveTab('lamp')" class="px-3 py-1.5 rounded-lg border font-semibold" style="background:rgba(250,204,21,0.16);border-color:rgba(250,204,21,0.55);color:#fde047">Đèn Bedlight (Vàng)</button>
                      <button type="button" id="blCurveTabFft" onclick="blSelectLuxCurveTab('fft')" class="px-3 py-1.5 rounded-lg border font-semibold bg-slate-900 border-slate-700 text-slate-300">LED FFT (Xanh)</button>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span id="blLuxBlendBadge" class="hidden text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 tabular-nums"></span>
                      <span id="blLuxCurveLiveReadout" class="text-[11px] text-slate-300 tabular-nums">Kéo chấm trên đồ thị (trục Log-Lux) để chỉnh</span>
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    <div class="flex flex-wrap items-center gap-1">
                      <button type="button" id="blLuxUndoBtn" onclick="blLuxUndo()" disabled title="Hoàn tác (Ctrl+Z)" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold" style="opacity:0.45;cursor:not-allowed">↶ Undo</button>
                      <button type="button" id="blLuxRedoBtn" onclick="blLuxRedo()" disabled title="Làm lại (Ctrl+Y)" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold" style="opacity:0.45;cursor:not-allowed">↷ Redo</button>
                      <button type="button" id="blLuxHistBtn" onclick="blToggleLuxHistoryDrawer()" title="Xem lịch sử chỉnh sửa Trước/Sau" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">🕒 Lịch sử</button>
                      <button type="button" id="blLuxPreviewBtn" onclick="blToggleLuxLivePreview()" title="Bật để kéo chấm tới đâu đèn/FFT thử sáng trực tiếp tới đó" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">👁 Thử đèn</button>
                      <button type="button" id="blLuxPinManualBtn" onclick="blPinManualLuxPoint()" title="Ghim mức sáng đang chỉnh tay hiện tại vào đồ thị" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-200">📌 Chấm tay</button>
                      <button type="button" id="blLuxResumeAutoBtn" onclick="blLuxLearnAction('resume_active')" title="Nhả chế độ chỉnh tay để đèn/FFT bám lại đường cong" class="hidden px-2 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/45 text-cyan-200 font-semibold">↩ Thả tay</button>
                    </div>
                    <div class="flex flex-wrap items-center gap-1">
                      <button type="button" onclick="blShiftActiveLuxCurve(-5)" title="Giảm nhanh toàn bộ đường cong 5% (giữ điểm 0%)" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono">-5%</button>
                      <button type="button" onclick="blShiftActiveLuxCurve(5)" title="Tăng nhanh toàn bộ đường cong 5% (giữ điểm 0%)" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono">+5%</button>
                      <button type="button" onclick="blSmoothActiveLuxCurve()" title="Làm mượt các đoạn gấp khúc của đường cong" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">~ Làm mượt</button>
                      <button type="button" id="blLuxCopyPerBtn" onclick="blCopyLuxCurveFromOtherPeriod()" title="Sao chép đường cong từ khung giờ kia sang" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">⇄ Copy Đêm</button>
                      <button type="button" onclick="blResetActiveLuxCurve()" title="Đưa riêng đường đang chọn về mặc định" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-rose-300">↺ Reset</button>
                    </div>
                  </div>
                  <div id="blLuxSvgWrap" class="relative w-full bg-slate-950 border border-slate-800/80 rounded-xl p-2">
                    <svg id="blLuxCurveSvg" viewBox="0 0 600 220" class="w-full select-none" style="height:210px;touch-action:none;display:block"></svg>
                    <div id="blLuxSvgTooltip" class="hidden pointer-events-none absolute z-20 px-2 py-1 rounded-lg bg-slate-950/95 border border-slate-700 text-[10px] font-mono text-white shadow-lg"></div>
                    <div class="text-[10px] text-slate-500 mt-1 px-1">Kéo chấm · Click đúp lên đồ thị để thêm điểm · Chuột phải vào chấm để xóa · Ctrl+Z / Ctrl+Y</div>
                  </div>
                  <div id="blLuxHistoryPreviewBar" class="hidden px-3 py-2 rounded-xl border border-violet-500/50 bg-violet-950/40 flex flex-wrap items-center justify-between gap-2 text-xs text-violet-100"></div>
                  <div id="blLuxHistoryDrawer" class="hidden bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1.5 text-[11px] max-h-48 overflow-y-auto"></div>
                  <div id="blLuxUnsavedBar" class="hidden px-3 py-2 rounded-xl border border-amber-500/50 bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
                    <span>⚠ Có thay đổi đường cong chưa lưu xuống mạch ESP32</span>
                    <div class="flex items-center gap-1.5">
                      <button type="button" onclick="blSaveLuxSettings(false)" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu ngay</button>
                      <button type="button" onclick="blCancelLuxUnsaved()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Hủy thay đổi</button>
                    </div>
                  </div>
                  <div id="blLuxPresetBar" class="flex flex-wrap items-center gap-1.5 text-[11px]"></div>
                  <div id="blLuxPresetEditor" class="hidden bg-slate-950/90 border border-slate-700/80 rounded-xl p-2.5 flex flex-col gap-2 text-xs">
                    <div class="flex flex-wrap items-center gap-2">
                      <span id="blLuxPresetEditorTitle" class="font-semibold text-emerald-300">Lưu mẫu mới:</span>
                      <input id="blLuxPresetNameIn" type="text" maxlength="28" placeholder="Tên mẫu (vd: Đêm đọc sách)" class="flex-1 min-w-[160px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white text-xs">
                      <button type="button" onclick="blCommitCustomPreset()" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu mẫu</button>
                      <button type="button" onclick="blClosePresetEditor()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300">Hủy</button>
                    </div>
                    <div id="blLuxPresetOverwriteList" class="hidden flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400"></div>
                  </div>
                  <div id="blLuxCurveInputs" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:6px" class="text-[11px]"></div>
                  <div class="border-t border-slate-800/80 pt-2.5 flex flex-col gap-2 text-xs">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-slate-200 font-semibold">Tự học thói quen:</span>
                        <select id="blCLuxLearnMode" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs">
                          <option value="0">Tắt</option>
                          <option value="1">Chỉ gợi ý (Hybrid)</option>
                          <option value="2">Tự học &amp; Tự áp dụng</option>
                        </select>
                        <button type="button" id="blLuxLearnPauseBtn" onclick="blLuxLearnAction('pause_toggle')" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium">⏸ Tạm dừng học</button>
                      </div>
                      <span id="blLuxLearnBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">Đèn: 0 mẫu · FFT: 0 mẫu</span>
                    </div>
                    <div id="blLuxDwellWrap" class="hidden flex items-center gap-2 text-[11px]">
                      <div class="flex-1 h-1.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                        <div id="blLuxDwellBar" class="h-full bg-amber-400 transition-all" style="width:0%"></div>
                      </div>
                      <span id="blLuxDwellTxt" class="text-amber-300 font-mono tabular-nums">0/180s</span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button type="button" id="blLuxLearnApplyBtn" disabled onclick="blLuxLearnAction('apply_active')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-semibold" style="opacity:0.5;cursor:not-allowed">Áp dụng gợi ý</button>
                      <button type="button" id="blLuxLearnRejectBtn" disabled onclick="blLuxLearnAction('reject_active')" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-rose-300 font-medium" style="opacity:0.45;cursor:not-allowed">Từ chối gợi ý</button>
                      <button type="button" id="blLuxLearnUndoBtn" onclick="blLuxLearnAction('undo')" class="hidden px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-medium">Hoàn tác gốc</button>
                      <button type="button" onclick="if(confirm('Xóa toàn bộ mẫu thói quen Lux đã học ở khung giờ này?'))blLuxLearnAction('reset')" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400">Xóa mẫu học</button>
                      <span id="blLuxLearnHintTxt" class="text-slate-400">Đường nét đứt = gợi ý (không ghi mẫu khi chạy Kịch bản)</span>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div class="bl-inset p-2.5">Chặn ngủ &gt;= (Lux)<input id="blCLuxSlpBr" type="number" min="20" max="2000" step="5" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white"></div>
                  <div class="bl-inset p-2.5 flex items-center justify-between gap-2">
                    <span class="text-[11px] text-slate-400">Hiệu chuẩn ánh sáng tự chiếu 4 mốc (25/50/75/100%) + FFT vào VEML7700</span>
                    <button type="button" onclick="blCalibrateLux()" class="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold" style="white-space:nowrap">Tự hiệu chuẩn (~20s)</button>
                  </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-xs">
                  <button type="button" onclick="blSaveLuxSettings(false)" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu Ánh sáng</button>
                  <button type="button" onclick="if(confirm('Khôi phục đường cong &amp; ngưỡng Ánh sáng về mặc định (vẫn giữ hệ số bù kDen/kFFT)?'))blSaveLuxSettings(true)" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-medium">Mặc định</button>
                </div>
                <div id="blLuxSaveMsg" class="text-xs text-emerald-400"></div>
              </div>

              <!-- Khu Tinh chỉnh Nâng cao & Hiệu chuẩn (đóng mặc định) -->
              <details class="bl-details bl-card">
                <summary class="bl-summary px-4 py-3 text-xs font-semibold text-slate-300 cursor-pointer select-none">
                  Tinh chỉnh nâng cao &amp; Hiệu chuẩn (Cross-fade, Tốc độ, VEML 4 mốc, SCD40)
                </summary>
                <div class="px-4 pb-4 pt-2 border-t border-slate-800/70 flex flex-col gap-3 text-xs">
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div class="bl-inset p-2.5">
                      <span class="text-slate-300 block">Chuyển giao Ngày ↔ Đêm</span>
                      <select id="blCLuxCrossfade" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white">
                        <option value="0">Tắt (Chuyển thẳng)</option>
                        <option value="15">15 phút êm dịu</option>
                        <option value="30">30 phút hoàng hôn</option>
                      </select>
                    </div>
                    <div class="bl-inset p-2.5">
                      <span class="text-slate-300 block">Tốc độ phản hồi Adaptive</span>
                      <select id="blCLuxRespSpeed" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white">
                        <option value="0">Nhanh (nhạy tức thì)</option>
                        <option value="1">Vừa (Mặc định)</option>
                        <option value="2">Êm dịu (chống nhấp nhô)</option>
                      </select>
                    </div>
                    <div class="bl-inset p-2.5">
                      <span class="text-slate-300 block">Nguồn Lux cho bảng FFT</span>
                      <select id="blCLuxFftAmb" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white">
                        <option value="0">Phòng + Đèn ngủ (Mặc định)</option>
                        <option value="1">Chỉ ánh sáng nền phòng</option>
                      </select>
                    </div>
                    <div class="bl-inset p-2.5">
                      <span class="text-slate-300 block">Thời gian giữ tay học</span>
                      <select id="blCLuxDwellSec" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white">
                        <option value="30">30 giây</option>
                        <option value="60">1 phút</option>
                        <option value="180">3 phút (Mặc định)</option>
                        <option value="300">5 phút</option>
                      </select>
                    </div>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div class="bl-inset p-2.5">Ngưỡng Tối dự phòng chưa Calib (Lux)<input id="blCLuxDark" type="number" min="1" max="500" step="1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono"></div>
                    <div class="bl-inset p-2.5">Ngưỡng Sáng dự phòng (Lux)<input id="blCLuxBright" type="number" min="10" max="2000" step="5" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono"></div>
                    <div class="bl-inset p-2.5">Hệ số bù Đèn 100% (kDen)<input id="blCLuxKLamp" type="number" min="0" max="6000" step="0.1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono"></div>
                    <div class="bl-inset p-2.5">Hệ số bù FFT / 1A (kFFT)<input id="blCLuxKFft" type="number" min="0" max="6000" step="0.1" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono"></div>
                  </div>
                  <div class="bl-inset p-2.5 flex flex-col gap-2">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="text-slate-300 font-medium">Bảng tự chiếu VEML 4 mốc (25% / 50% / 75% / 100%)</span>
                      <span id="blCLuxCal4Summary" class="text-[11px] font-mono text-cyan-300">--</span>
                    </div>
                    <div class="grid grid-cols-3 gap-2">
                      <label class="text-slate-400">K25 (Lx)<input id="blCLuxK25" type="number" min="0" max="6000" step="0.1" class="mt-0.5 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"></label>
                      <label class="text-slate-400">K50 (Lx)<input id="blCLuxK50" type="number" min="0" max="6000" step="0.1" class="mt-0.5 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"></label>
                      <label class="text-slate-400">K75 (Lx)<input id="blCLuxK75" type="number" min="0" max="6000" step="0.1" class="mt-0.5 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"></label>
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <button type="button" onclick="blSaveLuxSettings(false)" class="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-medium">Lưu Tinh chỉnh &amp; Hệ số</button>
                    <button type="button" onclick="blCalibrateScd40()" class="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 font-medium">Hiệu chuẩn SCD40 (400 ppm)</button>
                    <button type="button" onclick="blReinitScd40()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-500/50 text-amber-300 font-medium">Reset SCD40</button>
                    <button type="button" onclick="blSelfTestScd40()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium">Self-Test SCD40</button>
                  </div>
                </div>
              </details>
            </div>

            <!-- 3.3 LED MATRIX FFT -->
            <div id="blSetPane_fft" class="hidden grid grid-cols-1 xl:grid-cols-2 gap-3.5">
              <div class="bl-card p-4 flex flex-col gap-3">
                <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <span class="text-sm font-bold text-white">Cài đặt Độ sáng Tự động FFT (NVS Flash)</span>
                  <span id="blFftCfgBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400">--</span>
                </div>
                <div class="grid grid-cols-2 gap-2.5 text-xs">
                  <div class="bl-inset p-2.5">
                    Ban ngày THỰC (0..255) <b id="blCFftDayPct" class="text-cyan-300">--</b>
                    <input id="blCFftDayBr" type="number" min="0" max="80" step="1" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white">
                  </div>
                  <div class="bl-inset p-2.5">
                    Chiều tối THỰC (0=Tắt) <b id="blCFftEvePct" class="text-cyan-300">--</b>
                    <input id="blCFftEveBr" type="number" min="0" max="80" step="1" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white">
                  </div>
                  <div class="bl-inset p-2.5">
                    Ban đêm THỰC (0=Tắt) <b id="blCFftNightPct" class="text-cyan-300">--</b>
                    <input id="blCFftNightBr" type="number" min="0" max="80" step="1" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white">
                  </div>
                  <div class="bl-inset p-2.5">
                    Khóa an toàn dòng/độ sáng
                    <select id="blCFftUnlock" onchange="blFftLimitsUpd()" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white">
                      <option value="0">Khóa (≤1800mA, sáng ≤80)</option>
                      <option value="1">Mở khóa (≤4000mA, sáng ≤255)</option>
                      <option value="2">Xác nhận lần 2 (≤8000mA)</option>
                    </select>
                  </div>
                  <div class="bl-inset p-2.5">
                    Trần dòng LED FFT (mA) <b id="blCFftMaText" class="text-cyan-300">--</b>
                    <input id="blCFftMaxMa" type="number" min="500" max="1800" step="100" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white">
                  </div>
                  <div class="bl-inset p-2.5">
                    Tốc độ hiệu ứng (%) <b id="blCFftSpdPct" class="text-cyan-300">--</b>
                    <input id="blCFftSpdIn" type="number" min="10" max="200" step="5" onchange="blCtrl({fft_spd:this.value})" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white">
                  </div>
                </div>
                <div class="flex flex-wrap gap-2 text-xs">
                  <button type="button" onclick="blSaveFftSettings(false)" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu cài đặt FFT</button>
                  <button type="button" onclick="if(confirm('Khôi phục cài đặt FFT về mặc định?'))blSaveFftSettings(true)" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-medium">Mặc định FFT</button>
                </div>
                <div id="blFftCfgSaveMsg" class="text-xs text-emerald-400"></div>
                <div id="blFftSchedSummary" class="text-[11px] text-slate-400">Khung giờ dùng chung từ mục Đèn &amp; Lịch trình.</div>
              </div>

              <div class="bl-card p-4 flex flex-col gap-3">
                <div class="pb-2 border-b border-slate-800/80">
                  <span class="text-sm font-bold text-white">Trạng thái &amp; Tự động FFT</span>
                </div>
                <div class="grid grid-cols-2 gap-2 text-xs">
                  <div class="bl-inset p-2.5">ESP-NOW: <b id="blFftCfgOnline" class="text-white">--</b></div>
                  <div class="bl-inset p-2.5">Chế độ: <b id="blFftCfgMode" class="text-white">--</b></div>
                  <div class="bl-inset p-2.5">Chủ đề: <b id="blFftCfgTheme" class="text-white">--</b></div>
                  <div class="bl-inset p-2.5">Độ sáng Slider: <b id="blFftCfgManBr" class="text-white">--</b></div>
                  <div class="bl-inset p-2.5">Độ sáng LED thực: <b id="blFftCfgHwBr" class="text-cyan-300">--</b></div>
                  <div class="bl-inset p-2.5">Dòng thực / Trần: <b id="blFftCfgMaLive" class="text-cyan-300">--</b></div>
                </div>
                <div class="flex flex-wrap gap-2 text-xs">
                  <button type="button" id="blFftCfgAutoBtn" onclick="blCtrl({action:11})" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition">Tự động FFT: --</button>
                  <button type="button" onclick="blCtrl({fft_power:'toggle'})" class="px-3.5 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 font-medium">Bật/Tắt nhanh FFT</button>
                </div>
                <div class="text-[11px] text-slate-400 leading-relaxed">Khi bật Tự động FFT, bảng LED tự đổi độ sáng theo Ban ngày / Chiều tối / Ban đêm và tắt lúc giới nghiêm hoặc khi rời phòng.</div>
              </div>
            </div>

            <!-- 3.4 MÀN HÌNH 2.8" & 5 NÚT -->
            <div id="blSetPane_lcd" class="hidden bl-card p-4 flex flex-col gap-3.5">
              <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                <div>
                  <h3 class="text-sm font-bold text-white">Tùy biến 5 Nút bấm nhanh Màn hình 2.8&quot;</h3>
                  <p class="text-[11px] text-slate-400">Gán thao tác nhanh cho 5 ô cảm ứng hiển thị trên màn hình Bedlight</p>
                </div>
                <button type="button" onclick="blSaveSlots()" class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold">Lưu 5 nút</button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">${slotSelectsHtml}</div>
              <div id="blSlotMsg" class="text-xs text-emerald-400"></div>
            </div>

            <!-- 3.5 REMOTE IR (30 PHÍM - LƯỚI 2 CỘT + LỌC) -->
            <div id="blSetPane_ir" class="hidden bl-card p-4 flex flex-col gap-3">
              <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                <span class="text-sm font-bold text-white">Cài đặt 30 Phím Remote IR</span>
                <span id="blIrLastBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-cyan-300 font-mono">Mã vừa bấm: --</span>
              </div>
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <button type="button" onclick="blIrOp('save')" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Lưu 30 phím vào Flash</button>
                <button type="button" onclick="if(confirm('Khôi phục 30 phím về mặc định (chưa lưu Flash)?'))blIrOp('reset')" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-medium">Mặc định</button>
                <button type="button" onclick="blExportIr()" class="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 font-medium">Xuất .json</button>
                <input id="blIrFile" type="file" accept=".json,application/json" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs max-w-[200px]">
                <button type="button" onclick="blImportIr()" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Khôi phục .json</button>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div id="blIrStatusMsg" class="text-xs text-slate-400">Bấm [Học] rồi chĩa remote vào mắt thu IR trên Bedlight để gán mã trực tiếp.</div>
                <input id="blIrFilterIn" type="search" oninput="blRenderIrList()" placeholder="Lọc nhanh tên phím hoặc HEX..." class="w-full sm:w-64 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none">
              </div>
              <div id="blIrList" class="grid grid-cols-1 xl:grid-cols-2 gap-2 max-h-[520px] overflow-y-auto pr-1"></div>
            </div>

            <!-- 3.6 THẺ SD & GIF -->
            <div id="blSetPane_sd" class="hidden bl-card p-4 flex flex-col gap-3">
              <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                <span class="text-sm font-bold text-white">Quản lý Thẻ SD &amp; Thư viện GIF (/gifs)</span>
                <div class="flex gap-1.5 text-xs">
                  <button type="button" onclick="blScr('sd_toggle')" id="blSdBtn" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Tháo / Đọc SD</button>
                  <button type="button" onclick="blLoadGifs()" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Tải lại</button>
                </div>
              </div>
              <div class="bl-inset p-3 flex flex-col gap-2 text-xs">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span>Trạng thái SD: <b id="blSdStat" class="text-white">--</b></span>
                  <span>Dung lượng: <b id="blSdCap" class="text-cyan-300 font-mono">--</b></span>
                </div>
                <div class="h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
                  <div id="blSdBarFill" class="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all" style="width:0%"></div>
                </div>
              </div>
              <div class="flex flex-wrap gap-2 items-center text-xs">
                <input id="blGifFile" type="file" accept=".gif,image/gif" multiple class="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-slate-200">
                <button type="button" onclick="blUploadGifs()" class="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold">Tải lên nhiều GIF</button>
              </div>
              <div id="blUpProg" class="text-xs text-slate-400">Chọn 1 hoặc nhiều tệp .gif (khuyến nghị &lt;= 320×240) để tải lên qua Wi-Fi LAN.</div>
              <div id="blGifList" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5"></div>
            </div>

            <!-- 3.7 HỆ THỐNG, CHẨN ĐOÁN 2 MẠCH & OTA -->
            <div id="blSetPane_system" class="hidden flex flex-col gap-3.5">
              <!-- Chẩn đoán 2 ESP32 + 5 cảm biến I2C -->
              <div class="bl-card p-4 flex flex-col gap-3">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <span class="text-sm font-bold text-white">Giám sát 2 ESP32-S3 &amp; Cảm biến I2C</span>
                  <div class="flex flex-wrap gap-1.5 text-xs">
                    <button type="button" onclick="blScr('tab',6)" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Mở trên LCD</button>
                    <button type="button" onclick="blLoadHealth()" class="px-2.5 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200">Làm mới</button>
                    <button type="button" onclick="blClearHealthLogs()" class="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200">Xóa Log</button>
                  </div>
                </div>
                <div class="bl-inset px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span class="text-slate-400">Cụm I2C (IO8/9 FFT):</span>
                  <div id="blDiagI2cSensors" class="flex flex-wrap gap-1.5 text-[11px]">--</div>
                </div>
                <div id="blDualHealthCards" class="grid grid-cols-1 xl:grid-cols-2 gap-3 text-xs">
                  <div class="text-slate-400">Đang tải dữ liệu giám sát...</div>
                </div>
                <div class="border-t border-slate-800/80 pt-2.5">
                  <div class="flex items-center justify-between mb-1.5">
                    <span class="text-[11px] font-semibold text-slate-300 uppercase tracking-wide">Sự kiện gần nhất (Reset / Brownout / Dòng / Wi-Fi / ESP-NOW)</span>
                    <span id="blHealthMeta" class="text-[11px] text-slate-400 font-mono">--</span>
                  </div>
                  <div id="blHealthEvents" class="max-h-56 overflow-y-auto flex flex-col gap-1 text-xs font-mono"></div>
                </div>
              </div>

              <!-- Web OTA Uploader -->
              <div class="bl-card border-amber-500/30 p-4 flex flex-col gap-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <span class="text-sm font-bold text-amber-300">Nạp Firmware OTA qua Wi-Fi (LAN)</span>
                  <span id="blOtaHint" class="text-[11px] text-slate-400 font-mono">Direct Web OTA</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div>
                    <span class="text-slate-400 block mb-1">Bo mạch đích</span>
                    <select id="blOtaTarget" onchange="blOnOtaTargetChange()" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100">
                      <option value="bedlight">Smart Bedlight (esp32-s3-bedlight.local)</option>
                      <option value="fft">LED Matrix FFT 32x16 (esp32-led-dashboard.local)</option>
                      <option value="custom">IP / Hostname tùy chỉnh</option>
                    </select>
                  </div>
                  <div id="blOtaCustomIpWrap" class="hidden">
                    <span class="text-slate-400 block mb-1">IP tùy chỉnh</span>
                    <input id="blOtaCustomIp" type="text" placeholder="192.168.100.x" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
                  </div>
                  <div class="sm:col-span-2" id="blOtaFileWrap">
                    <span class="text-slate-400 block mb-1">Chọn file firmware.bin</span>
                    <div class="flex flex-wrap gap-2">
                      <input id="blOtaFile" type="file" accept=".bin,application/octet-stream" class="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200">
                      <button type="button" id="blOtaBtn" onclick="blStartOtaUpload()" class="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold">Nạp Firmware OTA</button>
                    </div>
                  </div>
                </div>
                <div id="blOtaStatus" class="text-xs text-slate-400">Chọn đúng file .bin của Bedlight hoặc ESP32 FFT rồi bấm Nạp.</div>
                <pre id="blOtaLog" class="hidden bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-[11px] text-slate-300 font-mono max-h-40 overflow-auto whitespace-pre-wrap"></pre>
              </div>

              <!-- Khởi động lại hệ thống -->
              <div class="bl-card border-rose-500/30 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <b class="text-rose-300">Khởi động lại thiết bị</b>
                  <p class="text-[11px] text-slate-400 mt-0.5">Reset kết nối Wi-Fi, SD card, màn hình LCD hoặc khởi động lại mạch LED FFT từ xa qua ESP-NOW.</p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <button type="button" onclick="if(confirm('Khởi động lại ESP32-S3 LED Matrix FFT?'))blScr('fft_reboot')" class="px-3.5 py-2 rounded-xl bg-amber-600/25 hover:bg-amber-600/40 border border-amber-500/50 text-amber-200 font-semibold">Khởi động lại LED FFT</button>
                  <button type="button" onclick="if(confirm('Khởi động lại ESP32 Bedlight?'))blScr('reboot')" class="px-3.5 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-rose-200 font-semibold">Khởi động lại Bedlight</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
  blDomBuilt = true;
  if (typeof blRestoreCachedPhoneWeather === 'function') blRestoreCachedPhoneWeather();
  if (typeof blRenderFavGrid === 'function') blRenderFavGrid();
  if (typeof blSelectLuxCurvePeriod === 'function') blSelectLuxCurvePeriod('day', false);
  if (typeof blSelectLuxCurveTab === 'function') blSelectLuxCurveTab('lamp');
  if (typeof blApplyLogChartViewControls === 'function') blApplyLogChartViewControls();
}

function updateAppSwitcherStyles() {
  const isBed = blCurrentApp === 'bedlight';
  const isProj = blCurrentApp === 'projects';
  const isProt = blCurrentApp === 'proteus';
  const isBrain = blCurrentApp === 'room_brain';
  const isInv = !isBed && !isProj && !isProt && !isBrain;
  const activeCls = 'bg-emerald-600 text-white border-emerald-400 shadow-md shadow-emerald-950/50';
  const activeProjCls = 'bg-violet-600 text-white border-violet-400 shadow-md shadow-violet-950/50';
  const activeProtCls = 'bg-sky-600 text-white border-sky-400 shadow-md shadow-sky-950/50';
  const activeBedCls = 'bg-cyan-600 text-white border-cyan-400 shadow-md shadow-cyan-950/50';
  const activeBrainCls = 'bg-rose-600 text-white border-rose-400 shadow-md shadow-rose-950/50';
  const idleCls = 'bg-slate-800/80 text-slate-300 border-slate-700 hover:text-white hover:bg-slate-800';

  const invBtn = blEl('appSwitchBtn_inventory');
  const projBtn = blEl('appSwitchBtn_projects');
  const protBtn = blEl('appSwitchBtn_proteus');
  const bedBtn = blEl('appSwitchBtn_bedlight');
  const brainBtn = blEl('appSwitchBtn_roombrain');
  if (invBtn) invBtn.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isInv ? activeCls : idleCls}`;
  if (projBtn) projBtn.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isProj ? activeProjCls : idleCls}`;
  if (protBtn) protBtn.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isProt ? activeProtCls : idleCls}`;
  const hideOwner = typeof isOwnerAccount === 'function' && !isOwnerAccount();
  if (bedBtn) bedBtn.className = `${hideOwner ? 'hidden ' : ''}flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isBed ? activeBedCls : idleCls}`;
  if (brainBtn) brainBtn.className = `${hideOwner ? 'hidden ' : ''}flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isBrain ? activeBrainCls : idleCls}`;
}

async function switchWorkspaceApp(targetApp) {
  if ((targetApp === 'bedlight' || targetApp === 'room_brain') && typeof isOwnerAccount === 'function' && !isOwnerAccount()) {
    targetApp = 'inventory';
  }
  if (targetApp === 'bedlight') blCurrentApp = 'bedlight';
  else if (targetApp === 'projects') blCurrentApp = 'projects';
  else if (targetApp === 'proteus') blCurrentApp = 'proteus';
  else if (targetApp === 'room_brain') blCurrentApp = 'room_brain';
  else blCurrentApp = 'inventory';

  sessionStorage.setItem('ee_active_workspace_app', blCurrentApp);
  updateAppSwitcherStyles();

  const showInventory = blCurrentApp === 'inventory';
  const desktopActions = blEl('inventoryDesktopActions');
  if (desktopActions) {
    if (!showInventory) {
      desktopActions.classList.add('hidden');
      desktopActions.classList.remove('sm:flex');
    } else {
      desktopActions.classList.add('hidden', 'sm:flex');
    }
  }

  const invIds = [
    'inventoryMobileQuick',
    'inventoryHeaderSection',
    'inventoryMainSection'
  ];
  invIds.forEach(id => {
    const el = blEl(id);
    if (!el) return;
    if (!showInventory) el.classList.add('hidden');
    else el.classList.remove('hidden');
  });

  if ((blCurrentApp === 'projects' || blCurrentApp === 'proteus') &&
      (typeof renderProjectsWorkspace !== 'function' || typeof renderProteusWorkspace !== 'function') &&
      typeof eeLazyLoad === 'function') {
    await eeLazyLoad('projects_hub');
  }
  if (blCurrentApp === 'room_brain' &&
      (typeof renderRoomBrainWorkspace !== 'function' || renderRoomBrainWorkspace.__isLazyStub) &&
      typeof eeLazyLoad === 'function') {
    await eeLazyLoad('room_brain');
  }

  const projView = blEl('projectsAppView');
  if (projView) {
    if (blCurrentApp === 'projects') {
      if (typeof renderProjectsWorkspace === 'function') renderProjectsWorkspace();
      projView.classList.remove('hidden');
    } else {
      if (typeof phStopSimLoop === 'function') phStopSimLoop();
      projView.classList.add('hidden');
    }
  }

  const protView = blEl('proteusAppView');
  if (protView) {
    if (blCurrentApp === 'proteus') {
      if (typeof renderProteusWorkspace === 'function') renderProteusWorkspace();
      protView.classList.remove('hidden');
    } else {
      if (typeof phProteusStopAutoClock === 'function') phProteusStopAutoClock();
      if (typeof phProteusFlushDraftSave === 'function') phProteusFlushDraftSave();
      if (typeof phProteusClosePropModal === 'function') phProteusClosePropModal();
      protView.classList.add('hidden');
    }
  }

  const brainView = blEl('roomBrainAppView');
  if (brainView) {
    if (blCurrentApp === 'room_brain') {
      if (typeof renderRoomBrainWorkspace === 'function') renderRoomBrainWorkspace();
      brainView.classList.remove('hidden');
    } else {
      brainView.classList.add('hidden');
    }
  }

  const bedView = blEl('bedlightAppView');
  if (blCurrentApp === 'bedlight') {
    buildBedlightUI();
    if (bedView) bedView.classList.remove('hidden');
    await ensureBedlightGatewayAndConnect();
  } else {
    if (bedView) bedView.classList.add('hidden');
    stopBedlightRealtime();
  }
}

async function ensureBedlightGatewayAndConnect() {
  const lanLink = blEl('blLanFallbackLink');
  if (lanLink) lanLink.href = 'http://' + getBedlightFallbackHost();

  await blRefreshStatus(true);
  startBedlightRealtime();
  if (!blWxLoaded) {
    blWxLoaded = true;
    blLoadHomeWeather(false);
  }
  if (blSubTab === 1) blLoadLogs();
  if (blSubTab === 2) {
    blLoadHomeWeather(false);
    blLoadPhoneWeather(false);
    blStartPhoneWeatherAuto();
    blLoadFavorites(true).then(() => blRefreshAllFavorites(false));
  }
  if (blSubTab === 3) blShowSettingsSection(blSettingsTab);
}

let blWs = null;
function blSetConnBadge(text, state = 'ok') {
  const badge = blEl('blConnBadge');
  if (!badge) return;
  badge.textContent = text;
  if (state === 'ok') {
    badge.className = 'text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-medium';
  } else if (state === 'warn') {
    badge.className = 'text-[11px] px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-medium';
  } else {
    badge.className = 'text-[11px] px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 font-medium';
  }
}

function startBedlightRealtime() {
  stopBedlightRealtime();
  const mode = getBedlightTransportMode();
  const base = getBedlightApiBase();

  blLogsTimer = setInterval(() => {
    if (!document.hidden && blCurrentApp === 'bedlight' && blSubTab === 1 && blLogHoverIdx === -1 && !(blLogDragState && blLogDragState.active)) {
      blLoadLogs({ keepZoom: true });
    }
  }, 60000);

  if (mode === 'direct') {
    try {
      blWs = new WebSocket(`ws://${window.location.hostname}:81/`);
      blWs.onopen = () => {
        const tok = blGetDeviceToken();
        if (tok) {
          try { blWs.send(JSON.stringify({ type: 'auth', token: tok })); } catch (e) {}
        }
        blSetConnBadge('Direct LAN WS', 'ok');
        if (blPollTimer) {
          clearInterval(blPollTimer);
          blPollTimer = null;
        }
      };
      blWs.onmessage = (ev) => {
        try {
          if (!ev.data) return;
          const msg = JSON.parse(ev.data);
          if (msg && msg.type === 'hello' && msg.authRequired) {
            const tok = blGetDeviceToken();
            if (tok) {
              try { blWs.send(JSON.stringify({ type: 'auth', token: tok })); } catch (e) {}
            } else {
              blSetConnBadge('Cần Device Token', 'warn');
            }
            return;
          }
          if (msg && msg.type === 'auth') {
            if (!msg.ok) blSetConnBadge('Sai Device Token', 'bad');
            else blSetConnBadge('Direct LAN WS', 'ok');
            return;
          }
          if (msg && msg.type === 'error') {
            blSetConnBadge('WS: ' + (msg.error || 'Auth error'), 'bad');
            return;
          }
          blApplyStatus(msg);
          const banner = blEl('blOfflineBanner');
          if (banner) banner.classList.add('hidden');
        } catch (e) {}
      };
      blWs.onerror = () => blSetConnBadge('LAN Polling (2s)', 'warn');
      blWs.onclose = () => {
        blWs = null;
        blSetConnBadge('LAN Polling (2s)', 'warn');
        if (!blPollTimer) {
          blPollTimer = setInterval(() => {
            if (blCurrentApp === 'bedlight') blRefreshStatus(false);
          }, 2000);
        }
        if (!blWsReconnectTimer && blCurrentApp === 'bedlight') {
          blWsReconnectTimer = setTimeout(() => {
            blWsReconnectTimer = null;
            if (blCurrentApp === 'bedlight' && getBedlightTransportMode() === 'direct') {
              startBedlightRealtime();
            }
          }, 5000);
        }
      };
      return;
    } catch (e) {}
  }

  // Chế độ Firebase 24/7 (không cần bật Laptop)
  const fbBase = blGetFirebaseBase();
  try {
    blSse = new EventSource(fbBase + '/status.json');
    blSse.addEventListener('put', (ev) => {
      try {
        const pkg = JSON.parse(ev.data);
        if (pkg && pkg.data && typeof pkg.data === 'object') {
          const age = pkg.data.epoch ? Math.abs(Math.floor(Date.now() / 1000) - Number(pkg.data.epoch)) : 0;
          if (pkg.path === '/' || !pkg.path) {
            blApplyStatus(pkg.data, age < 110);
          } else {
            blRefreshStatus(false);
          }
          blSetConnBadge(age < 110 ? 'Firebase 24/7' : 'ESP32 Ngoại tuyến', age < 110 ? 'ok' : 'warn');
          const banner = blEl('blOfflineBanner');
          if (banner) banner.classList.add('hidden');
        }
      } catch (e) {}
    });
    blSse.addEventListener('patch', () => blRefreshStatus(false));
    blSse.onerror = () => blSetConnBadge('Firebase Polling', 'warn');
  } catch (e) {}

  blPollTimer = setInterval(() => {
    if (blCurrentApp === 'bedlight') blRefreshStatus(false);
  }, 12000);
}

function stopBedlightRealtime(stopHeader = false) {
  blStopPhoneWeatherAuto();
  if (blLogsTimer) {
    clearInterval(blLogsTimer);
    blLogsTimer = null;
  }
  if (blWsReconnectTimer) {
    clearTimeout(blWsReconnectTimer);
    blWsReconnectTimer = null;
  }
  if (blSlideTailTimer) {
    clearTimeout(blSlideTailTimer);
    blSlideTailTimer = null;
  }
  if (blWs) {
    try { blWs.onclose = null; blWs.close(); } catch (e) {}
    blWs = null;
  }
  if (blSse) {
    try { blSse.close(); } catch (e) {}
    blSse = null;
  }
  if (blPollTimer) {
    clearInterval(blPollTimer);
    blPollTimer = null;
  }
  if (stopHeader) {
    if (blHeaderTimer) {
      clearInterval(blHeaderTimer);
      blHeaderTimer = null;
    }
    blCfgInit = false;
  }
}

async function blManualReconnect() {
  await blRefreshStatus(true);
  startBedlightRealtime();
}

function blShowTab(idx) {
  blSubTab = idx;
  if (idx !== 3 && typeof blLuxLivePreviewOn !== 'undefined' && blLuxLivePreviewOn && typeof blToggleLuxLivePreview === 'function') {
    blToggleLuxLivePreview(false);
  }
  for (let i = 0; i < 4; i++) {
    const pane = blEl('blPane_' + i);
    const btn = blEl('blTabBtn_' + i);
    const isAct = i === idx;
    if (pane) pane.classList.toggle('hidden', !isAct);
    if (btn) {
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      btn.className = isAct
        ? 'shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-sm'
        : 'shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition bg-transparent text-slate-400 border-transparent hover:text-white hover:bg-slate-800/60';
      if (isAct && typeof btn.scrollIntoView === 'function') {
        try { btn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
      }
    }
  }
  if (idx === 1) blLoadLogs();
  if (idx === 2) {
    if (!blHomeWxLastAt || (Date.now() - blHomeWxLastAt >= 60000)) {
      blLoadHomeWeather(false);
    }
    if (!blPhoneLastCoords || (Date.now() - blPhoneLastCoords.updatedAt >= BL_PHONE_WX_INTERVAL_MS)) {
      blLoadPhoneWeather(false);
    }
    blStartPhoneWeatherAuto();
    if (!blFavLoadedRemote) blLoadFavorites(true).then(() => blRefreshAllFavorites(false));
    else blRefreshAllFavorites(false);
  } else {
    blStopPhoneWeatherAuto();
  }
  if (idx === 3) {
    blShowSettingsSection(blSettingsTab);
  }
}

async function blSendFirebaseCmd(payload) {
  const fbBase = blGetFirebaseBase();
  const body = Object.assign({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  }, payload);
  const res = await blFetchWithTimeout(fbBase + '/cmds.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }, 6000);
  if (!res.ok) throw new Error(`Firebase HTTP ${res.status}`);
  return res;
}

async function blFetch(path, options = {}) {
  const base = getBedlightApiBase();
  const opts = Object.assign({}, options);
  opts.headers = blAuthHeaders(options.headers);
  const res = await blFetchWithTimeout(base + '/api/' + path, opts, 8000);
  if (res.status === 401) {
    throw new Error('HTTP 401: Thiếu hoặc sai Device Token (Cài đặt -> Server & IP)');
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

function blCoerceIntFields(obj, keys) {
  const out = Object.assign({}, obj);
  keys.forEach((k) => {
    if (out[k] !== undefined && out[k] !== null && out[k] !== '') {
      const n = Number(out[k]);
      if (Number.isFinite(n)) out[k] = Math.round(n);
    }
  });
  return out;
}

async function blPostForm(path, obj) {
  if (getBedlightTransportMode() === 'direct' && blWs && blWs.readyState === WebSocket.OPEN) {
    let wsPayload = null;
    if (path === 'control') wsPayload = Object.assign({ type: 'ctrl' }, blCoerceIntFields(obj, ['lamp', 'fan', 'action', 'fft_br', 'fft_spd', 'fft_theme']));
    else if (path === 'scene') wsPayload = { type: 'scene', scene: String(obj.scene || '') };
    else if (path === 'sleeptimer') wsPayload = { type: 'sleep', min: Number(obj.min || 0) };
    else if (path === 'screen') wsPayload = Object.assign({ type: 'screen', cmd: String(obj.cmd || '') }, obj.val !== undefined ? { val: Number(obj.val) } : {});
    if (wsPayload) {
      try {
        blWs.send(JSON.stringify(wsPayload));
        return { ok: true, via: 'ws' };
      } catch (e) {}
    }
  }
  if (getBedlightTransportMode() === 'firebase') {
    if (path === 'control') {
      return blSendFirebaseCmd(Object.assign({ op: 'control' }, blCoerceIntFields(obj, ['lamp', 'fan', 'action', 'fft_br', 'fft_spd', 'fft_theme'])));
    }
    if (path === 'scene') return blSendFirebaseCmd({ op: 'scene', scene: obj.scene });
    if (path === 'sleeptimer') return blSendFirebaseCmd({ op: 'sleeptimer', min: Number(obj.min || 0) });
    if (path === 'screen') return blSendFirebaseCmd(Object.assign({ op: 'screen' }, blCoerceIntFields(obj, ['val'])));
    if (path === 'settings') return blSendFirebaseCmd(Object.assign({ op: 'settings' }, blCoerceIntFields(obj, ['reset', 'resetCal', 'maxDist', 'offDelay', 'nightBr', 'fftDayBr', 'fftEveBr', 'fftNightBr', 'fftUnlockLvl', 'fftMaxMa', 'eveHour', 'eveMin', 'nigHour', 'nigMin', 'curHour', 'curMin', 'wakHour', 'wakMin', 'lcdBrAct', 'lcdBrDim', 'lcdDimSec', 'fanCliEn', 'fanTempOnX10', 'fanCo2On', 'fanSlpEn', 'sleepMinDist', 'sleepMaxDist', 'sleepMoveMax', 'sleepMaxLampBr', 'sleepMinDur', 'sleepDayNap', 'luxLampAuto', 'luxFftAuto', 'luxSleepAssist', 'luxDarkTh', 'luxBrightTh', 'luxSleepBrightVeto', 'luxLampK10', 'luxLampK25_10', 'luxLampK50_10', 'luxLampK75_10', 'luxFftK10', 'luxLearnMode', 'luxLearnDwellSec', 'luxCrossfadeMin', 'luxRespSpeed', 'luxFftUseAmbLux'])));
    if (path === 'lux/calibrate') return blSendFirebaseCmd({ op: 'lux_calibrate' });
    if (path === 'lux/learn') return blSendFirebaseCmd({ op: 'lux_learn', act: String(obj.act || '') });
    if (path === 'sleep/dismiss') return blSendFirebaseCmd({ op: 'sleep_dismiss' });
    if (path === 'sleep_sessions/delete') return blSendFirebaseCmd({ op: 'sleep_session_delete', startTS: String(obj.startTS || ''), endTS: String(obj.endTS || '') });
    if (path === 'slots') return blSendFirebaseCmd(Object.assign({ op: 'slots' }, blCoerceIntFields(obj, ['s0', 's1', 's2', 's3', 's4'])));
    if (path === 'location') return blSendFirebaseCmd({ op: 'location', lat: String(obj.lat || ''), lon: String(obj.lon || ''), name: String(obj.name || '') });
    if (path === 'ir/action') {
      const idxNum = (obj.idx !== undefined && obj.idx !== null && obj.idx !== '') ? Number(obj.idx) : undefined;
      const r = await blSendFirebaseCmd({ op: 'ir_action', op2: obj.op, idx: idxNum, hex: obj.hex });
      setTimeout(() => blLoadIrList(), 900);
      return r;
    }
    if (path === 'gifs/play') return blSendFirebaseCmd({ op: 'gif_play', name: obj.name });
    if (path === 'logs/clear') return blSendFirebaseCmd({ op: 'logs_clear', scope: obj.scope || 'raw' });
    if (path === 'scd40/calibrate') return blSendFirebaseCmd({ op: 'scd40_frc' });
    if (path === 'scd40/reinit') return blSendFirebaseCmd({ op: 'scd40_reinit' });
    if (path === 'scd40/selftest') return blSendFirebaseCmd({ op: 'scd40_selftest' });
    if (path === 'health/clear') return blSendFirebaseCmd({ op: 'health_clear' });
    if (path === 'gifs/delete') {
      alert('Xóa file GIF trên thẻ SD chỉ thực hiện khi mở trực tiếp http://' + getBedlightFallbackHost() + ' trong Wi-Fi nhà.');
      return { ok: false };
    }
  }
  const body = new URLSearchParams(obj).toString();
  const res = await blFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  setTimeout(() => blRefreshStatus(false), 150);
  return res;
}

function blCtrl(p) { return blPostForm('control', blCoerceIntFields(p, ['lamp', 'fan', 'action', 'fft_br', 'fft_spd', 'fft_theme'])); }
function blScene(s) { return blPostForm('scene', { scene: s }); }
function blSetSleep(m) { return blPostForm('sleeptimer', { min: Number(m || 0) }); }
function blScr(c, v) { return blPostForm('screen', v !== undefined ? { cmd: c, val: Number(v) } : { cmd: c }); }

function blOnSlide(key, val) {
  const numVal = Number(val);
  blSliderHoldUntil[key] = Date.now() + 2000;
  if (key === 'lamp') {
    if (blEl('blLampPct')) blEl('blLampPct').textContent = Math.round(numVal * 100 / 255) + '%';
    blSetSliderFill(blEl('blLampSlider'), numVal);
  }
  if (key === 'fft_br') {
    if (blEl('blFftBrLbl')) blEl('blFftBrLbl').textContent = numVal;
    blSetSliderFill(blEl('blFftBr'), numVal);
  }
  if (key === 'fft_spd') {
    if (blEl('blFftSpdLbl')) blEl('blFftSpdLbl').textContent = numVal + '%';
    blSetSliderFill(blEl('blFftSpd'), numVal);
  }
  const throttleMs = (getBedlightTransportMode() === 'firebase') ? 220 : 65;
  const now = Date.now();
  const sendNow = () => {
    const p = {};
    p[key] = numVal;
    blCtrl(p);
  };
  if (now - blSlideAt >= throttleMs) {
    blSlideAt = now;
    sendNow();
  }
  if (blSlideTailTimer) clearTimeout(blSlideTailTimer);
  blSlideTailTimer = setTimeout(() => {
    blSlideTailTimer = null;
    blSlideAt = Date.now();
    sendNow();
  }, throttleMs + 40);
}

function blCommitSlide(key, val) {
  const numVal = Number(val);
  blSliderHoldUntil[key] = Date.now() + 2000;
  if (blSlideTailTimer) {
    clearTimeout(blSlideTailTimer);
    blSlideTailTimer = null;
  }
  const p = {};
  p[key] = numVal;
  blCtrl(p);
}

function blUpdateHeaderChip(d, online) {
  const chip = blEl('blHeaderBadge');
  if (!chip) return;
  if (online && d) {
    const tStr = d.wxValid ? ` ${Number(d.temp).toFixed(1)}°C` : '';
    chip.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block"></span><span>${tStr || 'Online'}</span>`;
    chip.className = 'inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono';
  } else {
    chip.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-slate-500 inline-block"></span>`;
    chip.className = 'inline-flex items-center text-[10px] px-1 py-0.5 rounded-full bg-slate-800 text-slate-400';
  }
}

function blApplyStatus(d, isOnline = true) {
  if (!d || typeof d.lamp === 'undefined') return;
  blLastStatus = d;
  if (d.ip) {
    localStorage.setItem('ee_bedlight_last_ip', d.ip);
    const lanLink = blEl('blLanFallbackLink');
    if (lanLink) lanLink.href = 'http://' + d.ip;
  }
  blUpdateHeaderChip(d, isOnline);

  if (!blDomBuilt) return;
  if (blEl('blTopMeta')) blEl('blTopMeta').textContent = `${d.time || '--:--:--'} · ${d.rssi}dBm · ${d.sd ? 'SD' : 'NoSD'} · ${d.ip || ''}`;

  const ab = blEl('blAutoModeBtn');
  if (ab) {
    const autoOn = d.autoMode !== false;
    ab.setAttribute('aria-checked', autoOn ? 'true' : 'false');
  }
  const btm = blEl('blBedTempManBtn');
  if (btm) {
    btm.setAttribute('aria-checked', d.bedTempManual ? 'true' : 'false');
  }
  const fbBtn = blEl('blFftAutoBtn');
  if (fbBtn) {
    const fftAutoOn = d.fftAutoMode !== false;
    fbBtn.setAttribute('aria-checked', fftAutoOn ? 'true' : 'false');
  }
  const ftm = blEl('blFftTempManBtn');
  if (ftm) {
    ftm.setAttribute('aria-checked', d.fftTempManual ? 'true' : 'false');
  }

  const rb = blEl('blRadarBadge');
  if (rb) {
    rb.textContent = d.radar ? `CÓ NGƯỜI (${d.dist}cm)` : (d.cd >= 0 ? `TẮT SAU ${d.cd}s` : 'PHÒNG TRỐNG');
    rb.className = `text-[11px] px-2.5 py-0.5 rounded-full border font-medium ${d.radar ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-400'}`;
  }

  if (blEl('blCfgLiveDist')) blEl('blCfgLiveDist').textContent = `Radar: ${d.radar ? d.dist + 'cm' : 'Trống'}`;
  const maxD = Math.max(0, Number(d.settings?.maxDist ?? 250));
  if (blEl('blRadarFill')) blEl('blRadarFill').style.width = Math.min(100, (d.dist * 100) / 600) + '%';
  if (blEl('blRadarMark')) blEl('blRadarMark').style.left = Math.min(100, (maxD * 100) / 600) + '%';
  if (blEl('blRadarDistTxt')) blEl('blRadarDistTxt').textContent = `${d.dist} cm / Ngưỡng ${maxD} cm`;

  const lampPctNum = Math.round(Math.max(0, Math.min(255, Number(d.lamp || 0))) * 100 / 255);
  const lampTile = blEl('blLampToggleTile');
  if (lampTile) lampTile.classList.toggle('bl-tile-amber-on', Number(d.lamp || 0) > 0);
  if (blEl('blLampVal')) {
    const luxTag = (d.room && d.room.lampManualLuxFollow) ? ' · Bám Lux' : '';
    blEl('blLampVal').textContent = d.lamp > 0 ? `${lampPctNum}% (${d.lamp})${luxTag}` : 'TẮT';
    blEl('blLampVal').className = d.lamp > 0 ? 'text-xs text-amber-300 tabular-nums' : 'text-xs text-slate-400 tabular-nums';
  }
  if (Date.now() >= blSliderHoldUntil.lamp) {
    if (blEl('blLampPct')) blEl('blLampPct').textContent = `${lampPctNum}%`;
    const sl = blEl('blLampSlider');
    if (sl) {
      if (typeof document === 'undefined' || document.activeElement !== sl) sl.value = d.lamp;
      blSetSliderFill(sl, sl.value);
    }
  }

  const fanTile = blEl('blFanToggleTile');
  if (fanTile) fanTile.classList.toggle('bl-tile-sky-on', !!d.fan);
  const fanIco = blEl('blFanIcon');
  if (fanIco) fanIco.classList.toggle('bl-fan-spin', !!d.fan);
  if (blEl('blFanVal')) {
    blEl('blFanVal').textContent = d.fan ? 'ĐANG BẬT' : 'TẮT';
    blEl('blFanVal').className = d.fan ? 'text-xs text-sky-300' : 'text-xs text-slate-400';
  }

  const sm = blEl('blSleepMeta');
  if (sm) {
    sm.textContent = d.sleepRemSec >= 0 ? `Còn ${Math.floor(d.sleepRemSec / 60)}p ${d.sleepRemSec % 60}s` : 'Hẹn giờ: Tắt';
    sm.className = `inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border transition select-none ${d.sleepRemSec >= 0 ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:border-slate-500'}`;
  }

  const fb = blEl('blFftBadge');
  if (fb) {
    let badgeTxt = 'NGOẠI TUYẾN';
    if (d.fftOnline) {
      if (d.fftOn && d.fftHealthOk) {
        badgeTxt = `BẬT · ${Number(d.fftEstMa || 0)}mA · HW ${Number(d.fftHwBr || 0)}`;
      } else {
        badgeTxt = d.fftOn ? 'TRỰC TUYẾN (BẬT)' : 'TRỰC TUYẾN (TẮT)';
      }
    }
    fb.textContent = badgeTxt;
    fb.className = `text-[11px] px-2.5 py-0.5 rounded-full border font-mono ${d.fftOnline ? (d.fftOn ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300') : 'bg-amber-500/15 border-amber-500/40 text-amber-300'}`;
  }
  const fftTile = blEl('blFftPowerTile');
  if (fftTile) fftTile.classList.toggle('bl-tile-cyan-on', !!(d.fftOnline && d.fftOn));

  const fftModeTxt = d.fftTempManual ? 'THỦ CÔNG TẠM (1H)' : ((d.room && d.room.fftManualLuxFollow && d.fftOn) ? 'BÁM LUX (TAY)' : (d.fftMode == 2 ? (d.fftOn ? 'TỰ ĐỘNG SYNC' : 'TỰ ĐỘNG (TẮT)') : (d.fftMode == 1 ? (d.fftAutoMode !== false ? 'THỦ CÔNG (TẠM)' : 'THỦ CÔNG') : 'TẮT')));
  if (blEl('blFftMode')) blEl('blFftMode').textContent = fftModeTxt;
  const blThemeLabels = ['0: F1', '1: Lửa', '2: Mưa', '3: Sóng', '4: Nyan', '5: Bánh kem', '6: Sao băng', '7: Phòng ngủ'];
  if (blEl('blFftTheme')) blEl('blFftTheme').textContent = blThemeLabels[d.fftTheme] || `Chủ đề ${d.fftTheme}`;
  if (blEl('blFanAutoLbl')) blEl('blFanAutoLbl').textContent = `Auto Quạt: ${d.fanAutoReason || '--'}`;
  if (blEl('blFanCliBadge')) blEl('blFanCliBadge').textContent = d.fanAutoReason || '--';
  if (blEl('blRoomBadge')) {
    const rm = d.room || {};
    const ok = !!rm.valid;
    const envOnline = ok || (rm.ageSec !== undefined && Number(rm.ageSec) < 15);
    const co2 = ok ? Number(rm.co2 || 0) : 0;
    const rb2 = blEl('blRoomBadge');
    rb2.textContent = (envOnline && rm.scdFail) ? 'SCD40 LỖI!' : ((envOnline && rm.scdStale) ? 'PHỤC HỒI CO2' : (!ok ? 'CHỜ DỮ LIỆU' : (co2 >= 1200 ? 'CO2 CAO!' : (co2 >= 800 ? 'HƠI BÍ' : 'THOÁNG MÁT'))));
    rb2.className = `text-[11px] px-2.5 py-0.5 rounded-full border font-medium ${(envOnline && rm.scdFail) ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : ((envOnline && rm.scdStale) ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : (!ok ? 'bg-slate-900 border-slate-700 text-slate-400' : (co2 >= 1200 ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : (co2 >= 800 ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'))))}`;
    if (blEl('blRoomTemp')) blEl('blRoomTemp').textContent = (ok && rm.hasTemp) ? `${Number(rm.temp).toFixed(1)} °C` : '--';
    if (blEl('blRoomHum')) blEl('blRoomHum').textContent = (ok && Number(rm.hum) > 0) ? `${Number(rm.hum).toFixed(1)} %` : '--';
    const co2El = blEl('blRoomCo2');
    if (co2El) {
      co2El.textContent = co2 > 0 ? `${co2} ppm` : ((envOnline && rm.scdFail) ? 'Lỗi ST' : ((envOnline && rm.scdStale) ? 'Phục hồi...' : ((envOnline && rm.scdZero) ? '0 ppm' : '--')));
      co2El.className = `text-lg font-bold tabular-nums mt-0.5 ${co2 >= 1200 || (envOnline && rm.scdFail) ? 'text-rose-400' : (co2 >= 800 || (envOnline && (rm.scdStale || rm.scdZero)) ? 'text-amber-300' : (co2 > 0 ? 'text-emerald-300' : 'text-white'))}`;
    }

    const mkChip = (name, st, warn = false, bad = false) => `<span class="px-1.5 py-0.5 rounded border ${bad ? 'bg-rose-500/15 border-rose-500/40 text-rose-300' : (warn ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : (st ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-500'))}">${name}</span>`;
    const scdChipTxt = rm.scdFail ? 'SCD40:LỖI' : (rm.scdZero ? 'SCD40:0' : (rm.scdStale ? 'SCD40:PHỤC HỒI' : 'SCD40'));
    const allChipsHtml =
      mkChip('SHT45', !!rm.shtOk) +
      mkChip(scdChipTxt, !!rm.scdOk && !rm.scdStale && !rm.scdZero && !rm.scdFail, !!(rm.scdStale || rm.scdZero), !!rm.scdFail) +
      mkChip(rm.rtcValid ? 'DS3231' : (rm.rtcOk ? 'RTC:0' : 'DS3231'), !!rm.rtcValid, !!rm.rtcOk && !rm.rtcValid) +
      mkChip('PAJ7620', !!rm.pajOk) +
      mkChip('VEML7700', !!rm.vemlOk);
    if (blEl('blDiagI2cSensors')) blEl('blDiagI2cSensors').innerHTML = allChipsHtml;

    const alertBar = blEl('blRoomSensorAlertBar');
    const alertChips = blEl('blRoomSensorAlertChips');
    if (alertBar && alertChips) {
      const faults = [];
      if (envOnline || ok) {
        if (!rm.shtOk) faults.push(mkChip('SHT45:OFF', false, false, true));
        if (!rm.scdOk || rm.scdStale || rm.scdZero || rm.scdFail) {
          faults.push(mkChip(rm.scdFail ? 'SCD40:LỖI' : (rm.scdZero ? 'SCD40:0' : (rm.scdStale ? 'SCD40:PHỤC HỒI' : 'SCD40:OFF')), false, !rm.scdFail, !!rm.scdFail || !rm.scdOk));
        }
        if (!rm.rtcValid) faults.push(mkChip(rm.rtcOk ? 'RTC:0' : 'DS3231:OFF', false, !!rm.rtcOk, !rm.rtcOk));
        if (!rm.pajOk) faults.push(mkChip('PAJ7620:OFF', false, true, false));
        if (!rm.vemlOk) faults.push(mkChip('VEML7700:OFF', false, true, false));
      }
      if (faults.length) {
        alertChips.innerHTML = faults.join('');
        alertBar.classList.remove('hidden');
      } else {
        alertBar.classList.add('hidden');
      }
    }

    if (blEl('blRoomLux')) {
      const hasV = !!rm.vemlOk;
      const amb = Number(rm.lux || 0);
      const rawL = Number(rm.rawLux || 0);
      blEl('blRoomLux').textContent = hasV ? `${amb >= 100 ? Math.round(amb) : amb.toFixed(1)} Lx` : '--';
      blEl('blRoomLux').className = `text-lg font-bold tabular-nums mt-0.5 ${hasV ? (amb <= (d.settings?.luxDarkTh ?? 15) ? 'text-indigo-300' : (amb >= (d.settings?.luxBrightTh ?? 100) ? 'text-cyan-200' : 'text-yellow-300')) : 'text-slate-400'}`;
      if (blEl('blRoomLuxSub')) blEl('blRoomLuxSub').textContent = hasV ? `Thô: ${rawL.toFixed(1)} Lx${Number(d.settings?.luxLampK10 || 0) === 0 ? ' · Chưa calib' : ''}` : 'Chưa thấy 0x10';
    }
    if (blEl('blLuxLiveBadge')) {
      const hasV = !!rm.vemlOk;
      const amb = Number(rm.lux || 0);
      const fftLx = Number(rm.fftLux ?? rm.lux ?? 0);
      blEl('blLuxLiveBadge').textContent = hasV
        ? `Nền: ${amb.toFixed(1)} Lx (${rm.lampTargetPct ?? '--'}%) · FFT: ${fftLx.toFixed(1)} Lx (${rm.fftTargetPct ?? '--'}%)`
        : 'Chưa thấy VEML7700 (0x10)';
    }
    if (typeof blUpdateLuxCurveLiveDots === 'function') blUpdateLuxCurveLiveDots(d);
    if (typeof blUpdateLuxLearnOverlay === 'function') blUpdateLuxLearnOverlay(d);
    if (typeof blSyncLuxCurvesIfServerChanged === 'function') blSyncLuxCurvesIfServerChanged(d);
    if (blSubTab === 3 && blSettingsTab === 'auto' && typeof blLoadLuxCustomPresets === 'function') blLoadLuxCustomPresets();
    if (blEl('blLuxCalBanner')) {
      const banner = blEl('blLuxCalBanner');
      const stCal = Number(rm.luxCalState || 0);
      const uncal = !!rm.vemlOk && Number(d.settings?.luxLampK10 || 0) === 0;
      if (stCal === 1) {
        banner.textContent = `⏳ Đang hiệu chuẩn: ${rm.luxCalMsg || 'Vui lòng chờ ~10s...'}`;
        banner.className = 'px-3 py-2 rounded-xl border text-xs bg-cyan-950/60 border-cyan-500/50 text-cyan-200';
      } else if (stCal === 3) {
        banner.textContent = `⚠ Hiệu chuẩn thất bại / đã hủy: ${rm.luxCalMsg || '--'}`;
        banner.className = 'px-3 py-2 rounded-xl border text-xs bg-rose-950/50 border-rose-500/40 text-rose-200';
      } else if (stCal === 2 && rm.luxCalMsg) {
        banner.textContent = `✅ ${rm.luxCalMsg}`;
        banner.className = 'px-3 py-2 rounded-xl border text-xs bg-emerald-950/50 border-emerald-500/40 text-emerald-200';
      } else if (uncal) {
        banner.textContent = '⚠ Chưa có hệ số bù đèn (kDen = 0). Hãy tắt đèn trần phòng rồi bấm "Tự hiệu chuẩn 1 chạm (~10s)" để Full Adaptive Dimming hoạt động chuẩn nhất.';
        banner.className = 'px-3 py-2 rounded-xl border text-xs bg-amber-950/50 border-amber-500/40 text-amber-200';
      } else {
        banner.className = 'hidden px-3 py-2 rounded-xl border text-xs';
      }
    }
  }
  if (Date.now() >= blHomeLocOverrideUntilMs && d.lat && d.lon) {
    const nextHome = {
      lat: String(d.lat),
      lon: String(d.lon),
      name: String(d.locName || blHomeLoc.name || BL_DEFAULT_HOME_LOC.name)
    };
    const changed = nextHome.lat !== blHomeLoc.lat || nextHome.lon !== blHomeLoc.lon || nextHome.name !== blHomeLoc.name;
    blHomeLoc = nextHome;
    if (changed) {
      try { localStorage.setItem('ee_bedlight_home_loc', JSON.stringify(blHomeLoc)); } catch (e) {}
    }
    if (blEl('blHomeWxName')) blEl('blHomeWxName').textContent = blHomeLoc.name;
    if (blPhoneLastCoords && blEl('blPhoneWxMeta')) {
      const distTxt = blFormatDistFromHome(blPhoneLastCoords.lat, blPhoneLastCoords.lon);
      const tStr = new Date(blPhoneLastCoords.updatedAt).toLocaleTimeString('vi-VN');
      blEl('blPhoneWxMeta').textContent = `${blPhoneLastCoords.lat.toFixed(4)}, ${blPhoneLastCoords.lon.toFixed(4)} (±${Math.round(blPhoneLastCoords.accuracy || 0)}m) · ${distTxt} · ${tStr}`;
    }
  }
  const homeRainBanner = blEl('blHomeRainBanner');
  if (homeRainBanner) {
    const rp = Number(d.rainAlertPct || 0);
    if (rp >= 70) {
      homeRainBanner.textContent = `Cảnh báo mưa sắp tới tại nhà (3h tới): xác suất ${rp}% — nhớ mang áo mưa / đóng cửa sổ!`;
      homeRainBanner.classList.remove('hidden');
    } else if (!homeRainBanner.dataset.wxSource) {
      homeRainBanner.classList.add('hidden');
    }
  }

  const trackWrap = blEl('blFftTrackWrap');
  const trackText = String(d.fftTrack || '').trim();
  if (blEl('blFftTrack')) blEl('blFftTrack').textContent = trackText || '--';
  if (trackWrap) trackWrap.classList.toggle('hidden', !trackText || trackText === '--');

  if (Date.now() >= blSliderHoldUntil.fft_br) {
    if (blEl('blFftBrLbl')) blEl('blFftBrLbl').textContent = d.fftBr;
    const fbr = blEl('blFftBr');
    if (fbr) {
      if (typeof document === 'undefined' || document.activeElement !== fbr) fbr.value = d.fftBr;
      blSetSliderFill(fbr, fbr.value);
    }
  }
  if (Date.now() >= blSliderHoldUntil.fft_spd) {
    if (blEl('blFftSpdLbl')) blEl('blFftSpdLbl').textContent = d.fftSpd + '%';
    const fsp = blEl('blFftSpd');
    if (fsp) {
      if (typeof document === 'undefined' || document.activeElement !== fsp) fsp.value = d.fftSpd;
      blSetSliderFill(fsp, fsp.value);
    }
  }

  const fftCfgBadge = blEl('blFftCfgBadge');
  if (fftCfgBadge) {
    fftCfgBadge.textContent = d.fftOnline ? (d.fftOn ? 'ON' : 'OFF') : 'OFFLINE';
    fftCfgBadge.className = `text-[11px] px-2.5 py-0.5 rounded-full border ${d.fftOnline ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'}`;
    if (blEl('blFftCfgOnline')) blEl('blFftCfgOnline').textContent = d.fftOnline ? 'Đã kết nối' : 'Mất kết nối';
    if (blEl('blFftCfgMode')) blEl('blFftCfgMode').textContent = fftModeTxt;
    if (blEl('blFftCfgTheme')) blEl('blFftCfgTheme').textContent = blThemeLabels[d.fftTheme] || `Chủ đề ${d.fftTheme}`;
    if (blEl('blFftCfgManBr')) blEl('blFftCfgManBr').textContent = `${d.fftBr} (${Math.round(d.fftBr * 100 / 255)}%)`;
    if (blEl('blFftCfgHwBr')) {
      const hOn = !!d.fftHealthOk;
      const hw = Number(d.fftHwBr || 0), est = Number(d.fftEstMa || 0), sc = Number(d.fftScalePct || 100);
      const cap = Number((d.settings && d.settings.fftMaxMa) || 1800);
      blEl('blFftCfgHwBr').textContent = hOn ? `${hw}/255 (${Math.round(hw * 100 / 255)}%)` : '--';
      blEl('blFftCfgMaLive').textContent = hOn ? `${est} / ${cap} mA (${sc}%)` : '--';
    }
    if (blEl('blCFftSpdPct')) blEl('blCFftSpdPct').textContent = d.fftSpd + '%';
    const spdIn = blEl('blCFftSpdIn');
    if (spdIn && (typeof document === 'undefined' || document.activeElement !== spdIn)) spdIn.value = d.fftSpd;
    const fcab = blEl('blFftCfgAutoBtn');
    if (fcab) {
      const fon = d.fftAutoMode !== false;
      fcab.textContent = fon ? 'Tự động FFT: ĐANG BẬT' : 'Tự động FFT: ĐANG TẮT';
      fcab.className = fon
        ? 'px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition'
        : 'px-3.5 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 font-semibold transition';
    }
  }

  const thWrap = blEl('blThemeBtns');
  if (thWrap && thWrap.children) {
    Array.from(thWrap.children).forEach((b, i) => {
      const active = !!(d.fftOnline && d.fftTheme === i);
      b.className = `bl-theme-tile px-2 py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? 'bl-theme-active' : ''}`;
    });
  }

  if (blEl('blTabMeta')) blEl('blTabMeta').textContent = `Tab ${d.curTab}${d.screenBlanked ? ' (LCD Tắt)' : ''}`;
  if (blEl('blPinBtn')) blEl('blPinBtn').textContent = d.gifPinned ? 'Bỏ ghim GIF' : 'Ghim GIF';
  if (blEl('blHudBtn')) blEl('blHudBtn').textContent = d.gifHud ? 'Ẩn HUD' : 'Hiện HUD';
  if (blEl('blSdStat')) blEl('blSdStat').textContent = d.sd ? 'Đã kết nối' : 'Đã ngắt / Không có';
  if (blEl('blSdCap')) blEl('blSdCap').textContent = d.sd ? `${d.sdUsedMb} / ${d.sdTotalMb} MB` : '--';
  if (blEl('blSdBarFill')) {
    const sdPct = (d.sd && Number(d.sdTotalMb) > 0) ? Math.min(100, Math.round((Number(d.sdUsedMb || 0) * 100) / Number(d.sdTotalMb))) : 0;
    blEl('blSdBarFill').style.width = `${sdPct}%`;
  }
  if (blEl('blSdBtn')) blEl('blSdBtn').textContent = d.sd ? 'Tháo Thẻ SD' : 'Đọc lại Thẻ SD';

  const nextWxViewIdx = (d.wxViewIdx !== undefined && d.wxViewIdx !== null) ? Number(d.wxViewIdx) : -1;
  if (nextWxViewIdx !== blLcdWxViewIdx) {
    blLcdWxViewIdx = nextWxViewIdx;
    const hBadge = blEl('blHomeLcdBadge');
    if (hBadge) hBadge.classList.toggle('hidden', blLcdWxViewIdx !== 0);
    if (blEl('blFavGrid') && typeof blRenderFavGrid === 'function') blRenderFavGrid();
  }

  if (d.settings) {
    if (d.settings.fanTempOn != null) blLastThresholds.fanTempOn = Number(d.settings.fanTempOn) || 28.5;
    if (d.settings.fanCo2On != null) blLastThresholds.fanCo2On = Number(d.settings.fanCo2On) || 1000;
    if (d.settings.maxDist != null) blLastThresholds.maxDist = Number(d.settings.maxDist) || 250;
    if (d.settings.sleepMinDist != null) blLastThresholds.sleepMinDist = Number(d.settings.sleepMinDist) || 0;
    if (d.settings.sleepMaxDist != null) blLastThresholds.sleepMaxDist = Number(d.settings.sleepMaxDist) || 0;
  }
  if (blEl('blSleepStateBadge')) {
    const slp = d.sleep || {};
    const st = Number(slp.state || 0);
    const stLabel = st === 2 ? 'ĐANG NGỦ' : (st === 1 ? 'ĐANG VÀO GIẤC' : (st === 3 ? 'CHỜ XÁC NHẬN THỨC' : 'ĐANG THỨC'));
    const stCls = st === 2 ? 'bg-purple-500/20 border-purple-400 text-purple-200'
                : (st === 1 ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                : (st === 3 ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-slate-800 border-slate-700 text-slate-300'));
    const badge = blEl('blSleepStateBadge');
    badge.textContent = stLabel;
    badge.className = `px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${stCls}`;
    const dm = Number(slp.durMin || 0);
    const dh = Math.floor(dm / 60), dr = dm % 60;
    if (blEl('blSleepDurTxt')) blEl('blSleepDurTxt').textContent = st > 0 ? `${dh > 0 ? dh + 'g ' + dr + 'p' : dr + 'p'}${st >= 2 && slp.stillPct != null ? ' · Yên ' + slp.stillPct + '%' : ''}` : (slp.dismissRemMin > 0 ? `Khóa ${slp.dismissRemMin}p` : '--');
    if (blEl('blSleepLiveReason')) blEl('blSleepLiveReason').textContent = slp.reason || '--';
    const rsLbl = d.radarState === 2 ? 'STATIC' : (d.radarState === 1 ? 'MOVING' : (d.radarState === 3 ? 'BOTH' : 'NONE'));
    if (blEl('blSleepLiveRadar')) blEl('blSleepLiveRadar').textContent = `Radar: ${d.radar ? d.dist + 'cm' : 'Trống'} (${rsLbl}) · MoveEng=${d.radarMoveEng ?? 0} · StatEng=${d.radarStatEng ?? 0} · FFT=${d.fftViz ? 'Nhảy nhạc' : 'Tĩnh'}`;
    if (blEl('blSleepDismissBtn')) blEl('blSleepDismissBtn').classList.toggle('hidden', !(st > 0));
  }
  if (!blCfgInit && d.settings && Date.now() >= blCfgHoldUntilMs) {
    blCfgInit = true;
    const fmtHM = (h, m) => String(Math.max(0, Math.min(23, Number(h) || 0))).padStart(2, '0') + ':' + String(Math.max(0, Math.min(59, Number(m) || 0))).padStart(2, '0');
    if (blEl('blCMaxDist')) blEl('blCMaxDist').value = d.settings.maxDist;
    if (blEl('blCOffDelay')) blEl('blCOffDelay').value = d.settings.offDelay;
    if (blEl('blCNightBr')) blEl('blCNightBr').value = d.settings.nightBr;
    if (blEl('blCEveT')) blEl('blCEveT').value = fmtHM(d.settings.eveHour, d.settings.eveMin ?? 0);
    if (blEl('blCNigT')) blEl('blCNigT').value = fmtHM(d.settings.nigHour, d.settings.nigMin ?? 0);
    if (blEl('blCCurT')) blEl('blCCurT').value = fmtHM(d.settings.curHour, d.settings.curMin ?? 0);
    if (blEl('blCWakT')) blEl('blCWakT').value = fmtHM(d.settings.wakHour, d.settings.wakMin ?? 0);
    if (blEl('blCLcdBrAct')) blEl('blCLcdBrAct').value = d.settings.lcdBrAct ?? 220;
    if (blEl('blCLcdBrDim')) blEl('blCLcdBrDim').value = d.settings.lcdBrDim ?? 15;
    if (blEl('blCLcdDimSec')) blEl('blCLcdDimSec').value = d.settings.lcdDimSec ?? 25;
    if (blEl('blCFftEveBr')) {
      const fe = d.settings.fftEveBr ?? 80, fn = d.settings.fftNightBr ?? 8;
      if (blEl('blCFftUnlock')) blEl('blCFftUnlock').value = d.settings.fftUnlockLvl ?? 0;
      if (blEl('blCFftMaxMa')) blEl('blCFftMaxMa').value = d.settings.fftMaxMa ?? 1800;
      if (blEl('blCFftDayBr')) blEl('blCFftDayBr').value = d.settings.fftDayBr ?? 80;
      blEl('blCFftEveBr').value = fe;
      if (blEl('blCFftNightBr')) blEl('blCFftNightBr').value = fn;
      if (typeof blFftLimitsUpd === 'function') blFftLimitsUpd();
      const pctTxt = (v) => Number(v) === 0 ? 'Tắt' : Math.round(Number(v) * 100 / 255) + '%';
      if (blEl('blFftSchedSummary')) {
        blEl('blFftSchedSummary').textContent = `Khung giờ: Ngày ${pctTxt(blEl('blCFftDayBr')?.value)} (${fmtHM(d.settings.wakHour, d.settings.wakMin ?? 0)}→${fmtHM(d.settings.eveHour, d.settings.eveMin ?? 0)}) | Tối ${pctTxt(blEl('blCFftEveBr')?.value)} (${fmtHM(d.settings.eveHour, d.settings.eveMin ?? 0)}→${fmtHM(d.settings.nigHour, d.settings.nigMin ?? 0)}) | Đêm ${pctTxt(blEl('blCFftNightBr')?.value)} (${fmtHM(d.settings.nigHour, d.settings.nigMin ?? 0)}→${fmtHM(d.settings.curHour, d.settings.curMin ?? 0)})`;
      }
      if (blEl('blFftCfgSaveMsg')) {
        if (d.settings.fftUnlockLvl === undefined || d.settings.fftMaxMa === undefined) {
          blEl('blFftCfgSaveMsg').textContent = '⚠ Bedlight đang chạy firmware cũ (chưa hỗ trợ Mở khóa / mA / Độ sáng ngày thực) — hãy nạp OTA 2 mạch khi ở nhà.';
        } else if (blEl('blFftCfgSaveMsg').textContent.indexOf('đang đồng bộ') >= 0) {
          blEl('blFftCfgSaveMsg').textContent = 'Đã lưu & đồng bộ cài đặt FFT!';
        }
      }
    }
    if (blEl('blCFanCliEn')) {
      blEl('blCFanCliEn').checked = d.settings.fanCliEn !== false;
      if (blEl('blCFanSlpEn')) blEl('blCFanSlpEn').checked = !!d.settings.fanSlpEn;
      if (blEl('blCFanTempOn')) blEl('blCFanTempOn').value = Number(d.settings.fanTempOn ?? 28.5).toFixed(1);
      if (blEl('blCFanCo2On')) blEl('blCFanCo2On').value = Number(d.settings.fanCo2On ?? 1000);
    }
    if (blEl('blCSlpMinDist')) {
      blEl('blCSlpMinDist').value = d.settings.sleepMinDist ?? 0;
      if (blEl('blCSlpMaxDist')) blEl('blCSlpMaxDist').value = d.settings.sleepMaxDist ?? 0;
      if (blEl('blCSlpMoveMax')) blEl('blCSlpMoveMax').value = d.settings.sleepMoveMax ?? 20;
      if (blEl('blCSlpMaxLampBr')) blEl('blCSlpMaxLampBr').value = d.settings.sleepMaxLampBr ?? 12;
      if (blEl('blCSlpMinDur')) blEl('blCSlpMinDur').value = d.settings.sleepMinDur ?? 30;
      if (blEl('blCSlpDayNap')) blEl('blCSlpDayNap').checked = d.settings.sleepDayNap !== false;
    }
    if (blEl('blCLuxLampEn')) {
      blEl('blCLuxLampEn').checked = d.settings.luxLampAuto !== false;
      if (blEl('blCLuxFftEn')) blEl('blCLuxFftEn').checked = d.settings.luxFftAuto !== false;
      if (blEl('blCLuxSlpEn')) blEl('blCLuxSlpEn').checked = d.settings.luxSleepAssist !== false;
      if (blEl('blCLuxDark')) blEl('blCLuxDark').value = d.settings.luxDarkTh ?? 15;
      if (blEl('blCLuxBright')) blEl('blCLuxBright').value = d.settings.luxBrightTh ?? 100;
      if (blEl('blCLuxSlpBr')) blEl('blCLuxSlpBr').value = d.settings.luxSleepBrightVeto ?? 80;
      if (blEl('blCLuxKLamp')) blEl('blCLuxKLamp').value = ((Number(d.settings.luxLampK10 || 0)) / 10).toFixed(1);
      if (blEl('blCLuxK25')) blEl('blCLuxK25').value = ((Number(d.settings.luxLampK25_10 || 0)) / 10).toFixed(1);
      if (blEl('blCLuxK50')) blEl('blCLuxK50').value = ((Number(d.settings.luxLampK50_10 || 0)) / 10).toFixed(1);
      if (blEl('blCLuxK75')) blEl('blCLuxK75').value = ((Number(d.settings.luxLampK75_10 || 0)) / 10).toFixed(1);
      if (blEl('blCLuxCal4Summary')) {
        const k25 = ((Number(d.settings.luxLampK25_10 || 0)) / 10).toFixed(1);
        const k50 = ((Number(d.settings.luxLampK50_10 || 0)) / 10).toFixed(1);
        const k75 = ((Number(d.settings.luxLampK75_10 || 0)) / 10).toFixed(1);
        const k100 = ((Number(d.settings.luxLampK10 || 0)) / 10).toFixed(1);
        blEl('blCLuxCal4Summary').textContent = `25%: ${k25} · 50%: ${k50} · 75%: ${k75} · 100%: ${k100} Lx`;
      }
      if (blEl('blCLuxKFft')) blEl('blCLuxKFft').value = ((Number(d.settings.luxFftK10 || 0)) / 10).toFixed(1);
      if (blEl('blCLuxLearnMode')) blEl('blCLuxLearnMode').value = String(d.settings.luxLearnMode ?? 1);
      if (blEl('blCLuxCrossfade')) blEl('blCLuxCrossfade').value = String(d.settings.luxCrossfadeMin ?? 0);
      if (blEl('blCLuxRespSpeed')) blEl('blCLuxRespSpeed').value = String(d.settings.luxRespSpeed ?? 1);
      if (blEl('blCLuxFftAmb')) blEl('blCLuxFftAmb').value = d.settings.luxFftUseAmbLux ? '1' : '0';
      if (blEl('blCLuxDwellSec')) blEl('blCLuxDwellSec').value = String(d.settings.luxLearnDwellSec ?? 180);
      if (typeof blHydrateLuxCurves === 'function') {
        blHydrateLuxCurves(d.settings.luxLampCurve, d.settings.luxFftCurve, d.settings.luxLampNightCurve, d.settings.luxFftNightCurve);
      }
    }
    if (blEl('blLatIn')) blEl('blLatIn').value = d.lat;
    if (blEl('blLonIn')) blEl('blLonIn').value = d.lon;
    if (blEl('blLocNameIn')) blEl('blLocNameIn').value = d.locName || BL_DEFAULT_HOME_LOC.name;
    if (d.slots) {
      d.slots.forEach((v, i) => {
        const s = blEl('blSlot' + i);
        if (s) s.value = v;
      });
    }
  }

  const irSig = `${d.webIrLearnIdx}|${d.irUnsaved}|${d.lastIrHex}`;
  if (d.lastIrHex && blEl('blIrLastBadge')) blEl('blIrLastBadge').textContent = 'Mã vừa bấm: ' + d.lastIrHex;
  if (blSubTab === 3 && blSettingsTab === 'ir' && irSig !== blLastIrVer && typeof blLoadIrList === 'function') {
    blLastIrVer = irSig;
    blLoadIrList();
  }
  if (blSubTab === 3 && blSettingsTab === 'system' && Date.now() - blLastHealthAt >= 4500 && typeof blLoadHealth === 'function') {
    blLoadHealth();
  }
  if (blSubTab === 1 && typeof blRefreshLogLiveViews === 'function') {
    blRefreshLogLiveViews(d);
  }
}

async function blRefreshStatus(showOfflineBanner = false) {
  const mode = getBedlightTransportMode();
  try {
    let data = null;
    let isOnline = true;
    if (mode === 'firebase') {
      const res = await blFetchWithTimeout(blGetFirebaseBase() + '/status.json', { cache: 'no-store' }, 6000);
      if (!res.ok) throw new Error(`Firebase HTTP ${res.status}`);
      data = await res.json();
      if (!data || typeof data.lamp === 'undefined') {
        throw new Error('ESP32 chưa đẩy trạng thái lên Firebase');
      }
      const age = data.epoch ? Math.abs(Math.floor(Date.now() / 1000) - Number(data.epoch)) : 0;
      isOnline = age < 110;
      blSetConnBadge(isOnline ? 'Firebase 24/7' : 'ESP32 Ngoại tuyến', isOnline ? 'ok' : 'warn');
    } else {
      const res = await blFetch('status', { cache: 'no-store' });
      data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Lỗi ESP32');
      if (mode === 'direct') blSetConnBadge('Direct LAN', 'ok');
    }
    blApplyStatus(data, isOnline);
    const banner = blEl('blOfflineBanner');
    if (banner) banner.classList.add('hidden');
    return true;
  } catch (e) {
    blUpdateHeaderChip(null, false);
    if (mode === 'firebase') blSetConnBadge('Offline', 'bad');
    if (showOfflineBanner && blDomBuilt) {
      const banner = blEl('blOfflineBanner');
      const reason = blEl('blOfflineReason');
      if (banner) banner.classList.remove('hidden');
      if (reason) reason.textContent = `${e.message || 'Không kết nối được ESP32 Bedlight'}`;
    }
    return false;
  }
}
