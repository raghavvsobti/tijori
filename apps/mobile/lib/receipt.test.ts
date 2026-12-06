import { describe, expect, it } from 'vitest';
import { readReceipt, receiptDate, receiptTotal } from './receipt';

const DMART = `AVENUE SUPERMARTS LTD
D-MART KANDIVALI
GSTIN 27AACCA8432H1Z2
TAX INVOICE  Bill No: 1234567
Date: 05/12/2026  Time 18:42
Toor Dal 1kg  2  140.00  280.00
Amul Butter  1  58.00  58.00
Items: 3  Total Qty: 3
Sub Total  338.00
CGST 2.5%  8.45
SGST 2.5%  8.45
Total Savings  42.00
Net Amount  354.90
Cash Tendered  500.00
Change  145.10`;

const CAFE = `Thank you for visiting
Starbucks Coffee
Dubai Mall
06-Dec-2026 09:15
Latte Grande 21.00
Croissant 12.50
VAT 5% 1.68
TOTAL AED 35.18`;

describe('readReceipt', () => {
  it('reads an Indian supermarket bill', () => {
    expect(readReceipt(DMART)).toEqual({ amount: '354.90', merchant: 'Avenue Supermarts Ltd', date: '2026-12-05' });
  });
  it('reads a cafe bill with the total last', () => {
    expect(readReceipt(CAFE)).toEqual({ amount: '35.18', merchant: 'Starbucks Coffee', date: '2026-12-06' });
  });
  it('prefers grand total and reads a total on the next line', () => {
    expect(receiptTotal('Total 1,000.00\nGrand Total\n1,180.00')).toBe('1180.00');
    expect(receiptTotal('Amount Payable: Rs. 2,45,000.50')).toBe('245000.50');
  });
  it('falls back to the largest amount with paise', () => {
    expect(receiptTotal('Tea 20.00\nSamosa 30.00\n50.00')).toBe('50');
    expect(receiptTotal('nothing here')).toBeUndefined();
  });
  it('reads several date styles', () => {
    expect(receiptDate('2026-12-01 10:00')).toBe('2026-12-01');
    expect(receiptDate('01.12.26')).toBe('2026-12-01');
    expect(receiptDate('Dec 3, 2026')).toBe('2026-12-03');
    expect(receiptDate('3 December 2026')).toBe('2026-12-03');
    expect(receiptDate('45/45/2026')).toBeUndefined();
  });
});
