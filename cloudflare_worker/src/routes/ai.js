import { jsonRes, isPrivateOrLocalHostname, fetchPublicNoPrivateRedirect } from '../lib/http.js';
import { cleanWorkerAiKey, getFirebaseAiCacheEntry, patchFirebaseAiCache } from './cache.js';

export const GEMINI_ACTIVE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemma-4-26b-a4b-it',
];
export const GEMINI_DEPRECATED_RE = /^gemini-(?:1\.5|2\.0|2\.5)-/i;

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

export async function callGeminiInteractions(name, geminiApiKey, preferredModel = '') {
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

export async function callOpenAiOverview(name, apiKey, baseUrl, model) {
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

export async function handleAiRoutes(path, request, url, env) {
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
  return null;
}
