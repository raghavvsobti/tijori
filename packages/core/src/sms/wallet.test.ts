import { describe, expect, it } from 'vitest';
import { parseBankSms } from './parse';
import { notificationSenderFor, walletCardDigits, walletSenderFor, WALLET_PROFILES } from './wallet';

const read = (body: string) => parseBankSms({ id: 'n', sender: 'GWALLET', body, receivedAt: '2026-12-16T22:05' }, WALLET_PROFILES);

describe('Google Wallet notifications', () => {
  it.each([
    ['Al Rajwa Restaurant (Raghuvanshi) AED 3.50 with Share Visa Signature Credit Card ••2119', 350, 'AED', 'Al Rajwa Restaurant (Raghuvanshi)', '2119'],
    ['Al Rajwa Restaurant (Raghuvanshi) AED 14.00 with Share Visa Signature Credit Card ••2119', 1400, 'AED', 'Al Rajwa Restaurant (Raghuvanshi)', '2119'],
    ['Carrefour AED 1,204.75 with Mashreq Debit Card ••0042', 120_475, 'AED', 'Carrefour', '0042'],
    ['Starbucks $6.20 with Visa ••8841', 620, 'USD', 'Starbucks', '8841'],
    ['Reliance Fresh ₹350.00 with HDFC Visa ••1234', 35_000, 'INR', 'Reliance Fresh', '1234'],
    ['ENOC AED 80.00 paid with Visa ending in 5521', 8000, 'AED', 'ENOC', '5521'],
  ])('%s', (body, minor, currency, merchant, last4) => {
    expect(read(body)).toMatchObject({ type: 'transaction', direction: 'debit', amount: { minor, currency }, merchant, last4 });
  });

  it('skips declined taps and card setup', () => {
    expect(read('Payment declined AED 14.00 with Visa ••2119').type).toBe('promo');
    expect(read('Your Visa ••2119 is ready to use').type).toBe('promo');
  });

  it('skips a currency Tijori does not keep', () => {
    expect(read('Café Nero EUR 4.10 with Visa ••2119').type).toBe('unknown');
  });

  it('finds the card digits', () => {
    expect(walletCardDigits('X AED 3.50 with Share Visa Signature Credit Card ••2119')).toBe('2119');
    expect(walletCardDigits('no card here')).toBeUndefined();
  });

  it('knows the Wallet app', () => {
    expect(walletSenderFor('com.google.android.apps.walletnfcrel')).toBe('GWALLET');
    expect(notificationSenderFor('com.google.android.apps.walletnfcrel')).toBe('GWALLET');
    expect(notificationSenderFor('com.phonepe.app')).toBe('PHONEPE');
    expect(notificationSenderFor('com.whatsapp')).toBeUndefined();
  });
});
