import type { CurrencyCode, Entry, EntryKind, RawMessage } from '@tijori/core';

/** One line of a bank statement, with money in minor units: negative leaves the account. */
export interface BankRow {
  date: string;
  narration: string;
  minor: number;
  balanceMinor: number;
  currency?: string | undefined;
  kind: EntryKind;
  merchant: string;
}

export type BankFormat = 'liv' | 'axis' | 'hdfc';
export interface ParsedStatement {
  format: BankFormat;
  rows: BankRow[];
  /** Balance after the newest row. */
  closingMinor: number;
  currency?: string | undefined;
  /** Last 4 digits of the account the statement is for, when the file says. */
  account?: string | undefined;
}

type Cell = string | number | null;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = (n: number | string) => String(n).padStart(2, '0');
const isOwnName = (s: string) => /^raghav\s+sobti\b/i.test(s.trim());

const minorOf = (v: Cell | undefined): number => {
  if (typeof v === 'number') return Math.round(v * 100);
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v.replace(/,/g, '')))) return Math.round(Number(v.replace(/,/g, '')) * 100);
  return NaN;
};

function ymd(text: string): string | null {
  const t = text.trim();
  let m = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(t);
  if (m) {
    const mon = MONTHS.indexOf(m[2]!.toLowerCase());
    return mon < 0 ? null : `${m[3]}-${two(mon + 1)}-${two(m[1]!)}`;
  }
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/.exec(t);
  if (m) return `${m[3]!.length === 2 ? `20${m[3]}` : m[3]}-${two(m[2]!)}-${two(m[1]!)}`;
  return null;
}

