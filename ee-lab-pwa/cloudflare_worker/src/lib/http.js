export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Secret',
};

export function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

export function decodeHtml(str = '') {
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

export function cleanText(str = '') {
  return decodeHtml(String(str || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function stripAccents(str = '') {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function parseVndNumber(raw) {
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

export function formatVnd(num) {
  const n = parseVndNumber(num);
  if (!n) return null;
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '₫';
}

export function cleanUrl(u = '') {
  return String(u || '').trim().replace(/ /g, '%20');
}

// ----------------------------------------------------------------------------
// 1. TÌM ẢNH PINOUT CHUẨN XÁC (ELECTRONICS WP APIS + BING FILTERED + WIKIMEDIA)
// ----------------------------------------------------------------------------
export const SCRAPE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

export function isPrivateOrLocalHostname(hostname = '') {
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

export async function fetchPublicNoPrivateRedirect(targetUrl, options = {}, maxHops = 3) {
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

export function requireAdminSecret(request, env) {
  const adminSecret = String(env?.ADMIN_SECRET || '').trim();
  const providedSecret = String(request.headers.get('X-Admin-Secret') || '').trim();
  if (!adminSecret || providedSecret !== adminSecret) {
    return jsonRes({ ok: false, message: 'Yêu cầu X-Admin-Secret hợp lệ' }, 403);
  }
  return null;
}
