// =========================================================================
// MODULE: SMART BEDLIGHT — SETTINGS, IR, GIF, HEALTH, OTA & STARTUP
// =========================================================================

async function blSaveSettings(reset) {
  const parseHM = v => { const p = String(v || '0:0').split(':'); return [parseInt(p[0], 10) || 0, parseInt(p[1], 10) || 0]; };
  const [eh, em] = parseHM(blEl('blCEveT').value);
  const [nh, nm] = parseHM(blEl('blCNigT').value);
  const [ch, cm] = parseHM(blEl('blCCurT').value);
  const [wh, wm] = parseHM(blEl('blCWakT').value);
  const body = reset ? { reset: 1 } : {
    maxDist: Number(blEl('blCMaxDist').value),
    offDelay: Number(blEl('blCOffDelay').value),
    nightBr: Number(blEl('blCNightBr').value),
    eveHour: eh, eveMin: em,
    nigHour: nh, nigMin: nm,
    curHour: ch, curMin: cm,
    wakHour: wh, wakMin: wm,
    lcdBrAct: Number(blEl('blCLcdBrAct').value),
    lcdBrDim: Number(blEl('blCLcdBrDim').value),
    lcdDimSec: Number(blEl('blCLcdDimSec').value)
  };
  try {
    const r = await blPostForm('settings', body);
    const ok = !r || r.ok !== false;
    if (ok) {
      blCfgHoldUntilMs = Date.now() + 3000;
      blCfgInit = false;
      if (!reset) {
        blLastThresholds.maxDist = Number(blEl('blCMaxDist').value) || 250;
        if (blSubTab === 1 && blCachedLogs.length) blDrawLogs();
      }
    }
    blEl('blCfgSaveMsg').textContent = ok ? 'Đã lưu cấu hình vào Flash NVS!' : 'Lỗi lưu cấu hình!';
  } catch (e) {
    blEl('blCfgSaveMsg').textContent = 'Lỗi lưu cấu hình: ' + (e.message || e);
  }
}

function blFftPctUpd() {
  [['blCFftDayBr', 'blCFftDayPct'], ['blCFftEveBr', 'blCFftEvePct'], ['blCFftNightBr', 'blCFftNightPct']].forEach(([i, p]) => {
    const v = Number(blEl(i).value) || 0;
    blEl(p).textContent = v === 0 ? 'Tắt' : Math.round(v * 100 / 255) + '% (' + v + '/255)';
  });
  blEl('blCFftMaText').textContent = (blEl('blCFftMaxMa').value || 0) + ' mA';
}

function blFftLimitsUpd() {
  const l = Number(blEl('blCFftUnlock').value) || 0;
  const hw = l ? 255 : 80, ma = l >= 2 ? 8000 : (l === 1 ? 4000 : 1800);
  ['blCFftDayBr', 'blCFftEveBr', 'blCFftNightBr'].forEach(id => {
    const e = blEl(id); e.max = hw; if (Number(e.value) > hw) e.value = hw;
  });
  const m = blEl('blCFftMaxMa'); m.max = ma; if (Number(m.value) > ma) m.value = ma;
  blFftPctUpd();
}

async function blSaveFftSettings(reset) {
  if (!reset && Number(blEl('blCFftUnlock').value) >= 2 &&
      !confirm('CẢNH BÁO: trần dòng tới 8000mA có thể quá tải dây/PCB/đầu cấp nguồn. Chắc chắn mở khóa?')) return;
  const body = reset ? { reset: 2 } : {
    fftUnlockLvl: Number(blEl('blCFftUnlock').value),
    fftDayBr: Number(blEl('blCFftDayBr').value),
    fftEveBr: Number(blEl('blCFftEveBr').value),
    fftNightBr: Number(blEl('blCFftNightBr').value),
    fftMaxMa: Number(blEl('blCFftMaxMa').value)
  };
  try {
    const r = await blPostForm('settings', body);
    const ok = !r || r.ok !== false;
    if (ok) {
      blCfgHoldUntilMs = Date.now() + (getBedlightTransportMode() === 'firebase' ? 7500 : 3000);
      blCfgInit = false;
    }
    blEl('blFftCfgSaveMsg').textContent = ok ? 'Đã gửi cài đặt FFT (đang đồng bộ)...' : 'Lỗi lưu cài đặt FFT!';
  } catch (e) {
    blEl('blFftCfgSaveMsg').textContent = 'Lỗi lưu cài đặt FFT: ' + (e.message || e);
  }
}

async function blSaveClimateSettings(reset) {
  const tOn = Number(blEl('blCFanTempOn').value) || 28.5;
  const body = reset ? { reset: 3 } : {
    fanCliEn: blEl('blCFanCliEn').checked ? 1 : 0,
    fanSlpEn: blEl('blCFanSlpEn').checked ? 1 : 0,
    fanTempOnX10: Math.round(tOn * 10),
    fanCo2On: Number(blEl('blCFanCo2On').value) || 1000
  };
  try {
    const r = await blPostForm('settings', body);
    const ok = !r || r.ok !== false;
    if (ok) {
      blCfgHoldUntilMs = Date.now() + 3000;
      blCfgInit = false;
      if (!reset) {
        blLastThresholds.fanTempOn = Number(blEl('blCFanTempOn').value) || 28.5;
        blLastThresholds.fanCo2On = Number(blEl('blCFanCo2On').value) || 1000;
        if (blSubTab === 1 && blCachedLogs.length) blDrawLogs();
      }
    }
    blEl('blFanCliSaveMsg').textContent = ok ? 'Đã lưu cài đặt Auto Quạt vào Flash NVS!' : 'Lỗi lưu Auto Quạt!';
  } catch (e) {
    blEl('blFanCliSaveMsg').textContent = 'Lỗi lưu Auto Quạt: ' + (e.message || e);
  }
}

async function blCalibrateScd40() {
  if (!confirm('Đưa cụm cảm biến ra nơi thoáng ngoài trời (~400 ppm) khoảng 2-3 phút rồi bấm OK để hiệu chuẩn SCD40?')) return;
  try {
    const r = await blPostForm('scd40/calibrate', {});
    const ok = !r || r.ok !== false;
    blEl('blFanCliSaveMsg').textContent = ok
      ? 'Đã gửi lệnh hiệu chuẩn SCD40 (400 ppm) sang node FFT!'
      : 'Lỗi gửi lệnh hiệu chuẩn!';
  } catch (e) {
    blEl('blFanCliSaveMsg').textContent = 'Lỗi hiệu chuẩn SCD40: ' + (e.message || e);
  }
}

async function blReinitScd40() {
  try {
    const r = await blPostForm('scd40/reinit', {});
    const ok = !r || r.ok !== false;
    blEl('blFanCliSaveMsg').textContent = ok
      ? 'Đã gửi lệnh Reset/Reinit SCD40 sang node FFT!'
      : 'Lỗi gửi lệnh Reset SCD40!';
  } catch (e) {
    blEl('blFanCliSaveMsg').textContent = 'Lỗi Reset SCD40: ' + (e.message || e);
  }
}

async function blSelfTestScd40() {
  if (!confirm('Chạy Self-Test SCD40 (~10 giây, sẽ tạm dừng đo CO2 trong 10s)?')) return;
  try {
    const r = await blPostForm('scd40/selftest', {});
    const ok = !r || r.ok !== false;
    blEl('blFanCliSaveMsg').textContent = ok
      ? 'Đã gửi lệnh Self-Test SCD40 sang FFT, chờ ~11 giây để xem kết quả!'
      : 'Lỗi gửi lệnh Self-Test!';
  } catch (e) {
    blEl('blFanCliSaveMsg').textContent = 'Lỗi Self-Test SCD40: ' + (e.message || e);
  }
}

const BL_LUX_LAMP_PRESETS = {
  log_std: { label: 'Chuẩn Log-Lux', pts: [[0, 100], [5, 92], [20, 68], [60, 30], [120, 0]] },
  cozy: { label: 'Dịu mắt tối om', pts: [[0, 72], [8, 100], [25, 70], [65, 28], [120, 0]] },
  ambient: { label: 'Đèn nền nhẹ', pts: [[0, 65], [5, 55], [18, 35], [50, 15], [90, 0]] }
};
const BL_LUX_FFT_PRESETS = {
  cie_std: { label: 'Chuẩn Mắt người', pts: [[0, 12], [5, 28], [30, 55], [150, 82], [600, 100]] },
  night_soft: { label: 'Dịu mắt tối', pts: [[0, 5], [8, 16], [40, 38], [180, 68], [700, 100]] },
  day_bright: { label: 'Sáng rõ ban ngày', pts: [[0, 20], [5, 45], [25, 72], [120, 92], [500, 100]] }
};
const BL_LUX_LAMP_NIGHT_PRESETS = {
  night_std: { label: 'Đêm dịu chuẩn', pts: [[0, 38], [5, 32], [20, 20], [60, 8], [120, 0]] },
  night_ultra: { label: 'Siêu tối ngủ', pts: [[0, 20], [5, 16], [20, 10], [50, 4], [100, 0]] },
  night_read: { label: 'Đọc khuya sáng hơn', pts: [[0, 60], [5, 52], [20, 35], [60, 15], [120, 0]] }
};
const BL_LUX_FFT_NIGHT_PRESETS = {
  night_std: { label: 'FFT Đêm chuẩn', pts: [[0, 10], [5, 20], [30, 34], [150, 50], [600, 65]] },
  night_soft: { label: 'FFT Đêm siêu dịu', pts: [[0, 6], [8, 14], [35, 24], [150, 36], [600, 48]] },
  night_bright: { label: 'FFT Đêm rõ hơn', pts: [[0, 15], [5, 30], [30, 50], [150, 70], [600, 85]] }
};

let blLuxCurves = {
  day: {
    lamp: BL_LUX_LAMP_PRESETS.log_std.pts.map((p) => p.slice()),
    fft: BL_LUX_FFT_PRESETS.cie_std.pts.map((p) => p.slice())
  },
  night: {
    lamp: BL_LUX_LAMP_NIGHT_PRESETS.night_std.pts.map((p) => p.slice()),
    fft: BL_LUX_FFT_NIGHT_PRESETS.night_std.pts.map((p) => p.slice())
  }
};
let blLuxCurvePeriod = 'day';
let blLuxPeriodUserPicked = false;
let blLuxCurveActive = 'lamp';
let blLuxCurveDrag = null;
let blLuxLiveSample = { valid: false, isNightCurve: false, nightBlend: 0, ambLux: 0, fftLux: 0, lampPct: 0, fftPct: 0, fftHw: 0, manualFollow: false, fftManualFollow: false, lampOn: false, lampActualPct: 0, lampIsManual: false, fftOn: false, fftActualPct: 0, fftIsManual: false };
let blLastSyncedCurves = { lampDay: '', fftDay: '', lampNight: '', fftNight: '' };
let blLuxCurvesDirty = false;
const blEmptyLearnPeriod = () => ({ lampSamples: 0, fftSamples: 0, hasBackup: false, hasLampLearned: false, hasFftLearned: false, lampLearned: null, fftLearned: null, lampSuggested: null, fftSuggested: null, lampDiff: false, fftDiff: false, lampNewKnot: false, fftNewKnot: false, lampNewIdx: -1, fftNewIdx: -1, pts: [] });
let blLuxLearnState = { mode: 1, isNight: false, paused: false, sceneLocked: false, lampSceneLocked: false, fftSceneLocked: false, dwellTargetSec: 180, lampDwellSec: 0, fftDwellSec: 0, day: blEmptyLearnPeriod(), night: blEmptyLearnPeriod() };
const BL_LEARN_LS_KEY = 'ee_bedlight_learned_presets';
const BL_CUSTOM_PRESETS_LS_KEY = 'ee_bedlight_custom_lux_presets';
let blLuxCustomPresets = { updatedAt: 0, items: [] };
let blCustomPresetsLoaded = false;
let blCustomPresetsLoading = false;
let blLuxHistory = [];
let blLuxHistoryIdx = -1;
let blLuxHistoryPreviewIdx = -1;
let blLuxHistoryDrawerOpen = false;
let blLuxPreEditSnap = null;
let blLuxPresetEditingId = null;
let blLuxLivePreviewOn = false;
let blLuxPreviewTouched = { lamp: false, fft: false };
let blLuxLastPreviewSentMs = 0;
let blLuxLivePreviewTimer = null;
let blLuxPreviewSavedPaused = null;

function blCurLuxCurves() {
  return blLuxCurves[blLuxCurvePeriod] || blLuxCurves.day;
}
function blCurLearnPeriod() {
  return blLuxLearnState[blLuxCurvePeriod] || blLuxLearnState.day;
}

function blParseLuxLearnPts(str) {
  if (typeof str !== 'string' || !str.trim()) return [];
  const out = [];
  for (const tok of str.split(',')) {
    const seg = tok.trim().split(':');
    if (seg.length !== 3) continue;
    const ch = seg[0].toUpperCase();
    if (ch !== 'L' && ch !== 'F') continue;
    const lux = Number(seg[1]);
    const pct = Number(seg[2]);
    if (!Number.isFinite(lux) || !Number.isFinite(pct)) continue;
    out.push({
      kind: ch === 'F' ? 'fft' : 'lamp',
      lux: Math.max(0, Math.min(5000, Math.round(lux))),
      pct: Math.max(0, Math.min(100, Math.round(pct)))
    });
  }
  return out;
}

function blSanitizeLuxCurvePts(pts) {
  const clean = (Array.isArray(pts) ? pts : []).slice(0, 8).map((p) => [
    Math.max(0, Math.min(5000, Math.round(Number(p?.[0]) || 0))),
    Math.max(0, Math.min(100, Math.round(Number(p?.[1]) || 0)))
  ]);
  while (clean.length < 2) clean.push([clean.length * 100, 50]);
  clean.sort((a, b) => a[0] - b[0]);
  return clean;
}

