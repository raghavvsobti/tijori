import { existsSync, readFileSync } from 'node:fs';
import type { Entry } from '@tijori/core';
import { describe, expect, it } from 'vitest';
import { applyEntryReplacement, parseStatement, planImport, statementDate } from './pot-import';
import { readXls } from './xls';

describe('pot import', () => {
  it('reads dates', () => {
    expect(statementDate('09 Dec 2026')).toBe('2026-12-09');
    expect(statementDate('nope')).toBeNull();
  });

  const rows = parseStatement([
    ['Date', 'Details', 'Description', 'Amount', 'Currency', 'Balance', 'Debit/Credit', 'Status'],
    ['09 Dec 2026', 'Top up', '', 100, 'AED', 100, 'Credit', 'SUCCESS'],
  ]);

  function ledger(initial: readonly Entry[] = []) {
    const entries = new Map(initial.map((entry) => [entry.id, entry]));
    const store = {
      deleteEntry: (id: string) => {
        entries.delete(id);
      },
      saveEntry: (entry: Entry) => {
        entries.set(entry.id, entry);
      },
    };
    function importInto(potId: string) {
      const plan = planImport(rows, [...entries.values()], potId);
      applyEntryReplacement(store, plan.remove, plan.add);
      return plan;
    }
    return { entries, importInto };
  }

  it('preserves both pots when statements overlap and reimporting one keeps both intact', () => {
    const { entries, importInto } = ledger();
    const first = importInto('pot-a').add[0]!;
    const second = importInto('pot-b').add[0]!;

    expect(first.id).not.toBe(second.id);
    expect([...entries.values()]).toEqual([first, second]);

    const reimport = importInto('pot-a');
    expect(reimport.remove).toEqual([first.id]);
    expect(reimport.add).toEqual([first]);
    expect(entries.size).toBe(2);
    expect(entries.get(first.id)).toEqual(first);
    expect(entries.get(second.id)).toEqual(second);
  });

  it('replaces legacy rows in the target pot without removing legacy rows in another pot', () => {
    const target = { ...planImport(rows, [], 'pot-a').add[0]!, id: 'potimp_2026-12-09_1' };
    const other = { ...planImport(rows, [], 'pot-b').add[0]!, id: 'potimp_2026-12-09_2' };
    const { entries, importInto } = ledger([target, other]);

    const plan = importInto('pot-a');
    expect(plan.remove).toEqual([target.id]);
    expect(entries.has(target.id)).toBe(false);
    expect(entries.get(other.id)).toEqual(other);
    expect(entries.get(plan.add[0]!.id)?.accountId).toBe('pot-a');
    expect(entries.size).toBe(2);
  });
});

describe.skipIf(!existsSync('/tmp/fx/liv.xls'))('local Liv statement smoke test', () => {
  it('plans the real Liv statement', () => {
    const rows = parseStatement(readXls(new Uint8Array(readFileSync('/tmp/fx/liv.xls'))));
    expect(rows).toHaveLength(21);
    const old = [{ id: 'op', accountId: 'pot1', kind: 'opening', money: { minor: 30984720, currency: 'AED' }, occurredAt: '2026-12-09T10:00', source: 'manual' }] as never;
    const plan = planImport(rows, old, 'pot1', 'cat-int');
    expect(plan.closingMinor).toBe(30984720);
    expect(plan.statementClosingMinor).toBe(30984720);
    expect(plan.remove).toEqual(['op']);
    expect(plan.add.filter((e) => e.kind === 'income').map((e) => e.money.minor)).toEqual([388, 7404, 24194, 66830, 85453]);
    expect(new Set(plan.add.map((e) => e.id)).size).toBe(plan.add.length);
  });
});
