import { describe, expect, it } from 'vitest';
import { balanceOf, money, suggestCategory } from '@tijori/core';
import { SEEDS } from './seeds';

describe('baseline seed', () => {
  it('leaves the ENBD account at exactly the balance the next SMS reports before it arrives', () => {
    const { entries } = SEEDS.baseline!;
    expect(balanceOf('enbd', 'AED', entries, '2026-11-27T14:00')).toEqual(money(936_000, 'AED'));
  });

  it('gives a fresh ENOC purchase a Fuel suggestion from the prior categorized purchase, not an auto-save rule', () => {
    const { entries, rules } = SEEDS.baseline!;
    const suggestion = suggestCategory({ accountId: 'enbd', merchant: 'ENOC 1042' }, rules, entries);
    expect(suggestion).toEqual({ categoryId: 'fuel', reason: 'history' });
  });
});

describe('carrefour-saved seed', () => {
  it('has one already-categorized Carrefour entry to delete and undo', () => {
    const { entries } = SEEDS['carrefour-saved']!;
    const carrefour = entries.find((e) => e.merchant === 'Carrefour');
    expect(carrefour).toMatchObject({ categoryId: 'groceries', money: money(-14_230, 'AED') });
  });
});
