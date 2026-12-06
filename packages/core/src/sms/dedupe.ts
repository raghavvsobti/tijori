import type { RawMessage } from '../ledger/types';
import { minutesBetween } from '../ledger/time';
import { senderMatches } from './parse';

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

/** One payment often arrives twice from different sources: a UPI app notification and the bank's
 *  SMS. Same account, same signed amount, a different sender, within the window = the same money.
 *  `earlier` lists what is already captured with the message it came from. */
export function isEchoFromOtherSource(
  msg: RawMessage,
  accountId: string,
  amountMinor: number,
  earlier: readonly { accountId: string; amountMinor: number; raw: RawMessage | undefined }[],
): boolean {
  return earlier.some(
    (e) =>
      e.raw !== undefined &&
      e.accountId === accountId &&
      e.amountMinor === amountMinor &&
      !senderMatches(e.raw.sender, msg.sender) &&
      Math.abs(minutesBetween(e.raw.receivedAt, msg.receivedAt)) <= DUPLICATE_WINDOW_MINUTES,
  );
}
