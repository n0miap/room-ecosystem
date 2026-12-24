// =========================================================================
// MODULE: SMART BEDLIGHT — SLEEP & ENVIRONMENT LOGS + CANVAS CHARTS
// =========================================================================

let blLogSpanSummary = null;
let blLogLoadSeq = 0;

function blShowLogView(view) {
  const next = view === 'sleep' ? 'sleep' : 'env';
  if (typeof blLogSubView !== 'undefined') blLogSubView = next;
  const vEnv = blEl('blLogView_env');
  const vSlp = blEl('blLogView_sleep');
  const bEnv = blEl('blLogSubBtn_env');
  const bSlp = blEl('blLogSubBtn_sleep');
  if (vEnv) vEnv.classList.toggle('hidden', next !== 'env');
  if (vSlp) vSlp.classList.toggle('hidden', next !== 'sleep');
  const actCls = 'px-3 py-1.5 rounded-lg text-xs font-semibold transition bg-cyan-500/20 text-cyan-200 border border-cyan-400/40';
  const idleCls = 'px-3 py-1.5 rounded-lg text-xs font-semibold transition text-slate-400 hover:text-white border border-transparent';
  if (bEnv) {
    bEnv.setAttribute('aria-selected', next === 'env' ? 'true' : 'false');
    bEnv.className = next === 'env' ? actCls : idleCls;
  }
  if (bSlp) {
    bSlp.setAttribute('aria-selected', next === 'sleep' ? 'true' : 'false');
    bSlp.className = next === 'sleep' ? actCls : idleCls;
  }
  if (next === 'sleep') {
    blRenderSleepAndUsageAnalysis(blCachedLogs, blCachedSessions);
  } else if (typeof blDrawLogs === 'function' && Array.isArray(blCachedLogs) && blCachedLogs.length) {
    blDrawLogs();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => blRenderChartsOnly());
  }
}

function blToggleSleepSettings(forceOpen) {
  const dr = blEl('blSleepSettingsDrawer');
  if (!dr) return;
  const open = (forceOpen !== undefined) ? Boolean(forceOpen) : dr.classList.contains('hidden');
  dr.classList.toggle('hidden', !open);
}

function blGetCurrentLogSpan() {
  const spanEl = blEl('blLogSpan');
  const rawVal = spanEl ? String(spanEl.value) : '1440';
  return rawVal === '0' ? 0 : (parseInt(rawVal, 10) || 1440);
}

function blRowTimestampMs(row) {
  if (!row || !row.ts) return NaN;
  const dt = new Date(String(row.ts).replace(' ', 'T'));
  return dt.getTime();
}

function blParseSleepCsv(txt) {
  if (!txt || typeof txt !== 'string') return [];
  return txt.trim().split('\n').slice(1).filter(Boolean).map(l => {
    const p = l.split(',');
    if (p.length < 8) return null;
    const rs = (p[4] || '').trim();
    const lampBr = parseInt(p[6], 10) || 0;
    const outTRaw = parseFloat(p[1]);
    const outHRaw = parseFloat(p[2]);
    const outT = isNaN(outTRaw) ? null : outTRaw;
    const outH = isNaN(outHRaw) ? null : outHRaw;
    const rain = parseInt(p[3], 10) || 0;
    const rDist = parseInt(p[5], 10) || 0;
    const rtRaw = (p.length >= 9 && p[8].trim() !== '') ? parseFloat(p[8]) : NaN;
    const rhRaw = (p.length >= 10 && p[9].trim() !== '') ? parseFloat(p[9]) : NaN;
    const roomT = isNaN(rtRaw) ? null : rtRaw;
    const roomH = isNaN(rhRaw) ? null : rhRaw;
    const co2 = (p.length >= 11 && p[10].trim() !== '') ? (parseInt(p[10], 10) || 0) : 0;
    const moveEng = (p.length >= 12 && p[11].trim() !== '') ? (parseInt(p[11], 10) || 0) : null;
    const sleepState = (p.length >= 13 && p[12].trim() !== '') ? (parseInt(p[12], 10) || 0) : null;
    const luxRaw = (p.length >= 14 && p[13].trim() !== '') ? parseFloat(p[13]) : NaN;
    const lux = isNaN(luxRaw) ? null : luxRaw;
    return {
      ts: (p[0] || '').trim(),
      outT,
      outH,
      rain,
      rState: rs,
      rDist,
      isStatic: rs === 'STATIC_SLEEP',
      isMoving: rs === 'MOVING' || rs === 'BOTH',
      roomT,
      roomH,
      t: roomT !== null ? roomT : (outT !== null ? outT : 0),
      h: roomH !== null ? roomH : (outH !== null ? outH : 0),
      co2,
      moveEng,
      sleepState,
      lux,
      occ: !!(rs && rs !== 'NONE' && rs !== '0'),
      lampBr,
      lampPct: Math.round(Math.min(255, Math.max(0, lampBr)) * 100 / 255),
      lamp: lampBr > 0,
      fan: (parseInt(p[7], 10) || 0) > 0
    };
  }).filter(Boolean);
}

function blMergeLogRows(...rowArrays) {
  const byTs = new Map();
  rowArrays.forEach(arr => {
    if (!Array.isArray(arr)) return;
    arr.forEach(r => {
      if (!r || !r.ts) return;
      byTs.set(r.ts, r);
    });
  });
  const merged = Array.from(byTs.values());
  merged.sort((a, b) => {
    const ma = blRowTimestampMs(a);
    const mb = blRowTimestampMs(b);
    if (!isNaN(ma) && !isNaN(mb) && ma !== mb) return ma - mb;
    return String(a.ts).localeCompare(String(b.ts));
  });
  return merged;
}

