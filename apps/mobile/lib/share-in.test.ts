import { describe, expect, it } from 'vitest';
import type { Account } from '@tijori/core';
import { accountsFor, canRead, fileKindOf, findInvoice, guessChoice, invalidFormat } from './share-in';

const acc = (id: string, kind: Account['kind'], institution: string, currency = 'INR'): Account => ({ id, profileId: 'p', kind, institution, currency: currency as Account['currency'], smsSenders: [] });

describe('shared files', () => {
  it('knows the file kind from its first bytes before its name', () => {
    expect(fileKindOf('x.bin', '', Uint8Array.from([0x25, 0x50, 0x44, 0x46]))).toBe('pdf');
    expect(fileKindOf('stmt.xls', '', Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]))).toBe('xls');
    expect(fileKindOf('stmt.xlsx', '', Uint8Array.from([0x50, 0x4b, 0x03, 0x04]))).toBe('xlsx');
    expect(fileKindOf('IMG.jpg', 'image/jpeg', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image');
    expect(fileKindOf('axis.csv', 'text/csv', Uint8Array.from([0x44, 0x61, 0x74, 0x65]))).toBe('csv');
    expect(fileKindOf('notes.docx', '', Uint8Array.from([0x50, 0x4b, 0x03, 0x04]))).toBe('other');
  });

  it('says Invalid format for files it cannot read', () => {
    expect(canRead('bank', 'xls')).toBe(true);
    expect(invalidFormat('bank', 'pdf')).toBe('');
    expect(invalidFormat('card', 'pdf')).toMatch(/^Invalid format\. .*\.xls or \.csv/);
    expect(invalidFormat('bank', 'xlsx')).toMatch(/not \.xlsx/);
    expect(invalidFormat('cas', 'image')).toMatch(/^Invalid format\. A CAS is a PDF/);
    expect(invalidFormat('receipt', 'csv')).toMatch(/photo or a PDF of the bill/);
    expect(invalidFormat('receipt', 'pdf')).toBe('');
  });

  it('guesses what the file is', () => {
    expect(guessChoice('csv')).toBe('bank');
    expect(guessChoice('image', 'TOTAL 45.00 VAT')).toBe('receipt');
    expect(guessChoice('pdf', 'Consolidated Account Statement CAMS')).toBe('cas');
    expect(guessChoice('pdf', 'Credit Card Statement Minimum Amount Due 500')).toBe('card');
    expect(guessChoice('pdf', 'Statement of Account Opening Balance')).toBe('bank');
    expect(guessChoice('pdf', 'TAX INVOICE No INV-2026-003')).toBe('invoice');
    expect(guessChoice('pdf', '')).toBeNull();
  });

  it('puts the matching bank first and leaves out other kinds and currencies', () => {
    const list = accountsFor('bank', [acc('a', 'bank', 'Liv'), acc('b', 'bank', 'HDFC Bank'), acc('c', 'card', 'HDFC Card'), acc('d', 'bank', 'Axis', 'AED')], 'hdfc', 'INR');
    expect(list.map((x) => [x.account.id, x.likely])).toEqual([
      ['b', true],
      ['a', false],
    ]);
    expect(accountsFor('card', [acc('c', 'card', 'HDFC Card')]).map((x) => x.account.id)).toEqual(['c']);
  });

  it('finds one of my invoices by its number', () => {
    const invs = [
      { id: '1', number: 'INV-2026-003' },
      { id: '2', number: 'INV-2026-004' },
    ];
    expect(findInvoice('Invoice  inv-2026-004\nTotal', invs)?.id).toBe('2');
    expect(findInvoice('Invoice 99', invs)).toBeUndefined();
  });
});
