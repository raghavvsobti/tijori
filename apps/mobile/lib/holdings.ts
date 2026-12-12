import { newId } from './ids';
import type { HoldingSource, Sip, Stock } from './investments';

/** One share or fund line from a statement or a broker, before it becomes a Stock or a Sip. */
export interface ImportedHolding {
  kind: 'stock' | 'fund';
  isin?: string;
  /** Yahoo symbol for shares (RELIANCE.NS), when known. */
  symbol?: string;
  name: string;
  units: number;
  /** Price per unit and total value today, in paise. */
  priceMinor?: number;
  valueMinor?: number;
  /** What was paid in total, in paise, when the source says. */
  investedMinor?: number;
}

const ISIN = /\bIN[EF][0-9A-Z]{9}\b/g;
const NUM = /(?<![\w.])-?\d{1,3}(?:,\d{2,3})*(?:\.\d+)?(?![\w])|(?<![\w.,])-?\d+(?:\.\d+)?(?![\w,])/g;
const toNum = (s: string): number => Number(s.replace(/,/g, ''));
const paise = (n: number): number => Math.round(n * 100);
const near = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.02, b * 0.015);

/** Finds units × price = value among the numbers of one holding line, the value as far right as
 *  possible. Works for the CDSL, NSDL and MF Central layouts without knowing which one it is. */
export function unitsPriceValue(nums: readonly number[]): { units: number; price: number; value: number } | null {
  for (let k = nums.length - 1; k >= 2; k--) {
    const v = nums[k]!;
    if (!(v > 0)) continue;
    for (let i = 0; i < k; i++)
      for (let j = i + 1; j < k; j++) {
        const [u, p] = [nums[i]!, nums[j]!];
        if (u > 0 && p > 0 && near(u * p, v)) return { units: u, price: p, value: v };
      }
  }
  return null;
}

