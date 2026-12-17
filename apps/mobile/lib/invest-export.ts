import type { CurrencyCode, IsoDate } from '@tijori/core';
import { dayMonthYear } from './calendar';
import { fundKey, isEtf } from './holdings';
import { depositHeld, depositMaturity, depositNow, type Deposit, type Sip, type Stock } from './investments';
import { foldRows, fundGroups, fundRow, stockRow, type HoldingRow } from './portfolio';
import { VERDICT_WORD, type HoldingCheck } from './guidance';
import { workbook, type Cell, type Look, type Sheet } from './xlsx';

/** One line per holding, the way the Investments and AI guidance screens count them: a fund held in a folio and in demat is one line. */
export function holdingLines(stocks: readonly Stock[], sips: readonly Sip[]): HoldingRow[] {
  const groups = fundGroups(sips, fundKey);
  const funds = foldRows(
    sips.map((f) => fundRow(f)),
    (r) => groups.get(r.id) ?? r.id,
  );
  return [...stocks.map(stockRow), ...funds].filter((r) => r.current > 0 || r.invested > 0);
}

export type Kind = 'Share' | 'ETF' | 'Fund';

const ETF_CATEGORY: [RegExp, string][] = [
  [/JUNIOR|NEXT\s*50/i, 'Index: Next 50'],
  [/BANK/i, 'Index: Bank Nifty'],
  [/^ITBEES|NIFTY\s*IT\b/i, 'Index: IT'],
  [/GOLD/i, 'Gold'],
  [/SILVER/i, 'Silver'],
  [/NIFTY|SENSEX|N50|BEES/i, 'Index: Nifty 50'],
];

const FUND_CATEGORY: [RegExp, string][] = [
  [/large\s*(&|and)?\s*mid/i, 'Large and mid cap fund'],
  [/small\s*cap/i, 'Small cap fund'],
  [/mid\s*cap/i, 'Mid cap fund'],
  [/flexi\s*cap/i, 'Flexi cap fund'],
  [/multi\s*cap/i, 'Multi cap fund'],
  [/multi\s*asset/i, 'Multi asset fund'],
  [/elss|tax\s*saver/i, 'Tax saver fund (ELSS)'],
  [/gold|silver/i, 'Gold and silver fund'],
  [/liquid|overnight|money\s*market|debt|bond|gilt|duration|credit|corporate|banking\s*(&|and)\s*psu|income/i, 'Debt fund'],
  [/hybrid|balanced|arbitrage|equity\s*savings/i, 'Hybrid fund'],
  [/next\s*50/i, 'Index: Next 50'],
  [/index|nifty|sensex|etf|fof|bees/i, 'Index fund'],
  [/large\s*cap|bluechip|blue\s*chip|focused|value|contra|dividend/i, 'Large cap and other equity fund'],
];

/** Tata group tickers, so they sit together the way people usually track them. */
const TATA = /^(TATA|TMPV|TMCV|TCS$|TITAN$|TRENT$|VOLTAS$|INDHOTEL$|NELCO$|RALLIS$|TEJASNET$)/i;

export interface Labels {
  type: Kind;
  category: string;
  group: string;
}

/** Type, category and group for one holding, worked out from its name and ticker. */
export function labelsFor(r: Pick<HoldingRow, 'kind' | 'name' | 'code' | 'currency'>): Labels {
  if (r.kind === 'stock') {
    if (isEtf(r.name) || isEtf(r.code) || /(BEES|ETF|IETF)$/i.test(r.code)) {
      const category = ETF_CATEGORY.find(([re]) => re.test(r.code) || re.test(r.name))?.[1] ?? 'ETF';
      return { type: 'ETF', category, group: /Gold|Silver/.test(category) ? 'Gold and silver' : 'Index ETFs and funds' };
    }
    if (TATA.test(r.code)) return { type: 'Share', category: 'Tata group', group: 'Shares: Tata group' };
    return { type: 'Share', category: 'Share', group: 'Shares: others' };
  }
  const category = FUND_CATEGORY.find(([re]) => re.test(r.name))?.[1] ?? 'Other fund';
  const group = /^Index/.test(category)
    ? 'Index ETFs and funds'
    : /Small|Mid cap/.test(category) && !/Large/.test(category)
      ? 'Mid and small cap funds'
      : /Flexi|Multi/.test(category)
        ? 'Flexi cap and multi asset funds'
        : /Gold/.test(category)
          ? 'Gold and silver'
          : /Debt/.test(category)
            ? 'Debt funds'
            : 'Other funds';
  return { type: 'Fund', category, group };
}

/** Order of the groups in the summary. */
const GROUP_ORDER = ['Index ETFs and funds', 'Mid and small cap funds', 'Flexi cap and multi asset funds', 'Other funds', 'Debt funds', 'Gold and silver', 'Shares: Tata group', 'Shares: others'];

