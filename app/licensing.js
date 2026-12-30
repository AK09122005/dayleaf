/*
 * Dayleaf offline license verification.
 *
 * Keys look like:  DL1.<base64url(payload)>.<base64url(r || s)>
 * Signature:       ECDSA P-256 + SHA-256 over the ASCII string "DL1.<payload>".
 * Public key:      embedded below (the private key is NEVER shipped in the app).
 *
 * Verification is implemented with BigInt + a small SHA-256 so it works in
 * plain http, file://, Android WebView and Node without WebCrypto/async.
 * Runs in the browser (window.DayleafLicense) and Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DayleafLicense = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PREFIX = 'DL1';
  const PRODUCT = 'dayleaf_pro';

  // P-256 public key for Dayleaf licenses (JWK x/y, base64url, 32 bytes each).
  const PUBLIC_KEY = {
    x: 'yGGurVUVW4DsrIHAH2zBmzDlbrw6YKxxDqWuNkVR5Is',
    y: 'PNDtPfhGTB9sqeioieF7a3K-fjr5F-OT7zlxN49fn7I'
  };

  const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
  const A = P - 3n;
  const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
  const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
  const GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
  const GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;

  /* ----------------------------- SHA-256 ----------------------------- */

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(bytes) {
    const len = bytes.length;
    const total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(len / 0x20000000), false);
    dv.setUint32(total - 4, (len << 3) >>> 0, false);

    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const W = new Uint32Array(64);
    const rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };

    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i], false);
    return out;
  }

  /* ------------------------- Base64url helpers ----------------------- */

  const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const B64_MAP = {};
  for (let i = 0; i < B64_CHARS.length; i++) B64_MAP[B64_CHARS[i]] = i;

  function b64urlToBytes(str) {
    if (typeof str !== 'string') return null;
    str = str.replace(/=+$/, '');
    if (!/^[A-Za-z0-9_-]+$/.test(str)) return null;
    if (str.length % 4 === 1) return null;
    const out = [];
    let acc = 0;
    let bits = 0;
    for (let i = 0; i < str.length; i++) {
      acc = (acc << 6) | B64_MAP[str[i]];
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((acc >> bits) & 0xff);
      }
    }
    return new Uint8Array(out);
  }

  function bytesToHex(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
    return s;
  }

  function bytesToB64url(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i];
      const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
      const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += B64_CHARS[b0 >> 2];
      out += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
      if (i + 1 < bytes.length) out += B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)];
      if (i + 2 < bytes.length) out += B64_CHARS[b2 & 63];
    }
    return out;
  }

  function bytesToBigInt(bytes) {
    let v = 0n;
    for (let i = 0; i < bytes.length; i++) v = (v << 8n) | BigInt(bytes[i]);
    return v;
  }

  function b64urlToBigInt(str) {
    const bytes = b64urlToBytes(str);
    return bytes ? bytesToBigInt(bytes) : 0n;
  }

  function utf8Bytes(str) {
    return new TextEncoder().encode(str);
  }

  /* --------------------------- P-256 math ---------------------------- */

  function mod(a, m) {
    const r = a % m;
    return r >= 0n ? r : r + m;
  }

  function modInv(a, m) {
    let lm = 1n, hm = 0n, low = mod(a, m), high = m;
    while (low > 1n) {
      const r = high / low;
      const nm = hm - lm * r;
      const nw = high - low * r;
      hm = lm; high = low; lm = nm; low = nw;
    }
    return mod(lm, m);
  }

  function pointDouble(p) {
    if (!p) return null;
    const x1 = p[0], y1 = p[1];
    if (y1 === 0n) return null;
    const lam = mod((3n * x1 * x1 + A) * modInv(2n * y1, P), P);
    const x3 = mod(lam * lam - 2n * x1, P);
    const y3 = mod(lam * (x1 - x3) - y1, P);
    return [x3, y3];
  }

  function pointAdd(p, q) {
    if (!p) return q;
    if (!q) return p;
    const x1 = p[0], y1 = p[1], x2 = q[0], y2 = q[1];
    if (x1 === x2) {
      if (mod(y1 + y2, P) === 0n) return null;
      return pointDouble(p);
    }
    const lam = mod((y2 - y1) * modInv(x2 - x1, P), P);
    const x3 = mod(lam * lam - x1 - x2, P);
    const y3 = mod(lam * (x1 - x3) - y1, P);
    return [x3, y3];
  }

  function pointMul(k, p) {
    let result = null;
    let addend = p;
    let n = k;
    while (n > 0n) {
      if (n & 1n) result = pointAdd(result, addend);
      addend = pointDouble(addend);
      n >>= 1n;
    }
    return result;
  }

  function onCurve(p) {
    if (!p) return false;
    const x = p[0], y = p[1];
    if (x < 0n || x >= P || y < 0n || y >= P) return false;
    return mod(y * y, P) === mod(x * x * x + A * x + B, P);
  }

  function verifySignature(message, r, s) {
    if (r <= 0n || r >= N || s <= 0n || s >= N) return false;
    const pub = [b64urlToBigInt(PUBLIC_KEY.x), b64urlToBigInt(PUBLIC_KEY.y)];
    if (!onCurve(pub)) return false;
    const digest = bytesToBigInt(sha256(utf8Bytes(message)));
    const z = digest >> 0n; // 256-bit hash, same bit length as N
    const w = modInv(s, N);
    const u1 = mod(z * w, N);
    const u2 = mod(r * w, N);
    const point = pointAdd(pointMul(u1, [GX, GY]), pointMul(u2, pub));
    if (!point) return false;
    return mod(point[0], N) === r;
  }

  /**
   * Verify a license key string.
   * @returns {{valid: boolean, reason?: string, license?: object}}
   */
  function verifyKey(key) {
    if (typeof key !== 'string' || !key.trim()) return { valid: false, reason: 'Enter a license key.' };
    // Tolerate spaces / line breaks introduced by copying.
    const clean = key.replace(/\s+/g, '');
    const parts = clean.split('.');
    if (parts.length !== 3 || parts[0] !== PREFIX) {
      return { valid: false, reason: 'That does not look like a Dayleaf key.' };
    }
    const payloadBytes = b64urlToBytes(parts[1]);
    const sigBytes = b64urlToBytes(parts[2]);
    if (!payloadBytes || !sigBytes || sigBytes.length !== 64) {
      return { valid: false, reason: 'This key is incomplete. Copy it again in full.' };
    }
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(payloadBytes));
    } catch (e) {
      return { valid: false, reason: 'That does not look like a Dayleaf key.' };
    }
    if (!payload || typeof payload !== 'object') {
      return { valid: false, reason: 'That does not look like a Dayleaf key.' };
    }
    const r = bytesToBigInt(sigBytes.subarray(0, 32));
    const s = bytesToBigInt(sigBytes.subarray(32, 64));
    const ok = verifySignature(PREFIX + '.' + parts[1], r, s);
    if (!ok) return { valid: false, reason: 'This key is not valid for Dayleaf.' };
    if (payload.p !== PRODUCT) return { valid: false, reason: 'This key is for a different product.' };
    if (payload.v !== 1) return { valid: false, reason: 'This key needs a newer version of Dayleaf.' };
    return { valid: true, license: payload, cleaned: clean };
  }

  function maskKey(license) {
    if (!license) return '';
    const id = typeof license.id === 'string' ? license.id : '';
    const tail = id.length > 4 ? id.slice(-4) : id;
    return 'DL-••••' + tail;
  }

  return {
    PREFIX: PREFIX,
    PRODUCT: PRODUCT,
    PUBLIC_KEY: PUBLIC_KEY,
    verifyKey: verifyKey,
    maskKey: maskKey,
    // exported for tests / tooling
    _internal: { sha256: sha256, b64urlToBytes: b64urlToBytes, bytesToB64url: bytesToB64url, bytesToHex: bytesToHex }
  };
});
