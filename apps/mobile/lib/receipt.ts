/** What Tijori reads off a photo of a bill: the total, the shop and the date. Any can be missing. */
export interface ReceiptGuess {
  amount?: string;
  merchant?: string;
  date?: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONEY = /(?<![\d/.:-])(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d/:%]|\.\d{3})/g;
const SKIP_TOTAL = /sub\s*-?\s*total|total\s*(qty|quantity|items?|tax|vat|gst|savings?|discount|disc)|no\.?\s*of\s*items|items?\s*total|round\s*off|tendered|change\b|saved/i;
const TOTAL_RANK: [RegExp, number][] = [
  [/grand\s*total/i, 5],
  [/net\s*(amount|payable|total|amt)|amount\s*payable|total\s*payable|to\s*pay|balance\s*due|amount\s*due|total\s*due/i, 4],
  [/total\s*(amount|amt|incl|inc\.?|with)|bill\s*amount|net\s*amount/i, 3],
  [/\btotal\b/i, 2],
  [/\b(amount|amt)\b/i, 1],
];
const NOT_NAME = /invoice|receipt|bill\s*(no|number)|cash\s*memo|gst|gstin|trn|vat\s*(no|reg)|tel|phone|mob|www\.|@|date|time|welcome|thank|order|table|cashier|counter|^\W*$|\d{5,}/i;

const pad = (n: number) => String(n).padStart(2, '0');
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const iso = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100 ? `${y}-${pad(m)}-${pad(d)}` : undefined);
const numbers = (line: string) => [...line.matchAll(MONEY)].map((m) => m[1]!).filter((s) => Number(s.replace(/,/g, '')) > 0);

export function receiptDate(text: string): string | undefined {
  let m = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/.exec(text);
  if (m) return iso(year(m[3]!), Number(m[2]), Number(m[1]));
  m = /\b(\d{1,2})[\s-]*([A-Za-z]{3})[A-Za-z]*[\s,'-]*(\d{2}|\d{4})\b/.exec(text);
  if (m && MONTHS.includes(m[2]!.toLowerCase())) return iso(year(m[3]!), MONTHS.indexOf(m[2]!.toLowerCase()) + 1, Number(m[1]));
  m = /\b([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  if (m && MONTHS.includes(m[1]!.toLowerCase())) return iso(Number(m[3]), MONTHS.indexOf(m[1]!.toLowerCase()) + 1, Number(m[2]));
  return undefined;
}

export function receiptTotal(text: string): string | undefined {
  const lines = text.split('\n').map((l) => l.trim());
  let best: { rank: number; idx: number; value: string } | undefined;
  lines.forEach((line, idx) => {
    if (SKIP_TOTAL.test(line)) return;
    const rank = TOTAL_RANK.find(([re]) => re.test(line))?.[1];
    if (!rank) return;
    const here = numbers(line.replace(/\b\d+(\.\d+)?\s*%/g, ''));
    const value = here.at(-1) ?? numbers(lines[idx + 1] ?? '').at(-1);
    if (!value) return;
    if (!best || rank > best.rank || (rank === best.rank && idx > best.idx)) best = { rank, idx, value };
  });
  if (best) return best.value.replace(/,/g, '');
  const decimals = lines
    .flatMap((l) => numbers(l))
    .filter((s) => /\.\d{2}$/.test(s))
    .map((s) => Number(s.replace(/,/g, '')));
  return decimals.length ? String(Math.max(...decimals.filter((n) => n < 10_000_000))) : undefined;
}

export function receiptMerchant(text: string): string | undefined {
  for (const raw of text.split('\n').slice(0, 6)) {
    const line = raw.replace(/\s{2,}.*$/, '').trim();
    if (line.length < 3 || NOT_NAME.test(line) || (line.match(/[A-Za-z]/g)?.length ?? 0) < 3) continue;
    const name = line === line.toUpperCase() ? line.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : line;
    return name.slice(0, 40);
  }
  return undefined;
}

export function readReceipt(text: string): ReceiptGuess {
  const amount = receiptTotal(text);
  const merchant = receiptMerchant(text);
  const date = receiptDate(text);
  return { ...(amount ? { amount } : {}), ...(merchant ? { merchant } : {}), ...(date ? { date } : {}) };
}
