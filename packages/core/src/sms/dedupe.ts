import type { RawMessage } from '../ledger/types';
import { minutesBetween } from '../ledger/time';
import { senderMatches } from './parse';

export const DUPLICATE_WINDOW_MINUTES = 10;

/** Same sender and identical body within the window = the bank sent it twice. */
export function isDuplicate(msg: RawMessage, recent: readonly RawMessage[]): boolean {
  return recent.some((r) => r.id !== msg.id && r.sender === msg.sender && r.body.trim() === msg.body.trim() && Math.abs(minutesBetween(r.receivedAt, msg.receivedAt)) <= DUPLICATE_WINDOW_MINUTES);
}

/** One payment often arrives twice from different sources: a UPI app notification and the bank's
 *  SMS. Same account, same signed amount, a different sender, within the window = the same money.
 *  Returns the id of the earlier message it repeats. `alreadyMatched` holds ids that have absorbed
 *  an echo before: each capture absorbs one, so two real ₹1 payments plus their two bank SMS stay
 *  two payments. */
/** Minutes within which one bank's two differently worded messages about the same amount are one payment. */
export const SAME_BANK_ECHO_MINUTES = 5;

/** The wording with numbers taken out: two payments of one kind share it, a bank's two messages about one payment do not. */
const template = (body: string): string =>
  body
    .toLowerCase()
    .replace(/[\d.,]+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();

/** The balance a message quotes, if any. */
export function quotedBalance(body: string): string | undefined {
  return /bal(?:ance)?\b[^\d]{0,40}([\d,]+(?:\.\d+)?)/i.exec(body)?.[1]?.replace(/,/g, '');
}

/**
 * Some banks send two messages for one payment, such as Liv's "Fund Transfer through Liv" and its
 * "has been debited from your account". Same sender, same account and amount, minutes apart, worded
 * differently, and not quoting two different balances: the same money.
 */
function sameBankEcho(msg: RawMessage, earlier: RawMessage): boolean {
  if (!senderMatches(earlier.sender, msg.sender) || earlier.body.trim() === msg.body.trim()) return false;
  if (Math.abs(minutesBetween(earlier.receivedAt, msg.receivedAt)) > SAME_BANK_ECHO_MINUTES) return false;
  if (template(earlier.body) === template(msg.body)) return false;
  const a = quotedBalance(earlier.body);
  const b = quotedBalance(msg.body);
  return !(a && b && a !== b);
}

export function findEchoSource(
  msg: RawMessage,
  accountId: string,
  amountMinor: number,
  earlier: readonly { accountId: string; amountMinor: number; raw: RawMessage | undefined }[],
  alreadyMatched: ReadonlySet<string> = new Set(),
): string | undefined {
  return earlier.find(
    (e) =>
      e.raw !== undefined &&
      !alreadyMatched.has(e.raw.id) &&
      e.accountId === accountId &&
      e.amountMinor === amountMinor &&
      ((!senderMatches(e.raw.sender, msg.sender) && Math.abs(minutesBetween(e.raw.receivedAt, msg.receivedAt)) <= DUPLICATE_WINDOW_MINUTES) || sameBankEcho(msg, e.raw)),
  )?.raw?.id;
}