const clean = (s: string): string =>
  s
    .replace(/#.*$/, '')
    .replace(/\s+-\s*(EQUITY SHARES?|EQ|ORDINARY SHARES).*$/i, '')
    .replace(/\b(ISIN|Folio No|Folio)\b.*$/i, '')
    .replace(/[^A-Za-z0-9&().,'\- ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const AMOUNT = String.raw`-?\d[\d,]*\.\d+`;
// Folio or demat client id, the scheme name (may be empty), invested, units, NAV date (SoA only),
// NAV, market value. Gain sits on the lines around it.
const SUMMARY_ROW = new RegExp(String.raw`^([A-Z0-9][A-Z0-9/-]{4,})\s+(.*?)\s*(${AMOUNT})\s+(${AMOUNT})\s+(?:(\d{2}-[A-Za-z]{3}-\d{4})\s+)?(${AMOUNT})\s+(${AMOUNT})$`);
const ONLY_NUMBERS = /^[\s\d,.()+%-]*$/;
const HEADER = /\(INR\)|Scheme Details|Folio No|Client Id|NAV Date|Invested Value|Balance|Market Value|Gain\/Loss|Holdings|Total\b/i;

/** Drops the AMC prefix demat lines carry ("NIPPON INDIA MF-...") and tidies spaces and dashes. */
function tidyScheme(name: string): string {
  return name
    .replace(/^[A-Z ]+ MF\s*-\s*/i, '')
    .replace(/\s+-\s*|\s*-\s+/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*$/, '')
    .trim();
}

// Exchange-traded funds trade like shares: they belong with stocks, priced from the exchange.
const ETF_SYMBOLS: [RegExp, string][] = [
  [/NIFTY\s*NEXT\s*50|JUNIOR\s*BEES/i, 'JUNIORBEES.NS'],
  [/NIFTY\s*BANK|BANK\s*BEES/i, 'BANKBEES.NS'],
  [/GOLD\s*BEES|ETF\s*GOLD/i, 'GOLDBEES.NS'],
  [/SILVER/i, 'SILVERBEES.NS'],
  [/NIFTY\s*IT\b|IT\s*BEES/i, 'ITBEES.NS'],
  [/NIFTY\s*50|NIFTY\s*BEES/i, 'NIFTYBEES.NS'],
];

/** True for an ETF line (not a fund of funds that holds ETFs). */
export const isEtf = (name: string): boolean => /\bETF\b|\bBEES\b/i.test(name) && !/\bFOF\b|FUND OF FUND/i.test(name);

/** NSE symbol for the ETFs Tijori knows by name, else undefined (Tijori then looks it up by name). */
export function etfSymbol(name: string): string | undefined {
  return ETF_SYMBOLS.find(([re]) => re.test(name))?.[1];
}

/** MF Central's "Consolidated Account Summary": one row per folio (SoA) or demat line, with no ISINs.
 *  Long scheme names wrap onto the line above and below the numbers. */
export function parseCasSummary(text: string): ImportedHolding[] {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim());
  const textOf = (l: string | undefined) => {
    if (!l || ONLY_NUMBERS.test(l) || HEADER.test(l)) return '';
    return l.replace(/\s+\(?[+-]?[\d,]+\.\d+%?\)?$/, '').trim();
  };
  const out = new Map<string, ImportedHolding>();
  lines.forEach((line, i) => {
    const m = SUMMARY_ROW.exec(line.replace(/\s+/g, ' '));
    if (!m) return;
    const [, , inline, invested, units, , nav, value] = m;
    const u = toNum(units!);
    const v = toNum(value!);
    if (!(u > 0) || !(v > 0)) return;
    // The name may sit on the row, or wrap above and below it. Phone PDF readers sometimes put the
    // gain figure between the name and the row, so look up to 3 lines each way, stopping at another row.
    const isRow = (l: string | undefined) => !!l && SUMMARY_ROW.test(l.replace(/\s+/g, ' '));
    const above: string[] = [];
    const PCT = /\(\s*[+-]?[\d.]+%\s*\)/;
    for (let k = i - 1; k >= Math.max(0, i - 3) && !isRow(lines[k]); k--) {
      // a "(+8.10%)" line closes the row above: its text is that row's tail, not ours
      if (PCT.test(lines[k] ?? '')) break;
      const t = textOf(lines[k]);
      if (t) above.unshift(t);
      else if (above.length && !ONLY_NUMBERS.test(lines[k] ?? '')) break;
    }
    const below: string[] = [];
    for (let k = i + 1; k <= Math.min(lines.length - 1, i + 3) && !isRow(lines[k]); k++) {
      const t = textOf(lines[k]);
      if (t) below.push(t);
      // stop after the wrapped tail, before the next row's name begins
      if (t && /\(\s*[+-]?[\d.]+%\s*\)/.test(lines[k] ?? '')) break;
      if (below.length && /\(\s*[+-]?[\d.]+%\s*\)/.test(lines[k] ?? '')) break;
    }
    const inl = inline!.trim();
    // with an inline name, only the immediate neighbours can be its wrapped parts
    const parts = inl ? [textOf(lines[i - 1]), inl, textOf(lines[i + 1])] : [...above.slice(-2), ...below.slice(0, 1)];
    const name = tidyScheme(parts.filter(Boolean).join(' ')) || `Folio ${m[1]}`;
    const navNum = toNum(nav!);
    const inv = toNum(invested!);
    // the same scheme in two demat accounts adds up into one holding
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const prev = out.get(key);
    const units2 = (prev?.units ?? 0) + u;
    const value2 = (prev?.valueMinor ?? 0) + paise(v);
    const inv2 = (prev?.investedMinor ?? 0) + (inv > 0 ? paise(inv) : 0);
    const etf = isEtf(name);
    const sym = etf ? etfSymbol(name) : undefined;
    out.set(key, {
      kind: etf ? 'stock' : 'fund',
      ...(sym ? { symbol: sym } : {}),
      name: prev?.name ?? name,
      units: Number(units2.toFixed(4)),
      valueMinor: value2,
      priceMinor: navNum > 0 ? paise(navNum) : Math.round(value2 / units2),
      ...(inv2 > 0 ? { investedMinor: inv2 } : {}),
    });
  });
  return [...out.values()];
}

// CAMS and KFintech "Consolidated Account Summary": folio, ISIN, scheme, cost, units, NAV date, NAV, value, registrar.
// The folio and ISIN sometimes run together, and long scheme names wrap onto the lines below.
const CAMS_ROW = new RegExp(String.raw`^(\S*?)\s*(IN[EF][0-9A-Z]{9})\s+(.*?)\s*(${AMOUNT})\s+(${AMOUNT})\s+\d{2}-[A-Za-z]{3}-\d{4}\s+(${AMOUNT})\s+(${AMOUNT})(?:\s+[A-Z]{3,10})?$`);
const CAMS_STOP = /^(Total\b|Page \d|Folio No|\(INR\)|Load Structure|Entry Load|Exit Load)/i;

/** Scheme name as the summary writes it, without the scheme code in front or the Demat and "formerly" notes. */
const camsName = (raw: string): string =>
  tidyScheme(
    raw
      .replace(/^[A-Z0-9]{4,12}\s*-\s*/, '')
      .replace(/\((?:Non[- ]?)?Demat\)/gi, '')
      .replace(/\(formerly[^)]*\)/gi, '')
      .replace(/\s+/g, ' '),
  );

/** Reads the CAMS and KFintech summary. Rows with the same ISIN (one fund in several folios) add up. Empty when the text is another kind. */
export function parseCamsSummary(text: string): ImportedHolding[] {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim());
  const out = new Map<string, ImportedHolding>();
  lines.forEach((line, i) => {
    const m = CAMS_ROW.exec(line);
    if (!m) return;
    const [, , isin, inline, cost, units, nav, value] = m;
    const u = toNum(units!);
    const v = toNum(value!);
    if (!(u > 0) || !(v > 0)) return;
    const parts = [inline!];
    for (let k = i + 1; k < Math.min(lines.length, i + 4); k++) {
      const l = lines[k]!;
      if (!l || CAMS_ROW.test(l) || CAMS_STOP.test(l) || ONLY_NUMBERS.test(l)) break;
      parts.push(l);
    }
    const name = camsName(parts.join(' ')) || isin!;
    const inv = toNum(cost!);
    const prev = out.get(isin!);
    const etf = isEtf(name);
    const sym = etf ? etfSymbol(name) : undefined;
    out.set(isin!, {
      kind: etf ? 'stock' : 'fund',
      isin: isin!,
      ...(sym ? { symbol: sym } : {}),
      name: prev?.name ?? name,
      units: Number(((prev?.units ?? 0) + u).toFixed(4)),
      valueMinor: (prev?.valueMinor ?? 0) + paise(v),
      priceMinor: paise(toNum(nav!)),
      ...(inv > 0 || prev?.investedMinor ? { investedMinor: (prev?.investedMinor ?? 0) + paise(inv) } : {}),
    });
  });
  return [...out.values()];
}

