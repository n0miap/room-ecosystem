import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bedlightSrc = fs.readFileSync(path.join(rootDir, 'js', 'bedlight.js'), 'utf8');
const logsSrc = fs.readFileSync(path.join(rootDir, 'js', 'bedlight_logs.js'), 'utf8');
const weatherSrc = fs.readFileSync(path.join(rootDir, 'js', 'bedlight_weather.js'), 'utf8');

function createBedlightLogsSandbox({ sleepCsv = '', sessionsCsv = '', includeWeather = false } = {}) {
  let drawCalls = 0;
  const store = new Map();
  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    Promise,
    JSON,
    URL,
    NaN,
    Infinity,
    isNaN,
    isFinite,
    parseInt,
    parseFloat,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
    },
    window: {
      location: { protocol: 'https:', hostname: 'example.github.io', port: '', origin: 'https://example.github.io' },
    },
    document: {
      getElementById: () => null,
    },
  };
  const vmCtx = vm.createContext(sandbox);
  vm.runInContext(bedlightSrc, vmCtx, { filename: 'js/bedlight.js' });
  vm.runInContext(logsSrc, vmCtx, { filename: 'js/bedlight_logs.js' });
  if (includeWeather) {
    vm.runInContext(weatherSrc, vmCtx, { filename: 'js/bedlight_weather.js' });
  }

  // Override transport functions to serve deterministic CSV payloads without network
  vmCtx.getBedlightTransportMode = () => 'direct';
  vmCtx.blFetch = async (endpoint) => {
    if (endpoint === 'logs') return { ok: true, text: async () => sleepCsv };
    if (endpoint === 'sleep_sessions') return { ok: true, text: async () => sessionsCsv };
    return { ok: false, text: async () => '' };
  };
  vmCtx.blDrawLogs = () => {
    drawCalls++;
  };
  vmCtx.getDrawCalls = () => drawCalls;
  vmCtx.readState = () => vm.runInContext('({ blCachedLogs, blCachedSessions })', vmCtx);
  return vmCtx;
}

test('blCoerceIntFields normalizes numeric form strings cleanly', () => {
  const ctx = createBedlightLogsSandbox();
  const out = ctx.blCoerceIntFields({ br: '128.6', empty: '', str: 'ok', zero: 0 }, ['br', 'empty', 'zero']);
  assert.equal(out.br, 129);
  assert.equal(out.empty, '');
  assert.equal(out.zero, 0);
  assert.equal(out.str, 'ok');
});

test('blLoadLogs parses 13-col sleep.csv and 10-col sleep_sessions.csv accurately', async () => {
  const sleepCsv = [
    'ts,outTemp,outHum,rainProb,radarState,distCm,lampBr,fanOn,roomTemp,roomHum,co2Ppm,moveEng,sleepState',
    '2026-12-12 22:30:00,27.5,80,15,STATIC_SLEEP,110,12,1,24.2,61.5,780,4,1',
    '2026-12-12 22:31:00,27.4,81,15,NONE,0,0,0,,,,0,0',
  ].join('\n');
  const sessionsCsv = [
    'start,end,durMin,type,avgT,avgH,avgCo2,maxCo2,fanPct,stillPct',
    '2026-12-12 22:30:00,2026-12-13 06:15:00,465,NIGHT,24.5,62,840,1020,85,92',
  ].join('\n');

  const ctx = createBedlightLogsSandbox({ sleepCsv, sessionsCsv });
  await ctx.blLoadLogs();
  const { blCachedLogs, blCachedSessions } = ctx.readState();

  assert.equal(blCachedLogs.length, 2);
  assert.equal(blCachedLogs[0].rState, 'STATIC_SLEEP');
  assert.equal(blCachedLogs[0].isStatic, true);
  assert.equal(blCachedLogs[0].roomT, 24.2);
  assert.equal(blCachedLogs[0].co2, 780);
  assert.equal(blCachedLogs[0].sleepState, 1);
  assert.equal(blCachedLogs[0].fan, true);
  assert.equal(blCachedLogs[0].lux, null);

  assert.equal(blCachedLogs[1].occ, false);
  assert.equal(blCachedLogs[1].roomT, null);
  assert.equal(blCachedLogs[1].co2, 0);
  assert.equal(blCachedLogs[1].lux, null);

  assert.equal(blCachedSessions.length, 1);
  assert.equal(blCachedSessions[0].durMin, 465);
  assert.equal(blCachedSessions[0].type, 'NIGHT');
  assert.equal(blCachedSessions[0].stillPct, 92);
  assert.equal(ctx.getDrawCalls(), 1);
});

