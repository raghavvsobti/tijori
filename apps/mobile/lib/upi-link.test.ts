import { describe, expect, it } from 'vitest';
import { anAccount } from '@tijori/test-kit';
import { firstUpiTarget, linkUpi, upiAccount } from './upi-link';

describe('linking UPI apps to an account', () => {
  const sbi = anAccount({ id: 'sbi', currency: 'INR', smsSenders: ['SBIINB'] });
  const hdfc = anAccount({ id: 'hdfc', currency: 'INR', smsSenders: ['HDFCBK'] });

  it('moves the UPI sender IDs to the chosen account only', () => {
    const changed = linkUpi([sbi, hdfc], 'sbi');
    expect(changed).toHaveLength(1);
    expect(changed[0]!.smsSenders).toEqual(['SBIINB', 'GPAY', 'PHONEPE', 'PAYTM', 'BHIM']);
    const moved = linkUpi([changed[0]!, hdfc], 'hdfc');
    expect(moved.map((a) => [a.id, a.smsSenders])).toEqual([
      ['sbi', ['SBIINB']],
      ['hdfc', ['HDFCBK', 'GPAY', 'PHONEPE', 'PAYTM', 'BHIM']],
    ]);
    expect(upiAccount(moved)?.id).toBe('hdfc');
  });

  it('unlinks everywhere with null, and changes nothing twice', () => {
    const linked = linkUpi([sbi], 'sbi');
    expect(linkUpi(linked, null)[0]!.smsSenders).toEqual(['SBIINB']);
    expect(linkUpi(linked, 'sbi')).toEqual([]);
  });

  it('picks the first INR bank when none is linked, never cash or another currency', () => {
    const cash = anAccount({ id: 'cash', kind: 'cash', currency: 'INR', smsSenders: [] });
    const enbd = anAccount({ id: 'enbd', currency: 'AED', smsSenders: ['ENBD'] });
    expect(firstUpiTarget([cash, enbd, sbi, hdfc])?.id).toBe('sbi');
    expect(firstUpiTarget([cash, enbd])).toBeUndefined();
  });
});
