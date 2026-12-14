import { textWidth, wrapText } from './helvetica';
import { formatAmount, lineAmount, niceDate, presetFor, totals, type Invoice } from './model';

/** A4 in points, the unit a PDF is measured in. */
export const PAGE = { w: 595, h: 842 };

/** One thing drawn on the paper. y is measured from the top. For text it is the baseline. */
export type Op =
  | { t: 'text'; x: number; y: number; text: string; size: number; bold?: boolean; color?: string; align?: 'l' | 'r' }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; w: number }
  | { t: 'rect'; x: number; y: number; w: number; h: number; color: string };

const INK = '#1C1A15';
const SOFT = '#6B6658';
const RULE = '#D8D2C2';
const BAND = '#F3EEDF';
const GREEN = '#17332A';
const M = 48;
const R = PAGE.w - M;

/**
 * Sets an invoice out on A4 pages as a list of things to draw. The PDF writer and the on-screen paper both
 * draw from this one list, so what you see is what is sent.
 */
export function layoutInvoice(inv: Invoice): Op[][] {
  const pages: Op[][] = [];
  let ops: Op[] = [];
  let y = 0;
  const text = (x: number, yy: number, s: string, size: number, o: { bold?: boolean; color?: string; align?: 'l' | 'r' } = {}) => {
    if (s) ops.push({ t: 'text', x, y: yy, text: s, size, ...o });
  };
  const line = (yy: number, color = RULE, w = 0.7, x1 = M, x2 = R) => ops.push({ t: 'line', x1, y1: yy, x2, y2: yy, color, w });
  const tax = presetFor(inv.country);
  const tot = totals(inv);
  const money = (n: number) => formatAmount(n, inv.currency);

  // columns of the table: description takes what is left
  const COL = { qty: 356, rate: 452, amount: R };
  const DESC_W = COL.qty - 46 - M;
  const tableHead = () => {
    ops.push({ t: 'rect', x: M, y, w: R - M, h: 24, color: GREEN });
    text(M + 10, y + 16, 'Description', 9, { bold: true, color: '#FFFFFF' });
    text(COL.qty, y + 16, 'Qty', 9, { bold: true, color: '#FFFFFF', align: 'r' });
    text(COL.rate, y + 16, 'Rate', 9, { bold: true, color: '#FFFFFF', align: 'r' });
    text(COL.amount - 10, y + 16, 'Amount', 9, { bold: true, color: '#FFFFFF', align: 'r' });
    y += 24;
  };
  const footer = () => {
    line(PAGE.h - 46);
    text(M, PAGE.h - 32, inv.from.name, 8, { color: SOFT });
    text(R, PAGE.h - 32, `${inv.number} - Page ${pages.length + 1}`, 8, { color: SOFT, align: 'r' });
  };
  const newPage = () => {
    footer();
    pages.push(ops);
    ops = [];
    y = M + 6;
  };
  const room = (need: number) => {
    if (y + need > PAGE.h - 64) {
      newPage();
      return true;
    }
    return false;
  };

  // who it is from, and what this paper is
  y = M + 14;
  const title = tot.tax > 0 ? 'TAX INVOICE' : 'INVOICE';
  text(R, y + 4, title, 22, { bold: true, color: GREEN, align: 'r' });
  const nameLines = wrapText(inv.from.name || 'Your name', 17, R - M - textWidth(title, 22, true) - 24, true);
  for (const l of nameLines) {
    text(M, y, l, 17, { bold: true, color: INK });
    y += 21;
  }
  y -= 6;
  const fromLines = [...wrapText(inv.from.address, 9.5, 250), inv.from.phone, inv.from.email, inv.from.taxId ? `${tax.idLabel}: ${inv.from.taxId}` : ''].filter(Boolean);
  let fy = y;
  for (const l of fromLines) {
    fy += 13;
    text(M, fy, l, 9.5, { color: SOFT });
  }
  // the invoice's own facts, on the right
  const facts: [string, string][] = [
    ['Invoice no.', inv.number],
    ['Date', niceDate(inv.date)],
  ];
  if (inv.due) facts.push(['Due', niceDate(inv.due)]);
  let ry = M + 34;
  for (const [k, v] of facts) {
    ry += 15;
    text(R - 110, ry, k, 9.5, { color: SOFT, align: 'r' });
    text(R, ry, v, 9.5, { bold: true, color: INK, align: 'r' });
  }
  y = Math.max(fy, ry) + 26;
  line(y - 10, INK, 1.2);

  // who it is for
  text(M, y + 6, 'Bill to', 9, { bold: true, color: SOFT });
  y += 22;
  text(M, y, inv.to.name || 'Client name', 12.5, { bold: true, color: INK });
  const toLines = [...wrapText(inv.to.address, 9.5, 280), inv.to.phone, inv.to.email, inv.to.taxId ? `${tax.idLabel}: ${inv.to.taxId}` : ''].filter(Boolean);
  for (const l of toLines) {
    y += 13;
    text(M, y, l, 9.5, { color: SOFT });
  }
  y += 24;

  // the work
  tableHead();
  inv.items.forEach((it, i) => {
    const lines = wrapText(it.desc || 'Item', 10, DESC_W);
    const h = Math.max(1, lines.length) * 13 + 12;
    if (room(h + 4)) tableHead();
    if (i % 2 === 1) ops.push({ t: 'rect', x: M, y, w: R - M, h, color: '#FAF7EE' });
    lines.forEach((l, k) => text(M + 10, y + 16 + k * 13, l, 10, { color: INK }));
    text(COL.qty, y + 16, String(Number(it.qty.toFixed(3))), 10, { color: INK, align: 'r' });
    text(COL.rate, y + 16, money(it.rate).replace(`${inv.currency} `, ''), 10, { color: INK, align: 'r' });
    text(COL.amount - 10, y + 16, money(lineAmount(it)).replace(`${inv.currency} `, ''), 10, { color: INK, align: 'r' });
    y += h;
    line(y);
  });

  // what it comes to
  const sums: [string, string][] = [['Subtotal', money(tot.subtotal)]];
  if (tot.discount > 0) sums.push(['Discount', `-${money(tot.discount)}`]);
  for (const t of tot.taxes) sums.push([t.label, money(t.amount)]);
  room(sums.length * 17 + 60);
  y += 10;
  for (const [k, v] of sums) {
    y += 17;
    text(COL.rate - 40, y, k, 10, { color: SOFT, align: 'r' });
    text(R - 10, y, v, 10, { color: INK, align: 'r' });
  }
  y += 12;
  ops.push({ t: 'rect', x: COL.qty - 60, y, w: R - (COL.qty - 60), h: 30, color: BAND });
  text(COL.rate - 40, y + 20, inv.status === 'paid' ? 'Total paid' : 'Total due', 11, { bold: true, color: INK, align: 'r' });
  text(R - 10, y + 20, money(tot.total), 12.5, { bold: true, color: GREEN, align: 'r' });
  if (inv.status === 'paid') {
    text(M, y + 21, 'PAID', 20, { bold: true, color: '#2F7A52' });
    if (inv.paidOn) text(M + 62, y + 21, `on ${niceDate(inv.paidOn)}`, 9.5, { color: SOFT });
  }
  y += 30;

  // how to pay, and anything else worth saying
  const block = (head: string, body: string) => {
    const lines = wrapText(body, 9.5, R - M);
    if (!body.trim()) return;
    room(Math.min(lines.length, 6) * 13 + 40);
    y += 30;
    text(M, y, head, 9, { bold: true, color: SOFT });
    for (const l of lines) {
      if (room(14)) y += 6;
      y += 13;
      text(M, y, l, 9.5, { color: INK });
    }
  };
  if (inv.status !== 'paid') block('Payment details', inv.payment);
  block('Notes', inv.notes);

  footer();
  pages.push(ops);
  // the page count is only known now: put "of N" on each footer
  if (pages.length > 1) for (const p of pages) for (const o of p) if (o.t === 'text' && / - Page \d+$/.test(o.text)) o.text += ` of ${pages.length}`;
  return pages;
}
