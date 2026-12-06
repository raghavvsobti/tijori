import { money, type Money } from '../money/money';
import type { IsoDate } from '../ledger/types';
import { addMonths, daysBetween } from '../ledger/time';

export type DepositType = 'NRE' | 'NRO' | 'Local';

export interface FixedDeposit {
  principal: Money;
  ratePct: number;
  compoundingPerYear: number;
  startOn: IsoDate;
  termMonths: number;
  type: DepositType;
}

/** TDS on interest by deposit type. NRE is exempt; NRO is 30% + 4% cess. Local uses the resident 10%. */
export const TDS_PCT: Record<DepositType, number> = { NRE: 0, NRO: 31.2, Local: 10 };

export interface Maturity {
  maturesOn: IsoDate;
  maturityValue: Money;
  interest: Money;
  tds: Money;
  netReturn: Money;
}

export function fdMaturity(fd: FixedDeposit): Maturity {
  const n = fd.compoundingPerYear;
  const years = fd.termMonths / 12;
  const value = Math.round(fd.principal.minor * (1 + fd.ratePct / 100 / n) ** (n * years));
  const interest = value - fd.principal.minor;
  const tds = Math.round((interest * TDS_PCT[fd.type]) / 100);
  const c = fd.principal.currency;
  return {
    maturesOn: addMonths(fd.startOn, fd.termMonths),
    maturityValue: money(value, c),
    interest: money(interest, c),
    tds: money(tds, c),
    netReturn: money(interest - tds, c),
  };
}

export const daysToMaturity = (fd: FixedDeposit, today: IsoDate): number => daysBetween(today, addMonths(fd.startOn, fd.termMonths));

export interface RecurringDeposit {
  monthly: Money;
  ratePct: number;
  startOn: IsoDate;
  termMonths: number;
  type: DepositType;
}

/** Indian banks' RD formula: each monthly instalment compounds quarterly for the months it stays
 *  in. The first instalment stays the whole term, the last stays one month. */
export function rdMaturity(rd: RecurringDeposit): Maturity {
  const c = rd.monthly.currency;
  let value = 0;
  for (let k = rd.termMonths; k >= 1; k--) value += rd.monthly.minor * (1 + rd.ratePct / 400) ** ((4 * k) / 12);
  const total = Math.round(value);
  const paid = rd.monthly.minor * rd.termMonths;
  const interest = total - paid;
  const tds = Math.round((interest * TDS_PCT[rd.type]) / 100);
  return { maturesOn: addMonths(rd.startOn, rd.termMonths), maturityValue: money(total, c), interest: money(interest, c), tds: money(tds, c), netReturn: money(interest - tds, c) };
}
