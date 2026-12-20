// =========================================================================
// MODULE: SMART BEDLIGHT — HOME, PHONE GPS & FAVORITES WEATHER
// =========================================================================

function blWeatherCodeText(c) {
  const code = Number(c || 0);
  if (code === 0) return 'Nắng';
  if (code <= 3) return 'Có mây';
  if (code <= 48) return 'Sương mù';
  if (code <= 57) return 'Mưa nhẹ';
  if (code <= 67) return 'Có mưa';
  if (code <= 77) return 'Tuyết';
  if (code <= 82) return 'Mưa rào';
  return 'Giông';
}

function blWeatherIconMeta(c) {
  const code = Number(c || 0);
  if (code === 0) return { icon: 'sun', color: 'text-amber-300' };
  if (code <= 3) return { icon: 'cloud-sun', color: 'text-amber-200' };
  if (code <= 48) return { icon: 'cloud-fog', color: 'text-slate-300' };
  if (code <= 57) return { icon: 'cloud-drizzle', color: 'text-sky-300' };
  if (code <= 67) return { icon: 'cloud-rain', color: 'text-sky-400' };
  if (code <= 77) return { icon: 'snowflake', color: 'text-cyan-200' };
  if (code <= 82) return { icon: 'cloud-rain', color: 'text-blue-400' };
  return { icon: 'cloud-lightning', color: 'text-yellow-300' };
}

function blCalcRainAlertPct(w) {
  if (!w || !w.valid) return 0;
  let maxP = Math.max(0, Math.min(100, Number(w.rainProb || 0)));
  (w.next1h || []).forEach((q) => {
    const p = Math.max(0, Math.min(100, Number(q.rain || 0)));
    if (p > maxP) maxP = p;
  });
  (w.hourly || []).slice(0, 3).forEach((h) => {
    const p = Math.max(0, Math.min(100, Number(h.rain || 0)));
    if (p > maxP) maxP = p;
  });
  return maxP >= 70 ? Math.round(maxP) : 0;
}

function blDistanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function blFormatDistFromHome(lat, lon) {
  const hLat = parseFloat(blHomeLoc.lat);
  const hLon = parseFloat(blHomeLoc.lon);
  if (!Number.isFinite(hLat) || !Number.isFinite(hLon)) return '';
  const km = blDistanceKm(lat, lon, hLat, hLon);
  if (km < 0.25) return `Đang ở gần nhà (~${Math.round(km * 1000)} m)`;
  if (km < 1) return `Cách nhà ${Math.round(km * 1000)} m`;
  return `Cách nhà ${km.toFixed(1)} km`;
}

let blOpenMeteoBlockedUntilMs = 0;

function blMetSymbolToWmo(sym) {
  const s = String(sym || '');
  if (s.includes('thunder')) return 95;
  if (s.includes('heavyrain')) return 65;
  if (s.includes('rain') || s.includes('sleet')) return 61;
  if (s.includes('drizzle')) return 51;
  if (s.includes('fog')) return 45;
  if (s.includes('cloudy')) return 3;
  if (s.includes('fair') || s.includes('partly')) return 1;
  if (s.includes('clearsky')) return 0;
  return 3;
}

function blMetRainProb(mm, sym) {
  if (mm >= 2.0) return 90;
  if (mm >= 0.8) return 75;
  if (mm >= 0.3) return 55;
  if (mm >= 0.1) return 35;
  const s = String(sym || '');
  if (s.includes('thunder')) return 80;
  if (s.includes('rain') || s.includes('sleet')) return 60;
  return 0;
}

