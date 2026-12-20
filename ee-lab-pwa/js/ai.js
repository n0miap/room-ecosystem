// =========================================================================
// AI OVERVIEW SERVICE FOR EE LAB INVENTORY
// PRIORITY 1: GOOGLE GEMINI API (INTERACTIONS v1 + XOAY MODEL CHỐNG 429)
// PRIORITY 2: OPENAI / CHATGPT / LUNA 6.0 (TỰ ĐỘNG DỰ PHÒNG KHI GEMINI BẬN)
// TẦNG 0: BỘ NHỚ CACHE VĨNH VIỄN (0 TOKEN, 0MS)
// =========================================================================

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemma-4-26b-a4b-it',
];
const GEMINI_DEPRECATED_RE = /^gemini-(?:1\.5|2\.0|2\.5)-/i;
const GEMINI_MIN_INTERVAL_MS = 2200;

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_MODEL = 'luna-6.0';

const _aiInFlightRequests = new Map();
let _lastGeminiCallTs = 0;

// ================= 1. QUẢN LÝ BỘ NHỚ ĐỆM (AI KNOWLEDGE CACHE) =================
// Dữ liệu được nạp từ js/ai_cache.js + localStorage và tự động đồng bộ
let _aiRuntimeCache = {};

function initAiCache() {
  _aiRuntimeCache = {};

  // 1. Nạp từ file tĩnh js/ai_cache.js (nếu có)
  if (typeof window !== 'undefined' && window.AI_CACHE && typeof window.AI_CACHE === 'object') {
    for (const [k, v] of Object.entries(window.AI_CACHE)) {
      if (v && v.desc) {
        _aiRuntimeCache[k.toUpperCase()] = v;
      }
    }
  }

  // 2. Gộp thêm dữ liệu từ localStorage (những linh kiện vừa tra cứu trên trình duyệt)
  try {
    const localSaved = JSON.parse(localStorage.getItem('ee_ai_cache') || '{}');
    if (localSaved && typeof localSaved === 'object') {
      for (const [k, v] of Object.entries(localSaved)) {
        if (v && v.desc) {
          _aiRuntimeCache[k.toUpperCase()] = v;
        }
      }
    }
  } catch(e) {
    console.warn('[AI Cache] Lỗi đọc cache từ localStorage:', e);
  }

  // Cố gắng kéo thêm từ Python server nếu đang kết nối localhost
  fetchCacheFromServer();
}

async function fetchCacheFromServer() {
  const serverUrl = getActiveServerUrl();
  if (!serverUrl && serverUrl !== '') return;
  try {
    const res = await fetch(`${serverUrl}/api/ai/cache`, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const serverCache = await res.json();
      if (serverCache && typeof serverCache === 'object') {
        let added = 0;
        for (const [k, v] of Object.entries(serverCache)) {
          const upper = k.toUpperCase();
          if (!_aiRuntimeCache[upper]) {
            _aiRuntimeCache[upper] = v;
            added++;
          }
        }
        if (added > 0) updateAiSettingsUI();
      }
    }
  } catch(e) {}
}

function cleanAiCacheKey(rawName) {
  if (!rawName) return '';
  return String(rawName).trim().toUpperCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/(?:DIP|SOP|SOIC|TSSOP|QFP|QFN|PDIP|CDIP)[\s\-_0-9]*/gi, '')
    .replace(/[\s\-_]/g, '');
}

function lookupAiCache(rawName) {
  if (!rawName) return null;
  const key = cleanAiCacheKey(rawName);
  if (!key) return null;

  // 1. Khớp chính xác
  if (_aiRuntimeCache[key]) return _aiRuntimeCache[key];

  // Khớp theo tên viết hoa gốc
  const upper = String(rawName).trim().toUpperCase();
  if (_aiRuntimeCache[upper]) return _aiRuntimeCache[upper];

  // 2. Thử bỏ tiền tố nhà sản xuất (SN, MC, HD, DM...)
  const stripped = key.replace(/^(?:SN|MC|HD|DM|TC|HCF|HEF|MM|TI)/i, '');
  if (_aiRuntimeCache[stripped]) return _aiRuntimeCache[stripped];

  // 3. Thử bỏ hậu tố đóng gói / phân loại (VD: LM358N -> LM358, NE555P -> NE555)
  const noSuffix = key.replace(/(?:[NPD]|CN|CP|DR|CDR|IDR|EP|IP|AP|DT|PW)$/i, '');
  if (_aiRuntimeCache[noSuffix]) return _aiRuntimeCache[noSuffix];

  return null;
}

async function saveToAiCache(rawName, data) {
  if (!rawName || !data || !data.desc) return null;
  const key = cleanAiCacheKey(rawName);
  const rawUpper = String(rawName).trim().toUpperCase();
  const entry = {
    name: (data.name || rawName).trim(),
    desc: data.desc.trim(),
    pkg: (data.pkg || '').trim(),
    cat: (data.category || data.cat || '').trim(),
    subCat: (data.subCategory || data.subCat || '').trim(),
    pinout: (data.pinout || '').trim(),
    source: data.source || 'manual',
    savedAt: data.savedAt || new Date().toISOString()
  };

  _aiRuntimeCache[key] = entry;
  if (rawUpper && rawUpper !== key) {
    _aiRuntimeCache[rawUpper] = entry;
  }

  // 1. Lưu vào localStorage
  try {
    const localSaved = JSON.parse(localStorage.getItem('ee_ai_cache') || '{}');
    localSaved[key] = entry;
    if (rawUpper && rawUpper !== key) {
      localSaved[rawUpper] = entry;
    }
    localStorage.setItem('ee_ai_cache', JSON.stringify(localSaved));
  } catch(e) {}

  // 2. Gửi về Python server để ghi vĩnh viễn vào file js/ai_cache.js trên ổ cứng
  const serverUrl = getActiveServerUrl();
  if (serverUrl !== null) {
    try {
      const adminSecret = (localStorage.getItem('ee_worker_admin_secret') || '').trim();
      const hdrs = { 'Content-Type': 'application/json' };
      if (adminSecret) hdrs['X-Admin-Secret'] = adminSecret;
      fetch(`${serverUrl}/api/ai/cache/save`, {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({
          name: key,
          desc: entry.desc,
          pkg: entry.pkg,
          category: entry.cat,
          subCategory: entry.subCat,
          pinout: entry.pinout
        }),
        signal: AbortSignal.timeout(5000)
      }).catch(() => {});
    } catch(err) {}
  }

  updateAiSettingsUI();
  if (typeof updateKnowledgeDbUI === 'function' && !updateKnowledgeDbUI.__isLazyStub) {
    updateKnowledgeDbUI();
  }
  return entry;
}

