import { addDays, daysBetween, type IsoDate } from '@tijori/core';
import type { Reminder } from './investments';

export const DOCS_KEY = 'docs';

export type DocCategory = 'passport' | 'visa' | 'id' | 'license' | 'contract' | 'certificate' | 'photo' | 'insurance' | 'medical' | 'property' | 'other';

export const DOC_CATEGORIES: { key: DocCategory; label: string }[] = [
  { key: 'passport', label: 'Passport' },
  { key: 'visa', label: 'Visa' },
  { key: 'id', label: 'Emirates ID and IDs' },
  { key: 'license', label: 'Licence' },
  { key: 'contract', label: 'Contract' },
  { key: 'certificate', label: 'Certificate' },
  { key: 'photo', label: 'Passport photo' },
  { key: 'insurance', label: 'Insurance' },
  { key: 'medical', label: 'Medical' },
  { key: 'property', label: 'Property and tenancy' },
  { key: 'other', label: 'Other' },
];
export const categoryLabel = (k: DocCategory): string => DOC_CATEGORIES.find((c) => c.key === k)?.label ?? 'Other';

/** One page or photo of a document. */
export interface DocFile {
  uri: string;
  name: string;
}

export interface DocItem {
  id: string;
  title: string;
  category: DocCategory;
  /** Several pages or photos can belong to one document. */
  files: DocFile[];
  addedAt: string;
  expiresOn?: IsoDate;
  number?: string;
  holder?: string;
  note?: string;
}

export const isPdf = (f: DocFile): boolean => /\.pdf$/i.test(f.name) || /\.pdf$/i.test(f.uri);

export type ExpiryStatus = 'none' | 'expired' | 'soon' | 'ok';
export const SOON_DAYS = 90;

export function expiryOf(d: Pick<DocItem, 'expiresOn'>, today: IsoDate): { status: ExpiryStatus; days: number; label: string } {
  if (!d.expiresOn) return { status: 'none', days: 0, label: '' };
  const days = daysBetween(today, d.expiresOn);
  if (days < 0) return { status: 'expired', days, label: `Expired ${-days} day${days === -1 ? '' : 's'} ago` };
  if (days === 0) return { status: 'soon', days, label: 'Expires today' };
  return { status: days <= SOON_DAYS ? 'soon' : 'ok', days, label: days <= 90 ? `Expires in ${days} day${days === 1 ? '' : 's'}` : `Expires ${d.expiresOn}` };
}

export type DocSort = 'expiry' | 'category' | 'recent';

export function filterDocs(list: readonly DocItem[], query: string, category: DocCategory | 'all'): DocItem[] {
  const q = query.trim().toLowerCase();
  return list.filter((d) => (category === 'all' || d.category === category) && (!q || [d.title, d.number, d.holder, d.note, categoryLabel(d.category)].some((s) => (s ?? '').toLowerCase().includes(q))));
}

/** Expiry puts the nearest date first, with no-expiry documents last. */
export function sortDocs(list: readonly DocItem[], by: DocSort): DocItem[] {
  const out = [...list];
  if (by === 'recent') return out.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  if (by === 'category') return out.sort((a, b) => DOC_CATEGORIES.findIndex((c) => c.key === a.category) - DOC_CATEGORIES.findIndex((c) => c.key === b.category) || a.title.localeCompare(b.title));
  return out.sort((a, b) => (a.expiresOn ?? '9999-12-31').localeCompare(b.expiresOn ?? '9999-12-31') || a.title.localeCompare(b.title));
}

const REMIND = [30, 7] as const;
const shortDate = (d: IsoDate) => d;

/** A nudge 30 and 7 days before a document expires, and on the day. */
export function docReminders(docs: readonly DocItem[], now: string): Reminder[] {
  const cutoff = now.length === 10 ? `${now}T00:00` : now;
  const out: Reminder[] = [];
  for (const d of docs) {
    if (!d.expiresOn) continue;
    for (const n of REMIND) out.push({ id: `doc-${d.id}-${n}`, at: `${addDays(d.expiresOn, -n)}T09:00`, title: `${d.title} expires in ${n} days`, text: `It expires on ${shortDate(d.expiresOn)}. Renew it in time.` });
    out.push({ id: `doc-${d.id}-day`, at: `${d.expiresOn}T09:00`, title: `${d.title} expires today`, text: 'Renew it now.' });
  }
  return out.filter((r) => r.at > cutoff).sort((a, b) => a.at.localeCompare(b.at));
}