test('blLoadLogs parses mixed 13-col and 14-col RoomLux rows accurately', async () => {
  const sleepCsv = [
    'Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux',
    '2026-12-14 21:00:00,27.0,78,10,STATIC_SLEEP,100,25,1,26.0,55.0,850,5,1',
    '2026-12-14 21:01:00,27.0,78,10,STATIC_SLEEP,100,25,1,26.0,55.0,855,4,1,12.4',
    '2026-12-14 21:02:00,27.0,78,10,NONE,0,0,0,26.1,55.1,860,0,0,',
  ].join('\n');
  const ctx = createBedlightLogsSandbox({ sleepCsv });
  await ctx.blLoadLogs();
  const { blCachedLogs } = ctx.readState();
  assert.equal(blCachedLogs.length, 3);
  assert.equal(blCachedLogs[0].lux, null);
  assert.equal(blCachedLogs[1].lux, 12.4);
  assert.equal(blCachedLogs[2].lux, null);
});

test('blCalcAutoRange and blRowStepMin respect bounds and timestamps', () => {
  const ctx = createBedlightLogsSandbox();
  const [mn, mx] = ctx.blCalcAutoRange([25, 25, null, NaN], 4, 0.1, 0, 50);
  assert.ok(mn < 25 && mx > 25);
  assert.ok(mx - mn >= 4);

  const rows = [
    { ts: '2026-12-12 22:00:00' },
    { ts: '2026-12-12 22:02:00' },
    { ts: '2026-12-12 23:30:00' }, // >15m gap falls back to 1 min
  ];
  assert.equal(ctx.blRowStepMin(rows, 1), 2);
  assert.equal(ctx.blRowStepMin(rows, 2), 1);
});

test('blFetchOpenMeteoWeather parses 15-min next1h and +1h hourly slots, and blCalcRainAlertPct checks next1h', async () => {
  const ctx = createBedlightLogsSandbox({ includeWeather: true });
  ctx.blFetchWithTimeout = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      current: { temperature_2m: 31.2, relative_humidity_2m: 72, apparent_temperature: 34.5, rain: 0, weather_code: 1, wind_speed_10m: 11.4 },
      minutely_15: {
        time: ['2026-12-14T16:00', '2026-12-14T16:15', '2026-12-14T16:30', '2026-12-14T16:45', '2026-12-14T17:00'],
        temperature_2m: [31.2, 31.0, 30.8, 30.4, 29.9],
        precipitation: [0, 0.2, 0.9, 1.4, 0.4],
        precipitation_probability: [20, 35, 80, 85, 50],
        weather_code: [1, 2, 61, 63, 51],
      },
      hourly: {
        time: Array.from({ length: 16 }, (_, i) => `2026-12-14T${String((16 + i) % 24).padStart(2, '0')}:00`),
        temperature_2m: Array.from({ length: 16 }, (_, i) => 31 - i * 0.4),
        precipitation_probability: [20, 55, 30, 25, 15, 10, 10, 5, 5, 10, 15, 20, 25, 10, 5, 5],
        weather_code: Array.from({ length: 16 }, () => 2),
      },
      daily: {
        time: ['2026-12-14', '2026-12-15'],
        temperature_2m_min: [24, 25],
        temperature_2m_max: [33, 34],
        precipitation_probability_max: [80, 40],
        weather_code: [61, 2],
      },
    }),
  });

  const w = await ctx.blFetchOpenMeteoWeather(10.77, 106.7);
  assert.equal(w.valid, true);
  assert.equal(w.next1h.length, 4);
  assert.equal(w.next1h[0].offsetMin, 15);
  assert.equal(w.next1h[3].offsetMin, 60);
  assert.equal(w.next1h[1].rain, 80);
  assert.equal(w.next1h[1].rainMm, 0.9);
  assert.equal(w.next1h[2].rain, 85);
  assert.deepEqual([...w.hourly.map((x) => x.offsetH)], [0, 1, 3, 6, 9, 12]);
  assert.equal(w.hourly[1].rain, 55);
  assert.equal(ctx.blCalcRainAlertPct(w), 85);
});

