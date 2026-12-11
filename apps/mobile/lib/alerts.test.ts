import { describe, expect, it } from 'vitest';
import { alertFor, alertSound, watchedSenders } from './alerts';

describe('transaction alerts', () => {
  it('words spends and income', () => {
    expect(alertFor({ money: { minor: -9_500, currency: 'AED' }, merchant: 'ENOC 1042' }).title).toBe('AED 95.00 at ENOC 1042');
    expect(alertFor({ money: { minor: -30_000, currency: 'AED' }, merchant: 'Carrefour' }, { usualMinor: 12_000, times: 2.5 }).text).toBe('2.5 times your usual AED 120.00 here. Tap to check it.');
    expect(alertFor({ money: { minor: 50_100, currency: 'INR' }, merchant: 'PUSHKAR SHARMA' }).title).toBe('Rs 501 from PUSHKAR SHARMA');
    expect(alertFor({ money: { minor: -1_000, currency: 'USD' } }).title).toMatch(/10(\.00)? spent$/);
  });

  it('picks the sound: cash register for credits, note counter for cash deposits, a chime for spends', () => {
    const inr = (minor: number) => ({ money: { minor, currency: 'INR' as const } });
    expect(alertSound(inr(50_100), 'Rs 501 credited to A/c XX12 by UPI')).toBe('credit');
    expect(alertSound(inr(500_000), 'INR 5,000 Cash Deposit at CDM in A/c XX12')).toBe('cash');
    expect(alertSound(inr(500_000), 'Rs 5000 deposited by cash in your account')).toBe('cash');
    expect(alertSound({ ...inr(500_000), merchant: 'CASH DEP ATM 0042' })).toBe('cash');
    expect(alertSound(inr(-9_500), 'cash deposit')).toBe('debit');
    expect(alertSound(inr(0))).toBeNull();
    expect(alertSound(inr(50_100))).toBe('credit');
  });

  it('watches every sender once', () => {
    expect(watchedSenders([{ smsSenders: ['ENBD', 'GPAY'] }, { smsSenders: ['GPAY', 'HDFCBK'] }, { smsSenders: [] }])).toEqual(['ENBD', 'GPAY', 'HDFCBK']);
  });
});