async function blFetchMetNorwayWeather(lat, lon) {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${Number(lat).toFixed(4)}&lon=${Number(lon).toFixed(4)}`;
  const res = await blFetchWithTimeout(url, { cache: 'no-store' }, 8000);
  if (!res.ok) throw new Error(`MET Norway HTTP ${res.status}`);
  const j = await res.json();
  const ts = j?.properties?.timeseries || [];
  if (!ts.length) throw new Error('MET Norway empty');

  const f0 = ts[0];
  const i0 = f0?.data?.instant?.details || {};
  const n1 = f0?.data?.next_1_hours;
  const n6 = f0?.data?.next_6_hours;
  const sym0 = n1?.summary?.symbol_code || n6?.summary?.symbol_code || '';
  const pr0 = Number(n1?.details?.precipitation_amount ?? n6?.details?.precipitation_amount ?? 0);

  const hourly = [];
  const pickIdx = [0, 1, 3, 6, 9, 12];
  pickIdx.forEach((idx) => {
    if (idx >= ts.length) return;
    const e = ts[idx];
    const dt = new Date(e.time);
    const e1 = e?.data?.next_1_hours;
    const e6 = e?.data?.next_6_hours;
    const sym = e1?.summary?.symbol_code || e6?.summary?.symbol_code || '';
    const pr = Number(e1?.details?.precipitation_amount ?? e6?.details?.precipitation_amount ?? 0);
    hourly.push({
      hour: dt.getHours(),
      offsetH: idx,
      temp: Math.round(Number(e?.data?.instant?.details?.air_temperature ?? 0)),
      rain: blMetRainProb(pr, sym),
      code: blMetSymbolToWmo(sym)
    });
  });

  const next1h = [];
  if (ts.length >= 2) {
    const e1 = ts[1];
    const dt1 = new Date(e1.time);
    const s1 = e1?.data?.next_1_hours || f0?.data?.next_1_hours;
    const sym1 = s1?.summary?.symbol_code || sym0;
    const pr1 = Number(s1?.details?.precipitation_amount ?? pr0 ?? 0);
    next1h.push({
      offsetMin: 60,
      time: `${String(dt1.getHours()).padStart(2, '0')}:00`,
      temp: Math.round(Number(e1?.data?.instant?.details?.air_temperature ?? i0.air_temperature ?? 0)),
      rain: blMetRainProb(pr1, sym1),
      rainMm: pr1,
      code: blMetSymbolToWmo(sym1),
      isHourlyFallback: true
    });
  }

  const dMap = new Map();
  ts.forEach((e) => {
    const dt = new Date(e.time);
    const k = `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`;
    if (!dMap.has(k)) {
      if (dMap.size >= 7) return;
      dMap.set(k, {
        month: dt.getMonth() + 1,
        day: dt.getDate(),
        dow: dt.getDay(),
        min: 999,
        max: -999,
        rain: 0,
        code: 0,
        hasDay: false
      });
    }
    const o = dMap.get(k);
    const t = Number(e?.data?.instant?.details?.air_temperature ?? 0);
    const hr = dt.getHours();
    if (t < o.min) o.min = t;
    if (t > o.max) o.max = t;
    const e6 = e?.data?.next_6_hours;
    const e1 = e?.data?.next_1_hours;
    const sym = e6?.summary?.symbol_code || e1?.summary?.symbol_code || '';
    const pr = Number(e6?.details?.precipitation_amount ?? e1?.details?.precipitation_amount ?? 0);
    const rp = blMetRainProb(pr, sym);
    const wmo = blMetSymbolToWmo(sym);
    if (rp > o.rain) o.rain = rp;
    if (!o.hasDay || (hr >= 10 && hr <= 16) || wmo > o.code) {
      if (hr >= 10 && hr <= 16) o.hasDay = true;
      if (wmo >= o.code || (hr >= 10 && hr <= 16)) o.code = wmo;
    }
  });

  const daily = Array.from(dMap.values()).map((o) => ({
    month: o.month,
    day: o.day,
    dow: o.dow,
    min: Math.round(o.min < 900 ? o.min : 0),
    max: Math.round(o.max > -900 ? o.max : 0),
    rain: o.rain,
    code: o.code
  }));

  return {
    valid: true,
    temp: Number(i0.air_temperature ?? 0),
    hum: Math.round(Number(i0.relative_humidity ?? 0)),
    feelsLike: null,
    windKmh: i0.wind_speed !== undefined ? Number(i0.wind_speed) * 3.6 : null,
    rainProb: blMetRainProb(pr0, sym0),
    rainMm: pr0,
    weatherCode: blMetSymbolToWmo(sym0),
    lat: String(lat),
    lon: String(lon),
    next1h,
    hourly,
    daily
  };
}

let blHomeNext1hCache = null;

async function blFetchOpenMeteoWeather(lat, lon) {
  if (Date.now() >= blOpenMeteoBlockedUntilMs) {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,rain,weather_code,wind_speed_10m&minutely_15=temperature_2m,precipitation,precipitation_probability,weather_code&forecast_minutely_15=5&hourly=temperature_2m,precipitation_probability,weather_code&forecast_hours=16&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=auto`;
      const res = await blFetchWithTimeout(url, { cache: 'no-store' }, 8000);
      if (res.status === 429) {
        const ra = parseInt(res.headers.get('Retry-After') || '1800', 10);
        blOpenMeteoBlockedUntilMs = Date.now() + Math.max(900, Math.min(21600, Number.isFinite(ra) ? ra : 1800)) * 1000;
        throw new Error('Open-Meteo HTTP 429');
      }
      if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
      const j = await res.json();
      const h = j.hourly || {};
      const m15 = j.minutely_15 || {};
      const d = j.daily || {};
      const c = j.current || {};

      const next1h = [];
      const mTimes = Array.isArray(m15.time) ? m15.time : [];
      if (mTimes.length) {
        const mIdxs = mTimes.length >= 5 ? [1, 2, 3, 4] : mTimes.map((_, k) => k).slice(0, 4);
        mIdxs.forEach((idx, k) => {
          const ts = mTimes[idx];
          if (!ts) return;
          next1h.push({
            offsetMin: (k + 1) * 15,
            time: String(ts).slice(11, 16) || `+${(k + 1) * 15}p`,
            temp: Math.round(Number(m15.temperature_2m?.[idx] ?? c.temperature_2m ?? 0)),
            rain: Math.max(0, Math.min(100, Math.round(Number(m15.precipitation_probability?.[idx] ?? 0)))),
            rainMm: Number(m15.precipitation?.[idx] ?? 0),
            code: Number(m15.weather_code?.[idx] ?? c.weather_code ?? 0)
          });
        });
      }

      const hourly = [];
      const pickIdx = [0, 1, 3, 6, 9, 12];
      pickIdx.forEach((idx) => {
        if (h.time && h.time[idx]) {
          hourly.push({
            hour: parseInt(String(h.time[idx]).slice(11, 13), 10) || 0,
            offsetH: idx,
            temp: Math.round(Number(h.temperature_2m?.[idx] ?? 0)),
            rain: Math.max(0, Math.min(100, Math.round(Number(h.precipitation_probability?.[idx] ?? 0)))),
            code: Number(h.weather_code?.[idx] ?? 0)
          });
        }
      });

      const daily = (d.time || []).slice(0, 7).map((ds, i) => {
        const parts = String(ds).split('-').map(Number);
        const dt = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
        return {
          month: parts[1] || 1,
          day: parts[2] || 1,
          dow: dt.getDay(),
          min: Math.round(Number(d.temperature_2m_min?.[i] ?? 0)),
          max: Math.round(Number(d.temperature_2m_max?.[i] ?? 0)),
          rain: Math.max(0, Math.min(100, Math.round(Number(d.precipitation_probability_max?.[i] ?? 0)))),
          code: Number(d.weather_code?.[i] ?? 0)
        };
      });

      return {
        valid: true,
        temp: Number(c.temperature_2m ?? 0),
        hum: Math.round(Number(c.relative_humidity_2m ?? 0)),
        feelsLike: c.apparent_temperature !== undefined ? Number(c.apparent_temperature) : null,
        windKmh: c.wind_speed_10m !== undefined ? Number(c.wind_speed_10m) : null,
        rainProb: hourly[0]?.rain ?? 0,
        rainMm: Number(c.rain ?? 0),
        weatherCode: Number(c.weather_code ?? 0),
        lat: String(lat),
        lon: String(lon),
        next1h,
        hourly,
        daily
      };
    } catch (e) {}
  }
  return blFetchMetNorwayWeather(lat, lon);
}

async function blReverseGeocode(lat, lon) {
  const key = `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
  if (blGeoNameCache[key]) return blGeoNameCache[key];
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=vi`;
    const res = await blFetchWithTimeout(url, {}, 5000);
    if (res.ok) {
      const g = await res.json();
      const abbr = (s) => String(s || '')
        .replace(/^Phường\s+/i, 'P. ')
        .replace(/^Quận\s+/i, 'Q. ')
        .replace(/^Thành phố\s+/i, 'TP. ')
        .replace(/^Thị xã\s+/i, 'TX. ')
        .replace(/^Huyện\s+/i, 'H. ')
        .trim();
      const parts = [abbr(g.locality), abbr(g.city || g.principalSubdivision)]
        .filter((v, i, arr) => v && arr.indexOf(v) === i);
      if (parts.length) {
        const label = parts.slice(0, 2).join(', ');
        blGeoNameCache[key] = label;
        return label;
      }
    }
  } catch (e) {}
  return `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`;
}

function blGetPhonePosition(highAccuracyOnly = false) {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) {
      return reject(new Error('Trình duyệt yêu cầu mở qua HTTPS (PWA) hoặc localhost để đọc GPS điện thoại.'));
    }
    if (!navigator.geolocation) {
      return reject(new Error('Trình duyệt không hỗ trợ định vị GPS (Geolocation).'));
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        if (!highAccuracyOnly && (err.code === 2 || err.code === 3)) {
          navigator.geolocation.getCurrentPosition(
            resolve,
            (err2) => reject(new Error(err2.code === 1 ? 'Bạn chưa cấp quyền vị trí (GPS) cho trang web.' : (err2.message || 'Không lấy được vị trí GPS.'))),
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
          );
          return;
        }
        if (err.code === 1) {
          reject(new Error('Bạn chưa cấp quyền vị trí (GPS) cho trang web. Hãy bật quyền Vị trí trong trình duyệt.'));
        } else {
          reject(new Error(err.message || 'Không thể xác định vị trí GPS điện thoại.'));
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: highAccuracyOnly ? 0 : 25000 }
    );
  });
}