function blSelectDailyDatesForSpan(availDates, spanMin) {
  if (!Array.isArray(availDates) || !availDates.length) return [];
  if (spanMin > 0 && spanMin <= 1440) return [];
  const valid = Array.from(new Set(availDates.map(d => String(d || '').trim()).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort();
  if (!valid.length) return [];
  if (spanMin === 0) return valid.slice(-14);
  const daysNeeded = Math.min(14, Math.ceil(spanMin / 1440) + 1);
  return valid.slice(-daysNeeded);
}

function blIsRowsShowingLatest(activeRows, allRows) {
  if (!Array.isArray(allRows) || !allRows.length || !Array.isArray(activeRows) || !activeRows.length) return true;
  return activeRows[activeRows.length - 1].ts === allRows[allRows.length - 1].ts;
}

function blComputeZoomRangeFromDrag(rows, x0, x1, plotWidthPx, padL = 48) {
  if (!Array.isArray(rows) || rows.length < 2 || !plotWidthPx || plotWidthPx <= 0) return null;
  if (Math.abs(x1 - x0) < 6) return null;
  const minX = padL;
  const maxX = padL + plotWidthPx;
  const c0 = Math.max(minX, Math.min(maxX, Math.min(x0, x1)));
  const c1 = Math.max(minX, Math.min(maxX, Math.max(x0, x1)));
  if (c1 - c0 < 6) return null;
  const n = rows.length;
  let i0 = Math.round(((c0 - padL) / plotWidthPx) * (n - 1));
  let i1 = Math.round(((c1 - padL) / plotWidthPx) * (n - 1));
  i0 = Math.max(0, Math.min(n - 1, i0));
  i1 = Math.max(0, Math.min(n - 1, i1));
  if (i1 <= i0) {
    if (i1 < n - 1) i1 = i0 + 1;
    else if (i0 > 0) i0 = i1 - 1;
    else return null;
  }
  const sMs = blRowTimestampMs(rows[i0]);
  const eMs = blRowTimestampMs(rows[i1]);
  return {
    startMs: isNaN(sMs) ? null : sMs,
    endMs: isNaN(eMs) ? null : eMs,
    startTs: rows[i0].ts,
    endTs: rows[i1].ts
  };
}

function blFilterRowsByZoom(baseRows, zoomRange) {
  if (!Array.isArray(baseRows) || baseRows.length < 2 || !zoomRange) return baseRows || [];
  let filtered;
  if (zoomRange.startMs !== null && zoomRange.endMs !== null && isFinite(zoomRange.startMs) && isFinite(zoomRange.endMs)) {
    filtered = baseRows.filter(r => {
      const ms = blRowTimestampMs(r);
      return !isNaN(ms) && ms >= zoomRange.startMs && ms <= zoomRange.endMs;
    });
  } else {
    filtered = baseRows.filter(r => r.ts >= zoomRange.startTs && r.ts <= zoomRange.endTs);
  }
  return filtered.length >= 2 ? filtered : baseRows;
}

function blUpdateZoomUi() {
  const btn = blEl('blLogZoomResetBtn');
  if (!btn) return;
  const zr = (typeof blLogZoomRange !== 'undefined') ? blLogZoomRange : null;
  if (zr && zr.startTs && zr.endTs) {
    const sTxt = blFormatShortTs(zr.startTs);
    const eTxt = (zr.startTs.slice(0, 10) === zr.endTs.slice(0, 10) && zr.endTs.length >= 16)
      ? zr.endTs.slice(11, 16)
      : blFormatShortTs(zr.endTs);
    btn.textContent = `Đặt lại zoom (${sTxt} → ${eTxt})`;
    btn.classList.remove('hidden');
  } else {
    btn.classList.add('hidden');
  }
}

function blResetLogZoom() {
  if (typeof blLogZoomRange !== 'undefined') blLogZoomRange = null;
  if (typeof blLogDragState !== 'undefined') blLogDragState = null;
  blLogHoverIdx = -1;
  blDrawLogs();
}

function blSetLogSpan(val) {
  const strVal = String(val);
  const sel = blEl('blLogSpan');
  if (sel) sel.value = strVal;
  const pills = blEl('blLogSpanPills');
  if (pills && pills.querySelectorAll) {
    pills.querySelectorAll('.bl-span-pill').forEach((btn) => {
      const act = String(btn.dataset.span) === strVal;
      btn.className = `bl-span-pill px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${act ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'}`;
    });
  }
  if (typeof blLogZoomRange !== 'undefined') blLogZoomRange = null;
  if (typeof blLogDragState !== 'undefined') blLogDragState = null;
  blLogHoverIdx = -1;
  blDrawLogs();
  const numSpan = strVal === '0' ? 0 : (parseInt(strVal, 10) || 1440);
  if (typeof getBedlightTransportMode === 'function' && getBedlightTransportMode() === 'firebase' && (numSpan === 0 || numSpan > 1440)) {
    blLoadLogs({ keepZoom: false });
  }
}

async function blLoadLogs(opts) {
  const keepZoom = !!(opts && opts.keepZoom);
  const seq = ++blLogLoadSeq;
  try {
    const mode = getBedlightTransportMode();
    let txt = '';
    let sTxt = '';
    if (mode === 'firebase') {
      const fbBase = blGetFirebaseBase();
      const r = await blFetchWithTimeout(fbBase + '/logs.json', { cache: 'no-store' }, 6000);
      if (!r || !r.ok) return;
      const d = await r.json();
      if (seq !== blLogLoadSeq) return;
      txt = (d && d.csv) ? String(d.csv) : '';
      sTxt = (d && d.sessions) ? String(d.sessions) : '';
      const liveRows = blParseSleepCsv(txt);
      const span = blGetCurrentLogSpan();
      if (span === 0 || span > 1440) {
        if (typeof blDailyLoading !== 'undefined') blDailyLoading = true;
        try {
          const mr = await blFetchWithTimeout(fbBase + '/logs_daily.json?shallow=true', { cache: 'no-store' }, 6000);
          if (!mr || !mr.ok) throw new Error('manifest http ' + (mr ? mr.status : 0));
          const md = await mr.json();
          if (seq !== blLogLoadSeq) return;
          const avail = (md && typeof md === 'object') ? Object.keys(md).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort() : [];
          if (typeof blDailyLogsDates !== 'undefined') blDailyLogsDates = avail;
          const needed = blSelectDailyDatesForSpan(avail, span);
          const latestDate = liveRows.length ? String(liveRows[liveRows.length - 1].ts).slice(0, 10) : (needed.length ? needed[needed.length - 1] : '');
          const nowMs = Date.now();
          const cache = (typeof blDailyLogsCache !== 'undefined' && blDailyLogsCache) ? blDailyLogsCache : {};
          const toFetch = needed.filter(dateStr => {
            const entry = cache[dateStr];
            if (!entry) return true;
            if (dateStr === latestDate && (nowMs - entry.fetchedAt) > 300000) return true;
            return false;
          });
          if (toFetch.length) {
            await Promise.allSettled(toFetch.map(async dateStr => {
              const dr = await blFetchWithTimeout(`${fbBase}/logs_daily/${dateStr}.json`, { cache: 'no-store' }, 8000);
              if (!dr || !dr.ok) return;
              const dd = await dr.json();
              if (seq !== blLogLoadSeq) return;
              if (dd && typeof dd.csv === 'string') {
                cache[dateStr] = { rows: blParseSleepCsv(dd.csv), fetchedAt: Date.now() };
              }
            }));
          }
          if (seq !== blLogLoadSeq) return;
          const allChunks = needed.map(dateStr => (cache[dateStr] ? cache[dateStr].rows : []));
          allChunks.push(liveRows);
          blCachedLogs = blMergeLogRows(...allChunks);
        } catch (dailyErr) {
          if (seq !== blLogLoadSeq) return;
          blCachedLogs = liveRows;
        } finally {
          if (seq === blLogLoadSeq && typeof blDailyLoading !== 'undefined') blDailyLoading = false;
        }
      } else {
        if (seq !== blLogLoadSeq) return;
        blCachedLogs = liveRows;
      }
    } else {
      const [r1, r2] = await Promise.all([blFetch('logs'), blFetch('sleep_sessions').catch(() => null)]);
      if (!r1 || !r1.ok) return;
      txt = await r1.text();
      if (r2 && r2.ok) sTxt = await r2.text();
      if (seq !== blLogLoadSeq) return;
      blCachedLogs = blParseSleepCsv(txt);
    }
    if (seq !== blLogLoadSeq) return;
    blCachedSessions = sTxt.trim().split('\n').slice(1).filter(Boolean).map(l => {
      const p = l.split(',');
      if (p.length < 4) return null;
      const sMs = new Date(String(p[0] || '').replace(' ', 'T')).getTime();
      const eMs = new Date(String(p[1] || '').replace(' ', 'T')).getTime();
      if (isNaN(sMs) || isNaN(eMs)) return null;
      const stillPct = (p.length >= 10 && p[9].trim() !== '') ? parseInt(p[9], 10) : null;
      return {
        startTS: p[0],
        endTS: p[1],
        sMs,
        eMs,
        durMin: parseInt(p[2], 10) || 0,
        type: String(p[3] || 'SHORT').trim(),
        avgTemp: parseFloat(p[4]) || 0,
        avgHum: parseInt(p[5], 10) || 0,
        avgCo2: parseInt(p[6], 10) || 0,
        maxCo2: parseInt(p[7], 10) || 0,
        fanPct: parseInt(p[8], 10) || 0,
        stillPct,
        saved: true
      };
    }).filter(Boolean);
    if (!keepZoom && !(typeof blLogZoomRange !== 'undefined' && blLogZoomRange)) {
      blLogHoverIdx = -1;
    }
    blDrawLogs();
  } catch (e) {}
}

function blGetLogThresholds() {
  const tEl = blEl('blCFanTempOn');
  const cEl = blEl('blCFanCo2On');
  const dEl = blEl('blCMaxDist');
  const fanTempOn = (tEl && tEl.value !== '' && !isNaN(parseFloat(tEl.value))) ? parseFloat(tEl.value) : blLastThresholds.fanTempOn;
  const fanCo2On = (cEl && cEl.value !== '' && !isNaN(parseInt(cEl.value, 10))) ? parseInt(cEl.value, 10) : blLastThresholds.fanCo2On;
  const maxDist = (dEl && dEl.value !== '' && !isNaN(parseInt(dEl.value, 10))) ? parseInt(dEl.value, 10) : blLastThresholds.maxDist;
  return {
    fanTempOn,
    fanCo2On,
    maxDist,
    sleepMinDist: blLastThresholds.sleepMinDist || 0,
    sleepMaxDist: blLastThresholds.sleepMaxDist || 0
  };
}

function blCalcAutoRange(vals, minSpan, padFrac, clampMin, clampMax) {
  let mn = Infinity, mx = -Infinity;
  vals.forEach(v => {
    if (v !== null && v !== undefined && isFinite(v)) {
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
  });
  if (!isFinite(mn) || !isFinite(mx)) return [clampMin ?? 0, clampMax ?? 100];
  let span = mx - mn;
  if (span < minSpan) {
    const mid = (mn + mx) / 2;
    mn = mid - minSpan / 2;
    mx = mid + minSpan / 2;
    span = minSpan;
  }
  const pad = span * (padFrac || 0.12);
  mn -= pad;
  mx += pad;
  if (clampMin !== undefined && mn < clampMin) mn = clampMin;
  if (clampMax !== undefined && mx > clampMax) mx = clampMax;
  if (mx <= mn) mx = mn + minSpan;
  return [mn, mx];
}

function blComputeRowGaps(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const gaps = new Array(rows.length).fill(false);
  for (let i = 0; i < rows.length - 1; i++) {
    const dtA = new Date(String((rows[i] && rows[i].ts) || '').replace(' ', 'T'));
    const dtB = new Date(String((rows[i + 1] && rows[i + 1].ts) || '').replace(' ', 'T'));
    if (!isNaN(dtA.getTime()) && !isNaN(dtB.getTime())) {
      if ((dtB - dtA) / 60000 > 15) gaps[i] = true;
    }
  }
  return gaps;
}

function blSplitContiguousSegments(vals, gapAfter) {
  if (!Array.isArray(vals) || !vals.length) return [];
  const segs = [];
  let cur = [];
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v === null || v === undefined || !isFinite(v)) {
      if (cur.length) {
        segs.push(cur);
        cur = [];
      }
      continue;
    }
    cur.push(i);
    if (gapAfter && gapAfter[i]) {
      segs.push(cur);
      cur = [];
    }
  }
  if (cur.length) segs.push(cur);
  return segs;
}

function blComputeSmoothRadius(rowCount, plotWidthPx, enabled) {
  if (!enabled || !rowCount || rowCount <= 120) return 0;
  let r = 1;
  if (rowCount > 1600) r = 5;
  else if (rowCount > 720) r = 3;
  else if (rowCount > 240) r = 2;
  if (plotWidthPx > 0 && rowCount / plotWidthPx < 0.6) {
    r = Math.min(r, 1);
  }
  return r;
}

function blSmoothSeries(vals, radius, gapAfter) {
  if (!Array.isArray(vals)) return [];
  if (!radius || radius <= 0) return vals.slice();
  const out = new Array(vals.length).fill(null);
  const segs = blSplitContiguousSegments(vals, gapAfter);
  segs.forEach(seg => {
    for (let k = 0; k < seg.length; k++) {
      let sum = 0, wSum = 0;
      const lo = Math.max(0, k - radius);
      const hi = Math.min(seg.length - 1, k + radius);
      for (let j = lo; j <= hi; j++) {
        const w = radius + 1 - Math.abs(j - k);
        sum += vals[seg[j]] * w;
        wSum += w;
      }
      out[seg[k]] = wSum > 0 ? (sum / wSum) : vals[seg[k]];
    }
  });
  return out;
}

function blBuildLuxLogTicks(maxLux) {
  const target = Math.max(25, (Number(maxLux) || 0) * 1.15);
  const caps = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
  let normMax = caps[caps.length - 1];
  for (let i = 0; i < caps.length; i++) {
    if (caps[i] >= target) { normMax = caps[i]; break; }
  }
  let ticks = [0, 5, 25, 100];
  if (normMax <= 25) ticks = [0, 2, 5, 12, 25];
  else if (normMax <= 50) ticks = [0, 5, 15, 30, 50];
  else if (normMax <= 100) ticks = [0, 5, 20, 50, 100];
  else if (normMax <= 250) ticks = [0, 10, 40, 120, 250];
  else if (normMax <= 500) ticks = [0, 10, 50, 180, 500];
  else if (normMax <= 1000) ticks = [0, 20, 100, 350, 1000];
  else if (normMax <= 2500) ticks = [0, 30, 150, 600, 2500];
  else if (normMax <= 5000) ticks = [0, 50, 300, 1200, 5000];
  else ticks = [0, 100, 600, 2500, 10000];
  return { normMax, ticks };
}

function blApplyLogChartViewControls() {
  const grp = (typeof blLogChartGroup !== 'undefined' && blLogChartGroup) ? blLogChartGroup : 'all';
  const smoothOn = (typeof blLogSmooth === 'undefined') ? true : !!blLogSmooth;
  const pills = blEl('blLogGroupPills');
  if (pills && pills.querySelectorAll) {
    pills.querySelectorAll('.bl-group-pill').forEach(btn => {
      const act = btn.dataset.group === grp;
      btn.className = `bl-group-pill px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${act ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'}`;
    });
  }
  const sBtn = blEl('blLogSmoothBtn');
  if (sBtn) {
    sBtn.innerHTML = smoothOn ? 'Đường mượt' : 'Dữ liệu thô';
    sBtn.className = `px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${smoothOn ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'}`;
  }
  const showCli = grp === 'all' || grp === 'climate';
  const showLr = grp === 'all' || grp === 'light_radar';
  [1, 2, 3].forEach(i => {
    const card = blEl('blChartCard' + i);
    if (card && card.classList) card.classList.toggle('hidden', !showCli);
  });
  [4, 5].forEach(i => {
    const card = blEl('blChartCard' + i);
    if (card && card.classList) card.classList.toggle('hidden', !showLr);
  });
  const secCli = blEl('blChartSec_climate');
  if (secCli && secCli.classList) secCli.classList.toggle('hidden', grp !== 'all');
  const secLr = blEl('blChartSec_light_radar');
  if (secLr && secLr.classList) secLr.classList.toggle('hidden', grp !== 'all');
}

function blSetLogChartGroup(group) {
  const next = (group === 'climate' || group === 'light_radar') ? group : 'all';
  if (typeof blLogChartGroup !== 'undefined') blLogChartGroup = next;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem('ee_bl_log_chart_group', next);
  } catch (e) {}
  blApplyLogChartViewControls();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => blRenderChartsOnly());
  } else {
    blRenderChartsOnly();
  }
}

function blToggleLogSmooth() {
  if (typeof blLogSmooth !== 'undefined') blLogSmooth = !blLogSmooth;
  try {
    if (typeof localStorage !== 'undefined' && typeof blLogSmooth !== 'undefined') {
      localStorage.setItem('ee_bl_log_smooth', blLogSmooth ? '1' : '0');
    }
  } catch (e) {}
  blApplyLogChartViewControls();
  blRenderChartsOnly();
}

function blToggleLogSeries(key) {
  if (!(key in blLogVisible)) return;
  blLogVisible[key] = !blLogVisible[key];
  blRenderLogLegends();
  blRenderChartsOnly();
}

function blRenderLogLegends() {
  const mkChip = (key, label, col, dashed) => {
    const on = !!blLogVisible[key];
    return `<button type="button" onclick="blToggleLogSeries('${key}')" class="px-1.5 py-0.5 rounded border transition flex items-center gap-1 ${on ? 'bg-slate-900 border-slate-600 text-slate-200' : 'bg-slate-950 border-slate-800 text-slate-500 opacity-55'}"><span style="display:inline-block;width:10px;height:0;border-top:2px ${dashed ? 'dashed' : 'solid'} ${col}"></span>${label}</button>`;
  };
  const l1 = blEl('blLegend1');
  if (l1) {
    l1.innerHTML = mkChip('roomT', 'Nhiệt phòng', '#facc15', false)
      + mkChip('outT', 'Nhiệt ngoài', '#fb923c', true)
      + mkChip('thresh', 'Ngưỡng quạt', '#f43f5e', true);
  }
  const l2 = blEl('blLegend2');
  if (l2) {
    l2.innerHTML = mkChip('roomH', 'Ẩm phòng', '#38bdf8', false)
      + mkChip('outH', 'Ẩm ngoài', '#94a3b8', true)
      + mkChip('rain', 'Mưa %', '#3b82f6', false);
  }
  const l3 = blEl('blLegend3');
  if (l3) {
    l3.innerHTML = `<span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-purple-300"><span style="display:inline-block;width:9px;height:2px;background:#c084fc;vertical-align:middle;margin-right:4px"></span>CO₂</span>`
      + mkChip('thresh', 'Ngưỡng CO₂ / 1200', '#f59e0b', true)
      + `<span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300"><span style="display:inline-block;width:9px;height:4px;background:#22d3ee;vertical-align:middle;margin-right:4px"></span>Quạt ON</span>`;
  }
  const l4 = blEl('blLegend4');
  if (l4) {
    l4.innerHTML = mkChip('lamp', 'Đèn %', '#f59e0b', false)
      + mkChip('lux', 'Ánh sáng (Lx)', '#fde047', false);
  }
  const l5 = blEl('blLegend5');
  if (l5) {
    l5.innerHTML = mkChip('dist', 'Khoảng cách', '#22d3ee', false)
      + mkChip('moveEng', 'MoveEng', '#fb7185', true)
      + mkChip('thresh', 'Ngưỡng Radar', '#22d3ee', true)
      + `<span class="px-1.5 py-0.5 rounded bg-purple-500/25 border border-purple-500/50 text-purple-300">Ngủ</span>`
      + `<span class="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-300">Nằm yên</span>`
      + `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">Di chuyển</span>`;
  }
}

function blFormatShortTs(ts) {
  const s = String(ts || '');
  return s.length >= 16 ? s.slice(5, 16) : s.slice(0, 12);
}

function blRowStepMin(rows, i) {
  if (i <= 0 || !rows[i] || !rows[i - 1]) return 1;
  const dt = new Date(String(rows[i].ts || '').replace(' ', 'T'));
  const prev = new Date(String(rows[i - 1].ts || '').replace(' ', 'T'));
  if (isNaN(dt.getTime()) || isNaN(prev.getTime())) return 1;
  const diff = (dt - prev) / 60000;
  return (diff >= 0.3 && diff <= 15) ? diff : 1;
}

