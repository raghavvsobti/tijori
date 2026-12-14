import { describe, expect, it } from 'vitest';
import { HELV, HELV_BOLD, pdfSafe, textWidth, wrapText } from './helvetica';
import { layoutInvoice, PAGE } from './layout';
import { COUNTRIES, draftInvoice, emptyProfile, formatAmount, isOverdue, nextNumber, parseAmount, pastClients, presetFor, shareMessage, totals, type Invoice } from './model';
import { writePdf } from './pdf';

const profile = { ...emptyProfile(), me: { name: 'Raghav Sobti', address: 'Dubai Marina\nDubai, UAE', email: 'r@example.com', phone: '+971 50 000 0000', taxId: '100123456700003' }, payment: 'Emirates NBD\nIBAN AE00 0000 0000' };
const make = (over: Partial<Invoice> = {}): Invoice => ({
  ...draftInvoice(profile, [], '2026-12-14', 'i1', '2026-12-14T10:00:00Z'),
  to: { name: 'Acme Trading LLC', address: 'Business Bay, Dubai', email: 'pay@acme.ae', phone: '971501234567', taxId: '100999' },
  items: [
    { desc: 'Website design', qty: 1, rate: 500000 },
    { desc: 'Hosting, 12 months', qty: 12, rate: 4999 },
  ],
  ...over,
});

describe('tax presets', () => {
  it('knows the standard rate and currency of each country', () => {
    expect(presetFor('AE')).toMatchObject({ currency: 'AED', taxName: 'VAT', rate: 5, idLabel: 'TRN' });
    expect(presetFor('IN')).toMatchObject({ currency: 'INR', taxName: 'GST', rate: 18, split: true });
    expect(presetFor('SA').rate).toBe(15);
    expect(presetFor('SG').rate).toBe(9);
    expect(presetFor('US').rate).toBe(0);
    expect(presetFor('nowhere').code).toBe('XX');
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
  });
});

describe('totals', () => {
  it('adds lines, takes the discount off before tax, and the parts sum to the total', () => {
    const t = totals(make({ discount: 9988 }));
    expect(t.subtotal).toBe(559988);
    expect(t.taxable).toBe(550000);
    expect(t.taxes).toEqual([{ label: 'VAT 5%', amount: 27500 }]);
    expect(t.total).toBe(577500);
  });
  it('India within a state: two halves that add up, an odd paisa goes to the first', () => {
    const t = totals(make({ taxMode: 'split', taxName: 'GST', taxRate: 18, items: [{ desc: 'x', qty: 1, rate: 10005 }] }));
    expect(t.tax).toBe(1801);
    expect(t.taxes).toEqual([
      { label: 'CGST 9%', amount: 901 },
      { label: 'SGST 9%', amount: 900 },
    ]);
    expect(t.taxes[0]!.amount + t.taxes[1]!.amount).toBe(t.tax);
  });
  it('no tax, a discount larger than the bill, and a half quantity', () => {
    expect(totals(make({ taxMode: 'none' })).taxes).toEqual([]);
    expect(totals(make({ discount: 99999999 })).total).toBe(0);
    expect(totals(make({ taxMode: 'none', items: [{ desc: 'hours', qty: 2.5, rate: 15000 }] })).total).toBe(37500);
    expect(totals(make({ taxRate: 7.5, items: [{ desc: 'x', qty: 1, rate: 10000 }] })).taxes[0]!.label).toBe('VAT 7.5%');
  });
});

describe('amounts and numbers', () => {
  it('formats by currency: two decimals, three for Gulf dinars, Indian grouping for rupees', () => {
    expect(formatAmount(123450, 'AED')).toBe('AED 1,234.50');
    expect(formatAmount(12345600, 'INR')).toBe('INR 1,23,456.00');
    expect(formatAmount(1234567, 'OMR')).toBe('OMR 1,234.567');
    expect(formatAmount(-500, 'USD')).toBe('-USD 5.00');
    expect(formatAmount(5, 'USD')).toBe('USD 0.05');
  });
  it('reads typed amounts', () => {
    expect(parseAmount('1,250.5', 'AED')).toBe(125050);
    expect(parseAmount('2.5', 'KWD')).toBe(2500);
    expect(parseAmount('abc', 'AED')).toBe(0);
  });
  it('numbers invoices by year, after the highest used', () => {
    expect(nextNumber([], 'INV', '2026-12-14')).toBe('INV-2026-001');
    expect(nextNumber([{ number: 'INV-2026-001' }, { number: 'INV-2026-007' }, { number: 'INV-2025-040' }, { number: 'custom' }], 'INV', '2026-12-14')).toBe('INV-2026-008');
    expect(nextNumber([{ number: 'INV-2026-007' }], 'RS', '2027-01-02')).toBe('RS-2027-001');
  });
  it('overdue only when unpaid and past due', () => {
    expect(isOverdue(make({ due: '2026-12-01' }), '2026-12-14')).toBe(true);
    expect(isOverdue(make({ due: '2026-12-01', status: 'paid' }), '2026-12-14')).toBe(false);
    expect(isOverdue(make({}), '2026-12-14')).toBe(false);
  });
  it('remembers clients, newest details first, one per name', () => {
    const a = make({ id: 'a', createdAt: '2026-01-01' });
    const b = make({ id: 'b', createdAt: '2026-06-01', to: { ...a.to, address: 'New office' } });
    const c = make({ id: 'c', createdAt: '2026-03-01', to: { ...a.to, name: 'Beta' } });
    expect(pastClients([a, b, c]).map((p) => [p.name, p.address])).toEqual([
      ['Acme Trading LLC', 'New office'],
      ['Beta', 'Business Bay, Dubai'],
    ]);
  });
  it('writes the message that goes with the PDF', () => {
    const m = shareMessage(make({ due: '2026-12-28' }));
    expect(m).toContain('invoice INV-2026-001 for AED 5,879.87');
    expect(m).toContain('due on 28 Dec 2026');
    expect(m).toContain('IBAN AE00');
    expect(shareMessage(make({ status: 'paid' }))).not.toContain('IBAN');
  });
});

