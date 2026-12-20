import { CORS_HEADERS, SCRAPE_HEADERS, jsonRes, decodeHtml, cleanText, stripAccents, cleanUrl } from '../lib/http.js';

const ELECTRONICS_WP_SITES = [
  'https://microcontrollerslab.com',
  'https://how2electronics.com',
  'https://lastminuteengineers.com',
  'https://randomnerdtutorials.com',
  'https://www.eleccircuit.com',
  'https://solderingmind.com',
  'https://deepbluembedded.com',
];

const PINOUT_BAD_URL_RE = /\b(logo|avatar|favicon|meme|wallpaper|banner|advert|icon-?16|sprite|emoji|cat-|teams)\b/i;
const PINOUT_SHOP_NOISE_RE = /(alicdn|aliexpress|susercontent|shopee|lazada|ebay|amazon|tokopedia|dhgate|banggood|\b\d+\s*pcs\b|lot\s+of\s+\d+)/i;
const TRUSTED_PINOUT_DOMAINS_RE = /(microcontrollerslab|how2electronics|lastminuteengineers|randomnerdtutorials|eleccircuit|solderingmind|deepbluembedded|components101|circuitdigest|electronicwings|wikimedia|wikipedia|ti\.com|espressif|allaboutcircuits|elprocus|playwithcircuit|rgelectrics|bettlink|jlcpcb|analog\.com)/i;

export function buildComponentAliases(name = '') {
  const raw = String(name || '').trim();
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const out = [];
  const push = (val) => {
    const clean = String(val || '').trim();
    if (clean.length >= 2 && !out.includes(clean)) out.push(clean);
  };
  push(raw.toLowerCase());
  push(compact.toLowerCase());
  const noPrefix = compact.replace(/^(SN|MC|HD|DM|TC|HCF|HEF|MM|CD)(?=74|40|45)/, '');
  if (noPrefix !== compact) push(noPrefix.toLowerCase());
  const noSuffix = noPrefix.replace(/(?:N|P|D|DR|CN|CP|DT|PW)$/, '');
  if (noSuffix.length >= 3 && noSuffix !== noPrefix) push(noSuffix.toLowerCase());
  return out;
}

function scorePinoutCandidate(title, imgUrl, pageUrl, name, pkg = '', requireDiagramWord = false) {
  const urlStr = cleanUrl(imgUrl);
  if (!urlStr || !urlStr.startsWith('http') || PINOUT_BAD_URL_RE.test(urlStr) || PINOUT_BAD_URL_RE.test(title || '')) {
    return null;
  }

  const hayRaw = `${title || ''} ${urlStr} ${pageUrl || ''}`.toLowerCase();
  const hayCompact = hayRaw.replace(/[^a-z0-9]/g, '');
  const aliases = buildComponentAliases(name);

  let aliasMatched = false;
  let exactMatched = false;
  for (let i = 0; i < aliases.length; i++) {
    const al = aliases[i];
    const alCompact = al.replace(/[^a-z0-9]/g, '');
    if (!alCompact) continue;
    if (hayRaw.includes(al) || hayCompact.includes(alCompact)) {
      aliasMatched = true;
      if (i === 0) exactMatched = true;
      break;
    }
  }
  if (!aliasMatched) return null;

  const hasPinoutWord = /pin[\s\-_]?out|pin[\s\-_]?diagram|pin[\s\-_]?config|pin[\s\-_]?desc|pin[\s\-_]?map|so-do-chan|sơ đồ chân/i.test(hayRaw);
  const hasDiagramWord = /diagram|schematic|dip|package|chip|\bic\b|layout|gpio/i.test(hayRaw);
  if (requireDiagramWord && !hasPinoutWord && !hasDiagramWord) return null;

  let score = exactMatched ? 50 : 35;
  if (hasPinoutWord) score += 65;
  if (hasDiagramWord) score += 25;

  const pkgLo = String(pkg || '').toLowerCase();
  if (/\bdip\b/.test(pkgLo)) {
    if (/\bdip\b|dip[\-_]?\d+/i.test(hayRaw)) score += 25;
    if (/\b(smd|sop|soic|tssop|qfp)\b/i.test(hayRaw) && !/\bdip\b/i.test(hayRaw)) score -= 20;
  } else if (/\b(smd|sop|soic|tssop|qfp)\b/.test(pkgLo)) {
    if (/\b(smd|sop|soic|tssop|qfp)\b/i.test(hayRaw)) score += 25;
    if (/\bdip\b/i.test(hayRaw)) score -= 20;
  }

  if (TRUSTED_PINOUT_DOMAINS_RE.test(`${urlStr} ${pageUrl || ''}`)) score += 20;
  if (PINOUT_SHOP_NOISE_RE.test(`${title || ''} ${urlStr} ${pageUrl || ''}`)) score -= 75;
  return score;
}

