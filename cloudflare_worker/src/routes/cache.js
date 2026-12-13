import { jsonRes, requireAdminSecret } from '../lib/http.js';

export const FIREBASE_AI_CACHE_URL =
  'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/aiCache.json';

export function getFirebaseAiCacheBase(env) {
  const full = env?.FIREBASE_AI_CACHE_URL || FIREBASE_AI_CACHE_URL;
  return full.replace(/\.json$/i, '');
}

export async function getFirebaseAiCache(env) {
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

export function cleanWorkerAiKey(rawName = '') {
  return String(rawName || '')
    .trim()
    .toUpperCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/(?:DIP|SOP|SOIC|TSSOP|QFP|QFN|PDIP|CDIP)[\s\-_0-9]*/gi, '')
    .replace(/[\s\-_]/g, '');
}

export async function getFirebaseAiCacheEntry(key, env) {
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

export async function deleteFirebaseAiCacheEntry(key, env) {
  const base = getFirebaseAiCacheBase(env);
  const r = await fetch(`${base}/${encodeURIComponent(key)}.json`, { method: 'DELETE' });
  return r.ok;
}

export async function patchFirebaseAiCache(obj, env, method = 'PATCH') {
  const url = env?.FIREBASE_AI_CACHE_URL || FIREBASE_AI_CACHE_URL;
  const r = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(obj),
  });
  return r.ok;
}

export async function handleCacheRoutes(path, request, url, env) {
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
  return null;
}
