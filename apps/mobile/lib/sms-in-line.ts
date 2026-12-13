/** What a bank message from an iPhone Shortcut became, in words. */
export function smsInLine(outcome: string): string {
  if (outcome === 'candidate') return 'Payment found. Check it in Review.';
  if (outcome === 'saved') return 'Saved to your activity.';
  if (outcome === 'balance-checked') return 'Balance checked against your account.';
  return 'Not a payment Tijori could read, or already in Tijori. Skipped.';
}
