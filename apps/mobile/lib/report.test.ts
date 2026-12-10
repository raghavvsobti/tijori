import { describe, expect, it } from 'vitest';
import { money, type Account, type Category, type Entry } from '@tijori/core';
import { buildReport, maskNumber, presetFilters, rangeFor, reportCsv, reportText, transferText, type ReportInput } from './report';
import { reportHtml } from './report-html';

const acc: Account = { id: 'a1', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'ADCB', last4: '1234', smsSenders: [] };
const card: Account = { id: 'c1', profileId: 'me', currency: 'AED', kind: 'card', institution: 'ENBD', last4: '9999', smsSenders: [] };
const cats: Category[] = [
  { id: 'food', name: 'Food', kind: 'expense' },
  { id: 'sal', name: 'Salary', kind: 'income' },
];
const e = (id: string, at: string, minor: number, kind: Entry['kind'], categoryId?: string, accountId = 'a1'): Entry => ({
  id,
  accountId,
  kind,
  money: money(minor, 'AED'),
  occurredAt: at,
  source: 'manual',
  ...(categoryId ? { categoryId } : {}),
  merchant: id,
});
const today = '2026-12-08';

function input(over: Partial<ReportInput> = {}): ReportInput {
  return {
    name: 'Raghav',
    now: '2026-12-08T10:00',
    today,
    filters: { ...presetFilters('me', today, '2026-01-01'), from: '2026-11-01', to: today },
    accounts: [acc, card],
    balances: { a1: 500000, c1: -20000 },
    entries: [e('s1', '2026-11-30T09:00', 1000000, 'income', 'sal'), e('f1', '2026-12-02T09:00', -30000, 'expense', 'food'), e('f2', '2026-12-03T09:00', -10000, 'expense', 'food'), e('old', '2026-01-03T09:00', -99900, 'expense', 'food')],
    categories: cats,
    budgets: [{ categoryId: 'food', currency: 'AED', limitMinor: 100000 }],
    cardSettings: { c1: { limitMinor: 1000000 } },
    bankDetails: { a1: { holder: 'Raghav Sobti', number: '1234567890123', iban: 'AE070331234567890123456', swift: 'ADCBAEAA' } },
    deposits: [],
    sips: [],
    stocks: [],
    properties: [],
    assets: [],
    loans: [],
    netWorth: [],
    ...over,
  };
}

describe('report', () => {
  it('sums earned, spent and saved inside the dates only', () => {
    const r = buildReport(input());
    const k = r.blocks.find((b) => b.type === 'kpis')!;
    expect(k.type === 'kpis' && k.items.map((i) => i.value)).toEqual(expect.arrayContaining(['AED 10,000.00', 'AED 400.00', 'AED 9,600.00']));
  });
  it('groups spending by category and respects the category filter', () => {
    const r = buildReport(input());
    const d = r.blocks.find((b) => b.id === 'spending')!;
    expect(d.type === 'donut' && d.items).toEqual([{ label: 'Food', minor: 40000, display: 'AED 400.00', pct: 100 }]);
    const none = buildReport(input({ filters: { ...input().filters, categoryIds: ['sal'] } }));
    expect(none.blocks.find((b) => b.id === 'spending')).toBeUndefined();
  });
  it('budget shows spent against the limit', () => {
    const t = buildReport(input()).blocks.find((b) => b.id === 'budgets')!;
    expect(t.type === 'table' && t.rows[0]).toEqual(['Food', 'AED 1,000.00', 'AED 400.00', '40%']);
  });
  it('leaves out sections that are off', () => {
    const r = buildReport(input({ filters: { ...input().filters, sections: ['summary'] } }));
    expect(r.blocks.every((b) => b.id === 'summary')).toBe(true);
  });
  it('masks account numbers when hidden and shows them when not', () => {
    expect(maskNumber('1234567890')).toBe('••7890');
    expect(transferText(acc, { number: '1234567890', ifsc: 'HDFC0001' }, true)).toContain('••7890');
    const shown = transferText(acc, { number: '1234567890', ifsc: 'HDFC0001' }, false);
    expect(shown).toContain('1234567890');
    expect(shown).toContain('IFSC: HDFC0001');
    const r = buildReport(input({ filters: { ...input().filters, hideNumbers: true } }));
    expect(reportText(r)).not.toContain('1234567890123');
    expect(reportHtml(r)).not.toContain('AE070331234567890123456');
  });
  it('lists the card with owed, limit and available', () => {
    const t = buildReport(input()).blocks.find((b) => b.id === 'cards')!;
    expect(t.type === 'table' && t.rows[0]).toEqual(expect.arrayContaining(['AED 200.00', 'AED 10,000.00', 'AED 9,800.00']));
  });
  it('sorts transactions by amount or date', () => {
    const f = { ...input().filters, sections: ['transactions' as const] };
    const byAmt = buildReport(input({ filters: { ...f, sort: 'amount' } })).blocks[0]!;
    expect(byAmt.type === 'table' && byAmt.rows[0]![3]).toBe('s1');
    const byDate = buildReport(input({ filters: { ...f, sort: 'date' } })).blocks[0]!;
    expect(byDate.type === 'table' && byDate.rows[0]![3]).toBe('f2');
  });
  it('makes html, text and csv with the same numbers and no secrets', () => {
    const r = buildReport(input());
    const html = reportHtml(r);
    expect(html).toContain('<svg');
    expect(html).toContain('Copy details');
    expect(reportText(r)).toContain('## Summary (AED)');
    expect(reportCsv(r)).toContain('Food');
    expect(html + reportText(r) + reportCsv(r)).not.toMatch(/brokerKeys|apiSecret/i);
  });
  it('lists the places that took the most, and draws budgets as bars', () => {
    const r = buildReport(input());
    const top = r.blocks.find((b) => b.type === 'table' && b.title.startsWith('Top places'))!;
    expect(top.type === 'table' && top.rows).toEqual([
      ['F1', '1', 'AED 300.00', '75%'],
      ['F2', '1', 'AED 100.00', '25%'],
    ]);
    const html = reportHtml(r);
    expect(html).toContain('class="bud"');
    expect(html).toContain('40% used');
    expect(html).toContain('1 November 2026 to 8 December 2026');
  });
  it('escapes html in names', () => {
    const r = buildReport(input({ name: '<b>x</b>' }));
    expect(reportHtml(r)).not.toContain('<b>x</b>');
  });
  it('ranges: last month and financial year', () => {
    expect(rangeFor('last', today, '2026-01-01')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(rangeFor('fy', today, '2026-01-01').from).toBe('2026-04-01');
    expect(rangeFor('all', today, '2026-01-01').from).toBe('2026-01-01');
  });
});