function blToggleHomeCoordDrawer(forceOpen) {
  const dr = blEl('blHomeCoordDrawer');
  if (!dr) return;
  const open = (forceOpen !== undefined) ? Boolean(forceOpen) : dr.classList.contains('hidden');
  dr.classList.toggle('hidden', !open);
}

function blRenderWeatherBranch(prefix, w, opts = {}) {
  const rainEl = blEl(`bl${prefix}RainBanner`);
  const curEl = blEl(`bl${prefix}WxCurrent`);
  const n1hEl = blEl(`bl${prefix}WxNext1h`);
  const hEl = blEl(`bl${prefix}WxHourly`);
  const dEl = blEl(`bl${prefix}WxDaily`);
  if (!hEl || !dEl) return;

  if (!w || !w.valid) {
    if (rainEl) rainEl.classList.add('hidden');
    if (curEl) curEl.innerHTML = '';
    if (n1hEl) n1hEl.classList.add('hidden');
    hEl.innerHTML = `<div class="col-span-full text-slate-400">${blEscHtml(opts.emptyText || 'Đang tải dữ liệu thời tiết...')}</div>`;
    dEl.innerHTML = '';
    return;
  }

  if (rainEl) {
    const rp = blCalcRainAlertPct(w);
    rainEl.dataset.wxSource = '1';
    if (rp >= 70) {
      rainEl.textContent = `${opts.rainPrefix || 'Cảnh báo mưa sắp tới'} (1–3h tới): xác suất ${rp}% — nhớ mang áo mưa / đóng cửa sổ!`;
      rainEl.classList.remove('hidden');
    } else {
      rainEl.classList.add('hidden');
    }
  }

  const ico = blWeatherIconMeta(w.weatherCode);
  if (prefix === 'Phone' && blEl('blPhoneSummaryPill')) {
    blEl('blPhoneSummaryPill').textContent = `${Number(w.temp || 0).toFixed(1)}°C · ${blWeatherCodeText(w.weatherCode)} · Ẩm ${w.hum ?? '--'}%`;
  }

  if (curEl) {
    const metaItems = [`Độ ẩm ${w.hum ?? '--'}%`];
    if (w.feelsLike !== null && w.feelsLike !== undefined) metaItems.push(`Cảm giác ${Number(w.feelsLike).toFixed(1)}°C`);
    if (w.windKmh !== null && w.windKmh !== undefined) metaItems.push(`Gió ${Math.round(w.windKmh)} km/h`);
    if (Number(w.rainMm || 0) > 0 || w.rainProb) metaItems.push(`Mưa ${Number(w.rainMm || 0).toFixed(1)} mm (${w.rainProb ?? 0}%)`);
    curEl.innerHTML = `
      <div class="bl-inset px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-center shrink-0">
            <i data-lucide="${ico.icon}" class="w-6 h-6 ${ico.color}"></i>
          </div>
          <div>
            <div class="flex items-baseline gap-2">
              <b class="text-3xl font-bold text-white tabular-nums">${Number(w.temp || 0).toFixed(1)}°</b>
              <span class="text-xs font-semibold ${ico.color}">${blEscHtml(blWeatherCodeText(w.weatherCode))}</span>
            </div>
            <div class="text-[11px] text-slate-400 mt-0.5">${blEscHtml(metaItems.join(' · '))}</div>
          </div>
        </div>
      </div>
    `;
  }

  if (n1hEl) {
    const qList = Array.isArray(w.next1h) ? w.next1h : [];
    if (qList.length) {
      const isFb = qList.length === 1 && qList[0].isHourlyFallback;
      n1hEl.className = 'bl-inset p-2.5 flex flex-col gap-1.5';
      n1hEl.innerHTML = `
        <div class="flex items-center justify-between text-[11px]">
          <span class="font-semibold text-cyan-300 flex items-center gap-1">
            <i data-lucide="clock-3" class="w-3 h-3"></i> ${isFb ? '1 giờ tới (+1g dự phòng MET)' : '1 giờ tới (mỗi 15 phút)'}
          </span>
          <span class="text-[10px] text-slate-400">${isFb ? 'Theo giờ' : '+15p → +60p'}</span>
        </div>
        <div class="grid ${isFb ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4'} gap-1.5 text-xs">
          ${qList.map(q => {
            const qi = blWeatherIconMeta(q.code);
            const mmTxt = Number(q.rainMm || 0) > 0 ? ` · ${Number(q.rainMm).toFixed(1)}mm` : '';
            return `<div class="bg-slate-950/75 border border-slate-800/90 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-1.5">
              <div>
                <div class="text-[10px] text-slate-400 font-mono">+${q.offsetMin}p (${blEscHtml(q.time)})</div>
                <b class="text-white tabular-nums">${Number(q.temp || 0)}°C</b>
              </div>
              <div class="text-right">
                <i data-lucide="${qi.icon}" class="w-3.5 h-3.5 ${qi.color} ml-auto"></i>
                <div class="text-[10px] ${Number(q.rain || 0) >= 30 ? 'text-sky-400' : 'text-slate-500'}">${Number(q.rain || 0)}%${mmTxt}</div>
              </div>
            </div>`;
          }).join('')}
        </div>
      `;
    } else {
      n1hEl.className = 'hidden';
      n1hEl.innerHTML = '';
    }
  }

  hEl.innerHTML = (w.hourly || []).map((h, i) => {
    const hi = blWeatherIconMeta(h.code);
    const lbl = i === 0
      ? 'Bây giờ'
      : (h.offsetH === 1 ? `+1g (${String(Number(h.hour || 0)).padStart(2, '0')}h)` : String(Number(h.hour || 0)).padStart(2, '0') + 'h');
    return `<div class="bl-inset py-2 px-1 flex flex-col items-center gap-0.5 ${h.offsetH === 1 ? 'border-cyan-500/35' : ''}">
      <div class="${i === 0 ? 'text-cyan-400 font-semibold' : (h.offsetH === 1 ? 'text-cyan-300 font-medium' : 'text-slate-400')} text-[11px]">${lbl}</div>
      <i data-lucide="${hi.icon}" class="w-3.5 h-3.5 ${hi.color} my-0.5"></i>
      <b class="text-sm text-white tabular-nums">${Number(h.temp || 0)}°</b>
      <div class="text-[10px] ${Number(h.rain || 0) >= 30 ? 'text-sky-400' : 'text-slate-500'}">${Number(h.rain || 0)}% mưa</div>
    </div>`;
  }).join('');

  const dows = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const ds = w.daily || [];
  let mn = 99;
  let mx = -99;
  ds.forEach((x) => { if (x.min < mn) mn = x.min; if (x.max > mx) mx = x.max; });
  const sp = Math.max(1, mx - mn);

  dEl.innerHTML = ds.map((x, i) => {
    const xMin = Number(x.min || 0);
    const xMax = Number(x.max || 0);
    const xRain = Number(x.rain || 0);
    const l = Math.round(((xMin - mn) * 100) / sp);
    const wid = Math.max(8, Math.round(((xMax - xMin) * 100) / sp));
    const nm = i === 0 ? `H.Nay ${Number(x.day)}/${Number(x.month)}` : `${dows[x.dow] || '--'} ${Number(x.day)}/${Number(x.month)}`;
    const col = i === 0 ? 'text-cyan-400' : (x.dow === 0 ? 'text-amber-400' : 'text-white');
    return `<div class="grid grid-cols-[76px_54px_34px_26px_1fr_36px] items-center gap-1.5 bl-inset px-2 py-1">
      <b class="${col}">${blEscHtml(nm)}</b>
      <span class="text-slate-400 truncate">${blEscHtml(blWeatherCodeText(x.code))}</span>
      <span class="${xRain >= 40 ? 'text-sky-400' : 'text-slate-500'}">${xRain}%</span>
      <span class="text-sky-300 text-right tabular-nums">${xMin}°</span>
      <div class="h-1.5 bg-slate-800 rounded-full relative overflow-hidden">
        <div class="absolute top-0 bottom-0 bg-gradient-to-r from-sky-400 to-amber-400 rounded-full" style="left:${l}%;width:${Math.min(100 - l, wid)}%"></div>
      </div>
      <b class="text-amber-300 text-right tabular-nums">${xMax}°C</b>
    </div>`;
  }).join('');

  if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
}

