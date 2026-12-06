import { View } from 'react-native';
import { useRouter } from 'expo-router';
import type { CurrencyCode } from '@tijori/core';
import { Card, CircleButton, GroupLabel, NavLink, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { CURRENCY_NAME } from '../lib/present';

/** Every account, grouped by currency. Tap one to edit it, + to add a bank, card or wallet. */
export default function Banks() {
  const router = useRouter();
  const { accounts } = useAppState();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const byCurrency = new Map<CurrencyCode, typeof accounts>();
  for (const a of accounts) byCurrency.set(a.currency, [...(byCurrency.get(a.currency) ?? []), a]);

  return (
    <SheetScreen
      testID="banks.screen"
      title="Banks & accounts"
      left={<NavLink label="Close" onPress={close} />}
      right={<CircleButton testID="banks.add" icon="plus" label="Add account" onPress={() => router.push('/bank')} />}
    >
      {[...byCurrency.entries()].map(([code, list]) => (
        <View key={code} style={{ gap: 6 }}>
          <GroupLabel>{CURRENCY_NAME[code] ?? code}</GroupLabel>
          <Card>
            {list.map((a, i) => (
              <Row
                key={a.id}
                testID={`banks.row.${a.institution}`}
                icon={a.kind === 'cash' ? 'cash' : a.kind === 'card' ? 'card' : 'bank'}
                iconTone={a.kind === 'cash' ? 'green' : 'blue'}
                title={a.institution}
                meta={a.kind === 'cash' ? 'Cash' : `${a.kind === 'card' ? 'Card' : 'Bank'}${a.last4 ? ` ••${a.last4}` : ''} · SMS from ${a.smsSenders.join(', ') || 'none'}`}
                chevron
                onPress={() => router.push({ pathname: '/bank', params: { id: a.id } })}
                last={i === list.length - 1}
              />
            ))}
          </Card>
        </View>
      ))}
      <Card>
        <Row icon="plus" iconTone="blue" title="Add a bank, card or wallet" meta="Any bank works. You tell Tijori who sends its SMS." chevron onPress={() => router.push('/bank')} last />
      </Card>
    </SheetScreen>
  );
}