function blParseLuxCurveStr(str, fallbackPts) {
  const fb = blSanitizeLuxCurvePts(fallbackPts || BL_LUX_LAMP_PRESETS.log_std.pts);
  if (typeof str !== 'string' || !str.trim()) return fb;
  const parts = str.trim().split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 8) return fb;
  const out = [];
  for (const part of parts) {
    const seg = part.split(':');
    if (seg.length !== 2) return fb;
    const x = Number(seg[0]);
    const y = Number(seg[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return fb;
    out.push([x, y]);
  }
  return blSanitizeLuxCurvePts(out);
}

function blFormatLuxCurveStr(pts) {
  return blSanitizeLuxCurvePts(pts).map((p) => `${p[0]}:${p[1]}`).join(',');
}

function blEvalLogLuxCurve(lux, pts) {
  const arr = blSanitizeLuxCurvePts(pts);
  const last = arr.length - 1;
  const v = Number.isFinite(lux) && lux > 0 ? lux : 0;
  if (v <= arr[0][0]) return arr[0][1];
  if (v >= arr[last][0]) return arr[last][1];
  const logL = Math.log1p(v);
  for (let i = 0; i < last; i++) {
    const x0 = arr[i][0], x1 = arr[i + 1][0];
    if (v <= x1) {
      const lx0 = Math.log1p(x0), lx1 = Math.log1p(x1);
      const span = lx1 - lx0;
      if (span <= 1e-4) return arr[i + 1][1];
      const t = Math.max(0, Math.min(1, (logL - lx0) / span));
      return arr[i][1] + t * (arr[i + 1][1] - arr[i][1]);
    }
  }
  return arr[last][1];
}

function blGetLuxGraphBounds() {
  const c = blCurLuxCurves();
  const maxPt = Math.max(1000, ...c.lamp.map((p) => p[0]), ...c.fft.map((p) => p[0]));
  const lockedMax = (blLuxCurveDrag && blLuxCurveDrag.maxLux) ? blLuxCurveDrag.maxLux : maxPt;
  return { padL: 42, padR: 24, padT: 16, padB: 34, W: 600, H: 220, plotW: 534, plotH: 170, maxLux: lockedMax };
}

function blLuxToSvgX(lux, b) {
  const ratio = Math.log1p(Math.max(0, Math.min(b.maxLux, lux))) / Math.log1p(b.maxLux);
  return b.padL + ratio * b.plotW;
}

function blSvgXToLux(x, b) {
  const ratio = Math.max(0, Math.min(1, (x - b.padL) / b.plotW));
  return Math.round(Math.expm1(ratio * Math.log1p(b.maxLux)));
}

function blPctToSvgY(pct, b) {
  const ratio = Math.max(0, Math.min(100, pct)) / 100;
  return b.padT + (1 - ratio) * b.plotH;
}

function blSvgYToPct(y, b) {
  const ratio = Math.max(0, Math.min(1, 1 - (y - b.padT) / b.plotH));
  return Math.round(ratio * 100);
}

function blEscHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function blCloneAllCurves(src) {
  const c = src || blLuxCurves;
  return {
    day: {
      lamp: (c?.day?.lamp || []).map((p) => [p[0], p[1]]),
      fft: (c?.day?.fft || []).map((p) => [p[0], p[1]])
    },
    night: {
      lamp: (c?.night?.lamp || []).map((p) => [p[0], p[1]]),
      fft: (c?.night?.fft || []).map((p) => [p[0], p[1]])
    }
  };
}

function blCurvesEqual(a, b) {
  if (!a || !b) return false;
  return blFormatLuxCurveStr(a.day.lamp) === blFormatLuxCurveStr(b.day.lamp) &&
    blFormatLuxCurveStr(a.day.fft) === blFormatLuxCurveStr(b.day.fft) &&
    blFormatLuxCurveStr(a.night.lamp) === blFormatLuxCurveStr(b.night.lamp) &&
    blFormatLuxCurveStr(a.night.fft) === blFormatLuxCurveStr(b.night.fft);
}

function blComputeCurvesDirty() {
  if (!blLastSyncedCurves.lampDay && !blLastSyncedCurves.fftDay) return blLuxCurvesDirty;
  return blFormatLuxCurveStr(blLuxCurves.day.lamp) !== blLastSyncedCurves.lampDay ||
    blFormatLuxCurveStr(blLuxCurves.day.fft) !== blLastSyncedCurves.fftDay ||
    blFormatLuxCurveStr(blLuxCurves.night.lamp) !== blLastSyncedCurves.lampNight ||
    blFormatLuxCurveStr(blLuxCurves.night.fft) !== blLastSyncedCurves.fftNight;
}

function blRenderPeriodButtons() {
  const pDay = blEl('blCurvePerDay'), pNight = blEl('blCurvePerNight');
  const runNight = !!blLuxLiveSample.isNightCurve;
  const hasLive = !!blLuxLiveSample.valid;
  const daySug = !!(blLuxLearnState.day?.lampDiff || blLuxLearnState.day?.fftDiff);
  const nightSug = !!(blLuxLearnState.night?.lampDiff || blLuxLearnState.night?.fftDiff);
  if (pDay) {
    const sel = (blLuxCurvePeriod === 'day');
    pDay.style.cssText = sel ? 'background:rgba(251,191,36,0.18);border:1px solid rgba(251,191,36,0.5);color:#fde68a' : '';
    pDay.className = `px-2.5 py-1 rounded-md text-xs font-semibold ${sel ? '' : 'text-slate-400 hover:text-slate-200'}`;
    pDay.textContent = `☀ Ngày & Tối${hasLive && !runNight ? ' ●' : ''}${daySug ? ' ★' : ''}`;
  }
  if (pNight) {
    const sel = (blLuxCurvePeriod === 'night');
    pNight.style.cssText = sel ? 'background:rgba(129,140,248,0.22);border:1px solid rgba(129,140,248,0.55);color:#c7d2fe' : '';
    pNight.className = `px-2.5 py-1 rounded-md text-xs font-semibold ${sel ? '' : 'text-slate-400 hover:text-slate-200'}`;
    pNight.textContent = `🌙 Giờ Đêm${hasLive && runNight ? ' ●' : ''}${nightSug ? ' ★' : ''}`;
  }
  const copyBtn = blEl('blLuxCopyPerBtn');
  if (copyBtn) copyBtn.textContent = blLuxCurvePeriod === 'night' ? '⇄ Copy Ngày' : '⇄ Copy Đêm';
}

function blRenderLuxTabButtons() {
  const tLamp = blEl('blCurveTabLamp'), tFft = blEl('blCurveTabFft');
  const lp = blCurLearnPeriod();
  const lampMark = lp.lampDiff ? ' •' : '';
  const fftMark = lp.fftDiff ? ' •' : '';
  if (tLamp && tFft) {
    tLamp.textContent = `Đèn Bedlight (Vàng)${lampMark}`;
    tFft.textContent = `LED FFT (Xanh)${fftMark}`;
    if (blLuxCurveActive === 'lamp') {
      tLamp.style.cssText = 'background:rgba(250,204,21,0.16);border-color:rgba(250,204,21,0.55);color:#fde047';
      tFft.style.cssText = '';
      tLamp.className = 'px-3 py-1.5 rounded-lg border font-semibold';
      tFft.className = 'px-3 py-1.5 rounded-lg border font-semibold bg-slate-900 border-slate-700 text-slate-300';
    } else {
      tFft.style.cssText = 'background:rgba(34,211,238,0.16);border-color:rgba(34,211,238,0.55);color:#67e8f9';
      tLamp.style.cssText = '';
      tFft.className = 'px-3 py-1.5 rounded-lg border font-semibold';
      tLamp.className = 'px-3 py-1.5 rounded-lg border font-semibold bg-slate-900 border-slate-700 text-slate-300';
    }
  }
}

function blUpdateLuxEditorControls() {
  const canUndo = blLuxHistoryIdx > 0;
  const canRedo = blLuxHistoryIdx >= 0 && blLuxHistoryIdx < blLuxHistory.length - 1;
  const uBtn = blEl('blLuxUndoBtn');
  if (uBtn) {
    uBtn.disabled = !canUndo;
    uBtn.style.opacity = canUndo ? '1' : '0.45';
    uBtn.style.cursor = canUndo ? 'pointer' : 'not-allowed';
  }
  const rBtn = blEl('blLuxRedoBtn');
  if (rBtn) {
    rBtn.disabled = !canRedo;
    rBtn.style.opacity = canRedo ? '1' : '0.45';
    rBtn.style.cursor = canRedo ? 'pointer' : 'not-allowed';
  }
  const hBtn = blEl('blLuxHistBtn');
  if (hBtn) {
    hBtn.textContent = `🕒 Lịch sử${blLuxHistory.length > 1 ? ` (${blLuxHistory.length - 1})` : ''}`;
    hBtn.className = blLuxHistoryDrawerOpen
      ? 'px-2 py-1 rounded-lg bg-violet-600/30 border border-violet-400/60 text-violet-100 font-semibold'
      : 'px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200';
  }
  const unsBar = blEl('blLuxUnsavedBar');
  if (unsBar) unsBar.classList.toggle('hidden', !blLuxCurvesDirty);
  const pBtn = blEl('blLuxPreviewBtn');
  if (pBtn) {
    pBtn.textContent = blLuxLivePreviewOn ? '👁 Đang thử' : '👁 Thử đèn';
    pBtn.className = blLuxLivePreviewOn
      ? 'px-2 py-1 rounded-lg bg-emerald-600/30 border border-emerald-400/60 text-emerald-200 font-semibold'
      : 'px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200';
  }
  const resBtn = blEl('blLuxResumeAutoBtn');
  if (resBtn) {
    const isMan = blLuxCurveActive === 'fft' ? !!blLuxLiveSample.fftIsManual : !!blLuxLiveSample.lampIsManual;
    resBtn.classList.toggle('hidden', !isMan);
  }
  const prvBar = blEl('blLuxHistoryPreviewBar');
  if (prvBar) {
    const item = (blLuxHistoryPreviewIdx >= 0) ? blLuxHistory[blLuxHistoryPreviewIdx] : null;
    if (!item) {
      prvBar.classList.add('hidden');
      prvBar.innerHTML = '';
    } else {
      const tStr = new Date(item.ts || Date.now()).toLocaleTimeString('vi-VN', { hour12: false });
      prvBar.classList.remove('hidden');
      prvBar.innerHTML = `<span>👁 Đang xem trước nét tím: <b>${blEscHtml(item.label)}</b> (${tStr})</span><div class="flex items-center gap-1.5"><button type="button" onclick="blRestoreLuxHistoryPreview()" class="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold">✓ Khôi phục mốc này</button><button type="button" onclick="blCloseLuxHistoryPreview()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">✕ Đóng</button></div>`;
    }
  }
  blRenderLuxHistoryDrawer();
}

function blPushLuxHistory(label, beforeCurves = null) {
  const snapAfter = blCloneAllCurves(blLuxCurves);
  if (blLuxHistoryIdx >= 0 && blLuxHistory[blLuxHistoryIdx] && blCurvesEqual(blLuxHistory[blLuxHistoryIdx].curves, snapAfter)) {
    blLuxCurvesDirty = blComputeCurvesDirty();
    blUpdateLuxEditorControls();
    return false;
  }
  if (blLuxHistory.length === 0 && beforeCurves) {
    blLuxHistory.push({ ts: Date.now(), label: 'Mốc ban đầu', activePeriod: blLuxCurvePeriod, activeKind: blLuxCurveActive, curves: blCloneAllCurves(beforeCurves) });
    blLuxHistoryIdx = 0;
  }
  if (blLuxHistoryIdx >= 0 && blLuxHistoryIdx < blLuxHistory.length - 1) {
    blLuxHistory = blLuxHistory.slice(0, blLuxHistoryIdx + 1);
  }
  blLuxHistory.push({
    ts: Date.now(),
    label: String(label || 'Chỉnh đường cong'),
    activePeriod: blLuxCurvePeriod,
    activeKind: blLuxCurveActive,
    curves: snapAfter
  });
  if (blLuxHistory.length > 40) {
    blLuxHistory.shift();
  }
  blLuxHistoryIdx = blLuxHistory.length - 1;
  blLuxHistoryPreviewIdx = -1;
  blLuxCurvesDirty = blComputeCurvesDirty();
  blUpdateLuxEditorControls();
  return true;
}

function blApplyHistorySnapshot(entry) {
  if (!entry || !entry.curves) return;
  blLuxCurves = blCloneAllCurves(entry.curves);
  blLuxHistoryPreviewIdx = -1;
  blLuxCurvesDirty = blComputeCurvesDirty();
  blRenderPeriodButtons();
  blRenderLuxTabButtons();
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  blRefreshLuxReadoutText();
  blUpdateLuxEditorControls();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
}

function blLuxUndo() {
  if (blLuxHistoryIdx <= 0) return false;
  blLuxHistoryIdx--;
  blApplyHistorySnapshot(blLuxHistory[blLuxHistoryIdx]);
  return true;
}

function blLuxRedo() {
  if (blLuxHistoryIdx < 0 || blLuxHistoryIdx >= blLuxHistory.length - 1) return false;
  blLuxHistoryIdx++;
  blApplyHistorySnapshot(blLuxHistory[blLuxHistoryIdx]);
  return true;
}

function blToggleLuxHistoryDrawer() {
  blLuxHistoryDrawerOpen = !blLuxHistoryDrawerOpen;
  blUpdateLuxEditorControls();
}

function blPreviewLuxHistory(idx) {
  if (idx < 0 || idx >= blLuxHistory.length) return;
  blLuxHistoryPreviewIdx = (blLuxHistoryPreviewIdx === idx) ? -1 : idx;
  blUpdateLuxEditorControls();
  blRenderLuxCurveSvg();
}

function blCloseLuxHistoryPreview() {
  blLuxHistoryPreviewIdx = -1;
  blUpdateLuxEditorControls();
  blRenderLuxCurveSvg();
}

function blRestoreLuxHistoryPreview() {
  if (blLuxHistoryPreviewIdx < 0 || !blLuxHistory[blLuxHistoryPreviewIdx]) return false;
  const item = blLuxHistory[blLuxHistoryPreviewIdx];
  const prev = blCloneAllCurves(blLuxCurves);
  blLuxCurves = blCloneAllCurves(item.curves);
  blLuxHistoryPreviewIdx = -1;
  blPushLuxHistory(`Khôi phục: ${item.label}`, prev);
  blRenderPeriodButtons();
  blRenderLuxTabButtons();
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  blRefreshLuxReadoutText();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
  return true;
}

function blRenderLuxHistoryDrawer() {
  const drw = blEl('blLuxHistoryDrawer');
  if (!drw) return;
  drw.classList.toggle('hidden', !blLuxHistoryDrawerOpen);
  if (!blLuxHistoryDrawerOpen) return;
  if (!blLuxHistory.length) {
    drw.innerHTML = '<div class="text-slate-500">Chưa có thao tác chỉnh sửa nào.</div>';
    return;
  }
  const rows = [];
  for (let i = blLuxHistory.length - 1; i >= 0; i--) {
    const it = blLuxHistory[i];
    const isCur = (i === blLuxHistoryIdx);
    const isPrv = (i === blLuxHistoryPreviewIdx);
    const tStr = new Date(it.ts || Date.now()).toLocaleTimeString('vi-VN', { hour12: false });
    const cls = isPrv
      ? 'bg-violet-500/25 border-violet-400/60 text-violet-100'
      : (isCur ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200' : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800');
    const summary = blFormatLuxCurveStr(it.curves?.[blLuxCurvePeriod]?.[blLuxCurveActive] || []);
    rows.push(`<button type="button" onclick="blPreviewLuxHistory(${i})" class="w-full text-left px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${cls}"><span class="truncate font-medium">${isCur ? '● ' : ''}${blEscHtml(it.label)}</span><span class="font-mono text-[10px] opacity-80 shrink-0">${blEscHtml(summary)} · ${tStr}</span></button>`);
  }
  drw.innerHTML = rows.join('');
}

function blSelectLuxCurvePeriod(period, isUser = true) {
  blLuxCurvePeriod = (period === 'night') ? 'night' : 'day';
  if (isUser) blLuxPeriodUserPicked = true;
  blClosePresetEditor();
  blRenderPeriodButtons();
  blRenderLuxTabButtons();
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRefreshLuxLearnPeriodUI();
  blRenderLuxCurveSvg();
  blRefreshLuxReadoutText();
  blUpdateLuxEditorControls();
}

function blSelectLuxCurveTab(kind) {
  blLuxCurveActive = (kind === 'fft') ? 'fft' : 'lamp';
  blClosePresetEditor();
  blRenderLuxTabButtons();
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRefreshLuxLearnPeriodUI();
  blRenderLuxCurveSvg();
  blUpdateLuxEditorControls();
}

function blApplyLuxPreset(kind, key) {
  const isN = (blLuxCurvePeriod === 'night');
  const map = isN
    ? (kind === 'fft' ? BL_LUX_FFT_NIGHT_PRESETS : BL_LUX_LAMP_NIGHT_PRESETS)
    : (kind === 'fft' ? BL_LUX_FFT_PRESETS : BL_LUX_LAMP_PRESETS);
  const preset = map[key];
  if (!preset) return;
  const prev = blCloneAllCurves(blLuxCurves);
  blCurLuxCurves()[kind] = preset.pts.map((p) => p.slice());
  blLuxCurvesDirty = true;
  blLuxCurveActive = kind;
  blPushLuxHistory(`Mẫu: ${preset.label}`, prev);
  blSelectLuxCurveTab(kind);
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
}

function blSanitizeCustomPresets(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < rawItems.length && out.length < 24; i++) {
    const src = rawItems[i];
    if (!src || typeof src !== 'object') continue;
    const rawId = String(src.id || '').trim();
    let id = /^[a-zA-Z0-9_-]{1,40}$/.test(rawId) ? rawId : `cp_s_${i}`;
    while (seen.has(id)) id = `${id}_${out.length}`.slice(0, 40);
    seen.add(id);
    const name = String(src.name || '').trim().slice(0, 28);
    if (!name) continue;
    out.push({
      id,
      name,
      period: src.period === 'night' ? 'night' : 'day',
      kind: src.kind === 'fft' ? 'fft' : 'lamp',
      pts: blSanitizeLuxCurvePts(src.pts),
      updatedAt: Number(src.updatedAt || 0) || 0
    });
  }
  return out;
}

function blSaveCustomPresetsLocal() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BL_CUSTOM_PRESETS_LS_KEY, JSON.stringify(blLuxCustomPresets));
    }
  } catch (e) {}
}

function blLoadCustomPresetsLocal() {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(BL_CUSTOM_PRESETS_LS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        blLuxCustomPresets = { updatedAt: Number(p.updatedAt || 0), items: blSanitizeCustomPresets(p.items) };
      }
    }
  } catch (e) {}
}

async function blSyncLuxCustomPresetsCloud() {
  blSaveCustomPresetsLocal();
  if (typeof blFetchWithTimeout !== 'function' || typeof blGetFirebaseBase !== 'function') return;
  try {
    await blFetchWithTimeout(blGetFirebaseBase() + '/lux_presets.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(blLuxCustomPresets)
    }, 6000);
  } catch (e) {}
}

