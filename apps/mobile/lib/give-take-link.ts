import { outstanding, type Money } from '@tijori/core';
import type { Person } from './persisted';

/** Who an entry is with: someone already in Give & take, or a new name. */
export type PersonPick = { id: string } | { name: string };

/** What happened to the person's balance, in plain words. */
export type GiveTakeAction = 'lent' | 'borrowed' | 'repaid-to-you' | 'you-repaid';

/**
 * Applies money that moved with a person to Give & take. `signed` is the entry's money: negative when it left your account.
 * Money out to someone who owes you, or to someone new, is more lent. Money out to someone you owe is you paying back.
 * Money in from someone who owes you is them paying back. Money in from someone you owe, or someone new, is more borrowed.
 */
export function applyGiveTake(people: readonly Person[], pick: PersonPick, signed: Money, newId: () => string): { people: Person[]; person: Person; action: GiveTakeAction } {
  const amount: Money = { ...signed, minor: Math.abs(signed.minor) };
  const out = signed.minor < 0;
  const found = 'id' in pick ? people.find((x) => x.id === pick.id) : undefined;
  if (!found) {
    const name = 'name' in pick ? pick.name.trim() : 'Someone';
    const person: Person = { id: newId(), name, direction: out ? 'give' : 'take', money: amount, payments: [] };
    return { people: [...people, person], person, action: out ? 'lent' : 'borrowed' };
  }
  if (found.money.currency !== amount.currency) throw new Error(`${found.name} is in ${found.money.currency}. This money is in ${amount.currency}.`);
  // Moving the same way as the debt adds to it; the other way pays it down.
  const adds = (found.direction === 'give') === out;
  // A fully settled person starts fresh, so old payments do not hide the new amount.
  const settled = outstanding(found).minor <= 0;
  const person: Person = adds ? (settled ? { ...found, money: amount, payments: [] } : { ...found, money: { ...found.money, minor: found.money.minor + amount.minor } }) : { ...found, payments: [...found.payments, amount] };
  const action: GiveTakeAction = adds ? (out ? 'lent' : 'borrowed') : out ? 'you-repaid' : 'repaid-to-you';
  return { people: people.map((x) => (x.id === found.id ? person : x)), person, action };
}

/** A short line for the entry's note, like "Lent to Rahul". */
export const giveTakeNote = (action: GiveTakeAction, name: string): string => ({ lent: `Lent to ${name}`, borrowed: `Borrowed from ${name}`, 'repaid-to-you': `${name} paid back`, 'you-repaid': `Paid back ${name}` })[action];