async function blLoadHomeWeather(force) {
  const btn = blEl('blHomeRefreshBtn');
  if (btn) btn.textContent = 'Đang tải...';
  try {
    const mode = getBedlightTransportMode();
    if (force) {
      try {
        await blScr('wx_refresh');
        await new Promise((r) => setTimeout(r, 1800));
      } catch (e) {}
    }

    let w = null;
    let sourceLabel = 'Đồng bộ ESP32 (LCD)';
    let fromEsp = false;
    try {
      const r = (mode === 'firebase')
        ? await blFetchWithTimeout(blGetFirebaseBase() + '/weather.json', { cache: 'no-store' }, 6000)
        : await blFetch('weather');
      if (r.ok) {
        const espW = await r.json();
        if (espW && espW.valid) {
          w = espW;
          fromEsp = true;
          if (Date.now() >= blHomeLocOverrideUntilMs && espW.lat && espW.lon) {
            blHomeLoc = {
              lat: String(espW.lat),
              lon: String(espW.lon),
              name: String(espW.locName || blHomeLoc.name || BL_DEFAULT_HOME_LOC.name)
            };
            try { localStorage.setItem('ee_bedlight_home_loc', JSON.stringify(blHomeLoc)); } catch (e) {}
          }
        }
      }
    } catch (e) {}

    const locKey = `${blHomeLoc.lat},${blHomeLoc.lon}`;
    if (!w || !w.valid) {
      w = await blFetchOpenMeteoWeather(blHomeLoc.lat, blHomeLoc.lon);
      blHomeNext1hCache = { key: locKey, data: w, fetchedAt: Date.now() };
      sourceLabel = 'Open-Meteo trực tiếp (ESP32 ngoại tuyến)';
    } else if (fromEsp) {
      try {
        let extra = (blHomeNext1hCache && blHomeNext1hCache.key === locKey && !force && (Date.now() - blHomeNext1hCache.fetchedAt < 300000))
          ? blHomeNext1hCache.data
          : null;
        if (!extra) {
          extra = await blFetchOpenMeteoWeather(blHomeLoc.lat, blHomeLoc.lon);
          blHomeNext1hCache = { key: locKey, data: extra, fetchedAt: Date.now() };
        }
        if (extra && extra.valid) {
          if (Array.isArray(extra.next1h) && extra.next1h.length) w.next1h = extra.next1h;
          if (Array.isArray(extra.hourly) && extra.hourly.length) w.hourly = extra.hourly;
          if (extra.feelsLike !== null && extra.feelsLike !== undefined) w.feelsLike = extra.feelsLike;
          if (extra.windKmh !== null && extra.windKmh !== undefined) w.windKmh = extra.windKmh;
        }
      } catch (e) {}
    }

    blHomeWxLastAt = Date.now();
    if (blEl('blHomeWxName')) blEl('blHomeWxName').textContent = blHomeLoc.name || BL_DEFAULT_HOME_LOC.name;
    if (blEl('blHomeWxMeta')) {
      blEl('blHomeWxMeta').textContent = `${blHomeLoc.lat}, ${blHomeLoc.lon} · ${sourceLabel} · ${new Date().toLocaleTimeString('vi-VN')}`;
    }
    blRenderWeatherBranch('Home', w, { rainPrefix: 'Cảnh báo mưa sắp tới tại nhà' });
  } catch (e) {
    if (blEl('blHomeWxMeta')) {
      blEl('blHomeWxMeta').textContent = `${blHomeLoc.lat}, ${blHomeLoc.lon} · Lỗi tải thời tiết (${e.message || 'Offline'})`;
    }
  } finally {
    if (btn) btn.textContent = 'Làm mới';
  }
}

const blLoadWeather = blLoadHomeWeather;

function blRestoreCachedPhoneWeather() {
  try {
    const cached = JSON.parse(localStorage.getItem('ee_bedlight_phone_wx_cache') || 'null');
    if (cached && cached.coords && cached.weather && cached.weather.valid) {
      blPhoneLastCoords = cached.coords;
      if (blEl('blPhoneWxName')) blEl('blPhoneWxName').textContent = cached.coords.name || 'Vị trí gần đây';
      if (blEl('blPhoneWxMeta')) {
        const distTxt = blFormatDistFromHome(cached.coords.lat, cached.coords.lon);
        const tStr = new Date(cached.coords.updatedAt).toLocaleTimeString('vi-VN');
        blEl('blPhoneWxMeta').textContent = `${Number(cached.coords.lat).toFixed(4)}, ${Number(cached.coords.lon).toFixed(4)} (±${Math.round(cached.coords.accuracy || 0)}m) · ${distTxt} · Lưu lúc ${tStr}`;
      }
      blRenderWeatherBranch('Phone', cached.weather, { rainPrefix: 'Cảnh báo mưa nơi bạn đang đứng' });
    }
  } catch (e) {}
}

