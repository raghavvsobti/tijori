import { useCallback, useEffect, useState } from 'react';
import type { CurrencyCode, IsoDate, Money } from '@tijori/core';
import type { Settings } from '@tijori/capture';

/** Small lists the ledger tables don't model yet (budgets, IOUs, audit history), kept as JSON in
 *  the persisted settings table. Every hook on the same key stays in sync. */
const listeners = new Map<string, Set<() => void>>();

export function readJson<T>(settings: Settings, key: string, fallback: T): T {
  try {
    const raw = settings.get(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson<T>(settings: Settings, key: string, value: T): void {
  settings.set(key, JSON.stringify(value));
  listeners.get(key)?.forEach((l) => l());
}

export function usePersisted<T>(settings: Settings, key: string, fallback: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => readJson(settings, key, fallback));
  useEffect(() => {
    const l = () => setValue(readJson(settings, key, fallback));
    const set = listeners.get(key) ?? new Set();
    set.add(l);
    listeners.set(key, set);
    return () => void set.delete(l);
    // fallback is a literal at each call site; re-subscribing on it would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, key]);
  const save = useCallback((next: T) => writeJson(settings, key, next), [settings, key]);
  return [value, save];
}

export interface Budget {
  categoryId: string;
  currency: CurrencyCode;
  limitMinor: number;
}

export interface Person {
  id: string;
  name: string;
  /** give: you lent, they pay you back. take: you borrowed, you pay them. */
  direction: 'give' | 'take';
  money: Money;
  payments: Money[];
  dueOn?: IsoDate;
  note?: string;
}

export interface AuditRecord {
  at: string;
  account: string;
  matchedPct: number;
  lines: number;
}

export const BUDGETS_KEY = 'budgets';
export const PEOPLE_KEY = 'giveTake';
export const AUDITS_KEY = 'audits';
