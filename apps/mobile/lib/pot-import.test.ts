import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseStatement, planImport, statementDate } from './pot-import';
import { readXls } from './xls';

import { existsSync } from 'node:fs';
describe.skipIf(!existsSync('/tmp/fx/liv.xls'))('pot import', () => {
  it('reads dates', () => {
    expect(statementDate('09 Dec 2026')).toBe('2026-12-09');
    expect(statementDate('nope')).toBeNull();
  });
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
