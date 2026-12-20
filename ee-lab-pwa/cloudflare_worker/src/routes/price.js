import { SCRAPE_HEADERS, jsonRes, decodeHtml, cleanText, stripAccents, parseVndNumber, formatVnd, cleanUrl, fetchPublicNoPrivateRedirect } from '../lib/http.js';

const MODULE_HINT_RE = /\b(module|board|kit|mach|esp32|esp8266|arduino|nano|uno|stm32|rp2040|sensor|oled|lcd|relay|dht|bme|bmp|mpu|hc-sr|ssd1306|ds18b20)\b/i;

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

export async function searchShopProducts(name, pkg = '') {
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

export async function scrapeProductUrlPrice(targetUrl, pkg = '') {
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
export async function fetchDescription(name) {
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

export async function handlePriceRoutes(path, request, url) {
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
  return null;
}
