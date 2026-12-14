import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toolsSrc = fs.readFileSync(path.join(rootDir, 'js', 'bedlight_tools.js'), 'utf8');

function createLuxToolsSandbox() {
  const sandbox = {
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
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
    document: { getElementById: () => null, addEventListener: () => {} },
    window: { addEventListener: () => {} },
    blEl: () => null,
    blCurrentApp: 'inventory',
    blSubTab: 0
  };
  vm.createContext(sandbox);
  vm.runInContext(
    toolsSrc + '\n;this.BL_LUX_LAMP_PRESETS = BL_LUX_LAMP_PRESETS; this.BL_LUX_FFT_PRESETS = BL_LUX_FFT_PRESETS; this.BL_LUX_LAMP_NIGHT_PRESETS = BL_LUX_LAMP_NIGHT_PRESETS; this.BL_LUX_FFT_NIGHT_PRESETS = BL_LUX_FFT_NIGHT_PRESETS;',
    sandbox,
    { filename: 'bedlight_tools.js' }
  );
  return sandbox;
}

test('Log-Lux curve evaluation matches endpoints and logarithmic midpoints', () => {
  const sb = createLuxToolsSandbox();
  const lampPts = sb.BL_LUX_LAMP_PRESETS.log_std.pts;
  assert.equal(sb.blEvalLogLuxCurve(0, lampPts), 100);
  assert.equal(sb.blEvalLogLuxCurve(5, lampPts), 92);
  assert.equal(sb.blEvalLogLuxCurve(120, lampPts), 0);
  assert.equal(sb.blEvalLogLuxCurve(500, lampPts), 0);

  // Midpoint in log1p space between 5 and 20: expm1((log1p(5)+log1p(20))/2) ~ 10.225 -> ~80%
  const midLux = Math.expm1((Math.log1p(5) + Math.log1p(20)) / 2);
  const midPct = sb.blEvalLogLuxCurve(midLux, lampPts);
  assert.ok(Math.abs(midPct - 80) < 0.01, `Expected 80%, got ${midPct}`);

  const fftPts = sb.BL_LUX_FFT_PRESETS.cie_std.pts;
  assert.equal(sb.blEvalLogLuxCurve(0, fftPts), 12);
  assert.equal(sb.blEvalLogLuxCurve(600, fftPts), 100);
  assert.equal(sb.blEvalLogLuxCurve(1200, fftPts), 100);
});

test('Lux curve string parser clamps, sorts, and formats round-trip', () => {
  const sb = createLuxToolsSandbox();
  const parsed = JSON.parse(JSON.stringify(sb.blParseLuxCurveStr('200:80, 0:10, 50:150, 10:-5, 7000:40')));
  assert.equal(parsed.length, 5);
  assert.deepEqual(parsed[0], [0, 10]);
  assert.deepEqual(parsed[1], [10, 0]);
  assert.deepEqual(parsed[2], [50, 100]);
  assert.deepEqual(parsed[3], [200, 80]);
  assert.deepEqual(parsed[4], [5000, 40]);
  assert.equal(sb.blFormatLuxCurveStr(parsed), '0:10,10:0,50:100,200:80,5000:40');

  const fb = sb.blParseLuxCurveStr('bad-input', sb.BL_LUX_FFT_PRESETS.cie_std.pts);
  assert.equal(sb.blFormatLuxCurveStr(fb), '0:12,5:28,30:55,150:82,600:100');
});

test('Lux learning sample point parser validates, clamps, and ignores malformed tokens', () => {
  const sb = createLuxToolsSandbox();
  const pts = JSON.parse(JSON.stringify(sb.blParseLuxLearnPts('L:12:75, F:45:60, X:10:10, L:abc:20, F:9000:150')));
  assert.deepEqual(pts, [
    { kind: 'lamp', lux: 12, pct: 75 },
    { kind: 'fft', lux: 45, pct: 60 },
    { kind: 'fft', lux: 5000, pct: 100 }
  ]);
  assert.equal(JSON.stringify(sb.blParseLuxLearnPts('')), '[]');
});

test('Variable-length 6-point and 8-point curves parse, sort, evaluate, and round-trip', () => {
  const sb = createLuxToolsSandbox();
  const c6 = JSON.parse(JSON.stringify(sb.blParseLuxCurveStr('0:100, 12:85, 5:92, 20:68, 60:30, 120:0')));
  assert.equal(c6.length, 6);
  assert.deepEqual(c6[2], [12, 85]);
  assert.equal(sb.blEvalLogLuxCurve(12, c6), 85);
  assert.equal(sb.blFormatLuxCurveStr(c6), '0:100,5:92,12:85,20:68,60:30,120:0');

  const c8 = JSON.parse(JSON.stringify(sb.blParseLuxCurveStr('0:10,2:20,5:30,15:40,40:55,100:70,300:88,800:100')));
  assert.equal(c8.length, 8);
  assert.equal(sb.blEvalLogLuxCurve(300, c8), 88);
  assert.equal(sb.blEvalLogLuxCurve(1200, c8), 100);
});

test('Day and Night Lux curve profiles hydrate, switch, and evaluate independently', () => {
  const sb = createLuxToolsSandbox();
  assert.equal(sb.BL_LUX_LAMP_NIGHT_PRESETS.night_std.pts[0][1], 38);
  assert.equal(sb.BL_LUX_FFT_NIGHT_PRESETS.night_std.pts[4][1], 65);
  sb.blHydrateLuxCurves(
    '0:100,5:92,20:68,60:30,120:0',
    '0:12,5:28,30:55,150:82,600:100',
    '0:35,5:28,20:18,60:6,120:0',
    '0:8,5:16,30:28,150:42,600:55'
  );
  sb.blSelectLuxCurvePeriod('day', false);
  assert.equal(sb.blEvalLogLuxCurve(0, sb.blCurLuxCurves().lamp), 100);
  sb.blSelectLuxCurvePeriod('night', true);
  assert.equal(sb.blEvalLogLuxCurve(0, sb.blCurLuxCurves().lamp), 35);
  assert.equal(sb.blEvalLogLuxCurve(600, sb.blCurLuxCurves().fft), 55);
});
