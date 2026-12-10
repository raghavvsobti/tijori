import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { Card, Empty, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { shortDate } from '../lib/bills';
import { LOANS_KEY, emisLeft, endsOn, nextEmi, outstandingMinor, type Loan } from '../lib/loans';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

/** Card loans: what each costs a month, how many instalments are left and what is still to pay. */
export default function Loans() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts } = useAppState();
  const [loans] = usePersisted<Loan[]>(settings, LOANS_KEY, []);
  const today = todayIso();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/wealth'));
  const live = loans.filter((l) => emisLeft(l, today) > 0);
  const done = loans.filter((l) => emisLeft(l, today) === 0);
  const perMonth = new Map<string, number>();
  for (const l of live) perMonth.set(l.currency, (perMonth.get(l.currency) ?? 0) + l.emiMinor);
  const left = new Map<string, number>();
  for (const l of live) left.set(l.currency, (left.get(l.currency) ?? 0) + outstandingMinor(l, today));
  const cardName = (l: Loan) => {
    const a = accounts.find((x) => x.id === l.cardId);
    return a ? `${a.institution}${a.last4 ? ` ••${a.last4}` : ''}` : 'Loan';
  };
  const row = (l: Loan, i: number, n: number) => {
    const next = nextEmi(l, today);
    const end = endsOn(l, today);
    return (
      <Row
        key={l.id}
        testID={`loans.row.${l.id}`}
        icon="bills"
        iconTone="red"
        title={l.name}
        meta={next ? `${cardName(l)} · ${emisLeft(l, today)} left · next ${shortDate(next)}${end ? ` · ends ${shortDate(end)}` : ''}` : `${cardName(l)} · paid off`}
        value={`${formatMoney(money(l.emiMinor, l.currency))}/mo`}
        chevron
        onPress={() => router.push({ pathname: '/loan', params: { id: l.id } })}
        last={i === n - 1}
      />
    );
  };

  return (
    <SheetScreen testID="loans.screen" title="Card loans" left={<NavLink testID="loans.back" label="Wealth" onPress={close} />}>
      {live.length ? (
        <Card testID="loans.summary" style={{ padding: 16, gap: 6 }}>
          {[...perMonth.entries()].map(([c, m]) => (
            <Text key={c} style={{ fontSize: 15, color: p.text }}>
              <Text style={{ fontWeight: '700' }}>{formatMoney(money(m, c as never))}</Text> every month · {formatMoney(money(left.get(c) ?? 0, c as never))} left to pay
            </Text>
          ))}
        </Card>
      ) : null}
      {loans.length === 0 ? (
        <Card>
          <Empty testID="loans.empty" title="No card loans" body="Open a credit card and tap Add a card loan. It then shows in Upcoming and under what you owe." />
        </Card>
      ) : null}
      {live.length ? (
        <>
          <GroupLabel>Running</GroupLabel>
          <Card>{live.map((l, i) => row(l, i, live.length))}</Card>
        </>
      ) : null}
      {done.length ? (
        <>
          <GroupLabel>Paid off</GroupLabel>
          <Card>{done.map((l, i) => row(l, i, done.length))}</Card>
        </>
      ) : null}
      <PrimaryButton testID="loans.add" tone="plain" label="Add from a credit card" onPress={() => router.push('/cards')} />
    </SheetScreen>
  );
}