function blBindLogChartEvents() {
  const ids = ['blLogChart1', 'blLogChart2', 'blLogChart3', 'blLogChart4', 'blLogChart5'];
  const padL = 48, padR = 48;
  let touchHideTimer = null;
  let touchHoldTimer = null;
  let touchStartX = 0, touchStartY = 0;

  const hideTooltip = () => {
    const tip = blEl('blChartTooltip');
    if (tip) tip.classList.add('hidden');
  };

  const getChartGeom = (c, clientX) => {
    const rect = c.getBoundingClientRect();
    if (!rect || !rect.width) return null;
    const W = Math.max(1, rect.width - padL - padR);
    const localX = clientX - rect.left;
    const rel = Math.max(0, Math.min(1, (localX - padL) / W));
    return { rect, W, localX, rel };
  };

  const onHoverAt = (c, clientX, clientY) => {
    if (touchHideTimer) { clearTimeout(touchHideTimer); touchHideTimer = null; }
    const rows = blLogActiveRows;
    if (!rows || rows.length < 2) return;
    const g = getChartGeom(c, clientX);
    if (!g) return;
    const idx = Math.round(g.rel * (rows.length - 1));
    if (idx !== blLogHoverIdx) {
      blLogHoverIdx = idx;
      blRenderChartsOnly();
    }
    blShowChartTooltip(rows[idx], clientX, clientY);
  };

  const onLeave = () => {
    if (touchHideTimer) { clearTimeout(touchHideTimer); touchHideTimer = null; }
    if (blLogDragState && blLogDragState.active) return;
    if (blLogHoverIdx !== -1) {
      blLogHoverIdx = -1;
      blRenderChartsOnly();
    }
    hideTooltip();
  };

  const cancelDrag = () => {
    if (touchHoldTimer) { clearTimeout(touchHoldTimer); touchHoldTimer = null; }
    const wasActive = !!(blLogDragState && blLogDragState.active);
    blLogDragState = null;
    if (wasActive) blRenderChartsOnly();
  };

  const commitDrag = () => {
    if (touchHoldTimer) { clearTimeout(touchHoldTimer); touchHoldTimer = null; }
    const ds = blLogDragState;
    blLogDragState = null;
    if (!ds || !ds.active) return;
    const rows = blLogActiveRows;
    const zr = blComputeZoomRangeFromDrag(rows, ds.startX, ds.curX, ds.plotW, padL);
    if (zr) {
      blLogZoomRange = zr;
      blLogHoverIdx = -1;
      hideTooltip();
      blDrawLogs();
    } else {
      blRenderChartsOnly();
    }
  };

  ids.forEach(id => {
    const c = blEl(id);
    if (!c || c.dataset.bound === '1') return;
    c.dataset.bound = '1';

    c.addEventListener('mousedown', e => {
      if (e.button !== 0) { cancelDrag(); return; }
      const rows = blLogActiveRows;
      if (!rows || rows.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const g = getChartGeom(c, e.clientX);
      if (!g) return;
      const sx = Math.max(padL, Math.min(padL + g.W, g.localX));
      blLogDragState = { pending: true, active: false, touchHold: false, canvas: c, startX: sx, curX: sx, plotW: g.W };
    });

    c.addEventListener('mousemove', e => {
      if (blLogDragState && (blLogDragState.pending || blLogDragState.active)) return;
      onHoverAt(c, e.clientX, e.clientY);
    });

    c.addEventListener('mouseleave', onLeave);

    c.addEventListener('dblclick', e => {
      e.preventDefault();
      cancelDrag();
      if (blLogZoomRange) blResetLogZoom();
    });

    c.addEventListener('contextmenu', () => {
      if (blLogDragState) cancelDrag();
    });

    c.addEventListener('touchstart', e => {
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      if (touchHideTimer) { clearTimeout(touchHideTimer); touchHideTimer = null; }
      if (touchHoldTimer) { clearTimeout(touchHoldTimer); touchHoldTimer = null; }
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      onHoverAt(c, touch.clientX, touch.clientY);
      const rows = blLogActiveRows;
      if (rows && rows.length >= 2) {
        const g = getChartGeom(c, touch.clientX);
        if (g) {
          const sx = Math.max(padL, Math.min(padL + g.W, g.localX));
          touchHoldTimer = setTimeout(() => {
            touchHoldTimer = null;
            blLogDragState = { pending: false, active: true, touchHold: true, canvas: c, startX: sx, curX: sx, plotW: g.W };
            blLogHoverIdx = -1;
            hideTooltip();
            try { if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(15); } catch (err) {}
            blRenderChartsOnly();
          }, 250);
        }
      }
    }, { passive: true });

    c.addEventListener('touchmove', e => {
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      if (blLogDragState && blLogDragState.active && blLogDragState.touchHold) {
        if (e.cancelable) e.preventDefault();
        const g = getChartGeom(blLogDragState.canvas || c, touch.clientX);
        if (g) {
          blLogDragState.curX = Math.max(padL, Math.min(padL + g.W, g.localX));
          blLogDragState.plotW = g.W;
          blRenderChartsOnly();
        }
        return;
      }
      if (touchHoldTimer && (Math.abs(touch.clientX - touchStartX) >= 8 || Math.abs(touch.clientY - touchStartY) >= 8)) {
        clearTimeout(touchHoldTimer);
        touchHoldTimer = null;
      }
      onHoverAt(c, touch.clientX, touch.clientY);
    }, { passive: false });

    c.addEventListener('touchend', () => {
      if (touchHoldTimer) { clearTimeout(touchHoldTimer); touchHoldTimer = null; }
      if (blLogDragState && blLogDragState.active && blLogDragState.touchHold) {
        commitDrag();
        return;
      }
      if (touchHideTimer) clearTimeout(touchHideTimer);
      touchHideTimer = setTimeout(onLeave, 1600);
    }, { passive: true });

    c.addEventListener('touchcancel', () => {
      cancelDrag();
      if (touchHideTimer) clearTimeout(touchHideTimer);
      touchHideTimer = setTimeout(onLeave, 800);
    }, { passive: true });
  });

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    if (!window._blLogDragWinBound) {
      window._blLogDragWinBound = true;
      window.addEventListener('mousemove', e => {
        const ds = blLogDragState;
        if (!ds || (!ds.pending && !ds.active) || ds.touchHold) return;
        const g = getChartGeom(ds.canvas, e.clientX);
        if (!g) return;
        const cx = Math.max(padL, Math.min(padL + g.W, g.localX));
        ds.curX = cx;
        ds.plotW = g.W;
        if (ds.pending && Math.abs(cx - ds.startX) >= 4) {
          ds.pending = false;
          ds.active = true;
          blLogHoverIdx = -1;
          hideTooltip();
        }
        if (ds.active) {
          blRenderChartsOnly();
        }
      });
      window.addEventListener('mouseup', () => {
        if (!blLogDragState || blLogDragState.touchHold) return;
        commitDrag();
      });
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && blLogDragState) {
          cancelDrag();
        }
      });
      window.addEventListener('blur', () => {
        if (blLogDragState) cancelDrag();
      });
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden && blLogDragState) cancelDrag();
        });
      }
    }
    if (!window._blLogResizeBound) {
      window._blLogResizeBound = true;
      let rTimer = null;
      window.addEventListener('resize', () => {
        if (rTimer) clearTimeout(rTimer);
        rTimer = setTimeout(() => {
          if (Array.isArray(blLogActiveRows) && blLogActiveRows.length >= 2) blRenderChartsOnly();
        }, 120);
      });
    }
  }
}

function blShowChartTooltip(rw, clientX, clientY) {
  const tip = blEl('blChartTooltip');
  const wrap = blEl('blChartsWrap');
  if (!tip || !wrap || !rw) return;
  const rStateTxt = rw.isStatic ? 'Nằm yên (STATIC)' : (rw.isMoving ? 'Di chuyển' : 'Không người');
  const slpTxt = rw.sleepState === 2 ? ' · Đang ngủ' : (rw.sleepState === 1 ? ' · Vào giấc' : (rw.sleepState === 3 ? ' · Chờ dậy' : ''));
  const co2Col = rw.co2 >= 1200 ? 'text-rose-400' : (rw.co2 >= 800 ? 'text-amber-300' : (rw.co2 > 0 ? 'text-emerald-300' : 'text-slate-400'));
  const co2Label = rw.co2 > 0 ? `${rw.co2} ppm` : '--';
  tip.innerHTML = `
    <div class="font-mono font-bold text-cyan-300 border-b border-slate-800 pb-1 mb-1">${blEscHtml(rw.ts)}</div>
    <div class="flex justify-between gap-2"><span class="text-slate-400">Phòng (SHT45):</span><b class="text-amber-300">${rw.roomT !== null ? rw.roomT.toFixed(1) + '°C' : '--'} · ${rw.roomH !== null ? rw.roomH.toFixed(0) + '%' : '--'}</b></div>
    <div class="flex justify-between gap-2"><span class="text-slate-400">Ngoài / Mưa:</span><span class="text-orange-300">${rw.outT !== null ? rw.outT.toFixed(1) + '°C' : '--'} · ${rw.outH !== null ? Math.round(rw.outH) + '%' : '--'} · ${rw.rain}%</span></div>
    <div class="flex justify-between gap-2"><span class="text-slate-400">CO₂ / Quạt:</span><b class="${co2Col}">${co2Label}</b> <span class="${rw.fan ? 'text-cyan-300' : 'text-slate-500'}">(${rw.fan ? 'Quạt BẬT' : 'Tắt'})</span></div>
    <div class="flex justify-between gap-2"><span class="text-slate-400">Radar:</span><span class="text-emerald-300">${rStateTxt}${rw.occ ? ` (${rw.rDist}cm)` : ''}${rw.moveEng !== null ? ` · M:${rw.moveEng}` : ''}</span></div>
    <div class="flex justify-between gap-2"><span class="text-slate-400">Đèn / Ngủ:</span><span class="text-amber-200">${rw.lampPct}% (${rw.lampBr}/255)${slpTxt}</span></div>
    ${rw.lux !== null ? `<div class="flex justify-between gap-2"><span class="text-slate-400">Ánh sáng (VEML):</span><b class="text-yellow-300">${rw.lux.toFixed(1)} Lx</b></div>` : ''}
  `;
  tip.classList.remove('hidden');
  const wr = wrap.getBoundingClientRect();
  const tw = tip.offsetWidth || 220;
  const th = tip.offsetHeight || 110;
  let left = clientX - wr.left + 14;
  if (left + tw > wr.width - 6) left = Math.max(6, clientX - wr.left - tw - 14);
  let top = clientY - wr.top - th / 2;
  top = Math.max(4, Math.min(wr.height - th - 4, top));
  tip.style.left = Math.round(left) + 'px';
  tip.style.top = Math.round(top) + 'px';
}

function blSyncCanvasDpr(c, fallbackW, fallbackH) {
  const rect = (c && typeof c.getBoundingClientRect === 'function') ? c.getBoundingClientRect() : null;
  const cssW = (rect && rect.width >= 80) ? Math.round(rect.width) : fallbackW;
  const cssH = (rect && rect.height >= 60) ? Math.round(rect.height) : fallbackH;
  const rawDpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? Number(window.devicePixelRatio) : 1;
  const dpr = Math.max(1, Math.min(2, isFinite(rawDpr) ? rawDpr : 1));
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (c.width !== targetW) c.width = targetW;
  if (c.height !== targetH) c.height = targetH;
  const ctx = c.getContext('2d');
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  ctx.clearRect(0, 0, cssW, cssH);
  return { ctx, cssW, cssH };
}

function blIsChartCardHidden(cardId) {
  const card = blEl(cardId);
  return !!(card && card.classList && typeof card.classList.contains === 'function' && card.classList.contains('hidden'));
}