async function deleteFromAiCache(rawName) {
  if (!rawName) return false;
  const key = cleanAiCacheKey(rawName);
  const rawUpper = String(rawName).trim().toUpperCase();

  delete _aiRuntimeCache[key];
  if (rawUpper && _aiRuntimeCache[rawUpper]) {
    delete _aiRuntimeCache[rawUpper];
  }

  // 1. Xóa trong localStorage
  try {
    const localSaved = JSON.parse(localStorage.getItem('ee_ai_cache') || '{}');
    delete localSaved[key];
    if (rawUpper) delete localSaved[rawUpper];
    localStorage.setItem('ee_ai_cache', JSON.stringify(localSaved));
  } catch(e) {}

  // 2. Gửi về server
  const serverUrl = getActiveServerUrl();
  if (serverUrl !== null) {
    try {
      const adminSecret = (localStorage.getItem('ee_worker_admin_secret') || '').trim();
      const hdrs = { 'Content-Type': 'application/json' };
      if (adminSecret) hdrs['X-Admin-Secret'] = adminSecret;
      fetch(`${serverUrl}/api/ai/cache/delete`, {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({ name: key }),
        signal: AbortSignal.timeout(5000)
      }).catch(() => {});
    } catch(err) {}
  }

  updateAiSettingsUI();
  if (typeof updateKnowledgeDbUI === 'function' && !updateKnowledgeDbUI.__isLazyStub) {
    updateKnowledgeDbUI();
  }
  return true;
}

function clearAiCache() {
  if (!confirm('Bạn có chắc chắn muốn xóa toàn bộ bộ nhớ đệm (cache) linh kiện đã lưu không?')) return;
  localStorage.removeItem('ee_ai_cache');
  _aiRuntimeCache = {};
  if (typeof window !== 'undefined' && window.AI_CACHE) {
    for (const [k, v] of Object.entries(window.AI_CACHE)) {
      _aiRuntimeCache[k.toUpperCase()] = v;
    }
  }
  updateAiSettingsUI();
  if (typeof updateKnowledgeDbUI === 'function' && !updateKnowledgeDbUI.__isLazyStub) {
    updateKnowledgeDbUI();
  }
  alert('Đã làm trống bộ nhớ đệm trên trình duyệt.');
}

