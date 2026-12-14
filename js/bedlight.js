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
  [31, '31. Bảng Trạng thái']
];

let blCurrentApp = sessionStorage.getItem('ee_active_workspace_app') || 'inventory';
let blSubTab = 0;
let blDomBuilt = false;
let blCfgInit = false;
let blLastIrVer = '';
let blCachedLogs = [];
let blCachedSessions = [];
let blLogActiveRows = [];
let blLogVisible = { roomT: true, outT: true, roomH: true, outH: false, rain: true, thresh: true, dist: true, lamp: true, moveEng: true, lux: true };
let blLogHoverIdx = -1;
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

function buildBedlightUI() {
  if (blDomBuilt) return;
  const host = blEl('bedlightAppView');
  if (!host) return;

  const slotOptions = BL_ACTIONS.map(a => `<option value="${a[0]}">${a[1]}</option>`).join('');
  const slotSelectsHtml = [0, 1, 2, 3, 4].map(i =>
    `<div class="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5">
      <div class="text-[11px] text-slate-400 mb-1">Ô nút ${i + 1}</div>
      <select id="blSlot${i}" class="w-full bg-slate-950 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none">${slotOptions}</select>
    </div>`
  ).join('');

  host.innerHTML = `
    <div class="flex flex-col gap-3">
      <!-- TOP STATUS BAR -->
      <div class="bg-slate-900/95 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <div class="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
            <i data-lucide="lamp-desk" class="w-5 h-5"></i>
          </div>
          <div>
            <h2 class="text-sm sm:text-base font-bold text-white leading-tight">Smart Bedlight &amp; LED Matrix FFT Pro</h2>
            <p class="text-[11px] text-slate-400" id="blTopMeta">Đang kết nối ESP32 Bedlight...</p>
          </div>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <span id="blConnBadge" class="text-[11px] px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300 font-medium">Đang kết nối...</span>
          <button onclick="openSettingsModal('server')" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs flex items-center gap-1 transition">
            <i data-lucide="sliders" class="w-3.5 h-3.5 text-cyan-400"></i> Server &amp; IP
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
          <button onclick="blManualReconnect()" class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium">Thử lại</button>
          <a id="blLanFallbackLink" href="http://esp32-s3-bedlight.local" target="_blank" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700">Mở trực tiếp LAN</a>
        </div>
      </div>

      <!-- 7 SUB-TABS -->
      <div role="tablist" aria-label="Mục điều khiển Bedlight" class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button type="button" role="tab" aria-selected="true" onclick="blShowTab(0)" id="blTabBtn_0" class="relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-cyan-600 text-white border-cyan-400 after:content-[''] after:absolute after:inset-x-3 after:bottom-0.5 after:border-b-2 after:border-cyan-200">Điều khiển</button>
        <button type="button" role="tab" aria-selected="false" onclick="blShowTab(6)" id="blTabBtn_6" class="relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-slate-900 text-slate-400 border-slate-800 hover:text-white">Thời tiết</button>
        <button type="button" role="tab" aria-selected="false" onclick="blShowTab(1)" id="blTabBtn_1" class="relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-slate-900 text-slate-400 border-slate-800 hover:text-white">Cài đặt Đèn</button>
        <button type="button" role="tab" aria-selected="false" onclick="blShowTab(5)" id="blTabBtn_5" class="relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-slate-900 text-slate-400 border-slate-800 hover:text-white">Cài đặt FFT</button>
        <button type="button" role="tab" aria-selected="false" onclick="blShowTab(2)" id="blTabBtn_2" class="relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-slate-900 text-slate-400 border-slate-800 hover:text-white">Remote IR</button>
        <button type="button" role="tab" aria-selected="false" onclick="blShowTab(3)" id="blTabBtn_3" class="relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-slate-900 text-slate-400 border-slate-800 hover:text-white">Thẻ SD &amp; GIF</button>
        <button type="button" role="tab" aria-selected="false" onclick="blShowTab(4)" id="blTabBtn_4" class="relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-slate-900 text-slate-400 border-slate-800 hover:text-white">Nhật ký &amp; Biểu đồ</button>
      </div>

      <!-- SUB-TAB 0: ĐIỀU KHIỂN -->
      <div id="blPane_0" role="tabpanel" aria-labelledby="blTabBtn_0" class="flex flex-col gap-3">
        <!-- Quick Scenes & Sleep Timer -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Kịch bản nhanh (Quick Scenes)</span>
            <span id="blSleepMeta" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">Hẹn giờ: Tắt</span>
          </div>
          <div class="flex flex-wrap gap-2">
            <button onclick="blScene('work')" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white text-xs font-medium transition">Học / Làm việc</button>
            <button onclick="blScene('chill')" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white text-xs font-medium transition">Thư giãn / Nghe nhạc</button>
            <button onclick="blScene('sleep')" class="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 border border-amber-500 text-white text-xs font-medium transition">Đi ngủ</button>
            <button onclick="blScene('off')" class="px-3 py-1.5 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white text-xs font-medium transition">Tắt hết cả phòng</button>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 mt-2.5 text-xs">
            <span class="text-slate-400 mr-1">Hẹn giờ đi ngủ (tự mờ dần 60s cuối):</span>
            <button onclick="blSetSleep(15)" class="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">15p</button>
            <button onclick="blSetSleep(30)" class="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">30p</button>
            <button onclick="blSetSleep(45)" class="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">45p</button>
            <button onclick="blSetSleep(60)" class="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">60p</button>
            <button onclick="blSetSleep(0)" class="px-2.5 py-1 rounded-md bg-rose-900/70 hover:bg-rose-800 border border-rose-600 text-rose-200">Hủy</button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <!-- Bedlight & Radar -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Đèn ngủ &amp; Cảm biến Radar HLK</span>
              <span id="blRadarBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">--</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs mb-2.5">
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Đèn ngủ: <b id="blLampVal" class="text-white">--</b></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Quạt: <b id="blFanVal" class="text-white">--</b></div>
            </div>
            <div class="relative h-3 bg-slate-950 border border-slate-800 rounded-full overflow-hidden mb-1">
              <div id="blRadarFill" class="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-200" style="width:0%"></div>
              <div id="blRadarMark" class="absolute top-0 bottom-0 w-0.5 bg-amber-400" title="Ngưỡng tối đa"></div>
            </div>
            <div id="blRadarDistTxt" class="text-[11px] text-slate-400 mb-3">Khoảng cách: -- cm</div>
            <div class="mb-3">
              <div class="text-xs text-slate-300 mb-1">Độ sáng đèn: <b id="blLampPct" class="text-amber-300">0%</b></div>
              <input id="blLampSlider" type="range" min="0" max="255" value="0" oninput="blOnSlide('lamp', this.value)" onchange="blCommitSlide('lamp', this.value)" class="w-full accent-cyan-400 cursor-pointer">
            </div>
            <div class="flex flex-wrap gap-1.5 text-xs">
              <button id="blAutoModeBtn" onclick="blCtrl({action:26})" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold transition">Tự động Đèn: ĐANG BẬT</button>
              <button onclick="blCtrl({action:1})" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white">Bật/Tắt Đèn</button>
              <button onclick="blCtrl({action:2})" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white">Bật/Tắt Quạt</button>
              <button onclick="blCtrl({action:3})" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Ngủ / Tối đa</button>
              <button onclick="blCtrl({action:7})" class="px-3 py-1.5 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white">Tắt Tất Cả</button>
            </div>
          </div>

          <!-- LED Matrix FFT -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Bảng LED Matrix FFT 32x16</span>
              <span id="blFftBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">--</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs mb-2">
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Chế độ: <b id="blFftMode" class="text-white">--</b></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Chủ đề: <b id="blFftTheme" class="text-white">--</b></div>
            </div>
            <div class="text-xs text-amber-300 mb-2 truncate">Đang phát: <b id="blFftTrack">--</b></div>
            <div class="mb-2">
              <div class="text-xs text-slate-300 mb-1">Độ sáng LED: <b id="blFftBrLbl" class="text-cyan-300">180</b></div>
              <input id="blFftBr" type="range" min="10" max="255" value="180" oninput="blOnSlide('fft_br', this.value)" onchange="blCommitSlide('fft_br', this.value)" class="w-full accent-cyan-400 cursor-pointer">
            </div>
            <div class="mb-2.5">
              <div class="text-xs text-slate-300 mb-1">Tốc độ hiệu ứng: <b id="blFftSpdLbl" class="text-cyan-300">100%</b></div>
              <input id="blFftSpd" type="range" min="10" max="200" value="100" oninput="blOnSlide('fft_spd', this.value)" onchange="blCommitSlide('fft_spd', this.value)" class="w-full accent-cyan-400 cursor-pointer">
            </div>
            <div class="flex flex-wrap gap-1.5 text-xs mb-2">
              <button onclick="blCtrl({fft_power:'toggle'})" class="px-2.5 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white">Bật/Tắt FFT</button>
              <button id="blFftAutoBtn" onclick="blCtrl({action:11})" class="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold transition">Tự động FFT: ĐANG BẬT</button>
              <button onclick="blCtrl({action:25})" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Ngủ/Max FFT</button>
            </div>
            <div class="flex flex-wrap gap-1.5 text-xs" id="blThemeBtns">
              <button onclick="blCtrl({fft_theme:0})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">0:F1</button>
              <button onclick="blCtrl({fft_theme:1})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">1:Lửa</button>
              <button onclick="blCtrl({fft_theme:2})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">2:Mưa</button>
              <button onclick="blCtrl({fft_theme:3})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">3:Sóng</button>
              <button onclick="blCtrl({fft_theme:4})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">4:Nyan</button>
              <button onclick="blCtrl({fft_theme:5})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">5:Bánh kem</button>
              <button onclick="blCtrl({fft_theme:6})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">6:Sao băng</button>
              <button onclick="blCtrl({fft_theme:7})" class="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200">7:Phòng</button>
            </div>
          </div>
        </div>

        <!-- Môi trường Phòng ngủ (SHT45 • SCD40 • DS3231 • VEML7700) -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Môi trường Phòng Ngủ (SHT45 • SCD40 • DS3231 • VEML7700)</span>
            <div class="flex items-center gap-2">
              <span id="blFanAutoLbl" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-cyan-300">Auto Quạt: --</span>
              <span id="blRoomBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">CHỜ DỮ LIỆU</span>
            </div>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
              <div class="text-[11px] text-slate-400 mb-0.5">Nhiệt độ phòng</div>
              <b id="blRoomTemp" class="text-base text-amber-300">--</b>
            </div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
              <div class="text-[11px] text-slate-400 mb-0.5">Độ ẩm phòng</div>
              <b id="blRoomHum" class="text-base text-cyan-300">--</b>
            </div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
              <div class="text-[11px] text-slate-400 mb-0.5">Nồng độ CO2</div>
              <b id="blRoomCo2" class="text-base text-white">--</b>
            </div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
              <div class="text-[11px] text-slate-400 mb-0.5">Ánh sáng (VEML7700)</div>
              <b id="blRoomLux" class="text-base text-yellow-300">--</b>
              <div id="blRoomLuxSub" class="text-[10px] text-slate-400 mt-0.5">--</div>
            </div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 col-span-2 sm:col-span-1">
              <div class="text-[11px] text-slate-400 mb-1">Cụm I2C (IO8/9 FFT)</div>
              <div id="blRoomSensors" class="flex flex-wrap gap-1 text-[10px]">--</div>
            </div>
          </div>
        </div>

        <!-- Màn hình 2.8" -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Màn hình 2.8&quot; &amp; Hệ thống</span>
            <span id="blTabMeta" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">Tab 0</span>
          </div>
          <div class="flex flex-wrap gap-1.5 text-xs mb-2">
            <button onclick="blScr('tab',0)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Chính</button>
            <button onclick="blScr('tab',5)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Thời tiết</button>
            <button onclick="blScr('tab',2)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">GIF</button>
            <button onclick="blScr('tab',3)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">FFT</button>
            <button onclick="blScr('tab',1)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Cài đặt</button>
            <button onclick="blScr('tab',4)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Học IR</button>
            <button onclick="blScr('tab',6)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Giám sát</button>
          </div>
          <div class="flex flex-wrap gap-1.5 text-xs">
            <button onclick="blScr('wake')" class="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white">Sáng LCD</button>
            <button onclick="blScr('blank')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Tắt nền LCD</button>
            <button onclick="blScr('gif_next')" class="px-2.5 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white">Đổi GIF</button>
            <button onclick="blScr('gif_pin')" id="blPinBtn" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Ghim GIF</button>
            <button onclick="blScr('gif_hud')" id="blHudBtn" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">HUD GIF</button>
            <button onclick="if(confirm('Khởi động lại ESP32 Bedlight?'))blScr('reboot')" class="px-2.5 py-1.5 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white">Khởi động lại</button>
          </div>
        </div>
      </div>

      <!-- SUB-TAB 1: CÀI ĐẶT -->
      <div id="blPane_1" role="tabpanel" aria-labelledby="blTabBtn_1" class="hidden flex flex-col gap-3">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Cấu hình Hệ thống (NVS Flash)</span>
              <span id="blCfgLiveDist" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">Radar: --</span>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Ngưỡng Radar (cm)<input id="blCMaxDist" type="number" min="0" max="1000" step="1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Trễ tắt Radar (giây)<input id="blCOffDelay" type="number" min="0" max="3600" step="1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Sáng đèn ngủ (0..255)<input id="blCNightBr" type="number" min="0" max="255" step="1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Giờ tối (HH:MM)<input id="blCEveT" type="time" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Giờ đêm (HH:MM)<input id="blCNigT" type="time" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Giờ tắt hẳn (HH:MM)<input id="blCCurT" type="time" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Giờ thức dậy (HH:MM)<input id="blCWakT" type="time" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Sáng LCD ngày (0..255)<input id="blCLcdBrAct" type="number" min="0" max="255" step="1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Sáng LCD đêm (0..255)<input id="blCLcdBrDim" type="number" min="0" max="255" step="1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Tự mờ LCD sau (0=Tắt, s)<input id="blCLcdDimSec" type="number" min="0" max="3600" step="1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
            </div>
            <div class="flex gap-2 mt-3 text-xs">
              <button onclick="blSaveSettings(false)" class="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lưu vào Flash</button>
              <button onclick="if(confirm('Khôi phục cấu hình mặc định?'))blSaveSettings(true)" class="px-3.5 py-2 rounded-lg bg-amber-800 hover:bg-amber-700 border border-amber-500 text-white font-medium">Mặc định</button>
            </div>
            <div id="blCfgSaveMsg" class="text-xs text-emerald-400 mt-2"></div>
          </div>

          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Tùy biến 5 Nút bấm nhanh Màn hình</span>
              <button onclick="blSaveSlots()" class="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white text-xs">Lưu 5 nút</button>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${slotSelectsHtml}</div>
            <div id="blSlotMsg" class="text-xs text-emerald-400 mt-2"></div>
          </div>
        </div>

        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Tự động Quạt theo Môi trường (SHT45 + SCD40)</span>
            <span id="blFanCliBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">--</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <label class="bg-slate-950/70 border border-slate-800 rounded-lg p-2 flex items-center gap-2 cursor-pointer">
              <input id="blCFanCliEn" type="checkbox" class="accent-cyan-400">
              <span>Bật Auto Nhiệt/CO2</span>
            </label>
            <label class="bg-slate-950/70 border border-slate-800 rounded-lg p-2 flex items-center gap-2 cursor-pointer">
              <input id="blCFanSlpEn" type="checkbox" class="accent-cyan-400">
              <span>Chạy lúc Ngủ sâu</span>
            </label>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Ngưỡng Nhiệt BẬT (°C)<input id="blCFanTempOn" type="number" min="20" max="38" step="0.5" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Ngưỡng CO2 BẬT (ppm)<input id="blCFanCo2On" type="number" min="600" max="2500" step="50" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
          </div>
          <div class="flex flex-wrap items-center gap-2 mt-3 text-xs">
            <button onclick="blSaveClimateSettings(false)" class="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lưu Auto Quạt</button>
            <button onclick="if(confirm('Khôi phục cài đặt Auto Quạt về mặc định?'))blSaveClimateSettings(true)" class="px-3.5 py-2 rounded-lg bg-amber-800 hover:bg-amber-700 border border-amber-500 text-white font-medium">Mặc định Auto</button>
            <button onclick="blCalibrateScd40()" class="px-3.5 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white font-medium">Hiệu chuẩn SCD40 (400 ppm)</button>
            <button onclick="blReinitScd40()" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-500/60 text-amber-300 font-medium">Reset SCD40</button>
            <button onclick="blSelfTestScd40()" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-medium">Self-Test SCD40</button>
            <span class="text-[11px] text-slate-400">Hysteresis tắt: -1.0°C &amp; -150 ppm (giữ tối thiểu 3 phút).</span>
          </div>
          <div id="blFanCliSaveMsg" class="text-xs text-emerald-400 mt-2"></div>
        </div>

        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-yellow-300 uppercase tracking-wide">Ánh sáng Thông minh (VEML7700 Adaptive Dimming)</span>
            <span id="blLuxLiveBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">--</span>
          </div>
          <div id="blLuxCalBanner" class="hidden mb-2.5 px-3 py-2 rounded-xl border text-xs"></div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs mb-2.5">
            <label class="bg-slate-950/70 border border-slate-800 rounded-lg p-2 flex items-center gap-2 cursor-pointer">
              <input id="blCLuxLampEn" type="checkbox" class="accent-yellow-400">
              <span>Full Adaptive Đèn Bedlight</span>
            </label>
            <label class="bg-slate-950/70 border border-slate-800 rounded-lg p-2 flex items-center gap-2 cursor-pointer">
              <input id="blCLuxFftEn" type="checkbox" class="accent-yellow-400">
              <span>Auto sáng Bảng LED FFT</span>
            </label>
            <label class="bg-slate-950/70 border border-slate-800 rounded-lg p-2 flex items-center gap-2 cursor-pointer">
              <input id="blCLuxSlpEn" type="checkbox" class="accent-yellow-400">
              <span>Hỗ trợ Giấc ngủ 24/7 (Lux)</span>
            </label>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Ngưỡng Tối (Lux)<input id="blCLuxDark" type="number" min="1" max="500" step="1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Sáng tắt Đèn (Lux)<input id="blCLuxBright" type="number" min="10" max="2000" step="5" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Chặn ngủ &gt;= (Lux)<input id="blCLuxSlpBr" type="number" min="20" max="2000" step="5" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"></div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Bù Đèn 100% (kDen)<input id="blCLuxKLamp" type="number" min="0" max="6000" step="0.1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"></div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Bù FFT / 1A (kFFT)<input id="blCLuxKFft" type="number" min="0" max="6000" step="0.1" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"></div>
          </div>
          <div class="flex flex-wrap items-center gap-2 mt-3 text-xs">
            <button onclick="blSaveLuxSettings(false)" class="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lưu Ánh sáng</button>
            <button onclick="if(confirm('Khôi phục ngưỡng Ánh sáng về mặc định (vẫn giữ hệ số bù đã đo)?'))blSaveLuxSettings(true)" class="px-3.5 py-2 rounded-lg bg-amber-800 hover:bg-amber-700 border border-amber-500 text-white font-medium">Mặc định</button>
            <button onclick="blCalibrateLux()" class="px-3.5 py-2 rounded-lg bg-yellow-700 hover:bg-yellow-600 border border-yellow-500 text-white font-semibold">Tự hiệu chuẩn 1 chạm (~10s)</button>
            <span class="text-[11px] text-slate-400">Hãy tắt đèn trần phòng trước khi bấm Tự hiệu chuẩn để đo chuẩn độ dội từ Đèn &amp; FFT.</span>
          </div>
          <div id="blLuxSaveMsg" class="text-xs text-emerald-400 mt-2"></div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Tọa độ Thời tiết (Ở nhà)</span>
              <button onclick="blSetBinhTien()" class="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200">Mặc định TP.HCM</button>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span>Tên</span>
              <input id="blLocNameIn" type="text" placeholder="TP.HCM" class="w-40 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white">
              <span>Vĩ độ</span>
              <input id="blLatIn" type="text" class="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              <span>Kinh độ</span>
              <input id="blLonIn" type="text" class="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              <button onclick="blSaveLoc()" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white font-medium">Lưu &amp; Cập nhật</button>
              <button onclick="blSyncHomeToPhoneLocation()" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lấy từ ĐT</button>
            </div>
            <div id="blLocMsg" class="text-xs text-emerald-400 mt-2"></div>
          </div>

          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Sức khỏe Hệ thống (ESP32-S3)</span>
            </div>
            <div id="blSysHealth" class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs"></div>
          </div>
        </div>

        <!-- GIÁM SÁT CHẨN ĐOÁN 2 ESP32 & NHẬT KÝ SỰ CỐ -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Giám sát 2 ESP32 &amp; Nhật ký Sự cố (RAM + SD)</span>
            <div class="flex flex-wrap gap-1.5 text-xs">
              <button onclick="blScr('tab',6)" class="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Mở trên LCD</button>
              <button onclick="blLoadHealth()" class="px-2.5 py-1 rounded-md bg-cyan-800 hover:bg-cyan-700 border border-cyan-500 text-white">Làm mới</button>
              <button onclick="blClearHealthLogs()" class="px-2.5 py-1 rounded-md bg-rose-900 hover:bg-rose-800 border border-rose-500 text-white">Xóa Log</button>
            </div>
          </div>
          <div id="blDualHealthCards" class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs mb-3">
            <div class="text-slate-400">Đang tải dữ liệu giám sát...</div>
          </div>
          <div class="border-t border-slate-800 pt-2.5">
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-[11px] font-semibold text-slate-300 uppercase tracking-wide">Sự kiện gần nhất (Reset / Brownout / Giới hạn dòng / Wi-Fi / ESP-NOW)</span>
              <span id="blHealthMeta" class="text-[11px] text-slate-400 font-mono">--</span>
            </div>
            <div id="blHealthEvents" class="max-h-56 overflow-y-auto flex flex-col gap-1 text-xs font-mono"></div>
          </div>
        </div>

        <!-- WEB OTA UPLOADER -->
        <div class="bg-slate-900 border border-amber-500/30 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-amber-400 uppercase tracking-wide">Nạp Firmware OTA qua Wi-Fi (LAN)</span>
            <span id="blOtaHint" class="text-[11px] text-slate-400 font-mono">Gateway -> ArduinoOTA :3232</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs mb-2">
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
                <button id="blOtaBtn" onclick="blStartOtaUpload()" class="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 border border-amber-400 text-white font-semibold">Nạp Firmware OTA</button>
              </div>
            </div>
          </div>
          <div id="blOtaStatus" class="text-xs text-slate-400">Chọn đúng file .bin của Bedlight hoặc ESP32 FFT rồi bấm Nạp (không cần mở VS Code / PlatformIO).</div>
          <pre id="blOtaLog" class="hidden mt-2 bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-[11px] text-slate-300 font-mono max-h-40 overflow-auto whitespace-pre-wrap"></pre>
        </div>
      </div>

      <!-- SUB-TAB 2: REMOTE IR -->
      <div id="blPane_2" role="tabpanel" aria-labelledby="blTabBtn_2" class="hidden">
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Cài đặt 30 Phím Remote IR</span>
            <span id="blIrLastBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">Mã vừa bấm: --</span>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs mb-2">
            <button onclick="blIrOp('save')" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lưu 30 phím vào Flash</button>
            <button onclick="if(confirm('Khôi phục 30 phím về mặc định (chưa lưu Flash)?'))blIrOp('reset')" class="px-3 py-1.5 rounded-lg bg-amber-800 hover:bg-amber-700 border border-amber-500 text-white font-medium">Mặc định</button>
            <button onclick="blExportIr()" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white font-medium">Xuất .json</button>
            <input id="blIrFile" type="file" accept=".json,application/json" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs max-w-[210px]">
            <button onclick="blImportIr()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white">Khôi phục .json</button>
          </div>
          <div id="blIrStatusMsg" class="text-xs text-slate-400 mb-2">Bấm [Học] rồi chĩa remote vào mắt thu IR trên Bedlight để gán mã trực tiếp.</div>
          <div id="blIrList" class="flex flex-col gap-1.5 max-h-[460px] overflow-y-auto pr-1"></div>
        </div>
      </div>

      <!-- SUB-TAB 3: THẺ SD & GIF -->
      <div id="blPane_3" role="tabpanel" aria-labelledby="blTabBtn_3" class="hidden">
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Quản lý Thẻ SD &amp; Thư viện GIF (/gifs)</span>
            <div class="flex gap-1.5 text-xs">
              <button onclick="blScr('sd_toggle')" id="blSdBtn" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Tháo / Đọc SD</button>
              <button onclick="blLoadGifs()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Tải lại</button>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs mb-3">
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Trạng thái SD: <b id="blSdStat" class="text-white">--</b></div>
            <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Dung lượng đã dùng: <b id="blSdCap" class="text-white">--</b></div>
          </div>
          <div class="flex flex-wrap gap-2 items-center mb-2 text-xs">
            <input id="blGifFile" type="file" accept=".gif,image/gif" multiple class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200">
            <button onclick="blUploadGifs()" class="px-3.5 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white font-medium">Tải lên nhiều GIF</button>
          </div>
          <div id="blUpProg" class="text-xs text-slate-400 mb-3">Chọn 1 hoặc nhiều tệp .gif (khuyến nghị &lt;= 320x240) để tải lên qua Wi-Fi hoặc Tunnel.</div>
          <div id="blGifList" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5"></div>
        </div>
      </div>

      <!-- SUB-TAB 4: NHẬT KÝ & BIỂU ĐỒ -->
      <div id="blPane_4" role="tabpanel" aria-labelledby="blTabBtn_4" class="hidden">
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
            <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Nhật ký Giấc ngủ &amp; Môi trường (/logs/sleep.csv)</span>
            <div class="flex flex-wrap gap-1.5 text-xs">
              <select id="blLogSpan" onchange="blDrawLogs()" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-slate-200">
                <option value="60">1 giờ gần nhất</option>
                <option value="180">3 giờ gần nhất</option>
                <option value="360">6 giờ gần nhất</option>
                <option value="720">12 giờ gần nhất</option>
                <option value="1440" selected>24 giờ gần nhất</option>
                <option value="4320">3 ngày gần nhất</option>
                <option value="10080">7 ngày gần nhất</option>
                <option value="0">Tất cả</option>
              </select>
              <button onclick="blLoadLogs()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Tải lại</button>
              <button onclick="blDownloadCsv()" class="px-2.5 py-1 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white">Tải CSV</button>
              <button onclick="blDownloadSessionsCsv()" class="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white">Tải Lịch sử Ngủ</button>
              <button onclick="blClearLogs()" class="px-2.5 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white">Xóa log thô</button>
              <button onclick="blClearSleepSessions()" class="px-2.5 py-1 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-700 text-rose-200">Xóa LS Ngủ</button>
            </div>
          </div>
          <div id="blSleepLiveCard" class="bg-slate-950/80 border border-slate-800 rounded-xl p-3 mb-3 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div class="flex flex-wrap items-center gap-2">
                <span id="blSleepStateBadge" class="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold bg-slate-800 border-slate-700 text-slate-300">ĐANG THỨC</span>
                <b id="blSleepDurTxt" class="text-white text-sm">--</b>
                <span id="blSleepLiveReason" class="text-slate-400">Đang chờ dữ liệu...</span>
              </div>
              <button id="blSleepDismissBtn" onclick="blDismissSleep()" class="hidden px-2.5 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white text-[11px] font-medium">Đang thức / Hủy phiên</button>
            </div>
            <div id="blSleepLiveRadar" class="text-[11px] font-mono text-slate-400 mb-2">Radar Live: --</div>
            <details class="border-t border-slate-800 pt-2">
              <summary class="cursor-pointer text-[11px] font-semibold text-cyan-400 select-none">Cài đặt Nhận diện Giấc ngủ (Vùng giường &amp; Độ nhạy)</summary>
              <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mt-2">
                <div>
                  <span class="text-slate-400 block mb-1">Giường Min (cm)</span>
                  <input id="blCSlpMinDist" type="number" min="0" max="600" step="5" class="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
                </div>
                <div>
                  <span class="text-slate-400 block mb-1">Giường Max (cm, 0=Chung)</span>
                  <input id="blCSlpMaxDist" type="number" min="0" max="600" step="5" class="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
                </div>
                <div>
                  <span class="text-slate-400 block mb-1">MoveEnergy Max (1..100)</span>
                  <input id="blCSlpMoveMax" type="number" min="1" max="100" step="1" class="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
                </div>
                <div>
                  <span class="text-slate-400 block mb-1">Đèn tối đa đêm (0..100)</span>
                  <input id="blCSlpMaxLampBr" type="number" min="0" max="100" step="1" class="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
                </div>
                <div>
                  <span class="text-slate-400 block mb-1">Tối thiểu lưu (phút)</span>
                  <input id="blCSlpMinDur" type="number" min="15" max="180" step="5" class="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
                </div>
                <label class="flex items-center gap-2 cursor-pointer mt-4 text-slate-200">
                  <input id="blCSlpDayNap" type="checkbox" class="accent-cyan-500">
                  <span>Ngủ trưa tự động</span>
                </label>
              </div>
              <div class="flex flex-wrap gap-2 mt-2.5">
                <button type="button" onclick="blCalibrateBedZone()" class="px-2.5 py-1.5 rounded-lg bg-cyan-800 hover:bg-cyan-700 border border-cyan-500 text-white font-medium">Lấy theo vị trí hiện tại (±40cm)</button>
                <button type="button" onclick="blSaveSleepSettings(false)" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lưu Giấc ngủ</button>
                <button type="button" onclick="if(confirm('Khôi phục cài đặt nhận diện giấc ngủ mặc định?'))blSaveSleepSettings(true)" class="px-3 py-1.5 rounded-lg bg-amber-800 hover:bg-amber-700 border border-amber-500 text-white font-medium">Mặc định</button>
              </div>
              <div id="blSleepCfgSaveMsg" class="text-[11px] text-emerald-400 mt-1.5"></div>
            </details>
          </div>
          <div id="blLogStats" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs mb-3"></div>
          <div id="blChartsWrap" class="relative flex flex-col gap-2.5">
            <div id="blChartTooltip" class="hidden pointer-events-none absolute z-20 min-w-[205px] max-w-[260px] rounded-xl border border-cyan-500/40 bg-slate-950/95 px-2.5 py-2 text-[11px] leading-snug text-slate-200 shadow-xl backdrop-blur"></div>
            <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-amber-300">1. Nhiệt độ &amp; Độ ẩm (Phòng SHT45 vs Ngoài trời)</span>
                <div id="blLegend1" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart1" width="960" height="210" class="w-full h-[180px] sm:h-[210px] block cursor-crosshair"></canvas>
            </div>
            <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-purple-300">2. CO₂ Phòng (SCD40) &amp; Quạt Senko</span>
                <div id="blLegend2" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart2" width="960" height="175" class="w-full h-[155px] sm:h-[175px] block cursor-crosshair"></canvas>
            </div>
            <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5">
              <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span class="text-[11px] font-semibold text-emerald-300">3. Radar Hiện diện (Nằm yên / Di chuyển / Khoảng cách) &amp; Độ sáng Đèn</span>
                <div id="blLegend3" class="flex flex-wrap items-center gap-1 text-[10px]"></div>
              </div>
              <canvas id="blLogChart3" width="960" height="170" class="w-full h-[150px] sm:h-[170px] block cursor-crosshair"></canvas>
            </div>
          </div>
          <div id="blLogInfo" class="text-xs text-slate-400 mt-2">Đang chờ dữ liệu...</div>
          <div id="blSleepAnalysis" class="mt-3 flex flex-col gap-3"></div>
        </div>
      </div>

      <!-- SUB-TAB 5: CÀI ĐẶT FFT -->
      <div id="blPane_5" role="tabpanel" aria-labelledby="blTabBtn_5" class="hidden flex flex-col gap-3">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Cài đặt Độ sáng Tự động FFT (NVS Flash)</span>
              <span id="blFftCfgBadge" class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">--</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs">
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                Sáng Ban ngày THỰC (0..255) <b id="blCFftDayPct" class="text-cyan-300">--</b>
                <input id="blCFftDayBr" type="number" min="0" max="80" step="1" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
              </div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                Sáng Chiều tối THỰC (0..255, 0=Tắt) <b id="blCFftEvePct" class="text-cyan-300">--</b>
                <input id="blCFftEveBr" type="number" min="0" max="80" step="1" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
              </div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                Sáng Ban đêm THỰC (0..255, 0=Tắt) <b id="blCFftNightPct" class="text-cyan-300">--</b>
                <input id="blCFftNightBr" type="number" min="0" max="80" step="1" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
              </div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                Khóa an toàn dòng/độ sáng
                <select id="blCFftUnlock" onchange="blFftLimitsUpd()" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"><option value="0">🔒 Khóa (≤1800mA, sáng ≤80)</option><option value="1">🔓 Mở khóa (≤4000mA, sáng ≤255)</option><option value="2">⚠ Xác nhận lần 2 (≤8000mA)</option></select>
              </div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                Trần dòng LED FFT (mA) <b id="blCFftMaText" class="text-cyan-300">--</b>
                <input id="blCFftMaxMa" type="number" min="500" max="1800" step="100" oninput="blFftPctUpd()" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
              </div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                Tốc độ hiệu ứng (%) <b id="blCFftSpdPct" class="text-cyan-300">--</b>
                <input id="blCFftSpdIn" type="number" min="10" max="200" step="5" onchange="blCtrl({fft_spd:this.value})" class="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
              </div>
            </div>
            <div class="flex gap-2 mt-3 text-xs">
              <button onclick="blSaveFftSettings(false)" class="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lưu cài đặt FFT</button>
              <button onclick="if(confirm('Khôi phục cài đặt FFT về mặc định?'))blSaveFftSettings(true)" class="px-3.5 py-2 rounded-lg bg-amber-800 hover:bg-amber-700 border border-amber-500 text-white font-medium">Mặc định FFT</button>
            </div>
            <div id="blFftCfgSaveMsg" class="text-xs text-emerald-400 mt-2"></div>
            <div id="blFftSchedSummary" class="text-[11px] text-slate-400 mt-1.5">Khung giờ dùng chung từ tab Cài đặt Đèn (Ban đêm giữ nguyên Theme hiện tại và chỉ giảm sáng).</div>
          </div>

          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
              <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Trạng thái &amp; Tự động FFT</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs mb-3">
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">ESP-NOW: <b id="blFftCfgOnline" class="text-white">--</b></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Chế độ: <b id="blFftCfgMode" class="text-white">--</b></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Chủ đề: <b id="blFftCfgTheme" class="text-white">--</b></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Độ sáng Slider: <b id="blFftCfgManBr" class="text-white">--</b></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Độ sáng LED thực: <b id="blFftCfgHwBr" class="text-cyan-300">--</b></div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Dòng LED thực / Trần: <b id="blFftCfgMaLive" class="text-cyan-300">--</b></div>
            </div>
            <div class="flex flex-wrap gap-2 text-xs">
              <button id="blFftCfgAutoBtn" onclick="blCtrl({action:11})" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold transition">Tự động FFT: --</button>
              <button onclick="blCtrl({fft_power:'toggle'})" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white">Bật/Tắt nhanh FFT</button>
            </div>
            <div class="text-[11px] text-slate-400 mt-2.5">Khi bật Tự động FFT, bảng LED tự đổi độ sáng theo Ban ngày / Chiều tối / Ban đêm và tắt lúc giới nghiêm hoặc khi rời phòng.</div>
          </div>
        </div>
      </div>

      <!-- SUB-TAB 6: THỜI TIẾT (2 NHÁNH: Ở NHÀ + THEO ĐIỆN THOẠI) -->
      <div id="blPane_6" role="tabpanel" aria-labelledby="blTabBtn_6" class="hidden flex flex-col gap-3">
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-cyan-400 uppercase tracking-wide">Dự báo Thời tiết — 2 Nhánh</h3>
              <p class="text-[11px] text-slate-400 mt-0.5">Màn hình LCD Bedlight chỉ hiển thị thời tiết Ở nhà. Nhánh Điện thoại tự cập nhật GPS &amp; thời tiết mỗi 1 phút.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <button type="button" onclick="blRefreshAllWeather()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium transition flex items-center gap-1.5">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Làm mới tất cả
              </button>
              <button type="button" id="blSyncHomeBtn" onclick="blSyncHomeToPhoneLocation()" class="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold transition flex items-center gap-1.5">
                <i data-lucide="map-pin" class="w-3.5 h-3.5"></i> Cập nhật vị trí Nhà theo Điện thoại
              </button>
            </div>
          </div>
          <div id="blHomeSyncMsg" class="hidden text-xs mt-2.5 px-3 py-2 rounded-xl border"></div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <!-- CARD 1: Ở NHÀ (ĐỒNG BỘ LCD) -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
            <div class="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">Ở NHÀ · LCD</span>
                  <span id="blHomeLcdBadge" class="hidden text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">Đang hiện LCD</span>
                  <span id="blHomeWxName" class="text-sm font-bold text-white truncate">P. Bình Tiên, Q.6</span>
                </div>
                <div id="blHomeWxMeta" class="text-[11px] text-slate-400 mt-1 font-mono">--</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" onclick="blShowLocationOnLcd(0)" title="Xem vị trí Ở nhà trên màn hình LCD Bedlight" class="px-2.5 py-1 rounded-lg bg-cyan-800/80 hover:bg-cyan-700 border border-cyan-500/60 text-xs text-cyan-100 font-medium transition">LCD</button>
                <button type="button" id="blHomeRefreshBtn" onclick="blLoadHomeWeather(true)" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition">Làm mới</button>
              </div>
            </div>
            <div id="blHomeRainBanner" class="hidden px-3 py-2 rounded-xl bg-sky-900/60 border border-sky-400/50 text-sky-100 text-xs font-medium"></div>
            <div id="blHomeWxCurrent" class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs"></div>
            <div id="blHomeWxHourly" class="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-xs"><div class="col-span-full text-slate-400">Đang tải...</div></div>
            <div id="blHomeWxDaily" class="flex flex-col gap-1 text-xs"></div>
          </div>

          <!-- CARD 2: THEO ĐIỆN THOẠI (DI ĐỘNG) -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
            <div class="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">ĐIỆN THOẠI · TỰ ĐỘNG 1P</span>
                  <span id="blPhoneWxName" class="text-sm font-bold text-white truncate">Chưa xác định vị trí</span>
                </div>
                <div id="blPhoneWxMeta" class="text-[11px] text-slate-400 mt-1 font-mono">Mở tab để định vị GPS &amp; cập nhật mỗi 1 phút</div>
              </div>
              <button type="button" id="blPhoneRefreshBtn" onclick="blLoadPhoneWeather(true)" class="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-xs text-white font-medium transition">Làm mới</button>
            </div>
            <div id="blPhoneWxError" class="hidden px-3 py-2 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs"></div>
            <div id="blPhoneRainBanner" class="hidden px-3 py-2 rounded-xl bg-sky-900/60 border border-sky-400/50 text-sky-100 text-xs font-medium"></div>
            <div id="blPhoneWxCurrent" class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs"></div>
            <div id="blPhoneWxHourly" class="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-xs"><div class="col-span-full text-slate-400">Đang chờ định vị GPS điện thoại...</div></div>
            <div id="blPhoneWxDaily" class="flex flex-col gap-1 text-xs"></div>
            <div class="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
              <span class="text-[11px] text-slate-400">Lưu vị trí hiện tại hoặc cập nhật Nhà:</span>
              <div class="flex flex-wrap gap-1.5">
                <button type="button" onclick="blPrefillFavFromPhone(true)" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-xs text-white font-medium transition">Lưu vào Ưa thích</button>
                <button type="button" onclick="blSyncHomeToPhoneLocation()" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-xs text-white font-medium transition">Đặt vị trí này làm Nhà (Đồng bộ LCD)</button>
              </div>
            </div>
          </div>
        </div>

        <!-- SECTION 3: VỊ TRÍ ƯA THÍCH (THEO DÕI TỪ XA & XEM TRÊN LCD) -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-bold text-cyan-400 uppercase tracking-wide">Vị trí ưa thích (Theo dõi từ xa &amp; Xem trên LCD)</span>
                <span id="blFavCountBadge" class="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-cyan-300 font-mono">0/8</span>
              </div>
              <p class="text-[11px] text-slate-400 mt-0.5">Lưu tối đa 8 địa điểm với tên riêng để theo dõi từ xa trên web và bấm <b>&lt; / &gt;</b> xem trực tiếp trên màn hình LCD Bedlight.</p>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <button type="button" id="blFavRefreshBtn" onclick="blRefreshAllFavorites(true)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition">Làm mới</button>
              <button type="button" onclick="blToggleAddFavPanel()" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white font-semibold transition">+ Thêm vị trí</button>
            </div>
          </div>

          <div id="blFavLcdMsg" class="hidden text-xs px-3 py-2 rounded-xl border"></div>

          <!-- FORM THÊM VỊ TRÍ ƯA THÍCH -->
          <div id="blAddFavPanel" class="hidden bg-slate-950/80 border border-cyan-500/40 rounded-xl p-3 flex flex-col gap-2.5 text-xs">
            <div class="flex flex-wrap items-center gap-2">
              <input id="blFavSearchIn" type="text" placeholder="Tìm theo tên địa điểm (vd: Da Lat, Quan 1, Ha Noi)..." onkeydown="if(event.key==='Enter'){event.preventDefault();blSearchGeoLocations();}" class="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:border-cyan-500 focus:outline-none">
              <button type="button" onclick="blSearchGeoLocations()" class="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white font-medium">Tìm</button>
              <button type="button" onclick="blPrefillFavFromPhone(false)" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-medium">Lấy từ vị trí Điện thoại</button>
            </div>
            <div id="blFavSearchResults" class="hidden flex flex-wrap gap-1.5"></div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <span class="text-slate-400 block mb-1">Tên hiển thị</span>
                <input id="blFavNameIn" type="text" maxlength="40" placeholder="VD: Công ty / Trường học" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white">
              </div>
              <div>
                <span class="text-slate-400 block mb-1">Vĩ độ (Lat)</span>
                <input id="blFavLatIn" type="text" placeholder="10.7721" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              </div>
              <div>
                <span class="text-slate-400 block mb-1">Kinh độ (Lon)</span>
                <input id="blFavLonIn" type="text" placeholder="106.6579" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono">
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button type="button" onclick="blToggleAddFavPanel(false)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300">Đóng</button>
              <button type="button" onclick="blAddFavoriteLocation()" class="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold">Lưu vị trí ưa thích</button>
            </div>
            <div id="blFavFormMsg" class="hidden text-xs"></div>
          </div>

          <!-- LƯỚI DANH SÁCH VỊ TRÍ ƯA THÍCH -->
          <div id="blFavGrid" class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"></div>
        </div>
      </div>
    </div>
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
  blDomBuilt = true;
  blRestoreCachedPhoneWeather();
  blRenderFavGrid();
}

function updateAppSwitcherStyles() {
  const isBed = blCurrentApp === 'bedlight';
  const isProj = blCurrentApp === 'projects';
  const isProt = blCurrentApp === 'proteus';
  const isInv = !isBed && !isProj && !isProt;
  const activeCls = 'bg-emerald-600 text-white border-emerald-400 shadow-md shadow-emerald-950/50';
  const activeProjCls = 'bg-violet-600 text-white border-violet-400 shadow-md shadow-violet-950/50';
  const activeProtCls = 'bg-sky-600 text-white border-sky-400 shadow-md shadow-sky-950/50';
  const activeBedCls = 'bg-cyan-600 text-white border-cyan-400 shadow-md shadow-cyan-950/50';
  const idleCls = 'bg-slate-800/80 text-slate-300 border-slate-700 hover:text-white hover:bg-slate-800';

  const invBtn = blEl('appSwitchBtn_inventory');
  const projBtn = blEl('appSwitchBtn_projects');
  const protBtn = blEl('appSwitchBtn_proteus');
  const bedBtn = blEl('appSwitchBtn_bedlight');
  if (invBtn) invBtn.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isInv ? activeCls : idleCls}`;
  if (projBtn) projBtn.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isProj ? activeProjCls : idleCls}`;
  if (protBtn) protBtn.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isProt ? activeProtCls : idleCls}`;
  const hideBed = typeof isOwnerAccount === 'function' && !isOwnerAccount();
  if (bedBtn) bedBtn.className = `${hideBed ? 'hidden ' : ''}flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${isBed ? activeBedCls : idleCls}`;
}

