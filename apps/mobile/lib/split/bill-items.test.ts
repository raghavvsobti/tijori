import { describe, expect, it } from 'vitest';
import { parseBillItems } from './bill-items';

const CAFE = `FILLI CAFE
JBR Walk, Dubai
TRN 100234567800003
Date: 12/12/2026  Time 20:14
Table 4   Guests 3
Qty Description        Amount
2 x Karak Chai          12.00
Chicken Sandwich        38.00
Caesar Salad            34.50
Fresh Juice x3          45.00
Subtotal               129.50
Service Charge 10%      12.95
VAT 5%                   7.12
Total                  149.57
Paid by VISA           149.57`;

describe('parseBillItems', () => {
  it('reads items, service, tax and total from a cafe bill', () => {
    const b = parseBillItems(CAFE);
    expect(b.items.map((i) => [i.name, i.amountMinor])).toEqual([
      ['Karak Chai x2', 1200],
      ['Chicken Sandwich', 3800],
      ['Caesar Salad', 3450],
      ['Fresh Juice x3', 4500],
    ]);
    expect(b.subtotalMinor).toBe(12950);
    expect(b.tipMinor).toBe(1295);
    expect(b.taxMinor).toBe(712);
    expect(b.totalMinor).toBe(14957);
    expect(b.gapMinor).toBe(0);
  });

  it('reads a discount and thousands separators', () => {
    const b = parseBillItems(`Spice Hut
Lamb Biryani   1,250.00
Raita            80.00
Discount        -133.00
VAT 5%           59.85
Grand Total   1,256.85`);
    expect(b.items).toHaveLength(2);
    expect(b.items[0]!.amountMinor).toBe(125000);
    expect(b.discountMinor).toBe(13300);
    expect(b.taxMinor).toBe(5985);
    expect(b.totalMinor).toBe(125685);
    expect(b.gapMinor).toBe(0);
  });

  it('puts the price from the next line with its label', () => {
    const b = parseBillItems(`Burger 40.00
Total
40.00`);
    expect(b.totalMinor).toBe(4000);
    expect(b.items).toEqual([{ name: 'Burger', amountMinor: 4000 }]);
  });

  it('shows a gap when the lines do not add up to the total', () => {
    const b = parseBillItems(`Pasta 30.00
Soda 10.00
Total 45.00`);
    expect(b.gapMinor).toBe(-500);
  });

  it('skips payment, change and header lines', () => {
    const b = parseBillItems(`Tax Invoice
Invoice No 123456
Wrap 22.00
Cash 50.00
Change 28.00
Total 22.00`);
    expect(b.items).toEqual([{ name: 'Wrap', amountMinor: 2200 }]);
    expect(b.totalMinor).toBe(2200);
    expect(b.taxMinor).toBeUndefined();
  });

  it('returns nothing for text with no prices', () => {
    expect(parseBillItems('hello there\nno numbers')).toEqual({ items: [] });
    expect(parseBillItems('')).toEqual({ items: [] });
  });

  it('turns shouting names into readable ones', () => {
    expect(parseBillItems('CHICKEN TIKKA 45.00').items[0]!.name).toBe('Chicken Tikka');
  });
});
