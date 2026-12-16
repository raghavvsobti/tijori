import type { BankProfile } from './profiles';
import { upiSenderFor } from './upi';

/** Google Wallet posts a notification for each tap-to-pay purchase, for example
 *  "Al Rajwa Restaurant (Raghuvanshi) AED 14.00 with Share Visa Signature Credit Card ••2119"
 *  (title, then text). Tijori reads it like a message from a fixed sender ID. The card digits at
 *  the end pick the account, so the card needs no linking. */
export const WALLET_APPS = [{ app: 'Google Wallet', sender: 'GWALLET', packages: ['com.google.android.apps.walletnfcrel'] }] as const;

export const WALLET_SENDERS: string[] = WALLET_APPS.map((a) => a.sender);

const CURRENCY = String.raw`(?<currency>AED|USD|INR|US\$|Rs\.?|₹|\$)`;
const AMOUNT = String.raw`(?<amount>\d[\d,]*(?:\.\d{1,2})?)`;
/** "••2119", "**2119", "···· 2119", "ending in 2119". */
const DIGITS = String.raw`(?:[•·*xX.]{2,}\s?|ending(?:\s+in)?\s+)(?<last4>\d{4})\b`;

export const WALLET_PROFILES: BankProfile[] = WALLET_APPS.map((a) => ({
  bank: a.app,
  senders: [a.sender],
  // Only a fallback: each notification names its own currency.
  currency: 'AED',
  otp: /\b(?:OTP|verification code)\b/i,
  // A declined or failed tap is no money spent. Card setup and offers are not payments either.
  ignore: /\b(?:declined|failed|unsuccessful|not completed|couldn'?t|could not|insufficient)\b/i,
  promo: /\b(?:offer|reward|cashback|ready to use|added to|verify|set up|pending)\b/i,
  patterns: [{ direction: 'debit', regex: new RegExp(String.raw`^\s*(?<merchant>\S.*?)\s+${CURRENCY}\s?${AMOUNT}\s+(?:paid\s+)?(?:with|using|on)\s+.*?${DIGITS}`, 'i') }],
}));

/** The sender ID for a notification from this Android package, or undefined for any other app. */
export const walletSenderFor = (pkg: string): string | undefined => WALLET_APPS.find((a) => (a.packages as readonly string[]).includes(pkg))?.sender;

/** Sender ID for any payment app Tijori reads notifications from: UPI apps and Google Wallet. */
export const notificationSenderFor = (pkg: string): string | undefined => upiSenderFor(pkg) ?? walletSenderFor(pkg);

/** The card digits a Wallet notification ends with. */
export const walletCardDigits = (body: string): string | undefined => new RegExp(DIGITS, 'i').exec(body)?.groups?.last4;
