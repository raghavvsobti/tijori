import { describe, expect, it } from 'vitest';
import { base32Bytes, totp } from './totp';

// RFC 6238 appendix B, SHA-1, secret "12345678901234567890".
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('totp', () => {
  it('matches the RFC 6238 test vectors', () => {
    expect(totp(SECRET, 59, 8)).toBe('94287082');
    expect(totp(SECRET, 1111111109, 8)).toBe('07081804');
    expect(totp(SECRET, 1111111111, 8)).toBe('14050471');
    expect(totp(SECRET, 1234567890, 8)).toBe('89005924');
    expect(totp(SECRET, 2000000000, 8)).toBe('69279037');
    expect(totp(SECRET, 20000000000, 8)).toBe('65353130');
  });
  it('gives six digits by default and holds for 30 seconds', () => {
    expect(totp(SECRET, 59)).toBe('287082');
    expect(totp(SECRET, 30)).toBe(totp(SECRET, 59));
    expect(totp(SECRET, 60)).not.toBe(totp(SECRET, 59));
  });
  it('reads secrets with spaces, dashes, padding and small letters', () => {
    expect(totp('gezd gnbv-gy3t qojq gezd gnbv gy3t qojq==', 59)).toBe('287082');
    expect([...base32Bytes('MZXW6===')]).toEqual([102, 111, 111]);
  });
  it('refuses a broken secret', () => {
    expect(() => totp('not base32 !', 1)).toThrow(/does not belong/);
    expect(() => totp('', 1)).toThrow(/empty/);
  });
});
