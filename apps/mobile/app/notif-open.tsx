import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { linkPath, useNotificationLog } from '../lib/notification-log';
import { useTheme } from '../lib/theme';

/** Where every alert tap lands first (tijori://notif-open?id=…&to=…): marks the alert opened, then goes on to its own screen. */
export default function NotificationOpen() {
  const { id, to } = useLocalSearchParams<{ id?: string; to?: string }>();
  const { p } = useTheme();
  const router = useRouter();
  const log = useNotificationLog();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    if (id) log.open(id, 'alert');
    router.replace((to ? linkPath(to) : '/') as Href);
  }, [id, to, log, router]);
  return <View style={{ flex: 1, backgroundColor: p.bg }} />;
}