test('blFetchMetNorwayWeather fallback populates +1h hourly and next1h fallback cleanly', async () => {
  const ctx = createBedlightLogsSandbox({ includeWeather: true });
  const base = Date.UTC(2026, 11, 14, 9, 0, 0);
  const timeseries = Array.from({ length: 14 }, (_, i) => ({
    time: new Date(base + i * 3600000).toISOString(),
    data: {
      instant: { details: { air_temperature: 30 - i * 0.2, relative_humidity: 70, wind_speed: 2.5 } },
      next_1_hours: { summary: { symbol_code: i === 1 ? 'rain' : 'fair_day' }, details: { precipitation_amount: i === 1 ? 1.2 : 0 } },
    },
  }));
  ctx.blFetchWithTimeout = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ properties: { timeseries } }),
  });

  const w = await ctx.blFetchMetNorwayWeather(10.77, 106.7);
  assert.equal(w.valid, true);
  assert.equal(w.next1h.length, 1);
  assert.equal(w.next1h[0].isHourlyFallback, true);
  assert.deepEqual([...w.hourly.map((x) => x.offsetH)], [0, 1, 3, 6, 9, 12]);
  assert.equal(w.hourly[1].rain, 75);
});

test('Bedlight 4-tab navigation, settings sub-sections, log sub-views, and blApplyStatus handle null DOM safely', () => {
  const ctx = createBedlightLogsSandbox({ includeWeather: true });
  ctx.blDomBuilt = true;
  ctx.blLoadLogs = () => {};
  ctx.blLoadHomeWeather = () => {};
  ctx.blLoadPhoneWeather = () => {};
  ctx.blStartPhoneWeatherAuto = () => {};
  ctx.blStopPhoneWeatherAuto = () => {};
  ctx.blLoadFavorites = async () => {};
  ctx.blRefreshAllFavorites = () => {};
  ctx.blLoadIrList = () => {};
  ctx.blLoadGifs = () => {};
  ctx.blLoadOtaTargets = () => {};
  ctx.blLoadHealth = () => {};

  for (let i = 0; i < 4; i++) ctx.blShowTab(i);
  ctx.blShowSettingsSection('system');
  ctx.blShowSettingsSection('ir');
  ctx.blShowLogView('sleep');
  ctx.blShowLogView('env');
  ctx.blApplyStatus({
    lamp: 128,
    fan: true,
    radar: true,
    dist: 120,
    cd: -1,
    sleepRemSec: 600,
    fftOnline: true,
    fftOn: true,
    fftHealthOk: true,
    fftEstMa: 420,
    fftHwBr: 45,
    fftMode: 2,
    fftTheme: 1,
    fftBr: 180,
    fftSpd: 100,
    bedTempManual: true,
    fftTempManual: true,
    fftTrack: 'Test Track',
    room: { valid: true, hasTemp: true, temp: 26.5, hum: 60, co2: 750, shtOk: true, scdOk: true, rtcValid: true, pajOk: true, vemlOk: true, lux: 12.3, rawLux: 14.0 },
  }, true);
  assert.ok(true);
});

test('blSplitContiguousSegments and blSmoothSeries respect null breaks and time gaps', () => {
  const ctx = createBedlightLogsSandbox();
  const vals = [10, 20, 10, null, 30, 50, 30, 80, 90];
  const gapAfter = [false, false, false, false, false, false, true, false, false];

  const segs = ctx.blSplitContiguousSegments(vals, gapAfter);
  assert.deepEqual([...segs.map(s => [...s])], [[0, 1, 2], [4, 5, 6], [7, 8]]);

  const rawCopy = ctx.blSmoothSeries(vals, 0, gapAfter);
  assert.deepEqual([...rawCopy], vals);

  const smoothed = ctx.blSmoothSeries(vals, 1, gapAfter);
  assert.equal(smoothed[3], null);
  assert.ok(smoothed[1] > 10 && smoothed[1] < 20);
  // Index 6 must NOT bleed into index 7 across gapAfter[6] = true
  assert.ok(smoothed[6] < 50);
  assert.ok(smoothed[7] >= 80);
});

