// =========================================================================
// MODULE: MULTI-USER PRIVACY VAULT (PBKDF2 + AES-256-CTR + HMAC-SHA256)
// + ROLE-BASED ACCESS CONTROL (OWNER vs MEMBER)
// =========================================================================

const AUTH_SESSION_STORAGE_KEY = 'ee_auth_session_v1';
const AUTH_PBKDF2_ITERATIONS = 60000;
const AUTH_HEADER_MAGIC = 'PBKDF2-AES256CTR-HMAC256';

window.eeAuthSession = null;
let _eeAuthMode = 'login'; // 'login' | 'register'
let _eeOwnerExistsOnCloud = null; // null | boolean

// ================= 1. PURE-JS + WEBCYRPTO HYBRID CRYPTO CORE =================
const _TEXT_ENC = new TextEncoder();
const _TEXT_DEC = new TextDecoder('utf-8');

function _hasSubtleCrypto() {
  return !!(
    typeof window !== 'undefined' &&
    window.crypto &&
    window.crypto.subtle &&
    typeof window.crypto.subtle.digest === 'function'
  );
}

function _randomBytes(len) {
  const out = new Uint8Array(len);
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < len; i++) {
    out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}

function _bytesToHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, '0');
  }
  return s;
}

function _hexToBytes(hex) {
  const clean = String(hex || '').trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16) || 0;
  }
  return out;
}

function _bytesToBase64(bytes) {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function _base64ToBytes(b64) {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function _concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function _constantTimeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// --- FIPS 180-4 SHA-256 (Pure JS fallback cho LAN HTTP http://192.168.x.x) ---
const _SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const _SHA256_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);
const _SHA_W = new Uint32Array(64);

function _sha256Compress(state, blockBytes, offset = 0) {
  const W = _SHA_W;
  for (let i = 0; i < 16; i++) {
    const j = offset + (i << 2);
    W[i] = ((blockBytes[j] << 24) | (blockBytes[j + 1] << 16) | (blockBytes[j + 2] << 8) | blockBytes[j + 3]) >>> 0;
  }
  for (let i = 16; i < 64; i++) {
    const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
    const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
  }
  let a = state[0], b = state[1], c = state[2], d = state[3];
  let e = state[4], f = state[5], g = state[6], h = state[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + _SHA256_K[i] + W[i]) >>> 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0;
    d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  state[0] = (state[0] + a) >>> 0;
  state[1] = (state[1] + b) >>> 0;
  state[2] = (state[2] + c) >>> 0;
  state[3] = (state[3] + d) >>> 0;
  state[4] = (state[4] + e) >>> 0;
  state[5] = (state[5] + f) >>> 0;
  state[6] = (state[6] + g) >>> 0;
  state[7] = (state[7] + h) >>> 0;
}

function _sha256Raw(msgBytes, initState = null, totalBitPrefix = 0) {
  const state = new Uint32Array(initState || _SHA256_INIT);
  const len = msgBytes.length;
  const fullBlocks = len & ~63;
  for (let off = 0; off < fullBlocks; off += 64) {
    _sha256Compress(state, msgBytes, off);
  }
  const rem = len - fullBlocks;
  const tail = new Uint8Array(rem < 56 ? 64 : 128);
  for (let i = 0; i < rem; i++) tail[i] = msgBytes[fullBlocks + i];
  tail[rem] = 0x80;
  const totalBits = totalBitPrefix + len * 8;
  const hiBits = Math.floor(totalBits / 0x100000000);
  const loBits = totalBits >>> 0;
  const end = tail.length;
  tail[end - 8] = (hiBits >>> 24) & 0xff;
  tail[end - 7] = (hiBits >>> 16) & 0xff;
  tail[end - 6] = (hiBits >>> 8) & 0xff;
  tail[end - 5] = hiBits & 0xff;
  tail[end - 4] = (loBits >>> 24) & 0xff;
  tail[end - 3] = (loBits >>> 16) & 0xff;
  tail[end - 2] = (loBits >>> 8) & 0xff;
  tail[end - 1] = loBits & 0xff;
  for (let off = 0; off < end; off += 64) {
    _sha256Compress(state, tail, off);
  }
  const digest = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    digest[i * 4] = (state[i] >>> 24) & 0xff;
    digest[i * 4 + 1] = (state[i] >>> 16) & 0xff;
    digest[i * 4 + 2] = (state[i] >>> 8) & 0xff;
    digest[i * 4 + 3] = state[i] & 0xff;
  }
  return digest;
}

function _prepareHmacPads(keyBytes) {
  let k = keyBytes;
  if (k.length > 64) k = _sha256Raw(k);
  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const b = i < k.length ? k[i] : 0;
    ipad[i] = b ^ 0x36;
    opad[i] = b ^ 0x5c;
  }
  const iState = new Uint32Array(_SHA256_INIT);
  _sha256Compress(iState, ipad, 0);
  const oState = new Uint32Array(_SHA256_INIT);
  _sha256Compress(oState, opad, 0);
  return { iState, oState };
}

function _hmacWithPads(pads, msgBytes) {
  const innerHash = _sha256Raw(msgBytes, pads.iState, 512);
  return _sha256Raw(innerHash, pads.oState, 512);
}

function _pbkdf2Sha256Js(passBytes, saltBytes, iterations, dkLen) {
  const pads = _prepareHmacPads(passBytes);
  const blockCount = Math.ceil(dkLen / 32);
  const out = new Uint8Array(blockCount * 32);
  const saltPlusIdx = new Uint8Array(saltBytes.length + 4);
  saltPlusIdx.set(saltBytes, 0);

  for (let b = 1; b <= blockCount; b++) {
    saltPlusIdx[saltBytes.length] = (b >>> 24) & 0xff;
    saltPlusIdx[saltBytes.length + 1] = (b >>> 16) & 0xff;
    saltPlusIdx[saltBytes.length + 2] = (b >>> 8) & 0xff;
    saltPlusIdx[saltBytes.length + 3] = b & 0xff;
    let u = _hmacWithPads(pads, saltPlusIdx);
    const t = new Uint8Array(u);
    for (let it = 1; it < iterations; it++) {
      u = _hmacWithPads(pads, u);
      for (let j = 0; j < 32; j++) t[j] ^= u[j];
    }
    out.set(t, (b - 1) * 32);
  }
  return out.subarray(0, dkLen);
}

// --- FIPS 197 AES-256-CTR (Pure JS fallback cho LAN HTTP http://192.168.x.x) ---
const _AES_SBOX = new Uint8Array([
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16,
]);
const _AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function _xtime(x) {
  return ((x << 1) ^ ((x & 0x80) ? 0x1b : 0)) & 0xff;
}

