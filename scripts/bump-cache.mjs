#!/usr/bin/env node
// Atomic PWA cache version bumper for sw.js, index.html, and js/lazy_loader.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const setIdx = args.indexOf('--set');
const explicitVer = setIdx !== -1 ? Number(args[setIdx + 1]) : null;

const swPath = path.join(rootDir, 'sw.js');
const indexPath = path.join(rootDir, 'index.html');
const lazyPath = path.join(rootDir, 'js', 'lazy_loader.js');

const swSrc = fs.readFileSync(swPath, 'utf8');
const cacheMatch = swSrc.match(/const\s+CACHE_NAME\s*=\s*['"]ee-bedlight-pwa-v(\d+)['"]/);
if (!cacheMatch) {
  console.error('Could not find CACHE_NAME in sw.js');
  process.exit(1);
}

const currentVer = Number(cacheMatch[1]);
const nextVer = explicitVer && Number.isFinite(explicitVer) ? explicitVer : currentVer + 1;

if (checkOnly) {
  const indexSrc = fs.readFileSync(indexPath, 'utf8');
  const lazySrc = fs.existsSync(lazyPath) ? fs.readFileSync(lazyPath, 'utf8') : '';
  const expected = String(currentVer);
  const vMatches = [...indexSrc.matchAll(/\?v=([A-Za-z0-9._-]+)/g)].map((m) => m[1]);
  const lazyMatch = lazySrc.match(/EE_ASSET_VER\s*=\s*['"]([^'"]+)['"]/);
  const stale = vMatches.filter((v) => v !== expected);
  if (stale.length > 0 || (lazyMatch && lazyMatch[1] !== expected)) {
    console.error(`Version drift detected vs sw.js v${expected}:`, { stale, lazyVer: lazyMatch?.[1] });
    process.exit(1);
  }
  console.log(`Cache versions consistent at v${expected} (${vMatches.length} index.html assets).`);
  process.exit(0);
}

const verStr = String(nextVer);
const newSw = swSrc.replace(
  /const\s+CACHE_NAME\s*=\s*['"]ee-bedlight-pwa-v\d+['"]/,
  `const CACHE_NAME = 'ee-bedlight-pwa-v${verStr}'`
);
fs.writeFileSync(swPath, newSw, 'utf8');

const indexSrc = fs.readFileSync(indexPath, 'utf8');
const newIndex = indexSrc.replace(/\?v=[A-Za-z0-9._-]+/g, `?v=${verStr}`);
fs.writeFileSync(indexPath, newIndex, 'utf8');

if (fs.existsSync(lazyPath)) {
  const lazySrc = fs.readFileSync(lazyPath, 'utf8');
  const newLazy = lazySrc.replace(
    /window\.EE_ASSET_VER\s*=\s*['"][^'"]+['"]/,
    `window.EE_ASSET_VER = '${verStr}'`
  );
  fs.writeFileSync(lazyPath, newLazy, 'utf8');
}

console.log(`Bumped PWA cache & asset query strings: v${currentVer} -> v${verStr}`);
