import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resolveSibling = (...parts) => {
  const unified = path.resolve(rootDir, '..', ...parts);
  if (fs.existsSync(unified)) return unified;
  const legacyParts = parts[0] === 'esp32s3-fft' ? ['esp32s3 fft', ...parts.slice(1)] : parts;
  return path.resolve(rootDir, '..', '..', 'Documents', 'PlatformIO', 'Projects', ...legacyParts);
};
const bedProtoPath = resolveSibling('bedlight', 'include', 'EspNowLink.h');
const fftProtoPath = resolveSibling('esp32s3-fft', 'include', 'EspNowLink.h');
const bedAppTypesPath = resolveSibling('bedlight', 'include', 'AppTypes.h');

test('Service Worker APP_SHELL, lazy bundles, and cache query versions stay synced', () => {
  const swSrc = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const lazySrc = fs.readFileSync(path.join(rootDir, 'js', 'lazy_loader.js'), 'utf8');

  const verMatch = swSrc.match(/const\s+CACHE_NAME\s*=\s*['"]ee-bedlight-pwa-v(\d+)['"]/);
  assert.ok(verMatch, 'Missing CACHE_NAME in sw.js');
  const ver = verMatch[1];

  const vParams = [...indexSrc.matchAll(/\?v=([A-Za-z0-9._-]+)/g)].map((m) => m[1]);
  assert.ok(vParams.length >= 10, 'Expected versioned local script/css tags in index.html');
  for (const vp of vParams) {
    assert.equal(vp, ver, `Asset query ?v=${vp} in index.html must match sw.js v${ver}`);
  }

  const lazyVerMatch = lazySrc.match(/EE_ASSET_VER\s*=\s*['"]([^'"]+)['"]/);
  assert.equal(lazyVerMatch?.[1], ver, `EE_ASSET_VER in js/lazy_loader.js must match sw.js v${ver}`);

  assert.ok(!indexSrc.includes('cdn.tailwindcss.com'), 'Tailwind CDN script must be removed');
  assert.ok(!indexSrc.includes('unpkg.com/lucide@latest'), 'Unpinned Lucide CDN script must be removed');
  assert.ok(fs.existsSync(path.join(rootDir, 'css', 'tailwind.min.css')), 'Missing compiled css/tailwind.min.css');
  assert.ok(fs.existsSync(path.join(rootDir, 'vendor', 'lucide.min.js')), 'Missing vendor/lucide.min.js');

  const eagerScripts = [...indexSrc.matchAll(/<script\s+src="([^"?]+)\?v=/g)].map((m) => './' + m[1]);
  const lazyScripts = [...lazySrc.matchAll(/['"](js\/[a-zA-Z0-9_]+\.js)['"]/g)].map((m) => './' + m[1]);
  for (const asset of ['./css/tailwind.min.css', './vendor/lucide.min.js', ...eagerScripts, ...lazyScripts]) {
    assert.ok(swSrc.includes(`'${asset}'`), `sw.js APP_SHELL is missing ${asset}`);
  }
});

test('Tracked frontend files contain no personal GPS coordinates, hardcoded Wi-Fi passwords, or legacy :5000 gateway links', () => {
  const filesToCheck = ['index.html', ...fs.readdirSync(path.join(rootDir, 'js')).map((f) => path.join('js', f))];
  const forbiddenPatterns = [
    /10\.7492/,
    /106\.6425/,
    /192\.168\.100\.205/,
    /192\.168\.100\.145/,
    /\/api\/bedlight\//,
    /\/api\/tunnel\/config/,
  ];
  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.equal(pat.test(content), false, `Forbidden pattern ${pat} found in ${rel}`);
    }
  }
});

test('Cross-repo EspNowLink.h parity and BL_ACTIONS sync with firmware', (t) => {
  if (!fs.existsSync(bedProtoPath) || !fs.existsSync(fftProtoPath) || !fs.existsSync(bedAppTypesPath)) {
    t.skip('Sibling firmware repos not present at relative path');
    return;
  }
  const hBed = createHash('sha256').update(fs.readFileSync(bedProtoPath)).digest('hex');
  const hFft = createHash('sha256').update(fs.readFileSync(fftProtoPath)).digest('hex');
  assert.equal(hBed, hFft, 'EspNowLink.h differs between bedlight and esp32s3 fft');

  const bedlightJs = fs.readFileSync(path.join(rootDir, 'js', 'bedlight.js'), 'utf8');
  const appTypes = fs.readFileSync(bedAppTypesPath, 'utf8');
  const blBlockMatch = bedlightJs.match(/const BL_ACTIONS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(blBlockMatch, 'BL_ACTIONS not found in js/bedlight.js');
  const jsIds = [...blBlockMatch[1].matchAll(/id:\s*(\d+)/g)].map((m) => Number(m[1]));
  const cppIds = new Set([...appTypes.matchAll(/ACT_ID_[A-Z0-9_]+\s*=\s*(\d+)/g)].map((m) => Number(m[1])));
  for (const id of jsIds) {
    assert.ok(cppIds.has(id), `BL_ACTIONS id ${id} missing from bedlight ButtonActionId`);
  }
});