const SYMBOL: Partial<Record<CurrencyCode, string>> = { INR: '₹', USD: '$', AED: 'AED ' };
const symbol = (c: CurrencyCode) => SYMBOL[c] ?? `${c} `;
const moneyFormat = (c: CurrencyCode) => `"${symbol(c)}"#,##0;-"${symbol(c)}"#,##0;"-"`;
const PCT = '0.0%;-0.0%;"-"';

const BLUE = '0000FF';
const GREY = '666666';
const HEAD: Look = { bold: true, color: 'FFFFFF', fill: '1F3A93' };
const TOTAL = 'E8ECF8';
const TREND_FILL: Record<string, string> = { Rising: 'C8F2E6', Mixed: 'FFF3B0', Falling: 'FFD3CC' };

const t = (v: string, look?: Look): Cell => (look ? { v, look } : { v });
const ref = (sheet: string) => `'${sheet.replace(/'/g, "''")}'!`;
const rupees = (minor: number) => Math.round(minor) / 100;
const div = (a: number, b: number) => (b === 0 ? 0 : a / b);

export interface ExportInput {
  stocks: readonly Stock[];
  sips: readonly Sip[];
  deposits: readonly Deposit[];
  /** Results of the AI guidance check, when the user ran it today. */
  checks?: readonly HoldingCheck[] | null;
  today: IsoDate;
}