async function fetchWpSitePinouts(site, searchQuery, name, pkg, requireDiagramWord = false) {
  try {
    const r = await fetch(
      `${site}/wp-json/wp/v2/media?search=${encodeURIComponent(searchQuery)}&per_page=5`,
      { headers: SCRAPE_HEADERS, signal: AbortSignal.timeout(4500) }
    );
    if (!r.ok) return [];
    const data = await r.json().catch(() => null);
    if (!Array.isArray(data)) return [];
    const out = [];
    for (const item of data) {
      const link = cleanUrl(item?.source_url || '');
      if (!link || !/\.(png|jpg|jpeg|webp|gif|svg)(?:\?|$)/i.test(link)) continue;
      const thumb = cleanUrl(
        item?.media_details?.sizes?.medium?.source_url ||
          item?.media_details?.sizes?.medium_large?.source_url ||
          link
      );
      const title = cleanText(item?.title?.rendered || item?.alt_text || name);
      const pageUrl = cleanUrl(item?.link || '');
      const score = scorePinoutCandidate(title, link, pageUrl, name, pkg, requireDiagramWord);
      if (score !== null) {
        out.push({ link, thumb, orig_link: link, title, score, source: site.replace(/^https?:\/\/(?:www\.)?/, '') });
      }
    }
    return out;
  } catch (_) {
    return [];
  }
}

async function fetchBingPinouts(name, pkg) {
  const query = `${name} ${pkg} pinout diagram`.trim();
  try {
    const bingUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&FORM=HDRSC2`;
    const r = await fetch(bingUrl, { headers: SCRAPE_HEADERS, signal: AbortSignal.timeout(5500) });
    if (!r.ok) return [];
    const page = await r.text();
    const out = [];
    const re = /m="(\{[^"]+\})"/g;
    let match;
    while ((match = re.exec(page)) !== null && out.length < 15) {
      try {
        const data = JSON.parse(decodeHtml(match[1]));
        const turl = data.turl || '';
        const murl = cleanUrl(data.murl || '');
        const purl = cleanUrl(data.purl || '');
        const title = cleanText(data.t || name);
        const score = scorePinoutCandidate(title, murl, purl, name, pkg, false);
        if (score === null) continue;

        let reliableHd = murl;
        let thumb = turl || murl;
        if (turl && turl.includes('mm.bing.net')) {
          const base = turl.replace(/&pid=.*/, '');
          reliableHd = `${base}&w=800&h=800&c=7&rs=1&p=0`;
          thumb = `${base}&w=200&h=200&c=7&rs=1&p=0`;
        }
        if (reliableHd && reliableHd.startsWith('http')) {
          out.push({ link: reliableHd, thumb, orig_link: murl, title, score, source: 'bing' });
        }
      } catch (_) {}
    }
    return out;
  } catch (_) {
    return [];
  }
}

async function fetchWikimediaPinouts(name, pkg) {
  const queries = [`${name} pinout`, name];
  const out = [];
  for (const q of queries) {
    try {
      const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|thumburl&iiurlwidth=800&format=json`;
      const r = await fetch(wikiUrl, { headers: SCRAPE_HEADERS, signal: AbortSignal.timeout(5000) });
      if (!r.ok) continue;
      const data = await r.json();
      const pages = data?.query?.pages || {};
      for (const key of Object.keys(pages)) {
        const info = pages[key]?.imageinfo?.[0];
        if (!info) continue;
        const imgUrl = cleanUrl(info.thumburl || info.url);
        const orig = cleanUrl(info.url || imgUrl);
        const title = cleanText(pages[key].title || name).replace(/^File:/i, '');
        const score = scorePinoutCandidate(title, orig, '', name, pkg, q === name);
        if (score !== null && imgUrl) {
          out.push({ link: imgUrl, thumb: imgUrl, orig_link: orig, title, score, source: 'wikimedia' });
        }
      }
      if (out.length > 0) break;
    } catch (_) {}
  }
  return out;
}