/** "UPI/P2M/609263757476/AWS India   /UPI/Amazon RBL" to "AWS India". Falls back to a tidied start of the narration. */
export function merchantOf(narration: string): string {
  const n = narration.replace(/\s+/g, ' ').trim();
  const upi = /^UPI\/[A-Z0-9_]+\/[^/]*\/([^/]+)\//i.exec(narration.replace(/\s{2,}/g, '  '));
  if (/^UPI\//i.test(n) && upi) return upi[1]!.replace(/\s+/g, ' ').trim();
  const pos = /^POS\/([^/]+)\//i.exec(n);
  if (pos) return pos[1]!.trim();
  const nach = /^ACH-(?:DR|CR)-(.+?)-NACH\b/i.exec(n);
  if (nach) return nach[1]!.replace(/-\s*$/, '').trim();
  const ach = /^ACH-(?:DR|CR)-(.+?)-[A-Z0-9]{8,}/i.exec(n);
  if (ach) return ach[1]!.trim();
  const upiTo = /^UPI (?:TRANSFER )?TO (?:MERCHANT\s*:\s*)?(.+?)\s*\(\d+\)\s*$/i.exec(n);
  if (upiTo) return upiTo[1]!.trim();
  if (/^Int on SB AC/i.test(n)) return 'Interest';
  if (/^INTEREST PAID/i.test(n)) return 'Interest';
  if (/Dr Card Charges/i.test(n)) return 'Card charges';
  if (/DAP_RENEWAL/i.test(n)) return 'Insurance renewal';
  if (/^MOB-TD/i.test(n)) return 'Term deposit';
  const neft = /^(?:NEFT|IMPS)\/[^/]*\/(?:[^/]*\/)?([^/]+)\//i.exec(n);
  if (neft) return neft[1]!.trim();
  return n.slice(0, 40);
}

const BROKER = /ZERODHA|INDIAN CLEARING|GROWW/i;

function classify(narration: string, minor: number, own: boolean): { kind: EntryKind; merchant: string } {
  const merchant = merchantOf(narration);
  if (own) return { kind: 'transfer', merchant: minor < 0 ? 'To my account' : 'From my account' };
  if (/^Interest$/i.test(merchant) && minor > 0) return { kind: 'income', merchant };
  if (minor < 0 && BROKER.test(narration)) return { kind: 'investment', merchant: /GROWW/i.test(narration) ? 'Groww' : /ZERODHA/i.test(narration) ? 'Zerodha' : 'Zerodha (clearing)' };
  if (/^MOB-TD/i.test(narration)) return { kind: 'investment', merchant };
  return { kind: minor < 0 ? 'expense' : 'income', merchant };
}

function livRows(rows: readonly Cell[][]): ParsedStatement {
  const head = rows.findIndex(
    (r) =>
      String(r[0] ?? '')
        .trim()
        .toLowerCase() === 'date',
  );
  const out: BankRow[] = [];
  for (const r of rows.slice(head + 1)) {
    const date = ymd(String(r[0] ?? ''));
    const amount = minorOf(r[3]);
    const balanceMinor = minorOf(r[5]);
    if (!date || Number.isNaN(amount) || Number.isNaN(balanceMinor)) continue;
    if (!/^(SUCCESS|SETTLED)$/i.test(String(r[7] ?? 'SUCCESS'))) continue;
    const credit = String(r[6] ?? '')
      .toLowerCase()
      .startsWith('c');
    const minor = credit ? amount : -amount;
    const details = String(r[1] ?? '').trim();
    const description = String(r[2] ?? '').trim();
    const own = /^Own Account Transfer$/i.test(details) || isOwnName(details);
    let merchant = details;
    let kind: EntryKind = minor < 0 ? 'expense' : 'income';
    if (own) {
      kind = 'transfer';
      merchant = minor < 0 ? 'To savings' : 'From savings';
    } else if (/interest|profit/i.test(`${details} ${description}`) && minor > 0) {
      merchant = 'Interest';
    } else if (/^Salary$/i.test(details)) {
      merchant = 'Salary';
    }
    out.push({ date, narration: `${details} ${description}`.trim(), minor, balanceMinor, currency: String(r[4] ?? ''), kind, merchant });
  }
  out.reverse(); // the file lists the newest first
  return { format: 'liv', rows: out, closingMinor: out[out.length - 1]?.balanceMinor ?? 0, currency: out[0]?.currency };
}

function hdfcRows(rows: readonly Cell[][]): ParsedStatement {
  const head = rows.findIndex((r) => String(r[0] ?? '').trim() === 'Date' && /withdrawal/i.test(String(r[4] ?? '')));
  const out: BankRow[] = [];
  for (const r of rows.slice(head + 1)) {
    const date = ymd(String(r[0] ?? ''));
    const balanceMinor = minorOf(r[6]);
    if (!date || Number.isNaN(balanceMinor)) continue;
    const wd = minorOf(r[4]);
    const dep = minorOf(r[5]);
    const minor = !Number.isNaN(wd) && wd > 0 ? -wd : !Number.isNaN(dep) ? dep : NaN;
    if (Number.isNaN(minor)) continue;
    const narration = String(r[1] ?? '').trim();
    out.push({ date, narration, minor, balanceMinor, currency: 'INR', ...classify(narration, minor, false) });
  }
  return { format: 'hdfc', rows: out, closingMinor: out[out.length - 1]?.balanceMinor ?? 0, currency: 'INR' };
}

function axisRows(text: string): ParsedStatement {
  const lines = text.replace(/\r/g, '').split('\n');
  const head = lines.findIndex((l) => /^Tran Date,CHQNO,PARTICULARS/i.test(l.trim()));
  const currency = /Currency\s*:-?\s*([A-Z]{3})/.exec(text)?.[1];
  const out: BankRow[] = [];
  let prev: number | null = null;
  for (const line of lines.slice(head + 1)) {
    const parts = line.split(',');
    if (parts.length < 7) continue;
    const date = ymd(parts[0]!);
    if (!date) continue;
    const [sol, bal, b, a] = [parts.pop()!, parts.pop()!, parts.pop()!, parts.pop()!];
    void sol;
    const balanceMinor = minorOf(bal);
    const amt = minorOf(a.trim() ? a : b);
    if (Number.isNaN(balanceMinor) || Number.isNaN(amt)) continue;
    // Which column holds the amount is not reliable in this export, so the balance decides: it rose or fell.
    const minor = prev !== null ? (balanceMinor >= prev ? amt : -amt) : a.trim() ? amt : -amt;
    prev = balanceMinor;
    const narration = parts.slice(2).join(',').trim();
    out.push({ date, narration, minor, balanceMinor, currency: currency ?? 'INR', ...classify(narration, minor, isOwnName(merchantOf(narration))) });
  }
  return { format: 'axis', rows: out, closingMinor: out[out.length - 1]?.balanceMinor ?? 0, currency: currency ?? 'INR' };
}

const AMT = String.raw`-?\d[\d,]*\.\d{2}`;
const TRIPLE = new RegExp(String.raw`(${AMT})\s+(${AMT})\s+(${AMT})(?:\s*(?:Cr|Dr)\b)?`, 'g');
const DATE_START = /^\s*(\d{2}-\d{2}-\d{4})\b\s*/;

/** One account's lines from an Axis PDF statement (text as the phone reads it). */
function axisPdfSection(body: string, last4: string): ParsedStatement {
  const opening = minorOf(new RegExp(`Opening Balance\\s+(${AMT})`).exec(body)?.[1]);
  const closing = minorOf(new RegExp(`Closing Balance\\s+(${AMT})`).exec(body)?.[1]);
  if (Number.isNaN(opening) || Number.isNaN(closing)) throw new Error('Could not find the opening and closing balance in this Axis statement.');
  const lines = body
    .slice(body.search(/Opening Balance/), body.search(/Closing Balance/))
    .split('\n')
    .slice(1);
  const blocks: { date: string; parts: string[] }[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || /^Page \d+ of \d+$/i.test(line) || /^Date Transaction Details/i.test(line)) continue;
    const d = DATE_START.exec(line);
    if (d) blocks.push({ date: ymd(d[1]!)!, parts: [line.slice(d[0].length)] });
    else blocks.at(-1)?.parts.push(line);
  }
  const out: BankRow[] = [];
  let prev = opening;
  for (const b of blocks) {
    const all = b.parts.join(' ');
    const m = [...all.matchAll(TRIPLE)].at(-1);
    if (!m) throw new Error(`Could not read the amounts for a line on ${b.date}.`);
    const out1 = minorOf(m[1]);
    const in1 = minorOf(m[2]);
    const balanceMinor = minorOf(m[3]);
    const minor = balanceMinor - prev;
    if (minor !== in1 - out1) throw new Error(`A line on ${b.date} does not add up to its balance. Tijori did not import anything.`);
    prev = balanceMinor;
    // Lines wrap at about 32 characters, mid-word: a full line joins the next without a space.
    const parts = b.parts.map((x) => x.replace(m[0], ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const narration = parts.reduce((acc, part, i) => (i === 0 ? part : acc + (parts[i - 1]!.length >= 32 ? '' : ' ') + part), '');
    out.push({ date: b.date, narration, minor, balanceMinor, currency: 'INR', ...classify(narration, minor, isOwnName(merchantOf(narration))) });
  }
  if (prev !== closing) throw new Error('The lines do not add up to the closing balance. Tijori did not import anything.');
  return { format: 'axis', rows: out, closingMinor: closing, currency: 'INR', account: last4 };
}

/** An Axis PDF statement can hold several accounts. Takes the one ending in `last4`, or the only one with lines. */
function axisPdf(text: string, last4?: string): ParsedStatement {
  const heads = [...text.matchAll(/Statement for Account No\.?\s*X*(\d{4})\b/gi)];
  const sections = heads.map((h, i) => ({ last4: h[1]!, body: text.slice(h.index, heads[i + 1]?.index ?? text.length) }));
  if (last4) {
    const mine = sections.find((x) => x.last4 === last4);
    if (mine) return axisPdfSection(mine.body, mine.last4);
    throw new Error(`This statement is for the account ending ${sections.map((x) => x.last4).join(' or ')}, not ${last4}.`);
  }
  const parsed = sections.map((x) => axisPdfSection(x.body, x.last4));
  const used = parsed.filter((x) => x.rows.length);
  if (used.length > 1) throw new Error(`This statement has more than one account (${used.map((x) => x.account).join(', ')}). Set the last 4 digits on your account in Tijori.`);
  return used[0] ?? parsed[0]!;
}

/** Reads a statement from an .xls (as rows), a .csv (as text) or a PDF (its text). Throws for a layout it does not know. */
export function parseBankStatement(input: { rows?: readonly Cell[][]; text?: string; account?: string | undefined }): ParsedStatement {
  if (input.text !== undefined && /Tran Date,CHQNO,PARTICULARS/i.test(input.text)) return axisRows(input.text);
  if (input.text !== undefined && /Statement for Account No/i.test(input.text) && /Transaction Details/i.test(input.text) && /axis/i.test(input.text)) return axisPdf(input.text, input.account);
  const rows = input.rows;
  if (rows) {
    if (rows.some((r) => String(r[1] ?? '') === 'Details' && /debit\/credit/i.test(String(r[6] ?? '')))) return livRows(rows);
    if (rows.some((r) => String(r[0] ?? '').trim() === 'Date' && /withdrawal/i.test(String(r[4] ?? '')))) return hdfcRows(rows);
  }
  throw new Error('This statement layout is not known yet. Liv (.xls), Axis (.csv or PDF) and HDFC (.xls) work.');
}

export interface StatementPlan {
  add: Entry[];
  /** Previous statement balance adjustment, if present. */
  remove: string[];
  duplicates: number;
  /** New rows with a possible SMS match that was not unambiguous. */
  possibleSmsOverlaps: number;
  from: string;
  to: string;
  /** What the balance needs to match the statement's closing balance, in minor units. 0 when it already does. */
  adjustMinor: number;
  closingMinor: number;
}

// The running balance distinguishes otherwise identical payments without relying on row order.
const rowPrefix = (accountId: string, currency: CurrencyCode, row: BankRow) => `stmt2:${JSON.stringify([accountId, currency, row.date, row.minor, row.balanceMinor])}:`;
const adjId = (accountId: string) => `stm_adj_${accountId}`;
const dayOf = (e: Entry) => e.occurredAt.slice(0, 10);
const addDay = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);
const normalized = (text = '') => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const importNote = (row: BankRow) => row.narration.slice(0, 120);

// Exact aliases only. Bare "Amazon" can be retail, so it is not an AWS alias.
const AWS_NAMES = new Set(['aws', 'aws india', 'amazon web services', 'amazon web services india']);
function merchantKey(merchant?: string): string {
  const key = normalized(merchant)
    .replace(/[^a-z0-9\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (AWS_NAMES.has(key)) return 'amazon web services';
  if (key.length < 4 || /^(upi|pos|purchase|unknown|transfer|card payment|debit card|payment|debit|credit)$/.test(key)) return '';
  return key;
}

/** Extract only explicitly labeled references or the standard UPI narration field, not incidental numbers. */
function upiReference(text: string): string | undefined {
  const narration = /^\s*UPI\/(?:P2P|P2M|P2A)\/(\d{12})(?=\/)/i.exec(text);
  const labeled = /\b(?:UPI(?:\s+(?:txn|transaction))?\s+(?:ref(?:erence)?|rrn)|RRN)(?:\s*(?:no\.?|number))?\s*[:#-]?\s*(\d{12})\b/i.exec(text);
  return narration?.[1] ?? labeled?.[1];
}

/** Keeps uncertain matches instead of dropping statement lines on amount or row position alone. */
export function planBankImport(st: ParsedStatement, existing: readonly Entry[], accountId: string, currency: CurrencyCode, messages: readonly RawMessage[] = []): StatementPlan {
  if (!st.rows.length) throw new Error('The statement has no rows');
  const from = st.rows[0]!.date;
  const to = st.rows[st.rows.length - 1]!.date;
  const mine = existing.filter((e) => e.accountId === accountId && e.id !== adjId(accountId));
  const ids = new Set(existing.map((e) => e.id));
  const imported = mine.filter((e) => e.source === 'statement' && e.money.currency === currency && e.kind !== 'adjustment');
  const references = new Map(messages.map((message) => [message.id, upiReference(message.body)]));
  const sms = mine
    .filter((e) => e.source === 'sms' && e.money.currency === currency)
    .map((entry) => ({
      entry,
      merchant: merchantKey(entry.merchant),
      reference: entry.rawMessageId ? references.get(entry.rawMessageId) : undefined,
    }));
  const rows = st.rows.map((row) => ({
    row,
    prefix: rowPrefix(accountId, currency, row),
    note: normalized(importNote(row)),
    merchant: merchantKey(row.merchant),
    reference: upiReference(row.narration),
  }));

  // Prefer matching rows written with the running balance before considering legacy IDs.
  const matched = new Set<number>();
  const used = new Set<string>();
  for (const legacy of [false, true]) {
    for (const [index, { row, prefix, note }] of rows.entries()) {
      if (matched.has(index)) continue;
      const prior = imported.find(
        (e) =>
          !used.has(e.id) &&
          normalized(e.note) === note &&
          (legacy ? note !== '' && e.id.startsWith(`stm_${accountId}_${row.date}_`) && dayOf(e) === row.date && e.money.minor === row.minor : e.id.startsWith(prefix) && e.money.minor === row.minor),
      );
      if (prior) {
        matched.add(index);
        used.add(prior.id);
      }
    }
  }

  // Match a shared reference first, then an exact merchant/alias. Weak matches stay visible.
  type Evidence = 'reference' | 'merchant' | 'weak';
  const candidates = rows.map(({ row, merchant, reference }) => {
    const days = new Set([addDay(row.date, -1), row.date, addDay(row.date, 1)]);
    const matches: { id: string; evidence: Evidence }[] = [];
    for (const { entry, merchant: smsMerchant, reference: smsReference } of sms) {
      if (entry.money.minor !== row.minor || entry.kind !== row.kind || !days.has(dayOf(entry))) continue;
      if (reference && smsReference && reference !== smsReference) continue;
      const evidence = reference && reference === smsReference ? 'reference' : merchant && merchant === smsMerchant ? 'merchant' : 'weak';
      matches.push({ id: entry.id, evidence });
    }
    return matches;
  });
  const matchedSms = new Set<string>();
  const smsWithReferenceMatch = new Set(candidates.flatMap((matches) => matches.filter((match) => match.evidence === 'reference').map((match) => match.id)));
  for (const evidence of ['reference', 'merchant'] as const) {
    const claims = new Map<string, number>();
    const matching = candidates.map((matches) => {
      if (evidence === 'merchant' && matches.some((m) => m.evidence === 'reference')) return [];
      return matches.filter((m) => m.evidence === evidence && !matchedSms.has(m.id) && (evidence === 'reference' || !smsWithReferenceMatch.has(m.id)));
    });
    // Include previously imported rows in the claims. An SMS that also fits one of
    // those rows is not a unique match for a new payment.
    for (const matches of matching) {
      for (const { id } of matches) claims.set(id, (claims.get(id) ?? 0) + 1);
    }
    for (const [index, matches] of matching.entries()) {
      if (matched.has(index) || matches.length !== 1 || claims.get(matches[0]!.id) !== 1) continue;
      matched.add(index);
      matchedSms.add(matches[0]!.id);
    }
  }
  const possibleSmsOverlaps = candidates.filter((matches, index) => !matched.has(index) && matches.some((match) => !matchedSms.has(match.id))).length;

  const perDay = new Map<string, number>();
  const add: Entry[] = [];
  for (const [index, { row, prefix }] of rows.entries()) {
    const n = perDay.get(row.date) ?? 0;
    perDay.set(row.date, n + 1);
    if (matched.has(index)) continue;
    let ordinal = 1;
    while (ids.has(`${prefix}${ordinal}`)) ordinal++;
    const id = `${prefix}${ordinal}`;
    ids.add(id);
    const at = `${row.date}T${two(9 + Math.floor(n / 60))}:${two(n % 60)}`;
    add.push({ id, accountId, kind: row.kind, money: { minor: row.minor, currency }, occurredAt: at, merchant: row.merchant, source: 'statement', note: importNote(row) });
  }
  const duplicates = matched.size;
  const upTo = `${to}T23:59`;
  const sum = [...mine, ...add].filter((e) => e.occurredAt <= upTo).reduce((s, e) => s + e.money.minor, 0);
  const adjustMinor = st.closingMinor - sum;
  const remove = existing.filter((e) => e.id === adjId(accountId)).map((e) => e.id);
  if (adjustMinor !== 0) add.push({ id: adjId(accountId), accountId, kind: 'adjustment', money: { minor: adjustMinor, currency }, occurredAt: `${from}T00:00`, merchant: 'Balance as per statement', source: 'statement' });
  return { add, remove, duplicates, possibleSmsOverlaps, from, to, adjustMinor, closingMinor: st.closingMinor };
}
