import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { monthShort, presetFilters, type Block, type ReportData } from './report';

/** Cells of a CSV, TSV or semicolon file. Quoted cells keep their commas and line breaks. */
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const count = (ch: string) => first.split(ch).length - 1;
  const sep = count('\t') > count(',') && count('\t') >= count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = (n: number) => String(n).padStart(2, '0');
const year = (y: string) => (y.length === 2 ? `20${y}` : y);

/** A date in the usual bank formats, as YYYY-MM-DD. Day comes before month, as banks in India and the UAE write it. */
export function readDate(s: string): string | undefined {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(t);
  if (m && +m[2]! >= 1 && +m[2]! <= 12 && +m[1]! >= 1 && +m[1]! <= 31) return `${year(m[3]!)}-${two(+m[2]!)}-${two(+m[1]!)}`;
  m = /^(\d{1,2})[ -/]([A-Za-z]{3})[a-z]*[ -/,]+(\d{4}|\d{2})\b/.exec(t);
  const mi = m ? MON.indexOf(m[2]!.toLowerCase()) : -1;
  if (m && mi >= 0) return `${year(m[3]!)}-${two(mi + 1)}-${two(+m[1]!)}`;
  return undefined;
}

/** A money cell as a signed number: "1,234.50 Dr", "(120.00)", "AED -45" all read. */
export function readNumber(s: string): number | undefined {
  let t = s.trim();
  if (!t || !/\d/.test(t)) return undefined;
  const neg = /^\(.*\)$/.test(t) || /\bdr\.?$/i.test(t) || /^-|-$/.test(t.replace(/[A-Za-z₹$\s]/g, ''));
  t = t.replace(/\b(cr|dr)\.?$/i, '').replace(/[A-Za-z₹$€£\s(),+-]/g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  const n = Number(t);
  return neg ? -n : n;
}

interface Table {
  title: string;
  columns: string[];
  rows: string[][];
}

/** Lines of plain text, as a PDF gives them: a date first, an amount last, words between. */
function textTable(text: string): Table | undefined {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\S+(?:[ -][A-Za-z]{3}[a-z]*[ -,]+\d{2,4})?)\s+(.+?)\s+(\(?-?[\d,]+\.\d{2}\)?(?:\s?(?:cr|dr)\.?)?)(?:\s+[\d,]+\.\d{2}(?:\s?(?:cr|dr)\.?)?)?$/i.exec(line.trim());
    if (!m) continue;
    const date = readDate(m[1]!);
    if (date && readNumber(m[3]!) !== undefined) rows.push([date, m[2]!.trim(), m[3]!.trim()]);
  }
  return rows.length ? { title: 'Transactions', columns: ['Date', 'Description', 'Amount'], rows } : undefined;
}

function tablesOf(text: string): Table[] {
  const groups: string[][][] = [];
  let cur: string[][] = [];
  for (const r of parseCsv(text)) {
    if (r.every((c) => !c)) {
      if (cur.length) groups.push(cur);
      cur = [];
    } else cur.push(r);
  }
  if (cur.length) groups.push(cur);
  const out: Table[] = [];
  for (const g of groups) {
    let rows = g;
    let title = '';
    const filled = (r: string[]) => r.filter(Boolean).length;
    while (rows.length > 1 && filled(rows[0]!) === 1 && filled(rows[1]!) > 1) {
      title = rows[0]!.find(Boolean)!;
      rows = rows.slice(1);
    }
    const width = Math.max(...rows.map((r) => r.length));
    if (width < 2 || rows.length < 2) continue;
    const head = rows[0]!;
    const isHead = head.filter(Boolean).every((c) => readDate(c) === undefined && readNumber(c) === undefined);
    const columns = Array.from({ length: width }, (_, i) => (isHead && head[i]) || `Column ${i + 1}`);
    const body = (isHead ? rows.slice(1) : rows).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
    if (body.length) out.push({ title, columns, rows: body });
  }
  return out;
}

interface Money {
  date: string;
  minor: number;
  what: string;
}

/** The rows of a table that move money, if it has a date column and an amount (or debit and credit) column. */
function moneyRows(t: Table): { list: Money[]; right: number[] } {
  const col = (re: RegExp) => t.columns.findIndex((c) => re.test(c));
  const share = (i: number, ok: (c: string) => boolean) => t.rows.filter((r) => r[i] && ok(r[i]!)).length / Math.max(1, t.rows.filter((r) => r[i]).length);
  const numeric = t.columns.map((_, i) => share(i, (c) => readNumber(c) !== undefined && readDate(c) === undefined) >= 0.8 && t.rows.some((r) => r[i]));
  const right = numeric.flatMap((n, i) => (n ? [i] : []));
  const dateCol = t.columns.findIndex((_, i) => share(i, (c) => readDate(c) !== undefined) >= 0.6 && t.rows.some((r) => r[i]));
  if (dateCol < 0) return { list: [], right };
  const debit = col(/debit|withdraw|paid out|money out|^dr\.?$/i);
  const credit = col(/credit|deposit|paid in|money in|^cr\.?$/i);
  let amount = col(/amount|amt|value/i);
  if (amount < 0 && (debit < 0 || credit < 0)) amount = numeric.findIndex((n, i) => n && i !== dateCol && !/bal/i.test(t.columns[i]!));
  const kind = col(/^(kind|type|dr\s*\/\s*cr|cr\s*\/\s*dr)$/i);
  let desc = col(/desc|narrat|particular|merchant|detail|payee|remark/i);
  if (desc < 0) desc = t.columns.findIndex((_, i) => i !== dateCol && !numeric[i]);
  const list: Money[] = [];
  for (const r of t.rows) {
    const date = readDate(r[dateCol] ?? '');
    if (!date) continue;
    let v: number | undefined;
    if (debit >= 0 && credit >= 0 && debit !== credit) {
      const d = Math.abs(readNumber(r[debit] ?? '') ?? 0);
      const c = Math.abs(readNumber(r[credit] ?? '') ?? 0);
      v = d || c ? c - d : undefined;
    } else if (amount >= 0) {
      v = readNumber(r[amount] ?? '');
      if (v !== undefined && v > 0 && kind >= 0 && /^(dr|debit|expense|withdrawal|spent|investment)/i.test(r[kind] ?? '')) v = -v;
    }
    if (v === undefined || v === 0) continue;
    list.push({ date, minor: Math.round(v * 100), what: desc >= 0 ? (r[desc] ?? '') : '' });
  }
  return { list, right };
}

