import { FlatList, Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Empty, Icon } from '../components/ui';
import { tone, useTheme, type IconName, type Tone } from '../lib/theme';
import type { LogEvent } from '@tijori/capture';
import { useAppState } from '../lib/app-state';
import { accountLabel } from '../lib/present';

const SKIP_LABEL: Record<Extract<LogEvent, { type: 'skipped' }>['reason'], string> = {
  otp: 'OTP skipped',
  promo: 'Promo skipped',
  upcoming: 'Upcoming payment, not counted yet',
  duplicate: 'Duplicate ignored',
  'tracking-off': 'Held back while tracking was off',
  'unknown-account': 'No matching account',
  unreadable: 'Could not be read',
};

function describe(e: LogEvent): string {
  switch (e.type) {
    case 'skipped':
      return SKIP_LABEL[e.reason];
    case 'captured':
      return 'Sent for review';
    case 'auto-saved':
      return 'Saved automatically by a rule';
    case 'refund-paired':
      return 'Matched to a refund';
    case 'cash-withdrawal':
      return 'Cash withdrawal recorded';
    case 'pot-transfer':
      return 'Moved to or from a savings pot';
    case 'pot-interest':
      return 'Savings pot interest recorded';
    case 'own-transfer':
      return 'Moved between your own accounts, not counted as spending';
    case 'card-payment':
      return 'Credit card bill paid, not counted as spending';
    case 'balance-check':
      return e.check.status === 'match' ? 'Balance matched the SMS' : 'Balance drifted from the SMS';
    case 'echo':
      return 'Same payment as an earlier message, counted once';
  }
}

const LOOK: Record<LogEvent['type'], { icon: IconName; tone: Tone }> = {
  skipped: { icon: 'other', tone: 'gray' },
  captured: { icon: 'message', tone: 'orange' },
  echo: { icon: 'transfer', tone: 'gray' },
  'auto-saved': { icon: 'check', tone: 'green' },
  'refund-paired': { icon: 'refund', tone: 'pink' },
  'cash-withdrawal': { icon: 'cash', tone: 'green' },
  'pot-transfer': { icon: 'piggy', tone: 'pink' },
  'pot-interest': { icon: 'piggy', tone: 'green' },
  'own-transfer': { icon: 'transfer', tone: 'blue' },
  'card-payment': { icon: 'card', tone: 'blue' },
  'balance-check': { icon: 'bank', tone: 'blue' },
};

/** Every message the pipeline has touched, newest first, so "why wasn't this captured?" has an
 *  answer. Virtualized: a first inbox scan can log hundreds of events. */
export default function ActivityLog() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { events, store, accounts, version } = useAppState();
  void version;
  const list = [...events].reverse();
  // the message behind each event, so a row can show what was read
  const messages = new Map(store.recentMessages().map((m) => [m.id, m]));
  const detail = (e: LogEvent): { top: string; body?: string } | null => {
    if ('messageId' in e) {
      const m = messages.get(e.messageId);
      return m ? { top: `${m.sender} · ${m.receivedAt.slice(0, 16).replace('T', ', ')}`, body: m.body } : null;
    }
    if (e.type === 'balance-check') {
      const acct = accounts.find((a) => a.id === e.accountId);
      return acct ? { top: accountLabel(acct) } : null;
    }
    return null;
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 8, height: insets.top + 50, justifyContent: 'center' }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }} hitSlop={10}>
          <Icon name="back" size={22} color={p.link} width={2.4} />
          <Text style={{ fontSize: 17, color: p.link }}>Settings</Text>
        </Pressable>
      </View>
      <FlatList
        data={list}
        keyExtractor={(_, i) => String(i)}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32 }}
        ListHeaderComponent={
          <View style={{ gap: 4, marginBottom: 12 }}>
            <Text style={{ fontSize: 34, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>Activity log</Text>
            <Text style={{ fontSize: 15, color: p.sub }}>Every bank message Tijori read, and what it did.</Text>
          </View>
        }
        ListEmptyComponent={<Empty title="Nothing logged yet" body="Messages show up here as Tijori reads them." />}
        renderItem={({ item, index }) => {
          const look = item.type === 'skipped' && item.reason === 'tracking-off' ? { icon: 'pause' as const, tone: 'orange' as const } : LOOK[item.type];
          const t = tone(p, look.tone);
          const first = index === 0;
          const last = index === list.length - 1;
          const more = detail(item);
          return (
            <View
              style={{
                backgroundColor: p.card,
                borderTopLeftRadius: first ? 16 : 0,
                borderTopRightRadius: first ? 16 : 0,
                borderBottomLeftRadius: last ? 16 : 0,
                borderBottomRightRadius: last ? 16 : 0,
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: 12,
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderBottomWidth: last ? 0 : 0.5,
                borderBottomColor: p.sep,
              }}
            >
              <View style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={look.icon} size={15} color={t.fg} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>{describe(item)}</Text>
                {more ? <Text style={{ fontSize: 12, color: p.sub }}>{more.top}</Text> : null}
                {more?.body ? (
                  <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 17, color: p.sub }}>
                    {more.body}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}