/** The workbook as sheets: one Holdings sheet per currency, then Summary, Fixed deposits and Notes. */
export function investmentSheets(input: ExportInput): Sheet[] {
  const lines = holdingLines(input.stocks, input.sips);
  const byId = new Map((input.checks ?? []).map((c) => [c.id, c]));
  const currencies = [...new Set([...lines.map((r) => r.currency), ...input.deposits.map((d) => d.currency)])].sort((a, b) => (a === 'INR' ? -1 : b === 'INR' ? 1 : a.localeCompare(b)));
  const holdingCurrencies = currencies.filter((c) => lines.some((r) => r.currency === c));
  const many = holdingCurrencies.length > 1;
  const date = dayMonthYear(input.today);
  const checked = !!input.checks;
  const sheets: Sheet[] = [];

  // Totals per currency, for the summary.
  const totals = new Map<CurrencyCode, { sheet: string; first: number; last: number; rows: (HoldingRow & Labels)[]; invested: number; current: number }>();

  for (const c of holdingCurrencies) {
    const name = many ? `Holdings ${c}` : 'Holdings';
    const rows = lines
      .filter((r) => r.currency === c)
      .map((r) => ({ ...r, ...labelsFor(r) }))
      .sort((a, b) => b.current - a.current);
    const money: Look = { format: moneyFormat(c), border: true };
    const input$: Look = { ...money, color: BLUE };
    const pct: Look = { format: PCT, border: true };
    const cell: Look = { border: true };
    const first = 5;
    const last = first + rows.length - 1;
    const totalRow = last + 1;
    const invested = rows.reduce((s, r) => s + rupees(r.invested), 0);
    const current = rows.reduce((s, r) => s + rupees(r.current), 0);
    totals.set(c, { sheet: name, first, last, rows, invested, current });
    const s = symbol(c).trim();

    const body = rows.map((r, i): Cell[] => {
      const n = first + i;
      const inv = rupees(r.invested);
      const cur = rupees(r.current);
      const check = byId.get(r.id);
      const trend = !checked ? 'Not checked' : !check?.tech ? 'No price data' : VERDICT_WORD[check.verdict];
      const units = r.units ? `${Number(r.units.toFixed(4)).toLocaleString('en-IN')} units. ` : '';
      const note = `${units}${check ? check.reasons.slice(0, 2).join(' ') : ''}`.trim();
      return [
        t(r.kind === 'stock' ? r.code || r.name : r.name, cell),
        t(r.type, cell),
        t(r.category, cell),
        t(r.group, cell),
        { v: inv, look: input$ },
        { v: cur, look: input$ },
        { f: `F${n}-E${n}`, v: cur - inv, look: money },
        { f: `IF(E${n}=0,0,G${n}/E${n})`, v: div(cur - inv, inv), look: pct },
        { f: `F${n}/$F$${totalRow}`, v: div(cur, current), look: pct },
        t(trend, { border: true, fill: TREND_FILL[trend] ?? 'EEEEEE' }),
        t(note, cell),
      ];
    });

    const tot: Look = { bold: true, fill: TOTAL };
    sheets.push({
      name,
      freezeRows: 4,
      ...(rows.length ? { filter: `A4:K${last}` } : {}),
      widths: [46, 8, 22, 30, 14, 16, 13, 9, 10, 14, 70],
      rows: [
        [t(`My investments (${c})`, { bold: true, size: 14 })],
        [t(`Values from Tijori on ${date}. ${checked ? 'Price trend comes from the AI guidance check.' : 'Price trend: run the check in AI guidance first.'} This is not financial advice.`, { color: GREY })],
        [],
        ['Holding', 'Type', 'Category', 'Group', `Invested (${s})`, `Current value (${s})`, `Gain (${s})`, 'Gain %', 'Weight %', 'Price trend', 'Note'].map((h) => t(h, HEAD)),
        ...body,
        [
          t('Total', tot),
          { look: tot },
          { look: tot },
          { look: tot },
          { f: `SUM(E${first}:E${last})`, v: invested, look: { ...tot, format: moneyFormat(c) } },
          { f: `SUM(F${first}:F${last})`, v: current, look: { ...tot, format: moneyFormat(c) } },
          { f: `F${totalRow}-E${totalRow}`, v: current - invested, look: { ...tot, format: moneyFormat(c) } },
          { f: `IF(E${totalRow}=0,0,G${totalRow}/E${totalRow})`, v: div(current - invested, invested), look: { ...tot, format: PCT } },
          { f: `SUM(I${first}:I${last})`, v: rows.length ? 1 : 0, look: { ...tot, format: PCT } },
          { look: tot },
          { look: tot },
        ],
        [],
        [t('Blue numbers come from Tijori. Other columns are formulas.', { color: GREY })],
      ],
    });
  }

  // Fixed deposits and RDs.
  const depName = 'Fixed deposits';
  const deps = [...input.deposits].sort((a, b) => a.currency.localeCompare(b.currency) || depositMaturity(depositNow(a, input.today).term).maturesOn.localeCompare(depositMaturity(depositNow(b, input.today).term).maturesOn));
  const depFirst = 5;
  const depLast = depFirst + deps.length - 1;
  if (deps.length) {
    sheets.push({
      name: depName,
      freezeRows: 4,
      filter: `A4:I${depLast}`,
      widths: [26, 6, 9, 16, 8, 14, 14, 18, 8],
      rows: [
        [t('Fixed deposits and RDs', { bold: true, size: 14 })],
        [t(`From Tijori on ${date}. For an RD, "Put in so far" counts the months paid till today.`, { color: GREY })],
        [],
        ['Bank', 'Type', 'Currency', 'Put in so far', 'Rate %', 'Started', 'Matures on', 'Value at maturity', 'Ref'].map((h) => t(h, HEAD)),
        ...deps.map((d): Cell[] => {
          const now = depositNow(d, input.today).term;
          const m = depositMaturity(now);
          const money: Look = { format: moneyFormat(d.currency), border: true, color: BLUE };
          return [
            t(d.bank, { border: true }),
            t(d.kind, { border: true }),
            t(d.currency, { border: true }),
            { v: rupees(depositHeld(now, input.today)), look: money },
            { v: d.ratePct / 100, look: { format: '0.00%', border: true } },
            t(dayMonthYear(now.startOn), { border: true }),
            t(dayMonthYear(m.maturesOn), { border: true }),
            { v: rupees(m.maturityValue.minor), look: money },
            t(d.ref ?? '', { border: true }),
          ];
        }),
      ],
    });
  }

  // Summary by group, by type, and market money against deposits.
  const sum: (Cell | null)[][] = [];
  for (const c of currencies) {
    const tot = totals.get(c);
    const fds = deps.filter((d) => d.currency === c).reduce((s, d) => s + rupees(depositHeld(depositNow(d, input.today).term, input.today)), 0);
    const money: Look = { format: moneyFormat(c) };
    const s = symbol(c).trim();
    if (sum.length) sum.push([], []);
    sum.push([t(currencies.length > 1 ? `Summary (${c})` : 'Summary by group', { bold: true, size: 14 })], []);
    if (tot) {
      const h = ref(tot.sheet);
      const rng = (colL: string) => `${h}$${colL}$${tot.first}:$${colL}$${tot.last}`;
      sum.push(['Group', 'Holdings', `Invested (${s})`, `Current value (${s})`, `Gain (${s})`, 'Gain %', 'Weight %'].map((x) => t(x, HEAD)));
      const groups = [...new Set(tot.rows.map((r) => r.group))].sort((a, b) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b));
      const top = sum.length + 1;
      const totalAt = top + groups.length;
      for (const g of groups) {
        const n = sum.length + 1;
        const list = tot.rows.filter((r) => r.group === g);
        const inv = list.reduce((x, r) => x + rupees(r.invested), 0);
        const cur = list.reduce((x, r) => x + rupees(r.current), 0);
        sum.push([
          t(g),
          { f: `COUNTIF(${rng('D')},A${n})`, v: list.length },
          { f: `SUMIFS(${rng('E')},${rng('D')},A${n})`, v: inv, look: money },
          { f: `SUMIFS(${rng('F')},${rng('D')},A${n})`, v: cur, look: money },
          { f: `D${n}-C${n}`, v: cur - inv, look: money },
          { f: `IF(C${n}=0,0,E${n}/C${n})`, v: div(cur - inv, inv), look: { format: PCT } },
          { f: `IF($D$${totalAt}=0,0,D${n}/$D$${totalAt})`, v: div(cur, tot.current), look: { format: PCT } },
        ]);
      }
      const b: Look = { bold: true };
      sum.push([
        t('Total', b),
        { f: `SUM(B${top}:B${totalAt - 1})`, v: tot.rows.length, look: b },
        { f: `SUM(C${top}:C${totalAt - 1})`, v: tot.invested, look: { ...money, bold: true } },
        { f: `SUM(D${top}:D${totalAt - 1})`, v: tot.current, look: { ...money, bold: true } },
        { f: `D${totalAt}-C${totalAt}`, v: tot.current - tot.invested, look: { ...money, bold: true } },
        { f: `IF(C${totalAt}=0,0,E${totalAt}/C${totalAt})`, v: div(tot.current - tot.invested, tot.invested), look: { format: PCT, bold: true } },
        { f: `SUM(G${top}:G${totalAt - 1})`, v: 1, look: { format: PCT, bold: true } },
        { f: `IF(ABS(D${totalAt}-${h}F${tot.last + 1})<1,"Matches Holdings total","Check groups")`, v: 'Matches Holdings total', look: b },
      ]);
      sum.push([], [t('By type', b)]);
      for (const k of ['Share', 'ETF', 'Fund'] as const) {
        const cur = tot.rows.filter((r) => r.type === k).reduce((x, r) => x + rupees(r.current), 0);
        if (!cur) continue;
        const n = sum.length + 1;
        sum.push([t(k), null, null, { f: `SUMIFS(${rng('F')},${rng('B')},A${n})`, v: cur, look: money }, null, null, { f: `IF($D$${totalAt}=0,0,D${n}/$D$${totalAt})`, v: div(cur, tot.current), look: { format: PCT } }]);
      }
    }
    if (fds) {
      const b: Look = { bold: true };
      const d = ref(depName);
      sum.push([], [t('Market money and fixed deposits', b)]);
      const mRow = sum.length + 1;
      const market = tot?.current ?? 0;
      sum.push([t('Shares, funds and ETFs'), null, null, { v: market, look: { ...money, color: BLUE } }, null, null, { f: `IF(D${mRow + 2}=0,0,D${mRow}/D${mRow + 2})`, v: div(market, market + fds), look: { format: PCT } }]);
      sum.push([
        t('Fixed deposits and RDs'),
        null,
        null,
        { f: `SUMIFS(${d}$D$${depFirst}:$D$${depLast},${d}$C$${depFirst}:$C$${depLast},"${c}")`, v: fds, look: money },
        null,
        null,
        { f: `IF(D${mRow + 2}=0,0,D${mRow + 1}/D${mRow + 2})`, v: div(fds, market + fds), look: { format: PCT } },
      ]);
      sum.push([t('Total', b), null, null, { f: `D${mRow}+D${mRow + 1}`, v: market + fds, look: { ...money, bold: true } }, null, null, { f: `G${mRow}+G${mRow + 1}`, v: 1, look: { format: PCT, bold: true } }]);
    }
  }
  sheets.splice(holdingCurrencies.length, 0, { name: 'Summary', widths: [34, 10, 15, 17, 14, 10, 11, 24], rows: sum });

  const notes = [
    `Made by Tijori on ${date}. Values are the latest prices and NAVs Tijori has for your shares, ETFs and funds.`,
    'Holdings sheets: one line per holding. A fund you hold in two places (a folio and demat) is one line.',
    'Type, category and group come from the name of each holding. Change them in the sheet if one is wrong. The summary follows.',
    checked
      ? 'Price trend: Tijori compared each price with its 50 day and 200 day average, its high this year and its change in a year. Rising means most signs look good. Mixed means some good, some not. Falling means look at it first.'
      : 'Price trend: open AI guidance in Tijori and tap the check button, then export again to fill this column.',
    deps.length ? 'Fixed deposits are on their own sheet. They are not in the Holdings totals.' : '',
    'This file is for your own records. It is not financial advice.',
  ].filter(Boolean);
  sheets.push({ name: 'Notes', widths: [110], rows: [[t('Notes', { bold: true, size: 14 })], ...notes.map((n) => [t(n, { wrap: true })])] });
  return sheets;
}

/** The .xlsx bytes for the investments export. */
export const investmentWorkbook = (input: ExportInput): Uint8Array => workbook(investmentSheets(input));

/** File name for the export, for example `Tijori investments 17 Dec 2026.xlsx`. */
export const exportFileName = (today: IsoDate): string => `Tijori investments ${dayMonthYear(today)}.xlsx`;
