import { CORS_HEADERS, jsonRes } from './lib/http.js';
import { handlePinoutRoutes } from './routes/pinout.js';
import { handlePriceRoutes } from './routes/price.js';
import { handleCacheRoutes } from './routes/cache.js';
import { handleAiRoutes } from './routes/ai.js';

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

      return (
        (await handlePinoutRoutes(path, request, url)) ||
        (await handlePriceRoutes(path, request, url)) ||
        (await handleCacheRoutes(path, request, url, env)) ||
        (await handleAiRoutes(path, request, url, env)) ||
        jsonRes({ error: 'Not found' }, 404)
      );
    } catch (err) {
      return jsonRes({ ok: false, error: String(err?.message || err) }, 500);
    }
  },
};