export async function findBestJlcpcbComponents(name, pkg = '') {
  try {
    const r = await fetch(
      'https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList',
      {
        method: 'POST',
        headers: { ...SCRAPE_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: String(name || '').trim(), pageSize: 8, currentPage: 1 }),
        signal: AbortSignal.timeout(7500),
      }
    );
    if (!r.ok) return [];
    const data = await r.json().catch(() => null);
    const list = data?.data?.componentPageInfo?.list || [];
    const aliases = buildComponentAliases(name);
    const pkgLo = String(pkg || '').toLowerCase();
    const cands = [];

    for (const item of list) {
      const lcsc = String(item?.componentCode || '').trim().toUpperCase();
      if (!lcsc) continue;
      const model = cleanText(item?.componentModelEn || '');
      const brand = cleanText(item?.componentBrandEn || '');
      const pkgSpec = cleanText(item?.componentSpecificationEn || '');
      const mCompact = model.toLowerCase().replace(/[^a-z0-9]/g, '');

      const matched = aliases.some((al) => {
        const c = al.replace(/[^a-z0-9]/g, '');
        return c && mCompact.includes(c);
      });
      if (!matched) continue;

      let score = 80;
      if (mCompact === aliases[0]?.replace(/[^a-z0-9]/g, '')) score += 30;
      if (MAJOR_SEMI_BRANDS_RE.test(brand)) score += 30;
      const pkgTarget = `${pkgSpec} ${model}`;
      if (/\bdip\b/.test(pkgLo)) {
        if (/\bdip\b/i.test(pkgTarget)) score += 45;
        else if (/\b(so|sop|soic|tssop|qfn)\b/i.test(pkgTarget)) score -= 25;
      }
      if (/\b(smd|sop|soic)\b/.test(pkgLo)) {
        if (/\b(so|sop|soic|tssop)\b/i.test(pkgTarget)) score += 45;
        else if (/\bdip\b/i.test(pkgTarget)) score -= 25;
      }
      cands.push({ lcsc, model, brand, pkgSpec, score });
    }
    return cands.sort((a, b) => b.score - a.score).slice(0, 3);
  } catch (_) {
    return [];
  }
}

const _easyEdaPinCache = new Map();

export async function fetchEasyEdaPins(lcscCode) {
  const code = String(lcscCode || '').trim().toUpperCase();
  if (!/^C\d+$/i.test(code)) return null;
  if (_easyEdaPinCache.has(code)) return _easyEdaPinCache.get(code);
  try {
    const r = await fetch(`https://easyeda.com/api/products/${code}/components?version=6.4.19.5`, {
      headers: SCRAPE_HEADERS,
      signal: AbortSignal.timeout(7500),
    });
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    const res = d?.result;
    const shapes = res?.dataStr?.shape;
    if (!Array.isArray(shapes)) return null;

    const pinMap = new Map();
    for (const s of shapes) {
      if (typeof s !== 'string' || !s.startsWith('P~')) continue;
      const segs = s.split('^^');
      const s0 = (segs[0] || '').split('~');
      const s3 = (segs[3] || '').split('~');
      const s4 = (segs[4] || '').split('~');
      const num = cleanText(s0[3] || s4[4] || '');
      const pname = cleanText(s3[4] || num || '');
      if (num && !pinMap.has(num)) {
        pinMap.set(num, { num, name: pname || `PIN${num}` });
      }
    }
    if (pinMap.size < 2) return null;
    const pins = Array.from(pinMap.values());
    const allInt = pins.every((p) => /^\d+$/.test(p.num));
    if (allInt) {
      pins.sort((a, b) => parseInt(a.num, 10) - parseInt(b.num, 10));
    }
    const result = { title: cleanText(res?.title || code), pins };
    if (_easyEdaPinCache.size >= 200) {
      const oldestKey = _easyEdaPinCache.keys().next().value;
      if (oldestKey !== undefined) _easyEdaPinCache.delete(oldestKey);
    }
    _easyEdaPinCache.set(code, result);
    return result;
  } catch (_) {
    return null;
  }
}