describe('text measuring', () => {
  it('has a width for every printable character', () => {
    expect(HELV).toHaveLength(95);
    expect(HELV_BOLD).toHaveLength(95);
    expect(textWidth('0000', 10)).toBeCloseTo(22.24);
    expect(textWidth('Total', 10, true)).toBeGreaterThan(textWidth('Total', 10));
  });
  it('spells out what the built-in fonts cannot draw', () => {
    expect(pdfSafe('₹500 – “café”…')).toBe('Rs. 500 - "cafe"...');
    expect(pdfSafe('नमस्ते')).toMatch(/^\?+$/);
  });
  it('wraps to a width and cuts a word that is too long for a line', () => {
    const lines = wrapText('Design and build of the new company website, with hosting', 10, 120);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 10)).toBeLessThanOrEqual(120);
    for (const l of wrapText('A'.repeat(80), 10, 100)) expect(textWidth(l, 10)).toBeLessThanOrEqual(100);
    expect(wrapText('one\ntwo', 10, 200)).toEqual(['one', 'two']);
  });
});

describe('the paper', () => {
  it('lays out one page with the facts on it, everything inside the page', () => {
    const pages = layoutInvoice(make({ due: '2026-12-28' }));
    expect(pages).toHaveLength(1);
    const words = pages[0]!.flatMap((o) => (o.t === 'text' ? [o.text] : []));
    for (const w of ['TAX INVOICE', 'Raghav Sobti', 'Acme Trading LLC', 'INV-2026-001', '14 Dec 2026', '28 Dec 2026', 'Website design', 'VAT 5%', 'AED 5,879.87', 'Total due', 'TRN: 100123456700003', 'Payment details'])
      expect(words).toContain(w);
    for (const o of pages[0]!) {
      if (o.t === 'text') {
        const left = o.align === 'r' ? o.x - textWidth(o.text, o.size, !!o.bold) : o.x;
        expect(left).toBeGreaterThanOrEqual(40);
        expect(left + textWidth(o.text, o.size, !!o.bold)).toBeLessThanOrEqual(PAGE.w - 40);
        expect(o.y).toBeLessThan(PAGE.h - 20);
      }
    }
  });
  it('says INVOICE when there is no tax, and PAID when paid', () => {
    const words = layoutInvoice(make({ taxMode: 'none', status: 'paid', paidOn: '2026-12-20' }))[0]!.flatMap((o) => (o.t === 'text' ? [o.text] : []));
    expect(words).toContain('INVOICE');
    expect(words).toContain('PAID');
    expect(words).toContain('Total paid');
    expect(words).not.toContain('Payment details');
  });
  it('runs on to more pages when the list is long, with the table head repeated', () => {
    const pages = layoutInvoice(make({ items: Array.from({ length: 70 }, (_, i) => ({ desc: `Line ${i + 1}`, qty: 1, rate: 100 })) }));
    expect(pages.length).toBeGreaterThan(1);
    // every page that carries lines of the list has the head over them
    for (const p of pages) if (p.some((o) => o.t === 'text' && /^Line \d+$/.test(o.text))) expect(p.some((o) => o.t === 'text' && o.text === 'Description')).toBe(true);
    expect(pages[0]!.some((o) => o.t === 'text' && o.text.endsWith(`Page 1 of ${pages.length}`))).toBe(true);
    for (const p of pages) for (const o of p) if (o.t === 'text') expect(o.y).toBeLessThan(PAGE.h - 20);
  });
});

describe('the PDF file', () => {
  const pdf = (inv: Invoice) => new TextDecoder('latin1').decode(writePdf(layoutInvoice(inv), { title: inv.number, author: inv.from.name }));
  it('is a well-formed PDF whose cross-reference table points at every object', () => {
    const file = pdf(make());
    expect(file.startsWith('%PDF-1.4')).toBe(true);
    expect(file.trimEnd().endsWith('%%EOF')).toBe(true);
    const xrefAt = Number(/startxref\n(\d+)/.exec(file)![1]);
    expect(file.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const rows = file
      .slice(xrefAt)
      .split('\n')
      .slice(3)
      .filter((r) => / n $/.test(r));
    rows.forEach((r, i) => expect(file.slice(Number(r.slice(0, 10)), Number(r.slice(0, 10)) + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(file).toContain('/BaseFont /Helvetica-Bold');
    expect(file).toContain('(Acme Trading LLC) Tj');
    expect(file).toContain('/Count 1');
  });
  it('states each stream length exactly and escapes brackets in text', () => {
    const file = pdf(make({ notes: 'Thanks (again) \\ bye' }));
    for (const m of file.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) expect(m[2]!.length).toBe(Number(m[1]));
    expect(file).toContain('(Thanks \\(again\\) \\\\ bye) Tj');
  });
  it('has one page object per page of a long invoice', () => {
    const inv = make({ items: Array.from({ length: 70 }, (_, i) => ({ desc: `Line ${i + 1}`, qty: 1, rate: 100 })) });
    expect(pdf(inv)).toContain(`/Count ${layoutInvoice(inv).length}`);
  });
});
