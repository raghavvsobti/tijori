import type { PostedNotification } from '../modules/sms-reader/src/SmsReader.types';
import { nowLocal } from './clock';

/** Which alerts were opened, and how: from the phone's alert, or from the list in the app. */
export const NOTIF_OPENED_KEY = 'notifOpened';
/** When the list was last looked at. Anything newer counts as unread. */
export const NOTIF_SEEN_KEY = 'notifSeenAt';

export type OpenedMap = Record<string, { at: string; from: 'alert' | 'list' }>;
export type NotifStatus = 'opened' | 'seen' | 'new';

export interface LoggedNotification extends PostedNotification {
  status: NotifStatus;
  openedAt?: string;
  openedFrom?: 'alert' | 'list';
}

/** Puts each alert's status on it: opened (tapped, there or here), seen (shown in the list but not opened) or new. */
export function withStatus(list: readonly PostedNotification[], opened: OpenedMap, seenAt: string): LoggedNotification[] {
  return list.map((n) => {
    const o = opened[n.id];
    if (o) return { ...n, status: 'opened', openedAt: o.at, openedFrom: o.from };
    return { ...n, status: seenAt && n.at <= seenAt ? 'seen' : 'new' };
  });
}

/** Turns an alert's link into an app path: tijori://recap?period=day becomes /recap?period=day. */
export function linkPath(link: string): string {
  const rest = link.replace(/^tijori:\/\/\/?/, '');
  return rest ? `/${rest}` : '/';
}

/** Adds one open to the map. The first open wins, so "opened from the alert" is never overwritten by a later look. */
export const markOpened = (opened: OpenedMap, id: string, from: 'alert' | 'list', at: string = nowLocal()): OpenedMap => (opened[id] ? opened : { ...opened, [id]: { at, from } });
