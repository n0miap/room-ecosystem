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
        if (blSubTab === 4 && blCachedLogs.length) blDrawLogs();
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
        if (blSubTab === 4 && blCachedLogs.length) blDrawLogs();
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
        if (blSubTab === 4 && blCachedLogs.length) blDrawLogs();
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

async function blLoadIrList() {
  try {
    const mode = getBedlightTransportMode();
    const r = (mode === 'firebase')
      ? await blFetchWithTimeout(blGetFirebaseBase() + '/ir.json', { cache: 'no-store' }, 6000)
      : await blFetch('ir/list');
    const d = await r.json();
    if (!d) return;
    const st = blEl('blIrStatusMsg');
    if (d.learnIdx >= 0) {
      st.textContent = `>>> ĐANG CHỜ BẤM REMOTE CHO PHÍM #${d.learnIdx + 1} <<<`;
      st.className = 'text-xs text-amber-400 font-semibold mb-2';
    } else if (d.unsaved) {
      st.textContent = '* CÓ THAY ĐỔI CHƯA LƯU FLASH! Nhớ bấm [Lưu 30 phím vào Flash].';
      st.className = 'text-xs text-amber-400 mb-2';
    } else {
      st.textContent = 'Sẵn sàng. Bấm [Học] hoặc sửa mã HEX rồi bấm [Lưu 30 phím vào Flash].';
      st.className = 'text-xs text-slate-400 mb-2';
    }
    blEl('blIrList').innerHTML = (d.keys || []).map(k => {
      const idx = Number(k.index);
      return `<div class="grid grid-cols-1 sm:grid-cols-[180px_115px_auto_auto_auto] items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs">
        <b class="text-slate-100 truncate">${blEscHtml(k.label)}</b>
        <input id="blIrh${idx}" type="text" value="${blEscHtml(k.codeHex)}" onchange="blIrSet(${idx}, this.value)" class="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono">
        <div class="flex gap-1.5">
          <button onclick="blIrOp('learn', ${idx})" class="px-2.5 py-1 rounded ${d.learnIdx === idx ? 'bg-amber-700 border-amber-500' : 'bg-cyan-700 border-cyan-500'} border text-white">${d.learnIdx === idx ? 'Hủy học' : 'Học'}</button>
          <button onclick="blIrOp('test', ${idx})" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200">Thử</button>
          <button onclick="blIrOp('clear', ${idx})" class="px-2.5 py-1 rounded bg-rose-800 hover:bg-rose-700 border border-rose-500 text-white">Xóa</button>
        </div>
      </div>`;
    }).join('');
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
    const rawPrefix = (mode === 'direct') ? '/api/' : '/api/bedlight/';
    el.innerHTML = d.files.map(f => {
      const safeName = encodeURIComponent(f.name);
      const escName = blEscHtml(f.name);
      const thumbHtml = (mode === 'firebase')
        ? `<div class="w-full h-24 bg-slate-900 rounded-lg flex flex-col items-center justify-center text-cyan-400 border border-slate-800"><span class="text-xs font-mono font-bold">GIF</span><span class="text-[10px] text-slate-500 mt-1">Xem trước ở Wi-Fi nhà</span></div>`
        : `<img src="${base}${rawPrefix}gifs/raw?name=${safeName}" loading="lazy" alt="${escName}" class="w-full h-24 object-contain bg-black rounded-lg">`;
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
  const prefix = (mode === 'direct') ? '/api/' : '/api/bedlight/';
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
      xhr.open('POST', base + prefix + 'gifs/upload');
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

  cards.innerHTML = `
    <div class="bg-slate-950/75 border ${bCrash ? 'border-rose-500/60' : 'border-slate-800'} rounded-xl p-3 flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2">
        <div class="font-bold text-cyan-300">1. ESP32-S3 BEDLIGHT</div>
        <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border ${bCrash ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'}">
          ${blEscHtml(bed.resetReason || '--')} · Boot #${Number(bed.bootCount || 0)}
        </span>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Uptime: <b class="text-white">${blFmtUptime(bed.uptimeSec || 0)}</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Heap: <b class="text-white">${Number(bed.freeHeapKb || 0)}/${Number(bed.minFreeHeapKb || 0)} KB</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Nhiệt: <b class="text-white">${Number(bed.chipTemp || 0).toFixed(1)}°C</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Wi-Fi: <b class="text-white">${Number(bed.rssi || 0)} dBm</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Rớt Wi-Fi / FB: <b class="${(bed.wifiDrops || bed.fbFails) ? 'text-amber-300' : 'text-white'}">${Number(bed.wifiDrops || 0)} / ${Number(bed.fbFails || 0)}</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Lỗi ESP-NOW / SD: <b class="text-white">${Number(bed.espNowFails || 0)} · ${bed.sdMounted ? 'SD OK' : 'NO SD'}</b></div>
      </div>
    </div>

    <div class="bg-slate-950/75 border ${!fft.online ? 'border-amber-500/50' : (fCrash ? 'border-rose-500/60' : 'border-slate-800')} rounded-xl p-3 flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2">
        <div class="font-bold text-amber-300">2. ESP32-S3 LED MATRIX FFT</div>
        <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border ${!fft.online ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : (fCrash ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300')}">
          ${fft.online ? `${blEscHtml(fft.resetReason || '--')} · Boot #${Number(fft.bootCount || 0)}` : 'MẤT KẾT NỐI'}
        </span>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Uptime: <b class="text-white">${blFmtUptime(fft.uptimeSec || 0)}</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Heap: <b class="text-white">${Number(fft.freeHeapKb || 0)}/${Number(fft.minFreeHeapKb || 0)} KB</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Nhiệt: <b class="text-white">${Number(fft.chipTemp || 0).toFixed(1)}°C</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Rớt Wi-Fi / NOW: <b class="${(fft.wifiDrops || fft.espNowFails) ? 'text-amber-300' : 'text-white'}">${Number(fft.wifiDrops || 0)} / ${Number(fft.espNowFails || 0)}</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">PAJ7620 / I2C Rec: <b class="text-white">${fft.pajOk ? 'OK' : 'ERR'} · ${Number(fft.i2cRecoveries || 0)}</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5">Max Frame / Br: <b class="text-white">${Number(fft.maxFrameMs || 0)}ms · ${Number(fft.hwBrightness || 0)}</b></div>
        <div class="bg-slate-900 border border-slate-800 rounded p-1.5 col-span-2 sm:col-span-3">Cảm biến I2C: <b class="text-cyan-300">SHT45:${fft.shtOk ? 'OK' : '--'} · SCD40:${fft.scdOk ? 'OK' : '--'} · DS3231:${fft.rtcValid ? 'OK' : (fft.rtcOk ? '0' : '--')}</b></div>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded p-2">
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
    if (getBedlightTransportMode() === 'gateway') {
      try {
        const res = await fetch(getBedlightApiBase() + '/api/bedlight/config');
        if (res.ok) {
          const cfg = await res.json();
          if (cfg.bedlightHost) {
            inp.value = cfg.bedlightHost;
            localStorage.setItem('ee_bedlight_host', cfg.bedlightHost);
          }
        }
      } catch (e) {}
    }
  }
  loadTunnelConfigSetting();
}

async function loadTunnelConfigSetting() {
  const urlIn = blEl('tunnelFixedUrlInput');
  const tokIn = blEl('tunnelCfTokenInput');
  const badge = blEl('tunnelModeBadge');
  const st = blEl('tunnelConfigStatus');
  if (!urlIn || !tokIn) return;
  if (getBedlightTransportMode() !== 'gateway') return;
  try {
    const res = await fetch(getBedlightApiBase() + '/api/tunnel/config');
    if (!res.ok) return;
    const d = await res.json();
    urlIn.value = d.fixedUrl || '';
    tokIn.value = '';
    tokIn.placeholder = d.hasToken
      ? `Đã lưu Token (${d.tokenMasked}) — để trống nếu giữ nguyên`
      : 'Dán Cloudflare Tunnel Token (eyJh...) — để trống nếu dùng Quick Tunnel';
    if (badge) {
      badge.textContent = d.mode === 'named' ? 'Named Token' : (d.mode === 'fixed' ? 'Fixed URL' : 'Quick Tunnel');
      badge.className = d.mode === 'named'
        ? 'text-[10px] text-emerald-300 bg-emerald-500/20 px-1.5 py-0.5 rounded font-mono'
        : 'text-[10px] text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded font-mono';
    }
    if (st && d.currentTunnelUrl) {
      st.textContent = `HTTPS hiện tại: ${d.currentTunnelUrl}`;
      st.className = 'text-[11px] text-center text-slate-400 font-medium';
    }
  } catch (e) {}
}

async function saveTunnelConfigSetting() {
  const urlIn = blEl('tunnelFixedUrlInput');
  const tokIn = blEl('tunnelCfTokenInput');
  const st = blEl('tunnelConfigStatus');
  if (!urlIn || !tokIn) return;
  const fixedUrl = urlIn.value.trim();
  const cloudflareToken = tokIn.value.trim();
  const payload = { fixedUrl };
  if (cloudflareToken) payload.cloudflareToken = cloudflareToken;

  if (st) {
    st.textContent = 'Đang lưu và khởi động lại Cloudflare Tunnel...';
    st.className = 'text-[11px] text-center text-sky-400 font-medium';
  }
  try {
    const res = await fetch(getBedlightApiBase() + '/api/tunnel/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const d = await res.json();
    if (res.ok && d.ok) {
      tokIn.value = '';
      if (st) {
        st.textContent = `✓ Đã chuyển sang chế độ ${d.mode}. Tunnel đang chạy!`;
        st.className = 'text-[11px] text-center text-emerald-400 font-medium';
      }
      setTimeout(loadTunnelConfigSetting, 1500);
    } else if (st) {
      st.textContent = d.message || 'Lỗi lưu cấu hình Tunnel!';
      st.className = 'text-[11px] text-center text-rose-400 font-medium';
    }
  } catch (e) {
    if (st) {
      st.textContent = 'Không kết nối được tới Gateway Laptop.';
      st.className = 'text-[11px] text-center text-rose-400 font-medium';
    }
  }
}

async function resetTunnelToQuickMode() {
  const st = blEl('tunnelConfigStatus');
  if (!confirm('Xóa Fixed URL / Token và quay về Cloudflare Quick Tunnel tự động?')) return;
  try {
    const res = await fetch(getBedlightApiBase() + '/api/tunnel/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fixedUrl: '', clearToken: true })
    });
    const d = await res.json();
    if (res.ok && d.ok) {
      if (blEl('tunnelFixedUrlInput')) blEl('tunnelFixedUrlInput').value = '';
      if (blEl('tunnelCfTokenInput')) blEl('tunnelCfTokenInput').value = '';
      if (st) {
        st.textContent = '✓ Đang khởi động lại Quick Tunnel (~4 giây)...';
        st.className = 'text-[11px] text-center text-amber-300 font-medium';
      }
      setTimeout(loadTunnelConfigSetting, 4000);
    }
  } catch (e) {}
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
  if (mode === 'direct') {
    const fftHost = (localStorage.getItem('ee_fft_host') || 'esp32-led-dashboard.local').trim();
    if (sel) {
      sel.disabled = false;
      sel.options[0].textContent = `Smart Bedlight (${window.location.hostname} - Direct Web OTA)`;
      sel.options[1].textContent = `LED Matrix FFT 32x16 (${fftHost} - Direct Web OTA)`;
    }
    if (hint) hint.textContent = 'Update.h Direct ESP32 (Không cần PC)';
    return;
  }
  if (mode === 'firebase') {
    if (sel) sel.disabled = true;
    if (hint) hint.textContent = 'Chỉ dùng ở Wi-Fi nhà';
    if (st) st.textContent = `Để nạp Firmware OTA, mở trực tiếp http://${getBedlightFallbackHost()} khi đang ở Wi-Fi nhà.`;
    return;
  }
  if (sel) sel.disabled = false;
  try {
    const r = await blFetchWithTimeout(getBedlightApiBase() + '/api/ota/targets', {}, 4000);
    if (!r.ok) return;
    const d = await r.json();
    if (sel && d.targets) {
      sel.options[0].textContent = `Smart Bedlight (${d.targets.bedlight || '192.168.100.205'})`;
      sel.options[1].textContent = `LED Matrix FFT 32x16 (${d.targets.fft || '192.168.100.145'})`;
    }
    if (hint) hint.textContent = d.espotaReady ? 'espota.py sẵn sàng (Port 3232)' : 'Thiếu espota.py trên PC';
  } catch (e) {}
}

async function blStartOtaUpload() {
  const mode = getBedlightTransportMode();
  if (mode === 'firebase') {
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
  if (mode === 'gateway') {
    fd.append('target', target);
    if (target === 'custom') fd.append('ip', customIp);
  }

  if (btn) btn.disabled = true;
  if (st) {
    st.textContent = `Đang nạp OTA tới ${label}... Vui lòng không tắt nguồn ESP32!`;
    st.className = 'text-xs text-amber-300 font-semibold';
  }
  if (logEl) { logEl.classList.add('hidden'); logEl.textContent = ''; }

  try {
    let d = {};
    let ok = false;
    if (mode === 'direct') {
      const fftHost = (localStorage.getItem('ee_fft_host') || 'esp32-led-dashboard.local').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      const otaUrl = (target === 'fft')
        ? `http://${fftHost}/api/ota/firmware`
        : (target === 'custom'
            ? `${customIp.startsWith('http') ? customIp.replace(/\/+$/, '') : 'http://' + customIp}/api/ota/firmware`
            : `${window.location.origin}/api/ota/firmware`);
      d = await new Promise((resolve, reject) => {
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
      ok = Boolean(d && d.ok);
    } else {
      const res = await blFetchWithTimeout(getBedlightApiBase() + '/api/ota/upload', { method: 'POST', body: fd }, 125000);
      d = await res.json();
      ok = res.ok && d.ok;
    }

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
  if (getBedlightTransportMode() !== 'gateway') {
    if (st) {
      st.textContent = '✓ Đã lưu địa chỉ & Device Token Bedlight.';
      st.className = 'text-[11px] text-center text-emerald-400 font-medium';
    }
    return;
  }
  if (st) {
    st.textContent = 'Đang lưu cấu hình Bedlight lên Gateway...';
    st.className = 'text-[11px] text-center text-sky-400 font-medium';
  }
  try {
    const res = await fetch(getBedlightApiBase() + '/api/bedlight/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bedlightHost: val })
    });
    const d = await res.json();
    if (res.ok && d.ok) {
      testBedlightGatewayConnection();
    } else if (st) {
      st.textContent = 'Lỗi lưu IP Bedlight lên Gateway.';
      st.className = 'text-[11px] text-center text-rose-400 font-medium';
    }
  } catch (e) {
    if (st) {
      st.textContent = 'Đã lưu ở trình duyệt (Chưa nối được tới Gateway Laptop).';
      st.className = 'text-[11px] text-center text-amber-400 font-medium';
    }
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
      ? '✓ Kết nối ESP32 Bedlight thành công qua Gateway!'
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
      if (!document.hidden && blCurrentApp === 'bedlight' && blSubTab === 4) {
        blLoadLogs();
      }
      if (!document.hidden && blCurrentApp === 'bedlight' && blSubTab === 6) {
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
