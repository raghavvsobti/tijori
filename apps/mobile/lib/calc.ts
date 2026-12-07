/** Money maths for the return calculator. Amounts are plain rupees/dirhams (not minor units);
 *  rates are % per year. Everything runs month by month so step-ups, payouts and RDs stay exact. */

export type CalcMode = 'sip' | 'lumpsum' | 'fd' | 'rd';
export type Solve = 'value' | 'amount' | 'rate' | 'years';
export type Freq = 1 | 2 | 4 | 12;

export interface CalcInput {
  mode: CalcMode;
  /** Monthly amount for SIP and RD, one-time amount for lumpsum and FD. */
  amount: number;
  ratePct: number;
  years: number;
  /** SIP only: how much the monthly amount grows each year, in %. */
  stepUpPct?: number;
  /** FD and RD: how often interest is added. Banks in India use quarterly. */
  compounding?: Freq;
  /** FD only: 'reinvest' adds interest to the deposit, 'payout' pays it out and the deposit stays. */
  interest?: 'reinvest' | 'payout';
  payoutFreq?: Freq;
  inflationPct?: number;
}

export interface YearPoint {
  year: number;
  invested: number;
  value: number;
  /** Interest paid out so far (FD payout). */
  paidOut: number;
}

export interface CalcResult {
  invested: number;
  value: number;
  gain: number;
  gainPct: number;
  /** FD payout: interest paid each time, and in total. */
  payoutEach?: number;
  paidOut: number;
  /** Today's money value of the final amount, after inflation. */
  realValue?: number;
  /** Yearly return that turns what you put in into what you get (XIRR-like, for SIPs too). */
  cagrPct: number;
  schedule: YearPoint[];
}

const round = (x: number) => Math.round(x * 100) / 100;

/** Grows money month by month and records the end of each year. */
export function calculate(c: CalcInput): CalcResult {
  const g = grow(c);
  const total = g.value + g.paidOut;
  const yrs = Math.max(1, Math.round(c.years * 12)) / 12;
  return { ...g, cagrPct: c.mode === 'sip' || c.mode === 'rd' ? impliedRate(c, total) : g.invested ? (Math.pow(total / g.invested, 1 / yrs) - 1) * 100 : 0 };
}

function grow(c: CalcInput): Omit<CalcResult, 'cagrPct'> {
  const months = Math.max(1, Math.round(c.years * 12));
  // points for the chart and table: monthly up to a year, quarterly up to two, then yearly
  const every = months <= 12 ? 1 : months <= 24 ? 3 : 12;
  const r = c.ratePct / 100;
  let invested = 0;
  let value = 0;
  let paidOut = 0;
  const schedule: YearPoint[] = [];
  let payoutEach: number | undefined;

  if (c.mode === 'sip' || c.mode === 'lumpsum') {
    // Mutual-fund style: the yearly rate compounds monthly; SIP money goes in at the start of each month.
    const i = Math.pow(1 + r, 1 / 12) - 1;
    let monthly = c.amount;
    if (c.mode === 'lumpsum') {
      invested = c.amount;
      value = c.amount;
    }
    for (let m = 1; m <= months; m++) {
      if (c.mode === 'sip') {
        if (m > 1 && (m - 1) % 12 === 0 && c.stepUpPct) monthly *= 1 + c.stepUpPct / 100;
        invested += monthly;
        value += monthly;
      }
      value *= 1 + i;
      if (m % every === 0 || m === months) schedule.push({ year: m / 12, invested: round(invested), value: round(value), paidOut: 0 });
    }
  } else if (c.mode === 'fd') {
    const n = c.compounding ?? 4;
    invested = c.amount;
    if ((c.interest ?? 'reinvest') === 'payout') {
      const pf = c.payoutFreq ?? 4;
      // Payout FDs pay simple interest; monthly payouts are discounted slightly by banks, kept simple here.
      payoutEach = round((c.amount * r) / pf);
      value = c.amount;
      for (let m = 1; m <= months; m++) {
        if (m % (12 / pf) === 0) paidOut += (c.amount * r) / pf;
        if (m % every === 0 || m === months) schedule.push({ year: m / 12, invested: c.amount, value: c.amount, paidOut: round(paidOut) });
      }
    } else {
      for (let m = 1; m <= months; m++) {
        value = c.amount * Math.pow(1 + r / n, (n * m) / 12);
        if (m % every === 0 || m === months) schedule.push({ year: m / 12, invested: c.amount, value: round(value), paidOut: 0 });
      }
    }
  } else {
    // RD: each monthly instalment earns interest compounded `n` times a year until maturity.
    const n = c.compounding ?? 4;
    for (let m = 1; m <= months; m++) {
      invested += c.amount;
      value = 0;
      for (let k = 1; k <= m; k++) value += c.amount * Math.pow(1 + r / n, (n * (m - k + 1)) / 12);
      if (m % every === 0 || m === months) schedule.push({ year: m / 12, invested: round(invested), value: round(value), paidOut: 0 });
    }
  }

  const total = value + paidOut;
  const gain = total - invested;
  const yrs = months / 12;
  return {
    invested: round(invested),
    value: round(value),
    gain: round(gain),
    gainPct: invested ? (gain / invested) * 100 : 0,
    ...(payoutEach !== undefined ? { payoutEach } : {}),
    paidOut: round(paidOut),
    ...(c.inflationPct ? { realValue: round(total / Math.pow(1 + c.inflationPct / 100, yrs)) } : {}),
    schedule,
  };
}