async function blLoadLuxCustomPresets(forceRemote = false) {
  if ((blCustomPresetsLoaded && !forceRemote) || blCustomPresetsLoading) return;
  if (!blCustomPresetsLoaded) {
    blLoadCustomPresetsLocal();
    blRenderLuxPresetBar();
  }
  if (typeof blFetchWithTimeout !== 'function' || typeof blGetFirebaseBase !== 'function') {
    blCustomPresetsLoaded = true;
    return;
  }
  blCustomPresetsLoading = true;
  try {
    const res = await blFetchWithTimeout(blGetFirebaseBase() + '/lux_presets.json', { cache: 'no-store' }, 6000);
    if (!res.ok) return;
    const remote = await res.json();
    blCustomPresetsLoaded = true;
    if (remote && typeof remote === 'object' && ('updatedAt' in remote || Array.isArray(remote.items))) {
      const remUpd = Number(remote.updatedAt || 0);
      const remItems = blSanitizeCustomPresets(remote.items);
      if (remUpd >= blLuxCustomPresets.updatedAt || (blLuxCustomPresets.updatedAt === 0 && blLuxCustomPresets.items.length === 0)) {
        blLuxCustomPresets = { updatedAt: remUpd, items: remItems };
        blSaveCustomPresetsLocal();
        blRenderLuxPresetBar();
      } else if (blLuxCustomPresets.updatedAt > remUpd) {
        await blSyncLuxCustomPresetsCloud();
      }
    }
  } catch (e) {
  } finally {
    blCustomPresetsLoading = false;
  }
}

function blOpenSavePresetEditor(editId = null) {
  blLuxPresetEditingId = editId || null;
  const ed = blEl('blLuxPresetEditor');
  const title = blEl('blLuxPresetEditorTitle');
  const inp = blEl('blLuxPresetNameIn');
  const owList = blEl('blLuxPresetOverwriteList');
  if (!ed) return;
  const existing = editId ? blLuxCustomPresets.items.find((x) => x.id === editId) : null;
  if (title) title.textContent = existing ? 'Cập nhật / Đổi tên mẫu:' : 'Lưu mẫu mới cho đường này:';
  if (inp) inp.value = existing ? existing.name : '';
  const peers = blLuxCustomPresets.items.filter((x) => x.period === blLuxCurvePeriod && x.kind === blLuxCurveActive);
  if (owList) {
    if (!existing && peers.length > 0) {
      owList.classList.remove('hidden');
      owList.innerHTML = '<span>Ghi đè nhanh:</span>' + peers.map((x) =>
        `<button type="button" onclick="blPickPresetOverwrite('${blEscHtml(x.id)}')" class="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">${blEscHtml(x.name)}</button>`
      ).join('');
    } else {
      owList.classList.add('hidden');
      owList.innerHTML = '';
    }
  }
  ed.classList.remove('hidden');
  if (inp) inp.focus();
}

function blPickPresetOverwrite(id) {
  const item = blLuxCustomPresets.items.find((x) => x.id === id);
  if (!item) return;
  blLuxPresetEditingId = id;
  if (blEl('blLuxPresetNameIn')) blEl('blLuxPresetNameIn').value = item.name;
  if (blEl('blLuxPresetEditorTitle')) blEl('blLuxPresetEditorTitle').textContent = 'Ghi đè mẫu:';
}

function blClosePresetEditor() {
  blLuxPresetEditingId = null;
  if (blEl('blLuxPresetEditor')) blEl('blLuxPresetEditor').classList.add('hidden');
}

function blCommitCustomPreset(explicitName = null, explicitId = null) {
  const inp = blEl('blLuxPresetNameIn');
  const rawName = (explicitName !== null ? explicitName : (inp ? inp.value : '')).trim().slice(0, 28);
  if (!rawName) return null;
  const targetId = explicitId || blLuxPresetEditingId;
  const pts = blSanitizeLuxCurvePts(blCurLuxCurves()[blLuxCurveActive]);
  const nowSec = Math.floor(Date.now() / 1000);
  let item = targetId ? blLuxCustomPresets.items.find((x) => x.id === targetId) : null;
  if (!item) {
    item = blLuxCustomPresets.items.find((x) => x.period === blLuxCurvePeriod && x.kind === blLuxCurveActive && x.name.toLowerCase() === rawName.toLowerCase()) || null;
  }
  if (item) {
    item.name = rawName;
    item.pts = pts;
    item.updatedAt = nowSec;
  } else {
    item = {
      id: 'cp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      name: rawName,
      period: blLuxCurvePeriod,
      kind: blLuxCurveActive,
      pts,
      updatedAt: nowSec
    };
    blLuxCustomPresets.items.push(item);
    if (blLuxCustomPresets.items.length > 24) blLuxCustomPresets.items.shift();
  }
  blLuxCustomPresets.updatedAt = Math.max(nowSec, Number(blLuxCustomPresets.updatedAt || 0) + 1);
  blClosePresetEditor();
  blRenderLuxPresetBar();
  blSyncLuxCustomPresetsCloud();
  if (blEl('blLuxSaveMsg')) blEl('blLuxSaveMsg').textContent = `Đã lưu mẫu "${rawName}" (đồng bộ Firebase + máy cục bộ)!`;
  return item;
}

function blApplyCustomPreset(id) {
  const item = blLuxCustomPresets.items.find((x) => x.id === id);
  if (!item || !Array.isArray(item.pts)) return false;
  const prev = blCloneAllCurves(blLuxCurves);
  blCurLuxCurves()[blLuxCurveActive] = blSanitizeLuxCurvePts(item.pts);
  blLuxCurvesDirty = true;
  blPushLuxHistory(`Mẫu tự lưu: ${item.name}`, prev);
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
  return true;
}

function blDeleteCustomPreset(id) {
  const idx = blLuxCustomPresets.items.findIndex((x) => x.id === id);
  if (idx < 0) return false;
  blLuxCustomPresets.items.splice(idx, 1);
  blLuxCustomPresets.updatedAt = Math.max(Math.floor(Date.now() / 1000), Number(blLuxCustomPresets.updatedAt || 0) + 1);
  if (blLuxPresetEditingId === id) blClosePresetEditor();
  blRenderLuxPresetBar();
  blSyncLuxCustomPresetsCloud();
  return true;
}

function blGetCustomPresetsForCurrent() {
  return blLuxCustomPresets.items.filter((x) => x.period === blLuxCurvePeriod && x.kind === blLuxCurveActive);
}

function blShiftActiveLuxCurve(deltaPct) {
  const d = Math.round(Number(deltaPct) || 0);
  if (!d) return;
  const prev = blCloneAllCurves(blLuxCurves);
  const arr = blCurLuxCurves()[blLuxCurveActive];
  for (let i = 0; i < arr.length; i++) {
    if (arr[i][1] === 0 && d > 0 && i === arr.length - 1 && blLuxCurveActive === 'lamp') continue;
    if (arr[i][1] === 0 && d < 0) continue;
    arr[i][1] = Math.max(0, Math.min(100, arr[i][1] + d));
  }
  blPushLuxHistory(`${d > 0 ? '+' : ''}${d}% toàn đường`, prev);
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
}

function blSmoothActiveLuxCurve() {
  const arr = blCurLuxCurves()[blLuxCurveActive];
  if (!arr || arr.length < 3) return;
  const prev = blCloneAllCurves(blLuxCurves);
  const nextY = arr.map((p) => p[1]);
  for (let i = 1; i < arr.length - 1; i++) {
    if (arr[i][1] === 0 && i === arr.length - 1) continue;
    nextY[i] = Math.max(0, Math.min(100, Math.round(arr[i - 1][1] * 0.25 + arr[i][1] * 0.5 + arr[i + 1][1] * 0.25)));
  }
  for (let i = 1; i < arr.length - 1; i++) arr[i][1] = nextY[i];
  blPushLuxHistory('Làm mượt đường', prev);
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
}

function blCopyLuxCurveFromOtherPeriod() {
  const srcPer = blLuxCurvePeriod === 'night' ? 'day' : 'night';
  const prev = blCloneAllCurves(blLuxCurves);
  blCurLuxCurves()[blLuxCurveActive] = (blLuxCurves[srcPer]?.[blLuxCurveActive] || []).map((p) => [p[0], p[1]]);
  blPushLuxHistory(`Copy từ ${srcPer === 'night' ? 'Giờ Đêm' : 'Ngày & Tối'}`, prev);
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
}

function blResetActiveLuxCurve() {
  const isN = (blLuxCurvePeriod === 'night');
  const fb = isN
    ? (blLuxCurveActive === 'fft' ? BL_LUX_FFT_NIGHT_PRESETS.night_std.pts : BL_LUX_LAMP_NIGHT_PRESETS.night_std.pts)
    : (blLuxCurveActive === 'fft' ? BL_LUX_FFT_PRESETS.cie_std.pts : BL_LUX_LAMP_PRESETS.log_std.pts);
  const prev = blCloneAllCurves(blLuxCurves);
  blCurLuxCurves()[blLuxCurveActive] = fb.map((p) => [p[0], p[1]]);
  blPushLuxHistory('Reset đường mặc định', prev);
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
}

function blPinManualLuxPoint(explicitLux = null, explicitPct = null) {
  const s = blLuxLiveSample;
  const luxVal = explicitLux !== null
    ? Math.max(0, Math.min(5000, Math.round(Number(explicitLux) || 0)))
    : Math.max(0, Math.min(5000, Math.round(blLuxCurveActive === 'fft' ? s.fftLux : s.ambLux)));
  const pctVal = explicitPct !== null
    ? Math.max(0, Math.min(100, Math.round(Number(explicitPct) || 0)))
    : Math.max(0, Math.min(100, Math.round(blLuxCurveActive === 'fft' ? (s.fftOn ? s.fftActualPct : s.fftPct) : (s.lampOn ? s.lampActualPct : s.lampPct))));
  if (explicitLux === null && !s.valid) {
    if (blEl('blLuxSaveMsg')) blEl('blLuxSaveMsg').textContent = 'Chưa có cảm biến VEML7700 để lấy tọa độ Lux hiện tại!';
    return false;
  }
  const prev = blCloneAllCurves(blLuxCurves);
  const arr = blCurLuxCurves()[blLuxCurveActive];
  const logL = Math.log1p(luxVal);
  let nearIdx = -1;
  let nearDist = 99;
  for (let i = 0; i < arr.length; i++) {
    const d = Math.abs(Math.log1p(arr[i][0]) - logL);
    if (d < nearDist) { nearDist = d; nearIdx = i; }
  }
  if (nearIdx >= 0 && nearDist < 0.25) {
    arr[nearIdx][1] = pctVal;
  } else if (arr.length < 8) {
    arr.push([luxVal, pctVal]);
    blCurLuxCurves()[blLuxCurveActive] = blSanitizeLuxCurvePts(arr);
  } else if (nearIdx >= 0) {
    arr[nearIdx] = [luxVal, pctVal];
    blCurLuxCurves()[blLuxCurveActive] = blSanitizeLuxCurvePts(arr);
  }
  blPushLuxHistory(`Chấm tay ${luxVal}Lx:${pctVal}%`, prev);
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blEl('blLuxSaveMsg')) blEl('blLuxSaveMsg').textContent = `Đã ghim mức ${luxVal} Lx → ${pctVal}% vào đồ thị — bấm "Lưu ngay" để áp vào mạch!`;
  return true;
}

function blCancelLuxUnsaved() {
  if (blLuxLivePreviewOn) blToggleLuxLivePreview(false);
  blLuxCurves.day.lamp = blParseLuxCurveStr(blLastSyncedCurves.lampDay, BL_LUX_LAMP_PRESETS.log_std.pts);
  blLuxCurves.day.fft = blParseLuxCurveStr(blLastSyncedCurves.fftDay, BL_LUX_FFT_PRESETS.cie_std.pts);
  blLuxCurves.night.lamp = blParseLuxCurveStr(blLastSyncedCurves.lampNight, BL_LUX_LAMP_NIGHT_PRESETS.night_std.pts);
  blLuxCurves.night.fft = blParseLuxCurveStr(blLastSyncedCurves.fftNight, BL_LUX_FFT_NIGHT_PRESETS.night_std.pts);
  blLuxCurvesDirty = false;
  blLuxHistory = [{ ts: Date.now(), label: 'Mốc đã lưu trên mạch', activePeriod: blLuxCurvePeriod, activeKind: blLuxCurveActive, curves: blCloneAllCurves(blLuxCurves) }];
  blLuxHistoryIdx = 0;
  blLuxHistoryPreviewIdx = -1;
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  blRefreshLuxReadoutText();
  blUpdateLuxEditorControls();
}

function blGetActivePreviewPct() {
  const s = blLuxLiveSample;
  const lx = blLuxCurveActive === 'fft' ? (s.fftLux || 0) : (s.ambLux || 0);
  return Math.round(blEvalLogLuxCurve(lx, blCurLuxCurves()[blLuxCurveActive]));
}

function blSendLuxLivePreview(pct) {
  if (!blLuxLivePreviewOn || typeof blPostForm !== 'function') return;
  const p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const ch = blLuxCurveActive === 'fft' ? 'fft' : 'lamp';
  blLuxPreviewTouched[ch] = true;
  const now = Date.now();
  const fire = () => {
    blLuxLastPreviewSentMs = Date.now();
    if (ch === 'fft') {
      if (p <= 0) {
        blPostForm('control', { fft_power: '0' }).catch(() => {});
      } else {
        const br = Math.max(10, Math.min(255, Math.round((p / 100) * 255)));
        blPostForm('control', { fft_br: br }).catch(() => {});
      }
    } else {
      const br = Math.max(0, Math.min(255, Math.round((p / 100) * 255)));
      blPostForm('control', { lamp: br }).catch(() => {});
    }
  };
  clearTimeout(blLuxLivePreviewTimer);
  if (now - blLuxLastPreviewSentMs >= 260) {
    fire();
  } else {
    blLuxLivePreviewTimer = setTimeout(fire, 260 - (now - blLuxLastPreviewSentMs));
  }
}

async function blToggleLuxLivePreview(forceState = null) {
  const next = (forceState !== null) ? !!forceState : !blLuxLivePreviewOn;
  if (next === blLuxLivePreviewOn) return;
  blLuxLivePreviewOn = next;
  blUpdateLuxEditorControls();
  if (typeof blPostForm !== 'function') {
    if (!next) blLuxPreviewTouched = { lamp: false, fft: false };
    return;
  }
  if (next) {
    blLuxPreviewTouched = { lamp: false, fft: false };
    blLuxPreviewSavedPaused = !!blLuxLearnState.paused;
    if (!blLuxPreviewSavedPaused) {
      try { await blPostForm('lux/learn', { act: 'pause_on' }); } catch (e) {}
    }
    blSendLuxLivePreview(blGetActivePreviewPct());
    if (blEl('blLuxSaveMsg')) blEl('blLuxSaveMsg').textContent = 'Đang bật Thử trực tiếp trên đèn (tạm khóa ghi học thói quen).';
  } else {
    clearTimeout(blLuxLivePreviewTimer);
    if (blLuxPreviewSavedPaused === false) {
      try { await blPostForm('lux/learn', { act: 'pause_off' }); } catch (e) {}
    }
    blLuxPreviewSavedPaused = null;
    const touchedLamp = !!blLuxPreviewTouched.lamp;
    const touchedFft = !!blLuxPreviewTouched.fft;
    blLuxPreviewTouched = { lamp: false, fft: false };
    try {
      if (touchedLamp) await blPostForm('lux/learn', { act: 'resume_lamp' });
      if (touchedFft) await blPostForm('lux/learn', { act: 'resume_fft' });
      if (!touchedLamp && !touchedFft) {
        await blPostForm('lux/learn', { act: blLuxCurveActive === 'fft' ? 'resume_fft' : 'resume_lamp' });
      }
    } catch (e) {}
    if (blEl('blLuxSaveMsg')) blEl('blLuxSaveMsg').textContent = 'Đã tắt Thử trực tiếp và trả đèn/FFT về bám đường cong.';
  }
}

