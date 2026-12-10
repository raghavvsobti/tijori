import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter, type Href } from 'expo-router';
import { Card, Empty, GroupLabel, IconTile, NavLink, SheetScreen } from '../components/ui';
import { todayIso } from '../lib/plans';
import { linkPath, useNotificationLog, type LoggedNotification } from '../lib/notification-log';
import { tone, useTheme, type IconName, type Tone } from '../lib/theme';

/** Icon and colour for an alert, from where it leads. */
function lookOf(link: string): { icon: IconName; tint: Tone } {
  if (link.includes('invest-sync')) return { icon: 'insights', tint: 'purple' };
  if (link.includes('recap')) return { icon: 'calendar', tint: 'blue' };
  if (link.includes('card')) return { icon: 'card', tint: 'orange' };
  if (link.includes('prompt')) return { icon: 'sms', tint: 'green' };
  return { icon: 'bell', tint: 'red' };
}

const time = (at: string) => at.slice(11, 16);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d: string, today: string) => (d === today ? 'Today' : `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`);

/** Every alert Tijori posted, newest first, and whether each one was opened. */
export default function Inbox() {
  const { p } = useTheme();
  const router = useRouter();
  const log = useNotificationLog();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const today = todayIso();

  // Looking at the list clears the badge on Home. Alerts stay "not opened" until tapped.
  useEffect(() => {
    log.refresh();
    return () => log.markSeen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const opened = log.items.filter((n) => n.status === 'opened').length;
  const groups: { day: string; items: LoggedNotification[] }[] = [];
  for (const n of log.items) {
    const d = n.at.slice(0, 10);
    const g = groups[groups.length - 1];
    if (g && g.day === d) g.items.push(n);
    else groups.push({ day: d, items: [n] });
  }

  const go = (n: LoggedNotification) => {
    log.open(n.id, 'list');
    router.push(linkPath(n.link) as Href);
  };

  return (
    <SheetScreen testID="inbox.screen" title="Notifications" left={<NavLink testID="inbox.back" label="Done" onPress={close} />}>
      {log.items.length === 0 ? (
        <Card>
          <Empty title="No alerts yet" body="Transaction alerts, reminders and recaps show here once Tijori sends them." />
        </Card>
      ) : (
        <>
          <Text testID="inbox.summary" style={{ marginHorizontal: 4, fontSize: 14, color: p.sub }}>
            {log.items.length} alert{log.items.length === 1 ? '' : 's'} · {opened} opened · {log.items.length - opened} not opened
          </Text>
          {groups.map((g) => (
            <View key={g.day} style={{ gap: 8 }}>
              <GroupLabel>{day(g.day, today)}</GroupLabel>
              <Card>
                {g.items.map((n, i) => {
                  const look = lookOf(n.link);
                  const fresh = n.status === 'new';
                  const done = n.status === 'opened';
                  return (
                    <Pressable
                      key={n.id}
                      testID={`inbox.item.${n.id}`}
                      onPress={() => go(n)}
                      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: pressed ? p.fill : 'transparent', borderBottomWidth: i === g.items.length - 1 ? 0 : 0.5, borderBottomColor: p.sep })}
                    >
                      <IconTile name={look.icon} tint={look.tint} size={36} />
                      <View style={{ flex: 1, gap: 3 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          {fresh ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.neg }} /> : null}
                          <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: done ? '500' : '700', color: p.text }}>
                            {n.title}
                          </Text>
                          <Text style={{ fontSize: 12, color: p.sub }}>{time(n.at)}</Text>
                        </View>
                        <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>
                          {n.text}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          <Icon2 done={done} color={done ? tone(p, 'green').fg : p.sub2} />
                          <Text testID={`inbox.item.${n.id}.status`} style={{ fontSize: 12, fontWeight: '600', color: done ? tone(p, 'green').fg : p.sub2 }}>
                            {done ? `Opened ${n.openedFrom === 'alert' ? 'from the alert' : 'here'} · ${n.openedAt?.slice(0, 10) === n.at.slice(0, 10) ? time(n.openedAt ?? '') : day(n.openedAt?.slice(0, 10) ?? '', today)}` : 'Not opened'}
                          </Text>
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </Card>
            </View>
          ))}
        </>
      )}
    </SheetScreen>
  );
}

/** A tick for opened alerts, a hollow ring for the rest. */
function Icon2({ done, color }: { done: boolean; color: string }) {
  return <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: color, backgroundColor: done ? color : 'transparent' }} />;
}