function blRenderChartsOnly() {
  const rows = blLogActiveRows;
  const c1 = blEl('blLogChart1'), c2 = blEl('blLogChart2'), c3 = blEl('blLogChart3'), c4 = blEl('blLogChart4'), c5 = blEl('blLogChart5');
  if (!c1 || !c2 || !c3 || !c4 || !c5) return;
  const clearEmpty = (c, fbW, fbH, msg) => {
    const { ctx, cssW, cssH } = blSyncCanvasDpr(c, fbW, fbH);
    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.fillText(msg, 48, Math.round(cssH / 2));
    void cssW;
  };
  if (!rows || rows.length < 2) {
    if (!blIsChartCardHidden('blChartCard1')) clearEmpty(c1, 960, 175, 'Chưa đủ dữ liệu Nhiệt độ (/logs/sleep.csv)');
    if (!blIsChartCardHidden('blChartCard2')) clearEmpty(c2, 960, 170, 'Chưa đủ dữ liệu Độ ẩm & Mưa');
    if (!blIsChartCardHidden('blChartCard3')) clearEmpty(c3, 960, 175, 'Chưa đủ dữ liệu CO₂');
    if (!blIsChartCardHidden('blChartCard4')) clearEmpty(c4, 960, 175, 'Chưa đủ dữ liệu Ánh sáng & Đèn');
    if (!blIsChartCardHidden('blChartCard5')) clearEmpty(c5, 960, 180, 'Chưa đủ dữ liệu Radar');
    return;
  }

  const thr = blGetLogThresholds();
  const padL = 48, padR = 48, padT = 14, padB = 24;
  const n = rows.length;
  const gapAfter = blComputeRowGaps(rows);
  const smoothOn = (typeof blLogSmooth === 'undefined') ? true : !!blLogSmooth;
  const xAt = (i, W) => padL + (i * W) / Math.max(1, n - 1);

  const drawFrameGrid = (ctx, cssW, cssH, plotTop, plotH, mnL, mxL, fmtL, colL, mnR, mxR, fmtR, colR) => {
    const W = cssW - padL - padR;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(padL, plotTop, W, plotH);
    ctx.stroke();

    ctx.font = '10px monospace';
    for (let s = 0; s <= 4; s++) {
      const ratio = s / 4;
      const y = plotTop + plotH - ratio * plotH;
      if (s > 0 && s < 4) {
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = 'rgba(148,163,184,0.14)';
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke();
        ctx.restore();
      }
      if (fmtL) {
        const vL = mnL + ratio * (mxL - mnL);
        ctx.fillStyle = colL || '#94a3b8';
        ctx.textAlign = 'right';
        ctx.fillText(fmtL(vL), padL - 6, y + 3);
      }
      if (fmtR) {
        const vR = mnR + ratio * (mxR - mnR);
        ctx.fillStyle = colR || '#94a3b8';
        ctx.textAlign = 'left';
        ctx.fillText(fmtR(vR), padL + W + 6, y + 3);
      }
    }
    const tickCount = Math.min(6, Math.max(2, Math.floor(W / 120)));
    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    for (let t = 0; t < tickCount; t++) {
      const idx = Math.round((t * (n - 1)) / Math.max(1, tickCount - 1));
      const x = xAt(idx, W);
      ctx.textAlign = (t === 0) ? 'left' : (t === tickCount - 1 ? 'right' : 'center');
      ctx.fillText(blFormatShortTs(rows[idx].ts), x, cssH - 6);
    }
    ctx.textAlign = 'left';
    return { W, H: plotH };
  };

  const drawHLine = (ctx, W, plotTop, plotH, val, mn, mx, col, label, alignRight, yOffsetPx = 0) => {
    if (val < mn || val > mx) return;
    const y = plotTop + plotH - ((val - mn) / Math.max(1e-6, mx - mn)) * plotH;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke();
    if (label) {
      ctx.setLineDash([]);
      ctx.font = 'bold 10px sans-serif';
      const tw = (typeof ctx.measureText === 'function') ? ctx.measureText(label).width : (label.length * 6);
      const pw = tw + 8, ph = 13;
      const px = alignRight ? (padL + W - pw - 4) : (padL + 4);
      const py = Math.max(plotTop + 2, Math.min(plotTop + plotH - ph - 2, y - ph - 2 + yOffsetPx));
      ctx.fillStyle = 'rgba(2,6,23,0.84)';
      ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = col;
      ctx.textAlign = 'left';
      ctx.fillText(label, px + 4, py + 10);
    }
    ctx.restore();
  };

  const drawSeries = (ctx, W, plotTop, plotH, vals, mn, mx, col, dashed, fillCol, lineW) => {
    const segs = blSplitContiguousSegments(vals, gapAfter);
    if (!segs.length) return;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = lineW || (dashed ? 1.4 : 2);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    segs.forEach(seg => {
      if (seg.length === 1) {
        const i = seg[0];
        const x = xAt(i, W);
        const y = plotTop + plotH - ((Math.max(mn, Math.min(mx, vals[i])) - mn) / Math.max(1e-6, mx - mn)) * plotH;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
        return;
      }
      ctx.beginPath();
      if (dashed) ctx.setLineDash([4, 3]);
      else ctx.setLineDash([]);
      let firstX = 0, lastX = 0;
      seg.forEach((idx, k) => {
        const x = xAt(idx, W);
        const y = plotTop + plotH - ((Math.max(mn, Math.min(mx, vals[idx])) - mn) / Math.max(1e-6, mx - mn)) * plotH;
        if (k === 0) {
          ctx.moveTo(x, y);
          firstX = x;
        } else {
          ctx.lineTo(x, y);
        }
        lastX = x;
      });
      ctx.stroke();
      if (fillCol) {
        ctx.setLineDash([]);
        ctx.lineTo(lastX, plotTop + plotH);
        ctx.lineTo(firstX, plotTop + plotH);
        ctx.closePath();
        ctx.fillStyle = fillCol;
        ctx.fill();
      }
    });
    ctx.restore();
  };

  const drawCrosshair = (ctx, W, plotTop, plotH, markers) => {
    if (blLogHoverIdx < 0 || blLogHoverIdx >= n) return;
    const x = xAt(blLogHoverIdx, W);
    ctx.save();
    ctx.strokeStyle = 'rgba(226,232,240,0.65)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, plotTop); ctx.lineTo(x, plotTop + plotH); ctx.stroke();
    ctx.setLineDash([]);
    markers.forEach(m => {
      if (m.v === null || m.v === undefined || !isFinite(m.v)) return;
      const y = plotTop + plotH - ((Math.max(m.mn, Math.min(m.mx, m.v)) - m.mn) / Math.max(1e-6, m.mx - m.mn)) * plotH;
      ctx.fillStyle = m.col;
      ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
    ctx.restore();
  };

  const drawLiveDot = (ctx, W, plotTop, plotH, v, mn, mx, col) => {
    if (v === null || v === undefined || !isFinite(v)) return;
    const x = padL + W;
    const y = plotTop + plotH - ((Math.max(mn, Math.min(mx, v)) - mn) / Math.max(1e-6, mx - mn)) * plotH;
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  const drawLiveTag = (ctx, W, plotTop, plotH, v, mn, mx, col, text) => {
    if (v === null || v === undefined || !isFinite(v) || !text) return;
    const y = plotTop + plotH - ((Math.max(mn, Math.min(mx, v)) - mn) / Math.max(1e-6, mx - mn)) * plotH;
    ctx.save();
    ctx.font = 'bold 10px monospace';
    const tw = (typeof ctx.measureText === 'function') ? ctx.measureText(text).width : (text.length * 6);
    const pw = Math.min(padR - 4, tw + 7), ph = 14;
    const px = padL + W + 4;
    const py = Math.max(plotTop, Math.min(plotTop + plotH - ph, y - ph / 2));
    ctx.fillStyle = 'rgba(15,23,42,0.92)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.strokeRect(px, py, pw, ph);
    ctx.fillStyle = col;
    ctx.textAlign = 'left';
    ctx.fillText(text, px + 3, py + 10);
    ctx.restore();
  };

  const lastValid = (vals) => {
    for (let i = vals.length - 1; i >= 0; i--) {
      if (vals[i] !== null && vals[i] !== undefined && isFinite(vals[i])) return vals[i];
    }
    return null;
  };

  const showLive = blIsRowsShowingLatest(rows, blCachedLogs);
  const drawDragOverlay = (ctx, W, plotTop, plotH) => {
    const ds = (typeof blLogDragState !== 'undefined') ? blLogDragState : null;
    if (!ds || !ds.active) return;
    const scale = (ds.plotW > 0) ? (W / ds.plotW) : 1;
    const xA = padL + Math.max(0, Math.min(W, (Math.min(ds.startX, ds.curX) - padL) * scale));
    const xB = padL + Math.max(0, Math.min(W, (Math.max(ds.startX, ds.curX) - padL) * scale));
    const bw = Math.max(2, xB - xA);
    ctx.save();
    ctx.fillStyle = 'rgba(34,211,238,0.16)';
    ctx.fillRect(xA, plotTop, bw, plotH);
    ctx.strokeStyle = 'rgba(34,211,238,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(xA, plotTop); ctx.lineTo(xA, plotTop + plotH);
    ctx.moveTo(xB, plotTop); ctx.lineTo(xB, plotTop + plotH);
    ctx.stroke();
    if (n >= 2 && bw >= 6) {
      const i0 = Math.max(0, Math.min(n - 1, Math.round(((xA - padL) / Math.max(1, W)) * (n - 1))));
      const i1 = Math.max(0, Math.min(n - 1, Math.round(((xB - padL) / Math.max(1, W)) * (n - 1))));
      const lbl = `${blFormatShortTs(rows[i0].ts)} → ${blFormatShortTs(rows[i1].ts)}`;
      ctx.font = 'bold 10px sans-serif';
      const tw = (typeof ctx.measureText === 'function') ? ctx.measureText(lbl).width : (lbl.length * 6);
      const pw = tw + 10, ph = 15;
      const px = Math.max(padL + 2, Math.min(padL + W - pw - 2, xA + (bw - pw) / 2));
      const py = plotTop + 4;
      ctx.fillStyle = 'rgba(2,6,23,0.9)';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(34,211,238,0.7)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);
      ctx.fillStyle = '#67e8f9';
      ctx.textAlign = 'left';
      ctx.fillText(lbl, px + 5, py + 11);
    }
    ctx.restore();
  };

  const ls = (showLive && typeof blLastStatus !== 'undefined' && blLastStatus) ? blLastStatus : null;
  const lrm = (ls && ls.room) ? ls.room : {};
  const liveT = (lrm.valid && lrm.hasTemp && isFinite(Number(lrm.temp))) ? Number(lrm.temp) : null;
  const liveH = (lrm.valid && Number(lrm.hum) > 0 && isFinite(Number(lrm.hum))) ? Number(lrm.hum) : null;
  const liveC = (lrm.valid && Number(lrm.co2) > 0) ? Number(lrm.co2) : null;
  const liveD = (ls && ls.radar && Number(ls.dist) > 0) ? Number(ls.dist) : null;
  const liveL = (ls && ls.lamp !== undefined) ? Math.round(Math.min(255, Math.max(0, Number(ls.lamp) || 0)) * 100 / 255) : null;
  const liveLux = (lrm.vemlOk && isFinite(Number(lrm.lux))) ? Number(lrm.lux) : null;

  // --- CHART 1: NHIỆT ĐỘ (°C) — PHÒNG SHT45 VS NGOÀI TRỜI ---
  if (!blIsChartCardHidden('blChartCard1')) {
    const { ctx, cssW, cssH } = blSyncCanvasDpr(c1, 960, 175);
    const W = cssW - padL - padR, H = cssH - padT - padB;
    const rad = blComputeSmoothRadius(n, W, smoothOn);
    const rTRaw = rows.map(r => r.roomT);
    const oTRaw = rows.map(r => r.outT);
    const tVals = [];
    if (blLogVisible.roomT) {
      rTRaw.forEach(v => { if (v !== null) tVals.push(v); });
      if (liveT !== null) tVals.push(liveT);
    }
    if (blLogVisible.outT) oTRaw.forEach(v => { if (v !== null) tVals.push(v); });
    if (blLogVisible.thresh && tVals.length) tVals.push(thr.fanTempOn, thr.fanTempOn - 1.0);
    const [tMin, tMax] = blCalcAutoRange(tVals.length ? tVals : [22, 34], 4, 0.14, 10, 46);

    drawFrameGrid(ctx, cssW, cssH, padT, H, tMin, tMax, v => v.toFixed(1) + '°', '#facc15', null, null, null, null);
    if (blLogVisible.thresh) {
      const yOn = padT + H - ((thr.fanTempOn - tMin) / Math.max(1e-6, tMax - tMin)) * H;
      const yOff = padT + H - (((thr.fanTempOn - 1.0) - tMin) / Math.max(1e-6, tMax - tMin)) * H;
      const offShift = Math.abs(yOff - yOn) < 16 ? 15 : 0;
      drawHLine(ctx, W, padT, H, thr.fanTempOn, tMin, tMax, 'rgba(244,63,94,0.85)', `Bật Quạt ${thr.fanTempOn.toFixed(1)}°`, false, 0);
      drawHLine(ctx, W, padT, H, thr.fanTempOn - 1.0, tMin, tMax, 'rgba(56,189,248,0.65)', `Tắt ${(thr.fanTempOn - 1.0).toFixed(1)}°`, true, offShift);
    }
    if (blLogVisible.outT) drawSeries(ctx, W, padT, H, blSmoothSeries(oTRaw, rad, gapAfter), tMin, tMax, '#fb923c', true, null, 1.4);
    if (blLogVisible.roomT) {
      const grad = ctx.createLinearGradient(0, padT, 0, padT + H);
      grad.addColorStop(0, 'rgba(250,204,21,0.18)');
      grad.addColorStop(1, 'rgba(250,204,21,0.01)');
      drawSeries(ctx, W, padT, H, blSmoothSeries(rTRaw, rad, gapAfter), tMin, tMax, '#facc15', false, grad, 2);
      const tagT = liveT !== null ? liveT : lastValid(rTRaw);
      if (showLive) {
        drawLiveDot(ctx, W, padT, H, tagT, tMin, tMax, '#facc15');
        if (tagT !== null) drawLiveTag(ctx, W, padT, H, tagT, tMin, tMax, '#facc15', tagT.toFixed(1) + '°');
      }
    }
    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, W, padT, H, [
        blLogVisible.roomT ? { v: hr.roomT, mn: tMin, mx: tMax, col: '#facc15' } : {},
        blLogVisible.outT ? { v: hr.outT, mn: tMin, mx: tMax, col: '#fb923c' } : {}
      ]);
    }
    drawDragOverlay(ctx, W, padT, H);
  }

  // --- CHART 2: ĐỘ ẨM (%) & XÁC SUẤT MƯA ---
  if (!blIsChartCardHidden('blChartCard2')) {
    const { ctx, cssW, cssH } = blSyncCanvasDpr(c2, 960, 170);
    const W = cssW - padL - padR, H = cssH - padT - padB;
    const rad = blComputeSmoothRadius(n, W, smoothOn);
    const rHRaw = rows.map(r => r.roomH);
    const oHRaw = rows.map(r => r.outH);
    const hVals = [];
    if (blLogVisible.roomH) {
      rHRaw.forEach(v => { if (v !== null) hVals.push(v); });
      if (liveH !== null) hVals.push(liveH);
    }
    if (blLogVisible.outH) oHRaw.forEach(v => { if (v !== null) hVals.push(v); });
    const [hMin, hMax] = blCalcAutoRange(hVals.length ? hVals : [30, 95], 16, 0.12, 0, 100);

    if (blLogVisible.rain) {
      ctx.save();
      ctx.beginPath(); ctx.rect(padL, padT, W, H); ctx.clip();
      const bw = Math.max(2, W / n);
      rows.forEach((rw, i) => {
        if (rw.rain > 0) {
          const rh = (Math.min(100, rw.rain) / 100) * H * 0.35;
          ctx.fillStyle = rw.rain >= 70 ? 'rgba(59,130,246,0.34)' : 'rgba(59,130,246,0.18)';
          ctx.fillRect(xAt(i, W), padT + H - rh, bw, rh);
        }
      });
      ctx.restore();
    }
    drawFrameGrid(ctx, cssW, cssH, padT, H, hMin, hMax, v => Math.round(v) + '%', '#38bdf8', null, null, null, null);
    if (blLogVisible.outH) drawSeries(ctx, W, padT, H, blSmoothSeries(oHRaw, rad, gapAfter), hMin, hMax, '#94a3b8', true, null, 1.4);
    if (blLogVisible.roomH) {
      const grad = ctx.createLinearGradient(0, padT, 0, padT + H);
      grad.addColorStop(0, 'rgba(56,189,248,0.20)');
      grad.addColorStop(1, 'rgba(56,189,248,0.01)');
      drawSeries(ctx, W, padT, H, blSmoothSeries(rHRaw, rad, gapAfter), hMin, hMax, '#38bdf8', false, grad, 2);
      const tagH = liveH !== null ? liveH : lastValid(rHRaw);
      if (showLive) {
        drawLiveDot(ctx, W, padT, H, tagH, hMin, hMax, '#38bdf8');
        if (tagH !== null) drawLiveTag(ctx, W, padT, H, tagH, hMin, hMax, '#38bdf8', Math.round(tagH) + '%');
      }
    }
    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, W, padT, H, [
        blLogVisible.roomH ? { v: hr.roomH, mn: hMin, mx: hMax, col: '#38bdf8' } : {},
        blLogVisible.outH ? { v: hr.outH, mn: hMin, mx: hMax, col: '#94a3b8' } : {}
      ]);
    }
    drawDragOverlay(ctx, W, padT, H);
  }

  // --- CHART 3: CO2 PHÒNG (SCD40) & QUẠT SENKO ---
  if (!blIsChartCardHidden('blChartCard3')) {
    const { ctx, cssW, cssH } = blSyncCanvasDpr(c3, 960, 175);
    const W = cssW - padL - padR;
    const stripH = 10, stripGap = 6;
    const H = Math.max(60, cssH - padT - padB - stripH - stripGap);
    const stripY = padT + H + stripGap;
    const rad = blComputeSmoothRadius(n, W, smoothOn);
    const co2Raw = rows.map(r => r.co2 > 0 ? r.co2 : null);
    const co2Vals = co2Raw.filter(v => v !== null);
    if (liveC !== null) co2Vals.push(liveC);
    const [cMin, cMax] = blCalcAutoRange(
      co2Vals.length ? [...co2Vals, 400, thr.fanCo2On, 1200] : [400, 1400],
      400, 0.08, 350, 5000
    );

    const drawBand = (fromVal, toVal, col) => {
      const lo = Math.max(cMin, fromVal), hi = Math.min(cMax, toVal);
      if (hi <= lo) return;
      const y1 = padT + H - ((hi - cMin) / (cMax - cMin)) * H;
      const y2 = padT + H - ((lo - cMin) / (cMax - cMin)) * H;
      ctx.fillStyle = col;
      ctx.fillRect(padL, y1, W, Math.max(1, y2 - y1));
    };
    drawBand(350, 800, 'rgba(16,185,129,0.06)');
    drawBand(800, 1200, 'rgba(245,158,11,0.06)');
    drawBand(1200, 5000, 'rgba(244,63,94,0.08)');

    // Thanh trạng thái Quạt ON riêng phía dưới
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(padL, stripY, W, stripH);
    ctx.fillStyle = '#22d3ee';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Quạt', padL - 6, stripY + 8);
    ctx.textAlign = 'left';
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, stripY, W, stripH); ctx.clip();
    const bw = Math.max(2, W / n);
    rows.forEach((rw, i) => {
      if (rw.fan) {
        ctx.fillStyle = 'rgba(34,211,238,0.88)';
        ctx.fillRect(xAt(i, W), stripY + 1, bw, stripH - 2);
      }
    });
    ctx.restore();

    drawFrameGrid(ctx, cssW, cssH, padT, H, cMin, cMax, v => String(Math.round(v)), '#c084fc', null, null, null, null);
    if (blLogVisible.thresh) {
      drawHLine(ctx, W, padT, H, thr.fanCo2On, cMin, cMax, 'rgba(245,158,11,0.85)', `Bật Quạt ${thr.fanCo2On} ppm`, false, 0);
      drawHLine(ctx, W, padT, H, 1200, cMin, cMax, 'rgba(244,63,94,0.80)', 'Cảnh báo 1200 ppm', true, 0);
    }
    if (co2Vals.length) {
      const grad = ctx.createLinearGradient(0, padT, 0, padT + H);
      grad.addColorStop(0, 'rgba(192,132,252,0.28)');
      grad.addColorStop(1, 'rgba(192,132,252,0.02)');
      drawSeries(ctx, W, padT, H, blSmoothSeries(co2Raw, rad, gapAfter), cMin, cMax, '#c084fc', false, grad, 2);
      const tagC = liveC !== null ? liveC : lastValid(co2Raw);
      if (showLive) {
        drawLiveDot(ctx, W, padT, H, tagC, cMin, cMax, '#c084fc');
        if (tagC !== null) drawLiveTag(ctx, W, padT, H, tagC, cMin, cMax, '#c084fc', String(Math.round(tagC)));
      }
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.fillText('Chưa có mẫu CO₂ SCD40 trong khung thời gian này', padL + 12, padT + H / 2);
    }
    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, W, padT, H, [
        { v: hr.co2 > 0 ? hr.co2 : null, mn: cMin, mx: cMax, col: '#c084fc' }
      ]);
    }
    drawDragOverlay(ctx, W, padT, H);
  }

  // --- CHART 4: ÁNH SÁNG (LUX) & ĐÈN CHÍNH (%) ---
  if (!blIsChartCardHidden('blChartCard4')) {
    const { ctx, cssW, cssH } = blSyncCanvasDpr(c4, 960, 175);
    const W = cssW - padL - padR, H = cssH - padT - padB;
    const rad = blComputeSmoothRadius(n, W, smoothOn);
    let mxLux = liveLux !== null ? liveLux : 0;
    rows.forEach(r => { if (r.lux !== null && r.lux > mxLux) mxLux = r.lux; });
    const { normMax, ticks: luxTicks } = blBuildLuxLogTicks(mxLux);
    const logMax = Math.log1p(normMax);
    const luxToPct = lx => (lx !== null && lx !== undefined && isFinite(lx)) ? (Math.log1p(Math.max(0, lx)) / logMax) * 100 : null;

    // Vẽ khung + trục trái Đèn % và các đường lưới theo mốc Log-Lux bên phải
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, W, H);

    ctx.font = '10px monospace';
    for (let s = 0; s <= 4; s++) {
      const pct = s * 25;
      const y = padT + H - (pct / 100) * H;
      if (s > 0 && s < 4) {
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = 'rgba(148,163,184,0.14)';
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke();
        ctx.restore();
      }
      if (blLogVisible.lamp) {
        ctx.fillStyle = '#f59e0b';
        ctx.textAlign = 'right';
        ctx.fillText(pct + '%', padL - 6, y + 3);
      }
    }
    if (blLogVisible.lux) {
      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'left';
      luxTicks.forEach(tk => {
        const pct = luxToPct(tk);
        const y = padT + H - (pct / 100) * H;
        ctx.fillText(tk + 'Lx', padL + W + 6, Math.max(padT + 9, Math.min(padT + H, y + 3)));
      });
    }
    const tickCount4 = Math.min(6, Math.max(2, Math.floor(W / 120)));
    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    for (let t = 0; t < tickCount4; t++) {
      const idx = Math.round((t * (n - 1)) / Math.max(1, tickCount4 - 1));
      const x = xAt(idx, W);
      ctx.textAlign = (t === 0) ? 'left' : (t === tickCount4 - 1 ? 'right' : 'center');
      ctx.fillText(blFormatShortTs(rows[idx].ts), x, cssH - 6);
    }
    ctx.textAlign = 'left';

    const lampRaw = rows.map(r => r.lampPct);
    if (blLogVisible.lamp) {
      const gradL = ctx.createLinearGradient(0, padT, 0, padT + H);
      gradL.addColorStop(0, 'rgba(245,158,11,0.22)');
      gradL.addColorStop(1, 'rgba(245,158,11,0.02)');
      drawSeries(ctx, W, padT, H, blSmoothSeries(lampRaw, rad, gapAfter), 0, 100, '#f59e0b', false, gradL, 2);
      if (showLive) drawLiveDot(ctx, W, padT, H, liveL !== null ? liveL : lastValid(lampRaw), 0, 100, '#f59e0b');
    }
    const luxPctRaw = rows.map(r => luxToPct(r.lux));
    const hasLuxLog = luxPctRaw.some(v => v !== null);
    if (blLogVisible.lux && (hasLuxLog || liveLux !== null)) {
      drawSeries(ctx, W, padT, H, blSmoothSeries(luxPctRaw, rad, gapAfter), 0, 100, '#fde047', false, null, 1.8);
      if (showLive && liveLux !== null) drawLiveDot(ctx, W, padT, H, luxToPct(liveLux), 0, 100, '#fde047');
    } else if (!blLogVisible.lamp && !hasLuxLog) {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.fillText('Chưa có mẫu ánh sáng VEML7700 trong khung thời gian này', padL + 12, padT + H / 2);
    }
    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, W, padT, H, [
        blLogVisible.lamp ? { v: hr.lampPct, mn: 0, mx: 100, col: '#f59e0b' } : {},
        (blLogVisible.lux && hr.lux !== null) ? { v: luxToPct(hr.lux), mn: 0, mx: 100, col: '#fde047' } : {}
      ]);
    }
    drawDragOverlay(ctx, W, padT, H);
  }

  // --- CHART 5: RADAR HIỆN DIỆN & GIẤC NGỦ ---
  if (!blIsChartCardHidden('blChartCard5')) {
    const { ctx, cssW, cssH } = blSyncCanvasDpr(c5, 960, 180);
    const W = cssW - padL - padR;
    const ribbonH = 12, ribbonGap = 5;
    const plotTop = padT + ribbonH + ribbonGap;
    const H = Math.max(60, cssH - plotTop - padB);
    const rad = blComputeSmoothRadius(n, W, smoothOn);

    // Dải timeline trạng thái gọn ở đỉnh (thay cho sọc full chiều cao gây rối)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(padL, padT, W, ribbonH);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('TT', padL - 6, padT + 9);
    ctx.textAlign = 'left';
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, W, ribbonH); ctx.clip();
    const bw = Math.max(2, W / n);
    rows.forEach((rw, i) => {
      const x = xAt(i, W);
      if (rw.sleepState === 2 || rw.sleepState === 3) {
        ctx.fillStyle = 'rgba(168,85,247,0.85)';
        ctx.fillRect(x, padT + 1, bw, ribbonH - 2);
      } else if (rw.sleepState === 1 || rw.isStatic) {
        ctx.fillStyle = 'rgba(99,102,241,0.75)';
        ctx.fillRect(x, padT + 1, bw, ribbonH - 2);
      } else if (rw.occ) {
        ctx.fillStyle = 'rgba(16,185,129,0.75)';
        ctx.fillRect(x, padT + 1, bw, ribbonH - 2);
      }
    });
    ctx.restore();

    const distRaw = rows.map(r => (r.occ && r.rDist > 0) ? r.rDist : null);
    const dVals = distRaw.filter(v => v !== null);
    if (liveD !== null) dVals.push(liveD);
    dVals.push(thr.maxDist);
    if (thr.sleepMaxDist > 0) dVals.push(thr.sleepMaxDist);
    const [dMin, dMax] = blCalcAutoRange(dVals, 100, 0.1, 0, 600);

    drawFrameGrid(
      ctx, cssW, cssH, plotTop, H,
      dMin, dMax, v => Math.round(v) + 'cm', '#22d3ee',
      blLogVisible.moveEng ? 0 : null, blLogVisible.moveEng ? 100 : null,
      blLogVisible.moveEng ? (v => Math.round(v) + '%') : null, '#fb7185'
    );
    if (blLogVisible.thresh && blLogVisible.dist) {
      drawHLine(ctx, W, plotTop, H, thr.maxDist, dMin, dMax, 'rgba(34,211,238,0.65)', `Ngưỡng ${thr.maxDist}cm`, false, 0);
      if (thr.sleepMaxDist > 0) drawHLine(ctx, W, plotTop, H, thr.sleepMaxDist, dMin, dMax, 'rgba(168,85,247,0.72)', `Giường <=${thr.sleepMaxDist}cm`, true, 0);
      if (thr.sleepMinDist > 0) drawHLine(ctx, W, plotTop, H, thr.sleepMinDist, dMin, dMax, 'rgba(168,85,247,0.52)', `Giường >=${thr.sleepMinDist}cm`, true, 14);
    }
    if (blLogVisible.moveEng) {
      const moveRaw = rows.map(r => r.moveEng);
      drawSeries(ctx, W, plotTop, H, blSmoothSeries(moveRaw, rad, gapAfter), 0, 100, '#fb7185', true, null, 1.3);
    }
    if (blLogVisible.dist) {
      const gradD = ctx.createLinearGradient(0, plotTop, 0, plotTop + H);
      gradD.addColorStop(0, 'rgba(34,211,238,0.20)');
      gradD.addColorStop(1, 'rgba(34,211,238,0.01)');
      drawSeries(ctx, W, plotTop, H, blSmoothSeries(distRaw, rad, gapAfter), dMin, dMax, '#22d3ee', false, gradD, 1.9);
      const liveDistDot = ls ? liveD : distRaw[n - 1];
      if (showLive) drawLiveDot(ctx, W, plotTop, H, liveDistDot, dMin, dMax, '#22d3ee');
    }
    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, W, plotTop, H, [
        blLogVisible.dist ? { v: (hr.occ && hr.rDist > 0) ? hr.rDist : null, mn: dMin, mx: dMax, col: '#22d3ee' } : {},
        blLogVisible.moveEng ? { v: hr.moveEng, mn: 0, mx: 100, col: '#fb7185' } : {}
      ]);
    }
    drawDragOverlay(ctx, W, plotTop, H);
  }
}