function blBindLuxKeyboardOnce() {
  if (typeof document === 'undefined' || !document.addEventListener) return;
  if (typeof window !== 'undefined' && window._blLuxKeyBound) return;
  if (typeof window !== 'undefined') window._blLuxKeyBound = true;
  document.addEventListener('keydown', (ev) => {
    if (typeof blCurrentApp !== 'undefined' && blCurrentApp !== 'bedlight') return;
    if (typeof blSubTab !== 'undefined' && blSubTab !== 3) return;
    if (typeof blSettingsTab !== 'undefined' && blSettingsTab !== 'auto') return;
    const tag = (document.activeElement?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    const k = String(ev.key || '').toLowerCase();
    if (k === 'z' && !ev.shiftKey) {
      if (blLuxUndo()) ev.preventDefault();
    } else if (k === 'y' || (k === 'z' && ev.shiftKey)) {
      if (blLuxRedo()) ev.preventDefault();
    }
  });
}

function blGetLearnedPresetPts(kind) {
  const isN = (blLuxCurvePeriod === 'night');
  const fb = isN
    ? (kind === 'fft' ? BL_LUX_FFT_NIGHT_PRESETS.night_std.pts : BL_LUX_LAMP_NIGHT_PRESETS.night_std.pts)
    : (kind === 'fft' ? BL_LUX_FFT_PRESETS.cie_std.pts : BL_LUX_LAMP_PRESETS.log_std.pts);
  const lp = blCurLearnPeriod();
  if (kind === 'fft') {
    if (lp.hasFftLearned && lp.fftLearned) return lp.fftLearned.map((p) => p.slice());
    if (lp.fftDiff && lp.fftSuggested) return lp.fftSuggested.map((p) => p.slice());
  } else {
    if (lp.hasLampLearned && lp.lampLearned) return lp.lampLearned.map((p) => p.slice());
    if (lp.lampDiff && lp.lampSuggested) return lp.lampSuggested.map((p) => p.slice());
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(BL_LEARN_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const str = parsed?.[`${blLuxCurvePeriod}_${kind}`] || (!isN ? parsed?.[kind] : '');
        if (typeof str === 'string' && str.trim()) return blParseLuxCurveStr(str, fb);
      }
    }
  } catch (e) {}
  return null;
}

function blApplyLearnedPreset(kind) {
  const pts = blGetLearnedPresetPts(kind);
  if (!pts) return;
  const prev = blCloneAllCurves(blLuxCurves);
  blCurLuxCurves()[kind] = pts.map((p) => p.slice());
  blLuxCurvesDirty = true;
  blLuxCurveActive = kind;
  blPushLuxHistory(`Khôi phục ★ Đã học (${kind === 'fft' ? 'FFT' : 'Đèn'})`, prev);
  blSelectLuxCurveTab(kind);
  if (blEl('blLuxSaveMsg')) {
    const pLbl = blLuxCurvePeriod === 'night' ? 'Giờ Đêm' : 'Ngày & Tối';
    blEl('blLuxSaveMsg').textContent = `Đã nạp đường cong Đã học (${kind === 'fft' ? 'LED FFT' : 'Đèn'} · ${pLbl}) lên đồ thị — bấm "Lưu ngay" để ghi vào mạch!`;
  }
}

function blAddLuxCurvePoint(explicitLux = null, explicitPct = null) {
  const arr = blCurLuxCurves()[blLuxCurveActive];
  if (!arr || arr.length >= 8) return false;
  const prev = blCloneAllCurves(blLuxCurves);
  let newLux = explicitLux;
  let newPct = explicitPct;
  if (newLux === null || newPct === null) {
    let bestIdx = 0;
    let bestSpan = -1;
    for (let i = 0; i < arr.length - 1; i++) {
      const span = Math.log1p(arr[i + 1][0]) - Math.log1p(arr[i][0]);
      if (span > bestSpan) {
        bestSpan = span;
        bestIdx = i;
      }
    }
    const lx0 = Math.log1p(arr[bestIdx][0]);
    const lx1 = Math.log1p(arr[bestIdx + 1][0]);
    newLux = Math.max(0, Math.min(5000, Math.round(Math.expm1((lx0 + lx1) / 2))));
    newPct = Math.max(0, Math.min(100, Math.round((arr[bestIdx][1] + arr[bestIdx + 1][1]) / 2)));
  } else {
    newLux = Math.max(0, Math.min(5000, Math.round(Number(newLux) || 0)));
    newPct = Math.max(0, Math.min(100, Math.round(Number(newPct) || 0)));
  }
  arr.push([newLux, newPct]);
  blCurLuxCurves()[blLuxCurveActive] = blSanitizeLuxCurvePts(arr);
  blPushLuxHistory(explicitLux !== null ? `Click đúp thêm ${newLux}Lx:${newPct}%` : `Thêm mốc ${newLux}Lx`, prev);
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
  return true;
}

function blRemoveLuxCurvePoint(idx) {
  const arr = blCurLuxCurves()[blLuxCurveActive];
  if (!arr || arr.length <= 2 || idx < 0 || idx >= arr.length) return false;
  const prev = blCloneAllCurves(blLuxCurves);
  const removed = arr[idx];
  arr.splice(idx, 1);
  blCurLuxCurves()[blLuxCurveActive] = blSanitizeLuxCurvePts(arr);
  blPushLuxHistory(`Xóa mốc P${idx + 1} (${removed[0]}Lx)`, prev);
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
  return true;
}

function blRenderLuxPresetBar() {
  const bar = blEl('blLuxPresetBar');
  if (!bar) return;
  const kind = blLuxCurveActive;
  const isN = (blLuxCurvePeriod === 'night');
  const map = isN
    ? (kind === 'fft' ? BL_LUX_FFT_NIGHT_PRESETS : BL_LUX_LAMP_NIGHT_PRESETS)
    : (kind === 'fft' ? BL_LUX_FFT_PRESETS : BL_LUX_LAMP_PRESETS);
  const btns = Object.entries(map).map(([k, v]) =>
    `<button type="button" onclick="blApplyLuxPreset('${kind}','${k}')" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">${v.label}</button>`
  ).join('');
  const learnedPts = blGetLearnedPresetPts(kind);
  const hasLrn = !!learnedPts;
  const lrnStyle = hasLrn
    ? (kind === 'fft'
        ? 'background:rgba(34,211,238,0.14);border-color:rgba(34,211,238,0.5);color:#67e8f9'
        : 'background:rgba(250,204,21,0.14);border-color:rgba(250,204,21,0.5);color:#fde047')
    : 'opacity:0.45;cursor:not-allowed';
  const lrnBtn = `<button type="button" onclick="blApplyLearnedPreset('${kind}')" ${hasLrn ? '' : 'disabled'} title="${hasLrn ? 'Khôi phục đường cong đã học từ thói quen của bạn' : 'Chưa có đường cong đã học'}" class="px-2.5 py-1 rounded-lg border font-semibold ${hasLrn ? '' : 'bg-slate-900 border-slate-700 text-slate-400'}" style="${lrnStyle}">★ Đã học của bạn</button>`;
  const customBtns = blGetCustomPresetsForCurrent().map((cp) => {
    const safeId = blEscHtml(cp.id);
    const safeName = blEscHtml(cp.name);
    return `<div class="inline-flex items-center rounded-lg border border-emerald-500/40 bg-emerald-950/35 overflow-hidden"><button type="button" onclick="blApplyCustomPreset('${safeId}')" class="px-2 py-1 text-emerald-200 hover:bg-emerald-900/40 font-medium">${safeName}</button><button type="button" onclick="blOpenSavePresetEditor('${safeId}')" title="Sửa tên / cập nhật bằng đường hiện tại" class="px-1.5 py-1 text-slate-400 hover:text-amber-300 border-l border-emerald-500/25">✎</button><button type="button" onclick="blDeleteCustomPreset('${safeId}')" title="Xóa mẫu tự lưu" class="px-1.5 py-1 text-slate-400 hover:text-rose-400 border-l border-emerald-500/25">×</button></div>`;
  }).join('');
  const savePresetBtn = `<button type="button" onclick="blOpenSavePresetEditor(null)" class="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 text-emerald-200 font-semibold">+ Lưu mẫu</button>`;
  const curPts = blCurLuxCurves()[kind] || [];
  const canAdd = curPts.length < 8;
  const addBtn = `<button type="button" onclick="blAddLuxCurvePoint()" ${canAdd ? '' : 'disabled'} class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 font-semibold" style="${canAdd ? '' : 'opacity:0.45;cursor:not-allowed'}">+ Thêm điểm (${curPts.length}/8)</button>`;
  const pTag = isN ? 'Đêm' : 'Ngày';
  bar.innerHTML = `<span class="text-slate-400">Mẫu nhanh (${kind === 'fft' ? 'FFT' : 'Đèn'} · ${pTag}):</span>${btns}${lrnBtn}${customBtns}${savePresetBtn}${addBtn}`;
}

function blBeginInputLuxEdit() {
  if (!blLuxPreEditSnap) blLuxPreEditSnap = blCloneAllCurves(blLuxCurves);
}

function blOnLuxPointChange(idx, col, val, commit = false) {
  const arr = blCurLuxCurves()[blLuxCurveActive];
  if (!arr || !arr[idx]) return;
  if (!blLuxPreEditSnap) blLuxPreEditSnap = blCloneAllCurves(blLuxCurves);
  let num = Math.round(Number(val) || 0);
  if (col === 0) {
    const minX = idx > 0 ? arr[idx - 1][0] : 0;
    const maxX = idx < arr.length - 1 ? arr[idx + 1][0] : 5000;
    num = commit ? Math.max(0, Math.min(5000, num)) : Math.max(minX, Math.min(maxX, num));
    arr[idx][0] = num;
    if (commit) blCurLuxCurves()[blLuxCurveActive] = blSanitizeLuxCurvePts(arr);
  } else {
    arr[idx][1] = Math.max(0, Math.min(100, num));
  }
  blLuxCurvesDirty = true;
  if (commit) {
    const pre = blLuxPreEditSnap;
    blLuxPreEditSnap = null;
    blPushLuxHistory(`Nhập số P${idx + 1}`, pre);
    blRenderLuxCurveInputs();
  }
  blRenderLuxCurveSvg();
  if (blLuxLivePreviewOn) blSendLuxLivePreview(blGetActivePreviewPct());
}

function blRenderLuxCurveInputs() {
  const wrap = blEl('blLuxCurveInputs');
  if (!wrap) return;
  const pts = blCurLuxCurves()[blLuxCurveActive];
  const accColor = blLuxCurveActive === 'fft' ? 'text-cyan-300' : 'text-yellow-300';
  const canDel = pts.length > 2;
  wrap.innerHTML = pts.map((p, i) => `
    <div class="bg-slate-950 border border-slate-800/80 rounded-lg p-1.5 flex flex-col gap-1">
      <div class="flex items-center justify-between gap-1 font-semibold ${accColor}">
        <span>P${i + 1}</span>
        ${canDel ? `<button type="button" onclick="blRemoveLuxCurvePoint(${i})" title="Xóa điểm này" class="text-slate-400 hover:text-rose-400 px-1">×</button>` : ''}
      </div>
      <label class="text-slate-400">Lx<input type="number" min="0" max="5000" step="1" value="${p[0]}" onfocus="blBeginInputLuxEdit()" onchange="blOnLuxPointChange(${i},0,this.value,true)" class="mt-0.5 w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono"></label>
      <label class="text-slate-400">%<input type="number" min="0" max="100" step="1" value="${p[1]}" onfocus="blBeginInputLuxEdit()" oninput="blOnLuxPointChange(${i},1,this.value,false)" onchange="blOnLuxPointChange(${i},1,this.value,true)" class="mt-0.5 w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono"></label>
    </div>
  `).join('');
}

function blBuildCurveSvgPath(pts, b) {
  const coords = pts.map((p) => `${blLuxToSvgX(p[0], b).toFixed(1)},${blPctToSvgY(p[1], b).toFixed(1)}`);
  return `M ${coords.join(' L ')}`;
}

function blShowSvgTooltip(lux, pct, ev) {
  const tip = blEl('blLuxSvgTooltip');
  const wrap = blEl('blLuxSvgWrap');
  if (!tip || !wrap || !ev) return;
  const r = wrap.getBoundingClientRect();
  const px = Math.max(8, Math.min(Math.max(8, r.width - 96), ev.clientX - r.left + 12));
  const py = Math.max(6, Math.min(Math.max(6, r.height - 34), ev.clientY - r.top - 28));
  tip.textContent = `${lux} Lx → ${pct}%`;
  tip.style.left = `${px}px`;
  tip.style.top = `${py}px`;
  tip.classList.remove('hidden');
}

function blHideSvgTooltip() {
  const tip = blEl('blLuxSvgTooltip');
  if (tip) tip.classList.add('hidden');
}

function blBindLuxCurveSvgEvents(svg) {
  blBindLuxKeyboardOnce();
  if (!svg || svg.dataset.bound === '1') return;
  svg.dataset.bound = '1';
  const getSvgPt = (ev) => {
    const rect = svg.getBoundingClientRect();
    const b = blGetLuxGraphBounds();
    return {
      x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * b.W,
      y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * b.H,
      b
    };
  };
  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button === 2) return;
    const handle = ev.target && ev.target.closest ? ev.target.closest('[data-curve-pt]') : null;
    if (!handle) return;
    const kind = handle.getAttribute('data-curve-kind');
    const idx = Number(handle.getAttribute('data-curve-pt'));
    if (!['lamp', 'fft'].includes(kind) || !Number.isInteger(idx)) return;
    ev.preventDefault();
    blLuxCurveDrag = { kind, idx, maxLux: blGetLuxGraphBounds().maxLux, preCurves: blCloneAllCurves(blLuxCurves) };
    if (blLuxCurveActive !== kind) blSelectLuxCurveTab(kind);
    try { svg.setPointerCapture(ev.pointerId); } catch (e) {}
  });
  svg.addEventListener('pointermove', (ev) => {
    const { x, y, b } = getSvgPt(ev);
    if (!blLuxCurveDrag) {
      if (x >= b.padL && x <= b.W - b.padR && y >= b.padT && y <= b.H - b.padB) {
        blShowSvgTooltip(blSvgXToLux(x, b), blSvgYToPct(y, b), ev);
      } else {
        blHideSvgTooltip();
      }
      return;
    }
    ev.preventDefault();
    const { kind, idx } = blLuxCurveDrag;
    const arr = blCurLuxCurves()[kind];
    const minX = idx > 0 ? arr[idx - 1][0] : 0;
    const maxX = idx < arr.length - 1 ? arr[idx + 1][0] : b.maxLux;
    arr[idx][0] = Math.max(minX, Math.min(maxX, blSvgXToLux(x, b)));
    arr[idx][1] = blSvgYToPct(y, b);
    blLuxCurvesDirty = true;
    blShowSvgTooltip(arr[idx][0], arr[idx][1], ev);
    blRenderLuxCurveInputs();
    blRenderLuxCurveSvg();
    if (blLuxLivePreviewOn && kind === blLuxCurveActive) blSendLuxLivePreview(arr[idx][1]);
  });
  const endDrag = (ev) => {
    if (!blLuxCurveDrag) return;
    const { kind, idx, preCurves } = blLuxCurveDrag;
    blLuxCurveDrag = null;
    blHideSvgTooltip();
    try { svg.releasePointerCapture(ev.pointerId); } catch (e) {}
    if (preCurves && !blCurvesEqual(preCurves, blLuxCurves)) {
      blPushLuxHistory(`Kéo P${idx + 1} (${kind === 'fft' ? 'FFT' : 'Đèn'})`, preCurves);
    }
    blRenderLuxCurveSvg();
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('pointerleave', () => { if (!blLuxCurveDrag) blHideSvgTooltip(); });
  svg.addEventListener('dblclick', (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest('[data-curve-pt]')) return;
    const { x, y, b } = getSvgPt(ev);
    if (x < b.padL || x > b.W - b.padR || y < b.padT || y > b.H - b.padB) return;
    blAddLuxCurvePoint(blSvgXToLux(x, b), blSvgYToPct(y, b));
  });
  svg.addEventListener('contextmenu', (ev) => {
    const handle = ev.target && ev.target.closest ? ev.target.closest('[data-curve-pt]') : null;
    if (!handle) return;
    ev.preventDefault();
    const kind = handle.getAttribute('data-curve-kind');
    const idx = Number(handle.getAttribute('data-curve-pt'));
    if (!['lamp', 'fft'].includes(kind) || !Number.isInteger(idx)) return;
    if (blLuxCurveActive !== kind) blSelectLuxCurveTab(kind);
    blRemoveLuxCurvePoint(idx);
  });
}

function blPlaceSvgBadge(lx, ay, w, h, b, c, placedBoxes, handleCoords) {
  const cands = [
    [lx + 10, ay - h - 4],
    [lx - w - 10, ay - h - 4],
    [lx + 10, ay + 6],
    [lx - w - 10, ay + 6],
    [lx - w / 2, ay - h - 10],
    [lx - w / 2, ay + 12]
  ];
  let best = [Math.max(b.padL + 2, Math.min(b.W - b.padR - w - 2, lx + 10)), Math.max(b.padT + 2, Math.min(b.H - b.padB - h - 2, ay - h / 2))];
  let bestScore = 1e9;
  for (const [rawX, rawY] of cands) {
    const bx = Math.max(b.padL + 2, Math.min(b.W - b.padR - w - 2, rawX));
    const by = Math.max(b.padT + 2, Math.min(b.H - b.padB - h - 2, rawY));
    const bx2 = bx + w, by2 = by + h;
    let score = 0;
    for (const ob of placedBoxes) {
      const ix = Math.max(0, Math.min(bx2, ob[2]) - Math.max(bx, ob[0]));
      const iy = Math.max(0, Math.min(by2, ob[3]) - Math.max(by, ob[1]));
      if (ix > 0 && iy > 0) score += 5000 + ix * iy;
    }
    for (let s = 0; s <= 4; s++) {
      const sx = bx + (w * s) / 4;
      const slx = blSvgXToLux(sx, b);
      const yL = blPctToSvgY(blEvalLogLuxCurve(slx, c.lamp), b);
      const yF = blPctToSvgY(blEvalLogLuxCurve(slx, c.fft), b);
      if (yL >= by - 5 && yL <= by2 + 5) score += 120;
      if (yF >= by - 5 && yF <= by2 + 5) score += 120;
    }
    for (const [hx, hy] of handleCoords) {
      if (hx >= bx - 8 && hx <= bx2 + 8 && hy >= by - 8 && hy <= by2 + 8) score += 260;
    }
    if (score < bestScore) {
      bestScore = score;
      best = [bx, by];
    }
  }
  placedBoxes.push([best[0], best[1], best[0] + w, best[1] + h]);
  return best;
}