async function blLoadPhoneWeather(manual = false) {
  if (blPhoneWxBusy || !blEl('blPhoneWxHourly')) return;
  blPhoneWxBusy = true;
  const btn = blEl('blPhoneRefreshBtn');
  const errEl = blEl('blPhoneWxError');
  if (btn) btn.textContent = manual ? 'Đang định vị...' : 'Đang tải...';

  try {
    const pos = await blGetPhonePosition(Boolean(manual));
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    const accuracy = Math.round(pos.coords.accuracy || 0);

    const [w, placeName] = await Promise.all([
      blFetchOpenMeteoWeather(lat, lon),
      blReverseGeocode(lat, lon)
    ]);

    blPhoneLastCoords = { lat, lon, accuracy, name: placeName, updatedAt: Date.now() };
    try {
      localStorage.setItem('ee_bedlight_phone_wx_cache', JSON.stringify({ coords: blPhoneLastCoords, weather: w }));
    } catch (e) {}

    if (errEl) errEl.classList.add('hidden');
    if (blEl('blPhoneWxName')) blEl('blPhoneWxName').textContent = placeName;
    if (blEl('blPhoneWxMeta')) {
      const distTxt = blFormatDistFromHome(lat, lon);
      const tStr = new Date(blPhoneLastCoords.updatedAt).toLocaleTimeString('vi-VN');
      blEl('blPhoneWxMeta').textContent = `${lat.toFixed(4)}, ${lon.toFixed(4)} (±${accuracy}m) · ${distTxt} · ${tStr}`;
    }
    blRenderWeatherBranch('Phone', w, { rainPrefix: 'Cảnh báo mưa nơi bạn đang đứng' });
  } catch (e) {
    if (errEl) {
      errEl.textContent = e.message || 'Không lấy được vị trí điện thoại.';
      errEl.classList.remove('hidden');
    }
  } finally {
    blPhoneWxBusy = false;
    if (btn) btn.textContent = 'Định vị';
  }
}

function blStartPhoneWeatherAuto() {
  blStopPhoneWeatherAuto();
  blPhoneWxTimer = setInterval(() => {
    if (!document.hidden && blCurrentApp === 'bedlight' && blSubTab === 2) {
      blLoadPhoneWeather(false);
    }
  }, BL_PHONE_WX_INTERVAL_MS);
}

function blStopPhoneWeatherAuto() {
  if (blPhoneWxTimer) {
    clearInterval(blPhoneWxTimer);
    blPhoneWxTimer = null;
  }
}

function blRefreshAllWeather() {
  blLoadHomeWeather(true);
  blLoadPhoneWeather(true);
  blRefreshAllFavorites(true);
}

async function blSyncHomeToPhoneLocation() {
  const homeEl = blEl('blHomeSyncMsg');
  const locEl = blEl('blLocMsg');
  const setMsg = (txt, tone = 'info') => {
    if (homeEl) {
      homeEl.textContent = txt;
      homeEl.classList.remove('hidden');
      homeEl.className = tone === 'ok'
        ? 'text-xs mt-2.5 px-3 py-2 rounded-xl border bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
        : (tone === 'err'
          ? 'text-xs mt-2.5 px-3 py-2 rounded-xl border bg-rose-950/50 border-rose-500/40 text-rose-200'
          : 'text-xs mt-2.5 px-3 py-2 rounded-xl border bg-cyan-950/50 border-cyan-500/40 text-cyan-200');
    }
    if (locEl) {
      locEl.textContent = txt;
      locEl.className = `text-xs mt-2 ${tone === 'err' ? 'text-rose-400' : (tone === 'ok' ? 'text-emerald-400' : 'text-cyan-300')}`;
    }
  };

  try {
    setMsg('Đang lấy tọa độ GPS chính xác cao từ điện thoại...', 'info');
    const pos = await blGetPhonePosition(true);
    const latNum = pos.coords.latitude;
    const lonNum = pos.coords.longitude;
    const latStr = latNum.toFixed(5);
    const lonStr = lonNum.toFixed(5);
    const accM = Math.round(pos.coords.accuracy || 0);
    const locName = await blReverseGeocode(latNum, lonNum);

    if (!confirm(`Cập nhật vị trí Ở nhà thành:\n${locName}\nTọa độ: ${latStr}, ${lonStr} (sai số ±${accM} m)\n\nMàn hình LCD Bedlight sẽ hiển thị thời tiết theo vị trí này?`)) {
      setMsg('Đã hủy cập nhật vị trí Ở nhà.', 'info');
      return;
    }

    setMsg(`Đang gửi tọa độ Nhà mới (${locName}) lên ESP32 Bedlight...`, 'info');
    const r = await blPostForm('location', { lat: latStr, lon: lonStr, name: locName });
    if (r && r.ok === false) throw new Error('ESP32 từ chối cập nhật vị trí');

    blHomeLoc = { lat: latStr, lon: lonStr, name: locName };
    blHomeLocOverrideUntilMs = Date.now() + 8000;
    try { localStorage.setItem('ee_bedlight_home_loc', JSON.stringify(blHomeLoc)); } catch (e) {}

    if (blEl('blLatIn')) blEl('blLatIn').value = latStr;
    if (blEl('blLonIn')) blEl('blLonIn').value = lonStr;
    if (blEl('blLocNameIn')) blEl('blLocNameIn').value = locName;
    if (blEl('blHomeWxName')) blEl('blHomeWxName').textContent = locName;
    if (blEl('blHomeWxMeta')) blEl('blHomeWxMeta').textContent = `${latStr}, ${lonStr} · Đang đồng bộ ESP32...`;

    setMsg(`✓ Đã cập nhật vị trí Ở nhà thành ${locName} (${latStr}, ${lonStr}). Đang đồng bộ LCD...`, 'ok');

    try {
      const previewW = await blFetchOpenMeteoWeather(latStr, lonStr);
      if (blEl('blHomeWxMeta')) {
        blEl('blHomeWxMeta').textContent = `${latStr}, ${lonStr} · Xem trước Open-Meteo (chờ ESP32 đồng bộ LCD)`;
      }
      blRenderWeatherBranch('Home', previewW, { rainPrefix: 'Cảnh báo mưa sắp tới tại nhà' });
    } catch (e) {}

    if (blPhoneLastCoords && blEl('blPhoneWxMeta')) {
      const distTxt = blFormatDistFromHome(blPhoneLastCoords.lat, blPhoneLastCoords.lon);
      const tStr = new Date(blPhoneLastCoords.updatedAt).toLocaleTimeString('vi-VN');
      blEl('blPhoneWxMeta').textContent = `${blPhoneLastCoords.lat.toFixed(4)}, ${blPhoneLastCoords.lon.toFixed(4)} (±${Math.round(blPhoneLastCoords.accuracy || 0)}m) · ${distTxt} · ${tStr}`;
    }

    setTimeout(() => blLoadHomeWeather(false), 2500);
    setTimeout(() => blLoadHomeWeather(false), 5500);
  } catch (e) {
    setMsg(`✕ Không thể cập nhật vị trí Nhà: ${e.message || e}`, 'err');
  }
}

