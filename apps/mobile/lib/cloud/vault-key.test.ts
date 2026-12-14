import { describe, expect, it } from 'vitest';
import { subtlePort } from './port-subtle';
import { WrongPassphrase, cleanPassphrase, newVaultKey, openText, openVaultKey, relockVaultKey, sealText } from './vault-key';

describe('vault key', () => {
  it('a device fault is not reported as a wrong passphrase', async () => {
    const { lock } = await newVaultKey(subtlePort, 'right one here', 2000);
    const broken = { ...subtlePort, open: () => Promise.reject(new Error('ERR_CRYPTO_UNAVAILABLE')) };
    await expect(openVaultKey(broken, 'right one here', lock)).rejects.toThrow('Could not open the lock on this device: ERR_CRYPTO_UNAVAILABLE');
    const wrong = { ...subtlePort, open: () => Promise.reject(new Error('Authentication tag mismatch')) };
    await expect(openVaultKey(wrong, 'right one here', lock)).rejects.toBeInstanceOf(WrongPassphrase);
  });
  it('a new passphrase opens the same key, the old one no longer does', async () => {
    const { keyHex } = await newVaultKey(subtlePort, 'old passphrase 1', 2000);
    const lock = await relockVaultKey(subtlePort, keyHex, 'Naya Passphrase 2', 2000);
    expect(await openVaultKey(subtlePort, 'Naya Passphrase 2', lock)).toBe(keyHex);
    await expect(openVaultKey(subtlePort, 'old passphrase 1', lock)).rejects.toBeInstanceOf(WrongPassphrase);
    await expect(openVaultKey(subtlePort, 'naya passphrase 2', lock)).rejects.toBeInstanceOf(WrongPassphrase);
  });
  it('opens with the same passphrase and gives the same key', async () => {
    const { keyHex, lock } = await newVaultKey(subtlePort, 'ghar ki tijori 2026', 2000);
    expect(keyHex).toHaveLength(64);
    expect(await openVaultKey(subtlePort, '  ghar ki tijori 2026 ', lock)).toBe(keyHex);
  });
  it('refuses a wrong passphrase', async () => {
    const { lock } = await newVaultKey(subtlePort, 'right one here', 2000);
    await expect(openVaultKey(subtlePort, 'wrong one here', lock)).rejects.toBeInstanceOf(WrongPassphrase);
  });
  it('makes a new key and salt every time', async () => {
    const a = await newVaultKey(subtlePort, 'same words', 1000);
    const b = await newVaultKey(subtlePort, 'same words', 1000);
    expect(a.keyHex).not.toBe(b.keyHex);
    expect(a.lock.salt).not.toBe(b.lock.salt);
  });
  it('seals text so the same words never look the same twice, and opens it back', async () => {
    const { keyHex } = await newVaultKey(subtlePort, 'passphrase', 1000);
    const one = await sealText(subtlePort, keyHex, '{"merchant":"Carrefour ₹"}');
    const two = await sealText(subtlePort, keyHex, '{"merchant":"Carrefour ₹"}');
    expect(one).not.toBe(two);
    expect(one).not.toContain('Carrefour');
    expect(await openText(subtlePort, keyHex, one)).toBe('{"merchant":"Carrefour ₹"}');
  });
  it('refuses data sealed with another key or changed on the way', async () => {
    const a = await newVaultKey(subtlePort, 'passphrase a', 1000);
    const b = await newVaultKey(subtlePort, 'passphrase b', 1000);
    const sealed = await sealText(subtlePort, a.keyHex, 'secret');
    await expect(openText(subtlePort, b.keyHex, sealed)).rejects.toThrow();
    const flipped = sealed.slice(0, -4) + (sealed.slice(-4, -3) === 'A' ? 'B' : 'A') + sealed.slice(-3);
    await expect(openText(subtlePort, a.keyHex, flipped)).rejects.toThrow();
  });
  it('folds lookalike characters', () => {
    expect(cleanPassphrase(' ｆｕｌｌ width ')).toBe('full width');
  });
});