function blRenderLuxCurveSvg() {
  const svg = blEl('blLuxCurveSvg');
  if (!svg) return;
  blBindLuxCurveSvgEvents(svg);
  const b = blGetLuxGraphBounds();
  const rawTicks = [0, 2, 5, 15, 50, 150, 450, b.maxLux];
  const xTicks = [];
  let lastTickX = -999;
  for (let i = 0; i < rawTicks.length; i++) {
    const lx = rawTicks[i];
    if (lx > b.maxLux) continue;
    const x = blLuxToSvgX(lx, b);
    const isLast = (lx === b.maxLux);
    if (!isLast && (x - lastTickX < 38 || (blLuxToSvgX(b.maxLux, b) - x < 42))) continue;
    xTicks.push(lx);
    lastTickX = x;
  }
  const yTicks = [0, 25, 50, 75, 100];

  const gridLines = [
    ...yTicks.map((pct) => {
      const y = blPctToSvgY(pct, b).toFixed(1);
      return `<line x1="${b.padL}" y1="${y}" x2="${b.W - b.padR}" y2="${y}" stroke="#1e293b" stroke-width="1"/><text x="${b.padL - 6}" y="${Number(y) + 3.5}" text-anchor="end" fill="#64748b" font-size="10">${pct}%</text>`;
    }),
    ...xTicks.map((lx) => {
      const x = blLuxToSvgX(lx, b).toFixed(1);
      const lbl = lx >= 1000 ? `${lx}+` : String(lx);
      return `<line x1="${x}" y1="${b.padT}" x2="${x}" y2="${b.H - b.padB}" stroke="#1e293b" stroke-width="1" stroke-dasharray="3 3"/><text x="${x}" y="${b.H - 18}" text-anchor="middle" fill="#64748b" font-size="10">${lbl}</text>`;
    })
  ].join('');

  const c = blCurLuxCurves();
  const lampPath = blBuildCurveSvgPath(c.lamp, b);
  const fftPath = blBuildCurveSvgPath(c.fft, b);
  const handleCoords = [];
  const order = blLuxCurveActive === 'fft' ? ['lamp', 'fft'] : ['fft', 'lamp'];
  const handles = order.map((kind) => {
    const active = (kind === blLuxCurveActive);
    const fill = kind === 'fft' ? '#22d3ee' : '#facc15';
    const r = active ? 7 : 5;
    return c[kind].map((p, idx) => {
      const cx = blLuxToSvgX(p[0], b);
      const cy = blPctToSvgY(p[1], b);
      handleCoords.push([cx, cy]);
      return `<circle data-curve-kind="${kind}" data-curve-pt="${idx}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}" stroke="#090d16" stroke-width="2" style="cursor:grab;opacity:${active ? 1 : 0.72}"/>`;
    }).join('');
  }).join('');

  let previewPath = '';
  if (blLuxHistoryPreviewIdx >= 0 && blLuxHistory[blLuxHistoryPreviewIdx]) {
    const pPts = blLuxHistory[blLuxHistoryPreviewIdx].curves?.[blLuxCurvePeriod]?.[blLuxCurveActive];
    if (Array.isArray(pPts) && pPts.length >= 2) {
      previewPath = `<path d="${blBuildCurveSvgPath(pPts, b)}" fill="none" stroke="#c084fc" stroke-width="2.4" stroke-dasharray="5 3" style="opacity:0.95"/>`;
    }
  }

  let liveDots = '';
  const placedBoxes = [];
  const activeRunPer = blLuxLiveSample.isNightCurve ? 'night' : 'day';
  if (blLuxLiveSample.valid && blLuxCurvePeriod === activeRunPer) {
    const curLampPct = Math.round(blEvalLogLuxCurve(blLuxLiveSample.ambLux, c.lamp));
    const curFftPct = Math.round(blEvalLogLuxCurve(blLuxLiveSample.fftLux, c.fft));
    const lx1 = blLuxToSvgX(blLuxLiveSample.ambLux, b);
    const ly1 = blPctToSvgY(curLampPct, b);
    const lx2 = blLuxToSvgX(blLuxLiveSample.fftLux, b);
    const ly2 = blPctToSvgY(curFftPct, b);
    handleCoords.push([lx1, ly1], [lx2, ly2]);
    liveDots = `
      <circle cx="${lx1.toFixed(1)}" cy="${ly1.toFixed(1)}" r="5.5" fill="none" stroke="#fde047" stroke-width="2.5"/>
      <circle cx="${lx2.toFixed(1)}" cy="${ly2.toFixed(1)}" r="5.5" fill="none" stroke="#67e8f9" stroke-width="2.5"/>
    `;
    const drawLiveTag = (lx, ly, actPct, isManual, strokeCol, textCol) => {
      const ay = blPctToSvgY(actPct, b);
      const label = `${isManual ? 'Tay' : 'Thực'} ${actPct}%`;
      const bw = Math.max(44, label.length * 6.2 + 10);
      const bh = 16;
      const [bx, by] = blPlaceSvgBadge(lx, ay, bw, bh, b, c, placedBoxes, handleCoords);
      const cxB = bx + bw / 2, cyB = by + bh / 2;
      return `
        <line x1="${lx.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="${strokeCol}" stroke-width="1.4" stroke-dasharray="3 3" style="opacity:0.75"/>
        <line x1="${lx.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${cxB.toFixed(1)}" y2="${cyB.toFixed(1)}" stroke="${strokeCol}" stroke-width="1" style="opacity:0.45"/>
        <polygon points="${lx.toFixed(1)},${(ay - 6).toFixed(1)} ${(lx + 6).toFixed(1)},${ay.toFixed(1)} ${lx.toFixed(1)},${(ay + 6).toFixed(1)} ${(lx - 6).toFixed(1)},${ay.toFixed(1)}" fill="${strokeCol}" stroke="#090d16" stroke-width="1.8"/>
        <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="4" fill="#090d16" fill-opacity="0.92" stroke="${strokeCol}" stroke-width="1"/>
        <text x="${cxB.toFixed(1)}" y="${(by + 11.5).toFixed(1)}" text-anchor="middle" fill="${textCol}" font-size="9.5" font-weight="bold">${label}</text>
      `;
    };
    if (blLuxLiveSample.lampOn && (blLuxLiveSample.lampIsManual || Math.abs(blLuxLiveSample.lampActualPct - curLampPct) >= 3)) {
      liveDots += drawLiveTag(lx1, ly1, blLuxLiveSample.lampActualPct, blLuxLiveSample.lampIsManual, '#facc15', '#fde047');
    }
    if (blLuxLiveSample.fftOn && (blLuxLiveSample.fftIsManual || Math.abs(blLuxLiveSample.fftActualPct - curFftPct) >= 3)) {
      liveDots += drawLiveTag(lx2, ly2, blLuxLiveSample.fftActualPct, blLuxLiveSample.fftIsManual, '#22d3ee', '#67e8f9');
    }
  }

  const lp = blCurLearnPeriod();
  let sugPaths = '';
  if (lp.lampDiff && lp.lampSuggested) {
    sugPaths += `<path d="${blBuildCurveSvgPath(lp.lampSuggested, b)}" fill="none" stroke="#facc15" stroke-width="2" stroke-dasharray="6 4" style="opacity:0.85"/>`;
    if (lp.lampNewKnot && lp.lampNewIdx >= 0 && lp.lampSuggested[lp.lampNewIdx]) {
      const np = lp.lampSuggested[lp.lampNewIdx];
      const nx = blLuxToSvgX(np[0], b), ny = blPctToSvgY(np[1], b);
      sugPaths += `<circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="7" fill="none" stroke="#fde047" stroke-width="2" stroke-dasharray="2 2"/><text x="${nx.toFixed(1)}" y="${(ny - 9).toFixed(1)}" text-anchor="middle" fill="#fde047" font-size="9" font-weight="bold">+Mốc mới</text>`;
    }
  }
  if (lp.fftDiff && lp.fftSuggested) {
    sugPaths += `<path d="${blBuildCurveSvgPath(lp.fftSuggested, b)}" fill="none" stroke="#22d3ee" stroke-width="2" stroke-dasharray="6 4" style="opacity:0.85"/>`;
    if (lp.fftNewKnot && lp.fftNewIdx >= 0 && lp.fftSuggested[lp.fftNewIdx]) {
      const np = lp.fftSuggested[lp.fftNewIdx];
      const nx = blLuxToSvgX(np[0], b), ny = blPctToSvgY(np[1], b);
      sugPaths += `<circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="7" fill="none" stroke="#67e8f9" stroke-width="2" stroke-dasharray="2 2"/><text x="${nx.toFixed(1)}" y="${(ny - 9).toFixed(1)}" text-anchor="middle" fill="#67e8f9" font-size="9" font-weight="bold">+Mốc mới</text>`;
    }
  }
  const ghostDots = lp.pts.map((pt) => {
    const gx = blLuxToSvgX(pt.lux, b).toFixed(1);
    const gy = blPctToSvgY(pt.pct, b).toFixed(1);
    const col = pt.kind === 'fft' ? '#22d3ee' : '#facc15';
    return `<circle cx="${gx}" cy="${gy}" r="3.2" fill="${col}" style="opacity:0.45"/>`;
  }).join('');

  svg.innerHTML = `
    ${gridLines}
    ${ghostDots}
    <path d="${lampPath}" fill="none" stroke="#facc15" stroke-width="${blLuxCurveActive === 'lamp' ? 2.8 : 1.8}" stroke-linecap="round" stroke-linejoin="round" style="opacity:${blLuxCurveActive === 'lamp' ? 1 : 0.65}"/>
    <path d="${fftPath}" fill="none" stroke="#22d3ee" stroke-width="${blLuxCurveActive === 'fft' ? 2.8 : 1.8}" stroke-linecap="round" stroke-linejoin="round" style="opacity:${blLuxCurveActive === 'fft' ? 1 : 0.65}"/>
    ${sugPaths}
    ${previewPath}
    ${liveDots}
    ${handles}
    <text x="${b.W - b.padR}" y="${b.H - 3}" text-anchor="end" fill="#94a3b8" font-size="9">Lux (Log)</text>
  `;
}

function blRefreshLuxLearnPeriodUI() {
  const lp = blCurLearnPeriod();
  const isFftTab = (blLuxCurveActive === 'fft');
  const isViewingActive = (blLuxCurvePeriod === (blLuxLearnState.isNight ? 'night' : 'day'));
  const dwellTarget = Math.max(15, Number(blLuxLearnState.dwellTargetSec || 180));
  const isSceneLocked = isFftTab ? !!blLuxLearnState.fftSceneLocked : !!blLuxLearnState.lampSceneLocked;
  const badge = blEl('blLuxLearnBadge');
  if (badge) {
    const hasSug = isFftTab ? lp.fftDiff : lp.lampDiff;
    const hasNew = isFftTab ? lp.fftNewKnot : lp.lampNewKnot;
    const tag = blLuxLearnState.paused ? ' · ĐÃ TẠM DỪNG'
      : (isSceneLocked ? ' · Khóa học (Kịch bản)'
      : (hasNew ? ' · Có mốc mới đề xuất!' : (hasSug ? ' · Có gợi ý mới!' : '')));
    const pTag = blLuxCurvePeriod === 'night' ? 'Giờ Đêm' : 'Ngày & Tối';
    badge.textContent = `[${pTag}] Đèn: ${lp.lampSamples} mẫu · FFT: ${lp.fftSamples} mẫu${tag}`;
    badge.className = hasSug
      ? 'text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-200'
      : 'text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300';
  }
  const dwellWrap = blEl('blLuxDwellWrap');
  const dwellBar = blEl('blLuxDwellBar');
  const dwellTxt = blEl('blLuxDwellTxt');
  const curDwell = isViewingActive ? (isFftTab ? blLuxLearnState.fftDwellSec : blLuxLearnState.lampDwellSec) : 0;
  if (dwellWrap) {
    dwellWrap.classList.toggle('hidden', curDwell <= 0 || blLuxLearnState.paused || isSceneLocked);
    if (curDwell > 0 && dwellBar && dwellTxt) {
      const pct = Math.min(100, Math.round((curDwell / dwellTarget) * 100));
      dwellBar.style.width = `${pct}%`;
      dwellBar.className = `h-full transition-all ${isFftTab ? 'bg-cyan-400' : 'bg-amber-400'}`;
      dwellTxt.textContent = `${isFftTab ? 'FFT' : 'Đèn'} giữ tay: ${curDwell}/${dwellTarget}s`;
    }
  }
  const pauseBtn = blEl('blLuxLearnPauseBtn');
  if (pauseBtn) {
    pauseBtn.textContent = blLuxLearnState.paused ? '▶ Tiếp tục học' : '⏸ Tạm dừng học';
    pauseBtn.className = blLuxLearnState.paused
      ? 'px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-semibold'
      : 'px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium';
  }
  const hasCurSug = isFftTab ? lp.fftDiff : lp.lampDiff;
  const applyBtn = blEl('blLuxLearnApplyBtn');
  if (applyBtn) {
    applyBtn.disabled = !hasCurSug;
    applyBtn.style.opacity = hasCurSug ? '1' : '0.5';
    applyBtn.style.cursor = hasCurSug ? 'pointer' : 'not-allowed';
    applyBtn.textContent = `Áp dụng gợi ý (${isFftTab ? 'FFT' : 'Đèn'})`;
    applyBtn.className = hasCurSug
      ? 'px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold'
      : 'px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-semibold';
  }
  const rejBtn = blEl('blLuxLearnRejectBtn');
  if (rejBtn) {
    const canRej = hasCurSug || (isFftTab ? lp.fftSamples > 0 : lp.lampSamples > 0);
    rejBtn.disabled = !canRej;
    rejBtn.style.opacity = canRej ? '1' : '0.45';
    rejBtn.style.cursor = canRej ? 'pointer' : 'not-allowed';
    rejBtn.textContent = `Từ chối gợi ý (${isFftTab ? 'FFT' : 'Đèn'})`;
  }
  const undoBtn = blEl('blLuxLearnUndoBtn');
  if (undoBtn) undoBtn.classList.toggle('hidden', !lp.hasBackup);
  blRenderPeriodButtons();
  blRenderLuxTabButtons();
}

