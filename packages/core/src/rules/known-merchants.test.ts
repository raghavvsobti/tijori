import { describe, expect, it } from 'vitest';
import { knownCategory } from './known-merchants';

describe('known merchants', () => {
  it('knows common shops in India and the UAE', () => {
    const cases: [string, string][] = [
      ['STARBUCKS MOE', 'dining'],
      ['Zomato Ltd', 'dining'],
      ['POS ENOC 1042', 'fuel'],
      ['CARREFOUR CITY CENTRE', 'groceries'],
      ['NOON.COM', 'shopping'],
      ['NOON FOOD', 'dining'],
      ['DEWA', 'bills'],
      ['Uber Trip', 'transport'],
      ['NETFLIX.COM', 'entertainment'],
      ['Reliance Fresh', 'groceries'],
      ['Reliance Digital', 'shopping'],
      ['AMAZON PAY INDIA', 'shopping'],
      ['Indian Oil Petrol Pump', 'fuel'],
      ['BLINKIT', 'groceries'],
    ];
    for (const [m, c] of cases) expect(knownCategory(m), m).toBe(c);
  });
  it('matches whole words only', () => {
    expect(knownCategory('COLANDER')).toBeUndefined();
    expect(knownCategory('AFTERNOON TEA HOUSE')).toBeUndefined();
    expect(knownCategory('SCAFETERIA')).toBeUndefined();
  });
  it('says nothing for a person, an unknown shop or no name', () => {
    expect(knownCategory('RAMESH KUMAR')).toBeUndefined();
    expect(knownCategory('')).toBeUndefined();
    expect(knownCategory(undefined)).toBeUndefined();
  });
});
