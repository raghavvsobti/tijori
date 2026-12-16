import type { CurrencyCode } from '../money/money';

/**
 * A bank profile is data, not code: sender IDs plus ordered patterns.
 * Named groups: amount, merchant, last4, balance, and currency (AED, USD, INR or a symbol) when one message type names its own. Adding a bank = adding a profile + golden tests.
 */
export interface SmsPattern {
  direction: 'debit' | 'credit';
  regex: RegExp;
  /** Fixed merchant label when the message has none (e.g. "Salary"). */
  merchant?: string;
  isRefund?: boolean;
  isAtm?: boolean;
}

export interface BankProfile {
  bank: string;
  senders: string[];
  currency: CurrencyCode;
  otp: RegExp;
  promo: RegExp;
  /** Checked before the patterns: a message such as a declined payment, which names an amount but moved no money. Read as promo. */
  ignore?: RegExp;
  balanceOnly?: RegExp;
  patterns: SmsPattern[];
  /** Available balance appended to transaction messages. */
  balance?: RegExp;
}

const AMT = String.raw`(?<amount>[\d,]+(?:\.\d{1,2})?)`;

export const BANK_PROFILES: BankProfile[] = [
  {
    bank: 'Emirates NBD',
    senders: ['ENBD', 'EmiratesNBD'],
    currency: 'AED',
    otp: /\bOTP\b/i,
    promo: /cashback|offer|T&C apply|win\b/i,
    balance: new RegExp(String.raw`Avl bal AED (?<balance>[\d,]+\.\d{2})`, 'i'),
    patterns: [
      { direction: 'debit', isAtm: true, regex: new RegExp(String.raw`ATM withdrawal of AED ${AMT} with card ending (?<last4>\d{4})`, 'i') },
      { direction: 'debit', regex: new RegExp(String.raw`Purchase of AED ${AMT} at (?:POS )?(?<merchant>.+?) with card ending (?<last4>\d{4})`, 'i') },
      { direction: 'credit', merchant: 'Salary', regex: new RegExp(String.raw`Salary credit of AED ${AMT} to account (?<last4>\d{4})`, 'i') },
      { direction: 'credit', isRefund: true, regex: new RegExp(String.raw`Refund of AED ${AMT} from (?<merchant>.+?) to card (?<last4>\d{4})`, 'i') },
    ],
  },
  {
    bank: 'Mashreq',
    senders: ['Mashreq', 'MASHREQ'],
    currency: 'AED',
    otp: /\bOTP\b/i,
    promo: /cashback|offer|T&C/i,
    patterns: [{ direction: 'debit', regex: new RegExp(String.raw`Txn of ${AMT} AED done via Mashreq card xx(?<last4>\d{4}) at (?<merchant>.+?) on`, 'i') }],
  },
  {
    bank: 'Chase',
    senders: ['Chase', 'CHASE'],
    currency: 'USD',
    otp: /\b(OTP|one-time code)\b/i,
    promo: /offer|rewards bonus/i,
    balanceOnly: /available balance on account ending (?<last4>\d{4}) is \$(?<balance>[\d,]+\.\d{2})/i,
    patterns: [{ direction: 'debit', regex: new RegExp(String.raw`Chase: \$${AMT} transaction at (?<merchant>.+?) on card ending (?<last4>\d{4})`, 'i') }],
  },
  {
    bank: 'HDFC',
    senders: ['HDFCBK', 'HDFCBANK'],
    currency: 'INR',
    otp: /\bOTP\b/i,
    promo: /offer|pre-approved|loan of/i,
    balance: /Avl Bal Rs\.? ?(?<balance>[\d,]+\.\d{2})/i,
    patterns: [
      { direction: 'debit', regex: new RegExp(String.raw`Rs\.? ?${AMT} debited from a\/c \*\*(?<last4>\d{4})`, 'i') },
      { direction: 'credit', regex: new RegExp(String.raw`Rs\.? ?${AMT} credited to a\/c \*\*(?<last4>\d{4})`, 'i') },
    ],
  },
  {
    bank: 'ICICI',
    senders: ['ICICIB', 'ICICIBANK'],
    currency: 'INR',
    otp: /\bOTP\b/i,
    promo: /offer|pre-approved/i,
    patterns: [
      { direction: 'credit', regex: new RegExp(String.raw`Rs\.? ?${AMT} credited to a\/c xx(?<last4>\d{4}) on .+? towards (?<merchant>.+?)\.?$`, 'i') },
      { direction: 'debit', regex: new RegExp(String.raw`Rs\.? ?${AMT} debited from a\/c xx(?<last4>\d{4}) .*?for (?<merchant>.+?)\.?$`, 'i') },
    ],
  },
];