function exportAiCacheToFile() {
  const jsonStr = JSON.stringify(_aiRuntimeCache, null, 2);
  const jsContent = `// =========================================================================\n// AI COMPONENT KNOWLEDGE CACHE (BỘ NHỚ LINH KIỆN ĐÃ TỪNG TRA CỨU AI)\n// Tự động lưu trữ vĩnh viễn trên máy - Tra cứu lại tốn 0 token, 0ms!\n// =========================================================================\n\nconst AI_CACHE = ${jsonStr};\n\nif (typeof window !== 'undefined') {\n  window.AI_CACHE = AI_CACHE;\n}\n`;
  const blob = new Blob([jsContent], { type: 'application/javascript;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = 'ai_cache.js';
  a.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

// ================= 2. CẤU HÌNH GEMINI (ƯU TIÊN 1) & CHATGPT/LUNA (ƯU TIÊN 2) =================
function normalizeGeminiModel(rawModel) {
  const m = String(rawModel || '').trim().replace(/^models\//i, '');
  if (!m || GEMINI_DEPRECATED_RE.test(m)) return DEFAULT_GEMINI_MODEL;
  return m;
}

function getGeminiApiKey() {
  return (localStorage.getItem('ee_gemini_api_key') || '').trim();
}

function setGeminiApiKey(key) {
  if (key && key.trim()) {
    localStorage.setItem('ee_gemini_api_key', key.trim());
  } else {
    localStorage.removeItem('ee_gemini_api_key');
  }
}

function getGeminiModel() {
  const raw = (localStorage.getItem('ee_gemini_model') || '').trim();
  const normalized = normalizeGeminiModel(raw);
  if (raw && raw !== normalized) {
    localStorage.setItem('ee_gemini_model', normalized);
  }
  return normalized;
}

function setGeminiModel(model) {
  localStorage.setItem('ee_gemini_model', normalizeGeminiModel(model));
}

function getAiAutoFallback() {
  return localStorage.getItem('ee_ai_auto_fallback') !== 'false';
}

function setAiAutoFallback(enabled) {
  localStorage.setItem('ee_ai_auto_fallback', enabled ? 'true' : 'false');
}

function getGeminiCooldowns() {
  try {
    return JSON.parse(sessionStorage.getItem('ee_gemini_cooldowns') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function markGeminiModelCooldown(model, isDailyLimit = false) {
  if (!model) return;
  try {
    const map = getGeminiCooldowns();
    const durationMs = isDailyLimit ? 15 * 60 * 1000 : 65 * 1000;
    map[model] = Date.now() + durationMs;
    sessionStorage.setItem('ee_gemini_cooldowns', JSON.stringify(map));
  } catch (_) {}
}

function isGeminiModelCoolingDown(model) {
  const map = getGeminiCooldowns();
  const until = Number(map[model] || 0);
  return until > Date.now();
}

function clearGeminiCooldowns() {
  try {
    sessionStorage.removeItem('ee_gemini_cooldowns');
  } catch (_) {}
}

async function waitForGeminiPacer() {
  const elapsed = Date.now() - _lastGeminiCallTs;
  if (_lastGeminiCallTs > 0 && elapsed < GEMINI_MIN_INTERVAL_MS) {
    await new Promise((r) => setTimeout(r, GEMINI_MIN_INTERVAL_MS - elapsed));
  }
  _lastGeminiCallTs = Date.now();
}

function getOpenAiApiKey() {
  return (localStorage.getItem('ee_openai_api_key') || '').trim();
}

function setOpenAiApiKey(key) {
  if (key) {
    localStorage.setItem('ee_openai_api_key', key.trim());
  } else {
    localStorage.removeItem('ee_openai_api_key');
  }
}

function getOpenAiBaseUrl() {
  return (localStorage.getItem('ee_openai_base_url') || DEFAULT_OPENAI_BASE_URL).trim();
}

function setOpenAiBaseUrl(url) {
  localStorage.setItem('ee_openai_base_url', (url || DEFAULT_OPENAI_BASE_URL).trim());
}

function getOpenAiModel() {
  return (localStorage.getItem('ee_openai_model') || DEFAULT_OPENAI_MODEL).trim();
}

function setOpenAiModel(model) {
  localStorage.setItem('ee_openai_model', (model || DEFAULT_OPENAI_MODEL).trim());
}

function getActiveServerUrl() {
  if (typeof pinoutServerUrl !== 'undefined' && pinoutServerUrl) {
    return String(pinoutServerUrl).trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    return '';
  }
  return null;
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
    const parts = data.outputs
      .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
      .map((item) => item.text);
    if (parts.length > 0) return parts.join('\n').trim();
  }
  return '';
}

// PROMPT SIÊU NGẮN TỐI ƯU HÓA TOKEN
function getAiComponentPrompt(rawName) {
  return `Mã: "${rawName}". JSON: {"desc":"<chức năng tiếng Việt <=60 ký tự>","pkg":"<kiểu chân>","cat":"<Logic IC|Analog / Op-Amp|MCU / Board|Cảm biến / Module|Công suất|Điện trở|Tụ điện|Diode / Transistor|Thụ động / Khác>","sub":"<nhóm con nếu có>"}`;
}

// TRÍCH XUẤT JSON AN TOÀN
function parseAiJsonResponse(rawText) {
  if (!rawText) return null;
  try {
    const cleanJson = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    return JSON.parse(cleanJson);
  } catch(e) {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch(err2) {}
    }
  }
  return null;
}

// ================= 3. GỌI GEMINI (PRIORITY 1) & OPENAI/CHATGPT (PRIORITY 2) =================
async function fetchGeminiOverview(rawName, options = {}) {
  if (!rawName) return { ok: false, error: 'NO_NAME', message: 'Chưa có tên linh kiện' };
  const skipCache = !!options.skipCache;

  if (!skipCache) {
    const cached = lookupAiCache(rawName);
    if (cached && cached.desc) {
      return {
        ok: true,
        desc: cached.desc,
        pkg: cached.pkg || '',
        category: cached.cat || cached.category || '',
        subCategory: cached.subCat || cached.subCategory || '',
        modelUsed: 'Bộ nhớ cache nội bộ (0 token)',
        cached: true,
        provider: 'cache',
      };
    }
  }

  const geminiKey = getGeminiApiKey();
  if (!geminiKey) {
    return { ok: false, error: 'NO_KEY', message: 'Chưa cài đặt Gemini API Key' };
  }

  const primaryModel = getGeminiModel();
  const allCandidates = Array.from(new Set([primaryModel, ...GEMINI_FALLBACK_MODELS]));
  const availableModels = allCandidates.filter((m) => !isGeminiModelCoolingDown(m));
  if (availableModels.length === 0) {
    return {
      ok: false,
      error: 'RATE_LIMIT',
      message: 'Các model Gemini đang tạm nghỉ để tránh vượt hạn mức (429)',
    };
  }

  await waitForGeminiPacer();

  // 1. Thử qua Server / Cloudflare Worker (ẩn browser CORS & đồng bộ Firebase aiCache)
  const serverUrl = getActiveServerUrl();
  if (serverUrl !== null) {
    try {
      const pRes = await fetch(`${serverUrl}/api/ai/overview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'gemini',
          name: rawName,
          geminiApiKey: geminiKey,
          geminiModel: availableModels[0],
          skipCache,
        }),
        signal: AbortSignal.timeout(30000),
      });
      const pData = await pRes.json().catch(() => null);
      if (pData && Array.isArray(pData.rateLimitedModels)) {
        pData.rateLimitedModels.forEach((m) => markGeminiModelCooldown(m, false));
      }
      if (pRes.ok && pData && pData.ok) {
        if (pData.desc) saveToAiCache(rawName, { ...pData, source: 'gemini' });
        return pData;
      }
      if (pData && pData.message && /429|quota|exhausted/i.test(pData.message)) {
        return { ok: false, error: 'RATE_LIMIT', message: pData.message };
      }
    } catch (e) {
      console.warn('Proxy Gemini không phản hồi, gọi trực tiếp Interactions API:', e);
    }
  }

  // 2. Gọi trực tiếp Gemini Interactions API v1 (hỗ trợ xoay model tự động khi gặp 429)
  const prompt = getAiComponentPrompt(rawName);
  let lastErr = '';

  for (const model of availableModels) {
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
      const res = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(25000),
      });

      if (res.ok) {
        const data = await res.json();
        const rawText = extractGeminiInteractionText(data);
        const parsed = parseAiJsonResponse(rawText);
        if (!parsed) {
          lastErr = `${model}: Không đọc được JSON từ Gemini`;
          continue;
        }
        const result = {
          ok: true,
          desc: parsed.desc || '',
          pkg: parsed.pkg || '',
          category: parsed.cat || parsed.category || '',
          subCategory: parsed.sub || parsed.subCategory || '',
          modelUsed: model,
          cached: false,
          provider: 'gemini',
          rotatedFrom: model !== availableModels[0] ? availableModels[0] : '',
        };
        if (result.desc) {
          saveToAiCache(rawName, { ...result, source: 'gemini' });
        }
        return result;
      }

      const errJson = await res.json().catch(() => null);
      const errMsg = errJson?.error?.message || `HTTP ${res.status}`;
      lastErr = `${model}: ${errMsg}`;

      if (res.status === 401 || res.status === 403) {
        return { ok: false, error: 'INVALID_KEY', message: `Gemini API Key không hợp lệ (${errMsg})`, modelUsed: model };
      }
      if (res.status === 429 || res.status === 503) {
        const isDaily = /day|daily|rpd|per\s*day/i.test(errMsg);
        markGeminiModelCooldown(model, isDaily);
        continue;
      }
      if (res.status === 400 || res.status === 404) {
        continue;
      }
    } catch (err) {
      lastErr = `${model}: ${err.message || err}`;
    }
  }

  return {
    ok: false,
    error: 'GEMINI_FAILED',
    message: lastErr || 'Gemini đang bận hoặc hết hạn mức miễn phí',
  };
}

async function fetchOpenAiOverview(rawName, options = {}) {
  if (!rawName) return { ok: false, error: 'NO_NAME', message: 'Chưa có tên linh kiện' };
  const skipCache = !!options.skipCache;

  // BƯỚC 1: KIỂM TRA BỘ NHỚ CACHE TRƯỚC TIÊN (0 TOKEN, 0MS!)
  if (!skipCache) {
    const cached = lookupAiCache(rawName);
    if (cached && cached.desc) {
      console.log(`[AI Cache] Tìm thấy trong bộ nhớ cache cho "${rawName}" (0 token)`);
      return {
        ok: true,
        desc: cached.desc,
        pkg: cached.pkg || '',
        category: cached.cat || cached.category || '',
        subCategory: cached.subCat || cached.subCategory || '',
        modelUsed: 'Bộ nhớ cache nội bộ (0 token)',
        cached: true,
        provider: 'openai'
      };
    }
  }

  const apiKey = getOpenAiApiKey();
  if (!apiKey) {
    return { ok: false, error: 'NO_KEY', message: 'Chưa cài đặt ChatGPT / Luna 6.0 API Key' };
  }

  const baseUrl = getOpenAiBaseUrl();
  const model = getOpenAiModel() || DEFAULT_OPENAI_MODEL;
  const prompt = getAiComponentPrompt(rawName);

  // BƯỚC 2: Thử qua Python server / Worker nếu có
  const serverUrl = getActiveServerUrl();
  if (serverUrl !== null) {
    try {
      const pRes = await fetch(`${serverUrl}/api/ai/overview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'openai',
          name: rawName,
          apiKey: apiKey,
          openaiApiKey: apiKey,
          baseUrl: baseUrl,
          model: model,
          skipCache,
        }),
        signal: AbortSignal.timeout(35000)
      });
      if (pRes.ok) {
        const pData = await pRes.json();
        if (pData && pData.ok) {
          saveToAiCache(rawName, { ...pData, source: 'openai' });
          return pData;
        }
      }
    } catch(e) {
      console.warn('Proxy qua server không phản hồi, gọi trực tiếp endpoint:', e);
    }
  }

  // BƯỚC 3: Gọi trực tiếp endpoint OpenAI / Luna từ trình duyệt
  let endpoint = baseUrl.trim().replace(/\/+$/, '');
  if (!endpoint.endsWith('/chat/completions')) {
    endpoint += '/chat/completions';
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: "system", content: "Kỹ sư điện tử. Trả JSON thuần túy." },
          { role: "user", content: prompt }
        ],
        temperature: 0.1,
        max_tokens: 350
      }),
      signal: AbortSignal.timeout(35000)
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      const errMsg = errJson?.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: 'API_ERROR', message: errMsg, modelUsed: model };
    }

    const data = await res.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    const parsed = parseAiJsonResponse(rawContent);

    if (!parsed) {
      return { ok: false, error: 'JSON_PARSE', message: 'Không thể đọc định dạng JSON từ AI', rawContent, modelUsed: model };
    }

    const result = {
      ok: true,
      desc: parsed.desc || '',
      pkg: parsed.pkg || '',
      category: parsed.cat || parsed.category || '',
      subCategory: parsed.sub || parsed.subCategory || '',
      modelUsed: model,
      cached: false,
      provider: 'openai'
    };

    if (result.desc) {
      saveToAiCache(rawName, { ...result, source: 'openai' });
    }

    return result;
  } catch(err) {
    return { ok: false, error: 'FETCH_ERROR', message: err.message || 'Lỗi kết nối tới endpoint ChatGPT / Luna' };
  }
}