function blFilterRowsBySpan(allRows, spanMin) {
  if (!allRows || !allRows.length || spanMin <= 0) return allRows || [];
  const lastDt = new Date(String(allRows[allRows.length - 1].ts || '').replace(' ', 'T'));
  if (!isNaN(lastDt.getTime())) {
    const cutoff = lastDt.getTime() - spanMin * 60000;
    const filtered = allRows.filter(r => {
      const dt = new Date(String(r.ts || '').replace(' ', 'T'));
      return !isNaN(dt.getTime()) && dt.getTime() >= cutoff;
    });
    if (filtered.length >= 2) return filtered;
  }
  return allRows.slice(-spanMin);
}

function blRenderLogKpiCards() {
  const statsEl = blEl('blLogStats');
  if (!statsEl) return;
  const s = blLogSpanSummary;
  const ls = (typeof blLastStatus !== 'undefined' && blLastStatus) ? blLastStatus : null;
  const rm = (ls && ls.room) ? ls.room : {};
  const envOk = !!rm.valid;
  const envOn = envOk || (rm.ageSec !== undefined && Number(rm.ageSec) < 15);
  const liveTag = '<span class="inline-flex items-center gap-1 text-[9px] font-semibold text-emerald-400"><span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block"></span>LIVE</span>';

  const hasLiveT = !!(envOk && rm.hasTemp && isFinite(Number(rm.temp)));
  const tBig = hasLiveT ? `${Number(rm.temp).toFixed(1)}°C` : (s ? `${s.avgRoomT.toFixed(1)}°C` : '--');
  const tSub = s ? `TB ${s.avgRoomT.toFixed(1)}° · ${s.tRangeStr}${s.tDelta !== null ? ` · Δ${s.tDelta >= 0 ? '+' : ''}${s.tDelta.toFixed(1)}°` : ''}` : 'Chờ log 1p...';

  const hasLiveH = !!(envOk && Number(rm.hum) > 0 && isFinite(Number(rm.hum)));
  const hBig = hasLiveH ? `${Number(rm.hum).toFixed(1)}%` : (s ? `${s.hAvg}%` : '--');
  const hSub = s ? `TB ${s.hAvg}% · ${s.hSub}` : 'Chờ log 1p...';

  const liveCo2 = envOk ? Number(rm.co2 || 0) : 0;
  let co2Big = '--', co2BigCls = 'text-purple-300';
  if (liveCo2 > 0) {
    co2Big = `${liveCo2} ppm`;
    co2BigCls = liveCo2 >= 1200 ? 'text-rose-400' : (liveCo2 >= 800 ? 'text-amber-300' : 'text-purple-300');
  } else if (envOn && rm.scdFail) {
    co2Big = 'Lỗi Self-Test';
    co2BigCls = 'text-rose-400';
  } else if (envOn && rm.scdStale) {
    co2Big = 'Đang phục hồi...';
    co2BigCls = 'text-amber-300';
  } else if (envOn && rm.scdZero) {
    co2Big = '0 ppm';
    co2BigCls = 'text-amber-300';
  } else if (s && s.co2N) {
    co2Big = `TB ${s.co2Avg}`;
    co2BigCls = s.co2Cls;
  }
  const co2Sub = (s && s.co2N) ? `TB ${s.co2Avg} / Đỉnh ${s.co2Max} · >=${s.fanCo2On}: ${s.co2OverStr}` : (s ? 'Chưa có mẫu CO₂' : 'Chờ log 1p...');

  let rBig = '--', rCls = 'text-slate-300';
  if (ls && ls.radar !== undefined) {
    const rSt = ls.radarState === 2 ? 'Yên' : ((ls.radarState === 1 || ls.radarState === 3) ? 'Động' : '');
    rBig = ls.radar ? `CÓ NGƯỜI (${ls.dist || 0}cm${rSt ? ' · ' + rSt : ''})` : 'TRỐNG';
    rCls = ls.radar ? 'text-emerald-300' : 'text-slate-400';
  } else if (s) {
    rBig = `${s.occPct}% có người`;
    rCls = 'text-emerald-300';
  }
  const rSub = s ? `CSV: ${s.occPct}% (Yên ${s.staticPct}% · Động ${s.movingPct}%)` : 'Chờ log 1p...';

  let lBig = '--';
  if (ls && ls.lamp !== undefined) {
    const lp = Math.round(Math.min(255, Math.max(0, Number(ls.lamp) || 0)) * 100 / 255);
    lBig = lp > 0 ? `${lp}%` : 'TẮT';
  } else if (s) {
    lBig = `${s.lampPct}%`;
  }
  const liveLuxTxt = (rm.vemlOk && isFinite(Number(rm.lux))) ? `${Number(rm.lux).toFixed(0)}Lx` : null;
  const lSub = s
    ? `CSV: ${s.lampPct}% (${(s.lampMin / 60).toFixed(1)}g)${liveLuxTxt ? ` · ${liveLuxTxt}` : (s.luxN ? ` · TB ${Math.round(s.luxAvg)}Lx` : '')}`
    : (liveLuxTxt ? `Ánh sáng: ${liveLuxTxt}` : 'Chờ log 1p...');

  let fBig = '--';
  if (ls && ls.fan !== undefined) {
    fBig = ls.fan ? 'ĐANG BẬT' : 'TẮT';
  } else if (s) {
    fBig = `${s.fanPct}%`;
  }
  const fSub = (ls && ls.fanAutoReason)
    ? `${blEscHtml(ls.fanAutoReason)}${s ? ` · ${(s.fanMin / 60).toFixed(1)}g` : ''}`
    : (s ? `CSV: ${s.fanPct}% · Tổng ${(s.fanMin / 60).toFixed(1)} giờ` : 'Chờ log 1p...');

  statsEl.innerHTML = `
    <div class="bl-inset p-2.5">
      <div class="flex items-center justify-between text-[10px] text-slate-400"><span>Nhiệt phòng (SHT45)</span>${liveTag}</div>
      <b class="text-sm text-amber-300 tabular-nums">${tBig}</b>
      <div class="text-[10px] text-slate-400">${tSub}</div>
    </div>
    <div class="bl-inset p-2.5">
      <div class="flex items-center justify-between text-[10px] text-slate-400"><span>Độ ẩm phòng</span>${liveTag}</div>
      <b class="text-sm text-sky-300 tabular-nums">${hBig}</b>
      <div class="text-[10px] text-slate-400">${hSub}</div>
    </div>
    <div class="bl-inset p-2.5">
      <div class="flex items-center justify-between text-[10px] text-slate-400"><span>CO₂ (SCD40)</span>${liveTag}</div>
      <b class="text-sm ${co2BigCls} tabular-nums">${co2Big}</b>
      <div class="text-[10px] text-slate-400">${co2Sub}</div>
    </div>
    <div class="bl-inset p-2.5">
      <div class="flex items-center justify-between text-[10px] text-slate-400"><span>Radar hiện diện</span>${liveTag}</div>
      <b class="text-sm ${rCls}">${rBig}</b>
      <div class="text-[10px] text-slate-400">${rSub}</div>
    </div>
    <div class="bl-inset p-2.5">
      <div class="flex items-center justify-between text-[10px] text-slate-400"><span>Đèn chính</span>${liveTag}</div>
      <b class="text-sm text-amber-200 tabular-nums">${lBig}</b>
      <div class="text-[10px] text-slate-400">${lSub}</div>
    </div>
    <div class="bl-inset p-2.5">
      <div class="flex items-center justify-between text-[10px] text-slate-400"><span>Quạt Senko</span>${liveTag}</div>
      <b class="text-sm text-cyan-300">${fBig}</b>
      <div class="text-[10px] text-slate-400">${fSub}</div>
    </div>
  `;
}

