import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash, pbkdf2Sync, webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const authSrc = fs.readFileSync(path.join(rootDir, 'js', 'auth.js'), 'utf8');

function createAuthSandbox({ useWebCrypto = true } = {}) {
  const store = new Map();
  const sandbox = {
    console,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Uint32Array,
    ArrayBuffer,
    Math,
    Date,
    JSON,
    URL,
    btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
    atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
    },
    DEFAULT_CLOUD_URL: 'https://example-default.firebaseio.com/ee_lab_v2/vault.json',
    cloudUrl: '',
  };
  sandbox.window = {
    crypto: useWebCrypto
      ? webcrypto
      : { getRandomValues: (arr) => webcrypto.getRandomValues(arr) },
    eeAuthSession: null,
  };
  sandbox.self = sandbox.window;
  vm.runInNewContext(authSrc, sandbox, { filename: 'js/auth.js' });
  return sandbox;
}

test('pure-JS SHA-256 and PBKDF2 match Node crypto byte-for-byte', () => {
  const ctx = createAuthSandbox({ useWebCrypto: false });
  const msg = new TextEncoder().encode('bedlight-e2ee-test-vector-2026');
  const expectedSha = createHash('sha256').update(msg).digest('hex');
  const gotSha = Buffer.from(ctx._sha256Raw(msg)).toString('hex');
  assert.equal(gotSha, expectedSha);

  const pass = new TextEncoder().encode('super-secret-pass');
  const salt = new TextEncoder().encode('salt-1234567890');
  const expectedPbkdf = pbkdf2Sync(pass, salt, 250, 64, 'sha256').toString('hex');
  const gotPbkdf = Buffer.from(ctx._pbkdf2Sha256Js(pass, salt, 250, 64)).toString('hex');
  assert.equal(gotPbkdf, expectedPbkdf);
});

test('E2EE vault encrypt/decrypt works across pure-JS HTTP mode and SubtleCrypto HTTPS mode', async () => {
  const jsCtx = createAuthSandbox({ useWebCrypto: false });
  const webCtx = createAuthSandbox({ useWebCrypto: true });

  const encKey = webcrypto.getRandomValues(new Uint8Array(32));
  const macKey = webcrypto.getRandomValues(new Uint8Array(32));
  const payload = { parts: [{ id: 'p1', name: '74LS04', qty: 5 }], deviceToken: 'tok_test_123' };

  const envelope = await jsCtx.encryptVaultJson(payload, encKey, macKey, 'c2FsdA==');
  assert.equal(envelope.v, 1);
  assert.equal(envelope.alg, 'PBKDF2-AES256CTR-HMAC256');

  const decryptedWeb = await webCtx.decryptVaultJson(envelope, encKey, macKey);
  assert.deepEqual(decryptedWeb, payload);

  const decryptedJs = await jsCtx.decryptVaultJson(envelope, encKey, macKey);
  assert.deepEqual(decryptedJs, payload);

  // Tampered MAC / ciphertext must fail authentication
  const badEnv = { ...envelope, ct: envelope.ct.slice(0, -2) + 'AA' };
  await assert.rejects(() => webCtx.decryptVaultJson(badEnv, encKey, macKey), /MAC mismatch/);
});

test('device API token getter/setter roundtrip preserves clean values', () => {
  const ctx = createAuthSandbox({ useWebCrypto: false });
  assert.equal(ctx.getDeviceApiToken(), '');
  ctx.setDeviceApiToken('  abc_token_99  ');
  assert.equal(ctx.getDeviceApiToken(), 'abc_token_99');
  ctx.setDeviceApiToken('');
  assert.equal(ctx.getDeviceApiToken(), '');
});