// HÀM ĐIỀU PHỐI CHÍNH: CACHE -> PRIORITY 1 (GEMINI) -> PRIORITY 2 (CHATGPT/LUNA)
async function fetchAiComponentOverview(rawName, options = {}) {
  if (!rawName) return { ok: false, error: 'NO_NAME', message: 'Chưa có tên linh kiện' };
  const skipCache = !!options.skipCache;

  // TẦNG 0: Kiểm tra bộ nhớ cache trước (0 token, 0ms)
  if (!skipCache) {
    const cached = lookupAiCache(rawName);
    if (cached && cached.desc) {
      return {
        ok: true,
        desc: cached.desc,
        pkg: cached.pkg || '',
        category: cached.cat || cached.category || '',
        subCategory: cached.subCat || cached.subCategory || '',
        modelUsed: 'Bộ nhớ cache nội bộ (0 token)',
        cached: true,
        provider: 'cache',
      };
    }
  }

  const dedupKey = cleanAiCacheKey(rawName) || rawName.toUpperCase();
  if (!skipCache && _aiInFlightRequests.has(dedupKey)) {
    return await _aiInFlightRequests.get(dedupKey);
  }

  const runner = (async () => {
    const hasGemini = !!getGeminiApiKey();
    const hasOpenAi = !!getOpenAiApiKey();
    let geminiErr = '';

    // ƯU TIÊN #1: GOOGLE GEMINI API (xoay model chống 429)
    if (hasGemini) {
      const gRes = await fetchGeminiOverview(rawName, options);
      if (gRes && gRes.ok) return gRes;
      geminiErr = gRes?.message || 'Gemini không phản hồi';
    }

    // ƯU TIÊN #2: CHATGPT / OPENAI / LUNA 6.0 (dự phòng hoặc khi chưa có key Gemini)
    if (hasOpenAi && (!hasGemini || getAiAutoFallback())) {
      const oRes = await fetchOpenAiOverview(rawName, options);
      if (oRes && oRes.ok) {
        if (geminiErr) oRes.fallbackFrom = `Gemini (${geminiErr})`;
        return oRes;
      }
      const oErr = oRes?.message || 'ChatGPT/Luna lỗi';
      return {
        ok: false,
        error: 'ALL_FAILED',
        message: geminiErr ? `Gemini: ${geminiErr} | Dự phòng ChatGPT: ${oErr}` : oErr,
      };
    }

    return {
      ok: false,
      error: hasGemini ? 'GEMINI_FAILED' : 'NO_KEY',
      message: geminiErr || 'Chưa cài đặt API Key cho Gemini hoặc ChatGPT / Luna 6.0',
    };
  })();

  if (!skipCache) {
    _aiInFlightRequests.set(dedupKey, runner);
  }
  try {
    return await runner;
  } finally {
    _aiInFlightRequests.delete(dedupKey);
  }
}

