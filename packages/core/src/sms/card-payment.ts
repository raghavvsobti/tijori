/**
 * A credit card bill paid from a bank account: "AED 2,019.87 has been deducted from your account 012XXX93XXX01 towards
 * payment of your Credit Card ending 2119", "Payment of Rs 5,000 received towards your credit card xx4821".
 * The money moves between two of the user's own things, so it is never a spend and never needs a category.
 */
export interface CardPayment {
  /** The card's last four digits, when the message names them. */
  cardLast4?: string;
}

const PAYS_CARD =
  /\bpayment\s+(?:of|to|for|towards)\s+(?:your\s+)?(?:[A-Za-z]+\s+){0,2}credit\s*card\b|\bcredit\s*card\s+(?:bill\s+|dues?\s+)?payment\b|\bcard\s+(?:bill|dues?)\s+payment\b|\btowards\s+(?:your\s+)?(?:[A-Za-z]+\s+){0,2}credit\s*card\b/i;
const CARD_DIGITS = /credit\s*card\b[^\d]{0,24}?(?:[xX*]+\s*)?(\d{4})\b/i;

export function cardPayment(body: string): CardPayment | null {
  if (!PAYS_CARD.test(body)) return null;
  const last4 = CARD_DIGITS.exec(body)?.[1];
  return last4 ? { cardLast4: last4 } : {};
}

/** The words on an entry for a card payment: "Credit card ••2119". */
export const cardLabel = (last4?: string): string => (last4 ? `Credit card ••${last4}` : 'Credit card');
