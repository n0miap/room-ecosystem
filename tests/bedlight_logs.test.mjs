import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bedlightSrc = fs.readFileSync(path.join(rootDir, 'js', 'bedlight.js'), 'utf8');
const logsSrc = fs.readFileSync(path.join(rootDir, 'js', 'bedlight_logs.js'), 'utf8');

function createBedlightLogsSandbox({ sleepCsv = '', sessionsCsv = '' } = {}) {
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