// ================= 4. GIAO DIỆN CÀI ĐẶT AI =================
function updateAiSettingsUI() {
  const geminiKey = getGeminiApiKey();
  const geminiModel = getGeminiModel();
  const openAiKey = getOpenAiApiKey();

  const geminiKeyInput = document.getElementById('geminiApiKeyInput');
  const geminiModelInput = document.getElementById('geminiModelInput');
  const geminiKeyBadge = document.getElementById('geminiKeyStatusBadge');
  const fallbackCheckbox = document.getElementById('aiAutoFallbackCheckbox');
  const priorityBadge = document.getElementById('aiPrioritySummaryBadge');

  if (geminiKeyInput) geminiKeyInput.value = geminiKey;
  if (geminiModelInput) geminiModelInput.value = geminiModel;
  if (fallbackCheckbox) fallbackCheckbox.checked = getAiAutoFallback();

  if (geminiKeyBadge) {
    if (geminiKey) {
      geminiKeyBadge.textContent = 'Đã cài key ✓';
      geminiKeyBadge.className = 'text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/30 px-2 py-0.5 rounded font-mono font-medium';
    } else {
      geminiKeyBadge.textContent = 'Chưa cài key';
      geminiKeyBadge.className = 'text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded font-mono';
    }
  }

  if (priorityBadge) {
    if (geminiKey && openAiKey) {
      priorityBadge.textContent = '1. Gemini → 2. ChatGPT';
      priorityBadge.className = 'text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded font-mono font-medium';
    } else if (geminiKey) {
      priorityBadge.textContent = 'Chỉ Gemini (#1)';
      priorityBadge.className = 'text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/30 px-2 py-0.5 rounded font-mono font-medium';
    } else if (openAiKey) {
      priorityBadge.textContent = 'Chỉ ChatGPT/Luna (#2)';
      priorityBadge.className = 'text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-mono font-medium';
    } else {
      priorityBadge.textContent = 'Chưa cài Key';
      priorityBadge.className = 'text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded font-mono';
    }
  }

  const openAiKeyInput = document.getElementById('openaiApiKeyInput');
  const openAiBaseUrlInput = document.getElementById('openaiBaseUrlInput');
  const openAiModelInput = document.getElementById('openaiModelInput');
  const openAiKeyBadge = document.getElementById('openaiKeyStatusBadge');

  if (openAiKeyInput) openAiKeyInput.value = openAiKey;
  if (openAiBaseUrlInput) openAiBaseUrlInput.value = getOpenAiBaseUrl();
  if (openAiModelInput) openAiModelInput.value = getOpenAiModel();

  if (openAiKeyBadge) {
    if (openAiKey) {
      openAiKeyBadge.textContent = 'Đã cài key ✓';
      openAiKeyBadge.className = 'text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded font-mono font-medium';
    } else {
      openAiKeyBadge.textContent = 'Chưa cài key';
      openAiKeyBadge.className = 'text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded font-mono';
    }
  }

  // Cập nhật số lượng linh kiện trong cache
  const cacheCountEl = document.getElementById('aiCacheCountBadge');
  if (cacheCountEl) {
    const count = Object.keys(_aiRuntimeCache).length;
    cacheCountEl.textContent = `${count} linh kiện`;
  }

  if (window.lucide) lucide.createIcons();
}

