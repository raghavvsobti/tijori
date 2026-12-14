/** A country's usual tax on an invoice. Every number here is a starting point: the rate on each invoice can be changed. */
export interface TaxPreset {
  code: string;
  name: string;
  currency: string;
  /** What the tax is called on paper: VAT, GST. Empty where there is no national tax on invoices. */
  taxName: string;
  /** Standard rate, in percent. 0 where there is none. */
  rate: number;
  /** What the seller's tax number is called. */
  idLabel: string;
  /** India: within a state the tax is shown as two halves, CGST and SGST. Between states it is one line, IGST. */
  split?: boolean;
}

// Standard rates as of December 2026. A reduced or zero rate may apply to what you sell: check before you send.
export const COUNTRIES: readonly TaxPreset[] = [
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED', taxName: 'VAT', rate: 5, idLabel: 'TRN' },
  { code: 'IN', name: 'India', currency: 'INR', taxName: 'GST', rate: 18, idLabel: 'GSTIN', split: true },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR', taxName: 'VAT', rate: 15, idLabel: 'VAT No.' },
  { code: 'OM', name: 'Oman', currency: 'OMR', taxName: 'VAT', rate: 5, idLabel: 'VATIN' },
  { code: 'BH', name: 'Bahrain', currency: 'BHD', taxName: 'VAT', rate: 10, idLabel: 'VAT No.' },
  { code: 'QA', name: 'Qatar', currency: 'QAR', taxName: '', rate: 0, idLabel: 'Tax No.' },
  { code: 'KW', name: 'Kuwait', currency: 'KWD', taxName: '', rate: 0, idLabel: 'Tax No.' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', taxName: 'VAT', rate: 20, idLabel: 'VAT No.' },
  { code: 'US', name: 'United States', currency: 'USD', taxName: 'Sales tax', rate: 0, idLabel: 'EIN' },
  { code: 'CA', name: 'Canada', currency: 'CAD', taxName: 'GST', rate: 5, idLabel: 'GST/HST No.' },
  { code: 'SG', name: 'Singapore', currency: 'SGD', taxName: 'GST', rate: 9, idLabel: 'GST Reg. No.' },
  { code: 'AU', name: 'Australia', currency: 'AUD', taxName: 'GST', rate: 10, idLabel: 'ABN' },
  { code: 'DE', name: 'Germany', currency: 'EUR', taxName: 'VAT', rate: 19, idLabel: 'VAT ID' },
  { code: 'FR', name: 'France', currency: 'EUR', taxName: 'VAT', rate: 20, idLabel: 'VAT ID' },
  { code: 'XX', name: 'Other', currency: 'USD', taxName: 'Tax', rate: 0, idLabel: 'Tax No.' },
];
export const presetFor = (code: string): TaxPreset => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[COUNTRIES.length - 1]!;
export const CURRENCIES: readonly string[] = [...new Set(COUNTRIES.map((c) => c.currency))];

/** Dinars and rials of the Gulf have three decimals. Everything else here has two. */
export const decimalsOf = (currency: string): number => (['OMR', 'BHD', 'KWD'].includes(currency) ? 3 : 2);

export interface Party {
  name: string;
  /** Postal address, one line per row. */
  address: string;
  email: string;
  phone: string;
  taxId: string;
}
export const emptyParty = (): Party => ({ name: '', address: '', email: '', phone: '', taxId: '' });

export interface InvoiceItem {
  desc: string;
  qty: number;
  /** Price of one, in the currency's smallest unit. */
  rate: number;
}

export type TaxMode = 'none' | 'single' | 'split';

export interface Invoice {
  id: string;
  number: string;
  /** YYYY-MM-DD */
  date: string;
  due?: string;
  country: string;
  currency: string;
  from: Party;
  to: Party;
  items: InvoiceItem[];
  taxMode: TaxMode;
  taxName: string;
  /** Percent. */
  taxRate: number;
  /** Taken off before tax, in the smallest unit. */
  discount: number;
  /** How to pay: bank, IBAN, UPI. */
  payment: string;
  notes: string;
  status: 'unpaid' | 'paid';
  paidOn?: string;
  createdAt: string;
  updatedAt: string;
}

/** Your own details, kept once and stamped on every new invoice. */
export interface InvoiceProfile {
  me: Party;
  country: string;
  payment: string;
  notes: string;
  /** Goes before the running number: INV gives INV-2026-001. */
  prefix: string;
}
export const emptyProfile = (): InvoiceProfile => ({ me: emptyParty(), country: 'AE', payment: '', notes: '', prefix: 'INV' });

export const INVOICES_KEY = 'invoices';
export const INVOICE_PROFILE_KEY = 'invoiceProfile';

export interface Totals {
  subtotal: number;
  discount: number;
  taxable: number;
  /** Each tax line as printed: one for VAT, two for CGST and SGST. */
  taxes: { label: string; amount: number }[];
  tax: number;
  total: number;
}

export const lineAmount = (it: InvoiceItem): number => Math.round(it.qty * it.rate);

const pct = (n: number): string => `${Number(n.toFixed(3))}%`;

/** Adds an invoice up. Every figure is a whole number of the smallest unit, so the lines always sum to the total. */
export function totals(inv: Pick<Invoice, 'items' | 'discount' | 'taxMode' | 'taxName' | 'taxRate'>): Totals {
  const subtotal = inv.items.reduce((s, it) => s + lineAmount(it), 0);
  const discount = Math.max(0, Math.min(inv.discount || 0, subtotal));
  const taxable = subtotal - discount;
  const rate = inv.taxMode === 'none' ? 0 : Math.max(0, inv.taxRate || 0);
  const tax = Math.round((taxable * rate) / 100);
  let taxes: Totals['taxes'] = [];
  if (inv.taxMode === 'split' && rate > 0) {
    // two equal halves. An odd smallest unit goes to the first, so the halves still add up to the tax.
    const half = Math.ceil(tax / 2);
    taxes = [
      { label: `CGST ${pct(rate / 2)}`, amount: half },
      { label: `SGST ${pct(rate / 2)}`, amount: tax - half },
    ];
  } else if (rate > 0) {
    taxes = [{ label: `${inv.taxName || 'Tax'} ${pct(rate)}`, amount: tax }];
  }
  return { subtotal, discount, taxable, taxes, tax, total: taxable + tax };
}

/** "AED 1,234.50". Rupees group the Indian way: INR 1,23,456.00. Plain letters only, so a PDF can print it. */
export function formatAmount(minor: number, currency: string): string {
  const d = decimalsOf(currency);
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const unit = 10 ** d;
  const whole = Math.floor(abs / unit).toString();
  const frac = (abs % unit).toString().padStart(d, '0');
  const grouped = currency === 'INR' && whole.length > 3 ? `${whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${whole.slice(-3)}` : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${currency} ${grouped}.${frac}`;
}

/** Reads what someone typed as an amount ("1,250.5") into the smallest unit. Not a number: 0. */
export function parseAmount(text: string, currency: string): number {
  const n = Number(text.replace(/[, ]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 10 ** decimalsOf(currency)) : 0;
}

/** The next number in the book for that year: INV-2026-001, then 002. It follows the highest one used, so a deleted invoice's number is not handed out twice by accident. */
export function nextNumber(existing: readonly Pick<Invoice, 'number'>[], prefix: string, date: string): string {
  const year = date.slice(0, 4);
  const head = `${(prefix || 'INV').trim()}-${year}-`;
  let max = 0;
  for (const inv of existing) {
    if (!inv.number.startsWith(head)) continue;
    const n = Number(inv.number.slice(head.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${head}${String(max + 1).padStart(3, '0')}`;
}

/** "14 Dec 2026" from 2026-12-14. */
export function niceDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return y && m && d ? `${d} ${names[m - 1]} ${y}` : iso;
}

