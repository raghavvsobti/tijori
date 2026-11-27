import { NEW_REGIME } from './slabs';

export type Residency = 'resident' | 'nri';

export interface TaxBreakdown {
  slabs: { from: number; to: number; ratePct: number; tax: number }[];
  baseTax: number;
  /** Residents just above the rebate limit never pay more tax than the income above it. */
  marginalRelief: number;
  cess: number;
  /** Total payable in paise, rounded to the rupee. */
  total: number;
}

/** Tax on taxable INR income (paise) under the new regime. */
export function incomeTax(taxable: number, opts: { fy: string; residency: Residency }): TaxBreakdown {
  const table = NEW_REGIME[opts.fy];
  if (!table) throw new RangeError(`No slab table for FY ${opts.fy}`);
  if (opts.residency === 'resident' && taxable <= table.residentRebateUpTo) {
    return { slabs: [], baseTax: 0, marginalRelief: 0, cess: 0, total: 0 };
  }
  const slabs: TaxBreakdown['slabs'] = [];
  let from = 0;
  for (const s of table.slabs) {
    if (taxable <= from) break;
    const to = Math.min(taxable, s.upTo);
    slabs.push({ from, to, ratePct: s.ratePct, tax: Math.round(((to - from) * s.ratePct) / 100) });
    from = s.upTo;
  }
  const baseTax = slabs.reduce((a, s) => a + s.tax, 0);
  const excess = taxable - table.residentRebateUpTo;
  const marginalRelief = opts.residency === 'resident' && excess > 0 && baseTax > excess ? baseTax - excess : 0;
  const afterRelief = baseTax - marginalRelief;
  const cess = Math.round((afterRelief * table.cessPct) / 100);
  return { slabs, baseTax, marginalRelief, cess, total: Math.round((afterRelief + cess) / 100) * 100 };
}

export type TaxZone = 'green' | 'yellow' | 'orange' | 'red';

/** Colour band for the Tax screen: 0% up to 4 L, 5% to 8 L, 10% to 12 L, 15%+ above. */
export function taxZone(taxable: number): TaxZone {
  const L = 1_00_000 * 100;
  if (taxable <= 4 * L) return 'green';
  if (taxable <= 8 * L) return 'yellow';
  if (taxable <= 12 * L) return 'orange';
  return 'red';
}

export const tdsRefund = (tdsWithheld: number, taxDue: number): number => Math.max(0, tdsWithheld - taxDue);
