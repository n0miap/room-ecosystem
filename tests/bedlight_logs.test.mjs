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
