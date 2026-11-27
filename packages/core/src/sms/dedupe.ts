import type { RawMessage } from '../ledger/types';
import { minutesBetween } from '../ledger/time';

export const DUPLICATE_WINDOW_MINUTES = 10;

/** Same sender and identical body within the window = the bank sent it twice. */
export function isDuplicate(msg: RawMessage, recent: readonly RawMessage[]): boolean {
  return recent.some(
    (r) =>
      r.id !== msg.id &&
      r.sender === msg.sender &&
      r.body.trim() === msg.body.trim() &&
      Math.abs(minutesBetween(r.receivedAt, msg.receivedAt)) <= DUPLICATE_WINDOW_MINUTES,
  );
}