function saveGeminiConfig() {
  const keyInput = document.getElementById('geminiApiKeyInput');
  const modelInput = document.getElementById('geminiModelInput');
  const rawKey = (keyInput ? keyInput.value : '').trim();
  const rawModel = (modelInput ? modelInput.value : '').trim();
  const normalizedModel = normalizeGeminiModel(rawModel);

  setGeminiApiKey(rawKey);
  setGeminiModel(normalizedModel);
  clearGeminiCooldowns();
  if (modelInput && rawModel && rawModel !== normalizedModel) {
    modelInput.value = normalizedModel;
  }
  updateAiSettingsUI();
  if (typeof isAuthenticated === 'function' && isAuthenticated() && typeof saveData === 'function') {
    saveData();
  }

  const testBox = document.getElementById('geminiTestResult');
  if (testBox) {
    testBox.classList.remove('hidden');
    if (rawKey) {
      const upgradedNote = rawModel && rawModel !== normalizedModel
        ? ` (Đã tự nâng cấp model cũ "${rawModel}" → "${normalizedModel}")`
        : '';
      testBox.innerHTML = `<span class="text-sky-300 font-semibold">✓ Đã lưu Gemini API (${normalizedModel})${upgradedNote}. Bấm "Thử nghiệm Gemini" để kiểm tra!</span>`;
    } else {
      testBox.innerHTML = `<span class="text-amber-400">Vui lòng dán Gemini API Key (bắt đầu bằng AIza...) để bật Priority #1.</span>`;
    }
  }
}

function clearGeminiConfig() {
  setGeminiApiKey('');
  clearGeminiCooldowns();
  updateAiSettingsUI();
  if (typeof isAuthenticated === 'function' && isAuthenticated() && typeof saveData === 'function') {
    saveData();
  }
  const testBox = document.getElementById('geminiTestResult');
  if (testBox) {
    testBox.classList.remove('hidden');
    testBox.innerHTML = `<span class="text-slate-400">Đã xóa Gemini API Key.</span>`;
  }
}

function setQuickGeminiModel(modelName) {
  const normalized = normalizeGeminiModel(modelName);
  const input = document.getElementById('geminiModelInput');
  if (input) input.value = normalized;
  setGeminiModel(normalized);
}

function toggleGeminiKeyVisibility() {
  const input = document.getElementById('geminiApiKeyInput');
  const icon = document.getElementById('geminiKeyEyeIcon');
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
  if (icon) icon.setAttribute('data-lucide', input.type === 'password' ? 'eye' : 'eye-off');
  if (window.lucide) lucide.createIcons();
}

function toggleAiAutoFallbackSetting(checked) {
  setAiAutoFallback(!!checked);
  updateAiSettingsUI();
  if (typeof isAuthenticated === 'function' && isAuthenticated() && typeof saveData === 'function') {
    saveData();
  }
}

async function testGeminiConnection() {
  saveGeminiConfig();
  const key = getGeminiApiKey();
  const testBox = document.getElementById('geminiTestResult');
  const btn = document.getElementById('btnTestGemini');

  if (!key) {
    if (testBox) {
      testBox.classList.remove('hidden');
      testBox.innerHTML = `<span class="text-rose-400 font-medium">Vui lòng dán Gemini API Key (AIza...) vào ô trước khi thử nghiệm!</span>`;
    }
    return;
  }

  const model = getGeminiModel();
  if (testBox) {
    testBox.classList.remove('hidden');
    testBox.innerHTML = `<span class="text-sky-300 flex items-center gap-1.5"><i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Đang test gọi trực tiếp Gemini API (${model}, không qua cache)...</span>`;
    if (window.lucide) lucide.createIcons();
  }
  if (btn) btn.disabled = true;

  const result = await fetchGeminiOverview('LM358', { skipCache: true });
  if (btn) btn.disabled = false;

  if (testBox) {
    if (result.ok) {
      const rotateNote = result.rotatedFrom ? ` <span class="text-amber-300 font-mono text-[10px]">(Đã tự xoay từ ${escapeHtml(result.rotatedFrom)} do 429)</span>` : '';
      testBox.innerHTML = `
        <div class="text-emerald-400 font-semibold mb-1 flex items-center gap-1 flex-wrap">
          <i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-400"></i> Thành công! (${escapeHtml(result.modelUsed)})${rotateNote}
        </div>
        <div class="text-[11px] text-slate-300">
          • <b>Mô tả:</b> ${escapeHtml(result.desc)}<br>
          • <b>Package:</b> ${escapeHtml(result.pkg)}<br>
          • <b>Phân loại:</b> ${escapeHtml(result.category)} &gt; ${escapeHtml(result.subCategory || 'N/A')}
        </div>
      `;
    } else {
      testBox.innerHTML = `
        <div class="text-rose-400 font-semibold mb-1 flex items-center gap-1">
          <i data-lucide="alert-triangle" class="w-3.5 h-3.5 text-rose-400"></i> Lỗi Gemini (${escapeHtml(model)}):
        </div>
        <div class="text-[11px] text-rose-300">${escapeHtml(result.message)}</div>
      `;
    }
    if (window.lucide) lucide.createIcons();
  }
}