function _aes256ExpandKey(keyBytes) {
  const rk = new Uint8Array(240);
  rk.set(keyBytes, 0);
  let bytesGen = 32;
  let rconIdx = 0;
  const temp = new Uint8Array(4);
  while (bytesGen < 240) {
    for (let i = 0; i < 4; i++) temp[i] = rk[bytesGen - 4 + i];
    if (bytesGen % 32 === 0) {
      const t = temp[0];
      temp[0] = _AES_SBOX[temp[1]] ^ _AES_RCON[rconIdx++];
      temp[1] = _AES_SBOX[temp[2]];
      temp[2] = _AES_SBOX[temp[3]];
      temp[3] = _AES_SBOX[t];
    } else if (bytesGen % 32 === 16) {
      for (let i = 0; i < 4; i++) temp[i] = _AES_SBOX[temp[i]];
    }
    for (let i = 0; i < 4; i++) {
      rk[bytesGen] = rk[bytesGen - 32] ^ temp[i];
      bytesGen++;
    }
  }
  return rk;
}

function _aesEncryptBlock(rk, block16, out16) {
  const s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = block16[i] ^ rk[i];
  for (let round = 1; round <= 14; round++) {
    // SubBytes
    for (let i = 0; i < 16; i++) s[i] = _AES_SBOX[s[i]];
    // ShiftRows (column-major state)
    let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t;
    t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
    // MixColumns (skip final round)
    if (round < 14) {
      for (let c = 0; c < 4; c++) {
        const i = c * 4;
        const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
        const xr = a0 ^ a1 ^ a2 ^ a3;
        s[i] = a0 ^ xr ^ _xtime(a0 ^ a1);
        s[i + 1] = a1 ^ xr ^ _xtime(a1 ^ a2);
        s[i + 2] = a2 ^ xr ^ _xtime(a2 ^ a3);
        s[i + 3] = a3 ^ xr ^ _xtime(a3 ^ a0);
      }
    }
    const rOff = round * 16;
    for (let i = 0; i < 16; i++) s[i] ^= rk[rOff + i];
  }
  out16.set(s, 0);
}

function _aes256CtrJs(key32, iv16, dataBytes) {
  const rk = _aes256ExpandKey(key32);
  const ctr = new Uint8Array(iv16);
  const keystream = new Uint8Array(16);
  const out = new Uint8Array(dataBytes.length);
  for (let off = 0; off < dataBytes.length; off += 16) {
    _aesEncryptBlock(rk, ctr, keystream);
    const take = Math.min(16, dataBytes.length - off);
    for (let i = 0; i < take; i++) {
      out[off + i] = dataBytes[off + i] ^ keystream[i];
    }
    for (let c = 15; c >= 0; c--) {
      ctr[c] = (ctr[c] + 1) & 0xff;
      if (ctr[c] !== 0) break;
    }
  }
  return out;
}

// --- Hybrid async wrappers ---
async function sha256Hex(str) {
  const bytes = _TEXT_ENC.encode(String(str || ''));
  if (_hasSubtleCrypto()) {
    const buf = await window.crypto.subtle.digest('SHA-256', bytes);
    return _bytesToHex(new Uint8Array(buf));
  }
  return _bytesToHex(_sha256Raw(bytes));
}

async function hmacSha256Bytes(keyBytes, msgBytes) {
  if (_hasSubtleCrypto()) {
    const key = await window.crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await window.crypto.subtle.sign('HMAC', key, msgBytes);
    return new Uint8Array(sig);
  }
  return _hmacWithPads(_prepareHmacPads(keyBytes), msgBytes);
}

async function deriveVaultKeys(password, saltBytes) {
  const passBytes = _TEXT_ENC.encode(String(password || ''));
  let bits;
  if (_hasSubtleCrypto()) {
    const baseKey = await window.crypto.subtle.importKey('raw', passBytes, 'PBKDF2', false, ['deriveBits']);
    const ab = await window.crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: AUTH_PBKDF2_ITERATIONS },
      baseKey,
      96 * 8
    );
    bits = new Uint8Array(ab);
  } else {
    bits = _pbkdf2Sha256Js(passBytes, saltBytes, AUTH_PBKDF2_ITERATIONS, 96);
  }
  return {
    encKey: bits.slice(0, 32),
    macKey: bits.slice(32, 64),
    authKey: bits.slice(64, 96),
  };
}

async function aes256CtrCrypt(encKeyBytes, iv16, dataBytes) {
  if (_hasSubtleCrypto()) {
    const key = await window.crypto.subtle.importKey('raw', encKeyBytes, { name: 'AES-CTR' }, false, ['encrypt', 'decrypt']);
    const res = await window.crypto.subtle.encrypt({ name: 'AES-CTR', counter: iv16, length: 64 }, key, dataBytes);
    return new Uint8Array(res);
  }
  return _aes256CtrJs(encKeyBytes, iv16, dataBytes);
}

async function computeUserId(username) {
  const norm = String(username || '').trim().toLowerCase();
  const h = await sha256Hex('ee_lab_user:' + norm);
  return h.slice(0, 24);
}

async function computeAuthVerifier(authKeyBytes, userId) {
  const sig = await hmacSha256Bytes(authKeyBytes, _TEXT_ENC.encode('verify:' + userId));
  return _bytesToHex(sig);
}

async function encryptVaultJson(plainObj, encKeyBytes, macKeyBytes, saltB64) {
  const jsonBytes = _TEXT_ENC.encode(JSON.stringify(plainObj));
  const iv = _randomBytes(16);
  // 96-bit random nonce + 32-bit 0 counter -> bit-for-bit parity between SubtleCrypto & JS
  iv[12] = 0; iv[13] = 0; iv[14] = 0; iv[15] = 0;
  const ct = await aes256CtrCrypt(encKeyBytes, iv, jsonBytes);
  const mac = await hmacSha256Bytes(macKeyBytes, _concatBytes(iv, ct));
  return {
    v: 1,
    alg: AUTH_HEADER_MAGIC,
    salt: saltB64,
    iv: _bytesToBase64(iv),
    ct: _bytesToBase64(ct),
    mac: _bytesToBase64(mac),
    updatedAt: new Date().toISOString(),
  };
}