async function switchWorkspaceApp(targetApp) {
  if (targetApp === 'bedlight' && typeof isOwnerAccount === 'function' && !isOwnerAccount()) {
    targetApp = 'inventory';
  }
  if (targetApp === 'bedlight') blCurrentApp = 'bedlight';
  else if (targetApp === 'projects') blCurrentApp = 'projects';
  else if (targetApp === 'proteus') blCurrentApp = 'proteus';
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
  if (blSubTab === 1) { blLoadOtaTargets(); blLoadHealth(); }
  if (blSubTab === 2) blLoadIrList();
  if (blSubTab === 3) blLoadGifs();
  if (blSubTab === 4) blLoadLogs();
  if (blSubTab === 6) {
    blLoadHomeWeather(false);
    blLoadPhoneWeather(false);
    blStartPhoneWeatherAuto();
    blLoadFavorites(true).then(() => blRefreshAllFavorites(false));
  }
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
    if (!document.hidden && blCurrentApp === 'bedlight' && blSubTab === 4 && blLogHoverIdx === -1) {
      blLoadLogs();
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
  for (let i = 0; i < 7; i++) {
    const pane = blEl('blPane_' + i);
    const btn = blEl('blTabBtn_' + i);
    const isAct = i === idx;
    if (pane) pane.classList.toggle('hidden', !isAct);
    if (btn) {
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      btn.className = isAct
        ? "relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-cyan-600 text-white border-cyan-400 after:content-[''] after:absolute after:inset-x-3 after:bottom-0.5 after:border-b-2 after:border-cyan-200"
        : 'relative shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-slate-900 text-slate-400 border-slate-800 hover:text-white';
      if (isAct && typeof btn.scrollIntoView === 'function') {
        try { btn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
      }
    }
  }
  if (idx === 1) { blLoadOtaTargets(); blLoadHealth(); }
  if (idx === 2) blLoadIrList();
  if (idx === 3) blLoadGifs();
  if (idx === 4) blLoadLogs();
  if (idx === 6) {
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
    if (path === 'settings') return blSendFirebaseCmd(Object.assign({ op: 'settings' }, blCoerceIntFields(obj, ['reset', 'resetCal', 'maxDist', 'offDelay', 'nightBr', 'fftDayBr', 'fftEveBr', 'fftNightBr', 'fftUnlockLvl', 'fftMaxMa', 'eveHour', 'eveMin', 'nigHour', 'nigMin', 'curHour', 'curMin', 'wakHour', 'wakMin', 'lcdBrAct', 'lcdBrDim', 'lcdDimSec', 'fanCliEn', 'fanTempOnX10', 'fanCo2On', 'fanSlpEn', 'sleepMinDist', 'sleepMaxDist', 'sleepMoveMax', 'sleepMaxLampBr', 'sleepMinDur', 'sleepDayNap', 'luxLampAuto', 'luxFftAuto', 'luxSleepAssist', 'luxDarkTh', 'luxBrightTh', 'luxSleepBrightVeto', 'luxLampK10', 'luxFftK10'])));
    if (path === 'lux/calibrate') return blSendFirebaseCmd({ op: 'lux_calibrate' });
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
  if (key === 'lamp' && blEl('blLampPct')) blEl('blLampPct').textContent = Math.round(numVal * 100 / 255) + '%';
  if (key === 'fft_br' && blEl('blFftBrLbl')) blEl('blFftBrLbl').textContent = numVal;
  if (key === 'fft_spd' && blEl('blFftSpdLbl')) blEl('blFftSpdLbl').textContent = numVal + '%';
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
  blEl('blTopMeta').textContent = `${d.time || '--:--:--'} | RSSI: ${d.rssi}dBm | SD: ${d.sd ? 'OK' : '--'} | ${d.ip}`;
  const ab = blEl('blAutoModeBtn');
  if (ab) {
    const autoOn = d.autoMode !== false;
    ab.textContent = autoOn ? 'Tự động Đèn: ĐANG BẬT' : 'Tự động Đèn: ĐANG TẮT';
    ab.className = autoOn
      ? 'px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold transition'
      : 'px-3 py-1.5 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white font-semibold transition';
  }
  const fbBtn = blEl('blFftAutoBtn');
  if (fbBtn) {
    const fftAutoOn = d.fftAutoMode !== false;
    fbBtn.textContent = fftAutoOn ? 'Tự động FFT: ĐANG BẬT' : 'Tự động FFT: ĐANG TẮT';
    fbBtn.className = fftAutoOn
      ? 'px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold transition'
      : 'px-2.5 py-1.5 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white font-semibold transition';
  }

  const rb = blEl('blRadarBadge');
  rb.textContent = d.radar ? `CÓ NGƯỜI (${d.dist}cm)` : (d.cd >= 0 ? `TẮT SAU ${d.cd}s` : 'PHÒNG TRỐNG');
  rb.className = `text-[11px] px-2.5 py-0.5 rounded-full border font-medium ${d.radar ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-800 border-slate-700 text-slate-400'}`;

  blEl('blCfgLiveDist').textContent = `Radar: ${d.radar ? d.dist + 'cm' : 'Trống'}`;
  const maxD = Math.max(0, Number(d.settings?.maxDist ?? 250));
  blEl('blRadarFill').style.width = Math.min(100, (d.dist * 100) / 600) + '%';
  blEl('blRadarMark').style.left = Math.min(100, (maxD * 100) / 600) + '%';
  blEl('blRadarDistTxt').textContent = `Khoảng cách: ${d.dist} cm / Ngưỡng cài: ${maxD} cm`;

  blEl('blLampVal').textContent = d.lamp > 0 ? `${Math.round(d.lamp * 100 / 255)}% (${d.lamp})` : 'TẮT';
  if (Date.now() >= blSliderHoldUntil.lamp) {
    blEl('blLampPct').textContent = `${Math.round(d.lamp * 100 / 255)}%`;
    if (document.activeElement !== blEl('blLampSlider')) blEl('blLampSlider').value = d.lamp;
  }
  blEl('blFanVal').textContent = d.fan ? 'ĐANG BẬT' : 'TẮT';

  const sm = blEl('blSleepMeta');
  sm.textContent = d.sleepRemSec >= 0 ? `Hẹn giờ còn: ${Math.floor(d.sleepRemSec / 60)}p ${d.sleepRemSec % 60}s` : 'Hẹn giờ: Tắt';
  sm.className = `text-[11px] px-2.5 py-0.5 rounded-full border ${d.sleepRemSec >= 0 ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-slate-800 border-slate-700 text-slate-400'}`;

  const fb = blEl('blFftBadge');
  fb.textContent = d.fftOnline ? (d.fftOn ? 'TRỰC TUYẾN (BẬT)' : 'TRỰC TUYẾN (TẮT)') : 'NGOẠI TUYẾN';
  fb.className = `text-[11px] px-2.5 py-0.5 rounded-full border ${d.fftOnline ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'}`;

  const fftModeTxt = d.fftMode == 2 ? (d.fftOn ? 'TỰ ĐỘNG SYNC' : 'TỰ ĐỘNG (TẮT)') : (d.fftMode == 1 ? (d.fftAutoMode !== false ? 'THỦ CÔNG (TẠM)' : 'THỦ CÔNG') : 'TẮT');
  blEl('blFftMode').textContent = fftModeTxt;
  const blThemeLabels = ['0: F1', '1: Lửa', '2: Mưa', '3: Sóng', '4: Nyan', '5: Bánh kem', '6: Sao băng', '7: Phòng ngủ'];
  blEl('blFftTheme').textContent = blThemeLabels[d.fftTheme] || `Chủ đề ${d.fftTheme}`;
  if (blEl('blFanAutoLbl')) blEl('blFanAutoLbl').textContent = `Auto Quạt: ${d.fanAutoReason || '--'}`;
  if (blEl('blFanCliBadge')) blEl('blFanCliBadge').textContent = d.fanAutoReason || '--';
  if (blEl('blRoomBadge')) {
    const rm = d.room || {};
    const ok = !!rm.valid;
    const envOnline = ok || (rm.ageSec !== undefined && Number(rm.ageSec) < 15);
    const co2 = ok ? Number(rm.co2 || 0) : 0;
    const rb2 = blEl('blRoomBadge');
    rb2.textContent = (envOnline && rm.scdFail) ? 'SCD40 LỖI!' : ((envOnline && rm.scdStale) ? 'PHỤC HỒI CO2' : (!ok ? 'CHỜ DỮ LIỆU' : (co2 >= 1200 ? 'CO2 CAO!' : (co2 >= 800 ? 'HƠI BÍ' : 'THOÁNG MÁT'))));
    rb2.className = `text-[11px] px-2.5 py-0.5 rounded-full border font-medium ${(envOnline && rm.scdFail) ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : ((envOnline && rm.scdStale) ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : (!ok ? 'bg-slate-800 border-slate-700 text-slate-400' : (co2 >= 1200 ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : (co2 >= 800 ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'))))}`;
    blEl('blRoomTemp').textContent = (ok && rm.hasTemp) ? `${Number(rm.temp).toFixed(1)} °C` : '--';
    blEl('blRoomHum').textContent = (ok && Number(rm.hum) > 0) ? `${Number(rm.hum).toFixed(1)} %` : '--';
    const co2El = blEl('blRoomCo2');
    co2El.textContent = co2 > 0 ? `${co2} ppm` : ((envOnline && rm.scdFail) ? 'Lỗi ST' : ((envOnline && rm.scdStale) ? 'Phục hồi...' : ((envOnline && rm.scdZero) ? '0 ppm' : '--')));
    co2El.className = `text-base ${co2 >= 1200 || (envOnline && rm.scdFail) ? 'text-rose-400' : (co2 >= 800 || (envOnline && (rm.scdStale || rm.scdZero)) ? 'text-amber-300' : (co2 > 0 ? 'text-emerald-300' : 'text-white'))}`;
    const mkChip = (name, st, warn = false, bad = false) => `<span class="px-1.5 py-0.5 rounded border ${bad ? 'bg-rose-500/15 border-rose-500/40 text-rose-300' : (warn ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : (st ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-500'))}">${name}</span>`;
    const scdChipTxt = rm.scdFail ? 'SCD40:LỖI' : (rm.scdZero ? 'SCD40:0' : (rm.scdStale ? 'SCD40:PHỤC HỒI' : 'SCD40'));
    blEl('blRoomSensors').innerHTML =
      mkChip('SHT45', !!rm.shtOk) +
      mkChip(scdChipTxt, !!rm.scdOk && !rm.scdStale && !rm.scdZero && !rm.scdFail, !!(rm.scdStale || rm.scdZero), !!rm.scdFail) +
      mkChip(rm.rtcValid ? 'DS3231' : (rm.rtcOk ? 'RTC:0' : 'DS3231'), !!rm.rtcValid, !!rm.rtcOk && !rm.rtcValid) +
      mkChip('PAJ7620', !!rm.pajOk) +
      mkChip('VEML7700', !!rm.vemlOk);
    if (blEl('blRoomLux')) {
      const hasV = !!rm.vemlOk;
      const amb = Number(rm.lux || 0);
      const rawL = Number(rm.rawLux || 0);
      blEl('blRoomLux').textContent = hasV ? `${amb >= 100 ? Math.round(amb) : amb.toFixed(1)} Lx` : '--';
      blEl('blRoomLux').className = `text-base ${hasV ? (amb <= (d.settings?.luxDarkTh ?? 15) ? 'text-indigo-300' : (amb >= (d.settings?.luxBrightTh ?? 100) ? 'text-cyan-200' : 'text-yellow-300')) : 'text-slate-400'}`;
      blEl('blRoomLuxSub').textContent = hasV ? `Thô: ${rawL.toFixed(1)} Lx${Number(d.settings?.luxLampK10 || 0) === 0 ? ' · Chưa calib' : ''}` : 'Chưa thấy 0x10';
    }
    if (blEl('blLuxLiveBadge')) {
      const hasV = !!rm.vemlOk;
      blEl('blLuxLiveBadge').textContent = hasV ? `Môi trường: ${Number(rm.lux || 0).toFixed(1)} Lx · Thô: ${Number(rm.rawLux || 0).toFixed(1)} Lx` : 'Chưa thấy VEML7700 (0x10)';
    }
    if (blEl('blLuxCalBanner')) {
      const banner = blEl('blLuxCalBanner');
      const stCal = Number(rm.luxCalState || 0);
      const uncal = !!rm.vemlOk && Number(d.settings?.luxLampK10 || 0) === 0;
      if (stCal === 1) {
        banner.textContent = `⏳ Đang hiệu chuẩn: ${rm.luxCalMsg || 'Vui lòng chờ ~10s...'}`;
        banner.className = 'mb-2.5 px-3 py-2 rounded-xl border text-xs bg-cyan-950/60 border-cyan-500/50 text-cyan-200';
      } else if (stCal === 3) {
        banner.textContent = `⚠ Hiệu chuẩn thất bại / đã hủy: ${rm.luxCalMsg || '--'}`;
        banner.className = 'mb-2.5 px-3 py-2 rounded-xl border text-xs bg-rose-950/50 border-rose-500/40 text-rose-200';
      } else if (stCal === 2 && rm.luxCalMsg) {
        banner.textContent = `✅ ${rm.luxCalMsg}`;
        banner.className = 'mb-2.5 px-3 py-2 rounded-xl border text-xs bg-emerald-950/50 border-emerald-500/40 text-emerald-200';
      } else if (uncal) {
        banner.textContent = '⚠ Chưa có hệ số bù đèn (kDen = 0). Hãy tắt đèn trần phòng rồi bấm "Tự hiệu chuẩn 1 chạm (~10s)" để Full Adaptive Dimming hoạt động chuẩn nhất.';
        banner.className = 'mb-2.5 px-3 py-2 rounded-xl border text-xs bg-amber-950/50 border-amber-500/40 text-amber-200';
      } else {
        banner.className = 'hidden mb-2.5 px-3 py-2 rounded-xl border text-xs';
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
  blEl('blFftTrack').textContent = d.fftTrack || '--';
  if (Date.now() >= blSliderHoldUntil.fft_br) {
    blEl('blFftBrLbl').textContent = d.fftBr;
    if (document.activeElement !== blEl('blFftBr')) blEl('blFftBr').value = d.fftBr;
  }
  if (Date.now() >= blSliderHoldUntil.fft_spd) {
    blEl('blFftSpdLbl').textContent = d.fftSpd + '%';
    if (document.activeElement !== blEl('blFftSpd')) blEl('blFftSpd').value = d.fftSpd;
  }

  const fftCfgBadge = blEl('blFftCfgBadge');
  if (fftCfgBadge) {
    fftCfgBadge.textContent = d.fftOnline ? (d.fftOn ? 'ON' : 'OFF') : 'OFFLINE';
    fftCfgBadge.className = `text-[11px] px-2.5 py-0.5 rounded-full border ${d.fftOnline ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'}`;
    blEl('blFftCfgOnline').textContent = d.fftOnline ? 'Đã kết nối' : 'Mất kết nối';
    blEl('blFftCfgMode').textContent = fftModeTxt;
    blEl('blFftCfgTheme').textContent = blThemeLabels[d.fftTheme] || `Chủ đề ${d.fftTheme}`;
    blEl('blFftCfgManBr').textContent = `${d.fftBr} (${Math.round(d.fftBr * 100 / 255)}%)`;
    if (blEl('blFftCfgHwBr')) {
      const hOn = !!d.fftHealthOk;
      const hw = Number(d.fftHwBr || 0), est = Number(d.fftEstMa || 0), sc = Number(d.fftScalePct || 100);
      const cap = Number((d.settings && d.settings.fftMaxMa) || 1800);
      blEl('blFftCfgHwBr').textContent = hOn ? `${hw}/255 (${Math.round(hw * 100 / 255)}%)` : '--';
      blEl('blFftCfgMaLive').textContent = hOn ? `${est} / ${cap} mA (${sc}%)` : '--';
    }
    blEl('blCFftSpdPct').textContent = d.fftSpd + '%';
    if (document.activeElement !== blEl('blCFftSpdIn')) blEl('blCFftSpdIn').value = d.fftSpd;
    const fcab = blEl('blFftCfgAutoBtn');
    if (fcab) {
      const fon = d.fftAutoMode !== false;
      fcab.textContent = fon ? 'Tự động FFT: ĐANG BẬT' : 'Tự động FFT: ĐANG TẮT';
      fcab.className = fon
        ? 'px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-semibold transition'
        : 'px-3 py-1.5 rounded-lg bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white font-semibold transition';
    }
  }

  Array.from(blEl('blThemeBtns').children).forEach((b, i) => {
    const active = d.fftOnline && d.fftTheme === i;
    b.className = active
      ? 'px-2.5 py-1 rounded-md bg-cyan-700 border border-cyan-400 text-white'
      : 'px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200';
  });

  blEl('blTabMeta').textContent = `Tab ${d.curTab}${d.screenBlanked ? ' (LCD Tắt)' : ''}`;
  blEl('blPinBtn').textContent = d.gifPinned ? 'Bỏ ghim GIF' : 'Ghim GIF';
  blEl('blHudBtn').textContent = d.gifHud ? 'Ẩn HUD' : 'Hiện HUD';
  blEl('blSdStat').textContent = d.sd ? 'Đã kết nối' : 'Đã ngắt / Không có';
  blEl('blSdCap').textContent = d.sd ? `${d.sdUsedMb} / ${d.sdTotalMb} MB` : '--';
  blEl('blSdBtn').textContent = d.sd ? 'Tháo Thẻ SD' : 'Đọc lại Thẻ SD';

  blEl('blSysHealth').innerHTML = `
    <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Thời gian chạy: <b class="text-white">${blFmtUptime(d.uptimeSec || 0)}</b></div>
    <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">RAM trống: <b class="text-white">${Number(d.freeHeapKb || 0)} KB</b></div>
    <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Wi-Fi RSSI: <b class="text-white">${Number(d.rssi || 0)} dBm</b></div>
    <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Nhiệt độ chip: <b class="text-white">${Number(d.chipTemp || 0).toFixed(1)} °C</b></div>
    <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Tên miền: <b class="text-white">${blEscHtml(d.host || '')}.local</b></div>
    <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-2">Địa chỉ IP: <b class="text-white">${blEscHtml(d.ip || '')}</b></div>
  `;

  const nextWxViewIdx = (d.wxViewIdx !== undefined && d.wxViewIdx !== null) ? Number(d.wxViewIdx) : -1;
  if (nextWxViewIdx !== blLcdWxViewIdx) {
    blLcdWxViewIdx = nextWxViewIdx;
    const hBadge = blEl('blHomeLcdBadge');
    if (hBadge) hBadge.classList.toggle('hidden', blLcdWxViewIdx !== 0);
    if (blEl('blFavGrid')) blRenderFavGrid();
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
    blEl('blSleepDurTxt').textContent = st > 0 ? `${dh > 0 ? dh + 'g ' + dr + 'p' : dr + 'p'}${st >= 2 && slp.stillPct != null ? ' · Yên ' + slp.stillPct + '%' : ''}` : (slp.dismissRemMin > 0 ? `Khóa ${slp.dismissRemMin}p` : '--');
    blEl('blSleepLiveReason').textContent = slp.reason || '--';
    const rsLbl = d.radarState === 2 ? 'STATIC' : (d.radarState === 1 ? 'MOVING' : (d.radarState === 3 ? 'BOTH' : 'NONE'));
    blEl('blSleepLiveRadar').textContent = `Radar: ${d.radar ? d.dist + 'cm' : 'Trống'} (${rsLbl}) · MoveEng=${d.radarMoveEng ?? 0} · StatEng=${d.radarStatEng ?? 0} · FFT=${d.fftViz ? 'Nhảy nhạc' : 'Tĩnh'}`;
    blEl('blSleepDismissBtn').classList.toggle('hidden', !(st > 0));
  }
  if (!blCfgInit && d.settings && Date.now() >= blCfgHoldUntilMs) {
    blCfgInit = true;
    const fmtHM = (h, m) => String(Math.max(0, Math.min(23, Number(h) || 0))).padStart(2, '0') + ':' + String(Math.max(0, Math.min(59, Number(m) || 0))).padStart(2, '0');
    blEl('blCMaxDist').value = d.settings.maxDist;
    blEl('blCOffDelay').value = d.settings.offDelay;
    blEl('blCNightBr').value = d.settings.nightBr;
    blEl('blCEveT').value = fmtHM(d.settings.eveHour, d.settings.eveMin ?? 0);
    blEl('blCNigT').value = fmtHM(d.settings.nigHour, d.settings.nigMin ?? 0);
    blEl('blCCurT').value = fmtHM(d.settings.curHour, d.settings.curMin ?? 0);
    blEl('blCWakT').value = fmtHM(d.settings.wakHour, d.settings.wakMin ?? 0);
    if (blEl('blCLcdBrAct')) blEl('blCLcdBrAct').value = d.settings.lcdBrAct ?? 220;
    if (blEl('blCLcdBrDim')) blEl('blCLcdBrDim').value = d.settings.lcdBrDim ?? 15;
    if (blEl('blCLcdDimSec')) blEl('blCLcdDimSec').value = d.settings.lcdDimSec ?? 25;
    if (blEl('blCFftEveBr')) {
      const fe = d.settings.fftEveBr ?? 80, fn = d.settings.fftNightBr ?? 8;
      blEl('blCFftUnlock').value = d.settings.fftUnlockLvl ?? 0;
      blEl('blCFftMaxMa').value = d.settings.fftMaxMa ?? 1800;
      blEl('blCFftDayBr').value = d.settings.fftDayBr ?? 80;
      blEl('blCFftEveBr').value = fe;
      blEl('blCFftNightBr').value = fn;
      blFftLimitsUpd();
      const pctTxt = (v) => Number(v) === 0 ? 'Tắt' : Math.round(Number(v) * 100 / 255) + '%';
      blEl('blFftSchedSummary').textContent = `Khung giờ: Ngày ${pctTxt(blEl('blCFftDayBr').value)} (${fmtHM(d.settings.wakHour, d.settings.wakMin ?? 0)}→${fmtHM(d.settings.eveHour, d.settings.eveMin ?? 0)}) | Tối ${pctTxt(blEl('blCFftEveBr').value)} (${fmtHM(d.settings.eveHour, d.settings.eveMin ?? 0)}→${fmtHM(d.settings.nigHour, d.settings.nigMin ?? 0)}) | Đêm ${pctTxt(blEl('blCFftNightBr').value)} (${fmtHM(d.settings.nigHour, d.settings.nigMin ?? 0)}→${fmtHM(d.settings.curHour, d.settings.curMin ?? 0)})`;
      if (d.settings.fftUnlockLvl === undefined || d.settings.fftMaxMa === undefined) {
        blEl('blFftCfgSaveMsg').textContent = '⚠ Bedlight đang chạy firmware cũ (chưa hỗ trợ Mở khóa / mA / Độ sáng ngày thực) — hãy nạp OTA 2 mạch khi ở nhà.';
      } else if (blEl('blFftCfgSaveMsg').textContent.indexOf('đang đồng bộ') >= 0) {
        blEl('blFftCfgSaveMsg').textContent = 'Đã lưu & đồng bộ cài đặt FFT!';
      }
    }
    if (blEl('blCFanCliEn')) {
      blEl('blCFanCliEn').checked = d.settings.fanCliEn !== false;
      blEl('blCFanSlpEn').checked = !!d.settings.fanSlpEn;
      blEl('blCFanTempOn').value = Number(d.settings.fanTempOn ?? 28.5).toFixed(1);
      blEl('blCFanCo2On').value = Number(d.settings.fanCo2On ?? 1000);
    }
    if (blEl('blCSlpMinDist')) {
      blEl('blCSlpMinDist').value = d.settings.sleepMinDist ?? 0;
      blEl('blCSlpMaxDist').value = d.settings.sleepMaxDist ?? 0;
      blEl('blCSlpMoveMax').value = d.settings.sleepMoveMax ?? 20;
      blEl('blCSlpMaxLampBr').value = d.settings.sleepMaxLampBr ?? 12;
      blEl('blCSlpMinDur').value = d.settings.sleepMinDur ?? 30;
      blEl('blCSlpDayNap').checked = d.settings.sleepDayNap !== false;
    }
    if (blEl('blCLuxLampEn')) {
      blEl('blCLuxLampEn').checked = d.settings.luxLampAuto !== false;
      blEl('blCLuxFftEn').checked = d.settings.luxFftAuto !== false;
      blEl('blCLuxSlpEn').checked = d.settings.luxSleepAssist !== false;
      blEl('blCLuxDark').value = d.settings.luxDarkTh ?? 15;
      blEl('blCLuxBright').value = d.settings.luxBrightTh ?? 100;
      blEl('blCLuxSlpBr').value = d.settings.luxSleepBrightVeto ?? 80;
      blEl('blCLuxKLamp').value = ((Number(d.settings.luxLampK10 || 0)) / 10).toFixed(1);
      blEl('blCLuxKFft').value = ((Number(d.settings.luxFftK10 || 0)) / 10).toFixed(1);
    }
    blEl('blLatIn').value = d.lat;
    blEl('blLonIn').value = d.lon;
    if (blEl('blLocNameIn')) blEl('blLocNameIn').value = d.locName || BL_DEFAULT_HOME_LOC.name;
    if (d.slots) {
      d.slots.forEach((v, i) => {
        const s = blEl('blSlot' + i);
        if (s) s.value = v;
      });
    }
  }

  const irSig = `${d.webIrLearnIdx}|${d.irUnsaved}|${d.lastIrHex}`;
  if (d.lastIrHex) blEl('blIrLastBadge').textContent = 'Mã vừa bấm: ' + d.lastIrHex;
  if (blSubTab === 2 && irSig !== blLastIrVer) {
    blLastIrVer = irSig;
    blLoadIrList();
  }
  if (blSubTab === 1 && Date.now() - blLastHealthAt >= 4500) {
    blLoadHealth();
  }
  if (blSubTab === 4 && typeof blRefreshLogLiveViews === 'function') {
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