function blRefreshLogLiveViews(d) {
  if (d && typeof blLastStatus !== 'undefined') blLastStatus = d;
  blRenderLogKpiCards();
  if (blLogActiveRows && blLogActiveRows.length >= 2 && blLogHoverIdx === -1) {
    blRenderChartsOnly();
  }
}

function blDrawLogs() {
  const span = blGetCurrentLogSpan();
  const baseRows = blFilterRowsBySpan(blCachedLogs, span);
  if (typeof blLogBaseRows !== 'undefined') blLogBaseRows = baseRows;
  let activeZoom = (typeof blLogZoomRange !== 'undefined') ? blLogZoomRange : null;
  let rows = activeZoom ? blFilterRowsByZoom(baseRows, activeZoom) : baseRows;
  if (activeZoom && rows === baseRows && baseRows.length >= 2) {
    // Zoomed window aged out of active span — clear stale zoom UI
    if (typeof blLogZoomRange !== 'undefined') blLogZoomRange = null;
    activeZoom = null;
  }
  blLogActiveRows = rows;
  if (blLogHoverIdx >= rows.length) blLogHoverIdx = -1;

  blApplyLogChartViewControls();
  blUpdateZoomUi();
  blRenderLogLegends();
  blBindLogChartEvents();
  blRenderChartsOnly();

  const infoEl = blEl('blLogInfo');
  const thr = blGetLogThresholds();
  if (rows.length >= 2) {
    let rTSum = 0, rTN = 0, rTMin = 99, rTMax = -99, oTSum = 0, oTN = 0;
    let rHSum = 0, rHN = 0, rHMin = 100, rHMax = 0, oHSum = 0, oHN = 0;
    let co2Sum = 0, co2N = 0, co2Max = 0, co2OverMin = 0;
    let luxSum = 0, luxN = 0, luxMax = 0;
    let occMin = 0, staticMin = 0, movingMin = 0, lampMin = 0, fanMin = 0, totalMin = 0;
    rows.forEach((r, i) => {
      const step = blRowStepMin(rows, i);
      totalMin += step;
      if (r.roomT !== null) {
        rTSum += r.roomT; rTN++;
        if (r.roomT < rTMin) rTMin = r.roomT;
        if (r.roomT > rTMax) rTMax = r.roomT;
      }
      if (r.outT !== null) { oTSum += r.outT; oTN++; }
      if (r.roomH !== null) {
        rHSum += r.roomH; rHN++;
        if (r.roomH < rHMin) rHMin = r.roomH;
        if (r.roomH > rHMax) rHMax = r.roomH;
      }
      if (r.outH !== null) { oHSum += r.outH; oHN++; }
      if (r.co2 > 0) {
        co2Sum += r.co2; co2N++;
        if (r.co2 > co2Max) co2Max = r.co2;
        if (r.co2 >= thr.fanCo2On) co2OverMin += step;
      }
      if (r.occ) {
        occMin += step;
        if (r.isStatic) staticMin += step;
        else movingMin += step;
      }
      if (r.lamp) lampMin += step;
      if (r.fan) fanMin += step;
      if (r.lux !== null) {
        luxSum += r.lux; luxN++;
        if (r.lux > luxMax) luxMax = r.lux;
      }
    });
    const fmtM = m => {
      const x = Math.round(m);
      const h = Math.floor(x / 60), rm = x % 60;
      return h > 0 ? `${h}g ${rm}p` : `${rm}p`;
    };
    const avgRoomT = rTN ? (rTSum / rTN) : (oTN ? oTSum / oTN : 0);
    const avgOutT = oTN ? (oTSum / oTN) : null;
    const tDelta = (rTN && avgOutT !== null) ? (avgRoomT - avgOutT) : null;
    const tRangeStr = rTN ? `${rTMin.toFixed(1)}–${rTMax.toFixed(1)}°C` : 'Ngoài trời';
    const hAvg = rHN ? Math.round(rHSum / rHN) : (oHN ? Math.round(oHSum / oHN) : 0);
    const hSub = rHN ? `${Math.round(rHMin)}–${Math.round(rHMax)}%${oHN ? ` · Ngoài ${Math.round(oHSum / oHN)}%` : ''}` : 'Ngoài trời';
    const occPct = totalMin ? Math.round((occMin * 100) / totalMin) : 0;
    const staticPct = totalMin ? Math.round((staticMin * 100) / totalMin) : 0;
    const movingPct = totalMin ? Math.round((movingMin * 100) / totalMin) : 0;
    const lampPct = totalMin ? Math.round((lampMin * 100) / totalMin) : 0;
    const fanPct = totalMin ? Math.round((fanMin * 100) / totalMin) : 0;
    const co2Avg = co2N ? Math.round(co2Sum / co2N) : 0;
    const co2Cls = co2Max >= 1200 ? 'text-rose-400' : (co2Max >= 900 ? 'text-amber-300' : 'text-purple-300');

    blLogSpanSummary = {
      avgRoomT, tRangeStr, tDelta, hAvg, hSub,
      co2Avg, co2N, co2Max, co2Cls, fanCo2On: thr.fanCo2On, co2OverStr: fmtM(co2OverMin),
      luxAvg: luxN ? (luxSum / luxN) : 0, luxN, luxMax,
      occPct, staticPct, movingPct, lampPct, lampMin, fanPct, fanMin
    };
    blRenderLogKpiCards();
    const isFb = (getBedlightTransportMode() === 'firebase');
    const daysAvail = (typeof blDailyLogsDates !== 'undefined' && Array.isArray(blDailyLogsDates)) ? blDailyLogsDates.length : 0;
    const isLoadingDaily = (typeof blDailyLoading !== 'undefined') ? !!blDailyLoading : false;
    const zoomTag = activeZoom ? ' · Đang ZOOM (nhấp đúp để đặt lại)' : '';
    const cloudTag = isFb
      ? (daysAvail > 0 ? ` · Cloud ${daysAvail}/14 ngày` : ((span === 0 || span > 1440) ? (isLoadingDaily ? ' · Đang tải kho ngày Cloud...' : ' · Cloud chưa có kho ngày (tối đa 14 ngày)') : ' · Cloud 24g nhanh (chọn 3n/7n để tải kho 14 ngày)'))
      : '';
    infoEl.textContent = `Hiển thị ${rows.length} mẫu (${rows[0].ts} → ${rows[rows.length - 1].ts})${zoomTag}${cloudTag}`;
  } else {
    blLogSpanSummary = null;
    blRenderLogKpiCards();
    infoEl.textContent = 'Chưa đủ dữ liệu trong /logs/sleep.csv';
  }
  blRenderSleepAndUsageAnalysis(blCachedLogs, blCachedSessions);
}