async function decryptVaultJson(envelope, encKeyBytes, macKeyBytes) {
  if (!envelope || !envelope.iv || !envelope.ct || !envelope.mac) {
    throw new Error('Gói dữ liệu mã hóa không hợp lệ');
  }
  const iv = _base64ToBytes(envelope.iv);
  const ct = _base64ToBytes(envelope.ct);
  const mac = _base64ToBytes(envelope.mac);
  const expectedMac = await hmacSha256Bytes(macKeyBytes, _concatBytes(iv, ct));
  if (!_constantTimeEqual(mac, expectedMac)) {
    throw new Error('Sai mật khẩu hoặc dữ liệu kho đã bị thay đổi (MAC mismatch)');
  }
  const plainBytes = await aes256CtrCrypt(encKeyBytes, iv, ct);
  return JSON.parse(_TEXT_DEC.decode(plainBytes));
}

// ================= 2. SESSION, FIREBASE PATHS & SECRETS SYNC =================
function getFirebaseRootBase() {
  const fallback = 'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2';
  const raw = (typeof cloudUrl !== 'undefined' && cloudUrl)
    ? cloudUrl
    : (typeof DEFAULT_CLOUD_URL !== 'undefined' ? DEFAULT_CLOUD_URL : '');
  try {
    if (raw && raw.includes('firebase')) {
      return new URL(raw).origin + '/ee_lab_v2';
    }
  } catch (_) {}
  return fallback;
}

function isAuthenticated() {
  return !!(
    window.eeAuthSession &&
    window.eeAuthSession.userId &&
    window.eeAuthSession.encKeyHex &&
    window.eeAuthSession.macKeyHex
  );
}

function isOwnerAccount() {
  return isAuthenticated() && window.eeAuthSession.role === 'owner';
}

function getCurrentVaultUrl() {
  if (!isAuthenticated()) return '';
  return `${getFirebaseRootBase()}/users/${window.eeAuthSession.userId}/vault.json`;
}

function getCurrentAccountUrl(userId = null) {
  const uid = userId || window.eeAuthSession?.userId;
  if (!uid) return '';
  return `${getFirebaseRootBase()}/users/${uid}/account.json`;
}

function _saveSessionToStorage(sess, remember = true) {
  window.eeAuthSession = sess;
  try {
    const serialized = JSON.stringify(sess);
    if (remember) {
      localStorage.setItem(AUTH_SESSION_STORAGE_KEY, serialized);
      sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } else {
      sessionStorage.setItem(AUTH_SESSION_STORAGE_KEY, serialized);
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    }
  } catch (_) {}
}

function _loadSessionFromStorage() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const raw = store.getItem(AUTH_SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.userId && parsed.encKeyHex && parsed.macKeyHex) {
          return parsed;
        }
      }
    } catch (_) {}
  }
  return null;
}

function _clearSessionStorage() {
  window.eeAuthSession = null;
  try {
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch (_) {}
}

function getDeviceApiToken() {
  try { return (localStorage.getItem('ee_bedlight_device_token') || '').trim(); } catch (_) { return ''; }
}

function setDeviceApiToken(tok) {
  try {
    const clean = String(tok || '').trim();
    if (clean) localStorage.setItem('ee_bedlight_device_token', clean);
    else localStorage.removeItem('ee_bedlight_device_token');
  } catch (_) {}
}

function getDeviceAuthHeaders(extra = {}) {
  const h = Object.assign({}, extra || {});
  const tok = getDeviceApiToken();
  if (tok) h['X-Device-Token'] = tok;
  return h;
}

function isTrustedWorkerUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return false;
    const pinned = (localStorage.getItem('ee_trusted_worker_origin') || '').trim();
    if (pinned && u.origin === pinned) return true;
    const currentLocal = (localStorage.getItem('ee_pinout_server_url') || '').trim();
    if (currentLocal && currentLocal.startsWith('https://')) {
      try { if (new URL(currentLocal).origin === u.origin) return true; } catch (_) {}
    }
    return /^ee-lab[a-z0-9-]*\.[a-z0-9-]+\.workers\.dev$/i.test(u.hostname);
  } catch (_) {
    return false;
  }
}

function collectUserSecretsForVault() {
  return {
    geminiApiKey: typeof getGeminiApiKey === 'function' ? getGeminiApiKey() : (localStorage.getItem('ee_gemini_api_key') || ''),
    geminiModel: typeof getGeminiModel === 'function' ? getGeminiModel() : (localStorage.getItem('ee_gemini_model') || ''),
    openaiApiKey: typeof getOpenAiApiKey === 'function' ? getOpenAiApiKey() : (localStorage.getItem('ee_openai_api_key') || ''),
    openaiBaseUrl: typeof getOpenAiBaseUrl === 'function' ? getOpenAiBaseUrl() : (localStorage.getItem('ee_openai_base_url') || ''),
    openaiModel: typeof getOpenAiModel === 'function' ? getOpenAiModel() : (localStorage.getItem('ee_openai_model') || ''),
    aiAutoFallback: typeof getAiAutoFallback === 'function' ? getAiAutoFallback() : true,
    bedlightHost: localStorage.getItem('ee_bedlight_host') || '',
    bedlightDeviceToken: getDeviceApiToken(),
    roomBrainToken: localStorage.getItem('ee_room_brain_token') || '',
    workerAdminSecret: localStorage.getItem('ee_worker_admin_secret') || '',
    pinoutServerUrl: localStorage.getItem('ee_pinout_server_url') || '',
  };
}

function applyUserSecretsFromVault(secrets) {
  if (!secrets || typeof secrets !== 'object') return;
  if (typeof setGeminiApiKey === 'function') setGeminiApiKey(secrets.geminiApiKey || '');
  if (secrets.geminiModel && typeof setGeminiModel === 'function') setGeminiModel(secrets.geminiModel);
  if (typeof setOpenAiApiKey === 'function') setOpenAiApiKey(secrets.openaiApiKey || '');
  if (secrets.openaiBaseUrl && typeof setOpenAiBaseUrl === 'function') setOpenAiBaseUrl(secrets.openaiBaseUrl);
  if (secrets.openaiModel && typeof setOpenAiModel === 'function') setOpenAiModel(secrets.openaiModel);
  if (secrets.aiAutoFallback !== undefined && typeof setAiAutoFallback === 'function') {
    setAiAutoFallback(!!secrets.aiAutoFallback);
  }
  if (secrets.bedlightHost && isOwnerAccount()) {
    localStorage.setItem('ee_bedlight_host', secrets.bedlightHost);
  }
  if (secrets.bedlightDeviceToken && isOwnerAccount()) {
    setDeviceApiToken(secrets.bedlightDeviceToken);
  }
  if (secrets.roomBrainToken && isOwnerAccount()) {
    try { localStorage.setItem('ee_room_brain_token', String(secrets.roomBrainToken).trim()); } catch (_) {}
  }
  if (secrets.workerAdminSecret && isOwnerAccount()) {
    localStorage.setItem('ee_worker_admin_secret', String(secrets.workerAdminSecret).trim());
  }
  if (secrets.pinoutServerUrl && isOwnerAccount()) {
    const cleanW = String(secrets.pinoutServerUrl).trim().replace(/\/$/, '');
    if (cleanW.startsWith('https://')) {
      try { localStorage.setItem('ee_trusted_worker_origin', new URL(cleanW).origin); } catch (_) {}
      localStorage.setItem('ee_pinout_server_url', cleanW);
      if (typeof pinoutServerUrl !== 'undefined') pinoutServerUrl = cleanW;
    }
  }
  if (typeof updateAiSettingsUI === 'function') updateAiSettingsUI();
}

