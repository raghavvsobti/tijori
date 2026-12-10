import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { recentNotifications, type PostedNotification } from '../modules/sms-reader';
import { useAppState } from './app-state';
import { nowLocal } from './clock';
import { NOTIF_OPENED_KEY, NOTIF_SEEN_KEY, markOpened, withStatus, type OpenedMap } from './notification-status';

export * from './notification-status';
import { usePersisted } from './persisted';
import { isTestMode } from './test-mode';

/** A few alerts for the web test build, which has no phone to log them. */
const SAMPLE: PostedNotification[] = [
  { id: 's1', title: 'Sync Zerodha and Groww', text: 'One tap to refresh your holdings.', link: 'tijori://invest-sync', at: '2026-12-10T13:30' },
  { id: 's2', title: 'New transaction', text: 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821.', link: 'tijori://prompt', at: '2026-12-10T09:12' },
  { id: 's3', title: 'Your day', text: 'You spent AED 142.30 today. Two bills due this week.', link: 'tijori://recap?period=day', at: '2026-12-09T21:00' },
  { id: 's4', title: 'Card due in 3 days', text: 'ENBD card ending 4821: AED 1,240.00 by 13 Dec.', link: 'tijori://cards', at: '2026-12-09T10:00' },
];

const read = (): PostedNotification[] => {
  const list = recentNotifications();
  return list.length || !isTestMode() ? list : SAMPLE;
};

/** The phone's alert log with each alert's status. Reads again whenever Tijori comes back to the front. */
export function useNotificationLog() {
  const { settings } = useAppState();
  const [opened, setOpened] = usePersisted<OpenedMap>(settings, NOTIF_OPENED_KEY, {});
  const [seenAt, setSeenAt] = usePersisted<string>(settings, NOTIF_SEEN_KEY, '');
  const [list, setList] = useState<PostedNotification[]>(read);
  const refresh = useCallback(() => setList(read()), []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);
  const items = withStatus(list, opened, seenAt);
  return {
    items,
    unread: items.filter((n) => n.status === 'new').length,
    refresh,
    open: (id: string, from: 'alert' | 'list') => setOpened(markOpened(opened, id, from)),
    markSeen: () => setSeenAt(nowLocal()),
  };
}
