import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Entry, RawMessage } from '@tijori/core';
import { merchantOf, parseBankStatement, planBankImport, type BankRow, type ParsedStatement } from './bank-import';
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

describe('bank statement duplicate detection', () => {
  const date = '2026-12-09';
  function debit(merchant: string, balanceMinor: number, minor = -1000): BankRow {
    return { date, merchant, narration: merchant, balanceMinor, minor, kind: 'expense' };
  }
  function plan(rows: BankRow[], existing: Entry[] = [], messages: RawMessage[] = []) {
    return planBankImport({ format: 'liv', rows, closingMinor: rows.at(-1)!.balanceMinor }, existing, 'liv', 'AED', messages);
  }
  function sms(merchant?: string, day = date): Entry {
    return { id: 'sms1', accountId: 'liv', kind: 'expense', money: { minor: -1000, currency: 'AED' }, occurredAt: `${day}T18:00`, source: 'sms', ...(merchant ? { merchant } : {}) };
  }
  const imported = (p: ReturnType<typeof plan>) => p.add.filter((e) => e.kind !== 'adjustment');

  it('keeps a different merchant with the same date and amount as an SMS', () => {
    const p = plan([debit('Parking', -2000)], [sms('Cafe')]);
    expect(imported(p).map((e) => e.merchant)).toEqual(['Parking']);
    expect(p.duplicates).toBe(0);
    expect(p.adjustMinor).toBe(0);
  });

  it('keeps an unambiguous SMS match across a posting-day shift', () => {
    const p = plan([debit('  Corner   Cafe ', -1000)], [sms('corner cafe', '2026-12-08')]);
    expect(imported(p)).toHaveLength(0);
    expect(p.duplicates).toBe(1);
    expect(p.adjustMinor).toBe(0);
  });

  it('flags a missing SMS merchant without dropping a distinct payment', () => {
    const p = plan([debit('Parking', -2000)], [sms()]);
    expect(imported(p).map((e) => e.merchant)).toEqual(['Parking']);
    expect(p.duplicates).toBe(0);
    expect(p.adjustMinor).toBe(0);
    expect(p.possibleSmsOverlaps).toBe(1);
  });

  it('matches an explicit AWS alias but not bare Amazon or a substring', () => {
    const aws = plan([debit('AWS India', -1000)], [sms('Amazon Web Services')]);
    expect(aws.duplicates).toBe(1);
    expect(imported(aws)).toHaveLength(0);
    for (const [smsName, statementName] of [['AMAZON', 'AWS India'], ['Marina', 'Dubai Marina Parking']] as const) {
      const weak = plan([debit(statementName, -2000)], [sms(smsName)]);
      expect(weak.duplicates).toBe(0);
      expect(imported(weak)).toHaveLength(1);
      expect(weak.possibleSmsOverlaps).toBe(1);
    }
  });

  it('uses a shared UPI reference when the SMS merchant is missing', () => {
    const row = { ...debit('Parking', -1000), narration: 'UPI/P2M/612345678901/Parking/UPI' };
    const smsEntry = { ...sms(), rawMessageId: 'raw1' };
    const p = plan([row], [smsEntry], [{ id: 'raw1', body: 'Debited AED 10. UPI Ref No: 612345678901.', receivedAt: date, sender: 'Bank' }]);
    expect(p.duplicates).toBe(1);
    expect(imported(p)).toHaveLength(0);
    expect(p.possibleSmsOverlaps).toBe(0);
  });

  it('matches an Axis P2A statement row to an SMS by its UPI reference', () => {
    const st = parseBankStatement({
      text: [
        'Currency : INR',
        'Tran Date,CHQNO,PARTICULARS,DEPOSITS,WITHDRAWALS,BALANCE,SOL',
        '09-12-2026,,UPI/P2A/612345678901/Utility Service/UPI,,10.00,-10.00,001',
      ].join('\n'),
    });
    expect(st.rows).toHaveLength(1);
    const entry: Entry = {
      ...sms(), accountId: 'axis', money: { minor: -1000, currency: 'INR' }, rawMessageId: 'raw1',
    };
    const p = planBankImport(st, [entry], 'axis', 'INR', [
      { id: 'raw1', body: 'Debited INR 10. UPI Ref No: 612345678901.', receivedAt: date, sender: 'Bank' },
    ]);
    expect(p.duplicates).toBe(1);
    expect(p.add).toEqual([]);
    expect(p.adjustMinor).toBe(0);
    expect(p.possibleSmsOverlaps).toBe(0);
  });

  it('matches a merchant-only SMS after a reference resolves the competing row', () => {
    const first = { ...debit('Cafe', -1000), narration: 'UPI/P2M/612345678901/Cafe/UPI' };
    const second = debit('Cafe', -2000);
    const firstSms = { ...sms('Cafe'), rawMessageId: 'raw1' };
    const secondSms = { ...sms('Cafe'), id: 'sms2' };
    const p = plan([first, second], [firstSms, secondSms], [
      { id: 'raw1', body: 'UPI Ref: 612345678901.', receivedAt: date, sender: 'Bank' },
    ]);
    expect(p.duplicates).toBe(2);
    expect(imported(p)).toHaveLength(0);
  });

  it('does not match conflicting references even when the merchant is identical', () => {
    const row = { ...debit('Cafe', -2000), narration: 'UPI/P2M/612345678902/Cafe/UPI' };
    const entry = { ...sms('Cafe'), rawMessageId: 'raw1' };
    const p = plan([row], [entry], [{ id: 'raw1', body: 'Debited AED 10. UPI Ref: 612345678901.', receivedAt: date, sender: 'Bank' }]);
    expect(p.duplicates).toBe(0);
    expect(imported(p)).toHaveLength(1);
    expect(p.possibleSmsOverlaps).toBe(0);
  });

  it('does not treat an unlabeled number in an SMS as a reference', () => {
    const row = { ...debit('Parking', -2000), narration: 'UPI/P2M/612345678901/Parking/UPI' };
    const entry = { ...sms(), rawMessageId: 'raw1' };
    const p = plan([row], [entry], [{ id: 'raw1', body: 'Debited AED 10 on card 612345678901.', receivedAt: date, sender: 'Bank' }]);
    expect(p.duplicates).toBe(0);
    expect(imported(p)).toHaveLength(1);
    expect(p.possibleSmsOverlaps).toBe(1);
  });

  it('does not match an SMS without a merchant, or from another currency or kind', () => {
    for (const entry of [
      sms(),
      { ...sms('Parking'), money: { minor: -1000, currency: 'INR' as const } },
      { ...sms('Parking'), kind: 'transfer' as const },
    ]) {
      const p = plan([debit('Parking', -2000)], [entry]);
      expect(imported(p)).toHaveLength(1);
      expect(p.duplicates).toBe(0);
    }
  });

  it('does not silently discard a statement line when an SMS matches two rows', () => {
    const p = plan([debit('Cafe', -1000), debit('Cafe', -2000)], [sms('Cafe')]);
    expect(imported(p)).toHaveLength(2);
    expect(p.duplicates).toBe(0);
    expect(p.possibleSmsOverlaps).toBe(2);
  });

  it('does not reuse a possible SMS overlap for a new row when the prior row is in the export', () => {
    const first = debit('Cafe', -1000);
    const next = debit('Cafe', -2000);
    const p = plan([first, next], [...plan([first]).add, sms('Cafe')]);
    expect(imported(p)).toHaveLength(1);
    expect(p.duplicates).toBe(1);
    expect(p.possibleSmsOverlaps).toBe(1);
  });

  it('preserves a different row in a second partial export of the same day', () => {
    const first = plan([debit('Cafe', -1000)]);
    const second = plan([debit('Parking', -2500, -1500)], first.add);
    expect(imported(second).map((e) => e.merchant)).toEqual(['Parking']);
    expect(second.duplicates).toBe(0);
    expect(second.adjustMinor).toBe(0);
  });

  it('deduplicates the overlap when a partial export changes row positions', () => {
    const cafe = debit('Cafe', -1000);
    const parking = debit('Parking', -2000);
    const second = plan([cafe, parking], plan([parking]).add);
    expect(imported(second).map((e) => e.merchant)).toEqual(['Cafe']);
    expect(second.duplicates).toBe(1);
  });

  it('keeps distinct same-merchant, same-amount debits and skips them on reimport', () => {
    const rows = [debit('Cafe', -1000), debit('Cafe', -2000)];
    const first = plan(rows);
    expect(new Set(imported(first).map((e) => e.id)).size).toBe(2);
    const repeat = plan(rows, first.add);
    expect(repeat.duplicates).toBe(2);
    expect(imported(repeat)).toHaveLength(0);
  });

  it('recognizes a matching legacy import but not a different row at its old ordinal', () => {
    const cafe = debit('Cafe', -1000);
    const parking = debit('Parking', -2000);
    const legacy = { ...imported(plan([cafe]))[0]!, id: `stm_liv_${date}_1` };
    expect(plan([cafe], [legacy]).duplicates).toBe(1);
    expect(imported(plan([parking], [legacy])).map((e) => e.merchant)).toEqual(['Parking']);
  });
});

describe.skipIf(!have('/tmp/fx/axis.csv'))('Axis CSV', () => {
  let st: ParsedStatement;
  beforeAll(() => {
    st = parseBankStatement({ text: readFileSync('/tmp/fx/axis.csv', 'utf8') });
  });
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
  let st: ParsedStatement;
  beforeAll(() => {
    st = parseBankStatement({ rows: readXls(new Uint8Array(readFileSync('/tmp/fx/liv2.xls'))) });
  });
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
    const sms: Entry = { id: 'sms1', accountId: 'liv', kind: last.kind, merchant: last.merchant, money: { minor: last.minor, currency: 'AED' }, occurredAt: `${last.date}T18:00`, source: 'sms' };
    const p = planBankImport({ ...st, rows: [last] }, [sms], 'liv', 'AED');
    expect(p.duplicates).toBe(1);
    expect(p.add.some((e) => e.id === 'sms1')).toBe(false);
  });
});