export interface Imported {
  data: ReportData;
  /** Money rows found, and tables shown. Zero tables means the file could not be read. */
  entries: number;
  tables: number;
}

/**
 * Someone else's file (a bank statement, an old report, a CA's sheet) redrawn as a Tijori report:
 * a summary and a month chart from the rows that move money, then every table as it came.
 */
export function importReport(i: { fileName: string; text: string; currency: CurrencyCode; now: string; name: string }): Imported {
  const cur = i.currency;
  const fmt = (minor: number) => formatMoney(money(minor, cur));
  let tables = tablesOf(i.text);
  // Plain lines (a PDF's text) can hold commas inside amounts. Whichever reading finds more money rows wins.
  const plain = textTable(i.text);
  const found = Math.max(0, ...tables.map((t) => moneyRows(t).list.length));
  if (plain && plain.rows.length > found) tables = [plain];
  const parts = tables.map((t) => ({ t, ...moneyRows(t) }));
  const main = parts.reduce<(typeof parts)[number] | undefined>((a, b) => (b.list.length > (a?.list.length ?? 0) ? b : a), undefined);
  const list = main?.list ?? [];
  const blocks: Block[] = [];
  const today = i.now.slice(0, 10);
  let from = today;
  let to = today;

  if (list.length) {
    const dates = list.map((m) => m.date).sort();
    from = dates[0]!;
    to = dates[dates.length - 1]!;
    const inn = list.filter((m) => m.minor > 0).reduce((s, m) => s + m.minor, 0);
    const out = -list.filter((m) => m.minor < 0).reduce((s, m) => s + m.minor, 0);
    blocks.push({
      type: 'kpis',
      id: 'summary',
      title: `Summary (${cur})`,
      currency: cur,
      items: [
        { label: 'Money in', value: fmt(inn), tone: 'green' },
        { label: 'Money out', value: fmt(out), tone: 'red' },
        { label: 'Net', value: fmt(inn - out), tone: inn - out >= 0 ? 'blue' : 'red' },
        { label: 'Entries', value: String(list.length), tone: 'gray', sub: `${from} to ${to}` },
      ],
    });
    const months = new Map<string, { i: number; o: number }>();
    for (const m of list) {
      const slot = months.get(m.date.slice(0, 7)) ?? { i: 0, o: 0 };
      if (m.minor > 0) slot.i += m.minor;
      else slot.o -= m.minor;
      months.set(m.date.slice(0, 7), slot);
    }
    const yms = [...months.keys()].sort().slice(-36);
    if (yms.length > 1) blocks.push({ type: 'trend', id: 'monthly', title: `Month by month (${cur})`, currency: cur, points: yms.map((ym) => ({ label: monthShort(ym), inMinor: months.get(ym)!.i, outMinor: months.get(ym)!.o })) });
    const places = new Map<string, { minor: number; n: number }>();
    for (const m of list) {
      const key = m.what.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 40);
      if (m.minor >= 0 || !key) continue;
      const slot = places.get(key) ?? { minor: 0, n: 0 };
      places.set(key, { minor: slot.minor - m.minor, n: slot.n + 1 });
    }
    const top = [...places.entries()].sort((a, b) => b[1].minor - a[1].minor).slice(0, 10);
    if (top.length > 2 && top.length < list.filter((m) => m.minor < 0).length)
      blocks.push({
        type: 'table',
        id: 'spending',
        title: `Top places paid (${cur})`,
        columns: ['Place', 'Payments', 'Total', 'Share'],
        rows: top.map(([k, v]) => [k, String(v.n), fmt(v.minor), `${out ? Math.round((v.minor / out) * 100) : 0}%`]),
        right: [1, 2, 3],
      });
  }
  parts.forEach((p, n) => {
    blocks.push({ type: 'table', id: 'transactions', title: p.t.title || (parts.length > 1 ? `Table ${n + 1}` : 'All rows'), columns: p.t.columns, rows: p.t.rows, right: p.right, note: `${p.t.rows.length} rows` });
  });

  const base = i.fileName.replace(/\.[A-Za-z0-9]{1,5}$/, '').trim() || 'Imported file';
  const rows = tables.reduce((s, t) => s + t.rows.length, 0);
  const data: ReportData = {
    title: 'Imported into Tijori',
    heading: base,
    name: i.name,
    generatedAt: i.now,
    filters: { ...presetFilters('me', today, from), range: 'custom', from, to, sections: [] },
    filterNotes: [`From ${i.fileName}`, `${rows} rows in ${tables.length} ${tables.length === 1 ? 'table' : 'tables'}`, ...(list.length ? [`${from} to ${to}`] : []), `Amounts read as ${cur}`],
    blocks,
  };
  return { data, entries: list.length, tables: tables.length };
}
