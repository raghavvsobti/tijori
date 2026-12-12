import { concat, fromBase64, toBase64 } from './bytes';
import type { CryptoPort } from './port';

type Subtle = {
  importKey(format: 'raw', key: Uint8Array, algo: string, extractable: boolean, uses: string[]): Promise<unknown>;
  encrypt(algo: { name: string; iv: Uint8Array }, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
  decrypt(algo: { name: string; iv: Uint8Array }, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
};
const webCrypto = () => (globalThis as unknown as { crypto: { subtle: Subtle; getRandomValues<T extends Uint8Array>(a: T): T } }).crypto;

/** The same sealed format through the standard Web Crypto API. Tests use it, and it proves the format is plain AES-GCM. */
export const subtlePort: CryptoPort = {
  random: (count) => webCrypto().getRandomValues(new Uint8Array(count)),
  async seal(key, plain) {
    const c = webCrypto();
    const iv = c.getRandomValues(new Uint8Array(12));
    const k = await c.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
    return toBase64(concat(iv, new Uint8Array(await c.subtle.encrypt({ name: 'AES-GCM', iv }, k, plain))));
  },
  async open(key, sealed) {
    const c = webCrypto();
    const all = fromBase64(sealed);
    const k = await c.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await c.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, k, all.slice(12)));
  },
};
