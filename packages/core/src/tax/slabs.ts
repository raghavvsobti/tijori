/**
 * Indian income-tax slabs, new regime, by financial year. Amounts in paise.
 * A new budget = a new entry here plus its tests. Source: Budget 2026 kept FY 2025-26 slabs unchanged.
 */
export interface SlabTable {
  /** Upper bound (inclusive) and rate. The last bound is Infinity. */
  slabs: { upTo: number; ratePct: number }[];
  cessPct: number;
  /** Residents pay no tax up to this taxable income (rebate). NRIs get no rebate. */
  residentRebateUpTo: number;
}

const L = 1_00_000 * 100; // one lakh rupees in paise

export const NEW_REGIME: Record<string, SlabTable> = {
  '2026-27': {
    slabs: [
      { upTo: 4 * L, ratePct: 0 },
      { upTo: 8 * L, ratePct: 5 },
      { upTo: 12 * L, ratePct: 10 },
      { upTo: 16 * L, ratePct: 15 },
      { upTo: 20 * L, ratePct: 20 },
      { upTo: 24 * L, ratePct: 25 },
      { upTo: Infinity, ratePct: 30 },
    ],
    cessPct: 4,
    residentRebateUpTo: 12 * L,
  },
};
