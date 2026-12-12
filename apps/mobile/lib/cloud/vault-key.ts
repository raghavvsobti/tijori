import { fromBase64, fromHex, text, toBase64, toHex, utf8 } from './bytes';
import { KDF_ROUNDS, pbkdf2 } from './kdf';
import type { CryptoPort } from './port';

/** What the server keeps about a family's key: never the key, only a locked copy and the salt for the passphrase. */
export interface KeyLock {
  salt: string;
  wrap: string;
  rounds: number;
}

export class WrongPassphrase extends Error {
  constructor() {
    super('That passphrase does not open this Tijori.');
  }
}

export const MIN_PASSPHRASE = 8;
/** Same passphrase, same key, however it was typed: spaces at the ends dropped, lookalike characters folded. */
export const cleanPassphrase = (p: string): string => p.normalize('NFKC').trim();

const stretch = (passphrase: string, salt: Uint8Array, rounds: number): Promise<Uint8Array> => pbkdf2(utf8(cleanPassphrase(passphrase)), salt, rounds);

/** Makes a fresh random data key and locks it with the passphrase. The key (hex) stays on the phone, the lock goes to the server. */
export async function newVaultKey(port: CryptoPort, passphrase: string, rounds = KDF_ROUNDS): Promise<{ keyHex: string; lock: KeyLock }> {
  const salt = port.random(16);
  const key = port.random(32);
  const wrap = await port.seal(await stretch(passphrase, salt, rounds), key);
  return { keyHex: toHex(key), lock: { salt: toBase64(salt), wrap, rounds } };
}

/** Opens the locked key with the passphrase. A wrong passphrase fails here, before any data is touched. */
export async function openVaultKey(port: CryptoPort, passphrase: string, lock: KeyLock): Promise<string> {
  let key: Uint8Array;
  try {
    key = await port.open(await stretch(passphrase, fromBase64(lock.salt), lock.rounds), lock.wrap);
  } catch {
    throw new WrongPassphrase();
  }
  if (key.length !== 32) throw new WrongPassphrase();
  return toHex(key);
}

export const sealText = (port: CryptoPort, keyHex: string, plain: string): Promise<string> => port.seal(fromHex(keyHex), utf8(plain));
export const openText = async (port: CryptoPort, keyHex: string, sealed: string): Promise<string> => text(await port.open(fromHex(keyHex), sealed));
