import { parseAmount, type CurrencyCode, type SmsPattern } from '@tijori/core';
import { parseBankDate, type FdEvent, type FdMessage } from './fd-sms';

export type TemplateKind = 'fd-opened' | 'fd-matured' | 'fd-renewed' | 'spend' | 'income';

export interface SmsTemplate {
  id: string;
  kind: TemplateKind;
  sample: string;
  /** Regex source with named groups: amount, rate, maturity, ref, merchant. */
  pattern: string;
}

export interface Field {
  name: 'amount' | 'rate' | 'maturity' | 'ref' | 'merchant';
  value: string;
  start: number;
  end: number;
}

const MONEY = /(?:₹|Rs\.?|INR|AED|Dhs?\.?|USD|US\$|\$)\s?(\d[\d,]*(?:\.\d{1,2})?)/gi;
const RATE = /(\d{1,2}(?:\.\d{1,2})?)\s?%/g;
const DATE = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[- ,]+\d{2,4})\b/gi;
const REF = /(?:[xX*]{2,}|(?:no\.?|number|a\/c|acct|card ending|ending)\s*[:.]?\s*[xX*]*)(\d{3,})/gi;

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds the values a template needs in a sample message: the first amount, a rate, the last date
 *  (maturity), a masked number, and the shop name if the user typed it. */
export function findFields(sample: string, kind: TemplateKind, merchant?: string): Field[] {
  const out: Field[] = [];
  const add = (name: Field['name'], m: RegExpExecArray | null, group = 1) => {
    if (!m) return;
    const value = m[group]!;
    const start = m.index + m[0].lastIndexOf(value);
    if (out.some((f) => start < f.end && start + value.length > f.start)) return;
    out.push({ name, value, start, end: start + value.length });
  };
  add('amount', new RegExp(MONEY.source, 'i').exec(sample));
  if (kind.startsWith('fd')) {
    add('rate', new RegExp(RATE.source).exec(sample));
    const dates = [...sample.matchAll(new RegExp(DATE.source, 'gi'))];
    const last = dates.at(-1);
    if (last) add('maturity', last as unknown as RegExpExecArray);
  }
  add('ref', new RegExp(REF.source, 'i').exec(sample));
  if (merchant?.trim()) {
    const i = sample.toLowerCase().indexOf(merchant.trim().toLowerCase());
    if (i >= 0) {
      const value = sample.slice(i, i + merchant.trim().length);
      if (!out.some((f) => i < f.end && i + value.length > f.start)) out.push({ name: 'merchant', value, start: i, end: i + value.length });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

const GROUP: Record<Field['name'], string> = {
  amount: String.raw`(?<amount>\d[\d,]*(?:\.\d{1,2})?)`,
  rate: String.raw`(?<rate>\d{1,2}(?:\.\d{1,2})?)`,
  maturity: String.raw`(?<maturity>\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[- ][A-Za-z]{3,9}[- ,]+\d{2,4})`,
  ref: String.raw`(?<ref>\d{3,})`,
  merchant: String.raw`(?<merchant>.+?)`,
};

/** Literal text between fields: exact words, flexible spaces, and any other numbers (dates,
 *  references, balances) allowed to change. */
function literal(t: string): string {
  return t
    .split(/(\d[\d,.]*)/)
    .map((part, i) =>
      i % 2
        ? String.raw`[\d,.]+`
        : escapeRx(part)
            .replace(/\s+/g, String.raw`\s+`)
            // month names change from message to message
            .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi, '[A-Za-z]{3,9}'),
    )
    .join('');
}

export function learnTemplate(sample: string, kind: TemplateKind, fields: readonly Field[]): string {
  let src = '';
  let at = 0;
  for (const f of fields) {
    src += literal(sample.slice(at, f.start)) + GROUP[f.name];
    at = f.end;
  }
  // The tail is often a balance or a bank signature: match it loosely.
  const tail = sample.slice(at);
  return '^\\s*' + src + (tail.trim() ? literal(tail.slice(0, 24)) : '');
}

export function matchTemplate(t: SmsTemplate, body: string): Record<string, string> | null {
  try {
    const m = new RegExp(t.pattern, 'i').exec(body);
    return m?.groups ? { ...m.groups } : m ? {} : null;
  } catch {
    return null;
  }
}

/** An FD template's match as an FD message. */
export function templateFd(t: SmsTemplate, body: string, currency: CurrencyCode): FdMessage | null {
  if (!t.kind.startsWith('fd')) return null;
  const g = matchTemplate(t, body);
  if (!g) return null;
  const out: FdMessage = { event: t.kind.slice(3) as FdEvent };
  if (g.amount) {
    try {
      out.amountMinor = parseAmount(g.amount, currency).minor;
    } catch {
      /* skip */
    }
  }
  if (g.rate) out.ratePct = Number(g.rate);
  if (g.maturity) {
    const d = parseBankDate(g.maturity);
    if (d) out.maturesOn = d;
  }
  if (g.ref) out.ref = g.ref.slice(-4);
  return out;
}

/** A spend or income template as a capture-pipeline pattern for that bank. */
export function templatePattern(t: SmsTemplate): SmsPattern | null {
  if (t.kind !== 'spend' && t.kind !== 'income') return null;
  const source = t.pattern.replace('(?<ref>', '(?<last4>');
  try {
    return { direction: t.kind === 'spend' ? 'debit' : 'credit', regex: new RegExp(source, 'i') };
  } catch {
    return null;
  }
}

export const KIND_LABEL: Record<TemplateKind, string> = {
  'fd-opened': 'FD opened',
  'fd-renewed': 'FD renewed',
  'fd-matured': 'FD matured or closed',
  spend: 'Spend',
  income: 'Money in',
};
