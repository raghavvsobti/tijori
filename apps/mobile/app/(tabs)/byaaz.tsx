import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { RollingText } from '../../components/fx';
import { HeroCard, heroInk } from '../../components/hero';
import { Text } from '../../components/text';
import { Card, CircleButton, Empty, GroupLabel, PrimaryButton, Row, Screen, Segmented } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { BYAAZ_KEY, bookData, collectEvery, dmy, forecast, nextDues, rateLabel, spanLabel, statement, totals, type ByaazLoan } from '../../lib/byaaz';
import { nowLocal } from '../../lib/clock';
import { usePersisted } from '../../lib/persisted';
import { todayIso } from '../../lib/plans';
import { useMakeReport } from '../../lib/use-make-report';
import { useTheme } from '../../lib/theme';

/** Byaaz tab: money lent to people at interest. Shows what is out, the interest waiting, and each loan. */
export default function Byaaz() {
  const router = useRouter();
  const { p } = useTheme();
  const ink = heroInk(p);
  const { settings } = useAppState();
  const [loans] = usePersisted<ByaazLoan[]>(settings, BYAAZ_KEY, []);
  const { keep } = useMakeReport();
  const today = todayIso();
  const all = totals(loans, today);
  const [picked, setPicked] = useState<CurrencyCode | null>(null);
  const t = all.find((x) => x.currency === picked) ?? all.find((x) => x.loans > 0) ?? all[0];
  const cur = t?.currency ?? 'INR';
  const fmt = (minor: number) => formatMoney(money(minor, cur));
  const mine = loans.filter((l) => l.currency === cur).map((l) => ({ l, s: statement(l, today) }));
  const open = mine.filter((x) => !x.s.settled).sort((a, b) => Number(b.s.overdue) - Number(a.s.overdue) || b.s.totalDue - a.s.totalDue);
  const done = mine.filter((x) => x.s.settled);
  const dues = nextDues(
    loans.filter((l) => l.currency === cur),
    today,
  );
  const year = forecast(
    loans.filter((l) => l.currency === cur),
    today,
    12,
  )[0];
  const inDays = (on: string) => Math.round((Date.parse(on) - Date.parse(today)) / 86400000);
  const when = (on: string) => {
    const n = inDays(on);
    return n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 31 ? `In ${n} days` : `In ${spanLabel(n / 30)}`;
  };
  const addNew = () => router.push('/byaaz-loan');
  const report = () => {
    const data = bookData(loans, { today, now: nowLocal(), lender: settings.get('userName') ?? '' });
    router.push(`/report-view?id=${keep(data, { preset: 'me', label: `Byaaz report ${today}`, filters: data.filters, sections: data.blocks.length })}`);
  };

  return (
    <Screen testID="byaaz.screen" title="Byaaz" actions={<CircleButton testID="byaaz.add" icon="plus" label="New loan" onPress={addNew} />}>
      {all.length > 1 ? <Segmented<CurrencyCode> options={all.map((x) => ({ key: x.currency, label: x.currency }))} value={cur} onChange={setPicked} /> : null}

      {!t ? (
        <Card>
          <Empty title="No money lent yet" body="Add a loan you gave: who, how much, what interest. Tijori keeps the account, counts the interest every day and makes the invoice." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="byaaz.empty-add" label="New loan" onPress={addNew} />
          </View>
        </Card>
      ) : (
        <>
          <HeroCard style={{ padding: 18, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: ink.sub }}>To collect · {cur}</Text>
              <Text style={{ fontSize: 13, color: t.overdue ? ink.neg : ink.sub }}>{t.overdue ? `${t.overdue} overdue` : `${t.loans} open, ${t.people} ${t.people === 1 ? 'person' : 'people'}`}</Text>
            </View>
            <RollingText testID="byaaz.total" text={fmt(t.totalDue)} style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: ink.text }} />
            <Text style={{ fontSize: 15, color: ink.sub, marginTop: -4 }}>
              {fmt(t.lentOut)} lent, {fmt(t.interestDue)} interest waiting
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              <View>
                <Text style={{ fontSize: 12, color: ink.sub }}>Interest each month</Text>
                <Text testID="byaaz.per-month" style={{ fontSize: 17, fontWeight: '700', color: ink.text }}>
                  {fmt(t.perMonth)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 12, color: ink.sub }}>Interest received so far</Text>
                <Text style={{ fontSize: 17, fontWeight: '700', color: ink.text }}>{fmt(t.interestEarned)}</Text>
              </View>
            </View>
          </HeroCard>

          {dues.length ? (
            <>
              <GroupLabel>Upcoming</GroupLabel>
              <Card>
                {dues.map((d, i) => {
                  const l = loans.find((x) => x.id === d.loanId)!;
                  return (
                    <Row
                      key={d.loanId}
                      testID={`byaaz.due.${i}`}
                      icon="calendar"
                      iconTone={d.lateMinor ? 'red' : inDays(d.on) <= 7 ? 'orange' : 'gray'}
                      title={d.person}
                      meta={`${dmy(d.on)} · ${when(d.on)}${d.lateMinor ? ` · ${fmt(d.lateMinor)} unpaid` : ''} · ${collectEvery(l) === 'month' ? 'monthly' : 'yearly'}`}
                      {...(d.lateMinor ? { metaColor: p.neg } : {})}
                      value={fmt(d.dueMinor)}
                      subValue={`+${fmt(d.interestMinor)} this ${collectEvery(l)}`}
                      chevron
                      onPress={() => router.push(`/byaaz-loan?id=${d.loanId}`)}
                      last={i === dues.length - 1}
                    />
                  );
                })}
              </Card>
              {year && year.total > 0 ? (
                <Text testID="byaaz.forecast" style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
                  Next 12 months: about {fmt(year.total)} in interest if every loan runs on as it is. Busiest month{' '}
                  {(() => {
                    const top = year.byMonth.reduce((a, b) => (b.minor > a.minor ? b : a));
                    return `${dmy(`${top.ym}-01`).replace(/^1 /, '')}, ${fmt(top.minor)}`;
                  })()}
                  .
                </Text>
              ) : null}
            </>
          ) : null}

          {open.length ? (
            <>
              <GroupLabel>Open loans</GroupLabel>
              <Card>
                {open.map(({ l, s }, i) => (
                  <Row
                    key={l.id}
                    testID={`byaaz.loan.${i}`}
                    icon="givetake"
                    iconTone={s.overdue ? 'red' : 'green'}
                    title={l.person}
                    meta={`${rateLabel(l)}, ${collectEvery(l) === 'month' ? 'paid monthly' : 'paid yearly'}${s.overdue ? ', overdue' : ''}`}
                    {...(s.overdue ? { metaColor: p.neg } : {})}
                    value={fmt(s.totalDue)}
                    subValue={`${fmt(s.interestDue)} interest`}
                    chevron
                    onPress={() => router.push(`/byaaz-loan?id=${l.id}`)}
                    last={i === open.length - 1}
                  />
                ))}
              </Card>
            </>
          ) : null}

          {done.length ? (
            <>
              <GroupLabel>Settled</GroupLabel>
              <Card>
                {done.map(({ l, s }, i) => (
                  <Row
                    key={l.id}
                    icon="check"
                    iconTone="gray"
                    title={l.person}
                    meta={`${formatMoney(money(l.principalMinor, cur))} given ${dmy(l.startOn)}`}
                    value={fmt(s.interestPaid)}
                    subValue="interest earned"
                    chevron
                    onPress={() => router.push(`/byaaz-loan?id=${l.id}`)}
                    last={i === done.length - 1}
                  />
                ))}
              </Card>
            </>
          ) : null}

          <PrimaryButton testID="byaaz.report" tone="plain" label="Make byaaz report" onPress={report} />
          <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
            The report lists every loan, who owes how much and the money received. Open a loan to make its invoice. Money lent here is not counted in net worth.
          </Text>
        </>
      )}
    </Screen>
  );
}