function applyDecodedVaultToMemory(vaultData) {
  if (!vaultData || typeof vaultData !== 'object') return;
  if (Array.isArray(vaultData.parts)) parts = vaultData.parts;
  else parts = [];
  if (Array.isArray(vaultData.boxes)) boxes = vaultData.boxes;
  else boxes = [];
  if (Array.isArray(vaultData.categories) && vaultData.categories.length > 0) {
    categories = vaultData.categories;
  } else {
    categories = [...DEFAULT_CATEGORIES];
  }
  if (Array.isArray(vaultData.projects)) projects = vaultData.projects;
  else projects = [];
  if (typeof projectWorkspaceState !== 'undefined') {
    projectWorkspaceState = (vaultData.projectWorkspaceState && typeof vaultData.projectWorkspaceState === 'object')
      ? vaultData.projectWorkspaceState
      : {};
    try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState)); } catch (_) {}
    if (typeof phProteusSyncLibraryCacheFromWorkspace === 'function') phProteusSyncLibraryCacheFromWorkspace();
    if (typeof refreshRoomBrainIfOpen === 'function' && !refreshRoomBrainIfOpen.__isLazyStub) refreshRoomBrainIfOpen();
  }

  localStorage.setItem('ee_inventory_parts', JSON.stringify(parts));
  localStorage.setItem('ee_inventory_boxes', JSON.stringify(boxes));
  localStorage.setItem('ee_inventory_categories', JSON.stringify(categories));
  localStorage.setItem('ee_inventory_projects', JSON.stringify(projects));
  if (vaultData.updatedAt) {
    try { localStorage.setItem('ee_vault_updated_at', String(vaultData.updatedAt)); } catch (_) {}
  }

  applyUserSecretsFromVault(vaultData.secrets || {});
}

// ================= 3. UI ROLE & AUTH OVERLAY HELPERS =================
function applyAuthRoleUI() {
  const pill = document.getElementById('authUserPill');
  const bedSwitchBtn = document.getElementById('appSwitchBtn_bedlight');
  const brainSwitchBtn = document.getElementById('appSwitchBtn_roombrain');
  const bedCard = document.getElementById('settingsBedlightCard');
  const sdPanel = document.getElementById('sdBackupPanel');
  const owner = isOwnerAccount();

  if (pill) {
    if (isAuthenticated()) {
      pill.classList.remove('hidden');
      const roleTag = owner ? 'Chủ kho' : 'Riêng tư';
      const dotCls = owner ? 'bg-cyan-400' : 'bg-emerald-400';
      pill.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${dotCls}"></span><span class="truncate max-w-[110px]">${escapeAttr(window.eeAuthSession.displayName)}</span><span class="text-[10px] opacity-75">(${roleTag})</span>`;
    } else {
      pill.classList.add('hidden');
    }
  }

  if (bedSwitchBtn) {
    bedSwitchBtn.classList.toggle('hidden', !owner);
  }
  if (brainSwitchBtn) {
    brainSwitchBtn.classList.toggle('hidden', !owner);
  }
  const rbBadge = document.getElementById('rbHeaderBadge');
  if (rbBadge) {
    if (owner) {
      const cachedPct = localStorage.getItem('ee_rb_progress_pct');
      if (cachedPct !== null && /^\d{1,3}$/.test(cachedPct)) {
        rbBadge.textContent = `${cachedPct}%`;
        rbBadge.classList.remove('hidden');
      }
    } else {
      rbBadge.classList.add('hidden');
    }
  }
  if (bedCard) bedCard.classList.toggle('hidden', !owner);
  if (sdPanel) sdPanel.classList.toggle('hidden', !owner);

  if (!owner && typeof blCurrentApp !== 'undefined' && (blCurrentApp === 'bedlight' || blCurrentApp === 'room_brain') && typeof switchWorkspaceApp === 'function') {
    switchWorkspaceApp('inventory');
  }
}

