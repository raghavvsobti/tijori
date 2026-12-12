import { createHash, createHmac, pbkdf2Sync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { concat, fromBase64, fromHex, text, toBase64, toBase64Url, toHex, utf8 } from './bytes';
import { hmacSha256, pbkdf2, sha256 } from './kdf';

const noPause = () => Promise.resolve();

describe('bytes', () => {
  it('round-trips base64 at every length', () => {
    for (let n = 0; n < 40; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect(toBase64(b)).toBe(Buffer.from(b).toString('base64'));
      expect([...fromBase64(toBase64(b))]).toEqual([...b]);
      expect([...fromBase64(toBase64Url(b))]).toEqual([...b]);
    }
  });
  it('refuses broken base64 and hex', () => {
    expect(() => fromBase64('ab*d')).toThrow();
    expect(() => fromBase64('a')).toThrow();
    expect(() => fromHex('abc')).toThrow();
    expect(() => fromHex('zz')).toThrow();
  });
  it('hex and text round-trip, including Hindi and emoji', () => {
    expect(toHex(fromHex('00ff10'))).toBe('00ff10');
    const s = 'Tijori तिजोरी ₹500 🙂 é';
    expect(text(utf8(s))).toBe(s);
    expect([...concat(utf8('a'), utf8('bc'))]).toEqual([97, 98, 99]);
  });
});

describe('sha256 and hmac', () => {
  it('match Node at block edges', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 200]) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 7) & 255);
      expect(toHex(sha256(b))).toBe(createHash('sha256').update(b).digest('hex'));
      const key = Uint8Array.from({ length: n + 1 }, (_, i) => (i * 11) & 255);
      expect(toHex(hmacSha256(key, b))).toBe(createHmac('sha256', key).update(b).digest('hex'));
    }
  });
});

describe('pbkdf2', () => {
  it('matches the known answer', async () => {
    expect(toHex(await pbkdf2(utf8('password'), utf8('salt'), 1, noPause))).toBe('120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');
  });
  it('matches Node for many rounds, long passwords and long salts', async () => {
    for (const [pw, salt, rounds] of [
      ['password', 'salt', 2],
      ['password', 'salt', 4096],
      ['a much longer passphrase than one block of sixty four bytes, typed by a careful person', 'x'.repeat(70), 5000],
      ['तिजोरी', '\u0000\u0001', 4001],
    ] as const) {
      expect(toHex(await pbkdf2(utf8(pw), utf8(salt), rounds, noPause))).toBe(pbkdf2Sync(pw, salt, rounds, 32, 'sha256').toString('hex'));
    }
  });
  it('pauses between chunks', async () => {
    let pauses = 0;
    await pbkdf2(utf8('p'), utf8('s'), 8001, async () => void pauses++);
    expect(pauses).toBe(2);
  });
});
