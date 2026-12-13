// ============================================================================
// EE Lab Inventory - Cloudflare Worker 24/7 Scraper & AI Cache Proxy
// Thay thế hoàn toàn pinout_server.py (không cần bật Laptop 24/7)
// Triển khai miễn phí trên: https://dash.cloudflare.com -> Workers & Pages
// ============================================================================

const FIREBASE_AI_CACHE_URL =
  'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/aiCache.json';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function decodeHtml(str = '') {
  return String(str || '')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : _;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : _;
    })
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function cleanText(str = '') {
  return decodeHtml(String(str || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function stripAccents(str = '') {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parseVndNumber(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    const n = Math.round(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const s = String(raw).trim();
  if (!s) return null;
  const decMatch = s.match(/^(\d+)[.,](\d{1,2})$/);
  if (decMatch && Number(decMatch[2]) === 0) {
    const n = Number(decMatch[1]);
    return n > 0 ? n : null;
  }
  const m = s.match(/(\d{1,3}(?:[.,]\d{3})+|\d{3,})/);
  if (!m) return null;
  const digits = m[1].replace(/[.,]/g, '');
  const n = parseInt(digits, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatVnd(num) {
  const n = parseVndNumber(num);
  if (!n) return null;
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '₫';
}

function cleanUrl(u = '') {
  return String(u || '').trim().replace(/ /g, '%20');
}

// ----------------------------------------------------------------------------
// 1. TÌM ẢNH PINOUT CHUẨN XÁC (ELECTRONICS WP APIS + BING FILTERED + WIKIMEDIA)
// ----------------------------------------------------------------------------
const SCRAPE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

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

function buildComponentAliases(name = '') {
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

async function findBestJlcpcbComponents(name, pkg = '') {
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

async function fetchEasyEdaPins(lcscCode) {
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

function renderIcPinoutSvg({ title, pkgSpec, lcsc, pins }) {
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

async function searchPinoutImages(name, pkg = '', workerOrigin = '') {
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

async function searchDatasheetPdfs(name, pkg = '') {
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

// ----------------------------------------------------------------------------
// 2. CÀO GIÁ & LINK CHÍNH XÁC TỪ TRANG SẢN PHẨM 4 SHOP (TUYẾT NGA, HSHOP, CAKA, SHOPEE)
// ----------------------------------------------------------------------------
const MODULE_HINT_RE = /\b(module|board|kit|mach|esp32|esp8266|arduino|nano|uno|stm32|rp2040|sensor|oled|lcd|relay|dht|bme|bmp|mpu|hc-sr|ssd1306|ds18b20)\b/i;

function isPrivateOrLocalHostname(hostname = '') {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d+$/.test(h) || /^0x[0-9a-f.]+$/i.test(h)) return true;
  if (/^127\.|^10\.|^192\.168\.|^0\.|^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  const m100 = h.match(/^100\.(\d+)\./);
  if (m100 && Number(m100[1]) >= 64 && Number(m100[1]) <= 127) return true;
  if (h === '::' || h === '::1' || h.startsWith('::ffff:') || h.startsWith('fe80:') || (h.includes(':') && (h.startsWith('fc') || h.startsWith('fd')))) return true;
  return false;
}

async function fetchPublicNoPrivateRedirect(targetUrl, options = {}, maxHops = 3) {
  let currentUrl = String(targetUrl || '').trim();
  for (let hop = 0; hop <= maxHops; hop++) {
    const parsed = new URL(currentUrl);
    if (!['http:', 'https:'].includes(parsed.protocol) || isPrivateOrLocalHostname(parsed.hostname)) {
      throw new Error('Blocked private or non-HTTP redirect target');
    }
    const res = await fetch(parsed.href, { ...options, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return res;
      currentUrl = new URL(loc, parsed.href).href;
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects');
}

function getFriendlyShopName(hostname = '') {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '');
  if (h.includes('dientutuyetnga.com')) return 'Điện tử Tuyết Nga';
  if (h.includes('hshop.vn')) return 'HShop.vn';
  if (h.includes('caka.vn')) return 'Linh kiện Caka';
  if (h.includes('nshopvn.com')) return 'NShop';
  if (h.includes('thegioiic.com')) return 'TheGioiIC';
  if (h.includes('banlinhkien.com')) return 'Bán Linh Kiện';
  if (h.includes('shopee.vn')) return 'Shopee';
  return h || 'Shop ngoài';
}

function parseTuyetNgaCards(htmlText) {
  const blocks = htmlText.split(/<div[^>]+class="[^"]*product-item[^"]*"/i).slice(1);
  const cards = [];
  const seen = new Set();
  for (const raw of blocks) {
    const chunk = raw.slice(0, 3500);
    const mLink =
      chunk.match(/<div[^>]+class="[^"]*ProductDetails[^"]*"[^>]*>[\s\S]*?<a[^>]+href=['"](\/products\/[^'"#?]+)['"][^>]*>([\s\S]*?)<\/a>/i) ||
      chunk.match(/<a[^>]+href=['"](\/products\/[^'"#?]+)['"][^>]*>[\s\S]*?(?:title|alt)=['"]([^'"]+)['"]/i);
    if (!mLink) continue;
    const relUrl = mLink[1].trim();
    const title = cleanText(mLink[2]);
    if (!relUrl || !title || seen.has(relUrl)) continue;
    seen.add(relUrl);

    const priceBox =
      (chunk.match(/<div[^>]+class="[^"]*special-price[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] ||
      (chunk.match(/<div[^>]+class="[^"]*ProductPrice[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] ||
      '';
    const priceNum = parseVndNumber(cleanText(priceBox));
    cards.push({
      url: `https://dientutuyetnga.com${relUrl}`,
      slug: relUrl,
      title,
      priceNum,
      price: formatVnd(priceNum),
    });
  }
  return cards;
}

function parseSapoCards(htmlText, baseUrl) {
  const blocks = htmlText.split(/<div[^>]+class="[^"]*product-info[^"]*"/i).slice(1);
  const cards = [];
  const seen = new Set();
  for (const raw of blocks) {
    const chunk = raw.slice(0, 1600);
    const mName = chunk.match(/<h3[^>]*class="[^"]*product-name[^"]*"[^>]*>[\s\S]*?<a[^>]+href=['"](\/[^'"#?]+)['"][^>]*?(?:title=['"]([^'"]*)['"])?[^>]*>([\s\S]*?)<\/a>/i);
    if (!mName) continue;
    const relUrl = mName[1].trim();
    if (!relUrl || relUrl.startsWith('/search') || seen.has(relUrl)) continue;
    seen.add(relUrl);

    const title = cleanText(mName[2] || mName[3]);
    if (!title) continue;

    let priceBox = (chunk.match(/<div[^>]*class="[^"]*price-box[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '';
    priceBox = priceBox.replace(/<span[^>]*compare-price[^>]*>[\s\S]*?<\/span>/gi, ' ');
    const priceNum = parseVndNumber(cleanText(priceBox));
    cards.push({
      url: `${baseUrl}${relUrl}`,
      slug: relUrl,
      title,
      priceNum,
      price: formatVnd(priceNum),
    });
  }
  return cards;
}

function buildPartAliases(name) {
  const raw = String(name || '').trim();
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const aliases = [raw];
  const stripped = compact.replace(/^(SN|MC|HD|DM|TC|HCF|HEF|CD)(?=74|40|45)/, '');
  if (stripped && stripped !== compact) aliases.push(stripped);
  return aliases;
}

function scoreProductCandidate(title, slug, name, cleanPkg = '', reqPkgType = null) {
  const titleNorm = stripAccents(title).toLowerCase();
  const slugNorm = String(slug || '').toLowerCase();
  const combined = `${titleNorm} ${slugNorm.replace(/[-/]/g, ' ')}`;

  const aliases = buildPartAliases(name);
  let codeMatchScore = 0;
  for (let i = 0; i < aliases.length; i++) {
    const token = stripAccents(aliases[i]).toLowerCase().trim();
    const compact = token.replace(/[^a-z0-9]/g, '');
    if (!token || !compact) continue;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const boundaryRe = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (boundaryRe.test(titleNorm)) {
      codeMatchScore = Math.max(codeMatchScore, i === 0 ? 120 : 100);
    } else if (titleNorm.replace(/[^a-z0-9]/g, '').includes(compact)) {
      codeMatchScore = Math.max(codeMatchScore, i === 0 ? 90 : 75);
    } else if (combined.replace(/[^a-z0-9]/g, '').includes(compact)) {
      codeMatchScore = Math.max(codeMatchScore, 60);
    }
  }
  if (codeMatchScore === 0) return { valid: false, score: -999, pkgMatch: false };

  let score = codeMatchScore;
  const userWantsModule = MODULE_HINT_RE.test(`${name} ${cleanPkg}`);
  const isTitleModule = /\b(mach|module|board|kit|bo mach|socket|de cam|test|shield)\b/i.test(titleNorm);

  if (!userWantsModule) {
    if (isTitleModule) score -= 85;
    if (/\bic\b|\bchip\b/i.test(titleNorm)) score += 35;
  } else {
    if (isTitleModule) score += 20;
    if (/\b(shield|de ket noi|de cam|vo|hop|cap|pinout|adapter)\b/i.test(titleNorm) && !/\b(shield|adapter)\b/i.test(name)) {
      score -= 35;
    }
  }

  let pkgMatch = true;
  const hasDip = /\b(dip|pdip|cdip|cam)\b|dip\d+/i.test(titleNorm);
  const hasSmd = /\b(smd|sop|soic|tssop|ssop|qfp|lqfp|qfn|dan)\b|sop\d+/i.test(titleNorm);
  if (reqPkgType === 'dip') {
    if (hasDip) score += 40;
    if (hasSmd && !hasDip) {
      score -= 50;
      pkgMatch = false;
    }
  } else if (reqPkgType === 'smd') {
    if (hasSmd) score += 40;
    if (hasDip && !hasSmd) {
      score -= 50;
      pkgMatch = false;
    }
  }

  score -= Math.min(title.length, 100) * 0.15;
  return { valid: true, score, pkgMatch };
}

function pickBestVariant(variants, reqPkgType) {
  if (!Array.isArray(variants) || variants.length === 0) return null;
  let best = null;
  let bestScore = -999;
  for (const v of variants) {
    const vTitle = stripAccents(v.title || '').toLowerCase();
    let s = 0;
    if (v.available === true) s += 20;
    if (reqPkgType === 'dip') {
      if (/\b(dip|cam)\b|dip\d+/i.test(vTitle)) s += 50;
      if (/\b(smd|sop|soic|dan)\b|sop\d+/i.test(vTitle)) s -= 40;
    } else if (reqPkgType === 'smd') {
      if (/\b(smd|sop|soic|dan)\b|sop\d+/i.test(vTitle)) s += 50;
      if (/\b(dip|cam)\b|dip\d+/i.test(vTitle)) s -= 40;
    }
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best || variants[0];
}

function extractFromProductJson(jsonObj, reqPkgType) {
  if (!jsonObj || typeof jsonObj !== 'object') return null;
  // Sapo / Bizweb format: { name, price, available, variants: [...] }
  if (jsonObj.name || Array.isArray(jsonObj.variants)) {
    const variants = Array.isArray(jsonObj.variants) ? jsonObj.variants : [];
    const chosen = pickBestVariant(variants, reqPkgType);
    const priceNum = parseVndNumber(chosen?.price ?? jsonObj.price ?? jsonObj.price_min);
    const variantTitle =
      chosen?.title && chosen.title !== 'Default Title' ? cleanText(chosen.title) : '';
    return {
      title: cleanText(jsonObj.name || jsonObj.title || ''),
      variantTitle,
      priceNum,
      price: formatVnd(priceNum),
      inStock: chosen ? chosen.available !== false : jsonObj.available !== false,
      variantsCount: variants.length,
    };
  }
  // Haravan format: { product: { title, variants: [...] } }
  const haravan = jsonObj.product;
  if (haravan && typeof haravan === 'object') {
    const variants = Array.isArray(haravan.variants) ? haravan.variants : [];
    const chosen = pickBestVariant(variants, reqPkgType);
    const priceNum = parseVndNumber(chosen?.price ?? haravan.price);
    const anyAvailable = variants.some((v) => v.available === true || Number(v.inventory_quantity || 0) > 0);
    const variantTitle =
      chosen?.title && chosen.title !== 'Default Title' ? cleanText(chosen.title) : '';
    return {
      title: cleanText(haravan.title || haravan.name || ''),
      variantTitle,
      priceNum,
      price: formatVnd(priceNum),
      inStock: chosen ? chosen.available !== false : anyAvailable,
      variantsCount: variants.length,
    };
  }
  return null;
}

async function verifyShopProductJson(productUrl, reqPkgType, headers) {
  const clean = String(productUrl || '').split('#')[0].split('?')[0].replace(/\/$/, '');
  if (!clean) return null;
  try {
    const res = await fetch(`${clean}.json`, {
      headers: { ...headers, Accept: 'application/json,text/plain,*/*' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    if (!ct.includes('json') && !text.trim().startsWith('{')) return null;
    const data = JSON.parse(text);
    return extractFromProductJson(data, reqPkgType);
  } catch (_) {
    return null;
  }
}

async function scrapeStructuredShop({ shopName, buildSearchUrl, parseCards, name, cleanPkg, reqPkgType, headers }) {
  const bareName = name.trim();
  const isModule = MODULE_HINT_RE.test(`${bareName} ${cleanPkg}`);
  const shortPkg = reqPkgType === 'dip' ? 'DIP' : reqPkgType === 'smd' ? 'SMD' : '';
  const fallbackDisplayUrl = buildSearchUrl(cleanPkg ? `${bareName} ${cleanPkg}` : bareName);

  const queries = [bareName];
  if (!isModule) queries.push(`IC ${bareName}`);
  else if (shortPkg) queries.push(`${bareName} ${shortPkg}`);

  const candidateMap = new Map();
  let lastFetchOk = false;

  for (let qi = 0; qi < queries.length; qi++) {
    const q = queries[qi];
    try {
      const res = await fetch(buildSearchUrl(q), { headers, signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      lastFetchOk = true;
      const htmlText = await res.text();
      const cards = parseCards(htmlText);
      for (const c of cards) {
        if (!candidateMap.has(c.url)) {
          const scored = scoreProductCandidate(c.title, c.slug, bareName, cleanPkg, reqPkgType);
          if (scored.valid) {
            candidateMap.set(c.url, { ...c, ...scored });
          }
        }
      }
      const bestSoFar = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score)[0];
      if (bestSoFar && bestSoFar.score >= 100 && bestSoFar.pkgMatch) break;
    } catch (_) {}
  }

  const ranked = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score);
  if (ranked.length === 0) {
    return {
      name: shopName,
      url: fallbackDisplayUrl,
      price: null,
      priceNum: null,
      available: false,
      inStock: false,
      verified: false,
      isSearchFallback: true,
      pkgMatch: false,
      note: lastFetchOk ? 'Không tìm thấy SP khớp' : 'Không kết nối được shop',
    };
  }

  const best = ranked[0];
  let finalTitle = best.title;
  let variantTitle = '';
  let priceNum = best.priceNum;
  let price = best.price;
  let inStock = true;
  let source = 'card';

  const jsonInfo = await verifyShopProductJson(best.url, reqPkgType, headers);
  if (jsonInfo) {
    if (jsonInfo.title) finalTitle = jsonInfo.title;
    if (jsonInfo.variantTitle) variantTitle = jsonInfo.variantTitle;
    if (jsonInfo.priceNum) {
      priceNum = jsonInfo.priceNum;
      price = jsonInfo.price;
    }
    inStock = jsonInfo.inStock !== false;
    source = 'json';
  }

  return {
    name: shopName,
    title: finalTitle,
    variantTitle,
    url: best.url,
    price,
    priceNum,
    available: true,
    inStock,
    verified: true,
    isSearchFallback: false,
    pkgMatch: best.pkgMatch,
    source,
    badgeText: variantTitle || (best.pkgMatch ? 'Đúng linh kiện' : 'Khác kiểu chân'),
  };
}

async function searchShopProducts(name, pkg = '') {
  const cleanName = String(name || '').trim();
  const cleanPkg = String(pkg || '').trim();
  const queryExact = cleanPkg ? `${cleanName} ${cleanPkg}`.trim() : cleanName;
  const reqPkgType = /\bdip\b/i.test(cleanPkg)
    ? 'dip'
    : /\b(smd|sop|soic|tssop|qfp)\b/i.test(cleanPkg)
      ? 'smd'
      : null;

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
  };

  const [tuyetnga, hshop, caka] = await Promise.all([
    scrapeStructuredShop({
      shopName: 'Điện tử Tuyết Nga',
      buildSearchUrl: (q) => `https://dientutuyetnga.com/search?type=product&q=${encodeURIComponent(q)}`,
      parseCards: parseTuyetNgaCards,
      name: cleanName,
      cleanPkg,
      reqPkgType,
      headers,
    }),
    scrapeStructuredShop({
      shopName: 'HShop.vn',
      buildSearchUrl: (q) => `https://hshop.vn/search?query=${encodeURIComponent(q)}`,
      parseCards: (html) => parseSapoCards(html, 'https://hshop.vn'),
      name: cleanName,
      cleanPkg,
      reqPkgType,
      headers,
    }),
    scrapeStructuredShop({
      shopName: 'Linh kiện Caka',
      buildSearchUrl: (q) => `https://caka.vn/search?query=${encodeURIComponent(q)}`,
      parseCards: (html) => parseSapoCards(html, 'https://caka.vn'),
      name: cleanName,
      cleanPkg,
      reqPkgType,
      headers,
    }),
  ]);

  return {
    isLive: true,
    fetchedAt: new Date().toISOString(),
    tuyetnga,
    hshop,
    caka,
    shopee: {
      name: 'Shopee',
      title: `Tìm kiếm ${queryExact} trên Shopee`,
      url: `https://shopee.vn/search?keyword=${encodeURIComponent(queryExact)}`,
      price: null,
      priceNum: null,
      available: true,
      verified: false,
      isSearchFallback: true,
      pkgMatch: true,
      note: 'Mở tìm kiếm Shopee',
    },
  };
}

function extractPriceFromHtmlPage(htmlText) {
  let title = '';
  const mOgTitle =
    htmlText.match(/<meta[^>]+property=['"]og:title['"][^>]+content=['"]([^'"]+)['"]/i) ||
    htmlText.match(/<meta[^>]+content=['"]([^'"]+)['"][^>]+property=['"]og:title['"]/i);
  if (mOgTitle) title = cleanText(mOgTitle[1]);
  if (!title) {
    const mH1 = htmlText.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (mH1) title = cleanText(mH1[1]);
  }

  let priceNum = null;
  let inStock = true;

  // 1. JSON-LD Product offers
  const ldMatches = htmlText.matchAll(/<script[^>]+type=['"]application\/ld\+json['"][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (!node || !node.offers) continue;
        const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
        const p = parseVndNumber(offer?.price ?? offer?.lowPrice);
        if (p) {
          priceNum = p;
          if (offer?.availability && /OutOfStock/i.test(String(offer.availability))) inStock = false;
          if (!title && node.name) title = cleanText(node.name);
          break;
        }
      }
      if (priceNum) break;
    } catch (_) {}
  }

  // 2. Meta price tags
  if (!priceNum) {
    const metaRe = /<meta[^>]+(?:property|itemprop|name)=['"](?:product:price:amount|og:price:amount|price)['"][^>]*content=['"]([^'"]+)['"]/gi;
    for (const m of htmlText.matchAll(metaRe)) {
      const p = parseVndNumber(m[1]);
      if (p) {
        priceNum = p;
        break;
      }
    }
  }

  // 3. Common Vietnamese e-commerce price selectors
  if (!priceNum) {
    const selectorPatterns = [
      /<span[^>]+class=['"][^'"]*product-price[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i,
      /<div[^>]+class=['"][^'"]*special-price[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i,
      /<div[^>]+class=['"][^'"]*price-box[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i,
      /<span[^>]+class=['"][^'"]*woocommerce-Price-amount[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i,
    ];
    for (const re of selectorPatterns) {
      const m = htmlText.match(re);
      if (m) {
        const p = parseVndNumber(cleanText(m[1]));
        if (p) {
          priceNum = p;
          break;
        }
      }
    }
  }

  return { title, priceNum, price: formatVnd(priceNum), inStock };
}

async function scrapeProductUrlPrice(targetUrl, pkg = '') {
  let parsedUrl;
  try {
    parsedUrl = new URL(String(targetUrl || '').trim());
  } catch (_) {
    return { ok: false, message: 'Link sản phẩm không hợp lệ' };
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol) || isPrivateOrLocalHostname(parsedUrl.hostname)) {
    return { ok: false, message: 'Không hỗ trợ đọc link nội bộ hoặc giao thức này' };
  }

  const reqPkgType = /\bdip\b/i.test(pkg) ? 'dip' : /\b(smd|sop|soic|tssop|qfp)\b/i.test(pkg) ? 'smd' : null;
  const shopName = getFriendlyShopName(parsedUrl.hostname);
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
  };

  if (/dientutuyetnga\.com|hshop\.vn|caka\.vn/i.test(parsedUrl.hostname) && !parsedUrl.pathname.startsWith('/search')) {
    const jsonInfo = await verifyShopProductJson(parsedUrl.href, reqPkgType, headers);
    if (jsonInfo && jsonInfo.priceNum) {
      return {
        ok: true,
        url: parsedUrl.href,
        title: jsonInfo.title,
        variantTitle: jsonInfo.variantTitle || '',
        price: jsonInfo.price,
        priceNum: jsonInfo.priceNum,
        shopName,
        inStock: jsonInfo.inStock !== false,
        verified: true,
        source: 'json',
      };
    }
  }

  try {
    const res = await fetchPublicNoPrivateRedirect(parsedUrl.href, { headers, signal: AbortSignal.timeout(7000) });
    if (!res.ok) {
      return { ok: false, url: parsedUrl.href, shopName, message: `Shop trả về HTTP ${res.status}` };
    }
    const htmlText = await res.text();
    const extracted = extractPriceFromHtmlPage(htmlText);
    if (extracted.priceNum) {
      return {
        ok: true,
        url: res.url || parsedUrl.href,
        title: extracted.title,
        variantTitle: '',
        price: extracted.price,
        priceNum: extracted.priceNum,
        shopName,
        inStock: extracted.inStock,
        verified: true,
        source: 'html',
      };
    }
    return {
      ok: false,
      url: res.url || parsedUrl.href,
      title: extracted.title,
      shopName,
      message: 'Không đọc được giá trực tiếp từ trang này',
    };
  } catch (e) {
    return {
      ok: false,
      url: parsedUrl.href,
      shopName,
      message: `Lỗi kết nối tới shop: ${e?.message || e}`,
    };
  }
}

// ----------------------------------------------------------------------------
// 3. MÔ TẢ NHANH (WIKIPEDIA + DUCKDUCKGO)
// ----------------------------------------------------------------------------
async function fetchDescription(name) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };
  const cands = [
    name,
    name.replace(/^(74|CD|SN74|MC74)[A-Z]+/i, '$1'),
    `${name} integrated circuit`,
  ];
  for (const q of cands) {
    try {
      const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`, {
        headers,
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) {
        const d = await r.json();
        const ext = (d.extract || '').trim();
        if (ext) {
          const sent = ext.split('. ')[0].trim();
          if (sent && sent.length < 180) return { desc: sent, source: 'wikipedia' };
        }
      }
    } catch (_) {}
  }

  try {
    const r = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(name + ' IC integrated circuit')}&format=json&no_html=1&skip_disambig=1`,
      { headers, signal: AbortSignal.timeout(4000) }
    );
    if (r.ok) {
      const d = await r.json();
      const abs = (d.AbstractText || d.Heading || '').trim();
      if (abs) return { desc: abs.split('. ')[0].trim(), source: 'duckduckgo' };
    }
  } catch (_) {}

  return { desc: '', source: 'none' };
}

// ============================================================================
// 4. AI CACHE & AI OVERVIEW (GEMINI PRIORITY 1 + CHATGPT/LUNA FALLBACK 2)
// ============================================================================
const GEMINI_ACTIVE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemma-4-26b-a4b-it',
];
const GEMINI_DEPRECATED_RE = /^gemini-(?:1\.5|2\.0|2\.5)-/i;

function normalizeGeminiModel(rawModel = '') {
  let m = String(rawModel || '').trim().replace(/^models\//i, '');
  if (!m || GEMINI_DEPRECATED_RE.test(m)) {
    return 'gemini-3.5-flash-lite';
  }
  return m;
}

function getAiComponentPrompt(name) {
  return `Mã: "${name}". JSON: {"desc":"<chức năng tiếng Việt <=60 ký tự>","pkg":"<kiểu chân>","cat":"<Logic IC|Analog / Op-Amp|MCU / Board|Cảm biến / Module|Công suất|Điện trở|Tụ điện|Diode / Transistor|Thụ động / Khác>","sub":"<nhóm con nếu có>"}`;
}

function parseAiJsonSafe(rawText = '') {
  const cleaned = String(rawText || '').replace(/```json|```/gi, '').trim();
  const mJson = cleaned.match(/\{[\s\S]*\}/);
  const candidate = mJson ? mJson[0] : cleaned;
  return JSON.parse(candidate);
}

function extractGeminiInteractionText(data) {
  if (!data || typeof data !== 'object') return '';
  if (Array.isArray(data.steps)) {
    const parts = [];
    for (const step of data.steps) {
      if (step && step.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item && item.type === 'text' && typeof item.text === 'string') {
            parts.push(item.text);
          }
        }
      }
    }
    if (parts.length > 0) return parts.join('\n').trim();
  }
  if (Array.isArray(data.outputs)) {
    const parts = [];
    for (const item of data.outputs) {
      if (item && item.type === 'text' && typeof item.text === 'string') {
        parts.push(item.text);
      }
    }
    if (parts.length > 0) return parts.join('\n').trim();
  }
  return '';
}

function getGeminiCandidateModels(preferredModel) {
  const primary = normalizeGeminiModel(preferredModel);
  return Array.from(new Set([primary, ...GEMINI_ACTIVE_MODELS]));
}

async function callGeminiInteractions(name, geminiApiKey, preferredModel = '') {
  const prompt = getAiComponentPrompt(name);
  const candidates = getGeminiCandidateModels(preferredModel);
  let lastErr = '';
  let lastStatus = 500;
  let rateLimitedModels = [];

  for (const model of candidates) {
    const isGemma = /^gemma-/i.test(model);
    const generationConfig = {
      temperature: 0.1,
      max_output_tokens: 300,
    };
    if (!isGemma) {
      generationConfig.thinking_level = /hydrogen/i.test(model) ? 'low' : 'minimal';
    }

    const body = {
      model,
      system_instruction: 'Kỹ sư điện tử. Trả JSON thuần túy, ngắn gọn tiếng Việt.',
      input: prompt,
      generation_config: generationConfig,
      store: false,
    };
    if (!isGemma) {
      body.response_format = {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            desc: { type: 'string' },
            pkg: { type: 'string' },
            cat: { type: 'string' },
            sub: { type: 'string' },
          },
          required: ['desc', 'pkg', 'cat'],
        },
      };
    }

    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiApiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(25000),
      });

      if (r.ok) {
        const resData = await r.json();
        const rawText = extractGeminiInteractionText(resData);
        const parsed = parseAiJsonSafe(rawText);
        return {
          ok: true,
          desc: parsed.desc || '',
          pkg: parsed.pkg || '',
          category: parsed.cat || parsed.category || '',
          subCategory: parsed.sub || parsed.subCategory || '',
          modelUsed: model,
          cached: false,
          provider: 'gemini',
          rotatedFrom: model !== candidates[0] ? candidates[0] : '',
          rateLimitedModels,
        };
      }

      const errText = await r.text();
      let errMsg = `HTTP ${r.status}`;
      try {
        const errJson = JSON.parse(errText);
        errMsg = errJson?.error?.message || errMsg;
      } catch (_) {
        if (errText) errMsg = errText.slice(0, 220);
      }
      lastErr = `${model}: ${errMsg}`;
      lastStatus = r.status;

      if (r.status === 401 || r.status === 403) {
        return { ok: false, status: r.status, message: `Gemini API Key không hợp lệ (${errMsg})`, rateLimitedModels };
      }
      if (r.status === 429 || r.status === 503) {
        rateLimitedModels.push(model);
        continue;
      }
      if (r.status === 404 || r.status === 400) {
        continue;
      }
    } catch (e) {
      lastErr = `${model}: ${e?.message || e}`;
    }
  }

  return {
    ok: false,
    status: lastStatus,
    message: lastErr || 'Tất cả model Gemini đang bận hoặc hết hạn mức',
    rateLimitedModels,
  };
}

async function callOpenAiOverview(name, apiKey, baseUrl, model) {
  const cleanBase = (baseUrl || 'https://api.openai.com/v1').trim().replace(/\/$/, '');
  let parsedBase;
  try {
    parsedBase = new URL(cleanBase);
  } catch (_) {
    return { ok: false, message: 'Base URL không hợp lệ', modelUsed: model || 'luna-6.0' };
  }
  if (parsedBase.protocol !== 'https:' || isPrivateOrLocalHostname(parsedBase.hostname)) {
    return { ok: false, message: 'Base URL phải là HTTPS công khai hợp lệ', modelUsed: model || 'luna-6.0' };
  }
  const cleanModel = (model || 'luna-6.0').trim() || 'luna-6.0';
  const prompt = getAiComponentPrompt(name);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const aiRes = await fetchPublicNoPrivateRedirect(`${cleanBase}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: cleanModel,
      messages: [
        { role: 'system', content: 'Kỹ sư điện tử. Trả JSON thuần túy.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 350,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!aiRes.ok) {
    const errText = await aiRes.text();
    let msg = errText || `HTTP ${aiRes.status}`;
    try {
      const ej = JSON.parse(errText);
      msg = ej?.error?.message || msg;
    } catch (_) {}
    return { ok: false, message: msg, modelUsed: cleanModel };
  }
  const aiData = await aiRes.json();
  const rawText = aiData?.choices?.[0]?.message?.content || '';
  const parsed = parseAiJsonSafe(rawText);
  return {
    ok: true,
    desc: parsed.desc || '',
    pkg: parsed.pkg || '',
    category: parsed.cat || parsed.category || '',
    subCategory: parsed.sub || parsed.subCategory || '',
    modelUsed: cleanModel,
    cached: false,
    provider: 'openai',
  };
}

function getFirebaseAiCacheBase(env) {
  const full = env?.FIREBASE_AI_CACHE_URL || FIREBASE_AI_CACHE_URL;
  return full.replace(/\.json$/i, '');
}

async function getFirebaseAiCache(env) {
  const url = env?.FIREBASE_AI_CACHE_URL || FIREBASE_AI_CACHE_URL;
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      return d && typeof d === 'object' ? d : {};
    }
  } catch (_) {}
  return {};
}

function cleanWorkerAiKey(rawName = '') {
  return String(rawName || '')
    .trim()
    .toUpperCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/(?:DIP|SOP|SOIC|TSSOP|QFP|QFN|PDIP|CDIP)[\s\-_0-9]*/gi, '')
    .replace(/[\s\-_]/g, '');
}

async function getFirebaseAiCacheEntry(key, env) {
  const base = getFirebaseAiCacheBase(env);
  try {
    const r = await fetch(`${base}/${encodeURIComponent(key)}.json`, { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      return (d && typeof d === 'object') ? d : null;
    }
  } catch (_) {}
  return null;
}

async function deleteFirebaseAiCacheEntry(key, env) {
  const base = getFirebaseAiCacheBase(env);
  const r = await fetch(`${base}/${encodeURIComponent(key)}.json`, { method: 'DELETE' });
  return r.ok;
}

async function patchFirebaseAiCache(obj, env, method = 'PATCH') {
  const url = env?.FIREBASE_AI_CACHE_URL || FIREBASE_AI_CACHE_URL;
  const r = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(obj),
  });
  return r.ok;
}

function requireAdminSecret(request, env) {
  const adminSecret = String(env?.ADMIN_SECRET || '').trim();
  const providedSecret = String(request.headers.get('X-Admin-Secret') || '').trim();
  if (!adminSecret || providedSecret !== adminSecret) {
    return jsonRes({ ok: false, message: 'Yêu cầu X-Admin-Secret hợp lệ' }, 403);
  }
  return null;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    try {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/' || path === '/health') {
      return jsonRes({
        status: 'ok',
        message: 'EE Lab Cloudflare Worker (24/7) is running',
        mode: 'cloudflare-worker',
      });
    }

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

    if (path === '/api/shops' && request.method === 'GET') {
      const name = (url.searchParams.get('name') || '').trim();
      const pkg = (url.searchParams.get('pkg') || '').trim();
      if (!name) return jsonRes({});
      return jsonRes(await searchShopProducts(name, pkg));
    }

    if (path === '/api/shop-price' && request.method === 'GET') {
      const targetUrl = (url.searchParams.get('url') || '').trim();
      const pkg = (url.searchParams.get('pkg') || '').trim();
      if (!targetUrl) return jsonRes({ ok: false, message: 'Thiếu link sản phẩm' }, 400);
      return jsonRes(await scrapeProductUrlPrice(targetUrl, pkg));
    }

    if (path === '/api/desc' && request.method === 'GET') {
      const name = (url.searchParams.get('name') || '').trim();
      if (!name) return jsonRes({ desc: '' });
      return jsonRes(await fetchDescription(name));
    }

    if (path === '/api/ai/cache' && request.method === 'GET') {
      return jsonRes(await getFirebaseAiCache(env));
    }

    if (path === '/api/ai/cache/save' && request.method === 'POST') {
      const authErr = requireAdminSecret(request, env);
      if (authErr) return authErr;
      const data = await request.json().catch(() => ({}));
      const name = (data.name || '').trim();
      if (name) {
        const key = name.toUpperCase().replace(/[.#$\[\]\/]/g, '_');
        if (!key) return jsonRes({ ok: false, message: 'Tên linh kiện không hợp lệ' }, 400);
        const savedOk = await patchFirebaseAiCache(
          {
            [key]: {
              name: (data.name || key).trim(),
              desc: (data.desc || '').trim(),
              pkg: (data.pkg || '').trim(),
              cat: (data.category || data.cat || '').trim(),
              subCat: (data.subCategory || data.subCat || '').trim(),
              pinout: (data.pinout || '').trim(),
              savedAt: data.savedAt || new Date().toISOString(),
            },
          },
          env,
          'PATCH'
        );
        if (!savedOk) return jsonRes({ ok: false, message: 'Không thể lưu AI cache lên Firebase' }, 502);
        return jsonRes({ ok: true, saved: key });
      }
      if (data.cache && typeof data.cache === 'object') {
        const savedOk = await patchFirebaseAiCache(data.cache, env, 'PUT');
        if (!savedOk) return jsonRes({ ok: false, message: 'Không thể ghi AI cache lên Firebase' }, 502);
        return jsonRes({ ok: true, count: Object.keys(data.cache).length });
      }
      return jsonRes({ ok: false, message: 'Thiếu dữ liệu cache' }, 400);
    }

    if (path === '/api/ai/cache/delete' && request.method === 'POST') {
      const authErr = requireAdminSecret(request, env);
      if (authErr) return authErr;
      const data = await request.json().catch(() => ({}));
      const name = (data.name || '').trim();
      if (!name) return jsonRes({ ok: false, message: 'Thiếu tên linh kiện' }, 400);
      const cleanKey = name.toUpperCase();
      const altKey = cleanKey.replace(/[\s\-_]/g, '');
      const keysToTry = altKey && altKey !== cleanKey ? [cleanKey, altKey] : [cleanKey];
      let deleted = false;
      for (const k of keysToTry) {
        const exists = await getFirebaseAiCacheEntry(k, env);
        if (exists) {
          if (await deleteFirebaseAiCacheEntry(k, env)) deleted = true;
        }
      }
      if (deleted) {
        return jsonRes({ ok: true, deleted: cleanKey });
      }
      return jsonRes({ ok: false, message: 'Không tìm thấy' }, 404);
    }

    if (path === '/api/ai/gemini-models' && request.method === 'POST') {
      const data = await request.json().catch(() => ({}));
      const apiKey = (data.apiKey || '').trim();
      if (!apiKey) return jsonRes({ ok: false, message: 'Thiếu Gemini API Key' }, 400);
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1/models?pageSize=100', {
          headers: { 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) {
          const errText = await r.text();
          return jsonRes({ ok: false, message: errText || `HTTP ${r.status}` }, r.status);
        }
        const mData = await r.json();
        const models = (mData.models || [])
          .map((m) => String(m.name || '').replace(/^models\//, ''))
          .filter((id) => id && !GEMINI_DEPRECATED_RE.test(id) && /^(gemini-[34]|gemma-4|gemma-3)/i.test(id) && !/embedding|tts|image|omni|transcribe|live/i.test(id));
        return jsonRes({ ok: true, models, recommended: GEMINI_ACTIVE_MODELS });
      } catch (e) {
        return jsonRes({ ok: false, message: String(e?.message || e) }, 500);
      }
    }

    if (path === '/api/ai/overview' && request.method === 'POST') {
      const data = await request.json().catch(() => ({}));
      const name = (data.name || '').trim();
      const skipCache = !!data.skipCache;
      const provider = (data.provider || 'auto').trim().toLowerCase();
      const geminiApiKey = (data.geminiApiKey || '').trim();
      const geminiModel = (data.geminiModel || '').trim();
      const openaiApiKey = (data.openaiApiKey || data.apiKey || '').trim();
      if (!name) return jsonRes({ ok: false, message: 'Chưa có tên linh kiện' }, 400);

      const rawUpperKey = name.toUpperCase();
      const cleanKey = cleanWorkerAiKey(name) || rawUpperKey;
      if (!skipCache) {
        let c = await getFirebaseAiCacheEntry(cleanKey, env);
        if (!c && rawUpperKey !== cleanKey) {
          c = await getFirebaseAiCacheEntry(rawUpperKey, env);
        }
        if (c) {
          return jsonRes({
            ok: true,
            desc: c.desc || '',
            pkg: c.pkg || '',
            category: c.cat || '',
            subCategory: c.subCat || '',
            modelUsed: 'Bộ nhớ cache Cloud (0 token)',
            cached: true,
            provider: 'cache',
          });
        }
      }

      const tryGemini = (provider === 'gemini' || provider === 'auto') && !!geminiApiKey;
      const tryOpenAi = (provider === 'openai' || provider === 'auto') && !!openaiApiKey;
      let geminiErr = '';
      let rateLimitedModels = [];

      if (tryGemini) {
        const gRes = await callGeminiInteractions(name, geminiApiKey, geminiModel);
        rateLimitedModels = gRes.rateLimitedModels || [];
        if (gRes.ok) {
          if (gRes.desc) {
            await patchFirebaseAiCache(
              {
                [cleanKey]: {
                  name: cleanKey,
                  desc: gRes.desc,
                  pkg: gRes.pkg,
                  cat: gRes.category,
                  subCat: gRes.subCategory,
                  pinout: '',
                  savedAt: new Date().toISOString(),
                },
              },
              env,
              'PATCH'
            );
          }
          return jsonRes(gRes);
        }
        geminiErr = gRes.message || 'Gemini không phản hồi';
        if (provider === 'gemini') {
          return jsonRes({ ok: false, message: geminiErr, rateLimitedModels }, 500);
        }
      } else if (provider === 'gemini') {
        return jsonRes({ ok: false, message: 'Chưa có Gemini API Key' }, 400);
      }

      if (tryOpenAi) {
        try {
          const oRes = await callOpenAiOverview(name, openaiApiKey, data.baseUrl, data.model);
          if (oRes.ok) {
            if (geminiErr) oRes.fallbackFrom = `gemini (${geminiErr})`;
            if (rateLimitedModels.length) oRes.rateLimitedModels = rateLimitedModels;
            if (oRes.desc) {
              await patchFirebaseAiCache(
                {
                  [cleanKey]: {
                    name: cleanKey,
                    desc: oRes.desc,
                    pkg: oRes.pkg,
                    cat: oRes.category,
                    subCat: oRes.subCategory,
                    pinout: '',
                    savedAt: new Date().toISOString(),
                  },
                },
                env,
                'PATCH'
              );
            }
            return jsonRes(oRes);
          }
          const combined = geminiErr ? `Gemini lỗi (${geminiErr}) | ChatGPT/Luna lỗi (${oRes.message})` : oRes.message;
          return jsonRes({ ok: false, message: combined, rateLimitedModels }, 500);
        } catch (e) {
          const msg = String(e?.message || e);
          const combined = geminiErr ? `Gemini lỗi (${geminiErr}) | ChatGPT/Luna lỗi (${msg})` : msg;
          return jsonRes({ ok: false, message: combined, rateLimitedModels }, 500);
        }
      }

      return jsonRes(
        {
          ok: false,
          message: geminiErr || 'Chưa cấu hình API Key cho Gemini hoặc ChatGPT/Luna',
          rateLimitedModels,
        },
        400
      );
    }

    return jsonRes({ error: 'Not found' }, 404);
    } catch (err) {
      return jsonRes({ ok: false, error: String(err?.message || err) }, 500);
    }
  },
};