function blUpdateLuxLearnOverlay(d) {
  const lrn = (d && d.luxLearn) || null;
  if (!lrn) return;
  const normPeriod = (raw, pKey) => {
    const src = raw || {};
    const fbC = blLuxCurves[pKey] || blLuxCurves.day;
    const hasLampLrn = !!src.hasLampLearned && typeof src.lampLearned === 'string' && src.lampLearned.trim().length > 0;
    const hasFftLrn = !!src.hasFftLearned && typeof src.fftLearned === 'string' && src.fftLearned.trim().length > 0;
    const lampDiff = !!src.lampDiff;
    const fftDiff = !!src.fftDiff;
    return {
      lampSamples: Number(src.lampSamples || 0),
      fftSamples: Number(src.fftSamples || 0),
      hasBackup: !!src.hasBackup,
      hasLampLearned: hasLampLrn,
      hasFftLearned: hasFftLrn,
      lampLearned: hasLampLrn ? blParseLuxCurveStr(src.lampLearned, fbC.lamp) : null,
      fftLearned: hasFftLrn ? blParseLuxCurveStr(src.fftLearned, fbC.fft) : null,
      lampSuggested: lampDiff ? blParseLuxCurveStr(src.lampSuggested, fbC.lamp) : null,
      fftSuggested: fftDiff ? blParseLuxCurveStr(src.fftSuggested, fbC.fft) : null,
      lampDiff,
      fftDiff,
      lampNewKnot: !!src.lampNewKnot,
      fftNewKnot: !!src.fftNewKnot,
      lampNewIdx: Number.isInteger(src.lampNewIdx) ? src.lampNewIdx : -1,
      fftNewIdx: Number.isInteger(src.fftNewIdx) ? src.fftNewIdx : -1,
      pts: blParseLuxLearnPts(src.pts)
    };
  };

  const prevLp = blCurLearnPeriod();
  const prevAvail = `${blLuxCurvePeriod}|${prevLp.hasLampLearned}|${prevLp.hasFftLearned}|${prevLp.lampDiff}|${prevLp.fftDiff}`;
  const dayRaw = lrn.day || lrn;
  const nightRaw = lrn.night || {};
  try {
    const cur = JSON.parse(localStorage.getItem(BL_LEARN_LS_KEY) || '{}');
    let lsChg = false;
    if (dayRaw.hasLampLearned && typeof dayRaw.lampLearned === 'string' && dayRaw.lampLearned.trim()) { cur.day_lamp = dayRaw.lampLearned; lsChg = true; }
    if (dayRaw.hasFftLearned && typeof dayRaw.fftLearned === 'string' && dayRaw.fftLearned.trim()) { cur.day_fft = dayRaw.fftLearned; lsChg = true; }
    if (nightRaw.hasLampLearned && typeof nightRaw.lampLearned === 'string' && nightRaw.lampLearned.trim()) { cur.night_lamp = nightRaw.lampLearned; lsChg = true; }
    if (nightRaw.hasFftLearned && typeof nightRaw.fftLearned === 'string' && nightRaw.fftLearned.trim()) { cur.night_fft = nightRaw.fftLearned; lsChg = true; }
    if (lsChg) localStorage.setItem(BL_LEARN_LS_KEY, JSON.stringify(cur));
  } catch (e) {}

  blLuxLearnState = {
    mode: Number(lrn.mode ?? 1),
    isNight: !!lrn.isNight,
    paused: !!lrn.paused,
    sceneLocked: !!lrn.sceneLocked,
    lampSceneLocked: !!(lrn.lampSceneLocked ?? lrn.sceneLocked),
    fftSceneLocked: !!(lrn.fftSceneLocked ?? lrn.sceneLocked),
    dwellTargetSec: Number(lrn.dwellTargetSec || 180),
    lampDwellSec: Number(lrn.lampDwellSec || 0),
    fftDwellSec: Number(lrn.fftDwellSec || 0),
    day: normPeriod(dayRaw, 'day'),
    night: normPeriod(nightRaw, 'night')
  };
  const nextLp = blCurLearnPeriod();
  const nextAvail = `${blLuxCurvePeriod}|${nextLp.hasLampLearned}|${nextLp.hasFftLearned}|${nextLp.lampDiff}|${nextLp.fftDiff}`;
  if (nextAvail !== prevAvail) blRenderLuxPresetBar();

  blRefreshLuxLearnPeriodUI();
  if (!blLuxCurveDrag) blRenderLuxCurveSvg();
}

async function blLuxLearnAction(act) {
  const period = blLuxCurvePeriod;
  const kind = blLuxCurveActive;
  let normAct = act;
  if (act === 'apply_active') normAct = (kind === 'fft') ? 'apply_fft' : 'apply_lamp';
  else if (act === 'reject_active') normAct = (kind === 'fft') ? 'reject_fft' : 'reject_lamp';
  else if (act === 'resume_active') normAct = (kind === 'fft') ? 'resume_fft' : 'resume_lamp';
  const noPeriod = (normAct === 'pause_toggle' || normAct === 'pause_on' || normAct === 'pause_off' || normAct === 'resume_lamp' || normAct === 'resume_fft');
  const wireAct = noPeriod || normAct.endsWith('_day') || normAct.endsWith('_night') ? normAct : `${normAct}_${period}`;
  const modifiesCurveOnDevice = (normAct === 'apply_all' || normAct === 'apply_lamp' || normAct === 'apply_fft' || normAct === 'undo');
  try {
    const r = await blPostForm('lux/learn', { act: wireAct });
    const ok = !r || r.ok !== false;
    if (ok) {
      if (normAct === 'reset') {
        try {
          if (typeof localStorage !== 'undefined') {
            const cur = JSON.parse(localStorage.getItem(BL_LEARN_LS_KEY) || '{}');
            delete cur[`${period}_lamp`];
            delete cur[`${period}_fft`];
            if (period === 'day') { delete cur.lamp; delete cur.fft; }
            localStorage.setItem(BL_LEARN_LS_KEY, JSON.stringify(cur));
          }
        } catch (e) {}
      }
      const isFb = typeof getBedlightTransportMode === 'function' && getBedlightTransportMode() === 'firebase';
      if (modifiesCurveOnDevice) {
        blLuxCurvesDirty = false;
        blCfgHoldUntilMs = isFb ? (Date.now() + 2600) : 0;
        blCfgInit = false;
      }
      setTimeout(() => { if (typeof blRefreshStatus === 'function') blRefreshStatus(false); }, isFb ? 2700 : 350);
    }
    const pLbl = period === 'night' ? 'Giờ Đêm' : 'Ngày & Tối';
    const msgMap = {
      apply_all: `Đã áp dụng đường cong gợi ý (${pLbl}) từ thói quen!`,
      apply_lamp: `Đã áp dụng đường cong gợi ý cho Đèn (${pLbl})!`,
      apply_fft: `Đã áp dụng đường cong gợi ý cho LED FFT (${pLbl})!`,
      reject_lamp: `Đã từ chối gợi ý Đèn (${pLbl}) — giữ nguyên ★ Đã học & đường hiện tại!`,
      reject_fft: `Đã từ chối gợi ý LED FFT (${pLbl}) — giữ nguyên ★ Đã học & đường hiện tại!`,
      pause_toggle: `Đã ${blLuxLearnState.paused ? 'tiếp tục' : 'tạm dừng'} tự học thói quen Lux!`,
      resume_lamp: 'Đã nhả chế độ Tay — Đèn đang bám lại đường cong Lux!',
      resume_fft: 'Đã nhả chế độ Tay — LED FFT đang bám lại đường cong Lux!',
      undo: `Đã hoàn tác đường cong (${pLbl}) về mốc trước khi tự học!`,
      reset: `Đã xóa mẫu thói quen Lux (${pLbl})!`
    };
    if (blEl('blLuxSaveMsg')) {
      blEl('blLuxSaveMsg').textContent = ok ? (msgMap[normAct] || 'Đã cập nhật dữ liệu học Lux!') : 'Không thể thực hiện thao tác!';
    }
  } catch (e) {
    if (blEl('blLuxSaveMsg')) blEl('blLuxSaveMsg').textContent = 'Lỗi thao tác học Lux: ' + (e.message || e);
  }
}

function blHydrateLuxCurves(lampDayStr, fftDayStr, lampNightStr, fftNightStr) {
  blLastSyncedCurves = {
    lampDay: String(lampDayStr || ''),
    fftDay: String(fftDayStr || ''),
    lampNight: String(lampNightStr || ''),
    fftNight: String(fftNightStr || '')
  };
  blLuxCurvesDirty = false;
  blLuxCurves.day.lamp = blParseLuxCurveStr(lampDayStr, BL_LUX_LAMP_PRESETS.log_std.pts);
  blLuxCurves.day.fft = blParseLuxCurveStr(fftDayStr, BL_LUX_FFT_PRESETS.cie_std.pts);
  blLuxCurves.night.lamp = blParseLuxCurveStr(lampNightStr, BL_LUX_LAMP_NIGHT_PRESETS.night_std.pts);
  blLuxCurves.night.fft = blParseLuxCurveStr(fftNightStr, BL_LUX_FFT_NIGHT_PRESETS.night_std.pts);
  if (blLuxHistory.length === 0) {
    blLuxHistory = [{ ts: Date.now(), label: 'Mốc trên mạch', activePeriod: blLuxCurvePeriod, activeKind: blLuxCurveActive, curves: blCloneAllCurves(blLuxCurves) }];
    blLuxHistoryIdx = 0;
  } else {
    blPushLuxHistory('Đồng bộ từ mạch');
  }
  blRenderPeriodButtons();
  blRenderLuxTabButtons();
  blRenderLuxPresetBar();
  blRenderLuxCurveInputs();
  blRenderLuxCurveSvg();
  blUpdateLuxEditorControls();
}

function blSyncLuxCurvesIfServerChanged(d) {
  if (!d || !d.settings || blLuxCurveDrag || blLuxCurvesDirty || Date.now() < blCfgHoldUntilMs) return;
  const srvLampDay = String(d.settings.luxLampCurve || '');
  const srvFftDay = String(d.settings.luxFftCurve || '');
  const srvLampNight = String(d.settings.luxLampNightCurve || '');
  const srvFftNight = String(d.settings.luxFftNightCurve || '');
  if (!srvLampDay && !srvFftDay && !srvLampNight && !srvFftNight) return;
  if (srvLampDay !== blLastSyncedCurves.lampDay || srvFftDay !== blLastSyncedCurves.fftDay ||
      srvLampNight !== blLastSyncedCurves.lampNight || srvFftNight !== blLastSyncedCurves.fftNight) {
    blHydrateLuxCurves(srvLampDay, srvFftDay, srvLampNight, srvFftNight);
  }
}

function blRefreshLuxReadoutText() {
  const rd = blEl('blLuxCurveLiveReadout');
  if (!rd) return;
  const s = blLuxLiveSample;
  if (!s.valid) {
    rd.textContent = 'Chưa có VEML7700 — kéo chấm trên đồ thị để chỉnh trước';
    return;
  }
  const activeRunPer = s.isNightCurve ? 'night' : 'day';
  const cur = blCurLuxCurves();
  const cLampPct = Math.round(blEvalLogLuxCurve(s.ambLux, cur.lamp));
  const cFftPct = Math.round(blEvalLogLuxCurve(s.fftLux, cur.fft));
  if (blLuxCurvePeriod !== activeRunPer) {
    const runLbl = activeRunPer === 'night' ? 'Giờ Đêm' : 'Ngày & Tối';
    const viewLbl = blLuxCurvePeriod === 'night' ? 'Giờ Đêm' : 'Ngày & Tối';
    rd.textContent = `(Đang chạy: ${runLbl} · Đang xem: ${viewLbl}) Thử: Đèn ${cLampPct}% | FFT ${cFftPct}%`;
    return;
  }
  const lTag = s.lampIsManual ? ` (Tay ${s.lampActualPct}%)` : (s.manualFollow ? ' (Bám tay)' : '');
  const fTag = s.fftIsManual ? ` (Tay ${s.fftActualPct}%)` : (s.fftManualFollow ? ' (Bám tay)' : '');
  rd.textContent = `Đèn: ${s.ambLux.toFixed(1)}Lx→${cLampPct}%${lTag} | FFT: ${s.fftLux.toFixed(1)}Lx→${cFftPct}%${fTag}`;
}

function blUpdateLuxCurveLiveDots(d) {
  const rm = (d && d.room) || {};
  const valid = !!rm.vemlOk;
  const isNightCurve = !!rm.isNightCurve;
  if (!blLuxPeriodUserPicked && valid && !blLuxCurveDrag) {
    const wantPer = isNightCurve ? 'night' : 'day';
    if (blLuxCurvePeriod !== wantPer) {
      blLuxCurvePeriod = wantPer;
      blRenderPeriodButtons();
      blRenderLuxPresetBar();
      blRenderLuxCurveInputs();
      blRefreshLuxLearnPeriodUI();
    }
  }
  const ambLux = Number(rm.lux || 0);
  const fftLux = Number(rm.fftLux ?? rm.lux ?? 0);
  const activeRunC = blLuxCurves[isNightCurve ? 'night' : 'day'] || blLuxCurves.day;
  const lampPct = Math.round(blEvalLogLuxCurve(ambLux, activeRunC.lamp));
  const fftPct = Math.round(blEvalLogLuxCurve(fftLux, activeRunC.fft));
  const lampOn = Number(d?.lamp || 0) > 0;
  const fftOn = !!d?.fftOn;
  const lampActualPct = Number(rm.lampActualPct ?? 0);
  const lampIsManual = !!rm.lampIsManual;
  const fftActualPct = Number(rm.fftActualPct ?? 0);
  const fftIsManual = !!rm.fftIsManual;
  const nightBlend = Number(rm.nightBlend ?? (isNightCurve ? 1 : 0));
  const blendBadge = blEl('blLuxBlendBadge');
  if (blendBadge) {
    const blending = valid && nightBlend > 0.01 && nightBlend < 0.99;
    blendBadge.classList.toggle('hidden', !blending);
    if (blending) blendBadge.textContent = `Giao thoa Đêm ${Math.round(nightBlend * 100)}%`;
  }
  blLuxLiveSample = {
    valid,
    isNightCurve,
    nightBlend,
    ambLux,
    fftLux,
    lampPct,
    fftPct,
    fftHw: Number(rm.luxFftHw || d?.fftHwBr || 0),
    manualFollow: !!rm.lampManualLuxFollow,
    fftManualFollow: !!rm.fftManualLuxFollow,
    lampOn,
    lampActualPct,
    lampIsManual,
    fftOn,
    fftActualPct,
    fftIsManual
  };
  blRenderPeriodButtons();
  blRefreshLuxReadoutText();
  blUpdateLuxEditorControls();
  if (!blLuxCurveDrag) blRenderLuxCurveSvg();
}

async function blSaveLuxSettings(reset) {
  if (blLuxLivePreviewOn) await blToggleLuxLivePreview(false);
  const pNum = (id, fb) => { const n = parseFloat(blEl(id)?.value); return Number.isNaN(n) ? fb : n; };
  const darkTh = Math.round(pNum('blCLuxDark', 15));
  const brightTh = Math.max(darkTh + 10, Math.round(pNum('blCLuxBright', 100)));
  if (reset) {
    const prev = blCloneAllCurves(blLuxCurves);
    blLuxCurves.day.lamp = BL_LUX_LAMP_PRESETS.log_std.pts.map((p) => p.slice());
    blLuxCurves.day.fft = BL_LUX_FFT_PRESETS.cie_std.pts.map((p) => p.slice());
    blLuxCurves.night.lamp = BL_LUX_LAMP_NIGHT_PRESETS.night_std.pts.map((p) => p.slice());
    blLuxCurves.night.fft = BL_LUX_FFT_NIGHT_PRESETS.night_std.pts.map((p) => p.slice());
    if (blEl('blCLuxLearnMode')) blEl('blCLuxLearnMode').value = '1';
    if (blEl('blCLuxCrossfade')) blEl('blCLuxCrossfade').value = '0';
    if (blEl('blCLuxRespSpeed')) blEl('blCLuxRespSpeed').value = '1';
    if (blEl('blCLuxFftAmb')) blEl('blCLuxFftAmb').value = '0';
    if (blEl('blCLuxDwellSec')) blEl('blCLuxDwellSec').value = '180';
    blPushLuxHistory('Mặc định toàn bộ', prev);
    blRenderLuxPresetBar();
    blRenderLuxCurveInputs();
    blRenderLuxCurveSvg();
  }
  const body = reset ? { reset: 5 } : {
    luxLampAuto: blEl('blCLuxLampEn').checked ? 1 : 0,
    luxFftAuto: blEl('blCLuxFftEn').checked ? 1 : 0,
    luxSleepAssist: blEl('blCLuxSlpEn').checked ? 1 : 0,
    luxDarkTh: darkTh,
    luxBrightTh: brightTh,
    luxSleepBrightVeto: Math.round(pNum('blCLuxSlpBr', 80)),
    luxLampK10: Math.round(Math.max(0, pNum('blCLuxKLamp', 0)) * 10),
    luxLampK25_10: Math.round(Math.max(0, pNum('blCLuxK25', 0)) * 10),
    luxLampK50_10: Math.round(Math.max(0, pNum('blCLuxK50', 0)) * 10),
    luxLampK75_10: Math.round(Math.max(0, pNum('blCLuxK75', 0)) * 10),
    luxFftK10: Math.round(Math.max(0, pNum('blCLuxKFft', 0)) * 10),
    luxLampCurve: blFormatLuxCurveStr(blLuxCurves.day.lamp),
    luxFftCurve: blFormatLuxCurveStr(blLuxCurves.day.fft),
    luxLampNightCurve: blFormatLuxCurveStr(blLuxCurves.night.lamp),
    luxFftNightCurve: blFormatLuxCurveStr(blLuxCurves.night.fft),
    luxLearnMode: Math.round(pNum('blCLuxLearnMode', 1)),
    luxLearnDwellSec: Math.round(pNum('blCLuxDwellSec', 180)),
    luxCrossfadeMin: Math.round(pNum('blCLuxCrossfade', 0)),
    luxRespSpeed: Math.round(pNum('blCLuxRespSpeed', 1)),
    luxFftUseAmbLux: Math.round(pNum('blCLuxFftAmb', 0)) ? 1 : 0
  };
  try {
    const r = await blPostForm('settings', body);
    const ok = !r || r.ok !== false;
    if (ok) {
      blLastSyncedCurves = {
        lampDay: blFormatLuxCurveStr(blLuxCurves.day.lamp),
        fftDay: blFormatLuxCurveStr(blLuxCurves.day.fft),
        lampNight: blFormatLuxCurveStr(blLuxCurves.night.lamp),
        fftNight: blFormatLuxCurveStr(blLuxCurves.night.fft)
      };
      blLuxCurvesDirty = false;
      blCfgHoldUntilMs = Date.now() + 3000;
      blCfgInit = false;
      blUpdateLuxEditorControls();
    }
    blEl('blLuxSaveMsg').textContent = ok ? 'Đã lưu cài đặt Ánh sáng VEML7700 vào Flash NVS!' : 'Lỗi lưu cài đặt Ánh sáng!';
  } catch (e) {
    blEl('blLuxSaveMsg').textContent = 'Lỗi lưu cài đặt Ánh sáng: ' + (e.message || e);
  }
}

