import { View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { balanceOf, formatMoney } from '@tijori/core';
import { Card, Empty, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { balanceAsOf } from '../lib/clock';
import { formatSigned } from '../lib/format';
import { categoryName, whenLabel } from '../lib/present';
import { categoryLook, useTheme } from '../lib/theme';

/** The cash wallet: running balance, ATM withdrawals that came in by SMS, and cash spends. */
export default function Cash() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, store, categories, version } = useAppState();
  void version;
  const cash = accounts.find((a) => a.kind === 'cash');
  const now = new Date();
  const entries = cash
    ? store
        .entries()
        .filter((e) => e.accountId === cash.id)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    : [];
  const balance = cash ? balanceOf(cash.id, cash.currency, store.entries(), balanceAsOf(now)) : null;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  return (
    <SheetScreen testID="cash.screen" title="Cash wallet" left={<NavLink label="Close" onPress={close} />}>
      <View style={{ alignItems: 'center', paddingVertical: 18, gap: 2 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase' }}>In your wallet</Text>
        <Text style={{ fontSize: 40, fontWeight: '700', letterSpacing: -0.6, color: p.text }}>{balance ? formatMoney(balance) : '—'}</Text>
      </View>
      {cash ? <PrimaryButton label="Log a cash spend" onPress={() => router.push({ pathname: '/add-log', params: { account: cash.id } })} /> : null}
      <GroupLabel>History</GroupLabel>
      {entries.length === 0 ? (
        <Empty title="No cash moves yet" body="ATM withdrawals from your bank SMS land here." />
      ) : (
        <Card>
          {entries.map((e, i) => {
            const look = e.kind === 'opening' ? { icon: 'cash' as const, tone: 'green' as const } : categoryLook(e.categoryId, e.kind);
            return (
              <Row
                key={e.id}
                icon={look.icon}
                iconTone={look.tone}
                title={e.kind === 'opening' ? 'Opening balance' : (e.merchant ?? categoryName(categories, e.categoryId) ?? 'Cash')}
                meta={whenLabel(e.occurredAt, now)}
                value={formatSigned(e.money)}
                valueColor={e.money.minor > 0 ? p.pos : p.text}
                last={i === entries.length - 1}
              />
            );
          })}
        </Card>
      )}
    </SheetScreen>
  );
}
