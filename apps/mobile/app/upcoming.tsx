import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { balanceOf, formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, Empty, GroupLabel, NavLink, PrimaryButton, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BILLS_KEY, type Bill } from '../lib/bills';
import { CARD_SETTINGS_KEY, isCard, outstandingOf, type CardSettings } from '../lib/cards';
import { balanceAsOf } from '../lib/clock';
import { LOANS_KEY, type Loan } from '../lib/loans';
import { INSURANCE_KEY, upcomingPremiums, type Policy } from '../lib/insurance';
import { DEPOSITS_KEY, SIPS_KEY, type Deposit, type Sip } from '../lib/investments';
import { PEOPLE_KEY, usePersisted, type Person } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { allHorizon, groupUpcoming, paginate, premiumRows, upcomingRows, upcomingTotals, type UpcomingTag } from '../lib/upcoming';
import { tone, useTheme, type Tone } from '../lib/theme';

const TAG_TONE: Record<UpcomingTag, Tone> = { Bill: 'orange', SIP: 'purple', FD: 'blue', RD: 'teal', Card: 'red', Insurance: 'green', EMI: 'red', Give: 'green', Take: 'orange' };

/** The next 30 days, or everything ahead, a page at a time: bills, card dues, SIP instalments, deposits maturing and insurance premiums. */
export default function Upcoming() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts, store, version } = useAppState();
  const [bills] = usePersisted<Bill[]>(settings, BILLS_KEY, []);
  const [cardSettings] = usePersisted<CardSettings>(settings, CARD_SETTINGS_KEY, {});
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [policies] = usePersisted<Policy[]>(settings, INSURANCE_KEY, []);
  const [loans] = usePersisted<Loan[]>(settings, LOANS_KEY, []);
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const today = todayIso();
  const params = useLocalSearchParams<{ all?: string }>();
  const [all, setAll] = useState(params.all === '1');
  const [page, setPage] = useState(0);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const rows = useMemo(() => {
    void version;
    const entries = store.entries();
    const cards = accounts.filter(isCard).map((account) => ({ account, outstandingMinor: outstandingOf(balanceOf(account.id, account.currency, entries, balanceAsOf()).minor) }));
    const days = all ? allHorizon({ deposits, loans }, today) : 30;
    return upcomingRows({ bills, cards, cardSettings, deposits, sips, loans, people, extra: premiumRows(upcomingPremiums(policies, today, days)) }, today, days);
  }, [version, store, accounts, bills, cardSettings, deposits, sips, policies, loans, people, today, all]);
  const pg = paginate(rows, all ? page : 0, all ? undefined : Infinity);
  const days = groupUpcoming(pg.items, today);
  const totals = upcomingTotals(rows);
  const outCur = Object.entries(totals.out) as [CurrencyCode, number][];

  return (
    <SheetScreen testID="upcoming.screen" title="Upcoming" left={<NavLink testID="upcoming.close" label="Close" onPress={close} />} right={<NavLink testID="upcoming.bills" label="Bills ›" onPress={() => router.push('/bills')} />}>
      <Segmented<'soon' | 'all'>
        testID="upcoming.mode"
        options={[
          { key: 'soon', label: '30 days' },
          { key: 'all', label: 'View all' },
        ]}
        value={all ? 'all' : 'soon'}
        onChange={(k) => {
          setAll(k === 'all');
          setPage(0);
        }}
      />
      {totals.count === 0 ? null : (
        <Card testID="upcoming.summary" style={{ padding: 16, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{all ? 'Everything ahead' : 'Next 30 days'} · going out</Text>
          {outCur.length ? (
            outCur.map(([c, minor]) => (
              <Text key={c} style={{ fontSize: 26, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>
                {formatMoney(money(minor, c))}
              </Text>
            ))
          ) : (
            <Text style={{ fontSize: 26, fontWeight: '700', color: p.text }}>Nothing</Text>
          )}
          <Text style={{ fontSize: 13, color: p.sub }}>
            {totals.count} item{totals.count === 1 ? '' : 's'}
            {Object.entries(totals.in)
              .map(([c, m]) => ` · ${formatMoney(money(m, c as CurrencyCode))} coming in`)
              .join('')}
          </Text>
        </Card>
      )}

      {days.length === 0 ? (
        <Card>
          <Empty testID="upcoming.empty" title="Nothing due" body={all ? 'Bills, card dues, SIPs, EMIs and deposits show here.' : 'Bills, card dues, SIPs and deposits show here 30 days ahead.'} />
        </Card>
      ) : (
        days.map((d) => (
          <View key={d.on} style={{ gap: 6 }}>
            <GroupLabel color={d.label === 'Overdue' ? p.neg : p.sub}>{d.label}</GroupLabel>
            <Card>
              {d.rows.map((r, i) => {
                const t = tone(p, TAG_TONE[r.tag]);
                return (
                  <Pressable
                    key={r.id}
                    testID={`upcoming.row.${r.id}`}
                    disabled={!r.href}
                    onPress={() => r.href && router.push(r.href as Href)}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 10,
                      paddingHorizontal: 16,
                      backgroundColor: pressed ? p.fill : 'transparent',
                      borderBottomWidth: i === d.rows.length - 1 ? 0 : 0.5,
                      borderBottomColor: p.sep,
                    })}
                  >
                    <View style={{ width: 36, alignItems: 'center' }}>
                      <Text style={{ fontSize: 11, fontWeight: '600', color: r.overdue ? p.neg : p.sub, textTransform: 'uppercase' }}>{d.weekday}</Text>
                      <Text style={{ fontSize: 20, fontWeight: '700', color: r.overdue ? p.neg : p.text }}>{d.day}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, fontWeight: '500', color: p.text }}>
                          {r.name}
                        </Text>
                        <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, backgroundColor: t.tint }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: t.fg }}>{r.tag}</Text>
                        </View>
                      </View>
                      <Text numberOfLines={1} style={{ fontSize: 13, color: r.overdue ? p.neg : p.sub }}>
                        {r.meta}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: r.direction === 'in' ? p.pos : p.text }}>
                      {r.amountMinor ? formatMoney(money(r.direction === 'in' ? r.amountMinor : -r.amountMinor, r.currency), { signed: true }) : 'Varies'}
                    </Text>
                  </Pressable>
                );
              })}
            </Card>
          </View>
        ))
      )}
      {all && pg.pages > 1 ? (
        <View style={{ gap: 8 }}>
          <Text testID="upcoming.page" style={{ textAlign: 'center', fontSize: 13, color: p.sub }}>
            Page {pg.page + 1} of {pg.pages} · {rows.length} items
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <PrimaryButton testID="upcoming.prev" tone="plain" label="Previous" disabled={pg.page === 0} onPress={() => setPage(pg.page - 1)} />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton testID="upcoming.next" tone="plain" label="Next" disabled={pg.page >= pg.pages - 1} onPress={() => setPage(pg.page + 1)} />
            </View>
          </View>
        </View>
      ) : null}
    </SheetScreen>
  );
}
