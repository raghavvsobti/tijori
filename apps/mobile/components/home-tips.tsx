import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppState } from '../lib/app-state';
import { requestMarkets } from '../lib/market-open';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { TIPS_OFF_KEY, TIPS_SEEN_KEY, TOUR_SEEN_KEY, nextTip, tipsLeft } from '../lib/tour';
import { Text } from './text';
import { Bar, Card, Icon, IconTile } from './ui';
import { CHECKLIST_HIDE_KEY, checklist, showChecklist } from '../lib/checklist';
import { LAST_BACKUP_KEY } from '../lib/backup';
import { BUDGETS_KEY, type Budget } from '../lib/persisted';
import { Pressable } from 'react-native';

/** One tip at a time on Home, until each was seen once. "Got it" moves to the next, "No more tips" ends them. The guide can bring them back. */
export function HomeTips() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [seen, setSeen] = usePersisted<string[]>(settings, TIPS_SEEN_KEY, []);
  const [off, setOff] = usePersisted<boolean>(settings, TIPS_OFF_KEY, false);
  const [tourSeen] = usePersisted<boolean>(settings, TOUR_SEEN_KEY, false);
  const tip = nextTip(seen, tourSeen, off);
  if (!tip) return <HomeChecklist />;
  const left = tipsLeft(seen, tourSeen);
  const done = () => setSeen([...seen, tip.id]);
  const act = () => {
    const a = tip.action;
    done();
    if (a?.markets) requestMarkets();
    else if (a?.href) router.push(a.href as never);
  };
  return (
    <Card testID="home.tip" style={{ padding: 14, gap: 10, borderWidth: 1, borderColor: p.accent }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <IconTile name={tip.icon} tint={tip.tone} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.4, color: p.accent }}>TIP · {left} LEFT</Text>
          <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>{tip.title}</Text>
        </View>
      </View>
      <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub }}>{tip.body}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        {tip.action ? (
          <Text testID="home.tip.action" style={{ fontSize: 15, fontWeight: '700', color: p.link }} onPress={act}>
            {tip.action.label}
          </Text>
        ) : null}
        <Text testID="home.tip.next" style={{ fontSize: 15, fontWeight: '600', color: p.link }} onPress={done}>
          {left > 1 ? 'Next tip' : 'Got it'}
        </Text>
        <View style={{ flex: 1 }} />
        <Text testID="home.tip.off" style={{ fontSize: 14, color: p.sub }} onPress={() => setOff(true)}>
          No more tips
        </Text>
      </View>
    </Card>
  );
}

/** What is left to set up, with a bar. Shows after the tips, and comes back when the backup gets old. */
function HomeChecklist() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, store, version } = useAppState();
  void version;
  const [tourSeen] = usePersisted<boolean>(settings, TOUR_SEEN_KEY, false);
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const [hiddenAt, setHiddenAt] = usePersisted<string>(settings, CHECKLIST_HIDE_KEY, '');
  const now = new Date();
  const items = checklist({ entryCount: store.entries().filter((e) => e.kind !== 'opening').length, budgetCount: budgets.length, tourSeen, lastBackupAt: settings.get(LAST_BACKUP_KEY) ?? '', now });
  if (!showChecklist(items, hiddenAt, now)) return null;
  const done = items.filter((i) => i.done).length;
  return (
    <Card testID="home.checklist" style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>Finish setting up</Text>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
          {done} of {items.length}
        </Text>
      </View>
      <Bar pct={Math.max(4, Math.round((done / items.length) * 100))} color={p.accent} />
      {items.map((it) => (
        <Pressable
          key={it.id}
          testID={`home.check.${it.id}`}
          disabled={it.done}
          onPress={() => router.push(it.href as never)}
          accessibilityRole="button"
          accessibilityState={{ checked: it.done }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: it.done ? 0.5 : 1 }}
        >
          <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: it.done ? 0 : 1.5, borderColor: p.chev, backgroundColor: it.done ? p.pos : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {it.done ? <Icon name="check" size={13} color="#FFFFFF" width={2.6} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text, textDecorationLine: it.done ? 'line-through' : 'none' }}>{it.title}</Text>
            {it.done ? null : <Text style={{ fontSize: 13, color: p.sub }}>{it.line}</Text>}
          </View>
          {it.done ? null : <Icon name="chevron" size={14} color={p.chev} width={2.4} />}
        </Pressable>
      ))}
      <Text testID="home.checklist.hide" style={{ alignSelf: 'flex-end', fontSize: 14, color: p.sub }} onPress={() => setHiddenAt(now.toISOString())}>
        Hide for a month
      </Text>
    </Card>
  );
}
