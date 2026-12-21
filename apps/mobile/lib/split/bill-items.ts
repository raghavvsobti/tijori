/**
 * Reads the lines of a bill from OCR text: each item with its price, plus tax, service, discount and total.
 * Pure text in, plain numbers out. All amounts are minor units (fils, paise, cents).
 * Photos are messy, so the result is a first guess: the screen shows it for the person to fix.
 */

export interface BillItem {
  name: string;
  amountMinor: number;
}

export interface ParsedBill {
  items: BillItem[];
  subtotalMinor?: number;
  taxMinor?: number;
  tipMinor?: number;
  discountMinor?: number;
  totalMinor?: number;
  /** Items, tax and service minus discount, less the total on the bill. Zero when it all adds up. Unset when the bill has no total. */
  gapMinor?: number;
}

const NUMBER = /(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d]|\.\d)/g;
const SUBTOTAL = /sub\s*-?\s*total|net\s*total|items?\s*total|total\s*before/i;
const TOTAL = /grand\s*total|total\s*(amount|amt|due|payable|bill)?\b|amount\s*(due|payable)|net\s*payable|to\s*pay|balance\s*due|bill\s*amount/i;
const NOT_TOTAL = /total\s*(qty|quantity|items?|saving|saved|discount|disc|vat|tax|gst)|no\.?\s*of\s*items/i;
const TAX = /\b(vat|gst|cgst|sgst|igst|tax|taxes)\b/i;
const NOT_TAX = /invoice|trn|reg(istration)?\s*no|tin\b|gstin|number|no\.?\s*[:#]/i;
const TIP = /\b(tip|gratuity|service\s*(charge|fee|chg)?|svc|srv)\b/i;
const DISCOUNT = /discount|disc\b|saving|coupon|promo|voucher|offer|\boff\b|deduct/i;
const IGNORE = /round(ing)?\s*off|rounding|change\b|cash\b|tendered|paid\b|visa|master\s*card|mastercard|amex|card\b|upi\b|payment|balance\b|received|points?\b/i;
const NOT_ITEM =
  /invoice|receipt|bill\s*(no|number)|cash\s*memo|gstin|trn|vat\s*(no|reg)|tel\b|phone|mob(ile)?\b|www\.|@|date|time|welcome|thank|order\b|table\b|cashier|counter|waiter|server\b|guests?\b|covers?\b|pax\b|qty\b|description|item\b\s*$|address|dubai|abu dhabi|sharjah|mumbai|delhi|road|street|tower|floor|\bpo box\b/i;

const toMinor = (whole: string, frac?: string): number => Number(whole.replace(/,/g, '')) * 100 + Number((frac ?? '').padEnd(2, '0'));

interface Tail {
  minor: number;
  label: string;
  negative: boolean;
  count: number;
}

/** The last price on a line, and the words before it. Null when the line has no price at its end. */
function tail(line: string): Tail | null {
  const clean = line
    .replace(/\b(AED|DHS?|USD|INR|RS\.?|SAR)\b/gi, ' ')
    .replace(/[₹$€£]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const matches = [...clean.matchAll(NUMBER)].filter((m) => clean[(m.index ?? 0) + m[0].length] !== '%');
  const last = matches.at(-1);
  if (!last) return null;
  const end = (last.index ?? 0) + last[0].length;
  // Only a flag letter or sign may follow the price ("12.00 A", "12.00-").
  const rest = clean.slice(end).trim();
  if (rest && !/^(-|cr|dr|[A-Za-z]|\*)$/i.test(rest)) return null;
  const minor = toMinor(last[1]!, last[2]);
  const before = clean.slice(0, last.index ?? 0);
  const negative = /-\s*$/.test(before) || rest === '-' || /^cr$/i.test(rest);
  const label = before.replace(/[-:.\s*]+$/g, '').trim();
  return { minor, label, negative, count: matches.length };
}

/** "2 x Latte", "Latte x2", "2 Latte": the name without the count, and the count. */
function nameAndQty(label: string): { name: string; qty: number } {
  let name = label.replace(/\s*\d+(?:[.,]\d+)?\s*%/g, ' ').trim();
  let qty = 1;
  let m = /^(\d{1,2})\s*[xX*]\s*(.+)$/.exec(name) ?? /^(\d{1,2})\s+(?=[A-Za-z])(.+)$/.exec(name);
  if (m) {
    qty = Number(m[1]);
    name = m[2]!;
  }
  m = /^(.+?)\s*[xX*]\s*(\d{1,2})$/.exec(name);
  if (m) {
    qty = Number(m[2]);
    name = m[1]!;
  }
  // Leftover unit price and count columns: "Latte 2 12.00" leaves "Latte 2".
  name = name
    .replace(/(\s+\d+(?:\.\d+)?)+$/g, '')
    .replace(/[^\p{L}\p{N}&'().,/+\- ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { name, qty };
}

const titleCase = (s: string): string => (s === s.toUpperCase() && /[A-Z]{3}/.test(s) ? s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : s);

export function parseBillItems(text: string): ParsedBill {
  const items: BillItem[] = [];
  let subtotal: number | undefined;
  let tax = 0;
  let tip = 0;
  let discount = 0;
  let total: number | undefined;
  let sawTax = false;
  let sawTip = false;
  let sawDiscount = false;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  lines.forEach((raw, i) => {
    let t = tail(raw);
    // A label alone, with its price on the next line.
    if (!t && /[A-Za-z]/.test(raw) && (SUBTOTAL.test(raw) || TOTAL.test(raw) || TAX.test(raw) || TIP.test(raw) || DISCOUNT.test(raw))) {
      const next = tail(lines[i + 1] ?? '');
      if (next && !next.label) t = { ...next, label: raw };
    }
    if (!t || t.minor <= 0) return;
    const label = t.label;
    if (!/[A-Za-z]{2}/.test(label) && !t.negative) return;
    if (IGNORE.test(label) && !TOTAL.test(label)) return;
    if (SUBTOTAL.test(label)) {
      subtotal = t.minor;
      return;
    }
    if (TOTAL.test(label) && !NOT_TOTAL.test(label) && !TAX.test(label) && !TIP.test(label)) {
      total = Math.max(total ?? 0, t.minor);
      return;
    }
    if (TAX.test(label) && !NOT_TAX.test(label)) {
      tax += t.minor;
      sawTax = true;
      return;
    }
    if (TIP.test(label)) {
      tip += t.minor;
      sawTip = true;
      return;
    }
    if (DISCOUNT.test(label) || (t.negative && /[A-Za-z]{2}/.test(label))) {
      discount += t.minor;
      sawDiscount = true;
      return;
    }
    if (NOT_ITEM.test(label) || /\d{5,}/.test(label)) return;
    const { name, qty } = nameAndQty(label);
    if ((name.match(/[A-Za-z]/g)?.length ?? 0) < 2) return;
    items.push({ name: titleCase(qty > 1 ? `${name} x${qty}` : name), amountMinor: t.minor });
  });
  const sum = items.reduce((a, i) => a + i.amountMinor, 0);
  const out: ParsedBill = { items };
  if (subtotal !== undefined) out.subtotalMinor = subtotal;
  if (sawTax) out.taxMinor = tax;
  if (sawTip) out.tipMinor = tip;
  if (sawDiscount) out.discountMinor = discount;
  if (total !== undefined) {
    out.totalMinor = total;
    out.gapMinor = sum + tax + tip - discount - total;
  }
  return out;
}
