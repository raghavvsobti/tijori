import { describe, expect, it } from 'vitest';
import { addSaved, fyFilters, fyList, presetFilters, type SavedReport } from './report';
import { reportHtml } from './report-html';
import { importReport, parseCsv, readDate, readNumber } from './report-import';

const base = { currency: 'AED' as const, now: '2026-12-11T10:00', name: 'Raghav' };

describe('importing a file', () => {
  it('reads dates and amounts the way banks write them', () => {
    expect(readDate('05/11/2026')).toBe('2026-11-05');
    expect(readDate('5-Nov-26')).toBe('2026-11-05');
    expect(readDate('05 November 2026')).toBe('2026-11-05');
    expect(readDate('2026-11-05T10:00')).toBe('2026-11-05');
    expect(readDate('Total')).toBeUndefined();
    expect(readNumber('1,234.50 Dr')).toBe(-1234.5);
    expect(readNumber('(120.00)')).toBe(-120);
    expect(readNumber('AED 45.00')).toBe(45);
    expect(readNumber('-45')).toBe(-45);
    expect(readNumber('NOON')).toBeUndefined();
  });

  it('keeps commas inside quotes and reads semicolon files', () => {
    expect(parseCsv('a,"b, c",d\n1,"say ""hi""",3')).toEqual([
      ['a', 'b, c', 'd'],
      ['1', 'say "hi"', '3'],
    ]);
    expect(parseCsv('a;b\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('turns a bank CSV with debit and credit columns into a summary, a month chart and the table', () => {
    const csv = [
      'Date,Narration,Withdrawal,Deposit,Balance',
      '01/10/2026,SALARY ACME,,"18,000.00","20,000.00"',
      '03/10/2026,CARREFOUR,420.50,,"19,579.50"',
      '05/11/2026,ENOC,180.00,,"19,399.50"',
      '09/11/2026,CARREFOUR,300.00,,"19,099.50"',
    ].join('\n');
    const out = importReport({ ...base, fileName: 'ENBD Oct-Nov.csv', text: csv });
    expect(out.entries).toBe(4);
    const k = out.data.blocks[0]!;
    expect(k.type === 'kpis' && k.items.map((i) => i.value)).toEqual(['AED 18,000.00', 'AED 900.50', 'AED 17,099.50', '4']);
    const t = out.data.blocks.find((b) => b.type === 'trend')!;
    expect(t.type === 'trend' && t.points).toEqual([
      { label: 'Oct 26', inMinor: 1800000, outMinor: 42050 },
      { label: 'Nov 26', inMinor: 0, outMinor: 48000 },
    ]);
    expect(out.data.filters).toMatchObject({ from: '2026-10-01', to: '2026-11-09' });
    const html = reportHtml(out.data);
    expect(html).toContain('ENBD Oct-Nov');
    expect(html).toContain('CARREFOUR');
  });

  it('reads a signed amount column, a kind column, and several titled tables', () => {
    const csv = ['All transactions', 'Date,Kind,Merchant,Amount', '2026-12-01,expense,LULU,-50.00', '2026-12-02,income,ACME,900.00', '', 'Budgets (AED)', 'Category,Limit', 'Food,1000'].join('\n');
    const out = importReport({ ...base, fileName: 'old.csv', text: csv });
    expect(out.tables).toBe(2);
    expect(out.entries).toBe(2);
    expect(out.data.blocks.filter((b) => b.type === 'table').map((b) => b.title)).toEqual(['All transactions', 'Budgets (AED)']);
    const dr = importReport({ ...base, fileName: 'x.csv', text: 'Date,Type,Details,Amount\n01/12/2026,DR,RENT,5000\n02/12/2026,CR,PAY,9000' });
    const k = dr.data.blocks[0]!;
    expect(k.type === 'kpis' && k.items[1]!.value).toBe('AED 5,000.00');
  });

  it('reads plain text lines from a PDF, and says so when nothing is there', () => {
    const text = 'Statement of account\n01/12/2026 CARREFOUR MALL 120.50 Dr 900.00\n02/12/2026 SALARY 5,000.00 Cr 5,900.00\nPage 1 of 1';
    const out = importReport({ ...base, fileName: 's.pdf', text });
    expect(out.entries).toBe(2);
    expect(importReport({ ...base, fileName: 'n.txt', text: 'hello there' }).tables).toBe(0);
  });
});

describe('kept reports', () => {
  const rec = (id: string, over: Partial<SavedReport> = {}): SavedReport => ({ id, createdAt: '2026-12-11T10:00', preset: 'me', label: id, filters: presetFilters('me', '2026-12-11', '2026-01-01'), sections: 1, ...over });

  it('lists financial years back to the first entry', () => {
    expect(fyList('2024-06-01', '2026-12-11')).toEqual(['2026-27', '2025-26', '2024-25']);
    expect(fyList('2026-12-01', '2026-12-11')).toEqual(['2026-27']);
    expect(fyFilters('2025-26', '2026-12-11', '2024-06-01')).toMatchObject({ from: '2025-04-01', to: '2026-03-31' });
    expect(fyFilters('2026-27', '2026-12-11', '2024-06-01').to).toBe('2026-12-11');
  });

  it('keeps one report per year, and never drops kept ones for ordinary ones', () => {
    const fy = rec('fy1', { kind: 'fy', fy: '2025-26' });
    const imp = rec('imp', { kind: 'import' });
    let list = [fy, imp];
    for (let i = 0; i < 35; i++) list = addSaved(list, rec(`r${i}`));
    expect(list.filter((r) => !r.kind)).toHaveLength(30);
    expect(list.map((r) => r.id)).toEqual(expect.arrayContaining(['fy1', 'imp']));
    const again = addSaved(list, rec('fy2', { kind: 'fy', fy: '2025-26' }));
    expect(again.filter((r) => r.kind === 'fy').map((r) => r.id)).toEqual(['fy2']);
  });
});
