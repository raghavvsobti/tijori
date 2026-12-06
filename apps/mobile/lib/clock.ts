const two = (n: number) => String(n).padStart(2, '0');

/** Now as the ledger stores time: local wall clock, `YYYY-MM-DDTHH:mm`, no zone. Never compare
 *  entries with `toISOString()`: that is UTC, 5.5 hours behind India, so fresh entries would be
 *  "in the future" and left out of balances. */
export function nowLocal(d = new Date()): string {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** As-of time for balances: the end of the current local minute, so an entry stamped this minute counts. */
export const balanceAsOf = (d = new Date()): string => `${nowLocal(d)}:59`;
