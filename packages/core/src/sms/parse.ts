import { parseAmount, type CurrencyCode, type Money } from '../money/money';
import type { RawMessage } from '../ledger/types';
import type { BankProfile } from './profiles';
import { isUpcoming } from './upcoming';

export type ParseResult =
  | {
      type: 'transaction';
      bank: string;
      direction: 'debit' | 'credit';
      amount: Money;
      merchant?: string;
      last4?: string;
      availableBalance?: Money;
      isRefund?: true;
      isAtm?: true;
    }
  | { type: 'balanceOnly'; bank: string; last4: string; availableBalance: Money }
  | { type: 'otp'; bank: string }
  | { type: 'promo'; bank: string }
  /** A debit announced for later (autopay, mandate, scheduled payment): no money moved yet. */
  | { type: 'upcoming'; bank: string }
  | { type: 'unknown'; bank: string }
  | { type: 'ignored' };

/** Reduces a sender ID to the bank's own ID: upper case, with the carrier routing prefix ("VM-",
 *  "AD-", "JD-") and the trailing category suffix ("-S", "-T") removed. India delivers HDFC as
 *  "VM-HDFCBK-S" or "AD-HDFCBK", never as the bare "HDFCBK". */
export function normalizeSender(sender: string): string {
  const s = sender.trim().toUpperCase();
  const m = /^(?:[A-Z]{2}-)?(.+?)(?:-[A-Z])?$/.exec(s);
  return m?.[1] ?? s;
}

export function senderMatches(a: string, b: string): boolean {
  return normalizeSender(a) === normalizeSender(b);
}

/** The currency a message names, as the profile's `currency` group caught it. Undefined for one Tijori does not keep. */
function currencyNamed(text: string): CurrencyCode | undefined {
  const t = text.trim().toUpperCase().replace(/\.$/, '');
  if (t === 'AED' || t === 'DH' || t === 'DHS') return 'AED';
  if (t === 'USD' || t === '$' || t === 'US$') return 'USD';
  if (t === 'INR' || t === 'RS' || t === '₹') return 'INR';
  return undefined;
}

export function findProfile(sender: string, profiles: readonly BankProfile[]): BankProfile | undefined {
  return profiles.find((p) => p.senders.some((x) => senderMatches(x, sender)));
}

export function parseBankSms(raw: RawMessage, profiles: readonly BankProfile[]): ParseResult {
  const p = findProfile(raw.sender, profiles);
  if (!p) return { type: 'ignored' };
  const body = raw.body.trim();

  if (p.otp.test(body)) return { type: 'otp', bank: p.bank };
  if (isUpcoming(body)) return { type: 'upcoming', bank: p.bank };
  if (p.ignore?.test(body)) return { type: 'promo', bank: p.bank };

  for (const pat of p.patterns) {
    const g = pat.regex.exec(body)?.groups;
    if (!g?.amount) continue;
    const currency = g.currency ? currencyNamed(g.currency) : p.currency;
    // A currency Tijori does not keep. Reading on would find another number, such as the card's limit.
    if (!currency) return { type: 'unknown', bank: p.bank };
    const result: Extract<ParseResult, { type: 'transaction' }> = {
      type: 'transaction',
      bank: p.bank,
      direction: pat.direction,
      amount: parseAmount(g.amount, currency),
    };
    const merchant = pat.merchant ?? g.merchant?.trim();
    if (merchant) result.merchant = merchant;
    if (g.last4) result.last4 = g.last4;
    const bal = p.balance?.exec(body)?.groups?.balance;
    if (bal) result.availableBalance = parseAmount(bal, p.currency);
    if (pat.isRefund) result.isRefund = true;
    if (pat.isAtm) result.isAtm = true;
    return result;
  }

  const only = p.balanceOnly?.exec(body)?.groups;
  if (only?.balance && only.last4) {
    return { type: 'balanceOnly', bank: p.bank, last4: only.last4, availableBalance: parseAmount(only.balance, p.currency) };
  }

  if (p.promo.test(body)) return { type: 'promo', bank: p.bank };
  return { type: 'unknown', bank: p.bank };
}