/** Reads holdings out of a Consolidated Account Statement's text (CDSL, NSDL or MF Central).
 *  Every ISIN starts a holding; its numbers give units, price and value. Lines it cannot make
 *  sense of are skipped, and the same ISIN in two demat accounts adds up. */
export function parseCas(text: string): ImportedHolding[] {
  const cams = parseCamsSummary(text);
  if (cams.length) return cams;
  if (/Consolidated Account Summary/i.test(text) || !ISIN.test(text)) {
    ISIN.lastIndex = 0;
    const summary = parseCasSummary(text);
    if (summary.length) return summary;
  }
  ISIN.lastIndex = 0;
  const flat = text.replace(/\r/g, '');
  const hits = [...flat.matchAll(ISIN)];
  const out = new Map<string, ImportedHolding>();
  hits.forEach((m, n) => {
    const isin = m[0];
    const start = m.index!;
    const end = Math.min(hits[n + 1]?.index ?? flat.length, start + 900);
    const chunk = flat.slice(start + isin.length, end);
    const lineStart = flat.lastIndexOf('\n', start) + 1;
    const before = flat.slice(lineStart, start).replace(/[-–:(]*\s*ISIN\s*[:-]?\s*$/i, '');
    const cams = /Closing Unit Balance:?\s*([\d,]+\.?\d*)/i.exec(chunk);
    let units: number;
    let value: number;
    let price: number | undefined;
    let invested: number | undefined;
    if (cams) {
      units = toNum(cams[1]!);
      const mv = /Market Value[^:]*:\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.?\d*)/i.exec(chunk);
      const nav = /NAV[^:]*:\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.?\d*)/i.exec(chunk);
      const cost = /(?:Total )?Cost Value:?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.?\d*)/i.exec(chunk);
      price = nav ? toNum(nav[1]!) : undefined;
      value = mv ? toNum(mv[1]!) : price !== undefined ? units * price : NaN;
      invested = cost ? toNum(cost[1]!) : undefined;
    } else {
      const firstLines = chunk.split('\n').slice(0, 3).join(' ');
      const found = unitsPriceValue([...firstLines.matchAll(NUM)].map((x) => toNum(x[0])));
      if (!found) return;
      ({ units, value, price } = found);
    }
    if (!(units > 0) || !(value > 0)) return;
    const firstLine = chunk.split('\n')[0] ?? '';
    const name = clean(before) || clean(firstLine.split(/\s\d/)[0] ?? '') || isin;
    const prev = out.get(isin);
    out.set(isin, {
      kind: isin.startsWith('INF') ? 'fund' : 'stock',
      isin,
      name: prev?.name ?? name,
      units: (prev?.units ?? 0) + units,
      valueMinor: (prev?.valueMinor ?? 0) + paise(value),
      ...(price !== undefined ? { priceMinor: paise(price) } : prev?.priceMinor !== undefined ? { priceMinor: prev.priceMinor } : {}),
      ...(invested !== undefined || prev?.investedMinor !== undefined ? { investedMinor: (prev?.investedMinor ?? 0) + paise(invested ?? 0) } : {}),
    });
  });
  return [...out.values()];
}