async function blCalibrateLux() {
  if (!confirm('Hãy TẮT đèn trần phòng ngủ (~20 giây), sau đó bấm OK để hệ thống tự bật/tắt Đèn (25/50/75/100%) & FFT đo hệ số dội vào VEML7700?')) return;
  try {
    const r = await blPostForm('lux/calibrate', {});
    const ok = !r || r.ok !== false;
    blEl('blLuxSaveMsg').textContent = ok
      ? 'Đã bắt đầu Tự hiệu chuẩn VEML7700 6 bước (~20s) — xin chờ xong không bấm tay...'
      : 'Không khởi động được hiệu chuẩn (kiểm tra VEML7700)!';
  } catch (e) {
    blEl('blLuxSaveMsg').textContent = 'Lỗi hiệu chuẩn VEML7700: ' + (e.message || e);
  }
}

async function blSaveSleepSettings(reset) {
  const pInt = (v, fb) => { const n = parseInt(v, 10); return Number.isNaN(n) ? fb : n; };
  const body = reset ? { reset: 4 } : {
    sleepMinDist: pInt(blEl('blCSlpMinDist').value, 0),
    sleepMaxDist: pInt(blEl('blCSlpMaxDist').value, 0),
    sleepMoveMax: pInt(blEl('blCSlpMoveMax').value, 20),
    sleepMaxLampBr: pInt(blEl('blCSlpMaxLampBr').value, 12),
    sleepMinDur: pInt(blEl('blCSlpMinDur').value, 30),
    sleepDayNap: blEl('blCSlpDayNap').checked ? 1 : 0
  };
  try {
    const r = await blPostForm('settings', body);
    const ok = !r || r.ok !== false;
    if (ok) {
      blCfgHoldUntilMs = Date.now() + 3000;
      blCfgInit = false;
      if (!reset) {
        blLastThresholds.sleepMinDist = body.sleepMinDist;
        blLastThresholds.sleepMaxDist = body.sleepMaxDist;
        if (blSubTab === 1 && blCachedLogs.length) blDrawLogs();
      }
    }
    blEl('blSleepCfgSaveMsg').textContent = ok ? 'Đã lưu cài đặt nhận diện giấc ngủ vào Flash NVS!' : 'Lỗi lưu cài đặt giấc ngủ!';
  } catch (e) {
    blEl('blSleepCfgSaveMsg').textContent = 'Lỗi lưu cài đặt giấc ngủ: ' + (e.message || e);
  }
}

function blCalibrateBedZone() {
  if (!blLastStatus || !blLastStatus.radar) {
    blEl('blSleepCfgSaveMsg').textContent = 'Radar đang trống — hãy nằm lên giường rồi bấm lại!';
    return;
  }
  const d = Number(blLastStatus.dist || 0);
  if (d <= 0) {
    blEl('blCSlpMinDist').value = 0;
    blEl('blCSlpMaxDist').value = 115;
  } else {
    blEl('blCSlpMinDist').value = Math.max(0, d - 40);
    blEl('blCSlpMaxDist').value = Math.min(600, d + 40);
  }
  blEl('blSleepCfgSaveMsg').textContent = `Đã gợi ý vùng giường ${blEl('blCSlpMinDist').value}–${blEl('blCSlpMaxDist').value} cm (bấm Lưu Giấc ngủ để áp dụng).`;
}

async function blDismissSleep() {
  if (!confirm('Xác nhận bạn đang thức? Hệ thống sẽ hủy phiên đang chạy và tạm khóa nhận diện 30 phút.')) return;
  try {
    await blPostForm('sleep/dismiss', {});
    setTimeout(() => blRefreshStatus(false), getBedlightTransportMode() === 'firebase' ? 1200 : 200);
  } catch (e) {}
}

async function blDeleteSleepSession(btn) {
  const st = btn?.dataset?.s || '';
  const en = btn?.dataset?.e || '';
  if (!st || !en) return;
  if (!confirm(`Xóa phiên ngủ ${st} → ${en} khỏi lịch sử?`)) return;
  try {
    const r = await blPostForm('sleep_sessions/delete', { startTS: st, endTS: en });
    if (!r || r.ok !== false) {
      blCachedSessions = blCachedSessions.filter(x => !(x.startTS === st && x.endTS === en));
      blDrawLogs();
      if (getBedlightTransportMode() === 'firebase') {
        setTimeout(() => blLoadLogs(), 2000);
      } else {
        blLoadLogs();
      }
    }
  } catch (e) {}
}

async function blSaveSlots() {
  const body = {
    s0: Number(blEl('blSlot0').value),
    s1: Number(blEl('blSlot1').value),
    s2: Number(blEl('blSlot2').value),
    s3: Number(blEl('blSlot3').value),
    s4: Number(blEl('blSlot4').value)
  };
  try {
    const r = await blPostForm('slots', body);
    const ok = !r || r.ok !== false;
    blEl('blSlotMsg').textContent = ok ? 'Đã lưu 5 ô nút bấm vào Flash NVS!' : 'Lỗi lưu nút bấm!';
  } catch (e) {
    blEl('blSlotMsg').textContent = 'Lỗi lưu nút bấm: ' + (e.message || e);
  }
}

function blSetBinhTien() {
  blEl('blLatIn').value = BL_DEFAULT_HOME_LOC.lat;
  blEl('blLonIn').value = BL_DEFAULT_HOME_LOC.lon;
  if (blEl('blLocNameIn')) blEl('blLocNameIn').value = BL_DEFAULT_HOME_LOC.name;
}

async function blSaveLoc() {
  const lat = blEl('blLatIn').value.trim();
  const lon = blEl('blLonIn').value.trim();
  const name = blEl('blLocNameIn') ? blEl('blLocNameIn').value.trim() : '';
  const la = Number(lat), lo = Number(lon);
  if (!lat || !lon || !Number.isFinite(la) || !Number.isFinite(lo) || la < -90 || la > 90 || lo < -180 || lo > 180) {
    blEl('blLocMsg').textContent = 'Vĩ độ (-90..90) hoặc Kinh độ (-180..180) không hợp lệ!';
    return;
  }
  try {
    const r = await blPostForm('location', { lat, lon, name });
    const ok = !r || r.ok !== false;
    blEl('blLocMsg').textContent = ok ? 'Đã cập nhật tọa độ Nhà và đang tải lại thời tiết!' : 'Lỗi cập nhật tọa độ!';
    if (ok) {
      blHomeLoc = { lat, lon, name: name || blHomeLoc.name || BL_DEFAULT_HOME_LOC.name };
      blHomeLocOverrideUntilMs = Date.now() + 8000;
      try { localStorage.setItem('ee_bedlight_home_loc', JSON.stringify(blHomeLoc)); } catch (e) {}
      if (blEl('blHomeWxName')) blEl('blHomeWxName').textContent = blHomeLoc.name;
      setTimeout(() => blLoadHomeWeather(false), 2200);
    }
  } catch (e) {
    blEl('blLocMsg').textContent = 'Lỗi cập nhật tọa độ: ' + (e.message || e);
  }
}

function blNormSearch(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function blRenderIrList() {
  const listEl = blEl('blIrList');
  const d = blCachedIrData;
  if (!listEl || !d) return;
  const q = blNormSearch(blEl('blIrFilterIn')?.value || '');
  const keys = (d.keys || []).filter((k) => {
    if (!q) return true;
    return blNormSearch(k.label).includes(q) || blNormSearch(k.codeHex).includes(q);
  });
  if (!keys.length) {
    listEl.innerHTML = `<div class="col-span-full bl-inset p-4 text-center text-xs text-slate-400">Không tìm thấy phím IR nào khớp "${blEscHtml(blEl('blIrFilterIn')?.value || '')}".</div>`;
    return;
  }
  listEl.innerHTML = keys.map(k => {
    const idx = Number(k.index);
    const isLearning = d.learnIdx === idx;
    return `<div class="bl-inset ${isLearning ? 'border-amber-500/60' : ''} px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs">
      <div class="min-w-0 flex-1">
        <b class="text-slate-100 truncate block">${blEscHtml(k.label)}</b>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <input id="blIrh${idx}" type="text" value="${blEscHtml(k.codeHex)}" onchange="blIrSet(${idx}, this.value)" class="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-slate-200 font-mono text-[11px]">
        <button type="button" onclick="blIrOp('learn', ${idx})" class="px-2.5 py-1 rounded-lg ${isLearning ? 'bg-amber-600 border-amber-400' : 'bg-cyan-600/25 hover:bg-cyan-600/35 border-cyan-500/40 text-cyan-200'} border text-white font-medium">${isLearning ? 'Hủy' : 'Học'}</button>
        <button type="button" onclick="blIrOp('test', ${idx})" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">Thử</button>
        <button type="button" onclick="blIrOp('clear', ${idx})" class="px-2 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-700/60 text-rose-200">Xóa</button>
      </div>
    </div>`;
  }).join('');
}

async function blLoadIrList() {
  try {
    const mode = getBedlightTransportMode();
    const r = (mode === 'firebase')
      ? await blFetchWithTimeout(blGetFirebaseBase() + '/ir.json', { cache: 'no-store' }, 6000)
      : await blFetch('ir/list');
    const d = await r.json();
    if (!d) return;
    blCachedIrData = d;
    const st = blEl('blIrStatusMsg');
    if (st) {
      if (d.learnIdx >= 0) {
        st.textContent = `>>> ĐANG CHỜ BẤM REMOTE CHO PHÍM #${d.learnIdx + 1} <<<`;
        st.className = 'text-xs text-amber-400 font-semibold';
      } else if (d.unsaved) {
        st.textContent = '* CÓ THAY ĐỔI CHƯA LƯU FLASH! Nhớ bấm [Lưu 30 phím vào Flash].';
        st.className = 'text-xs text-amber-400';
      } else {
        st.textContent = 'Sẵn sàng. Bấm [Học] hoặc sửa mã HEX rồi bấm [Lưu 30 phím vào Flash].';
        st.className = 'text-xs text-slate-400';
      }
    }
    blRenderIrList();
  } catch (e) {}
}

async function blIrOp(op, idx) {
  await blPostForm('ir/action', idx !== undefined ? { op, idx } : { op });
  blLoadIrList();
}

async function blIrSet(idx, hex) {
  await blPostForm('ir/action', { op: 'set', idx, hex });
  blLoadIrList();
}

async function blExportIr() {
  const mode = getBedlightTransportMode();
  const r = (mode === 'firebase')
    ? await blFetchWithTimeout(blGetFirebaseBase() + '/ir.json', { cache: 'no-store' }, 6000)
    : await blFetch('ir/export');
  const txt = await r.text();
  const blob = new Blob([txt], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bedlight_ir_backup.json';
  a.click();
  URL.revokeObjectURL(url);
}

async function blImportIr() {
  if (getBedlightTransportMode() === 'firebase') {
    return alert('Khôi phục tệp .json cần thực hiện khi mở trực tiếp http://' + getBedlightFallbackHost() + ' trong Wi-Fi nhà.');
  }
  const f = blEl('blIrFile').files[0];
  if (!f) return alert('Chọn tệp JSON sao lưu IR!');
  const r = await blFetch('ir/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: await f.text()
  });
  blEl('blIrStatusMsg').textContent = r.ok ? 'Đã khôi phục và lưu 30 phím IR vào Flash!' : 'Tệp JSON không hợp lệ!';
  blLoadIrList();
}

async function blLoadGifs() {
  try {
    const mode = getBedlightTransportMode();
    const r = (mode === 'firebase')
      ? await blFetchWithTimeout(blGetFirebaseBase() + '/gifs.json', { cache: 'no-store' }, 6000)
      : await blFetch('gifs');
    const d = await r.json();
    const el = blEl('blGifList');
    if (!d || !d.mounted) {
      el.innerHTML = '<div class="col-span-full text-xs text-slate-400">Chưa cắm thẻ microSD trên ESP32.</div>';
      return;
    }
    if (!d.files || !d.files.length) {
      el.innerHTML = '<div class="col-span-full text-xs text-slate-400">Chưa có tệp .gif nào trong /gifs.</div>';
      return;
    }
    const base = getBedlightApiBase();
    el.innerHTML = d.files.map(f => {
      const safeName = encodeURIComponent(f.name);
      const escName = blEscHtml(f.name);
      const thumbHtml = (mode === 'firebase')
        ? `<div class="w-full h-24 bg-slate-900 rounded-lg flex flex-col items-center justify-center text-cyan-400 border border-slate-800"><span class="text-xs font-mono font-bold">GIF</span><span class="text-[10px] text-slate-500 mt-1">Xem trước ở Wi-Fi nhà</span></div>`
        : `<img src="${base}/api/gifs/raw?name=${safeName}" loading="lazy" alt="${escName}" class="w-full h-24 object-contain bg-black rounded-lg">`;
      return `<div class="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 text-center">
        ${thumbHtml}
        <div class="text-xs break-all text-slate-200"><b>${escName}</b> <span class="text-slate-400">(${Math.round(Number(f.size || 0) / 1024)}KB)</span></div>
        <div class="flex justify-center gap-1.5 text-xs">
          <button data-gif="${escName}" onclick="blPlayGif(this.dataset.gif)" class="px-2.5 py-1 rounded bg-cyan-700 hover:bg-cyan-600 border border-cyan-500 text-white">Phát</button>
          ${mode === 'firebase' ? '' : `<button data-gif="${escName}" onclick="blDelGif(this.dataset.gif)" class="px-2.5 py-1 rounded bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white">Xóa</button>`}
        </div>
      </div>`;
    }).join('');
  } catch (e) {}
}

async function blUploadGifs() {
  const mode = getBedlightTransportMode();
  if (mode === 'firebase') {
    return alert('Tải tệp .gif lên thẻ SD cần mở trực tiếp http://' + getBedlightFallbackHost() + ' khi chung Wi-Fi nhà.');
  }
  const files = Array.from(blEl('blGifFile').files || []);
  if (!files.length) return alert('Chọn ít nhất 1 tệp .gif!');
  const base = getBedlightApiBase();
  let okCount = 0;
  let failCount = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const ok = await new Promise(res => {
      const fd = new FormData();
      fd.append('file', f, f.name);
      const xhr = new XMLHttpRequest();
      xhr.upload.onprogress = e => {
        if (e.lengthComputable) {
          blEl('blUpProg').textContent = `Đang tải (${i + 1}/${files.length}) ${f.name}: ${Math.round(e.loaded * 100 / e.total)}%`;
        }
      };
      xhr.onload = () => res(xhr.status >= 200 && xhr.status < 300);
      xhr.onerror = () => res(false);
      xhr.open('POST', base + '/api/gifs/upload');
      const tok = typeof blGetDeviceToken === 'function' ? blGetDeviceToken() : '';
      if (tok) xhr.setRequestHeader('X-Device-Token', tok);
      xhr.send(fd);
    });
    if (ok) okCount++; else failCount++;
  }
  blEl('blUpProg').textContent = failCount
    ? `Đã tải ${okCount}/${files.length} tệp GIF (thất bại ${failCount} tệp).`
    : `Đã tải lên xong ${okCount} tệp GIF!`;
  blEl('blGifFile').value = '';
  blLoadGifs();
}

async function blDelGif(n) {
  if (confirm('Xóa ' + n + ' khỏi thẻ SD?')) {
    await blPostForm('gifs/delete', { name: n });
    blLoadGifs();
  }
}

function blPlayGif(n) {
  return blPostForm('gifs/play', { name: n });
}

function blEscHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

