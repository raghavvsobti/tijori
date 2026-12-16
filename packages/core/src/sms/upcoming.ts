/**
 * A payment that has not happened yet: an autopay or UPI mandate notice, a scheduled debit, a
 * reminder. "INR 938.90 will be debited", "Autopay payment of ₹938.90 ... is scheduled for Dec 18".
 * The money is still in the account, so Tijori does not count it. The real debit message comes on the day.
 */
export const UPCOMING = new RegExp(
  [
    String.raw`\bwill\s+be\s+(?:auto[- ]?)?(?:debited|deducted|charged|paid|processed|collected)\b`,
    String.raw`\bto\s+be\s+(?:debited|deducted|charged)\b`,
    String.raw`\b(?:is|are|has\s+been)\s+scheduled\b`,
    String.raw`\bscheduled\s+(?:for|on)\b`,
    String.raw`\bupcoming\b`,
    String.raw`\bpre-?debit\b`,
    String.raw`\bpayment\s+reminder\b`,
  ].join('|'),
  'i',
);

export const isUpcoming = (body: string): boolean => UPCOMING.test(body);