export interface AmfiNav {
  code: string;
  name?: string;
  nav: number;
  /** As AMFI writes it: 05-Dec-2026. */
  date: string;
}

/** Scheme code, NAV and date per ISIN from AMFI's daily NAVAll.txt: "code;isin1;isin2;name;nav;date". */
export function parseAmfiFull(text: string): Map<string, AmfiNav> {
  const navs = new Map<string, AmfiNav>();
  for (const line of text.split('\n')) {
    const parts = line.split(';');
    if (parts.length < 6) continue;
    const nav = Number(parts[4]);
    if (!(nav > 0)) continue;
    const row = { code: parts[0]!.trim(), name: parts[3]!.trim(), nav, date: parts[5]!.trim() };
    for (const isin of [parts[1], parts[2]]) if (isin && /^INF[0-9A-Z]{9}$/.test(isin.trim())) navs.set(isin.trim(), row);
  }
  return navs;
}

/** NAV per ISIN only. */
export function parseAmfi(text: string): Map<string, number> {
  return new Map([...parseAmfiFull(text)].map(([k, v]) => [k, v.nav]));
}

/** Today's NAV on every fund with an ISIN. When the NAV date moves on, the old NAV becomes the
 *  previous one, which gives the day's change. */
export function applyNavs(list: readonly Sip[], navs: Map<string, AmfiNav>): Sip[] {
  return list.map((f) => {
    // a fund imported by name gets its ISIN the first time its name matches AMFI's list
    const found = !f.isin && f.units ? matchScheme(f.name, navs) : null;
    const s = found ? { ...f, isin: found.isin } : f;
    const n = s.isin ? navs.get(s.isin) : undefined;
    if (!n) return s;
    const moved = s.navDate !== undefined && s.navDate !== n.date && s.nav !== undefined;
    return {
      ...s,
      schemeCode: n.code,
      nav: n.nav,
      navDate: n.date,
      ...(moved ? { prevNav: s.nav! } : {}),
      ...(s.units ? { valueMinor: Math.round(n.nav * s.units * 100) } : {}),
    };
  });
}

const STOP = new Set(['fund', 'plan', 'option', 'the', 'of', 'mf', 'mutual', 'scheme', 'india', 'ltd', 'limited', 'and', '&']);
const words = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w));

/** Finds the AMFI scheme for a fund known only by name (MF Central summary, demat lines). The plan
 *  (direct or regular) and the option (growth or IDCW) must agree; then the closest word match wins. */