function blSaveFavoritesLocal() {
  try {
    localStorage.setItem(BL_FAV_STORAGE_KEY, JSON.stringify({ updatedAt: blFavUpdatedAt, items: blFavLocs }));
  } catch (e) {}
}

function blSetFavLcdMsg(txt, tone = 'ok') {
  const el = blEl('blFavLcdMsg');
  if (!el) return;
  el.textContent = txt;
  el.classList.remove('hidden');
  el.className = tone === 'err'
    ? 'text-xs px-3 py-2 rounded-xl border bg-rose-950/50 border-rose-500/40 text-rose-200'
    : 'text-xs px-3 py-2 rounded-xl border bg-cyan-950/50 border-cyan-500/40 text-cyan-200';
}

function blSetFavFormMsg(txt, tone = 'info') {
  const el = blEl('blFavFormMsg');
  if (!el) return;
  el.textContent = txt;
  el.classList.remove('hidden');
  el.className = tone === 'err' ? 'text-xs text-rose-400' : (tone === 'ok' ? 'text-xs text-emerald-400' : 'text-xs text-cyan-300');
}

function blToggleAddFavPanel(forceOpen) {
  const panel = blEl('blAddFavPanel');
  if (!panel) return;
  const open = (forceOpen !== undefined) ? Boolean(forceOpen) : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !open);
  if (open) {
    const msg = blEl('blFavFormMsg');
    if (msg) msg.classList.add('hidden');
  }
}

async function blShowLocationOnLcd(viewIdx) {
  try {
    await blScr('wx_loc', Number(viewIdx || 0));
    const label = viewIdx === 0 ? (blHomeLoc.name || 'Ở nhà') : (blFavLocs[viewIdx - 1]?.name || `#${viewIdx}`);
    blSetFavLcdMsg(`✓ Đã gửi lệnh hiển thị "${label}" lên màn hình LCD Bedlight.`, 'ok');
  } catch (e) {
    blSetFavLcdMsg(`✕ Không gửi được lệnh LCD (${e.message || 'Offline'}).`, 'err');
  }
}

async function blLoadFavorites(forceRemote = false) {
  blRenderFavGrid();
  if (blFavLoadedRemote && !forceRemote) return;
  try {
    const mode = getBedlightTransportMode();
    const res = (mode === 'firebase')
      ? await blFetchWithTimeout(blGetFirebaseBase() + '/favorites.json', { cache: 'no-store' }, 6000)
      : await blFetch('favorites');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    blFavLoadedRemote = true;
    if (remote && typeof remote === 'object' && ('updatedAt' in remote || Array.isArray(remote.items))) {
      const remUpd = Number(remote.updatedAt || 0);
      const remItems = Array.isArray(remote.items) ? remote.items : [];
      if (remUpd >= blFavUpdatedAt || (blFavUpdatedAt === 0 && !blFavLocs.length)) {
        blFavLocs = remItems.slice(0, BL_MAX_FAV_LOCS);
        blFavUpdatedAt = remUpd;
        blSaveFavoritesLocal();
        blRenderFavGrid();
      } else if (blFavUpdatedAt > remUpd || blFavLocs.length > 0) {
        await blSaveFavoritesToCloudAndDevice(blFavLocs);
      }
    } else if (!remote && blFavLocs.length > 0) {
      await blSaveFavoritesToCloudAndDevice(blFavLocs);
    }
  } catch (e) {}
}