function escapeAttr(s = '') {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function switchAuthTab(mode = 'login') {
  _eeAuthMode = mode === 'register' ? 'register' : 'login';
  const btnLogin = document.getElementById('authTabBtn_login');
  const btnReg = document.getElementById('authTabBtn_register');
  const regFields = document.getElementById('authRegisterExtraFields');
  const submitBtn = document.getElementById('authSubmitBtnText');
  const starterWrap = document.getElementById('authStarterSamplesWrap');
  const errBox = document.getElementById('authErrorBox');
  if (errBox) errBox.classList.add('hidden');

  if (btnLogin) {
    btnLogin.className = _eeAuthMode === 'login'
      ? 'flex-1 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white shadow transition'
      : 'flex-1 py-2 text-xs font-semibold rounded-lg text-slate-400 hover:text-white transition';
  }
  if (btnReg) {
    btnReg.className = _eeAuthMode === 'register'
      ? 'flex-1 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white shadow transition'
      : 'flex-1 py-2 text-xs font-semibold rounded-lg text-slate-400 hover:text-white transition';
  }
  if (regFields) regFields.classList.toggle('hidden', _eeAuthMode !== 'register');
  if (starterWrap) starterWrap.classList.toggle('hidden', _eeAuthMode !== 'register' || _eeOwnerExistsOnCloud === false);
  if (submitBtn) {
    if (_eeAuthMode === 'login') submitBtn.textContent = 'Mở Khóa Kho Riêng';
    else submitBtn.textContent = _eeOwnerExistsOnCloud === false ? 'Tạo Tài Khoản Chủ Kho & Mã Hóa Dữ Liệu' : 'Tạo Kho Riêng Mới';
  }
}

function setAuthError(msg = '') {
  const box = document.getElementById('authErrorBox');
  if (!box) return;
  if (!msg) {
    box.classList.add('hidden');
    box.textContent = '';
  } else {
    box.textContent = msg;
    box.classList.remove('hidden');
  }
}

function toggleAuthPassVisibility(inputId, iconId) {
  const inp = document.getElementById(inputId);
  const ic = document.getElementById(iconId);
  if (!inp) return;
  inp.type = inp.type === 'password' ? 'text' : 'password';
  if (ic) ic.setAttribute('data-lucide', inp.type === 'password' ? 'eye' : 'eye-off');
  if (window.lucide) lucide.createIcons();
}

function _unlockAppAfterAuth(alreadyPulledVault = true) {
  const overlay = document.getElementById('authGateOverlay');
  if (overlay) overlay.classList.add('hidden');
  applyAuthRoleUI();
  window._eeAuthJustSynced = !!alreadyPulledVault;
  if (typeof bootAuthenticatedApp === 'function') {
    bootAuthenticatedApp();
  } else if (typeof init === 'function') {
    init();
  }
  if (isOwnerAccount() && typeof startOwnerBedlightOnUnlock === 'function') {
    startOwnerBedlightOnUnlock();
  }
  if (window.lucide) lucide.createIcons();
}

async function initAuthGate() {
  applyAuthRoleUI();
  const overlay = document.getElementById('authGateOverlay');
  const saved = _loadSessionFromStorage();

  if (saved) {
    window.eeAuthSession = saved;
    try {
      const accRes = await fetch(getCurrentAccountUrl(saved.userId), { cache: 'no-store' });
      if (!accRes.ok) throw new Error('HTTP ' + accRes.status);
      const acc = await accRes.json();
      if (!acc || acc.authVerifier !== saved.authVerifier) {
        // Tài khoản đã đổi mật khẩu hoặc không còn hợp lệ
        _clearSessionStorage();
        if (typeof phProteusResetSessionCache === 'function') phProteusResetSessionCache();
  if (typeof rbResetSessionCache === 'function' && !rbResetSessionCache.__isLazyStub) rbResetSessionCache();
      } else {
        window.eeAuthSession.role = acc.role || saved.role || 'member';
        window.eeAuthSession.displayName = acc.displayName || saved.displayName;
        const vaultRes = await fetch(getCurrentVaultUrl(), { cache: 'no-store' });
        if (!vaultRes.ok) throw new Error('HTTP ' + vaultRes.status);
        const env = await vaultRes.json();
        if (env && env.ct) {
          let dec;
          try {
            dec = await decryptVaultJson(
              env,
              _hexToBytes(saved.encKeyHex),
              _hexToBytes(saved.macKeyHex)
            );
          } catch (cryptoErr) {
            _clearSessionStorage();
            if (typeof phProteusResetSessionCache === 'function') phProteusResetSessionCache();
  if (typeof rbResetSessionCache === 'function' && !rbResetSessionCache.__isLazyStub) rbResetSessionCache();
            if (overlay) overlay.classList.remove('hidden');
            applyAuthRoleUI();
            switchAuthTab('login');
            setAuthError('Khóa giải mã không khớp với dữ liệu Cloud (mật khẩu có thể đã đổi). Vui lòng đăng nhập lại.');
            if (window.lucide) lucide.createIcons();
            return;
          }
          applyDecodedVaultToMemory(dec);
          try { localStorage.setItem(`ee_vault_cache_${saved.userId}`, JSON.stringify(env)); } catch (_) {}
          _unlockAppAfterAuth(true);
          return;
        }
        _unlockAppAfterAuth(false);
        return;
      }
    } catch (_) {
      // Ngoại tuyến: giải mã từ cache cục bộ đã mã hóa
      try {
        const cachedEnvRaw = localStorage.getItem(`ee_vault_cache_${saved.userId}`);
        if (cachedEnvRaw) {
          const dec = await decryptVaultJson(
            JSON.parse(cachedEnvRaw),
            _hexToBytes(saved.encKeyHex),
            _hexToBytes(saved.macKeyHex)
          );
          applyDecodedVaultToMemory(dec);
        }
      } catch (__) {}
      _unlockAppAfterAuth(false);
      return;
    }
  }

  // Chưa đăng nhập: hiển thị Auth Gate và kiểm tra đã có Owner chưa
  if (overlay) overlay.classList.remove('hidden');
  applyAuthRoleUI();

  try {
    const metaRes = await fetch(`${getFirebaseRootBase()}/auth/meta.json`, { cache: 'no-store' });
    const meta = metaRes.ok ? await metaRes.json() : null;
    _eeOwnerExistsOnCloud = !!(meta && meta.ownerId);
    const setupBanner = document.getElementById('authOwnerSetupBanner');
    if (!_eeOwnerExistsOnCloud) {
      if (setupBanner) setupBanner.classList.remove('hidden');
      switchAuthTab('register');
    } else {
      if (setupBanner) setupBanner.classList.add('hidden');
      switchAuthTab('login');
    }
  } catch (_) {
    switchAuthTab('login');
  }
  if (window.lucide) lucide.createIcons();
}

async function handleAuthFormSubmit(e) {
  e.preventDefault();
  if (_eeAuthMode === 'register') return await _handleAuthRegister();
  return await _handleAuthLogin();
}

async function _handleAuthLogin() {
  const username = (document.getElementById('authUsernameInput')?.value || '').trim();
  const password = document.getElementById('authPasswordInput')?.value || '';
  const remember = !!document.getElementById('authRememberCheckbox')?.checked;
  const btn = document.getElementById('authSubmitBtn');
  setAuthError('');

  if (username.length < 2) return setAuthError('Vui lòng nhập Tên đăng nhập.');
  if (!password) return setAuthError('Vui lòng nhập Mật khẩu.');

  if (btn) btn.disabled = true;
  try {
    const userId = await computeUserId(username);
    const accRes = await fetch(getCurrentAccountUrl(userId), { cache: 'no-store' });
    if (!accRes.ok) throw new Error('Không kết nối được Firebase');
    const acc = await accRes.json();
    if (!acc || !acc.salt || !acc.authVerifier) {
      return setAuthError('Tài khoản này chưa tồn tại! Hãy chuyển sang tab "Tạo Kho Mới".');
    }

    const saltBytes = _base64ToBytes(acc.salt);
    const keys = await deriveVaultKeys(password, saltBytes);
    const verifier = await computeAuthVerifier(keys.authKey, userId);
    if (verifier !== acc.authVerifier) {
      return setAuthError('Mật khẩu không đúng!');
    }

    const sess = {
      userId,
      username: username.toLowerCase(),
      displayName: acc.displayName || username,
      role: acc.role || 'member',
      encKeyHex: _bytesToHex(keys.encKey),
      macKeyHex: _bytesToHex(keys.macKey),
      authKeyHex: _bytesToHex(keys.authKey),
      authVerifier: verifier,
      saltB64: acc.salt,
      remember,
    };
    _saveSessionToStorage(sess, remember);

    // Kéo vault & giải mã
    const vaultRes = await fetch(getCurrentVaultUrl(), { cache: 'no-store' });
    if (!vaultRes.ok) throw new Error(`Không tải được kho từ Cloud (HTTP ${vaultRes.status})`);
    const env = await vaultRes.json();
    if (env && env.ct) {
      const dec = await decryptVaultJson(env, keys.encKey, keys.macKey);
      applyDecodedVaultToMemory(dec);
      try { localStorage.setItem(`ee_vault_cache_${userId}`, JSON.stringify(env)); } catch (_) {}
    } else if (env === null) {
      applyDecodedVaultToMemory({ parts: [], boxes: [], categories: [...DEFAULT_CATEGORIES], projects: [] });
    } else {
      throw new Error('Dữ liệu Vault trên Cloud không hợp lệ');
    }

    // Đồng bộ shared workerUrl nếu thuộc danh sách Worker tin cậy (chống hijack RTDB)
    try {
      const wRes = await fetch(`${getFirebaseRootBase()}/workerUrl.json`, { cache: 'no-store' });
      const wUrl = wRes.ok ? await wRes.json() : null;
      if (wUrl && typeof wUrl === 'string' && isTrustedWorkerUrl(wUrl)) {
        pinoutServerUrl = wUrl.trim().replace(/\/$/, '');
        localStorage.setItem('ee_pinout_server_url', pinoutServerUrl);
      }
    } catch (_) {}

    document.getElementById('authPasswordInput').value = '';
    _unlockAppAfterAuth(true);
  } catch (err) {
    setAuthError(`Đăng nhập thất bại: ${err.message || err}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function _handleAuthRegister() {
  const username = (document.getElementById('authUsernameInput')?.value || '').trim();
  const password = document.getElementById('authPasswordInput')?.value || '';
  const confirmPass = document.getElementById('authPasswordConfirmInput')?.value || '';
  const remember = !!document.getElementById('authRememberCheckbox')?.checked;
  const includeSamples = !!document.getElementById('authIncludeSamplesCheckbox')?.checked;
  const btn = document.getElementById('authSubmitBtn');
  setAuthError('');

  if (!/^[a-zA-Z0-9_.\- ]{3,32}$/.test(username)) {
    return setAuthError('Tên tài khoản 3–32 ký tự (chữ, số, _, ., -).');
  }
  if (password.length < 6) {
    return setAuthError('Mật khẩu phải từ 6 ký tự trở lên để đảm bảo an toàn mã hóa AES-256.');
  }
  if (password !== confirmPass) {
    return setAuthError('Mật khẩu xác nhận không khớp!');
  }

  if (btn) btn.disabled = true;
  try {
    const rootBase = getFirebaseRootBase();
    const userId = await computeUserId(username);

    // 1. Kiểm tra trùng tên tài khoản
    const existRes = await fetch(getCurrentAccountUrl(userId), { cache: 'no-store' });
    const existingAcc = existRes.ok ? await existRes.json() : null;
    if (existingAcc && existingAcc.authVerifier) {
      return setAuthError('Tên tài khoản này đã có người dùng! Hãy chọn tên khác hoặc chuyển sang Đăng nhập.');
    }

    // 2. Kiểm tra đã có Owner chưa (người tạo đầu tiên là Chủ Kho)
    const metaRes = await fetch(`${rootBase}/auth/meta.json`, { cache: 'no-store' });
    const meta = metaRes.ok ? await metaRes.json() : null;
    const willBeOwner = !(meta && meta.ownerId);
    const role = willBeOwner ? 'owner' : 'member';

    const saltBytes = _randomBytes(16);
    const saltB64 = _bytesToBase64(saltBytes);
    const keys = await deriveVaultKeys(password, saltBytes);
    const verifier = await computeAuthVerifier(keys.authKey, userId);

    // 3. Chuẩn bị dữ liệu kho ban đầu
    let initParts = [];
    let initBoxes = [];
    let initCats = [...DEFAULT_CATEGORIES];
    let initProjects = [];
    let initSecrets = {
      geminiApiKey: '',
      geminiModel: 'gemini-3.5-flash-lite',
      openaiApiKey: '',
      openaiBaseUrl: 'https://api.openai.com/v1',
      openaiModel: 'luna-6.0',
      aiAutoFallback: true,
      bedlightHost: '',
    };

    if (willBeOwner) {
      // Nạp tự động toàn bộ kho cũ (so sánh Cloud cũ và localStorage, lấy bản đầy đủ hơn)
      let cloudParts = [], cloudBoxes = [], cloudCats = [], cloudProjs = [];
      try {
        const legRes = await fetch(`${rootBase}.json`, { cache: 'no-store' });
        const leg = legRes.ok ? await legRes.json() : null;
        if (leg && Array.isArray(leg.parts)) {
          cloudParts = leg.parts;
          cloudBoxes = Array.isArray(leg.boxes) ? leg.boxes : [];
          cloudCats = Array.isArray(leg.categories) ? leg.categories : [];
          cloudProjs = Array.isArray(leg.projects) ? leg.projects : [];
        }
      } catch (_) {}

      const localParts = Array.isArray(parts) ? parts : [];
      if (cloudParts.length >= localParts.length && cloudParts.length > 0) {
        initParts = cloudParts;
        initBoxes = cloudBoxes.length ? cloudBoxes : (Array.isArray(boxes) ? boxes : [...DEFAULT_BOXES]);
        initCats = cloudCats.length ? cloudCats : [...DEFAULT_CATEGORIES];
        initProjects = cloudProjs;
      } else {
        initParts = localParts;
        initBoxes = Array.isArray(boxes) && boxes.length ? boxes : [...DEFAULT_BOXES];
        initCats = Array.isArray(categories) && categories.length ? categories : [...DEFAULT_CATEGORIES];
        initProjects = Array.isArray(projects) ? projects : [];
      }
      initSecrets = collectUserSecretsForVault();
    } else if (includeSamples) {
      initParts = JSON.parse(JSON.stringify(DEFAULT_PARTS));
      initBoxes = JSON.parse(JSON.stringify(DEFAULT_BOXES));
      initCats = [...DEFAULT_CATEGORIES];
      initProjects = JSON.parse(JSON.stringify(DEFAULT_PROJECTS));
    } else {
      initBoxes = [
        { id: 'box_main', name: 'Hộp Linh Kiện Chính', rows: 4, cols: 6, note: 'Kho cá nhân riêng tư', dividedCells: [] },
      ];
    }

    const plainVault = {
      version: 3,
      updatedAt: new Date().toISOString(),
      boxes: initBoxes,
      parts: initParts,
      categories: initCats,
      projects: initProjects,
      projectWorkspaceState: (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState) ? projectWorkspaceState : {},
      secrets: initSecrets,
    };
    const encryptedEnv = await encryptVaultJson(plainVault, keys.encKey, keys.macKey, saltB64);

    // 4. Lưu Account + Vault + Meta (nếu là Owner đầu tiên) lên Firebase
    const accPayload = {
      userId,
      displayName: username,
      role,
      salt: saltB64,
      authVerifier: verifier,
      createdAt: new Date().toISOString(),
    };

    const rAcc = await fetch(getCurrentAccountUrl(userId), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(accPayload),
    });
    if (!rAcc.ok) throw new Error('Không lưu được thông tin tài khoản lên Firebase');

    const rVault = await fetch(`${rootBase}/users/${userId}/vault.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(encryptedEnv),
    });
    if (!rVault.ok) throw new Error('Không lưu được kho mã hóa lên Firebase');

    if (willBeOwner) {
      await fetch(`${rootBase}/auth/meta.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerId: userId,
          ownerDisplayName: username,
          createdAt: new Date().toISOString(),
        }),
      });
    }

    const sess = {
      userId,
      username: username.toLowerCase(),
      displayName: username,
      role,
      encKeyHex: _bytesToHex(keys.encKey),
      macKeyHex: _bytesToHex(keys.macKey),
      authKeyHex: _bytesToHex(keys.authKey),
      authVerifier: verifier,
      saltB64,
      remember,
    };
    _saveSessionToStorage(sess, remember);
    applyDecodedVaultToMemory(plainVault);
    try { localStorage.setItem(`ee_vault_cache_${userId}`, JSON.stringify(encryptedEnv)); } catch (_) {}

    document.getElementById('authPasswordInput').value = '';
    const confEl = document.getElementById('authPasswordConfirmInput');
    if (confEl) confEl.value = '';
    _unlockAppAfterAuth(true);

    if (willBeOwner) {
      alert(`✓ Đã tạo Chủ Kho "${username}" thành công!\n\nToàn bộ ${initParts.length} linh kiện, ${initBoxes.length} hộp & API Key AI đã được mã hóa AES-256 riêng tư.\n\nMẹo: Bạn có thể bấm vào tên tài khoản trên thanh tiêu đề để xóa bản dữ liệu chưa mã hóa cũ trên Cloud nếu muốn riêng tư tuyệt đối.`);
    }
  } catch (err) {
    setAuthError(`Không tạo được tài khoản: ${err.message || err}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function handleAuthLogout(skipConfirm = false) {
  if (!skipConfirm && !confirm('Đăng xuất và khóa kho linh kiện khỏi trình duyệt này?')) return;
  _clearSessionStorage();

  // Xóa sạch dữ liệu nhạy cảm khỏi bộ nhớ & localStorage của máy hiện tại
  parts = [];
  boxes = [];
  categories = [...DEFAULT_CATEGORIES];
  projects = [];
  if (typeof projectWorkspaceState !== 'undefined') projectWorkspaceState = {};
  ['ee_inventory_parts', 'ee_inventory_boxes', 'ee_inventory_categories', 'ee_inventory_projects', 'ee_project_workspace_state', 'ee_rb_active_subtab', 'ee_rb_progress_pct', 'ee_room_brain_token', 'ee_inventory_auto_backup', 'ee_vault_updated_at', 'ee_gemini_api_key', 'ee_openai_api_key', 'ee_gemini_model', 'ee_openai_base_url', 'ee_openai_model', 'ee_bedlight_host', 'ee_bedlight_last_ip', 'ee_bedlight_home_loc', 'ee_bedlight_fav_locs', 'ee_bedlight_phone_wx_cache'].forEach((k) => {
    try { localStorage.removeItem(k); } catch (_) {}
  });
  if (typeof BL_DEFAULT_HOME_LOC !== 'undefined' && typeof blHomeLoc !== 'undefined') {
    blHomeLoc = Object.assign({}, BL_DEFAULT_HOME_LOC);
  }
  if (typeof blHomeLocOverrideUntilMs !== 'undefined') blHomeLocOverrideUntilMs = 0;
  if (typeof blHomeWxLastAt !== 'undefined') blHomeWxLastAt = 0;
  if (typeof blFavLocs !== 'undefined') blFavLocs = [];
  if (typeof blFavUpdatedAt !== 'undefined') blFavUpdatedAt = 0;
  if (typeof blFavLoadedRemote !== 'undefined') blFavLoadedRemote = false;
  if (typeof blFavWeatherCache !== 'undefined') blFavWeatherCache = {};
  if (typeof blPhoneLastCoords !== 'undefined') blPhoneLastCoords = null;
  if (typeof blCachedLogs !== 'undefined') blCachedLogs = [];
  if (typeof blCachedSessions !== 'undefined') blCachedSessions = [];
  if (typeof updateAiSettingsUI === 'function') updateAiSettingsUI();
  if (typeof phProteusResetSessionCache === 'function') phProteusResetSessionCache();
  if (typeof rbResetSessionCache === 'function' && !rbResetSessionCache.__isLazyStub) rbResetSessionCache();
  if (typeof stopBedlightRealtime === 'function') stopBedlightRealtime(true);
  if (typeof switchWorkspaceApp === 'function') switchWorkspaceApp('inventory');
  if (typeof renderParts === 'function') renderParts();

  const accModal = document.getElementById('accountModal');
  if (accModal) accModal.classList.add('hidden');
  applyAuthRoleUI();

  const overlay = document.getElementById('authGateOverlay');
  if (overlay) overlay.classList.remove('hidden');
  switchAuthTab('login');
  if (window.lucide) lucide.createIcons();
}

// ================= 4. MODAL QUẢN LÝ TÀI KHOẢN & ĐỔI MẬT KHẨU =================
async function openAccountModal() {
  if (!isAuthenticated()) return;
  const s = window.eeAuthSession;
  const nameEl = document.getElementById('accountModalName');
  const roleEl = document.getElementById('accountModalRoleBadge');
  const idEl = document.getElementById('accountModalId');
  const secretsEl = document.getElementById('accountSecretsStatus');
  const legacyBox = document.getElementById('accountOwnerLegacyBox');

  if (nameEl) nameEl.textContent = s.displayName;
  if (idEl) idEl.textContent = `ID: ${s.userId}`;
  if (roleEl) {
    const owner = isOwnerAccount();
    roleEl.textContent = owner ? 'Chủ kho (Full quyền + Bedlight)' : 'Thành viên (Kho riêng tư)';
    roleEl.className = owner
      ? 'text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-semibold'
      : 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold';
  }
  if (secretsEl) {
    const hasGem = !!(typeof getGeminiApiKey === 'function' && getGeminiApiKey());
    const hasOai = !!(typeof getOpenAiApiKey === 'function' && getOpenAiApiKey());
    secretsEl.textContent = `Kho: ${parts.length} linh kiện • Gemini Key: ${hasGem ? 'Đã mã hóa ✓' : 'Chưa cài'} • ChatGPT Key: ${hasOai ? 'Đã mã hóa ✓' : 'Chưa cài'}`;
  }

  ['accOldPass', 'accNewPass', 'accConfirmPass'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const msgEl = document.getElementById('accountPassMsg');
  if (msgEl) msgEl.classList.add('hidden');

  if (legacyBox) {
    legacyBox.classList.toggle('hidden', !isOwnerAccount());
    if (isOwnerAccount()) checkLegacyPlaintextCloud();
  }

  document.getElementById('accountModal')?.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function closeAccountModal() {
  document.getElementById('accountModal')?.classList.add('hidden');
}

async function handleChangePassword(e) {
  e.preventDefault();
  if (!isAuthenticated()) return;
  const oldPass = document.getElementById('accOldPass')?.value || '';
  const newPass = document.getElementById('accNewPass')?.value || '';
  const confPass = document.getElementById('accConfirmPass')?.value || '';
  const msgEl = document.getElementById('accountPassMsg');

  const showMsg = (txt, ok = false) => {
    if (!msgEl) return;
    msgEl.classList.remove('hidden');
    msgEl.className = `text-xs p-2 rounded-lg border ${ok ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/40 border-rose-500/40 text-rose-300'}`;
    msgEl.textContent = txt;
  };

  if (newPass.length < 6) return showMsg('Mật khẩu mới phải ít nhất 6 ký tự.');
  if (newPass !== confPass) return showMsg('Mật khẩu xác nhận không khớp.');

  try {
    const s = window.eeAuthSession;
    const oldKeys = await deriveVaultKeys(oldPass, _base64ToBytes(s.saltB64));
    const oldVerifier = await computeAuthVerifier(oldKeys.authKey, s.userId);
    if (oldVerifier !== s.authVerifier) {
      return showMsg('Mật khẩu hiện tại không đúng!');
    }

    const newSalt = _randomBytes(16);
    const newSaltB64 = _bytesToBase64(newSalt);
    const newKeys = await deriveVaultKeys(newPass, newSalt);
    const newVerifier = await computeAuthVerifier(newKeys.authKey, s.userId);

    const plainVault = {
      version: 3,
      updatedAt: new Date().toISOString(),
      boxes,
      parts,
      categories,
      projects,
      projectWorkspaceState: (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState) ? projectWorkspaceState : {},
      secrets: collectUserSecretsForVault(),
    };
    const newEnv = await encryptVaultJson(plainVault, newKeys.encKey, newKeys.macKey, newSaltB64);

    const userBaseUrl = getCurrentAccountUrl().replace(/\/account\.json$/, '.json');
    const rAtomic = await fetch(userBaseUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        'account/salt': newSaltB64,
        'account/authVerifier': newVerifier,
        'account/updatedAt': new Date().toISOString(),
        'vault': newEnv,
      }),
    });
    if (!rAtomic.ok) throw new Error('Lỗi cập nhật tài khoản & mã hóa lại kho trên Cloud');

    const updatedSess = {
      ...s,
      encKeyHex: _bytesToHex(newKeys.encKey),
      macKeyHex: _bytesToHex(newKeys.macKey),
      authKeyHex: _bytesToHex(newKeys.authKey),
      authVerifier: newVerifier,
      saltB64: newSaltB64,
    };
    _saveSessionToStorage(updatedSess, s.remember);
    try { localStorage.setItem(`ee_vault_cache_${s.userId}`, JSON.stringify(newEnv)); } catch (_) {}

    ['accOldPass', 'accNewPass', 'accConfirmPass'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    showMsg('✓ Đã đổi mật khẩu và mã hóa lại toàn bộ kho thành công!', true);
  } catch (err) {
    showMsg(`Lỗi đổi mật khẩu: ${err.message || err}`);
  }
}

async function checkLegacyPlaintextCloud() {
  const statusEl = document.getElementById('accountLegacyStatus');
  const btnEl = document.getElementById('btnPurgeLegacyCloud');
  if (!statusEl) return;
  statusEl.textContent = 'Đang kiểm tra bản dữ liệu cũ trên Firebase...';
  try {
    const r = await fetch(`${getFirebaseRootBase()}/parts.json?shallow=true`, { cache: 'no-store' });
    const d = r.ok ? await r.json() : null;
    if (d && typeof d === 'object' && Object.keys(d).length > 0) {
      statusEl.innerHTML = '<span class="text-amber-300">⚠ Vẫn còn bản kho chưa mã hóa cũ trên Cloud (bạn cũ vào link Firebase trực tiếp có thể xem được).</span>';
      if (btnEl) btnEl.classList.remove('hidden');
    } else {
      statusEl.innerHTML = '<span class="text-emerald-400">✓ Sạch sẽ! Không còn dữ liệu kho nào chưa mã hóa trên Cloud.</span>';
      if (btnEl) btnEl.classList.add('hidden');
    }
  } catch (_) {
    statusEl.textContent = 'Không kiểm tra được trạng thái Cloud.';
  }
}

async function purgeLegacyPlaintextCloud() {
  if (!isOwnerAccount()) return;
  if (!confirm(`Xóa bản kho CHƯA MÃ HÓA cũ (parts, boxes, categories, projects) trên Cloud?\n\nKho đã mã hóa AES-256 của bạn (${parts.length} linh kiện), Bedlight và Cloudflare Worker vẫn giữ nguyên 100%.`)) return;
  try {
    const r = await fetch(`${getFirebaseRootBase()}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parts: null, boxes: null, categories: null, projects: null }),
    });
    if (r.ok) {
      await checkLegacyPlaintextCloud();
      alert('✓ Đã xóa sạch dữ liệu chưa mã hóa cũ! Giờ toàn bộ kho của bạn trên Cloud chỉ còn bản mã hóa AES-256.');
    }
  } catch (e) {
    alert('Lỗi khi xóa dữ liệu cũ trên Cloud.');
  }
}