export function matchScheme(name: string, navs: Map<string, AmfiNav>): { isin: string; nav: AmfiNav } | null {
  const want = new Set(words(name));
  const direct = want.has('direct');
  const growth = !/idcw|dividend|payout|reinvest/i.test(name);
  let best: { isin: string; nav: AmfiNav; score: number } | null = null;
  for (const [isin, nav] of navs) {
    if (!nav.name) continue;
    const lower = nav.name.toLowerCase();
    if (lower.includes('direct') !== direct) continue;
    if (/idcw|dividend|payout|reinvest|bonus/.test(lower) === growth) continue;
    const have = new Set(words(nav.name));
    let both = 0;
    for (const w of want) if (have.has(w)) both++;
    const score = both / (want.size + have.size - both);
    if (!best || score > best.score) best = { isin, nav, score };
  }
  return best && best.score >= 0.6 ? { isin: best.isin, nav: best.nav } : null;
}

export const mfapiUrl = (code: string) => `https://api.mfapi.in/mf/${encodeURIComponent(code)}`;

/** NAV history from mfapi.in, oldest first, as [YYYY-MM-DD, nav]. */
export function parseMfapi(json: unknown): [string, number][] {
  const data = (json as { data?: { date?: string; nav?: string }[] })?.data ?? [];
  return data
    .map((d) => {
      const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(d.date ?? '');
      const nav = Number(d.nav);
      return m && nav > 0 ? ([`${m[3]}-${m[2]}-${m[1]}`, nav] as [string, number]) : null;
    })
    .filter((x): x is [string, number] => x !== null)
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export const AMFI_URL = 'https://www.amfiindia.com/spages/NAVAll.txt';

/** Picks the NSE listing (then BSE) from a Yahoo search reply for an ISIN. */
export function symbolFromSearch(json: unknown): string | null {
  const quotes = (json as { quotes?: { symbol?: string }[] })?.quotes ?? [];
  const syms = quotes.map((q) => q.symbol).filter((s): s is string => typeof s === 'string');
  return syms.find((s) => s.endsWith('.NS')) ?? syms.find((s) => s.endsWith('.BO')) ?? null;
}

export const searchUrl = (isin: string) => `https://query2.finance.yahoo.com/v1/finance/search?q=${isin}&quotesCount=5&newsCount=0`;

const baseSym = (s: string) => s.toUpperCase().replace(/\.(NS|BO)$/, '');

/** A fund's identity from its name alone: AMC prefix, plan and option words and punctuation dropped,
 *  so "PPFAS MF-PARAG PARIKH FLEXI CAP FUND-DIRECT PLAN-GROWTH OPTION" and "Parag Parikh Flexi Cap
 *  Fund - Direct Plan Growth" agree. Direct and regular plans stay apart. */
export function fundKey(name: string): string {
  const n = name.toLowerCase().replace(/^[a-z ]+ mf\s*-\s*/, '');
  const direct = /\bdirect\b/.test(n) ? 'direct' : 'regular';
  const idcw = /idcw|dividend/.test(n) ? ':idcw' : '';
  const core = n
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['fund', 'plan', 'option', 'direct', 'regular', 'growth', 'the', 'scheme', 'mf'].includes(w))
    .join(' ');
  return `${core}:${direct}${idcw}`;
}

/** Brokers know what you paid; a CAS often does not. When both list a holding, the broker's wins. */
const RANK: Record<HoldingSource, number> = { manual: 0, cas: 1, zerodha: 2, groww: 2 };

/** Puts synced shares in the list. Holdings from this source are replaced as a whole (a sold share
 *  disappears). A typed holding with the same ISIN or symbol is replaced too, so nothing counts twice. */
