import type { CurrencyCode } from '@tijori/core';
import { MARKET_CURRENCY, sipValue, stockValue, type HoldingSource, type Sip, type Stock } from './investments';

/** One line of a Groww-style holdings list, for a share or a fund. Money in minor units. */
export interface HoldingRow {
  id: string;
  kind: 'stock' | 'fund';
  name: string;
  /** Ticker for shares, platform or ISIN for funds. */
  code: string;
  source: HoldingSource;
  currency: CurrencyCode;
  units: number;
  /** Average buy price and latest price per unit. */
  avgMinor: number;
  ltpMinor: number;
  current: number;
  invested: number;
  returns: number;
  returnsPct: number;
  /** Today's change in value, when the previous close or NAV is known. */
  day: number | null;
  dayPct: number | null;
  /** Rows folded into this one (the same scheme in a folio and in demat). Absent for a single holding. */
  ids?: string[];
  /** Short tags for the row: SIP, External, Zerodha... */
  tags?: string[];
}

const pct = (part: number, of: number) => (of ? (part / of) * 100 : 0);

export function stockRow(s: Stock): HoldingRow {
  const v = stockValue(s);
  const prev = s.prevCloseMinor;
  const day = prev ? Math.round((s.priceMinor - prev) * s.units) : null;
  return {
    id: s.id,
    kind: 'stock',
    name: s.name ?? s.symbol.replace(/\.(NS|BO|AE)$/i, ''),
    code: s.symbol.replace(/\.(NS|BO|AE)$/i, ''),
    source: s.source ?? 'manual',
    currency: MARKET_CURRENCY[s.market],
    units: s.units,
    avgMinor: s.units ? Math.round(s.investedMinor / s.units) : 0,
    ltpMinor: s.priceMinor,
    current: v.value.minor,
    invested: s.investedMinor,
    returns: v.gain.minor,
    returnsPct: v.gainPct,
    day,
    dayPct: prev ? pct(s.priceMinor - prev, prev) : null,
  };
}

export function fundRow(f: Sip): HoldingRow {
  const v = sipValue(f);
  const navMinor = f.nav ? Math.round(f.nav * 100) : 0;
  const day = f.nav && f.prevNav && f.units ? Math.round((f.nav - f.prevNav) * f.units * 100) : null;
  return {
    id: f.id,
    kind: 'fund',
    name: f.name,
    code: f.platform ?? f.isin ?? '',
    source: f.source ?? 'manual',
    currency: f.currency,
    units: f.units ?? 0,
    avgMinor: f.units ? Math.round(f.investedMinor / f.units) : 0,
    ltpMinor: navMinor,
    current: v.value,
    invested: f.investedMinor,
    returns: v.gain,
    returnsPct: v.gainPct,
    day,
    dayPct: f.nav && f.prevNav ? pct(f.nav - f.prevNav, f.prevNav) : null,
  };
}

export interface Summary {
  current: number;
  invested: number;
  returns: number;
  returnsPct: number;
  day: number;
  dayPct: number;
}

export function summarize(rows: readonly HoldingRow[]): Summary {
  const current = rows.reduce((s, r) => s + r.current, 0);
  const invested = rows.reduce((s, r) => s + r.invested, 0);
  const day = rows.reduce((s, r) => s + (r.day ?? 0), 0);
  return { current, invested, returns: current - invested, returnsPct: pct(current - invested, invested), day, dayPct: pct(day, current - day) };
}

export type SortKey = 'current' | 'returns' | 'returnsPct' | 'day' | 'dayPct' | 'invested' | 'name';
export type RowFilter = 'all' | 'gainers' | 'losers' | HoldingSource;

export const SORT_LABEL: Record<SortKey, string> = {
  current: 'Current value',
  returns: 'Returns',
  returnsPct: 'Returns %',
  day: '1D returns',
  dayPct: '1D returns %',
  invested: 'Invested',
  name: 'Name',
};

/** Rows that pass the filter, sorted. Numbers sort biggest first; name A to Z. Reverse flips it. */
export function viewRows(rows: readonly HoldingRow[], filter: RowFilter, sort: SortKey, reverse = false): HoldingRow[] {
  const kept = rows.filter((r) => (filter === 'all' ? true : filter === 'gainers' ? r.returns > 0 : filter === 'losers' ? r.returns < 0 : r.source === filter));
  const val = (r: HoldingRow): number => (sort === 'name' ? 0 : (r[sort] ?? -Infinity));
  const out = [...kept].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : val(b) - val(a) || a.name.localeCompare(b.name)));
  return reverse ? out.reverse() : out;
}

/** Return from the first to the last point of a price series, in %. */
export function seriesChange(values: readonly number[]): number | null {
  if (values.length < 2 || !values[0]) return null;
  return ((values[values.length - 1]! - values[0]) / values[0]) * 100;
}

const nicer = (a: string, b: string) => (a === a.toUpperCase() && b !== b.toUpperCase() ? b : a);

/** Folds rows that are the same scheme or share (one in a folio, one in demat, or from two
 *  sources) into one line, the way a broker app shows them. `keyOf` decides what counts as the same. */
export function foldRows(rows: readonly HoldingRow[], keyOf: (r: HoldingRow) => string): HoldingRow[] {
  const out = new Map<string, HoldingRow>();
  for (const r of rows) {
    const k = keyOf(r);
    const prev = out.get(k);
    if (!prev) {
      out.set(k, { ...r, ids: [r.id], tags: [...(r.tags ?? [])] });
      continue;
    }
    const units = prev.units + r.units;
    const current = prev.current + r.current;
    const invested = prev.invested + r.invested;
    const day = prev.day === null && r.day === null ? null : (prev.day ?? 0) + (r.day ?? 0);
    out.set(k, {
      ...prev,
      name: nicer(prev.name, r.name),
      units,
      current,
      invested,
      returns: current - invested,
      returnsPct: pct(current - invested, invested),
      avgMinor: units ? Math.round(invested / units) : 0,
      day,
      dayPct: day === null ? null : pct(day, current - day),
      ids: [...(prev.ids ?? [prev.id]), r.id],
      tags: [...new Set([...(prev.tags ?? []), ...(r.tags ?? [])])],
    });
  }
  return [...out.values()];
}

/** Groups funds that are one scheme: the same ISIN, or the same name once plan and option words
 *  go (see fundKey). Returns a group key per fund id. A fund linked to another by either rule joins its group. */
export function fundGroups(list: readonly { id: string; isin?: string; name: string }[], nameKey: (name: string) => string): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const r = find(p);
    parent.set(x, r);
    return r;
  };
  const join = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  const firstBy = new Map<string, string>();
  for (const f of list) {
    for (const k of [f.isin ? `isin:${f.isin}` : '', `name:${nameKey(f.name)}`].filter(Boolean)) {
      const seen = firstBy.get(k);
      if (seen) join(seen, f.id);
      else firstBy.set(k, f.id);
    }
  }
  return new Map(list.map((f) => [f.id, find(f.id)]));
}