function escapeXml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function classifyPinRoleColors(pinName = '') {
  const u = String(pinName || '').toUpperCase().trim();
  if (/^(VCC|VDD|V\+|VL|AVCC|PVCC|VIN|VBUS|3V3|5V|VS)$/i.test(u) || /^V(CC|DD)/.test(u)) {
    return { bg: '#fee2e2', border: '#ef4444', text: '#991b1b' };
  }
  if (/^(GND|VSS|V-|VEE|AGND|PGND|DGND|COM)$/i.test(u) || /^GND|^VSS/.test(u)) {
    return { bg: '#e2e8f0', border: '#475569', text: '#0f172a' };
  }
  if (/^(NC|DNC|N\.C\.)$/i.test(u)) {
    return { bg: '#f1f5f9', border: '#94a3b8', text: '#64748b' };
  }
  if (/CLK|SHCP|STCP|OE|MR|RST|EN|CS|IN\d*|TRIG|THRES|CONT|SET|RESET|SEL|A\d+$/i.test(u)) {
    return { bg: '#e0f2fe', border: '#0284c7', text: '#075985' };
  }
  return { bg: '#d1fae5', border: '#059669', text: '#065f46' };
}

export function renderIcPinoutSvg({ title, pkgSpec, lcsc, pins }) {
  const w = 640;
  const n = pins.length;
  const allSequential = n >= 4 && n <= 40 && n % 2 === 0 && pins.every((p, idx) => p.num === String(idx + 1));

  const headerSvg = `
    <rect x="0" y="0" width="${w}" height="100%" rx="14" fill="#ffffff"/>
    <text x="${w / 2}" y="30" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="#0f172a">${escapeXml(title || 'IC Pinout')}</text>
    <text x="${w / 2}" y="50" text-anchor="middle" font-family="Consolas, monospace" font-size="12" fill="#475569">${escapeXml(`${pkgSpec ? pkgSpec + ' • ' : ''}${n}-Pin Top View${lcsc ? ' • ' + lcsc : ''}`)}</text>
  `;

  if (allSequential) {
    const half = n / 2;
    const rowH = 34;
    const bodyTop = 72;
    const bodyH = half * rowH + 20;
    const h = bodyTop + bodyH + 34;
    const bodyW = 190;
    const bodyX = (w - bodyW) / 2;

    let rowsSvg = '';
    for (let i = 0; i < half; i++) {
      const leftPin = pins[i];
      const rightPin = pins[n - 1 - i];
      const cy = bodyTop + 26 + i * rowH;

      const lCol = classifyPinRoleColors(leftPin.name);
      const rCol = classifyPinRoleColors(rightPin.name);
      const lText = leftPin.name.length > 14 ? leftPin.name.slice(0, 13) + '…' : leftPin.name;
      const rText = rightPin.name.length > 14 ? rightPin.name.slice(0, 13) + '…' : rightPin.name;

      // Left leg + pin badge
      rowsSvg += `
        <rect x="${bodyX - 24}" y="${cy - 6}" width="24" height="12" rx="2" fill="#94a3b8"/>
        <text x="${bodyX + 16}" y="${cy + 4}" text-anchor="start" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="#e2e8f0">${escapeXml(leftPin.num)}</text>
        <rect x="${bodyX - 186}" y="${cy - 12}" width="154" height="24" rx="6" fill="${lCol.bg}" stroke="${lCol.border}" stroke-width="1.4"/>
        <text x="${bodyX - 109}" y="${cy + 4}" text-anchor="middle" font-family="Consolas, monospace" font-size="12.5" font-weight="700" fill="${lCol.text}">${escapeXml(lText)}</text>
      `;

      // Right leg + pin badge
      rowsSvg += `
        <rect x="${bodyX + bodyW}" y="${cy - 6}" width="24" height="12" rx="2" fill="#94a3b8"/>
        <text x="${bodyX + bodyW - 16}" y="${cy + 4}" text-anchor="end" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="#e2e8f0">${escapeXml(rightPin.num)}</text>
        <rect x="${bodyX + bodyW + 32}" y="${cy - 12}" width="154" height="24" rx="6" fill="${rCol.bg}" stroke="${rCol.border}" stroke-width="1.4"/>
        <text x="${bodyX + bodyW + 109}" y="${cy + 4}" text-anchor="middle" font-family="Consolas, monospace" font-size="12.5" font-weight="700" fill="${rCol.text}">${escapeXml(rText)}</text>
      `;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
      ${headerSvg}
      <rect x="${bodyX}" y="${bodyTop}" width="${bodyW}" height="${bodyH}" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
      <path d="M ${w / 2 - 18} ${bodyTop} A 18 14 0 0 0 ${w / 2 + 18} ${bodyTop}" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>
      <circle cx="${bodyX + 18}" cy="${bodyTop + 14}" r="4.5" fill="#f8fafc"/>
      <text x="${w / 2}" y="${bodyTop + bodyH / 2 + 4}" text-anchor="middle" font-family="Consolas, monospace" font-size="13" font-weight="700" fill="#64748b">${escapeXml(title.slice(0, 14))}</text>
      ${rowsSvg}
      <text x="${w / 2}" y="${h - 10}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" fill="#64748b">Generated from EasyEDA / LCSC Official Symbol • EE Lab Inventory</text>
    </svg>`;
  }

  // Fallback Grid Layout (TO-220, SOT-23, MCUs > 40 pins, odd pinouts)
  const shown = pins.slice(0, 64);
  const cols = n <= 6 ? 1 : 2;
  const rows = Math.ceil(shown.length / cols);
  const cellH = 30;
  const startY = 72;
  const h = startY + rows * cellH + 34;
  let cellsSvg = '';
  for (let i = 0; i < shown.length; i++) {
    const p = shown[i];
    const colIdx = i % cols;
    const rowIdx = Math.floor(i / cols);
    const x = cols === 1 ? 150 : (colIdx === 0 ? 36 : 330);
    const cellW = cols === 1 ? 340 : 274;
    const y = startY + rowIdx * cellH;
    const c = classifyPinRoleColors(p.name);
    cellsSvg += `
      <rect x="${x}" y="${y}" width="${cellW}" height="24" rx="6" fill="${c.bg}" stroke="${c.border}" stroke-width="1.3"/>
      <text x="${x + 12}" y="${y + 16}" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="#0f172a">#${escapeXml(p.num)}</text>
      <text x="${x + 70}" y="${y + 16}" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${c.text}">${escapeXml(p.name.slice(0, 22))}</text>
    `;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
    ${headerSvg}
    ${cellsSvg}
    <text x="${w / 2}" y="${h - 10}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" fill="#64748b">Generated from EasyEDA / LCSC Official Symbol • EE Lab Inventory</text>
  </svg>`;
}

async function fetchEasyEdaPinoutItem(name, pkg = '', workerOrigin = '') {
  if (!workerOrigin) return null;
  const cands = await findBestJlcpcbComponents(name, pkg);
  for (const cand of cands.slice(0, 2)) {
    const sym = await fetchEasyEdaPins(cand.lcsc);
    if (sym && sym.pins.length >= 2) {
      const svgUrl = `${workerOrigin}/api/pinout-svg?lcsc=${encodeURIComponent(cand.lcsc)}&name=${encodeURIComponent(cand.model || name)}&pkg=${encodeURIComponent(cand.pkgSpec || pkg)}`;
      return {
        link: svgUrl,
        thumb: svgUrl,
        orig_link: svgUrl,
        title: `${cand.model || name} Pinout Diagram (${cand.pkgSpec || sym.pins.length + '-Pin'} • EasyEDA)`,
        source: 'easyeda-svg',
        score: 142,
      };
    }
  }
  return null;
}

export async function searchPinoutImages(name, pkg = '', workerOrigin = '') {
  const cleanName = String(name || '').trim();
  if (!cleanName) return [];

  const wpPromises = ELECTRONICS_WP_SITES.map((site) =>
    fetchWpSitePinouts(site, `${cleanName} pinout`, cleanName, pkg, false)
  );
  const settled = await Promise.allSettled([
    ...wpPromises,
    fetchBingPinouts(cleanName, pkg),
    fetchWikimediaPinouts(cleanName, pkg),
    fetchEasyEdaPinoutItem(cleanName, pkg, workerOrigin),
  ]);

  const merged = [];
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue;
    if (Array.isArray(s.value)) merged.push(...s.value);
    else if (s.value && s.value.link) merged.push(s.value);
  }

  // Fallback nhẹ: quét lại 3 trang điện tử chính chỉ theo mã linh kiện nếu vòng 1 chưa ra ảnh pinout
  if (merged.length === 0) {
    const secondary = await Promise.allSettled(
      ELECTRONICS_WP_SITES.slice(0, 3).map((site) =>
        fetchWpSitePinouts(site, cleanName, cleanName, pkg, true)
      )
    );
    for (const s of secondary) {
      if (s.status === 'fulfilled' && Array.isArray(s.value)) {
        merged.push(...s.value);
      }
    }
  }

  const dedup = new Map();
  for (const item of merged) {
    const key = (item.orig_link || item.link).split('?')[0].toLowerCase();
    const prev = dedup.get(key);
    if (!prev || item.score > prev.score) {
      dedup.set(key, item);
    }
  }

  const sorted = Array.from(dedup.values()).sort((a, b) => b.score - a.score);
  const top = sorted.slice(0, 6);
  const easySvg = sorted.find((it) => it.source === 'easyeda-svg');
  if (easySvg && !top.some((it) => it.source === 'easyeda-svg')) {
    top[top.length - 1] = easySvg;
  }
  return top.map(({ link, thumb, orig_link, title, source }) => ({ link, thumb, orig_link, title, source }));
}

// ----------------------------------------------------------------------------
// 1.5 TÌM DATASHEET PDF CHÍNH HÃNG (TI DIRECT + JLCPCB/LCSC + ESPRESSIF)
// ----------------------------------------------------------------------------
const MAJOR_SEMI_BRANDS_RE = /(Texas Instruments|Nexperia|STMicroelectronics|Espressif|Microchip|ON Semiconductor|onsemi|Infineon|NXP|Analog Devices|Toshiba|Diodes|Fairchild|ROHM|Vishay|Maxim)/i;

async function searchTiDirectPdf(name) {
  const aliases = buildComponentAliases(name);
  const compact = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const noPkg = compact.replace(/^(sn|mc|hd|dm|tc)(?=74|40|45)/, '');
  const slugs = Array.from(new Set([compact, noPkg, `sn${noPkg}`, aliases[aliases.length - 1] || ''].filter((s) => s.length >= 3)));
  const results = [];

  await Promise.allSettled(
    slugs.slice(0, 3).map(async (slug) => {
      const target = `https://www.ti.com/lit/ds/symlink/${slug}.pdf`;
      try {
        const r = await fetch(target, { method: 'HEAD', headers: SCRAPE_HEADERS, signal: AbortSignal.timeout(4000) });
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (r.ok && ct.includes('pdf')) {
          results.push({
            url: r.url || target,
            title: `${slug.toUpperCase()} Official Datasheet (Texas Instruments)`,
            brand: 'Texas Instruments',
            model: slug.toUpperCase(),
            package: '',
            source: 'ti.com',
            score: 160,
          });
        }
      } catch (_) {}
    })
  );
  return results;
}

async function searchEspressifPdf(name) {
  if (!/^esp(?:32|8266)/i.test(String(name || '').trim())) return [];
  const slug = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const slugUnderscore = slug.replace(/-/g, '_');
  const urls = Array.from(new Set([
    `https://www.espressif.com/sites/default/files/documentation/${slugUnderscore}_datasheet_en.pdf`,
    `https://www.espressif.com/sites/default/files/documentation/${slug}_datasheet_en.pdf`,
  ]));
  const out = [];
  await Promise.allSettled(
    urls.map(async (u) => {
      try {
        const r = await fetch(u, { method: 'HEAD', headers: SCRAPE_HEADERS, signal: AbortSignal.timeout(4000) });
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (r.ok && ct.includes('pdf')) {
          out.push({
            url: r.url || u,
            title: `${name.toUpperCase()} Official Datasheet (Espressif)`,
            brand: 'Espressif Systems',
            model: name.toUpperCase(),
            package: '',
            source: 'espressif.com',
            score: 165,
          });
        }
      } catch (_) {}
    })
  );
  return out;
}

async function searchJlcpcbDatasheets(name, pkg = '') {
  try {
    const r = await fetch(
      'https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList',
      {
        method: 'POST',
        headers: { ...SCRAPE_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: String(name || '').trim(), pageSize: 8, currentPage: 1 }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!r.ok) return [];
    const data = await r.json().catch(() => null);
    const list = data?.data?.componentPageInfo?.list || [];
    const aliases = buildComponentAliases(name);
    const pkgLo = String(pkg || '').toLowerCase();
    const out = [];

    for (const item of list) {
      const pdfUrl = cleanUrl(item?.dataManualUrl || item?.dataManualOfficialLink || '');
      if (!pdfUrl || !pdfUrl.startsWith('http')) continue;
      const model = cleanText(item?.componentModelEn || '');
      const brand = cleanText(item?.componentBrandEn || '');
      const pkgSpec = cleanText(item?.componentSpecificationEn || '');
      const mCompact = model.toLowerCase().replace(/[^a-z0-9]/g, '');

      const matched = aliases.some((al) => {
        const c = al.replace(/[^a-z0-9]/g, '');
        return c && mCompact.includes(c);
      });
      if (!matched) continue;

      let score = 80;
      if (mCompact === aliases[0]?.replace(/[^a-z0-9]/g, '')) score += 35;
      if (MAJOR_SEMI_BRANDS_RE.test(brand)) score += 30;
      if (/\.pdf(?:\?|$)/i.test(pdfUrl)) score += 15;
      if (/\bdip\b/.test(pkgLo) && /\bdip\b/i.test(`${pkgSpec} ${model}`)) score += 20;
      if (/\b(smd|sop|soic)\b/.test(pkgLo) && /\b(so|sop|soic)\b/i.test(`${pkgSpec} ${model}`)) score += 20;

      out.push({
        url: pdfUrl,
        title: `${model || name}${brand ? ` — ${brand}` : ''}${pkgSpec ? ` (${pkgSpec})` : ''}`,
        brand,
        model,
        package: pkgSpec,
        source: 'lcsc/jlcpcb',
        score,
      });
    }
    return out;
  } catch (_) {
    return [];
  }
}

export async function searchDatasheetPdfs(name, pkg = '') {
  const cleanName = String(name || '').trim();
  if (!cleanName) return { ok: false, best: null, items: [] };

  const settled = await Promise.allSettled([
    searchTiDirectPdf(cleanName),
    searchEspressifPdf(cleanName),
    searchJlcpcbDatasheets(cleanName, pkg),
  ]);

  const merged = [];
  for (const s of settled) {
    if (s.status === 'fulfilled' && Array.isArray(s.value)) {
      merged.push(...s.value);
    }
  }

  const dedup = new Map();
  for (const item of merged) {
    const key = item.url.split('#')[0].toLowerCase();
    const prev = dedup.get(key);
    if (!prev || item.score > prev.score) dedup.set(key, item);
  }

  const items = Array.from(dedup.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ url, title, brand, model, package: pkgSpec, source }) => ({
      url,
      title,
      brand,
      model,
      package: pkgSpec,
      source,
    }));

  return { ok: items.length > 0, best: items[0] || null, items };
}

