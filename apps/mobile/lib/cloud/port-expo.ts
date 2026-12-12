import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, getRandomBytes } from 'expo-crypto';
import { fromBase64, toBase64, toHex } from './bytes';
import type { CryptoPort } from './port';

const keys = new Map<string, Promise<AESEncryptionKey>>();
function keyFor(bytes: Uint8Array): Promise<AESEncryptionKey> {
  const hex = toHex(bytes);
  let k = keys.get(hex);
  if (!k) {
    k = AESEncryptionKey.import(hex, 'hex') as Promise<AESEncryptionKey>;
    keys.set(hex, k);
  }
  return k;
}

/** The app's crypto: the phone's own AES-GCM and random source through expo-crypto. Values cross as base64. */
export const expoPort: CryptoPort = {
  random: (count) => getRandomBytes(count),
  async seal(key, plain) {
    const sealed = await aesEncryptAsync(toBase64(plain), await keyFor(key));
    return (await sealed.combined('base64')) as string;
  },
  async open(key, sealed) {
    const out = await aesDecryptAsync(AESSealedData.fromCombined(sealed), await keyFor(key), { output: 'base64' });
    return fromBase64(out as string);
  },
};