function blSetSleepFilter(f) {
  blSleepFilter = f || 'ALL';
  blRenderSleepAndUsageAnalysis(blCachedLogs, blCachedSessions);
}

function blSetHourlyMetric(m) {
  blHourlyMetric = m || 'temp';
  blRenderSleepAndUsageAnalysis(blCachedLogs, blCachedSessions);
}

function blDrawSleepTrendChart(sessionList) {
  const c = blEl('blSleepTrendChart');
  if (!c) return;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  const byDay = {};
  (sessionList || []).forEach(s => {
    const day = String(s.startTS || '').slice(0, 10);
    if (!day || day.length < 10) return;
    if (!byDay[day]) byDay[day] = { night: 0, nap: 0, short: 0, maxCo2: 0 };
    if (s.type === 'NIGHT') byDay[day].night += s.durMin / 60;
    else if (s.type === 'NAP') byDay[day].nap += s.durMin / 60;
    else byDay[day].short += s.durMin / 60;
    if ((s.maxCo2 || 0) > byDay[day].maxCo2) byDay[day].maxCo2 = s.maxCo2;
  });
  const days = Object.keys(byDay).sort().slice(-14);
  if (!days.length) {
    ctx.fillStyle = '#64748b'; ctx.font = '12px sans-serif';
    ctx.fillText('Chưa có phiên ngủ nào để vẽ xu hướng 14 ngày', 24, 96);
    return;
  }
  const maxTotal = Math.max(9.5, ...days.map(d => byDay[d].night + byDay[d].nap + byDay[d].short + 0.8));
  const padL = 32, padR = 12, padT = 16, padB = 26, W = c.width - padL - padR, H = c.height - padT - padB;
  ctx.strokeStyle = '#1e293b'; ctx.strokeRect(padL, padT, W, H);

  ctx.font = '10px monospace'; ctx.fillStyle = '#64748b'; ctx.textAlign = 'right';
  [0, 4, 8, Math.floor(maxTotal)].forEach(h => {
    if (h > maxTotal) return;
    const y = padT + H - (h / maxTotal) * H;
    ctx.fillText(h + 'g', padL - 4, y + 3);
    if (h > 0) {
      ctx.save(); ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(148,163,184,0.14)';
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke(); ctx.restore();
    }
  });
  // Vạch mục tiêu 8 giờ
  if (maxTotal >= 8) {
    const y8 = padT + H - (8 / maxTotal) * H;
    ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(16,185,129,0.65)';
    ctx.beginPath(); ctx.moveTo(padL, y8); ctx.lineTo(padL + W, y8); ctx.stroke(); ctx.restore();
  }

  const slotW = W / days.length;
  const barW = Math.max(8, Math.min(26, slotW * 0.62));
  days.forEach((d, i) => {
    const b = byDay[d];
    const x = padL + i * slotW + (slotW - barW) / 2;
    let curY = padT + H;
    const seg = (hrs, col) => {
      if (hrs <= 0) return;
      const sh = (hrs / maxTotal) * H;
      ctx.fillStyle = col;
      ctx.fillRect(x, curY - sh, barW, sh);
      curY -= sh;
    };
    seg(b.night, '#818cf8');
    seg(b.nap, '#fbbf24');
    seg(b.short, '#22d3ee');
    const tot = b.night + b.nap + b.short;
    ctx.fillStyle = '#cbd5e1'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(tot.toFixed(1), x + barW / 2, Math.max(padT + 9, curY - 4));
    if (b.maxCo2 >= 1200) {
      ctx.fillStyle = '#fb7185';
      ctx.beginPath(); ctx.arc(x + barW / 2, Math.max(padT + 4, curY - 13), 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#64748b'; ctx.font = '9px monospace';
    ctx.fillText(d.slice(8), x + barW / 2, c.height - 8);
  });
  ctx.textAlign = 'left';
}

function blDrawHourlyProfileChart(allRows) {
  const c = blEl('blHourlyChart');
  if (!c) return;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  const buckets = Array.from({ length: 24 }, () => ({ tSum: 0, tN: 0, cSum: 0, cN: 0, occ: 0, fan: 0, lamp: 0, n: 0 }));
  (allRows || []).forEach(r => {
    const dt = new Date(String(r.ts || '').replace(' ', 'T'));
    if (isNaN(dt.getTime())) return;
    const b = buckets[dt.getHours()];
    b.n++;
    const tv = r.roomT !== null ? r.roomT : r.outT;
    if (tv !== null && isFinite(tv)) { b.tSum += tv; b.tN++; }
    if (r.co2 > 0) { b.cSum += r.co2; b.cN++; }
    if (r.occ) b.occ++;
    if (r.fan) b.fan++;
    if (r.lamp) b.lamp++;
  });
  const hasAny = buckets.some(b => b.n > 0);
  if (!hasAny) {
    ctx.fillStyle = '#64748b'; ctx.font = '12px sans-serif';
    ctx.fillText('Chưa có đủ dữ liệu theo giờ', 24, 96);
    return;
  }

  const thr = blGetLogThresholds();
  const metric = blHourlyMetric;
  const vals = buckets.map(b => {
    if (metric === 'temp') return b.tN ? (b.tSum / b.tN) : null;
    if (metric === 'co2') return b.cN ? (b.cSum / b.cN) : null;
    if (metric === 'occ') return b.n ? (b.occ * 100 / b.n) : null;
    return b.n ? (b.fan * 100 / b.n) : 0;
  });
  const vals2 = (metric === 'dev') ? buckets.map(b => b.n ? (b.lamp * 100 / b.n) : 0) : null;

  let mn = 0, mx = 100;
  if (metric === 'temp') [mn, mx] = blCalcAutoRange([...vals.filter(v => v !== null), thr.fanTempOn], 4, 0.14, 15, 45);
  else if (metric === 'co2') [mn, mx] = blCalcAutoRange([...vals.filter(v => v !== null), 400, thr.fanCo2On], 350, 0.1, 350, 3000);

  const padL = 38, padR = 10, padT = 16, padB = 26, W = c.width - padL - padR, H = c.height - padT - padB;
  ctx.strokeStyle = '#1e293b'; ctx.strokeRect(padL, padT, W, H);
  ctx.font = '10px monospace'; ctx.fillStyle = '#64748b'; ctx.textAlign = 'right';
  for (let s = 0; s <= 3; s++) {
    const v = mn + (s / 3) * (mx - mn);
    const y = padT + H - (s / 3) * H;
    const lbl = metric === 'temp' ? v.toFixed(0) + '°' : (metric === 'co2' ? String(Math.round(v)) : Math.round(v) + '%');
    ctx.fillText(lbl, padL - 4, y + 3);
    if (s > 0 && s < 3) {
      ctx.save(); ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(148,163,184,0.14)';
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke(); ctx.restore();
    }
  }

  const slotW = W / 24;
  for (let h = 0; h < 24; h++) {
    const x = padL + h * slotW;
    if (metric === 'dev') {
      const bw = Math.max(3, slotW * 0.36);
      const vf = vals[h] || 0, vl = vals2[h] || 0;
      const hf = (vf / 100) * H, hl = (vl / 100) * H;
      ctx.fillStyle = '#22d3ee'; ctx.fillRect(x + 2, padT + H - hf, bw, hf);
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(x + 2 + bw + 1, padT + H - hl, bw, hl);
    } else if (vals[h] !== null) {
      const bw = Math.max(5, slotW * 0.68);
      const frac = Math.max(0.02, Math.min(1, (vals[h] - mn) / Math.max(1e-6, mx - mn)));
      const bh = frac * H;
      let col = '#22c55e';
      if (metric === 'temp') col = vals[h] >= thr.fanTempOn ? '#fb7185' : '#fbbf24';
      else if (metric === 'co2') col = vals[h] >= 1200 ? '#fb7185' : (vals[h] >= thr.fanCo2On ? '#fbbf24' : '#c084fc');
      ctx.fillStyle = col;
      ctx.fillRect(x + (slotW - bw) / 2, padT + H - bh, bw, bh);
    }
    if (h % 3 === 0) {
      ctx.fillStyle = '#64748b'; ctx.font = '9px monospace'; ctx.textAlign = 'center';
      ctx.fillText(h + 'h', x + slotW / 2, c.height - 8);
    }
  }
  if (metric === 'temp' || metric === 'co2') {
    const refVal = metric === 'temp' ? thr.fanTempOn : thr.fanCo2On;
    if (refVal >= mn && refVal <= mx) {
      const yr = padT + H - ((refVal - mn) / (mx - mn)) * H;
      ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(244,63,94,0.65)';
      ctx.beginPath(); ctx.moveTo(padL, yr); ctx.lineTo(padL + W, yr); ctx.stroke(); ctx.restore();
    }
  }
  ctx.textAlign = 'left';
}

function blRenderSleepAndUsageAnalysis(allRows, savedSessions) {
  const host = blEl('blSleepAnalysis');
  if (!host) return;

  const daily = {};
  const pad2 = n => String(n).padStart(2, '0');
  const fmtDur = mins => {
    const m = Math.max(0, Math.round(mins));
    const h = Math.floor(m / 60), rm = m % 60;
    return h > 0 ? `${h}g ${rm}p` : `${rm}p`;
  };

  (allRows || []).forEach((rw, i) => {
    const dt = new Date(String(rw.ts || '').replace(' ', 'T'));
    if (isNaN(dt.getTime())) return;
    let stepMin = 1;
    if (i > 0) {
      const prevDt = new Date(String(allRows[i - 1].ts || '').replace(' ', 'T'));
      const diff = (dt - prevDt) / 60000;
      if (diff >= 0.3 && diff <= 15) stepMin = diff;
    }

    const dayKey = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    if (!daily[dayKey]) daily[dayKey] = { lampMin: 0, fanMin: 0, occMin: 0, tSum: 0, n: 0 };
    if (rw.lamp) daily[dayKey].lampMin += stepMin;
    if (rw.fan) daily[dayKey].fanMin += stepMin;
    if (rw.occ) daily[dayKey].occMin += stepMin;
    daily[dayKey].tSum += rw.t;
    daily[dayKey].n += 1;
  });

  const sessionList = (savedSessions || []).map(s => Object.assign({}, s));
  sessionList.sort((a, b) => b.sMs - a.sMs);

  const dayKeys = Object.keys(daily).sort().slice(-7);
  let weekLampMin = 0, weekFanMin = 0, maxBarH = 1;
  dayKeys.forEach(k => {
    weekLampMin += daily[k].lampMin;
    weekFanMin += daily[k].fanMin;
    const lh = daily[k].lampMin / 60, fh = daily[k].fanMin / 60;
    if (lh > maxBarH) maxBarH = lh;
    if (fh > maxBarH) maxBarH = fh;
  });

  const nightOnly = sessionList.filter(x => x.type === 'NIGHT' || x.durMin >= 180);
  const avgSleepMin = nightOnly.length
    ? nightOnly.reduce((a, b) => a + b.durMin, 0) / nightOnly.length
    : (sessionList.length ? sessionList.reduce((a, b) => a + b.durMin, 0) / sessionList.length : 0);
  const latest = sessionList[0];
  let peakCo2Session = null;
  sessionList.forEach(s => {
    if ((s.maxCo2 || 0) > (peakCo2Session ? peakCo2Session.maxCo2 : 0)) peakCo2Session = s;
  });

  const typeBadge = t => {
    if (t === 'NIGHT') return '<span class="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[10px]">Ngủ đêm</span>';
    if (t === 'NAP') return '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px]">Ngủ trưa</span>';
    return '<span class="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[10px]">Ngủ ngắn</span>';
  };
  const co2QualityHtml = (avg, mx) => {
    if (!avg && !mx) return '<span class="text-slate-500">--</span>';
    const cls = (mx >= 1200 || avg >= 1100) ? 'text-rose-400' : ((mx >= 900 || avg >= 800) ? 'text-amber-300' : 'text-emerald-300');
    const bCol = (mx >= 1200 || avg >= 1100) ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
               : ((mx >= 900 || avg >= 800) ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
               : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300');
    const bTxt = (mx >= 1200 || avg >= 1100) ? 'Bí' : ((mx >= 900 || avg >= 800) ? 'Hơi bí' : 'Tốt');
    return `<span class="${cls}">${avg} (${mx})</span> <span class="px-1 py-0.2 rounded border text-[9px] ${bCol}">${bTxt}</span>`;
  };

  const filteredSessions = sessionList.filter(s => blSleepFilter === 'ALL' || s.type === blSleepFilter);
  const fBtn = (k, lbl) => {
    const cnt = k === 'ALL' ? sessionList.length : sessionList.filter(s => s.type === k).length;
    const act = (blSleepFilter === k);
    return `<button type="button" onclick="blSetSleepFilter('${k}')" class="px-2 py-0.5 rounded-full text-[10px] border transition ${act ? 'bg-cyan-600/30 border-cyan-400 text-cyan-200 font-semibold' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'}">${lbl} (${cnt})</button>`;
  };
  const hBtn = (k, lbl) => {
    const act = (blHourlyMetric === k);
    return `<button type="button" onclick="blSetHourlyMetric('${k}')" class="px-2 py-0.5 rounded-full text-[10px] border transition ${act ? 'bg-purple-600/30 border-purple-400 text-purple-200 font-semibold' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'}">${lbl}</button>`;
  };

  const sessionRowsHtml = filteredSessions.length
    ? filteredSessions.slice(0, 80).map(n => `
      <tr class="border-t border-slate-800/80">
        <td class="py-1.5 pr-2 font-mono text-slate-300 whitespace-nowrap">${blEscHtml(n.startTS.slice(5, 10))}</td>
        <td class="py-1.5 px-1.5">${typeBadge(n.type)}</td>
        <td class="py-1.5 px-2 text-cyan-300 font-medium whitespace-nowrap">${blEscHtml(n.startTS.slice(11, 16))} → ${blEscHtml(n.endTS.slice(11, 16))}</td>
        <td class="py-1.5 px-2 text-white font-semibold whitespace-nowrap">${fmtDur(n.durMin)}</td>
        <td class="py-1.5 px-2 text-purple-300 whitespace-nowrap">${n.stillPct !== null && n.stillPct !== undefined ? n.stillPct + '%' : '--'}</td>
        <td class="py-1.5 px-2 text-amber-300 whitespace-nowrap">${n.avgTemp > 0 ? n.avgTemp.toFixed(1) + '°' : '--'}/${n.avgHum > 0 ? n.avgHum + '%' : '--'}</td>
        <td class="py-1.5 px-2 whitespace-nowrap">${co2QualityHtml(n.avgCo2, n.maxCo2)}</td>
        <td class="py-1.5 px-2 text-right text-slate-300">${n.fanPct}%</td>
        <td class="py-1.5 pl-1 text-right"><button type="button" data-s="${blEscHtml(n.startTS)}" data-e="${blEscHtml(n.endTS)}" onclick="blDeleteSleepSession(this)" class="px-1.5 py-0.5 rounded bg-rose-950 hover:bg-rose-800 border border-rose-700/70 text-rose-200 text-[10px]">Xóa</button></td>
      </tr>`).join('')
    : '<tr><td colspan="9" class="py-3 text-slate-500 text-center">Không có phiên ngủ nào khớp bộ lọc.</td></tr>';

  const usageBarsHtml = dayKeys.slice().reverse().map(k => {
    const lh = daily[k].lampMin / 60;
    const fh = daily[k].fanMin / 60;
    const lw = Math.round((lh / maxBarH) * 100);
    const fw = Math.round((fh / maxBarH) * 100);
    return `
      <div class="grid grid-cols-[48px_1fr_78px] items-center gap-2 text-[11px]">
        <span class="font-mono text-slate-400">${k.slice(5)}</span>
        <div class="flex flex-col gap-1">
          <div class="h-1.5 bg-slate-900 rounded-full overflow-hidden"><div class="h-full bg-amber-400 rounded-full" style="width:${lw}%"></div></div>
          <div class="h-1.5 bg-slate-900 rounded-full overflow-hidden"><div class="h-full bg-cyan-400 rounded-full" style="width:${fw}%"></div></div>
        </div>
        <span class="text-right font-mono text-slate-300">${lh.toFixed(1)}g / ${fh.toFixed(1)}g</span>
      </div>`;
  }).join('');

  host.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
      <div class="bl-inset p-3">
        <div class="text-slate-400 text-[11px]">Ngủ TB / đêm (${sessionList.length} phiên)</div>
        <b class="text-base text-emerald-300">${avgSleepMin > 0 ? fmtDur(avgSleepMin) : '--'}</b>
      </div>
      <div class="bl-inset p-3">
        <div class="text-slate-400 text-[11px]">Phiên gần nhất (24/7)</div>
        <b class="text-sm text-white">${latest ? `${blEscHtml(latest.startTS.slice(5, 16))} (${fmtDur(latest.durMin)})` : '--'}</b>
      </div>
      <div class="bl-inset p-3">
        <div class="text-slate-400 text-[11px]">Đỉnh CO₂ lúc ngủ</div>
        <b class="text-base ${peakCo2Session && peakCo2Session.maxCo2 >= 1200 ? 'text-rose-400' : 'text-purple-300'}">${peakCo2Session ? `${peakCo2Session.maxCo2} ppm (${blEscHtml(peakCo2Session.startTS.slice(5, 10))})` : '--'}</b>
      </div>
      <div class="bl-inset p-3">
        <div class="text-slate-400 text-[11px]">Tổng Đèn / Quạt (${dayKeys.length}n)</div>
        <b class="text-base text-cyan-300">${(weekLampMin / 60).toFixed(1)}g / ${(weekFanMin / 60).toFixed(1)}g</b>
      </div>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
      <div class="bl-inset p-3">
        <div class="flex flex-wrap items-center justify-between gap-1.5 mb-2">
          <span class="font-semibold text-indigo-300">Xu hướng Giấc ngủ (14 ngày)</span>
          <span class="text-[10px] text-slate-400"><span class="text-indigo-400">■</span> Đêm · <span class="text-amber-400">■</span> Trưa · <span class="text-cyan-400">■</span> Ngắn · <span class="text-emerald-400">┈</span> 8g · <span class="text-rose-400">●</span> CO₂&ge;1200</span>
        </div>
        <canvas id="blSleepTrendChart" width="480" height="190" class="w-full h-44 bg-slate-950 border border-slate-800/80 rounded-lg block"></canvas>
      </div>
      <div class="bl-inset p-3">
        <div class="flex flex-wrap items-center justify-between gap-1.5 mb-2">
          <span class="font-semibold text-purple-300">Phân bố 24 khung giờ (0h–23h)</span>
          <div class="flex flex-wrap gap-1">${hBtn('temp', 'Nhiệt °C')}${hBtn('co2', 'CO₂')}${hBtn('occ', 'Có người %')}${hBtn('dev', 'Quạt & Đèn')}</div>
        </div>
        <canvas id="blHourlyChart" width="480" height="190" class="w-full h-44 bg-slate-950 border border-slate-800/80 rounded-lg block"></canvas>
      </div>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-5 gap-3 text-xs">
      <div class="lg:col-span-3 bl-inset p-3">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span class="font-semibold text-emerald-400">Lịch sử Giấc ngủ (Đêm + Trưa + Ngắn)</span>
          <div class="flex flex-wrap gap-1">${fBtn('ALL', 'Tất cả')}${fBtn('NIGHT', 'Ngủ đêm')}${fBtn('NAP', 'Ngủ trưa')}${fBtn('SHORT', 'Ngủ ngắn')}</div>
        </div>
        <div class="max-h-60 overflow-y-auto">
          <table class="w-full text-left border-collapse text-[11px]">
            <thead><tr class="text-slate-400"><th>Ngày</th><th class="px-1.5">Loại</th><th class="px-2">Giờ</th><th class="px-2">Ngủ</th><th class="px-2">Yên</th><th class="px-2">T/Ẩm</th><th class="px-2">CO2 (TB/Đỉnh)</th><th class="px-2 text-right">Quạt</th><th></th></tr></thead>
            <tbody>${sessionRowsHtml}</tbody>
          </table>
        </div>
      </div>
      <div class="lg:col-span-2 bl-inset p-3">
        <div class="flex items-center justify-between mb-2">
          <span class="font-semibold text-cyan-400">Thời gian bật Đèn / Quạt (7 ngày)</span>
          <span class="text-[10px] text-slate-400"><span class="text-amber-400">■</span> Đèn &nbsp;<span class="text-cyan-400">■</span> Quạt</span>
        </div>
        <div class="flex flex-col gap-2">${usageBarsHtml || '<div class="text-slate-500">Chưa có dữ liệu.</div>'}</div>
      </div>
    </div>
  `;
  blDrawSleepTrendChart(sessionList);
  blDrawHourlyProfileChart(allRows);
}

async function blDownloadCsv() {
  let txt = '';
  if (getBedlightTransportMode() === 'firebase') {
    const span = blGetCurrentLogSpan();
    if ((span === 0 || span > 1440) && Array.isArray(blCachedLogs) && blCachedLogs.length > 0) {
      const hdr = 'Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux';
      const lines = blCachedLogs.map(r => [
        r.ts,
        r.outT !== null ? r.outT : '',
        r.outH !== null ? r.outH : '',
        r.rain || 0,
        r.rState || 'NONE',
        r.rDist || 0,
        r.lampBr || 0,
        r.fan ? 1 : 0,
        r.roomT !== null ? r.roomT : '',
        r.roomH !== null ? r.roomH : '',
        r.co2 > 0 ? r.co2 : '',
        r.moveEng !== null ? r.moveEng : '',
        r.sleepState !== null ? r.sleepState : '',
        r.lux !== null ? r.lux : ''
      ].join(','));
      txt = [hdr, ...lines].join('\n') + '\n';
    } else {
      const r = await blFetchWithTimeout(blGetFirebaseBase() + '/logs.json', { cache: 'no-store' }, 6000);
      const d = await r.json();
      txt = (d && d.csv) ? String(d.csv) : '';
    }
  } else {
    const r = await blFetch('logs?download=1');
    txt = await r.text();
  }
  const blob = new Blob([txt], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sleep.csv';
  a.click();
  URL.revokeObjectURL(url);
}

async function blDownloadSessionsCsv() {
  let txt = '';
  if (getBedlightTransportMode() === 'firebase') {
    const r = await blFetchWithTimeout(blGetFirebaseBase() + '/logs.json', { cache: 'no-store' }, 6000);
    const d = await r.json();
    txt = (d && d.sessions) ? String(d.sessions) : '';
  } else {
    const r = await blFetch('sleep_sessions?download=1');
    txt = await r.text();
  }
  const blob = new Blob([txt], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sleep_sessions.csv';
  a.click();
  URL.revokeObjectURL(url);
}

async function blClearLogs() {
  if (confirm('Xóa tệp log thô /logs/sleep.csv (vẫn giữ nguyên lịch sử giấc ngủ đã lưu)?')) {
    blLogLoadSeq++;
    await blPostForm('logs/clear', { scope: 'raw' });
    blLogLoadSeq++;
    blCachedLogs = [];
    if (typeof blLogBaseRows !== 'undefined') blLogBaseRows = [];
    if (typeof blLogZoomRange !== 'undefined') blLogZoomRange = null;
    if (typeof blLogDragState !== 'undefined') blLogDragState = null;
    blLogHoverIdx = -1;
    if (typeof blDailyLogsCache !== 'undefined') blDailyLogsCache = {};
    if (typeof blDailyLogsDates !== 'undefined') blDailyLogsDates = [];
    blDrawLogs();
  }
}

async function blClearSleepSessions() {
  if (confirm('Xóa toàn bộ lịch sử các giấc ngủ đã lưu (/logs/sleep_sessions.csv)?')) {
    await blPostForm('logs/clear', { scope: 'sessions' });
    blCachedSessions = [];
    blDrawLogs();
  }
}
