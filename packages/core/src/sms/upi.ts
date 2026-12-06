import type { BankProfile, SmsPattern } from './profiles';

/** UPI apps post notifications, not SMS. Tijori turns each one into a message from a fixed
 *  sender ID, then reads it with this profile. The money still lives in a bank account: the user
 *  links one, which adds these sender IDs to it. */
export const UPI_APPS = [
  { app: 'Google Pay', sender: 'GPAY', packages: ['com.google.android.apps.nbu.paisa.user'] },
  { app: 'PhonePe', sender: 'PHONEPE', packages: ['com.phonepe.app'] },
  { app: 'Paytm', sender: 'PAYTM', packages: ['net.one97.paytm'] },
  { app: 'BHIM', sender: 'BHIM', packages: ['in.org.npci.upiapp'] },
] as const;

export const UPI_SENDERS: string[] = UPI_APPS.map((a) => a.sender);

const MONEY = String.raw`(?:₹|Rs\.?|INR)\s?(?<amount>\d[\d,]*(?:\.\d{1,2})?)`;
const WHO = String.raw`(?<merchant>[A-Za-z0-9][A-Za-z0-9 &'.@_-]{0,40}?)`;
const END = String.raw`(?=\s+(?:via|using|on|from|with|successfully|is|was)\b|\s*[.!,]|\s*$)`;
const rx = (s: string) => new RegExp(s, 'i');

const patterns: SmsPattern[] = [
  // money in: "PUSHKAR SHARMA paid you ₹501.00", "Received ₹500 from Rahul", "₹500 received from Rahul"
  { direction: 'credit', regex: rx(String.raw`^\s*${WHO}\s+(?:has\s+)?(?:paid|sent)\s+you\s+${MONEY}`) },
  { direction: 'credit', regex: rx(String.raw`\breceived\s+${MONEY}\s+from\s+${WHO}${END}`) },
  { direction: 'credit', regex: rx(String.raw`${MONEY}\s+(?:received|credited)\s+from\s+${WHO}${END}`) },
  // money out: "You paid ₹200 to Swiggy", "Paid ₹200 to Swiggy", "₹200 sent to Rahul", "Payment of ₹200 to Swiggy successful"
  { direction: 'debit', regex: rx(String.raw`\b(?:paid|sent)\s+${MONEY}\s+to\s+${WHO}${END}`) },
  { direction: 'debit', regex: rx(String.raw`${MONEY}\s+(?:paid|sent)\s+(?:successfully\s+)?to\s+${WHO}${END}`) },
  { direction: 'debit', regex: rx(String.raw`\bpayment\s+(?:of\s+)?${MONEY}\s+to\s+${WHO}${END}`) },
];

export const UPI_PROFILES: BankProfile[] = UPI_APPS.map((a) => ({
  bank: a.app,
  senders: [a.sender],
  currency: 'INR',
  otp: /\b(?:OTP|verification code)\b/i,
  // Cashback, rewards and payment requests are not money that moved.
  promo: /\b(?:cashback|reward|scratch card|offer|requested|request(?:ing)? money|collect request|bill (?:is )?due|recharge now|won)\b/i,
  balance: /(?!)/,
  patterns,
}));

/** The sender ID for a notification from this Android package, or undefined for any other app. */
export const upiSenderFor = (pkg: string): string | undefined => UPI_APPS.find((a) => (a.packages as readonly string[]).includes(pkg))?.sender;