/** Unpaid and past its due date. */
export const isOverdue = (inv: Invoice, today: string): boolean => inv.status === 'unpaid' && !!inv.due && inv.due < today;

/** A fresh invoice from your saved details, numbered next in the book. */
export function draftInvoice(profile: InvoiceProfile, existing: readonly Invoice[], today: string, id: string, now: string): Invoice {
  const c = presetFor(profile.country);
  return {
    id,
    number: nextNumber(existing, profile.prefix, today),
    date: today,
    country: c.code,
    currency: c.currency,
    from: { ...profile.me },
    to: emptyParty(),
    items: [{ desc: '', qty: 1, rate: 0 }],
    taxMode: c.rate > 0 ? 'single' : 'none',
    taxName: c.taxName,
    taxRate: c.rate,
    discount: 0,
    payment: profile.payment,
    notes: profile.notes,
    status: 'unpaid',
    createdAt: now,
    updatedAt: now,
  };
}

/** Everyone you have billed before, newest first, one row per name. */
export function pastClients(invoices: readonly Invoice[]): Party[] {
  const seen = new Map<string, Party>();
  for (const inv of [...invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const key = inv.to.name.trim().toLowerCase();
    if (key && !seen.has(key)) seen.set(key, inv.to);
  }
  return [...seen.values()];
}

/** The short message that goes with the PDF on WhatsApp or in an email. */
export function shareMessage(inv: Invoice): string {
  const t = totals(inv);
  const lines = [`Hi${inv.to.name ? ` ${inv.to.name.split(' ')[0]}` : ''},`, '', `Please find invoice ${inv.number} for ${formatAmount(t.total, inv.currency)}.`];
  if (inv.status === 'paid') lines.push('It is marked paid. Thank you.');
  else if (inv.due) lines.push(`It is due on ${niceDate(inv.due)}.`);
  if (inv.status !== 'paid' && inv.payment.trim()) lines.push('', 'Payment details:', inv.payment.trim());
  lines.push('', 'Thank you,', inv.from.name || '');
  return lines.join('\n').trim();
}