async function blLoadHealth() {
  blLastHealthAt = Date.now();
  try {
    const mode = getBedlightTransportMode();
    let d = null;
    if (mode === 'firebase') {
      const r = await blFetchWithTimeout(blGetFirebaseBase() + '/health.json', { cache: 'no-store' }, 6000);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      d = await r.json();
    } else {
      const r = await blFetch('health', { cache: 'no-store' });
      d = await r.json();
    }
    if (d && (d.bedlight || d.fft)) {
      blRenderHealth(d);
    }
  } catch (e) {
    const cards = blEl('blDualHealthCards');
    if (cards && cards.innerHTML.includes('Đang tải')) {
      cards.innerHTML = `<div class="text-slate-400">Chưa đọc được dữ liệu giám sát (${blEscHtml(e.message || 'Offline')})</div>`;
    }
  }
}

function blRenderHealth(d) {
  const cards = blEl('blDualHealthCards');
  const evEl = blEl('blHealthEvents');
  const metaEl = blEl('blHealthMeta');
  if (!cards || !evEl) return;

  const isCrash = (code) => [4, 5, 6, 7, 9].includes(Number(code));
  const bed = d.bedlight || {};
  const fft = d.fft || {};
  const bCrash = isCrash(bed.resetCode);
  const fCrash = isCrash(fft.resetCode);
  const pwrPct = fft.online ? Math.max(0, Math.min(100, Number(fft.powerScalePct || 0))) : 0;
  const pwrColor = !fft.online ? 'bg-slate-600' : (pwrPct >= 90 ? 'bg-emerald-500' : (pwrPct >= 65 ? 'bg-amber-400' : 'bg-rose-500'));

  const bedIp = (typeof blLastStatus !== 'undefined' && blLastStatus && blLastStatus.ip) ? blLastStatus.ip : '--';
  const bedHost = (typeof blLastStatus !== 'undefined' && blLastStatus && blLastStatus.host) ? `${blLastStatus.host}.local` : 'esp32-s3-bedlight.local';

  cards.innerHTML = `
    <div class="bl-inset ${bCrash ? 'border-rose-500/60' : ''} p-3 flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2">
        <div class="font-bold text-cyan-300">1. ESP32-S3 BEDLIGHT</div>
        <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border ${bCrash ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'}">
          ${blEscHtml(bed.resetReason || '--')} · Boot #${Number(bed.bootCount || 0)}
        </span>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Uptime: <b class="text-white">${blFmtUptime(bed.uptimeSec || 0)}</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Heap: <b class="text-white">${Number(bed.freeHeapKb || 0)}/${Number(bed.minFreeHeapKb || 0)} KB</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Nhiệt: <b class="text-white">${Number(bed.chipTemp || 0).toFixed(1)}°C</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Wi-Fi: <b class="text-white">${Number(bed.rssi || 0)} dBm</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Rớt Wi-Fi / FB: <b class="${(bed.wifiDrops || bed.fbFails) ? 'text-amber-300' : 'text-white'}">${Number(bed.wifiDrops || 0)} / ${Number(bed.fbFails || 0)}</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">ESP-NOW / SD: <b class="text-white">${Number(bed.espNowFails || 0)} · ${bed.sdMounted ? 'SD OK' : 'NO SD'}</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5 col-span-2 sm:col-span-3 font-mono">IP: <b class="text-cyan-300">${blEscHtml(bedIp)}</b> · <span class="text-slate-400">${blEscHtml(bedHost)}</span></div>
      </div>
    </div>

    <div class="bl-inset ${!fft.online ? 'border-amber-500/50' : (fCrash ? 'border-rose-500/60' : '')} p-3 flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2">
        <div class="font-bold text-amber-300">2. ESP32-S3 LED MATRIX FFT</div>
        <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border ${!fft.online ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : (fCrash ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300')}">
          ${fft.online ? `${blEscHtml(fft.resetReason || '--')} · Boot #${Number(fft.bootCount || 0)}` : 'MẤT KẾT NỐI'}
        </span>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Uptime: <b class="text-white">${blFmtUptime(fft.uptimeSec || 0)}</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Heap: <b class="text-white">${Number(fft.freeHeapKb || 0)}/${Number(fft.minFreeHeapKb || 0)} KB</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Nhiệt: <b class="text-white">${Number(fft.chipTemp || 0).toFixed(1)}°C</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Rớt Wi-Fi / NOW: <b class="${(fft.wifiDrops || fft.espNowFails) ? 'text-amber-300' : 'text-white'}">${Number(fft.wifiDrops || 0)} / ${Number(fft.espNowFails || 0)}</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">PAJ7620 / I2C Rec: <b class="text-white">${fft.pajOk ? 'OK' : 'ERR'} · ${Number(fft.i2cRecoveries || 0)}</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">Max Frame / Br: <b class="text-white">${Number(fft.maxFrameMs || 0)}ms · ${Number(fft.hwBrightness || 0)}</b></div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-1.5 col-span-2 sm:col-span-3">Cảm biến I2C: <b class="text-cyan-300">SHT45:${fft.shtOk ? 'OK' : '--'} · SCD40:${fft.scdOk ? 'OK' : '--'} · DS3231:${fft.rtcValid ? 'OK' : (fft.rtcOk ? '0' : '--')} · VEML7700:${fft.vemlOk ? Number(fft.roomLux || 0).toFixed(1) + 'Lx' : '--'}</b></div>
      </div>
      <div class="bg-slate-900/90 border border-slate-800 rounded-lg p-2">
        <div class="flex items-center justify-between text-[11px] mb-1">
          <span class="text-slate-300">Auto Power Limiter (Ngưỡng ${Number(fft.maxLedMa || 1800)} mA)</span>
          <b class="font-mono ${!fft.online ? 'text-slate-400' : (pwrPct < 85 ? 'text-amber-300' : 'text-emerald-300')}">${fft.online ? `${Number(fft.estCurrentMa || 0)} mA (${pwrPct}%)` : '--'}</b>
        </div>
        <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div class="h-full ${pwrColor} transition-all" style="width:${pwrPct}%"></div>
        </div>
      </div>
    </div>
  `;

  const evs = Array.isArray(d.events) ? d.events : [];
  if (metaEl) metaEl.textContent = `${evs.length} sự kiện (RAM + /logs/health.csv)`;
  if (!evs.length) {
    evEl.innerHTML = `<div class="text-slate-500 text-xs py-2">Chưa có sự cố hay reset nào được ghi nhận.</div>`;
    return;
  }
  evEl.innerHTML = evs.map(ev => {
    const lvl = String(ev.lvl || 'INFO').toUpperCase();
    const lvlCls = lvl === 'CRIT'
      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
      : (lvl === 'WARN' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30');
    const devCls = ev.dev === 'FFT' ? 'text-amber-300' : 'text-cyan-300';
    return `<div class="flex items-start gap-2 bg-slate-950/70 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
      <span class="text-[10px] px-1.5 py-0.5 rounded border font-bold shrink-0 ${lvlCls}">${blEscHtml(lvl)}</span>
      <span class="text-[11px] font-bold shrink-0 ${devCls}">[${blEscHtml(ev.dev || '?')}]</span>
      <span class="text-[11px] text-slate-400 shrink-0">${blEscHtml(ev.ts || '')}</span>
      <span class="text-[11px] text-slate-200 break-words">${blEscHtml(ev.msg || '')}</span>
    </div>`;
  }).join('');
}

async function blClearHealthLogs() {
  if (!confirm('Xóa nhật ký sự cố trong RAM và tệp /logs/health.csv trên thẻ SD?')) return;
  try {
    await blPostForm('health/clear', {});
    setTimeout(blLoadHealth, 500);
  } catch (e) {
    alert('Lỗi xóa log: ' + (e.message || e));
  }
}


// --- Tích hợp Tab 2. Server & ĐT trong Settings Modal ---
async function loadBedlightHostSetting() {
  const inp = blEl('bedlightHostInput');
  const tokInp = blEl('bedlightTokenInput');
  if (tokInp && typeof blGetDeviceToken === 'function') {
    tokInp.value = blGetDeviceToken();
  }
  if (inp) {
    inp.value = getBedlightFallbackHost();
  }
}

function blOnOtaTargetChange() {
  const sel = blEl('blOtaTarget');
  const wrap = blEl('blOtaCustomIpWrap');
  const fWrap = blEl('blOtaFileWrap');
  if (!sel || !wrap) return;
  const isCustom = sel.value === 'custom';
  wrap.classList.toggle('hidden', !isCustom);
  if (fWrap) fWrap.className = isCustom ? '' : 'sm:col-span-2';
}

async function blLoadOtaTargets() {
  const mode = getBedlightTransportMode();
  const sel = blEl('blOtaTarget');
  const hint = blEl('blOtaHint');
  const st = blEl('blOtaStatus');
  if (mode !== 'direct') {
    if (sel) sel.disabled = true;
    if (hint) hint.textContent = 'Chỉ dùng ở Wi-Fi nhà';
    if (st) st.textContent = `Để nạp Firmware OTA, mở trực tiếp http://${getBedlightFallbackHost()} khi đang ở Wi-Fi nhà.`;
    return;
  }
  const fftHost = (localStorage.getItem('ee_fft_host') || 'esp32-led-dashboard.local').trim();
  if (sel) {
    sel.disabled = false;
    sel.options[0].textContent = `Smart Bedlight (${window.location.hostname} - Direct Web OTA)`;
    sel.options[1].textContent = `LED Matrix FFT 32x16 (${fftHost} - Direct Web OTA)`;
  }
  if (hint) hint.textContent = 'Update.h Direct ESP32 (Không cần PC)';
}

async function blStartOtaUpload() {
  const mode = getBedlightTransportMode();
  if (mode !== 'direct') {
    return alert(`Để nạp Firmware OTA an toàn, mở trực tiếp http://${getBedlightFallbackHost()} trên Wi-Fi nhà!`);
  }
  const sel = blEl('blOtaTarget');
  const fileEl = blEl('blOtaFile');
  const customEl = blEl('blOtaCustomIp');
  const st = blEl('blOtaStatus');
  const logEl = blEl('blOtaLog');
  const btn = blEl('blOtaBtn');
  if (!sel || !fileEl || !fileEl.files || !fileEl.files.length) {
    return alert('Vui lòng chọn tệp firmware (.bin) trước!');
  }
  const f = fileEl.files[0];
  if (!f.name.toLowerCase().endsWith('.bin')) {
    return alert('Chỉ hỗ trợ tệp firmware định dạng .bin!');
  }
  const target = sel.value;
  const customIp = customEl ? customEl.value.trim() : '';
  if (target === 'custom' && !customIp) {
    return alert('Nhập địa chi IP của ESP32 cần nạp!');
  }
  const label = sel.options[sel.selectedIndex]?.textContent || target;
  if (!confirm(`Xác nhận nạp OTA tệp "${f.name}" (${Math.round(f.size / 1024)} KB) tới:\n${label}?`)) return;

  const fd = new FormData();
  fd.append('file', f, f.name);

  if (btn) btn.disabled = true;
  if (st) {
    st.textContent = `Đang nạp OTA tới ${label}... Vui lòng không tắt nguồn ESP32!`;
    st.className = 'text-xs text-amber-300 font-semibold';
  }
  if (logEl) { logEl.classList.add('hidden'); logEl.textContent = ''; }

  try {
    const fftHost = (localStorage.getItem('ee_fft_host') || 'esp32-led-dashboard.local').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const otaUrl = (target === 'fft')
      ? `http://${fftHost}/api/ota/firmware`
      : (target === 'custom'
          ? `${customIp.startsWith('http') ? customIp.replace(/\/+$/, '') : 'http://' + customIp}/api/ota/firmware`
          : `${window.location.origin}/api/ota/firmware`);
    const d = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.upload.onprogress = e => {
        if (e.lengthComputable && st) {
          st.textContent = `Đang đẩy firmware trực tiếp lên ESP32: ${Math.round((e.loaded * 100) / e.total)}%`;
        }
      };
      xhr.onload = () => {
        if (xhr.status === 401) {
          resolve({ ok: false, error: 'HTTP 401: Thiếu hoặc sai Device Token (Cài đặt -> Server & IP)' });
          return;
        }
        try { resolve(JSON.parse(xhr.responseText || '{}')); } catch (e) { resolve({ ok: xhr.status === 200 }); }
      };
      xhr.onerror = () => reject(new Error('Mất kết nối trong lúc nạp OTA'));
      xhr.open('POST', otaUrl);
      const tok = typeof blGetDeviceToken === 'function' ? blGetDeviceToken() : '';
      if (tok) xhr.setRequestHeader('X-Device-Token', tok);
      xhr.send(fd);
    });
    const ok = Boolean(d && d.ok);

    if (ok) {
      if (st) {
        st.textContent = `✓ Nạp OTA thành công (${Math.round((d.sizeBytes || f.size) / 1024)} KB)! ESP32 đang khởi động lại...`;
        st.className = 'text-xs text-emerald-400 font-semibold';
      }
    } else {
      if (st) {
        st.textContent = `✕ Nạp OTA thất bại: ${d.error || 'Kiểm tra nguồn / WiFi ESP32'}`;
        st.className = 'text-xs text-rose-400 font-semibold';
      }
    }
    if (logEl && d.output) {
      logEl.textContent = d.output;
      logEl.classList.remove('hidden');
    }
  } catch (e) {
    if (st) {
      st.textContent = `✕ Lỗi nạp OTA: ${e.message || e}`;
      st.className = 'text-xs text-rose-400 font-semibold';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function saveBedlightHostSetting() {
  const inp = blEl('bedlightHostInput');
  const tokInp = blEl('bedlightTokenInput');
  const st = blEl('bedlightConnStatus');
  if (!inp) return;
  const val = inp.value.trim() || 'esp32-s3-bedlight.local';
  localStorage.setItem('ee_bedlight_host', val);
  if (tokInp && typeof blSetDeviceToken === 'function') {
    blSetDeviceToken(tokInp.value.trim());
    if (typeof blWs !== 'undefined' && blWs && blWs.readyState === WebSocket.OPEN && tokInp.value.trim()) {
      try { blWs.send(JSON.stringify({ type: 'auth', token: tokInp.value.trim() })); } catch (e) {}
    }
  }
  if (typeof saveData === 'function' && typeof isAuthenticated === 'function' && isAuthenticated()) {
    saveData();
  }
  if (st) {
    st.textContent = '✓ Đã lưu địa chỉ & Device Token Bedlight.';
    st.className = 'text-[11px] text-center text-emerald-400 font-medium';
  }
}

async function testBedlightGatewayConnection() {
  const st = blEl('bedlightConnStatus');
  if (st) {
    st.textContent = 'Đang kiểm tra kết nối ESP32 Bedlight...';
    st.className = 'text-[11px] text-center text-sky-400 font-medium';
  }
  const ok = await blRefreshStatus(false);
  if (st) {
    st.textContent = ok
      ? '✓ Kết nối ESP32 Bedlight thành công!'
      : '✕ Chưa liên lạc được ESP32 Bedlight (Kiểm tra IP hoặc Wi-Fi).';
    st.className = `text-[11px] text-center font-medium ${ok ? 'text-emerald-400' : 'text-rose-400'}`;
  }
}

function onBedlightTunnelUpdated() {
  if (blCurrentApp === 'bedlight') {
    ensureBedlightGatewayAndConnect();
  } else {
    blRefreshStatus(false);
  }
}

function startOwnerBedlightOnUnlock() {
  if (typeof isOwnerAccount === 'function' && !isOwnerAccount()) return;
  if (blCurrentApp === 'bedlight') {
    switchWorkspaceApp('bedlight');
  } else if (blCurrentApp === 'projects') {
    switchWorkspaceApp('projects');
  } else if (blCurrentApp === 'proteus') {
    switchWorkspaceApp('proteus');
  } else {
    updateAppSwitcherStyles();
    blRefreshStatus(false);
  }
  if (blHeaderTimer) clearInterval(blHeaderTimer);
  blHeaderTimer = setInterval(() => {
    if (typeof isOwnerAccount === 'function' && !isOwnerAccount()) return;
    if (blCurrentApp !== 'bedlight') blRefreshStatus(false);
  }, 15000);
}

window.addEventListener('DOMContentLoaded', () => {
  if (!window._blVisBound) {
    window._blVisBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && blCurrentApp === 'bedlight' && blSubTab === 1) {
        blLoadLogs();
      }
      if (!document.hidden && blCurrentApp === 'bedlight' && blSubTab === 2) {
        if (!blPhoneLastCoords || (Date.now() - blPhoneLastCoords.updatedAt >= BL_PHONE_WX_INTERVAL_MS)) {
          blLoadPhoneWeather(false);
        }
      }
    });
  }
  setTimeout(async () => {
    if (typeof initAuthGate === 'function') {
      if (typeof isOwnerAccount === 'function' && isOwnerAccount()) {
        startOwnerBedlightOnUnlock();
      }
      return;
    }
    startOwnerBedlightOnUnlock();
  }, 150);
});
