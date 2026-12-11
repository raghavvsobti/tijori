import { describe, expect, it } from 'vitest';
import { cardLabel, cardPayment } from './card-payment';

describe('cardPayment', () => {
  it('reads an Emirates NBD card bill paid from the account', () => {
    expect(cardPayment('AED 2,019.87 has been deducted from your account 012XXX93XXX01 towards payment of your Credit Card ending 2119.')).toEqual({ cardLast4: '2119' });
  });
  it('reads the card side and other wordings', () => {
    expect(cardPayment('Payment of Rs 5,000.00 received towards your credit card xx4821. Thank you')).toEqual({ cardLast4: '4821' });
    expect(cardPayment('Your Credit Card payment of AED 300.00 was successful')).toEqual({});
    expect(cardPayment('Rs 1,200 debited from a/c **1234 for card bill payment')).toEqual({});
  });
  it('leaves purchases made with a card alone', () => {
    expect(cardPayment('Purchase of AED 95.00 at ENOC with card ending 4821')).toBeNull();
    expect(cardPayment('Your Credit Card ending 2119 was used for AED 50.00 at Carrefour')).toBeNull();
  });
  it('labels the entry', () => {
    expect(cardLabel('2119')).toBe('Credit card ••2119');
    expect(cardLabel()).toBe('Credit card');
  });
});