async function checkGeminiAvailableModels() {
  saveGeminiConfig();
  const key = getGeminiApiKey();
  const testBox = document.getElementById('geminiTestResult');
  const btn = document.getElementById('btnCheckGeminiModels');
  if (!key) {
    if (testBox) {
      testBox.classList.remove('hidden');
      testBox.innerHTML = `<span class="text-rose-400 font-medium">Hãy dán Gemini API Key trước để kiểm tra danh sách model hỗ trợ!</span>`;
    }
    return;
  }
  if (btn) btn.disabled = true;
  if (testBox) {
    testBox.classList.remove('hidden');
    testBox.innerHTML = `<span class="text-sky-300 flex items-center gap-1.5"><i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Đang hỏi Google AI các model đang hoạt động cho key này...</span>`;
    if (window.lucide) lucide.createIcons();
  }

  try {
    let models = [];
    const serverUrl = getActiveServerUrl();
    if (serverUrl !== null) {
      try {
        const pr = await fetch(`${serverUrl}/api/ai/gemini-models`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: key }),
          signal: AbortSignal.timeout(10000),
        });
        const pd = await pr.json().catch(() => null);
        if (pr.ok && pd && pd.ok && Array.isArray(pd.models)) {
          models = pd.models;
        }
      } catch (_) {}
    }
    if (models.length === 0) {
      const r = await fetch('https://generativelanguage.googleapis.com/v1/models?pageSize=100', {
        headers: { 'x-goog-api-key': key },
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) {
        const ej = await r.json().catch(() => null);
        throw new Error(ej?.error?.message || `HTTP ${r.status}`);
      }
      const d = await r.json();
      models = (d.models || [])
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((id) => id && !GEMINI_DEPRECATED_RE.test(id) && /^(gemini-[34]|gemma-[34])/i.test(id) && !/embedding|tts|image|omni|transcribe|live/i.test(id));
    }

    if (testBox) {
      if (models.length > 0) {
        const badges = models
          .slice(0, 12)
          .map((m) => `<button type="button" data-model="${escapeHtml(m)}" onclick="setQuickGeminiModel(this.dataset.model)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-sky-900/50 border border-sky-500/30 text-sky-300 font-mono text-[10px]">${escapeHtml(m)}</button>`)
          .join(' ');
        testBox.innerHTML = `<div class="text-emerald-400 font-semibold mb-1">✓ Key hợp lệ! Các model text/JSON đang hoạt động (bấm để chọn):</div><div class="flex flex-wrap gap-1">${badges}</div>`;
      } else {
        testBox.innerHTML = `<span class="text-amber-300">Key hợp lệ nhưng chưa thấy model Gemini 3/4 text nào được bật trên project này.</span>`;
      }
    }
  } catch (e) {
    if (testBox) {
      testBox.innerHTML = `<span class="text-rose-400">Không kiểm tra được model: ${escapeHtml(e.message)}</span>`;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function saveOpenAiConfig() {
  const keyInput = document.getElementById('openaiApiKeyInput');
  const baseUrlInput = document.getElementById('openaiBaseUrlInput');
  const modelInput = document.getElementById('openaiModelInput');

  const key = (keyInput ? keyInput.value : '').trim();
  const baseUrl = (baseUrlInput ? baseUrlInput.value : '').trim() || DEFAULT_OPENAI_BASE_URL;
  const model = (modelInput ? modelInput.value : '').trim() || DEFAULT_OPENAI_MODEL;

  setOpenAiApiKey(key);
  setOpenAiBaseUrl(baseUrl);
  setOpenAiModel(model);
  updateAiSettingsUI();
  if (typeof isAuthenticated === 'function' && isAuthenticated() && typeof saveData === 'function') {
    saveData();
  }

  const testBox = document.getElementById('openaiTestResult');
  if (testBox) {
    testBox.classList.remove('hidden');
    if (key) {
      testBox.innerHTML = `<span class="text-emerald-400 font-semibold">✓ Đã lưu cấu hình ChatGPT / Luna (${model}). Bấm "Thử nghiệm AI" để kiểm tra!</span>`;
    } else {
      testBox.innerHTML = `<span class="text-amber-400">Đã lưu. Dán API Key nếu muốn dùng làm dự phòng #2.</span>`;
    }
  }
}

function clearOpenAiConfig() {
  setOpenAiApiKey('');
  updateAiSettingsUI();
  if (typeof isAuthenticated === 'function' && isAuthenticated() && typeof saveData === 'function') {
    saveData();
  }
  const testBox = document.getElementById('openaiTestResult');
  if (testBox) {
    testBox.classList.remove('hidden');
    testBox.innerHTML = `<span class="text-slate-400">Đã xóa key Luna 6.0 / OpenAI.</span>`;
  }
}

function setQuickOpenAiModel(modelName) {
  const input = document.getElementById('openaiModelInput');
  if (input) input.value = modelName;
  setOpenAiModel(modelName);
}

function toggleOpenAiKeyVisibility() {
  const input = document.getElementById('openaiApiKeyInput');
  const icon = document.getElementById('openaiKeyEyeIcon');
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
  if (icon) icon.setAttribute('data-lucide', input.type === 'password' ? 'eye' : 'eye-off');
  if (window.lucide) lucide.createIcons();
}

async function testOpenAiConnection() {
  saveOpenAiConfig();
  const key = getOpenAiApiKey();
  const testBox = document.getElementById('openaiTestResult');
  const btn = document.getElementById('btnTestOpenAi');

  if (!key) {
    if (testBox) {
      testBox.classList.remove('hidden');
      testBox.innerHTML = `<span class="text-rose-400 font-medium">Vui lòng dán API Key vào ô trước khi thử nghiệm!</span>`;
    }
    return;
  }

  const model = getOpenAiModel() || 'luna-6.0';

  if (testBox) {
    testBox.classList.remove('hidden');
    testBox.innerHTML = `<span class="text-emerald-300 flex items-center gap-1.5"><i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Đang test gọi trực tiếp ${model} (phân tích chip "LM358", không qua cache)...</span>`;
    if (window.lucide) lucide.createIcons();
  }
  if (btn) btn.disabled = true;

  const result = await fetchOpenAiOverview('LM358', { skipCache: true });
  if (btn) btn.disabled = false;

  if (testBox) {
    if (result.ok) {
      testBox.innerHTML = `
        <div class="text-emerald-400 font-semibold mb-1 flex items-center gap-1">
          <i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-400"></i> Thành công! (${escapeHtml(result.modelUsed)})
        </div>
        <div class="text-[11px] text-slate-300">
          • <b>Mô tả:</b> ${escapeHtml(result.desc)}<br>
          • <b>Package:</b> ${escapeHtml(result.pkg)}<br>
          • <b>Phân loại:</b> ${escapeHtml(result.category)} &gt; ${escapeHtml(result.subCategory || 'N/A')}
        </div>
      `;
    } else {
      testBox.innerHTML = `
        <div class="text-rose-400 font-semibold mb-1 flex items-center gap-1">
          <i data-lucide="alert-triangle" class="w-3.5 h-3.5 text-rose-400"></i> Lỗi kết nối (${escapeHtml(model)}):
        </div>
        <div class="text-[11px] text-rose-300">${escapeHtml(result.message)}</div>
      `;
    }
    if (window.lucide) lucide.createIcons();
  }
}

// ================= 5. BẤM NÚT "AI OVERVIEW" TRONG MODAL =================
async function askAiForDesc(manualClick = true) {
  const nameInput = document.getElementById('partName');
  const descInput = document.getElementById('partDesc');
  const pkgInput = document.getElementById('partPackage');
  const catSelect = document.getElementById('partCategory');
  const subSelect = document.getElementById('partSubCategory');
  const badge = document.getElementById('descAutoBadge');
  const aiBtn = document.getElementById('btnAiDesc');
  const rawName = nameInput ? nameInput.value.trim() : '';

  if (!rawName) {
    if (manualClick) {
      alert('Vui lòng nhập Tên / Mã linh kiện trước khi dùng AI!');
      if (nameInput) nameInput.focus();
    }
    return;
  }

  // Kiểm tra trước nếu đã có trong cache
  const cached = lookupAiCache(rawName);
  const hasGemini = !!getGeminiApiKey();
  const hasOpenAi = !!getOpenAiApiKey();
  const hasKey = hasGemini || hasOpenAi;

  if (!cached && !hasKey) {
    if (manualClick) {
      openSettingsModal('ai');
      alert('Chưa cài đặt API Key cho Gemini (Ưu tiên 1) hoặc ChatGPT / Luna 6.0! Hãy dán key để kích hoạt AI Overview nhé.');
    } else if (badge) {
      badge.innerHTML = `<i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-400"></i> <span>Chưa có trong DB. <button type="button" onclick="openSettingsModal('ai')" class="text-emerald-300 underline font-semibold hover:text-white">Cài đặt API Key AI</button> để tự tóm tắt</span>`;
      badge.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    }
    return;
  }

  // Khi người dùng CHỦ ĐỘNG bấm nút "AI Overview" và đã cài key -> bỏ qua cache cũ để AI viết lại mô tả mới
  // Khi tự động chạy (manualClick = false) -> ưu tiên lấy từ cache (0 token)
  const forceRefresh = !!manualClick && hasKey;
  const activeLabel = hasGemini ? `Gemini (${getGeminiModel()})` : (getOpenAiModel() || 'Luna 6.0');
  const prevBtnHtml = aiBtn ? aiBtn.innerHTML : '';

  if (aiBtn && forceRefresh) {
    aiBtn.disabled = true;
    aiBtn.innerHTML = '<i data-lucide="loader-2" class="w-3 h-3 animate-spin text-emerald-400"></i> Đang viết...';
  }
  if (badge) {
    const loadingText = forceRefresh
      ? `Đang gọi ${activeLabel} viết lại mô tả mới cho "${rawName}"...`
      : (cached ? 'Đang đọc từ bộ nhớ cache...' : `${activeLabel} đang phân tích "${rawName}"...`);
    badge.innerHTML = `<i data-lucide="loader-2" class="w-3.5 h-3.5 text-emerald-400 animate-spin"></i> <span>✨ ${escapeHtml(loadingText)}</span>`;
    badge.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
  }

  let aiRes;
  try {
    aiRes = await fetchAiComponentOverview(rawName, { skipCache: forceRefresh });
  } finally {
    if (aiBtn && forceRefresh) {
      aiBtn.disabled = false;
      aiBtn.innerHTML = prevBtnHtml;
      if (window.lucide) lucide.createIcons();
    }
  }

  const modalEl = document.getElementById('partModal');
  if (!modalEl || modalEl.classList.contains('hidden') || (nameInput && nameInput.value.trim() !== rawName)) {
    return;
  }

  if (aiRes && aiRes.ok && aiRes.desc) {
    if (descInput) descInput.value = aiRes.desc;
    if (pkgInput && (!pkgInput.value || manualClick) && aiRes.pkg) {
      pkgInput.value = aiRes.pkg;
    }
    if (aiRes.category && catSelect) {
      const matched = typeof findCategoryMatch === 'function' ? findCategoryMatch(aiRes.category) : aiRes.category;
      if (matched) catSelect.value = matched;
    }
    if (typeof handleCategoryChange === 'function') handleCategoryChange();

    if (subSelect && (!subSelect.value || manualClick) && aiRes.subCategory) {
      subSelect.value = aiRes.subCategory;
    }

    if (badge) {
      const statusTag = (forceRefresh && !aiRes.cached)
        ? ' [Đã viết mới]'
        : (aiRes.cached ? ' [Bộ nhớ cache - 0 token]' : '');
      const fallbackNote = aiRes.fallbackFrom ? ` [Dự phòng từ ${aiRes.fallbackFrom}]` : '';
      badge.innerHTML = `<i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-400"></i> <span>✨ AI (${escapeHtml((aiRes.modelUsed || activeLabel) + statusTag + fallbackNote)}): <b>${escapeHtml(rawName)}</b> • ${escapeHtml(aiRes.desc)}</span>`;
      badge.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    }

    // Auto fetch pinout image if empty
    const pinoutInput = document.getElementById('partPinout');
    if (pinoutInput && !pinoutInput.value.trim() && typeof autoFetchPinout === 'function') {
      autoFetchPinout(true);
    }
  } else {
    if (badge) {
      badge.innerHTML = `<i data-lucide="alert-circle" class="w-3.5 h-3.5 text-amber-400"></i> <span>${escapeHtml(aiRes?.message || 'AI không nhận diện được mã này')}</span>`;
      badge.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    }
  }
}

// Khởi chạy nạp cache ngay khi file js được load
if (typeof window !== 'undefined') {
  window.getAiRuntimeCache = () => _aiRuntimeCache;
  window.saveToAiCache = saveToAiCache;
  window.deleteFromAiCache = deleteFromAiCache;
  window.lookupAiCache = lookupAiCache;
  window.cleanAiCacheKey = cleanAiCacheKey;
  window.exportAiCacheToFile = exportAiCacheToFile;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAiCache);
  } else {
    initAiCache();
  }
}
