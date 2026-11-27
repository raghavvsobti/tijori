import { subtract, sum, type CurrencyCode, type Money } from '../money/money';

export interface LedgerAssets {
  bankAndCash: Money[];
  deposits: Money[];
  holdings: Money[];
  /** Positive amounts owed on cards. */
  cardDues: Money[];
}

export interface NetWorth {
  assets: Money;
  liabilities: Money;
  total: Money;
}

/** One currency at a time. Mixing currencies throws, by design. */
export function netWorth(currency: CurrencyCode, l: LedgerAssets): NetWorth {
  const assets = sum([...l.bankAndCash, ...l.deposits, ...l.holdings], currency);
  const liabilities = sum(l.cardDues, currency);
  return { assets, liabilities, total: subtract(assets, liabilities) };
}