/** The yearly rate at which these monthly payments reach `total` (a simple XIRR for SIP and RD). */
function impliedRate(c: CalcInput, total: number): number {
  const sip = { ...c, mode: 'sip' as const };
  return bisect((rate) => grow({ ...sip, ratePct: rate }).value, total, -50, 200) ?? c.ratePct;
}

function bisect(f: (x: number) => number, target: number, lo: number, hi: number): number | null {
  let flo = f(lo) - target;
  const fhi = f(hi) - target;
  if (flo * fhi > 0) return null;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid) - target;
    if (Math.abs(fm) < 0.005) return mid;
    if (fm * flo < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

/** What the final amount counts as: maturity plus any interest paid out. */
export const finalOf = (r: Pick<CalcResult, 'value' | 'paidOut'>) => r.value + r.paidOut;

/** Works backwards from a target final amount: the amount to invest, the rate, or the years.
 *  Null when no answer fits (say, a target below what you put in at 0%). */
export function solveFor(solve: Exclude<Solve, 'value'>, c: CalcInput, target: number): number | null {
  if (!(target > 0)) return null;
  if (solve === 'amount') {
    // Final amount grows in a straight line with the amount, so one run at 1 is enough.
    const one = finalOf(grow({ ...c, amount: 1_000_000 })) / 1_000_000;
    return one > 0 ? round(target / one) : null;
  }
  if (solve === 'rate') {
    const r = bisect((x) => finalOf(grow({ ...c, ratePct: x })), target, 0, 100);
    return r === null ? null : Math.round(r * 100) / 100;
  }
  // years: the first month the target is reached, up to 50 years
  for (let m = 1; m <= 600; m++) if (finalOf(grow({ ...c, years: m / 12 })) >= target) return m / 12;
  return null;
}

/** The same day `n` months before a YYYY-MM-DD date, without time zones. */
function monthsBack(iso: string, n: number): string {
  const total = Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 - n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}${iso.slice(7)}`;
}

/** "If I had run this SIP": buys units at the real NAV on the first trading day of each month.
 *  History is [YYYY-MM-DD, nav] oldest first. */
export function sipBacktest(history: readonly [string, number][], monthly: number, years: number): { invested: number; value: number; months: number } | null {
  if (history.length < 2) return null;
  const last = history[history.length - 1]!;
  const startIso = monthsBack(last[0], Math.round(years * 12));
  if (history[0]![0] > startIso) return null;
  let units = 0;
  let invested = 0;
  let month = '';
  for (const [d, nav] of history) {
    // one buy a month, for the months after the start month up to the latest
    if (d.slice(0, 7) <= startIso.slice(0, 7) || d.slice(0, 7) === month) continue;
    month = d.slice(0, 7);
    units += monthly / nav;
    invested += monthly;
  }
  return { invested: round(invested), value: round(units * last[1]), months: Math.round(invested / monthly) };
}

/** Yearly return of a NAV series over the last `years`, or null when the history is too short. */
export function cagrFromHistory(history: readonly [string, number][], years: number): number | null {
  if (history.length < 2) return null;
  const last = history[history.length - 1]!;
  const iso = monthsBack(last[0], Math.round(years * 12));
  const first = history.find(([d]) => d >= iso);
  if (!first || history[0]![0] > iso) return null;
  return (Math.pow(last[1] / first[1], 1 / years) - 1) * 100;
}

/** "6M", "2Y", "6Y 1M" for a period given in years. */
export function periodLabel(years: number): string {
  const m = Math.round(years * 12);
  if (m < 12) return `${m}M`;
  return m % 12 ? `${Math.floor(m / 12)}Y ${m % 12}M` : `${m / 12}Y`;
}