export function mergeStocks(existing: readonly Stock[], incoming: readonly ImportedHolding[], source: HoldingSource, at: string): Stock[] {
  const same = (s: Stock, h: ImportedHolding) => (!!s.isin && s.isin === h.isin) || (!!h.symbol && baseSym(s.symbol) === baseSym(h.symbol));
  // a holding a better source already lists is left to that source (a CAS line Zerodha also syncs)
  const shares = incoming.filter((h) => h.kind === 'stock' && !existing.some((s) => s.source !== source && RANK[s.source ?? 'manual'] > RANK[source] && same(s, h)));
  // A typed or CAS line that this source now lists is replaced. A line from another broker of the same rank stays:
  // the same share held at Zerodha and at Groww adds up, it is not a duplicate.
  const rank = (s: Stock) => RANK[s.source ?? 'manual'];
  const keep = existing.filter((s) => s.source !== source && !(rank(s) < RANK[source] && shares.some((h) => same(s, h))));
  const byKey = new Map(existing.filter((s) => s.source === source || rank(s) < RANK[source]).map((s) => [s.isin ?? baseSym(s.symbol), s]));
  const added = shares.map((h): Stock => {
    const old = byKey.get(h.isin ?? baseSym(h.symbol ?? h.name));
    const price = h.priceMinor ?? (h.valueMinor && h.units ? Math.round(h.valueMinor / h.units) : (old?.priceMinor ?? 0));
    return {
      id: old?.id ?? newId('stk'),
      symbol: h.symbol ?? old?.symbol ?? h.name,
      market: 'India',
      units: h.units,
      investedMinor: h.investedMinor ?? old?.investedMinor ?? Math.round(price * h.units),
      priceMinor: price,
      priceAt: at,
      ...(h.isin ? { isin: h.isin } : {}),
      name: h.name,
      source,
    };
  });
  return [...keep, ...added];
}

/** Same as mergeStocks, for mutual funds. Each fund keeps its SIP amount and date if you set one. */
export function mergeFunds(existing: readonly Sip[], incoming: readonly ImportedHolding[], source: HoldingSource, today: string): Sip[] {
  // the same folio from two sources: same ISIN, or same scheme with the same units
  // Brokers and the CAS sometimes name a scheme differently (renamed funds, "Nifty Next 50" left out),
  // but units to three decimals are a fingerprint: equal units and a value in the same range is the same folio.
  const sameUnits = (s: Sip, h: ImportedHolding) => {
    if (!s.units || !h.units || Math.abs(s.units - h.units) > 0.0015) return false;
    const a = s.valueMinor ?? 0;
    const b = h.valueMinor ?? 0;
    return !a || !b || Math.abs(a - b) <= Math.max(a, b) * 0.25;
  };
  const same = (s: Sip, h: ImportedHolding) => (!!s.isin && s.isin === h.isin) || (fundKey(s.name) === fundKey(h.name) && !!s.units && Math.abs(s.units - h.units) <= Math.max(0.002, h.units * 0.001)) || sameUnits(s, h);
  const funds = incoming.filter((h) => h.kind === 'fund' && !existing.some((s) => s.source !== source && RANK[s.source ?? 'manual'] > RANK[source] && same(s, h)));
  const keep = existing.filter((s) => s.source !== source && !funds.some((h) => same(s, h)));
  const byIsin = new Map(existing.filter((s) => s.isin).map((s) => [s.isin!, s]));
  const added = funds.map((h): Sip => {
    const old = h.isin ? byIsin.get(h.isin) : undefined;
    const value = h.valueMinor ?? (h.priceMinor ? Math.round(h.priceMinor * h.units) : 0);
    return {
      id: old?.id ?? newId('sip'),
      name: old?.name ?? h.name,
      ...(old?.platform ? { platform: old.platform } : {}),
      currency: 'INR',
      monthlyMinor: old?.monthlyMinor ?? 0,
      day: old?.day ?? 1,
      startOn: old?.startOn ?? today,
      investedMinor: h.investedMinor ?? old?.investedMinor ?? value,
      valueMinor: value,
      ...(h.isin ? { isin: h.isin } : {}),
      units: h.units,
      source,
    };
  });
  return [...keep, ...added];
}

/** New value of every fund that has units and an ISIN with a NAV. */
export function revalueFunds(list: readonly Sip[], navs: Map<string, number>): Sip[] {
  return list.map((s) => {
    const nav = s.isin ? navs.get(s.isin) : undefined;
    return nav && s.units ? { ...s, valueMinor: Math.round(nav * s.units * 100) } : s;
  });
}
