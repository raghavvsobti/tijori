import type { CurrencyCode } from '../money/money';
import type { Account } from '../ledger/types';
import { BANK_PROFILES, type BankProfile, type SmsPattern } from './profiles';
import { senderMatches } from './parse';
import { UPI_PROFILES } from './upi';
import { WALLET_PROFILES } from './wallet';

/** Reads the shapes most bank alerts share, for banks with no hand-written profile:
 *  "Rs 450.00 debited from A/c XX1234 ... to SWIGGY", "Purchase of AED 95.00 at ENOC with card
 *  ending 4821", "INR 50,000 credited to your account ... Avl Bal INR 1,20,000.00". */
/** The currency is caught by name: a card in dirhams is often charged in dollars, and "USD 25.00" is not AED 25.00.
 *  The second line holds currencies Tijori does not keep. They are caught so the amount is not taken for the bank's own. */
const CUR = String.raw`(?<currency>AED|Dhs?\.?|INR|Rs\.?|₹|USD|US\$|\$|\b(?:EUR|GBP|SAR|QAR|OMR|KWD|BHD|SGD|THB|TRY|CHF|JPY|CNY|HKD|AUD|CAD|NZD|MYR|IDR|LKR|PKR|NPR|BDT|PHP|EGP|ZAR|GEL|AZN|MVR|VND|KRW|SEK|NOK|DKK|PLN|RUB)\b|€|£)`;
const AMT = String.raw`(?<amount>\d[\d,]*(?:\.\d{1,2})?)`;
const MONEY = String.raw`${CUR}\s?${AMT}`;
const STOP = String.raw`(?=\s+(?:on|with|using|via|from|ref|refno|upi|avl|available|card|a\/c|acct|thru|by|dated|at\s+\d)\b|\s*[.,;(]|\s*$)`;
/** Optional look-aheads, so the merchant and card digits are found wherever they sit. */
const MERCHANT = String.raw`(?=(?:[\s\S]*?\b(?:at|to|towards|for|info:?|VPA)\s+(?<merchant>[A-Za-z][A-Za-z0-9 &'*@._-]{1,40}?)${STOP})?)`;
const LAST4 = String.raw`(?=(?:[\s\S]*?(?:card|a\/c|acct|account|ac)\b[^\d]{0,18}(?<last4>\d{4})\b)?)`;
const AHEAD = `^${LAST4}${MERCHANT}[\\s\\S]*?`;
const DEBIT = String.raw`(?:debited|spent|withdrawn|deducted|paid|sent|purchase|payment|txn|transaction|withdrawal)`;
const CREDIT = String.raw`(?:credited|received|deposited|refunded|reversed)`;

const rx = (body: string) => new RegExp(AHEAD + body, 'i');

export const GENERIC_PATTERNS: SmsPattern[] = [
  { direction: 'debit', isAtm: true, regex: rx(String.raw`${MONEY}[\s\S]{0,60}?\b(?:ATM|cash withdrawal)\b`) },
  { direction: 'debit', isAtm: true, regex: rx(String.raw`\b(?:ATM|cash withdrawal)\b[\s\S]{0,25}?${MONEY}`) },
  { direction: 'credit', isRefund: true, regex: rx(String.raw`\b(?:refund|reversal)\b[\s\S]{0,40}?${MONEY}`) },
  { direction: 'credit', isRefund: true, regex: rx(String.raw`${MONEY}[\s\S]{0,60}?\b(?:refunded|reversed)\b`) },
  // money first, then the verb: "Rs 450.00 debited from ...", "INR 5,000 credited to ..."
  { direction: 'credit', regex: rx(String.raw`${MONEY}(?:(?!${DEBIT})[\s\S]){0,60}?\b${CREDIT}\b`) },
  { direction: 'debit', regex: rx(String.raw`${MONEY}(?:(?!${CREDIT})[\s\S]){0,60}?\b${DEBIT}\b`) },
  // verb first: "Purchase of AED 95.00 at ...", "credited with Rs 500"
  { direction: 'credit', regex: rx(String.raw`\b${CREDIT}\b[\s\S]{0,40}?${MONEY}`) },
  { direction: 'debit', regex: rx(String.raw`\b${DEBIT}\b[\s\S]{0,40}?${MONEY}`) },
];

export function genericProfile(bank: string, senders: string[], currency: CurrencyCode): BankProfile {
  return {
    bank,
    senders,
    currency,
    otp: /\b(?:OTP|one[- ]time password|verification code|passcode)\b/i,
    promo: /\b(?:offer|win|pre-?approved|loan of|discount|T&C|apply now|limited period|voucher)\b/i,
    balance: new RegExp(String.raw`(?:avl\.?\s*bal(?:ance)?|available\s+bal(?:ance)?|bal(?:ance)?\s+is)[^\d]{0,12}(?<balance>\d[\d,]*(?:\.\d{1,2})?)`, 'i'),
    patterns: GENERIC_PATTERNS,
  };
}

/** Profiles the capture pipeline should use for these accounts: the hand-written ones, each with the
 *  general patterns as a fallback, plus a general profile for any bank account none of them covers. */
export function profilesFor(accounts: readonly Account[]): BankProfile[] {
  const known = BANK_PROFILES.map((p) => ({ ...p, patterns: [...p.patterns, ...GENERIC_PATTERNS] }));
  const extra = accounts
    .filter((a) => a.kind !== 'cash' && a.smsSenders.length > 0)
    .filter((a) => !a.smsSenders.every((s) => UPI_PROFILES.some((u) => u.senders.includes(s))))
    .filter((a) => !known.some((p) => a.smsSenders.some((s) => p.senders.some((x) => senderMatches(x, s)))))
    .map((a) => genericProfile(a.institution, a.smsSenders, a.currency));
  return [...known, ...UPI_PROFILES, ...WALLET_PROFILES, ...extra];
}