async function blSaveFavoritesToCloudAndDevice(nextItems) {
  blFavLocs = Array.isArray(nextItems) ? nextItems.slice(0, BL_MAX_FAV_LOCS) : [];
  blFavUpdatedAt = Math.max(Math.floor(Date.now() / 1000), Number(blFavUpdatedAt || 0) + 1);
  blSaveFavoritesLocal();
  blRenderFavGrid();

  const payload = { updatedAt: blFavUpdatedAt, items: blFavLocs };
  const mode = getBedlightTransportMode();
  if (mode === 'firebase') {
    const res = await blFetchWithTimeout(blGetFirebaseBase() + '/favorites.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 6000);
    if (!res.ok) throw new Error(`Firebase HTTP ${res.status}`);
    blFavLoadedRemote = true;
    try { await blSendFirebaseCmd({ op: 'fav_sync' }); } catch (e) {}
  } else {
    const res = await blFetch('favorites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    blFavLoadedRemote = true;
  }
}

async function blSearchGeoLocations() {
  const q = (blEl('blFavSearchIn')?.value || '').trim();
  const resEl = blEl('blFavSearchResults');
  if (!q) return blSetFavFormMsg('Nhập tên địa điểm cần tìm trước!', 'err');
  blSetFavFormMsg('Đang tìm kiếm tọa độ địa điểm...', 'info');
  if (resEl) resEl.classList.add('hidden');
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=vi&format=json`;
    const r = await blFetchWithTimeout(url, {}, 6000);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const list = Array.isArray(j.results) ? j.results : [];
    blGeoSearchResults = list;
    if (!list.length) {
      blSetFavFormMsg('Không tìm thấy địa điểm khớp. Thử từ khóa khác hoặc nhập Lat/Lon trực tiếp.', 'err');
      return;
    }
    if (resEl) {
      resEl.innerHTML = list.map((it, idx) => {
        const sub = [it.admin1, it.country].filter(Boolean).join(', ');
        return `<button type="button" onclick="blSelectGeoResult(${idx})" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-left text-slate-200 transition">
          <b class="text-cyan-300">${blEscHtml(it.name)}</b>${sub ? ` <span class="text-slate-400">(${blEscHtml(sub)})</span>` : ''}
          <span class="text-[10px] text-slate-500 font-mono ml-1">${Number(it.latitude).toFixed(4)}, ${Number(it.longitude).toFixed(4)}</span>
        </button>`;
      }).join('');
      resEl.classList.remove('hidden');
    }
    blSetFavFormMsg('Chọn 1 địa điểm bên trên để điền tự động.', 'ok');
  } catch (e) {
    blSetFavFormMsg(`Lỗi tìm kiếm địa điểm: ${e.message || e}`, 'err');
  }
}

function blSelectGeoResult(idx) {
  const it = blGeoSearchResults[idx];
  if (!it) return;
  if (blEl('blFavNameIn')) blEl('blFavNameIn').value = it.name || '';
  if (blEl('blFavLatIn')) blEl('blFavLatIn').value = Number(it.latitude).toFixed(5);
  if (blEl('blFavLonIn')) blEl('blFavLonIn').value = Number(it.longitude).toFixed(5);
  if (blEl('blFavSearchResults')) blEl('blFavSearchResults').classList.add('hidden');
  blSetFavFormMsg(`Đã chọn "${it.name}". Đặt tên riêng nếu muốn rồi bấm Lưu.`, 'ok');
}

async function blPrefillFavFromPhone(openPanel = true) {
  if (openPanel) {
    blToggleAddFavPanel(true);
    const panel = blEl('blAddFavPanel');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  try {
    let lat, lon, name;
    if (blPhoneLastCoords && (Date.now() - blPhoneLastCoords.updatedAt < 30000)) {
      lat = blPhoneLastCoords.lat;
      lon = blPhoneLastCoords.lon;
      name = blPhoneLastCoords.name;
    } else {
      blSetFavFormMsg('Đang lấy GPS từ điện thoại...', 'info');
      const pos = await blGetPhonePosition(false);
      lat = pos.coords.latitude;
      lon = pos.coords.longitude;
      name = await blReverseGeocode(lat, lon);
    }
    if (blEl('blFavNameIn')) blEl('blFavNameIn').value = name || 'Vị trí của tôi';
    if (blEl('blFavLatIn')) blEl('blFavLatIn').value = Number(lat).toFixed(5);
    if (blEl('blFavLonIn')) blEl('blFavLonIn').value = Number(lon).toFixed(5);
    blSetFavFormMsg('Đã điền tọa độ điện thoại. Đặt tên gợi nhớ rồi bấm Lưu vị trí ưa thích.', 'ok');
  } catch (e) {
    blSetFavFormMsg(e.message || 'Không lấy được GPS điện thoại.', 'err');
  }
}

async function blAddFavoriteLocation() {
  const name = (blEl('blFavNameIn')?.value || '').trim();
  const latNum = parseFloat((blEl('blFavLatIn')?.value || '').trim());
  const lonNum = parseFloat((blEl('blFavLonIn')?.value || '').trim());

  if (!name) return blSetFavFormMsg('Vui lòng nhập Tên hiển thị!', 'err');
  if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90 || !Number.isFinite(lonNum) || lonNum < -180 || lonNum > 180) {
    return blSetFavFormMsg('Vĩ độ (-90..90) hoặc Kinh độ (-180..180) không hợp lệ!', 'err');
  }
  if (blFavLocs.length >= BL_MAX_FAV_LOCS) {
    return blSetFavFormMsg(`Tối đa ${BL_MAX_FAV_LOCS} vị trí ưa thích. Hãy xóa bớt trước khi thêm.`, 'err');
  }

  const item = {
    id: `fav_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: name.slice(0, 40),
    lat: latNum.toFixed(5),
    lon: lonNum.toFixed(5)
  };
  try {
    await blSaveFavoritesToCloudAndDevice(blFavLocs.concat([item]));
    if (blEl('blFavNameIn')) blEl('blFavNameIn').value = '';
    if (blEl('blFavLatIn')) blEl('blFavLatIn').value = '';
    if (blEl('blFavLonIn')) blEl('blFavLonIn').value = '';
    blToggleAddFavPanel(false);
    blSetFavLcdMsg(`✓ Đã lưu "${item.name}" vào Firebase & đồng bộ với LCD Bedlight.`, 'ok');
    blLoadFavoriteWeather(item.id, true);
  } catch (e) {
    blSetFavFormMsg(`Lỗi lưu vị trí: ${e.message || e}`, 'err');
  }
}

async function blRenameFavorite(id) {
  const item = blFavLocs.find((x) => x.id === id);
  if (!item) return;
  const next = prompt('Nhập tên mới cho vị trí ưa thích:', item.name);
  if (next === null) return;
  const clean = next.trim().slice(0, 40);
  if (!clean) return;
  try {
    const nextList = blFavLocs.map((x) => (x.id === id ? Object.assign({}, x, { name: clean }) : x));
    await blSaveFavoritesToCloudAndDevice(nextList);
  } catch (e) {
    blSetFavLcdMsg(`✕ Lỗi đổi tên: ${e.message || e}`, 'err');
  }
}

async function blDeleteFavorite(id) {
  const item = blFavLocs.find((x) => x.id === id);
  if (!item) return;
  if (!confirm(`Xóa vị trí ưa thích "${item.name}"?`)) return;
  try {
    delete blFavWeatherCache[id];
    delete blFavExpandedIds[id];
    await blSaveFavoritesToCloudAndDevice(blFavLocs.filter((x) => x.id !== id));
  } catch (e) {
    blSetFavLcdMsg(`✕ Lỗi xóa vị trí: ${e.message || e}`, 'err');
  }
}

function blToggleFavDaily(id) {
  blFavExpandedIds[id] = !blFavExpandedIds[id];
  blRenderFavGrid();
}

async function blLoadFavoriteWeather(id, force = false) {
  const item = blFavLocs.find((x) => x.id === id);
  if (!item) return;
  const cached = blFavWeatherCache[id];
  if (!force && cached && (Date.now() - cached.fetchedAt < 60000)) return;
  try {
    const w = await blFetchOpenMeteoWeather(item.lat, item.lon);
    blFavWeatherCache[id] = { weather: w, fetchedAt: Date.now() };
    blRenderFavGrid();
  } catch (e) {}
}

async function blRefreshAllFavorites(force = false) {
  const btn = blEl('blFavRefreshBtn');
  if (btn) btn.textContent = 'Đang tải...';
  try {
    await Promise.all(blFavLocs.map((it) => blLoadFavoriteWeather(it.id, force)));
  } finally {
    if (btn) btn.textContent = 'Làm mới';
  }
}

function blRenderFavGrid() {
  const badge = blEl('blFavCountBadge');
  if (badge) badge.textContent = `${blFavLocs.length}/${BL_MAX_FAV_LOCS}`;
  const grid = blEl('blFavGrid');
  if (!grid) return;

  if (!blFavLocs.length) {
    grid.innerHTML = `<div class="col-span-full bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-4 text-center text-slate-400">
      Chưa có vị trí ưa thích nào. Bấm <b class="text-cyan-300">+ Thêm vị trí</b> hoặc <b class="text-emerald-300">Lưu vào Ưa thích</b> từ thẻ Điện thoại để theo dõi từ xa và xem trên LCD.
    </div>`;
    return;
  }

  const dows = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  grid.innerHTML = blFavLocs.map((it, idx) => {
    const cached = blFavWeatherCache[it.id];
    const w = cached && cached.weather && cached.weather.valid ? cached.weather : null;
    const rainAlert = w ? blCalcRainAlertPct(w) : 0;
    const distHome = blFormatDistFromHome(parseFloat(it.lat), parseFloat(it.lon));
    let distPhone = '';
    if (blPhoneLastCoords && Number.isFinite(blPhoneLastCoords.lat) && Number.isFinite(blPhoneLastCoords.lon)) {
      const km = blDistanceKm(parseFloat(it.lat), parseFloat(it.lon), blPhoneLastCoords.lat, blPhoneLastCoords.lon);
      distPhone = km < 1 ? `Cách ĐT ${Math.round(km * 1000)} m` : `Cách ĐT ${km.toFixed(1)} km`;
    }
    const metaParts = [`${it.lat}, ${it.lon}`];
    if (distHome) metaParts.push(distHome);
    if (distPhone) metaParts.push(distPhone);
    if (cached) metaParts.push(new Date(cached.fetchedAt).toLocaleTimeString('vi-VN'));

    const expanded = Boolean(blFavExpandedIds[it.id]);
    let dailyHtml = '';
    if (w && expanded && Array.isArray(w.daily) && w.daily.length) {
      let mn = 99;
      let mx = -99;
      w.daily.forEach((x) => { if (x.min < mn) mn = x.min; if (x.max > mx) mx = x.max; });
      const sp = Math.max(1, mx - mn);
      dailyHtml = `<div class="flex flex-col gap-1 pt-1">` + w.daily.map((x, i) => {
        const xMin = Number(x.min || 0);
        const xMax = Number(x.max || 0);
        const xRain = Number(x.rain || 0);
        const l = Math.round(((xMin - mn) * 100) / sp);
        const wid = Math.max(8, Math.round(((xMax - xMin) * 100) / sp));
        const nm = i === 0 ? `H.Nay ${Number(x.day)}/${Number(x.month)}` : `${dows[x.dow] || '--'} ${Number(x.day)}/${Number(x.month)}`;
        const col = i === 0 ? 'text-cyan-400' : (x.dow === 0 ? 'text-amber-400' : 'text-white');
        return `<div class="grid grid-cols-[76px_54px_34px_26px_1fr_36px] items-center gap-1 bg-slate-900/80 border border-slate-800/80 rounded-lg px-2 py-1 text-[11px]">
          <b class="${col}">${blEscHtml(nm)}</b>
          <span class="text-slate-400">${blEscHtml(blWeatherCodeText(x.code))}</span>
          <span class="${xRain >= 40 ? 'text-sky-400' : 'text-slate-500'}">${xRain}%</span>
          <span class="text-sky-300 text-right">${xMin}°</span>
          <div class="h-1.5 bg-slate-800 rounded-full relative overflow-hidden">
            <div class="absolute top-0 bottom-0 bg-gradient-to-r from-sky-400 to-amber-400 rounded-full" style="left:${l}%;width:${Math.min(100 - l, wid)}%"></div>
          </div>
          <b class="text-amber-300 text-right">${xMax}°C</b>
        </div>`;
      }).join('') + `</div>`;
    }

    const wxHtml = w
      ? (() => {
          const ico = blWeatherIconMeta(w.weatherCode);
          const h1Item = (w.hourly || []).find(h => h.offsetH === 1) || (w.hourly || [])[1];
          const n1Chip = h1Item
            ? `<span class="text-[11px] px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 font-mono">+1g: ${Number(h1Item.temp || 0)}° · ${Number(h1Item.rain || 0)}%</span>`
            : '';
          return `${rainAlert >= 70 ? `<div class="px-2.5 py-1.5 rounded-lg bg-sky-900/60 border border-sky-400/50 text-sky-100 text-[11px] font-medium">Cảnh báo mưa 1–3h tới: ${rainAlert}%</div>` : ''}
          <div class="bl-inset px-3 py-2 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <i data-lucide="${ico.icon}" class="w-5 h-5 ${ico.color} shrink-0"></i>
              <div>
                <div class="flex items-baseline gap-1.5">
                  <b class="text-xl font-bold text-white tabular-nums">${Number(w.temp || 0).toFixed(1)}°</b>
                  <span class="text-xs font-medium ${ico.color}">${blEscHtml(blWeatherCodeText(w.weatherCode))}</span>
                </div>
                <div class="text-[10px] text-slate-400">Ẩm ${w.hum ?? '--'}%${w.feelsLike !== null ? ` · Cảm giác ${Number(w.feelsLike).toFixed(1)}°` : ''}${w.windKmh !== null ? ` · Gió ${Math.round(w.windKmh)}km/h` : ''}</div>
              </div>
            </div>
            ${n1Chip}
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-1 text-center text-[11px]">
            ${(w.hourly || []).map((h, i) => `<div class="bl-inset py-1 px-1 ${h.offsetH === 1 ? 'border-cyan-500/35' : ''}">
              <div class="${i === 0 ? 'text-cyan-400 font-semibold' : (h.offsetH === 1 ? 'text-cyan-300' : 'text-slate-400')} text-[10px]">${i === 0 ? 'Bây giờ' : (h.offsetH === 1 ? `+1g (${String(Number(h.hour || 0)).padStart(2, '0')}h)` : String(Number(h.hour || 0)).padStart(2, '0') + 'h')}</div>
              <b class="text-white tabular-nums">${Number(h.temp || 0)}°C</b>
              <div class="text-[10px] ${Number(h.rain || 0) >= 30 ? 'text-sky-400' : 'text-slate-500'}">${Number(h.rain || 0)}%</div>
            </div>`).join('')}
          </div>
          <button type="button" data-id="${blEscHtml(it.id)}" onclick="blToggleFavDaily(this.dataset.id)" class="self-start text-[11px] text-cyan-300 hover:text-cyan-200 underline underline-offset-2">
            ${expanded ? 'Ẩn dự báo 7 ngày' : 'Xem dự báo 7 ngày'}
          </button>
          ${dailyHtml}`;
        })()
      : `<div class="text-[11px] text-slate-400 py-2">Đang tải dữ liệu thời tiết Open-Meteo...</div>`;

    const isLcdActive = (blLcdWxViewIdx === idx + 1);
    return `<div class="bl-inset ${isLcdActive ? 'border-emerald-500/60' : ''} p-3 flex flex-col gap-2">
      <div class="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-800/80">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">#${idx + 1}</span>
            ${isLcdActive ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">Đang hiện LCD</span>` : ''}
            <span class="text-sm font-bold text-white truncate">${blEscHtml(it.name)}</span>
          </div>
          <div class="text-[10px] text-slate-400 font-mono mt-0.5 truncate">${blEscHtml(metaParts.join(' · '))}</div>
        </div>
        <div class="flex items-center gap-1 shrink-0 text-[11px]">
          <button type="button" onclick="blShowLocationOnLcd(${idx + 1})" class="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold">LCD</button>
          <button type="button" data-id="${blEscHtml(it.id)}" onclick="blLoadFavoriteWeather(this.dataset.id, true)" title="Làm mới thời tiết" aria-label="Làm mới" class="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300"><i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i></button>
          <button type="button" data-id="${blEscHtml(it.id)}" onclick="blRenameFavorite(this.dataset.id)" title="Đổi tên vị trí" aria-label="Đổi tên" class="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
          <button type="button" data-id="${blEscHtml(it.id)}" onclick="blDeleteFavorite(this.dataset.id)" title="Xóa vị trí" aria-label="Xóa" class="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-700/60 text-rose-300"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
        </div>
      </div>
      ${wxHtml}
    </div>`;
  }).join('');
  if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
}