export async function handlePinoutRoutes(path, request, url) {
    if (path === '/api/pinout' && request.method === 'GET') {
      const name = (url.searchParams.get('name') || '').trim();
      const pkg = (url.searchParams.get('pkg') || '').trim();
      if (!name) return jsonRes([]);
      const edgeCache = (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
      const cacheKey = new Request(url.toString(), { method: 'GET' });
      if (edgeCache) {
        const hit = await edgeCache.match(cacheKey);
        if (hit) return hit;
      }
      const items = await searchPinoutImages(name, pkg, url.origin);
      const res = new Response(JSON.stringify(items), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          ...CORS_HEADERS,
        },
      });
      if (edgeCache && Array.isArray(items) && items.length > 0) {
        await edgeCache.put(cacheKey, res.clone());
      }
      return res;
    }

    if (path === '/api/pinout-svg' && request.method === 'GET') {
      let lcsc = (url.searchParams.get('lcsc') || '').trim().toUpperCase();
      let name = (url.searchParams.get('name') || '').trim();
      let pkg = (url.searchParams.get('pkg') || '').trim();
      if (!lcsc && name) {
        const cands = await findBestJlcpcbComponents(name, pkg);
        if (cands.length > 0) {
          lcsc = cands[0].lcsc;
          name = cands[0].model || name;
          pkg = cands[0].pkgSpec || pkg;
        }
      }
      const sym = lcsc ? await fetchEasyEdaPins(lcsc) : null;
      if (!sym) {
        return new Response('Pinout symbol not found', { status: 404, headers: CORS_HEADERS });
      }
      const svg = renderIcPinoutSvg({
        title: name || sym.title,
        pkgSpec: pkg,
        lcsc,
        pins: sym.pins,
      });
      return new Response(svg, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
          ...CORS_HEADERS,
        },
      });
    }

    if (path === '/api/datasheet' && request.method === 'GET') {
      const name = (url.searchParams.get('name') || '').trim();
      const pkg = (url.searchParams.get('pkg') || '').trim();
      if (!name) return jsonRes({ ok: false, best: null, items: [] });
      return jsonRes(await searchDatasheetPdfs(name, pkg));
    }
  return null;
}
