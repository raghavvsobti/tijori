import { describe, expect, it } from 'vitest';
import { parseBankSms } from './parse';
import { UPI_PROFILES, upiSenderFor } from './upi';

const read = (body: string, sender = 'GPAY') => parseBankSms({ id: 'n', sender, body, receivedAt: '2026-12-06T15:20' }, UPI_PROFILES);

describe('UPI app notifications', () => {
  it.each([
    ['PUSHKAR SHARMA paid you ₹501.00 Tap to view.', 'credit', 50_100, 'PUSHKAR SHARMA'],
    ['PUSHKAR SHARMA paid you ₹1.00', 'credit', 100, 'PUSHKAR SHARMA'],
    ['Received ₹500 from Rahul Verma', 'credit', 50_000, 'Rahul Verma'],
    ['₹2,000 received from Mom via UPI', 'credit', 200_000, 'Mom'],
    ['You paid ₹200 to Swiggy', 'debit', 20_000, 'Swiggy'],
    ['Paid ₹1,250.50 to Reliance Fresh successfully', 'debit', 125_050, 'Reliance Fresh'],
    ['₹99 sent to Netflix', 'debit', 9_900, 'Netflix'],
    ['Payment of Rs 450 to Zomato was successful', 'debit', 45_000, 'Zomato'],
  ])('%s', (body, direction, minor, merchant) => {
    expect(read(body, 'PHONEPE')).toMatchObject({ type: 'transaction', direction, amount: { minor, currency: 'INR' }, merchant });
  });

  it('skips cashback, rewards and payment requests', () => {
    expect(read('You won ₹10 cashback!').type).toBe('promo');
    expect(read('Rahul requested ₹500 from you').type).toBe('promo');
  });

  it('knows which Android apps are UPI apps', () => {
    expect(upiSenderFor('com.google.android.apps.nbu.paisa.user')).toBe('GPAY');
    expect(upiSenderFor('com.phonepe.app')).toBe('PHONEPE');
    expect(upiSenderFor('com.whatsapp')).toBeUndefined();
  });
});
