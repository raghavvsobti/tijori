import { describe, expect, it } from 'vitest';
import { money } from '@tijori/core';
import { applyGiveTake, giveTakeNote } from './give-take-link';
import type { Person } from './persisted';

const rahul: Person = { id: 'r', name: 'Rahul', direction: 'give', money: money(10_000, 'AED'), payments: [] };
const mom: Person = { id: 'm', name: 'Mom', direction: 'take', money: money(50_000, 'AED'), payments: [] };
const ids = () => 'new';

describe('Give & take from an entry', () => {
  it('starts a new person: money out is lent, money in is borrowed', () => {
    expect(applyGiveTake([], { name: ' Ali ' }, money(-2_000, 'AED'), ids).person).toMatchObject({ name: 'Ali', direction: 'give', money: money(2_000, 'AED') });
    expect(applyGiveTake([], { name: 'Ali' }, money(2_000, 'AED'), ids).action).toBe('borrowed');
  });

  it('pays down or adds to an existing person', () => {
    expect(applyGiveTake([rahul], { id: 'r' }, money(4_000, 'AED'), ids)).toMatchObject({ action: 'repaid-to-you', person: { payments: [money(4_000, 'AED')] } });
    expect(applyGiveTake([rahul], { id: 'r' }, money(-1_000, 'AED'), ids)).toMatchObject({ action: 'lent', person: { money: money(11_000, 'AED') } });
    expect(applyGiveTake([mom], { id: 'm' }, money(-5_000, 'AED'), ids)).toMatchObject({ action: 'you-repaid', person: { payments: [money(5_000, 'AED')] } });
    expect(applyGiveTake([mom], { id: 'm' }, money(5_000, 'AED'), ids)).toMatchObject({ action: 'borrowed', person: { money: money(55_000, 'AED') } });
  });

  it('starts fresh after a person was settled', () => {
    const done = { ...rahul, payments: [money(10_000, 'AED')] };
    expect(applyGiveTake([done], { id: 'r' }, money(-3_000, 'AED'), ids).person).toMatchObject({ money: money(3_000, 'AED'), payments: [] });
  });

  it('refuses a different currency and writes a plain note', () => {
    expect(() => applyGiveTake([rahul], { id: 'r' }, money(-100, 'INR'), ids)).toThrow(/Rahul is in AED/);
    expect(giveTakeNote('repaid-to-you', 'Rahul')).toBe('Rahul paid back');
  });
});
