import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { merchantOf, parseBankStatement, planBankImport } from './bank-import';
import { readXls } from './xls';

const have = (f: string) => existsSync(f);
const sum = (es: Entry[]) => es.reduce((s, e) => s + e.money.minor, 0);

describe('merchantOf', () => {
  it('pulls the name out of UPI, POS and ACH lines', () => {
    expect(merchantOf('UPI/P2M/609263757476/AWS India            /UPI/Amazon RBL')).toBe('AWS India');
    expect(merchantOf('POS/SANDEEP CHAUHAN/Kangra/050526/13:10/612513681104')).toBe('SANDEEP CHAUHAN');
    expect(merchantOf('ACH-DR-ZERODHA BROKING LTD-EW7CYAI6RVFCW9-UTIB703')).toBe('ZERODHA BROKING LTD');
    expect(merchantOf('Int on SB AC [3621.00] Tax[1130.00]')).toBe('Interest');
  });
});

describe.skipIf(!have('/tmp/fx/axis.csv'))('Axis CSV', () => {
  const st = parseBankStatement({ text: readFileSync('/tmp/fx/axis.csv', 'utf8') });
  it('reads every row and ends on the closing balance', () => {
    expect(st.format).toBe('axis');
    expect(st.rows.length).toBeGreaterThan(300);
    expect(st.closingMinor).toBe(16993373);
  });
  it('every row moves the balance by its amount', () => {
    for (let i = 1; i < st.rows.length; i++) expect(st.rows[i]!.balanceMinor - st.rows[i - 1]!.balanceMinor).toBe(st.rows[i]!.minor);
  });
  it('plans a balance that matches, and a second import adds nothing', () => {
    const p = planBankImport(st, [], 'axis', 'INR');
    expect(sum(p.add)).toBe(16993373);
    const again = planBankImport(st, p.add, 'axis', 'INR');
    expect(again.add.filter((e) => e.kind !== 'adjustment')).toHaveLength(0);
    expect(again.adjustMinor).toBe(p.adjustMinor);
    expect(again.remove).toEqual(['stm_adj_axis']);
  });
  it('sorts brokers as investments', () => {
    expect(st.rows.filter((r) => r.kind === 'investment').length).toBeGreaterThan(30);
  });
});

describe.skipIf(!have('/tmp/fx/second.xls'))('HDFC xls', () => {
  it('matches the statement summary', () => {
    const st = parseBankStatement({ rows: readXls(new Uint8Array(readFileSync('/tmp/fx/second.xls'))) });
    expect(st.format).toBe('hdfc');
    expect(st.rows).toHaveLength(8);
    expect(st.closingMinor).toBe(21261302);
    expect(sum(planBankImport(st, [], 'hdfc', 'INR').add)).toBe(21261302);
  });
});

describe.skipIf(!have('/tmp/fx/liv2.xls'))('Liv main account', () => {
  const st = parseBankStatement({ rows: readXls(new Uint8Array(readFileSync('/tmp/fx/liv2.xls'))) });
  it('reads the rows and the closing balance', () => {
    expect(st.format).toBe('liv');
    expect(st.rows).toHaveLength(230);
    expect(st.closingMinor).toBe(25114);
  });
  it('treats moves to savings as transfers, not spending', () => {
    const t = st.rows.filter((r) => r.kind === 'transfer');
    expect(t.length).toBeGreaterThan(90);
    expect(st.rows.find((r) => r.merchant === 'Salary')?.kind).toBe('income');
  });
  it('keeps an SMS entry instead of adding it twice', () => {
    const last = st.rows[st.rows.length - 1]!;
    const sms: Entry = { id: 'sms1', accountId: 'liv', kind: 'expense', money: { minor: last.minor, currency: 'AED' }, occurredAt: `${last.date}T18:00`, source: 'sms' };
    const p = planBankImport(st, [sms], 'liv', 'AED');
    expect(p.duplicates).toBe(1);
    expect(p.add.some((e) => e.id === 'sms1')).toBe(false);
  });
});
