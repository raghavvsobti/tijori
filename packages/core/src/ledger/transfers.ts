import type { Category, Entry, EntryKind } from './types';

/** The built-in category for money moved between the user's own accounts. Never counts as spending or earning. */
export const TRANSFER_CATEGORY_ID = 'own-transfer';
/** The built-in category for money put into a fixed or recurring deposit. Counts as invested, not spent. */
export const DEPOSIT_CATEGORY_ID = 'deposit';
/** The built-in category for money lent to or borrowed from a person. Kept in Give & take, never spending or earning. */
export const GIVE_TAKE_CATEGORY_ID = 'give-take';

/** Both legs of one own-account transfer arrive within this many minutes: the capture pipeline pairs them on its own. */
export const AUTO_PAIR_MINUTES = 30;
/** How far apart two legs may be when the user marks a transfer, or when old entries are searched for pairs. */
export const PAIR_MINUTES = 3 * 24 * 60;

/** A user category named like a transfer ("Internal Transfer", "Self transfer"). */
export const looksLikeTransfer = (name: string): boolean => /\btransfers?\b/i.test(name);

/** The entry kind a category gives an entry: transfer and deposit categories keep it out of spending and earning. */
export function entryKindFor(category: Pick<Category, 'kind'> | undefined, minor: number): EntryKind {
  if (category?.kind === 'transfer') return 'transfer';
  if (category?.kind === 'investment') return 'investment';
  return minor < 0 ? 'expense' : 'income';
}

/** The category transfers are filed under: the built-in one, else any transfer-kind category. */
export const transferCategory = (categories: readonly Category[]): Category | undefined => categories.find((c) => c.id === TRANSFER_CATEGORY_ID) ?? categories.find((c) => c.kind === 'transfer' && c.id !== GIVE_TAKE_CATEGORY_ID);

const minutes = (at: string): number => Date.parse(`${at.length === 16 ? `${at}:00` : at}Z`) / 60000;
export const minutesApart = (a: string, b: string): number => Math.abs(minutes(a) - minutes(b));

/** An entry that can still be one leg of a transfer: moves money, not yet linked to another leg. */
const pairable = (e: Pick<Entry, 'kind' | 'transferId'>): boolean => !e.transferId && (e.kind === 'expense' || e.kind === 'income' || e.kind === 'transfer');

interface Leg {
  accountId: string;
  money: Entry['money'];
  occurredAt: string;
}

/** The other leg of `leg`: another account, same currency, the opposite amount, closest in time within `withinMinutes`. */
export function findPartner<T extends Leg>(leg: Leg, others: readonly T[], withinMinutes = PAIR_MINUTES): T | undefined {
  let best: T | undefined;
  let gap = Infinity;
  for (const o of others) {
    if (o.accountId === leg.accountId || o.money.currency !== leg.money.currency || o.money.minor !== -leg.money.minor || o.money.minor === 0) continue;
    const d = minutesApart(o.occurredAt, leg.occurredAt);
    if (d <= withinMinutes && d < gap) {
      best = o;
      gap = d;
    }
  }
  return best;
}

/** The other leg of an entry the user marks as a transfer, among saved entries. */
export const transferPartner = (entry: Entry, entries: readonly Entry[], withinMinutes = PAIR_MINUTES): Entry | undefined =>
  findPartner(
    entry,
    entries.filter((e) => e.id !== entry.id && pairable(e)),
    withinMinutes,
  );

/** Both legs rewritten as one linked transfer under `transferId`, filed under the transfer category if there is one. */
export function asTransfer(entry: Entry, partner: Entry | undefined, transferId: string, categoryId?: string): Entry[] {
  const leg = (e: Entry): Entry => {
    const out: Entry = { ...e, kind: 'transfer' };
    if (categoryId) out.categoryId = categoryId;
    if (partner) out.transferId = transferId;
    return out;
  };
  return partner ? [leg(entry), leg(partner)] : [leg(entry)];
}

export interface TransferFix {
  /** A money-out entry and its money-in twin on another account. */
  pairs: [Entry, Entry][];
  /** Entries filed under a transfer category that still count as spending or earning, with no twin found. */
  singles: Entry[];
}

/**
 * Old entries that inflate spending and earning: debits with a matching credit on another own account,
 * and entries filed under a transfer category whose kind never changed.
 */
export function findTransferFixes(entries: readonly Entry[], categories: readonly Category[], withinMinutes = PAIR_MINUTES): TransferFix {
  const transferCats = new Set(categories.filter((c) => c.kind === 'transfer').map((c) => c.id));
  const free = entries.filter(pairable).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const used = new Set<string>();
  const pairs: [Entry, Entry][] = [];
  for (const out of free) {
    if (out.money.minor >= 0 || used.has(out.id)) continue;
    const twin = findPartner(
      out,
      free.filter((e) => e.money.minor > 0 && !used.has(e.id)),
      withinMinutes,
    );
    if (!twin) continue;
    // Two legs already filed as transfers but unlinked are left alone unless one still counts.
    if (out.kind === 'transfer' && twin.kind === 'transfer') continue;
    // A plain spend and a plain income only pair when one side says transfer, or both arrived close together.
    const tagged = [out, twin].some((e) => e.kind === 'transfer' || (e.categoryId && transferCats.has(e.categoryId)));
    if (!tagged && minutesApart(out.occurredAt, twin.occurredAt) > 24 * 60) continue;
    used.add(out.id);
    used.add(twin.id);
    pairs.push([out, twin]);
  }
  const singles = entries.filter((e) => !used.has(e.id) && e.kind !== 'transfer' && !!e.categoryId && transferCats.has(e.categoryId));
  return { pairs, singles };
}
