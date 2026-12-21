import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../text';
import { Card, Icon, IconTile } from '../ui';
import { moneyList } from '../../lib/split/present';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

/** A small card on Home: what friends owe you and what you owe. Shows only when SplitMoney has money to talk about. */
export function SplitHomeCard() {
  const router = useRouter();
  const { p } = useTheme();
  const { totals } = useSplit();
  if (!totals.owedToYou.length && !totals.youOwe.length) return null;
  return (
    <Card testID="home.split-card" onPress={() => router.push('/split')} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconTile name="split" tint="teal" size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: p.sub, textTransform: 'uppercase', letterSpacing: 0.3 }}>SplitMoney</Text>
        <Text testID="home.split-card.text" numberOfLines={2} style={{ fontSize: 15, fontWeight: '600', color: p.text }}>
          {totals.owedToYou.length ? <Text style={{ color: p.pos }}>{`Friends owe you ${moneyList(totals.owedToYou)}`}</Text> : null}
          {totals.owedToYou.length && totals.youOwe.length ? ' · ' : ''}
          {totals.youOwe.length ? <Text style={{ color: p.neg }}>{`You owe ${moneyList(totals.youOwe)}`}</Text> : null}
        </Text>
      </View>
      <Icon name="chevron" size={14} color={p.chev} width={2.4} />
    </Card>
  );
}
