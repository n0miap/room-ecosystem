import { test } from 'node:test';
import assert from 'node:assert/strict';
import srcWorker from '../cloudflare_worker/src/index.js';
import builtWorker from '../cloudflare_worker/worker.js';
import { isPrivateOrLocalHostname } from '../cloudflare_worker/src/lib/http.js';

for (const [label, worker] of [
  ['src/index.js', srcWorker],
  ['built worker.js', builtWorker],
]) {
  test(`[${label}] /health returns ok status and CORS headers`, async () => {
    const res = await worker.fetch(new Request('https://worker.example.dev/health'), {});
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
    assert.ok(res.headers.get('Access-Control-Allow-Headers')?.includes('X-Admin-Secret'));
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.mode, 'cloudflare-worker');
  });

  test(`[${label}] OPTIONS preflight returns 204`, async () => {
    const res = await worker.fetch(new Request('https://worker.example.dev/api/ai/cache/save', { method: 'OPTIONS' }), {});
    assert.equal(res.status, 204);
  });

  test(`[${label}] cache save/delete enforce X-Admin-Secret (403 when missing/wrong, passes auth gate when matched)`, async () => {
    const env = { ADMIN_SECRET: 'test-admin-secret-xyz' };

    for (const ep of ['/api/ai/cache/save', '/api/ai/cache/delete']) {
      // Missing ADMIN_SECRET configured on env -> fail closed 403
      const rNoEnv = await worker.fetch(
        new Request('https://worker.example.dev' + ep, { method: 'POST', body: '{}' }),
        {}
      );
      assert.equal(rNoEnv.status, 403);

      // Wrong X-Admin-Secret -> 403
      const rBad = await worker.fetch(
        new Request('https://worker.example.dev' + ep, {
          method: 'POST',
          headers: { 'X-Admin-Secret': 'wrong' },
          body: '{}',
        }),
        env
      );
      assert.equal(rBad.status, 403);

      // Correct X-Admin-Secret with empty JSON -> reaches validation 400
      const rOkAuth = await worker.fetch(
        new Request('https://worker.example.dev' + ep, {
          method: 'POST',
          headers: { 'X-Admin-Secret': 'test-admin-secret-xyz' },
          body: '{}',
        }),
        env
      );
      assert.equal(rOkAuth.status, 400);
    }
  });

  test(`[${label}] unknown path returns 404`, async () => {
    const res = await worker.fetch(new Request('https://worker.example.dev/api/unknown-route'), {});
    assert.equal(res.status, 404);
  });
}

test('SSRF guard blocks local, private RFC1918, CGNAT, mDNS, and IPv6 link-local hostnames', () => {
  for (const blocked of [
    'localhost',
    '127.0.0.1',
    '10.0.0.5',
    '192.168.100.205',
    '172.16.0.1',
    '172.31.255.1',
    '169.254.169.254',
    '100.64.0.1',
    'esp32-s3-bedlight.local',
    '::1',
    '[fe80::1]',
  ]) {
    assert.equal(isPrivateOrLocalHostname(blocked), true, `Expected ${blocked} to be blocked`);
  }
  for (const allowed of ['hshop.vn', 'banlinhkien.com', 'tuyetnga.com.vn', '172.32.0.1', '8.8.8.8']) {
    assert.equal(isPrivateOrLocalHostname(allowed), false, `Expected ${allowed} to be allowed`);
  }
});
