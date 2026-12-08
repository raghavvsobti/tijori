import { describe, expect, it } from 'vitest';
import { alertFor, watchedSenders } from './alerts';

describe('transaction alerts', () => {
  it('words spends and income', () => {
    expect(alertFor({ money: { minor: -9_500, currency: 'AED' }, merchant: 'ENOC 1042' }).title).toBe('AED 95.00 at ENOC 1042');
    expect(alertFor({ money: { minor: 50_100, currency: 'INR' }, merchant: 'PUSHKAR SHARMA' }).title).toBe('Rs 501 from PUSHKAR SHARMA');
    expect(alertFor({ money: { minor: -1_000, currency: 'USD' } }).title).toMatch(/10(\.00)? spent$/);
  });

  it('watches every sender once', () => {
    expect(watchedSenders([{ smsSenders: ['ENBD', 'GPAY'] }, { smsSenders: ['GPAY', 'HDFCBK'] }, { smsSenders: [] }])).toEqual(['ENBD', 'GPAY', 'HDFCBK']);
  });
});