test('blComputeSmoothRadius scales by span and disables cleanly', () => {
  const ctx = createBedlightLogsSandbox();
  assert.equal(ctx.blComputeSmoothRadius(1440, 800, false), 0);
  assert.equal(ctx.blComputeSmoothRadius(90, 800, true), 0);
  assert.equal(ctx.blComputeSmoothRadius(240, 800, true), 1);
  assert.equal(ctx.blComputeSmoothRadius(720, 800, true), 2);
  assert.equal(ctx.blComputeSmoothRadius(1440, 800, true), 3);
  assert.equal(ctx.blComputeSmoothRadius(4320, 800, true), 5);
});

test('blBuildLuxLogTicks produces clean increasing log-Lux ticks covering maxLux', () => {
  const ctx = createBedlightLogsSandbox();
  for (const mx of [0, 15, 85, 600, 3200]) {
    const res = ctx.blBuildLuxLogTicks(mx);
    assert.ok(res.normMax >= Math.max(25, mx * 1.15));
    assert.ok(Array.isArray(res.ticks) && res.ticks.length >= 4);
    assert.equal(res.ticks[0], 0);
    assert.equal(res.ticks[res.ticks.length - 1], res.normMax);
    for (let i = 1; i < res.ticks.length; i++) {
      assert.ok(res.ticks[i] > res.ticks[i - 1]);
    }
  }
});

test('blSetLogChartGroup, blToggleLogSmooth, and 5-canvas blRenderChartsOnly run safely', async () => {
  const fakeElements = {};
  const stats = { strokeCount: 0, fillCount: 0, chart5LiveArcs: 0 };
  const mkCtx = (idx) => ({
    clearRect: () => {},
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    rect: () => {},
    clip: () => {},
    stroke: () => { stats.strokeCount++; },
    fill: () => { stats.fillCount++; },
    fillRect: () => {},
    strokeRect: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    arc: (_x, _y, r) => { if (idx === 5 && r > 3) stats.chart5LiveArcs++; },
    fillText: () => {},
    measureText: (s) => ({ width: String(s || '').length * 6 }),
    setLineDash: () => {},
    setTransform: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
  });
  const mkClassList = () => {
    const set = new Set();
    return {
      toggle: (cls, force) => {
        if (force === undefined) { if (set.has(cls)) set.delete(cls); else set.add(cls); }
        else if (force) set.add(cls);
        else set.delete(cls);
      },
      contains: (cls) => set.has(cls),
    };
  };
  for (let i = 1; i <= 5; i++) {
    fakeElements['blLogChart' + i] = {
      width: 960, height: 175, dataset: {},
      getContext: () => mkCtx(i),
      getBoundingClientRect: () => ({ width: 820, height: 175, left: 0, top: 0 }),
      addEventListener: () => {},
    };
    fakeElements['blChartCard' + i] = { classList: mkClassList() };
    fakeElements['blLegend' + i] = { innerHTML: '' };
  }
  fakeElements.blChartSec_climate = { classList: mkClassList() };
  fakeElements.blChartSec_light_radar = { classList: mkClassList() };
  fakeElements.blLogSmoothBtn = { innerHTML: '', className: '' };
  fakeElements.blLogInfo = { textContent: '' };
  fakeElements.blLogStats = { innerHTML: '' };

  const sleepCsv = [
    'ts,outTemp,outHum,rainProb,radarState,distCm,lampBr,fanOn,roomTemp,roomHum,co2Ppm,moveEng,sleepState,RoomLux',
    '2026-12-16 01:00:00,26.0,78,0,STATIC_SLEEP,120,25,0,28.5,52,1100,6,2,2.5',
    '2026-12-16 01:01:00,26.0,78,10,STATIC_SLEEP,118,25,1,28.6,53,,5,2,3.0',
    '2026-12-16 02:10:00,25.5,80,35,MOVING,145,140,1,29.1,56,1250,42,0,48.0',
    '2026-12-16 02:11:00,25.4,81,0,NONE,0,0,0,28.9,55,790,0,0,12.0',
  ].join('\n');

  const ctx = createBedlightLogsSandbox({ sleepCsv });
  // Null-DOM safety
  ctx.blSetLogChartGroup('climate');
  ctx.blSetLogChartGroup('light_radar');
  ctx.blSetLogChartGroup('all');
  ctx.blToggleLogSmooth();

  // Wire mock DOM and real blDrawLogs
  ctx.document.getElementById = (id) => fakeElements[id] || null;
  ctx.blEl = (id) => fakeElements[id] || null;
  vm.runInContext('blLastStatus = ' + JSON.stringify({
    lamp: 64, fan: true, radar: true, dist: 120,
    room: { valid: true, hasTemp: true, temp: 28.9, hum: 55, co2: 810, vemlOk: true, lux: 14.5 },
  }) + ';', ctx);
  await ctx.blLoadLogs();
  // Invoke real legend/view/chart pipeline (sandbox stubs blDrawLogs)
  vm.runInContext('blLogActiveRows = blCachedLogs; blApplyLogChartViewControls(); blRenderLogLegends(); blBindLogChartEvents(); blRenderChartsOnly();', ctx);
  assert.ok(stats.strokeCount > 0);
  assert.ok(stats.fillCount > 0);
  assert.ok(stats.chart5LiveArcs >= 2);
  assert.ok(fakeElements.blLegend4.innerHTML.includes('Ánh sáng'));
  assert.ok(fakeElements.blLegend5.innerHTML.includes('Khoảng cách'));

  // Regression: when live radar says empty (radar: false), Chart 5 must NOT draw a stale presence live dot
  stats.chart5LiveArcs = 0;
  vm.runInContext('blLastStatus = ' + JSON.stringify({
    lamp: 0, fan: false, radar: false, dist: 0,
    room: { valid: true, hasTemp: true, temp: 28.9, hum: 55, co2: 810, vemlOk: true, lux: 14.5 },
  }) + '; blRenderChartsOnly();', ctx);
  assert.equal(stats.chart5LiveArcs, 0);
});

