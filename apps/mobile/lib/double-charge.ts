import { isSpending, type Entry } from '@tijori/core';

/** Minutes between two identical payments that still look like one swipe charged twice. */
export const TWIN_MINUTES = 15;
export const TWINS_OK_KEY = 'twinsOk';

const minutes = (at: string): number => Date.parse(`${at}:00Z`) / 60_000;
const same = (a: Entry, b: Entry): boolean =>
  a.id !== b.id && a.accountId === b.accountId && a.money.minor === b.money.minor && a.money.currency === b.money.currency && !!a.merchant && a.merchant.trim().toUpperCase() === b.merchant?.trim().toUpperCase();

/** The earlier or later payment that looks like the same charge taken twice: same shop, amount and account, minutes apart. */
export function twinOf(entry: Entry, entries: readonly Entry[]): Entry | undefined {
  // A bank cannot charge twice for something the person typed in, such as a duplicated entry.
  if (!isSpending(entry) || entry.source === 'manual') return undefined;
  const t = minutes(entry.occurredAt);
  return entries.find((o) => isSpending(o) && o.source !== 'manual' && same(entry, o) && Math.abs(minutes(o.occurredAt) - t) <= TWIN_MINUTES);
}

/** Every pair since `fromDay` that looks charged twice and was not marked fine. Newest first, the later payment of each pair. */
export function doubleCharges(entries: readonly Entry[], fromDay: string, ok: readonly string[] = []): { entry: Entry; twin: Entry }[] {
  const recent = entries.filter((e) => isSpending(e) && e.occurredAt.slice(0, 10) >= fromDay).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id));
  const seen = new Set<string>();
  const out: { entry: Entry; twin: Entry }[] = [];
  for (const e of recent) {
    if (seen.has(e.id)) continue;
    const twin = twinOf(e, recent);
    if (!twin || seen.has(twin.id)) continue;
    seen.add(e.id).add(twin.id);
    if (!ok.includes(e.id) && !ok.includes(twin.id)) out.push({ entry: twin, twin: e });
  }
  return out.reverse();
}
