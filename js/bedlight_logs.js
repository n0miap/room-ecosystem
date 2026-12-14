// =========================================================================
// MODULE: SMART BEDLIGHT — SLEEP & ENVIRONMENT LOGS + CANVAS CHARTS
// =========================================================================

let blLogSpanSummary = null;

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
  }
}

function blToggleSleepSettings(forceOpen) {
  const dr = blEl('blSleepSettingsDrawer');
  if (!dr) return;
  const open = (forceOpen !== undefined) ? Boolean(forceOpen) : dr.classList.contains('hidden');
  dr.classList.toggle('hidden', !open);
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
  blDrawLogs();
}

async function blLoadLogs() {
  try {
    const mode = getBedlightTransportMode();
    let txt = '';
    let sTxt = '';
    if (mode === 'firebase') {
      const r = await blFetchWithTimeout(blGetFirebaseBase() + '/logs.json', { cache: 'no-store' }, 6000);
      const d = await r.json();
      txt = (d && d.csv) ? String(d.csv) : '';
      sTxt = (d && d.sessions) ? String(d.sessions) : '';
    } else {
      const [r1, r2] = await Promise.all([blFetch('logs'), blFetch('sleep_sessions').catch(() => null)]);
      txt = await r1.text();
      if (r2 && r2.ok) sTxt = await r2.text();
    }
    blCachedLogs = txt.trim().split('\n').slice(1).filter(Boolean).map(l => {
      const p = l.split(',');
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
    });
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
    blLogHoverIdx = -1;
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
      + mkChip('roomH', 'Ẩm phòng', '#38bdf8', false)
      + mkChip('outH', 'Ẩm ngoài', '#94a3b8', true)
      + mkChip('rain', 'Mưa %', '#3b82f6', false)
      + mkChip('thresh', 'Ngưỡng quạt', '#f43f5e', true);
  }
  const l2 = blEl('blLegend2');
  if (l2) {
    l2.innerHTML = `<span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-purple-300"><span style="display:inline-block;width:9px;height:2px;background:#c084fc;vertical-align:middle;margin-right:4px"></span>CO₂</span>`
      + mkChip('thresh', 'Ngưỡng CO₂ / 1200', '#f59e0b', true)
      + `<span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300"><span style="display:inline-block;width:9px;height:4px;background:#22d3ee;vertical-align:middle;margin-right:4px"></span>Quạt ON</span>`;
  }
  const l3 = blEl('blLegend3');
  if (l3) {
    l3.innerHTML = mkChip('dist', 'Khoảng cách', '#22d3ee', false)
      + mkChip('lamp', 'Đèn %', '#f59e0b', false)
      + mkChip('lux', 'Ánh sáng (Lx)', '#fde047', false)
      + mkChip('moveEng', 'MoveEng', '#fb7185', true)
      + `<span class="px-1.5 py-0.5 rounded bg-purple-500/25 border border-purple-500/50 text-purple-300">Đang ngủ</span>`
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
  const ids = ['blLogChart1', 'blLogChart2', 'blLogChart3'];
  const padL = 46, padR = 44;
  let touchHideTimer = null;
  const onMove = (e, c) => {
    if (touchHideTimer) { clearTimeout(touchHideTimer); touchHideTimer = null; }
    const rows = blLogActiveRows;
    if (!rows || rows.length < 2) return;
    const rect = c.getBoundingClientRect();
    if (!rect.width) return;
    const touch = e.touches && e.touches[0] ? e.touches[0] : null;
    const clientX = touch ? touch.clientX : e.clientX;
    const clientY = touch ? touch.clientY : e.clientY;
    const cx = ((clientX - rect.left) / rect.width) * c.width;
    const W = c.width - padL - padR;
    const rel = Math.max(0, Math.min(1, (cx - padL) / Math.max(1, W)));
    const idx = Math.round(rel * (rows.length - 1));
    if (idx !== blLogHoverIdx) {
      blLogHoverIdx = idx;
      blRenderChartsOnly();
    }
    blShowChartTooltip(rows[idx], clientX, clientY);
  };
  const onLeave = () => {
    if (touchHideTimer) { clearTimeout(touchHideTimer); touchHideTimer = null; }
    if (blLogHoverIdx !== -1) {
      blLogHoverIdx = -1;
      blRenderChartsOnly();
    }
    const tip = blEl('blChartTooltip');
    if (tip) tip.classList.add('hidden');
  };
  ids.forEach(id => {
    const c = blEl(id);
    if (!c || c.dataset.bound === '1') return;
    c.dataset.bound = '1';
    c.addEventListener('mousemove', e => onMove(e, c));
    c.addEventListener('mouseleave', onLeave);
    c.addEventListener('touchstart', e => onMove(e, c), { passive: true });
    c.addEventListener('touchmove', e => onMove(e, c), { passive: true });
    c.addEventListener('touchend', () => {
      if (touchHideTimer) clearTimeout(touchHideTimer);
      touchHideTimer = setTimeout(onLeave, 1600);
    }, { passive: true });
  });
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

function blRenderChartsOnly() {
  const rows = blLogActiveRows;
  const c1 = blEl('blLogChart1'), c2 = blEl('blLogChart2'), c3 = blEl('blLogChart3');
  if (!c1 || !c2 || !c3) return;
  const clearEmpty = (c, msg) => {
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.fillText(msg, 48, Math.round(c.height / 2));
  };
  if (!rows || rows.length < 2) {
    clearEmpty(c1, 'Chưa đủ dữ liệu (/logs/sleep.csv)');
    clearEmpty(c2, 'Chưa đủ dữ liệu CO₂');
    clearEmpty(c3, 'Chưa đủ dữ liệu Radar & Đèn');
    return;
  }

  const thr = blGetLogThresholds();
  const padL = 46, padR = 44, padT = 14, padB = 24;
  const n = rows.length;
  const xAt = (i, W) => padL + (i * W) / Math.max(1, n - 1);

  const drawFrameGrid = (ctx, c, mnL, mxL, fmtL, colL, mnR, mxR, fmtR, colR) => {
    const W = c.width - padL - padR, H = c.height - padT - padB;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(padL, padT, W, H);
    ctx.stroke();

    ctx.font = '10px monospace';
    for (let s = 0; s <= 4; s++) {
      const ratio = s / 4;
      const y = padT + H - ratio * H;
      if (s > 0 && s < 4) {
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = 'rgba(148,163,184,0.16)';
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke();
        ctx.restore();
      }
      if (fmtL) {
        const vL = mnL + ratio * (mxL - mnL);
        ctx.fillStyle = colL || '#94a3b8';
        ctx.textAlign = 'right';
        ctx.fillText(fmtL(vL), padL - 5, y + 3);
      }
      if (fmtR) {
        const vR = mnR + ratio * (mxR - mnR);
        ctx.fillStyle = colR || '#94a3b8';
        ctx.textAlign = 'left';
        ctx.fillText(fmtR(vR), padL + W + 5, y + 3);
      }
    }
    const tickCount = Math.min(6, Math.max(2, Math.floor(n / 6)));
    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    for (let t = 0; t < tickCount; t++) {
      const idx = Math.round((t * (n - 1)) / Math.max(1, tickCount - 1));
      const x = xAt(idx, W);
      ctx.textAlign = (t === 0) ? 'left' : (t === tickCount - 1 ? 'right' : 'center');
      ctx.fillText(blFormatShortTs(rows[idx].ts), x, c.height - 6);
    }
    ctx.textAlign = 'left';
    return { W, H };
  };

  const drawHLine = (ctx, W, H, val, mn, mx, col, label, alignRight) => {
    if (val < mn || val > mx) return;
    const y = padT + H - ((val - mn) / Math.max(1e-6, mx - mn)) * H;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = alignRight ? 'right' : 'left';
    ctx.fillText(label, alignRight ? (padL + W - 4) : (padL + 4), Math.max(padT + 10, y - 3));
    ctx.restore();
  };

  const drawSeries = (ctx, W, H, vals, mn, mx, col, dashed, fillCol) => {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = dashed ? 1.5 : 2;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    let started = false, firstX = 0, lastX = 0;
    const pts = [];
    vals.forEach((v, i) => {
      if (v === null || v === undefined || !isFinite(v)) {
        started = false;
        return;
      }
      const x = xAt(i, W);
      const y = padT + H - ((Math.max(mn, Math.min(mx, v)) - mn) / Math.max(1e-6, mx - mn)) * H;
      if (!started) {
        ctx.moveTo(x, y);
        firstX = x;
      } else {
        ctx.lineTo(x, y);
      }
      lastX = x;
      pts.push([x, y]);
      started = true;
    });
    ctx.stroke();
    if (fillCol && pts.length >= 2) {
      ctx.setLineDash([]);
      ctx.lineTo(lastX, padT + H);
      ctx.lineTo(firstX, padT + H);
      ctx.closePath();
      ctx.fillStyle = fillCol;
      ctx.fill();
    }
    ctx.restore();
  };

  const drawCrosshair = (ctx, c, W, H, markers) => {
    if (blLogHoverIdx < 0 || blLogHoverIdx >= n) return;
    const x = xAt(blLogHoverIdx, W);
    ctx.save();
    ctx.strokeStyle = 'rgba(226,232,240,0.65)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + H); ctx.stroke();
    ctx.setLineDash([]);
    markers.forEach(m => {
      if (m.v === null || m.v === undefined || !isFinite(m.v)) return;
      const y = padT + H - ((Math.max(m.mn, Math.min(m.mx, m.v)) - m.mn) / Math.max(1e-6, m.mx - m.mn)) * H;
      ctx.fillStyle = m.col;
      ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
    ctx.restore();
  };

  const drawLiveDot = (ctx, W, H, v, mn, mx, col) => {
    if (v === null || v === undefined || !isFinite(v)) return;
    const x = padL + W;
    const y = padT + H - ((Math.max(mn, Math.min(mx, v)) - mn) / Math.max(1e-6, mx - mn)) * H;
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  const ls = (typeof blLastStatus !== 'undefined' && blLastStatus) ? blLastStatus : null;
  const lrm = (ls && ls.room) ? ls.room : {};
  const liveT = (lrm.valid && lrm.hasTemp && isFinite(Number(lrm.temp))) ? Number(lrm.temp) : null;
  const liveH = (lrm.valid && Number(lrm.hum) > 0 && isFinite(Number(lrm.hum))) ? Number(lrm.hum) : null;
  const liveC = (lrm.valid && Number(lrm.co2) > 0) ? Number(lrm.co2) : null;
  const liveD = (ls && ls.radar && Number(ls.dist) > 0) ? Number(ls.dist) : null;
  const liveL = (ls && ls.lamp !== undefined) ? Math.round(Math.min(255, Math.max(0, Number(ls.lamp) || 0)) * 100 / 255) : null;
  const liveLux = (lrm.vemlOk && isFinite(Number(lrm.lux))) ? Number(lrm.lux) : null;

  // --- CHART 1: NHIỆT ĐỘ & ĐỘ ẨM (PHÒNG SHT45 VS NGOÀI TRỜI + MƯA) ---
  {
    const ctx = c1.getContext('2d');
    ctx.clearRect(0, 0, c1.width, c1.height);
    const tVals = [];
    if (blLogVisible.roomT) {
      rows.forEach(r => { if (r.roomT !== null) tVals.push(r.roomT); });
      if (liveT !== null) tVals.push(liveT);
    }
    if (blLogVisible.outT) rows.forEach(r => { if (r.outT !== null) tVals.push(r.outT); });
    if (blLogVisible.thresh && tVals.length) tVals.push(thr.fanTempOn, thr.fanTempOn - 1.0);
    const [tMin, tMax] = blCalcAutoRange(tVals.length ? tVals : [22, 34], 4, 0.12, 10, 46);

    const hVals = [];
    if (blLogVisible.roomH) {
      rows.forEach(r => { if (r.roomH !== null) hVals.push(r.roomH); });
      if (liveH !== null) hVals.push(liveH);
    }
    if (blLogVisible.outH) rows.forEach(r => { if (r.outH !== null) hVals.push(r.outH); });
    const [hMin, hMax] = blCalcAutoRange(hVals.length ? hVals : [30, 95], 16, 0.1, 0, 100);

    const W = c1.width - padL - padR, H = c1.height - padT - padB;
    if (blLogVisible.rain) {
      ctx.save();
      ctx.beginPath(); ctx.rect(padL, padT, W, H); ctx.clip();
      const bw = Math.max(2, W / n);
      rows.forEach((rw, i) => {
        if (rw.rain > 0) {
          const rh = (Math.min(100, rw.rain) / 100) * H * 0.45;
          ctx.fillStyle = rw.rain >= 70 ? 'rgba(59,130,246,0.30)' : 'rgba(59,130,246,0.16)';
          ctx.fillRect(xAt(i, W), padT + H - rh, bw, rh);
        }
      });
      ctx.restore();
    }
    drawFrameGrid(ctx, c1, tMin, tMax, v => v.toFixed(1) + '°', '#facc15', hMin, hMax, v => Math.round(v) + '%', '#38bdf8');
    if (blLogVisible.thresh) {
      drawHLine(ctx, W, H, thr.fanTempOn, tMin, tMax, 'rgba(244,63,94,0.75)', `Bật Quạt ${thr.fanTempOn.toFixed(1)}°`, false);
      drawHLine(ctx, W, H, thr.fanTempOn - 1.0, tMin, tMax, 'rgba(56,189,248,0.45)', `Tắt ${(thr.fanTempOn - 1.0).toFixed(1)}°`, true);
    }
    if (blLogVisible.outH) drawSeries(ctx, W, H, rows.map(r => r.outH), hMin, hMax, '#94a3b8', true);
    if (blLogVisible.roomH) {
      drawSeries(ctx, W, H, rows.map(r => r.roomH), hMin, hMax, '#38bdf8', false);
      drawLiveDot(ctx, W, H, liveH, hMin, hMax, '#38bdf8');
    }
    if (blLogVisible.outT) drawSeries(ctx, W, H, rows.map(r => r.outT), tMin, tMax, '#fb923c', true);
    if (blLogVisible.roomT) {
      drawSeries(ctx, W, H, rows.map(r => r.roomT), tMin, tMax, '#facc15', false);
      drawLiveDot(ctx, W, H, liveT, tMin, tMax, '#facc15');
    }

    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, c1, W, H, [
        blLogVisible.roomT ? { v: hr.roomT, mn: tMin, mx: tMax, col: '#facc15' } : {},
        blLogVisible.outT ? { v: hr.outT, mn: tMin, mx: tMax, col: '#fb923c' } : {},
        blLogVisible.roomH ? { v: hr.roomH, mn: hMin, mx: hMax, col: '#38bdf8' } : {},
        blLogVisible.outH ? { v: hr.outH, mn: hMin, mx: hMax, col: '#94a3b8' } : {}
      ]);
    }
  }

  // --- CHART 2: CO2 PHÒNG (SCD40) & QUẠT SENKO ---
  {
    const ctx = c2.getContext('2d');
    ctx.clearRect(0, 0, c2.width, c2.height);
    const W = c2.width - padL - padR, H = c2.height - padT - padB;
    const co2Vals = rows.filter(r => r.co2 > 0).map(r => r.co2);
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
    drawBand(800, 1200, 'rgba(245,158,11,0.07)');
    drawBand(1200, 5000, 'rgba(244,63,94,0.09)');

    // Thanh trạng thái Quạt chạy dọc đáy
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, W, H); ctx.clip();
    const bw = Math.max(2, W / n);
    rows.forEach((rw, i) => {
      if (rw.fan) {
        ctx.fillStyle = 'rgba(34,211,238,0.85)';
        ctx.fillRect(xAt(i, W), padT + H - 6, bw, 5);
      }
    });
    ctx.restore();

    drawFrameGrid(ctx, c2, cMin, cMax, v => String(Math.round(v)), '#c084fc', null, null, null, null);
    if (blLogVisible.thresh) {
      drawHLine(ctx, W, H, thr.fanCo2On, cMin, cMax, 'rgba(245,158,11,0.8)', `Bật Quạt ${thr.fanCo2On} ppm`, false);
      drawHLine(ctx, W, H, 1200, cMin, cMax, 'rgba(244,63,94,0.75)', 'Cảnh báo 1200 ppm', true);
    }
    if (co2Vals.length) {
      const grad = ctx.createLinearGradient(0, padT, 0, padT + H);
      grad.addColorStop(0, 'rgba(192,132,252,0.28)');
      grad.addColorStop(1, 'rgba(192,132,252,0.02)');
      drawSeries(ctx, W, H, rows.map(r => r.co2 > 0 ? r.co2 : null), cMin, cMax, '#c084fc', false, grad);
      drawLiveDot(ctx, W, H, liveC, cMin, cMax, '#c084fc');
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.fillText('Chưa có mẫu CO₂ SCD40 trong khung thời gian này', padL + 12, padT + H / 2);
    }
    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, c2, W, H, [
        { v: hr.co2 > 0 ? hr.co2 : null, mn: cMin, mx: cMax, col: '#c084fc' }
      ]);
    }
  }

  // --- CHART 3: RADAR HIỆN DIỆN (NẰM YÊN / DI CHUYỂN / CM) & ĐỘ SÁNG ĐÈN (%) ---
  {
    const ctx = c3.getContext('2d');
    ctx.clearRect(0, 0, c3.width, c3.height);
    const W = c3.width - padL - padR, H = c3.height - padT - padB;
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, W, H); ctx.clip();
    const bw = Math.max(2, W / n);
    rows.forEach((rw, i) => {
      const x = xAt(i, W);
      if (rw.sleepState === 2 || rw.sleepState === 3) {
        ctx.fillStyle = 'rgba(168,85,247,0.28)';
        ctx.fillRect(x, padT, bw, H);
      } else if (rw.sleepState === 1) {
        ctx.fillStyle = 'rgba(99,102,241,0.16)';
        ctx.fillRect(x, padT, bw, H);
      } else if (rw.isStatic) {
        ctx.fillStyle = 'rgba(99,102,241,0.18)';
        ctx.fillRect(x, padT, bw, H);
      } else if (rw.occ) {
        ctx.fillStyle = 'rgba(34,197,94,0.16)';
        ctx.fillRect(x, padT, bw, H);
      }
    });
    ctx.restore();

    const dVals = rows.filter(r => r.occ && r.rDist > 0).map(r => r.rDist);
    if (liveD !== null) dVals.push(liveD);
    dVals.push(thr.maxDist);
    if (thr.sleepMaxDist > 0) dVals.push(thr.sleepMaxDist);
    const [dMin, dMax] = blCalcAutoRange(dVals, 100, 0.1, 0, 600);

    drawFrameGrid(ctx, c3, dMin, dMax, v => Math.round(v) + 'cm', '#22d3ee', 0, 100, v => Math.round(v) + '%', '#f59e0b');
    if (blLogVisible.thresh && blLogVisible.dist) {
      drawHLine(ctx, W, H, thr.maxDist, dMin, dMax, 'rgba(34,211,238,0.5)', `Ngưỡng Radar ${thr.maxDist}cm`, false);
      if (thr.sleepMaxDist > 0) drawHLine(ctx, W, H, thr.sleepMaxDist, dMin, dMax, 'rgba(168,85,247,0.65)', `Giường <=${thr.sleepMaxDist}cm`, true);
      if (thr.sleepMinDist > 0) drawHLine(ctx, W, H, thr.sleepMinDist, dMin, dMax, 'rgba(168,85,247,0.45)', `Giường >=${thr.sleepMinDist}cm`, true);
    }
    if (blLogVisible.lamp) {
      drawSeries(ctx, W, H, rows.map(r => r.lampPct), 0, 100, '#f59e0b', false, 'rgba(245,158,11,0.12)');
      drawLiveDot(ctx, W, H, liveL, 0, 100, '#f59e0b');
    }
    if (blLogVisible.moveEng) {
      drawSeries(ctx, W, H, rows.map(r => r.moveEng), 0, 100, '#fb7185', true);
    }
    let luxNormMax = 100;
    const hasLuxLog = rows.some(r => r.lux !== null);
    if (blLogVisible.lux && (hasLuxLog || liveLux !== null)) {
      let mxLux = liveLux !== null ? liveLux : 0;
      rows.forEach(r => { if (r.lux !== null && r.lux > mxLux) mxLux = r.lux; });
      luxNormMax = Math.max(100, mxLux);
      const luxPctVals = rows.map(r => r.lux !== null ? (Math.log1p(Math.max(0, r.lux)) / Math.log1p(luxNormMax)) * 100 : null);
      drawSeries(ctx, W, H, luxPctVals, 0, 100, '#fde047', false);
      if (liveLux !== null) {
        drawLiveDot(ctx, W, H, (Math.log1p(Math.max(0, liveLux)) / Math.log1p(luxNormMax)) * 100, 0, 100, '#fde047');
      }
    }
    if (blLogVisible.dist) {
      drawSeries(ctx, W, H, rows.map(r => (r.occ && r.rDist > 0) ? r.rDist : null), dMin, dMax, '#22d3ee', false);
      drawLiveDot(ctx, W, H, liveD, dMin, dMax, '#22d3ee');
    }
    if (blLogHoverIdx >= 0 && blLogHoverIdx < n) {
      const hr = rows[blLogHoverIdx];
      drawCrosshair(ctx, c3, W, H, [
        blLogVisible.dist ? { v: (hr.occ && hr.rDist > 0) ? hr.rDist : null, mn: dMin, mx: dMax, col: '#22d3ee' } : {},
        blLogVisible.lamp ? { v: hr.lampPct, mn: 0, mx: 100, col: '#f59e0b' } : {},
        (blLogVisible.lux && hr.lux !== null) ? { v: (Math.log1p(Math.max(0, hr.lux)) / Math.log1p(luxNormMax)) * 100, mn: 0, mx: 100, col: '#fde047' } : {},
        blLogVisible.moveEng ? { v: hr.moveEng, mn: 0, mx: 100, col: '#fb7185' } : {}
      ]);
    }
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
  const spanEl = blEl('blLogSpan');
  const rawVal = spanEl ? spanEl.value : '1440';
  const span = rawVal === '0' ? 0 : (parseInt(rawVal, 10) || 1440);
  const rows = blFilterRowsBySpan(blCachedLogs, span);
  blLogActiveRows = rows;
  if (blLogHoverIdx >= rows.length) blLogHoverIdx = -1;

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
    infoEl.textContent = `Hiển thị ${rows.length} mẫu (${rows[0].ts} → ${rows[rows.length - 1].ts}) · Rê/chạm vào biểu đồ để soi đồng bộ${isFb ? ' · Cloud tối đa ~1 ngày' : ''}`;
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
    const r = await blFetchWithTimeout(blGetFirebaseBase() + '/logs.json', { cache: 'no-store' }, 6000);
    const d = await r.json();
    txt = (d && d.csv) ? String(d.csv) : '';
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
    await blPostForm('logs/clear', { scope: 'raw' });
    blCachedLogs = [];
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
