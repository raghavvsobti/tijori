/** SHA-256, HMAC and PBKDF2 over bytes, in plain JavaScript. The phone has no built-in password
 *  stretching, so the sync passphrase is stretched here. Checked against Node's own crypto in tests. */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6,
  0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb,
  0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee,
  0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const INIT = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const W = new Int32Array(64);

/** One SHA-256 round over 16 big-endian words at `at`, updating the eight state words `h` in place. */
function compress(h: Int32Array, words: Int32Array, at: number): void {
  for (let i = 0; i < 16; i++) W[i] = words[at + i]!;
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15]!;
    const y = W[i - 2]!;
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    W[i] = (W[i - 16]! + s0 + W[i - 7]! + s1) | 0;
  }
  let a = h[0]!;
  let b = h[1]!;
  let c = h[2]!;
  let d = h[3]!;
  let e = h[4]!;
  let f = h[5]!;
  let g = h[6]!;
  let hh = h[7]!;
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i]! + W[i]!) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    hh = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  h[0] = (h[0]! + a) | 0;
  h[1] = (h[1]! + b) | 0;
  h[2] = (h[2]! + c) | 0;
  h[3] = (h[3]! + d) | 0;
  h[4] = (h[4]! + e) | 0;
  h[5] = (h[5]! + f) | 0;
  h[6] = (h[6]! + g) | 0;
  h[7] = (h[7]! + hh) | 0;
}

/** Message bytes, padded as SHA-256 asks, as big-endian words. `before` counts bytes already hashed. */
function padded(bytes: Uint8Array, before = 0): Int32Array {
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  const bits = (before + bytes.length) * 8;
  view.setUint32(total - 8, Math.floor(bits / 2 ** 32));
  view.setUint32(total - 4, bits >>> 0);
  const words = new Int32Array(total / 4);
  for (let i = 0; i < words.length; i++) words[i] = view.getInt32(i * 4);
  return words;
}

function wordsToBytes(h: Int32Array): Uint8Array {
  const out = new Uint8Array(h.length * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < h.length; i++) view.setInt32(i * 4, h[i]!);
  return out;
}

function hashFrom(start: Int32Array, bytes: Uint8Array, before: number): Int32Array {
  const h = Int32Array.from(start);
  const words = padded(bytes, before);
  for (let at = 0; at < words.length; at += 16) compress(h, words, at);
  return h;
}

export const sha256 = (bytes: Uint8Array): Uint8Array => wordsToBytes(hashFrom(Int32Array.from(INIT), bytes, 0));

/** The two half-finished hashes HMAC starts from: the key mixed with the inner and outer pads. */
function hmacStates(key: Uint8Array): { inner: Int32Array; outer: Int32Array } {
  const k = new Uint8Array(64);
  k.set(key.length > 64 ? sha256(key) : key);
  const state = (pad: number): Int32Array => {
    const block = new Int32Array(16);
    const view = new DataView(k.map((b) => b ^ pad).buffer);
    for (let i = 0; i < 16; i++) block[i] = view.getInt32(i * 4);
    const h = Int32Array.from(INIT);
    compress(h, block, 0);
    return h;
  };
  return { inner: state(0x36), outer: state(0x5c) };
}

export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const { inner, outer } = hmacStates(key);
  return wordsToBytes(hashFrom(outer, wordsToBytes(hashFrom(inner, message, 64)), 64));
}

/** How many rounds the sync passphrase gets. The phone runs these in plain JavaScript, a few seconds, once per phone. */
export const KDF_ROUNDS = 60_000;

/** PBKDF2-HMAC-SHA256, 32 bytes out. Pauses between chunks so the screen keeps drawing. */
export async function pbkdf2(password: Uint8Array, salt: Uint8Array, rounds: number, pause: () => Promise<void> = () => new Promise((r) => setTimeout(r, 0))): Promise<Uint8Array> {
  const { inner, outer } = hmacStates(password);
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1;
  // Every later round hashes exactly 32 bytes after a 64-byte pad block, so the padding is fixed.
  const block = new Int32Array(16);
  block[8] = 0x80000000 | 0;
  block[15] = (64 + 32) * 8;
  let u = hashFrom(outer, wordsToBytes(hashFrom(inner, first, 64)), 64);
  const out = Int32Array.from(u);
  const h = new Int32Array(8);
  for (let i = 1; i < rounds; i++) {
    block.set(u);
    h.set(inner);
    compress(h, block, 0);
    block.set(h);
    h.set(outer);
    compress(h, block, 0);
    u = h;
    for (let j = 0; j < 8; j++) out[j] = out[j]! ^ h[j]!;
    if (i % 4000 === 0) await pause();
  }
  return wordsToBytes(out);
}