test('blMergeLogRows deduplicates by timestamp and sorts chronologically', () => {
  const ctx = createBedlightLogsSandbox();
  const a = ctx.blParseSleepCsv([
    'Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux',
    '2026-12-22 10:00:00,28.0,70,0,NONE,0,0,0,29.0,50,600,0,0,10.0',
    '2026-12-23 10:00:00,27.0,72,5,STATIC_SLEEP,100,10,1,28.0,52,700,3,2,1.0',
  ].join('\n'));
  const b = ctx.blParseSleepCsv([
    'Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux',
    '2026-12-23 10:00:00,27.0,72,5,STATIC_SLEEP,100,10,1,28.5,53,710,4,2,1.5',
    '2026-12-24 10:00:00,29.0,68,0,MOVING,120,80,1,30.0,48,800,20,0,50.0',
  ].join('\n'));
  const merged = ctx.blMergeLogRows(a, b);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].ts, '2026-12-22 10:00:00');
  assert.equal(merged[1].ts, '2026-12-23 10:00:00');
  assert.equal(merged[1].roomT, 28.5); // later chunk wins on duplicate ts
  assert.equal(merged[2].ts, '2026-12-24 10:00:00');
});

test('blSelectDailyDatesForSpan picks needed dates up to 14 days for 3n/7n/all and none for 24g', () => {
  const ctx = createBedlightLogsSandbox();
  const avail = Array.from({ length: 16 }, (_, i) => `2026-12-${String(9 + i).padStart(2, '0')}`); // 09..24
  assert.deepEqual([...ctx.blSelectDailyDatesForSpan(avail, 1440)], []);
  assert.deepEqual([...ctx.blSelectDailyDatesForSpan(avail, 4320)], ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  assert.equal(ctx.blSelectDailyDatesForSpan(avail, 10080).length, 8);
  assert.equal(ctx.blSelectDailyDatesForSpan(avail, 0).length, 14);
  assert.equal(ctx.blSelectDailyDatesForSpan(avail, 0)[0], '2026-12-11');
});

test('blLoadLogs lazy-loads /logs_daily on Firebase only when span > 24g and caches historical days', async () => {
  const fetched = [];
  const hdr = 'Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux';
  const liveCsv = `${hdr}\n2026-12-24 08:00:00,28,70,0,NONE,0,0,0,29.0,50,600,0,0,10`;
  const day22 = `${hdr}\n2026-12-22 08:00:00,27,71,0,NONE,0,0,0,27.5,52,650,0,0,8`;
  const day23 = `${hdr}\n2026-12-23 08:00:00,26,73,0,NONE,0,0,0,26.8,54,700,0,0,5`;
  const ctx = createBedlightLogsSandbox();
  ctx.getBedlightTransportMode = () => 'firebase';
  ctx.blGetFirebaseBase = () => 'https://fb.test/ee_lab_v2/bedlight';
  ctx.blFetchWithTimeout = async (url) => {
    fetched.push(url);
    if (url.endsWith('/logs.json')) return { ok: true, json: async () => ({ csv: liveCsv, sessions: '' }) };
    if (url.endsWith('/logs_daily.json?shallow=true')) return { ok: true, json: async () => ({ '2026-12-22': true, '2026-12-23': true, '2026-12-24': true }) };
    if (url.includes('/logs_daily/2026-12-22.json')) return { ok: true, json: async () => ({ csv: day22 }) };
    if (url.includes('/logs_daily/2026-12-23.json')) return { ok: true, json: async () => ({ csv: day23 }) };
    if (url.includes('/logs_daily/2026-12-24.json')) return { ok: true, json: async () => ({ csv: liveCsv }) };
    return { ok: false, json: async () => null };
  };
  const spanEl = { value: '1440' };
  ctx.blEl = (id) => (id === 'blLogSpan' ? spanEl : null);

  // 24g: MUST NOT touch logs_daily
  await ctx.blLoadLogs();
  assert.equal(fetched.some(u => u.includes('logs_daily')), false);
  assert.equal(ctx.readState().blCachedLogs.length, 1);

  // 7n: fetches logs_daily shallow + missing daily chunks and merges
  spanEl.value = '10080';
  fetched.length = 0;
  await ctx.blLoadLogs();
  assert.ok(fetched.some(u => u.includes('logs_daily.json?shallow=true')));
  assert.ok(fetched.some(u => u.includes('2026-12-22.json')));
  assert.ok(fetched.some(u => u.includes('2026-12-23.json')));
  assert.equal(ctx.readState().blCachedLogs.length, 3);

  // Reload 7n: historical days (22, 23) MUST hit cache (not re-fetched)
  fetched.length = 0;
  await ctx.blLoadLogs();
  assert.equal(fetched.some(u => u.includes('2026-12-22.json')), false);
  assert.equal(fetched.some(u => u.includes('2026-12-23.json')), false);
});

test('drag zoom computes normalized range, rejects tiny drags, filters rows, and hides live dot on history', () => {
  const ctx = createBedlightLogsSandbox();
  const rows = [
    { ts: '2026-12-24 00:00:00', roomT: 26, outT: 25, roomH: 60, outH: 70, rain: 0, co2: 500, occ: false, rDist: 0, moveEng: 0, lampBr: 0, lampPct: 0, lamp: false, fan: false, lux: 0 },
    { ts: '2026-12-24 01:00:00', roomT: 27, outT: 25, roomH: 58, outH: 70, rain: 0, co2: 600, occ: true, rDist: 100, moveEng: 5, lampBr: 0, lampPct: 0, lamp: false, fan: false, lux: 1 },
    { ts: '2026-12-24 02:00:00', roomT: 28, outT: 25, roomH: 55, outH: 70, rain: 0, co2: 700, occ: true, rDist: 100, moveEng: 5, lampBr: 0, lampPct: 0, lamp: false, fan: false, lux: 1 },
    { ts: '2026-12-24 03:00:00', roomT: 29, outT: 25, roomH: 52, outH: 70, rain: 0, co2: 800, occ: true, rDist: 100, moveEng: 5, lampBr: 0, lampPct: 0, lamp: false, fan: false, lux: 1 },
    { ts: '2026-12-24 04:00:00', roomT: 30, outT: 25, roomH: 50, outH: 70, rain: 0, co2: 900, occ: false, rDist: 0, moveEng: 0, lampBr: 0, lampPct: 0, lamp: false, fan: false, lux: 10 },
  ];

  // Tiny drag (< 6px) must be ignored
  assert.equal(ctx.blComputeZoomRangeFromDrag(rows, 100, 104, 400, 48), null);

  // Right-to-left drag selects middle window cleanly
  const zr = ctx.blComputeZoomRangeFromDrag(rows, 348, 148, 400, 48);
  assert.ok(zr && zr.startTs === '2026-12-24 01:00:00' && zr.endTs === '2026-12-24 03:00:00');

  const zoomed = ctx.blFilterRowsByZoom(rows, zr);
  assert.equal(zoomed.length, 3);
  assert.equal(zoomed[0].ts, '2026-12-24 01:00:00');
  assert.equal(zoomed[2].ts, '2026-12-24 03:00:00');

  // Historical zoom does NOT include latest sample
  assert.equal(ctx.blIsRowsShowingLatest(zoomed, rows), false);
  assert.equal(ctx.blIsRowsShowingLatest(rows, rows), true);

  // Changing span resets zoom
  vm.runInContext('blLogZoomRange = { startMs: 1, endMs: 2, startTs: "a", endTs: "b" };', ctx);
  ctx.blSetLogSpan(1440);
  assert.equal(vm.runInContext('blLogZoomRange', ctx), null);
});

test('blLoadLogs does not poison daily cache on non-OK HTTP responses', async () => {
  const hdr = 'Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux';
  const liveCsv = `${hdr}\n2026-12-24 08:00:00,28,70,0,NONE,0,0,0,29.0,50,600,0,0,10`;
  const day22Csv = `${hdr}\n2026-12-22 08:00:00,27,71,0,NONE,0,0,0,27.5,52,650,0,0,8`;
  let day22Calls = 0;
  let failDay22 = true;
  const ctx = createBedlightLogsSandbox();
  ctx.getBedlightTransportMode = () => 'firebase';
  ctx.blGetFirebaseBase = () => 'https://fb.test/ee_lab_v2/bedlight';
  ctx.blEl = (id) => (id === 'blLogSpan' ? { value: '10080' } : null);
  ctx.blFetchWithTimeout = async (url) => {
    if (url.endsWith('/logs.json')) return { ok: true, json: async () => ({ csv: liveCsv, sessions: '' }) };
    if (url.endsWith('/logs_daily.json?shallow=true')) return { ok: true, json: async () => ({ '2026-12-22': true }) };
    if (url.includes('/logs_daily/2026-12-22.json')) {
      day22Calls++;
      if (failDay22) return { ok: false, status: 503, json: async () => ({ error: 'unavailable' }) };
      return { ok: true, json: async () => ({ csv: day22Csv }) };
    }
    return { ok: false, status: 404, json: async () => null };
  };

  await ctx.blLoadLogs();
  assert.equal(ctx.readState().blCachedLogs.length, 1);
  assert.equal(day22Calls, 1);

  // Recovery: failed response must NOT have been cached as empty
  failDay22 = false;
  await ctx.blLoadLogs();
  assert.equal(day22Calls, 2);
  assert.equal(ctx.readState().blCachedLogs.length, 2);
});

test('blLoadLogs ignores stale in-flight responses after blClearLogs', async () => {
  const hdr = 'Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm,MoveEng,SleepState,RoomLux';
  const liveCsv = `${hdr}\n2026-12-24 08:00:00,28,70,0,NONE,0,0,0,29.0,50,600,0,0,10`;
  let resolveSlowFetch = null;
  const ctx = createBedlightLogsSandbox();
  ctx.confirm = () => true;
  ctx.blPostForm = async () => ({});
  ctx.getBedlightTransportMode = () => 'firebase';
  ctx.blGetFirebaseBase = () => 'https://fb.test/ee_lab_v2/bedlight';
  ctx.blEl = (id) => (id === 'blLogSpan' ? { value: '1440' } : null);
  ctx.blFetchWithTimeout = (url) => {
    if (url.endsWith('/logs.json')) {
      return new Promise(res => {
        resolveSlowFetch = () => res({ ok: true, json: async () => ({ csv: liveCsv, sessions: '' }) });
      });
    }
    return Promise.resolve({ ok: false, json: async () => null });
  };

  const loadPromise = ctx.blLoadLogs();
  await ctx.blClearLogs();
  assert.equal(ctx.readState().blCachedLogs.length, 0);

  // Stale response resolves after clear — MUST NOT resurrect logs
  resolveSlowFetch();
  await loadPromise;
  assert.equal(ctx.readState().blCachedLogs.length, 0);
});
