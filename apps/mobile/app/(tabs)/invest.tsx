import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, GroupLabel, Row, Screen, Segmented, SettingRow } from '../../components/ui';
import { Donut } from '../../components/charts';
import { useAppState } from '../../lib/app-state';
import { MARKET_CURRENCY, depositHeld, depositProgress, sipValue, stockValue, upcomingInvestments } from '../../lib/investments';
import { todayIso } from '../../lib/plans';
import { shareInvestments } from '../../lib/invest-export-share';
import { COUNT_OFF_KEY, isMetal } from '../../lib/assets';
import { usePersisted } from '../../lib/persisted';
import { useNetWorth } from '../../lib/use-networth';
import { RollingText } from '../../components/fx';
import { tone, useTheme, type IconName, type Tone } from '../../lib/theme';

type Kind = 'deposits' | 'sips' | 'stocks' | 'property' | 'metals' | 'other';

const KINDS: {
  key: Kind;
  label: string;
  href: string;
  icon: IconName;
  tone: Tone;
  add: string;
}[] = [
  {
    key: 'deposits',
    label: 'Fixed deposits',
    href: '/deposits',
    icon: 'bank',
    tone: 'teal',
    add: '/deposit',
  },
  {
    key: 'sips',
    label: 'Mutual funds',
    href: '/sips',
    icon: 'insights',
    tone: 'green',
    add: '/sip',
  },
  {
    key: 'stocks',
    label: 'Stocks',
    href: '/stocks',
    icon: 'income',
    tone: 'purple',
    add: '/stock',
  },
  {
    key: 'property',
    label: 'Property',
    href: '/properties',
    icon: 'home2',
    tone: 'orange',
    add: '/property',
  },
  { key: 'metals', label: 'Gold and silver', href: '/assets?group=metals', icon: 'metal', tone: 'pink', add: '/asset?kind=Gold' },
  { key: 'other', label: 'PF, crypto and other', href: '/assets?group=other', icon: 'gift', tone: 'gray', add: '/asset?kind=PF%20%2F%20PPF' },
];

/** Every investment in one place, per currency: what it is worth, what went in, and what is next. */
export default function Invest() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts } = useAppState();
  const pots = accounts.filter((a) => a.kind === 'pot');
  const [, setOff] = usePersisted<string[]>(settings, COUNT_OFF_KEY, []);
  const [picking, setPicking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const { holdings: h, currencies, off } = useNetWorth();
  const today = todayIso();
  const [cur, setCur] = useState<CurrencyCode | null>(null);
  const counts: Record<Kind, number> = {
    deposits: h.deposits.length,
    sips: h.sips.length,
    stocks: h.stocks.length,
    property: h.properties.length,
    metals: h.assets.filter((a) => isMetal(a.kind)).length,
    other: h.assets.filter((a) => !isMetal(a.kind)).length,
  };
  const withInvest = currencies.filter((c) => [...h.deposits, ...h.sips, ...h.properties, ...h.assets].some((x) => x.currency === c) || h.stocks.some((s) => MARKET_CURRENCY[s.market] === c));
  const c = cur && withInvest.includes(cur) ? cur : (withInvest[0] ?? currencies[0] ?? 'INR');
  const fmt = (m: number) => formatMoney(money(m, c));

  const mine = <T extends { currency: CurrencyCode }>(l: readonly T[]) => l.filter((x) => x.currency === c);
  const stocks = h.stocks.filter((s) => MARKET_CURRENCY[s.market] === c);
  const deposits = mine(h.deposits).filter((d) => depositProgress(d, today).daysLeft >= 0 || d.autoRenew);
  const value: Record<Kind, number> = {
    deposits: deposits.reduce((s, d) => s + depositHeld(d, today), 0),
    sips: mine(h.sips).reduce((s, x) => s + sipValue(x).value, 0),
    stocks: stocks.reduce((s, x) => s + stockValue(x).value.minor, 0),
    property: mine(h.properties).reduce((s, x) => s + x.valueMinor, 0),
    metals: mine(h.assets)
      .filter((a) => isMetal(a.kind))
      .reduce((s, x) => s + x.valueMinor, 0),
    other: mine(h.assets)
      .filter((a) => !isMetal(a.kind))
      .reduce((s, x) => s + x.valueMinor, 0),
  };
  const counted = (k: Kind) => !off.includes(k);
  const exportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      await shareInvestments(h.stocks, h.sips, h.deposits, today);
    } catch (e) {
      setExportError(`Could not make the file. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setExporting(false);
    }
  };
  const paid =
    (counted('deposits') ? deposits.reduce((s, d) => s + depositHeld(d, today), 0) : 0) +
    (counted('sips') ? mine(h.sips).reduce((s, x) => s + x.investedMinor, 0) : 0) +
    (counted('stocks') ? stocks.reduce((s, x) => s + x.investedMinor, 0) : 0) +
    (counted('property') ? mine(h.properties).reduce((s, x) => s + (x.boughtMinor ?? x.valueMinor), 0) : 0) +
    (counted('metals')
      ? mine(h.assets)
          .filter((a) => isMetal(a.kind))
          .reduce((s, x) => s + (x.investedMinor ?? x.valueMinor), 0)
      : 0) +
    (counted('other')
      ? mine(h.assets)
          .filter((a) => !isMetal(a.kind))
          .reduce((s, x) => s + (x.investedMinor ?? x.valueMinor), 0)
      : 0);
  const total = KINDS.reduce((s, k) => s + (counted(k.key) ? value[k.key] : 0), 0);
  const gain = total - paid;
  const parts = KINDS.filter((k) => value[k.key] > 0 && counted(k.key)).map((k) => ({
    minor: value[k.key],
    tone: k.tone,
    label: k.label,
    value: fmt(value[k.key]),
  }));
  const soon = upcomingInvestments(h.deposits, h.sips, today);

  return (
    <Screen testID="invest.screen" title="Investments" actions={<CircleButton testID="invest.show" icon="filter" label="What to show" onPress={() => setPicking((v) => !v)} />}>
      {withInvest.length > 1 ? <Segmented<CurrencyCode> options={withInvest.map((x) => ({ key: x, label: x }))} value={c} onChange={setCur} /> : null}

      {picking ? (
        <>
          <GroupLabel>What to show in the total</GroupLabel>
          <Card testID="invest.show.list">
            {KINDS.map((k, i) => (
              <SettingRow
                key={k.key}
                testID={`invest.show.${k.key}`}
                icon={k.icon}
                iconTone={k.tone}
                label={k.label}
                hint={counts[k.key] ? `${counts[k.key]} added` : 'Nothing added yet'}
                switchValue={counted(k.key)}
                onSwitch={(v) => setOff(v ? off.filter((x) => x !== k.key) : [...new Set([...off, k.key])])}
                last={i === KINDS.length - 1}
              />
            ))}
          </Card>
          <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>Only changes this total. Net worth and Total balance stay the same.</Text>
        </>
      ) : null}

      <Card
        style={{
          padding: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 16,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Invested · {c}</Text>
          <RollingText
            text={fmt(total)}
            style={{
              fontSize: 28,
              fontWeight: '700',
              letterSpacing: -0.4,
              color: p.text,
            }}
          />
          {total > 0 ? (
            <Text
              style={{
                fontSize: 15,
                fontWeight: '600',
                color: gain >= 0 ? p.pos : p.neg,
              }}
            >
              {gain >= 0 ? '+' : '−'}
              {fmt(Math.abs(gain))}
              {paid ? ` · ${((Math.abs(gain) / paid) * 100).toFixed(1)}%` : ''}
            </Text>
          ) : (
            <Text style={{ fontSize: 13, color: p.sub }}>Add your first investment below.</Text>
          )}
        </View>
        {parts.length ? <Donut parts={parts} size={96} stroke={14} /> : null}
      </Card>

      <Card>
        {KINDS.map((k, i) => (
          <Row
            key={k.key}
            testID={`invest.${k.key}`}
            icon={k.icon}
            iconTone={k.tone}
            title={k.label}
            meta={counts[k.key] ? (counted(k.key) ? `${counts[k.key]} · ${total ? Math.round((value[k.key] / total) * 100) : 0}% of ${c}` : `${counts[k.key]} · Not in total`) : 'Tap to add'}
            {...(value[k.key] ? { value: fmt(value[k.key]) } : {})}
            chevron
            onPress={() => router.push((counts[k.key] ? k.href : k.add) as never)}
            last={i === KINDS.length - 1}
          />
        ))}
      </Card>

      <Card>
        <Row testID="invest.guidance" icon="insights" iconTone="purple" title="AI guidance" meta="See which holdings are rising or falling. Ask Claude what to buy, keep or sell." chevron onPress={() => router.push('/guidance')} />
        <Row
          testID="invest.export"
          icon="doc"
          iconTone="green"
          title={exporting ? 'Making the Excel file…' : 'Export to Excel'}
          meta={exportError || 'All your shares, funds and FDs in one Excel file, with totals.'}
          onPress={() => void exportExcel()}
          last
        />
      </Card>

      <Card>
        <Row
          testID="invest.pots"
          icon="piggy"
          iconTone="pink"
          title="Savings pots"
          meta={pots.length ? `${pots.length} pot${pots.length === 1 ? '' : 's'}, interest estimate inside` : 'Like Liv Goals. Tap to add'}
          chevron
          onPress={() => router.push(pots.length === 1 ? { pathname: '/account', params: { id: pots[0]!.id } } : pots.length ? '/banks' : '/bank?kind=pot')}
        />
        <Row testID="invest.upcoming" icon="calendar" iconTone="blue" title="Upcoming" meta="Bills, SIPs, FDs, EMIs and premiums. 30 days or view all" chevron onPress={() => router.push('/upcoming')} />
        <Row testID="invest.bills" icon="bills" iconTone="orange" title="Bills" meta="Due dates, reminders, mark paid" chevron onPress={() => router.push('/bills')} />
        <Row testID="invest.cards" icon="card" iconTone="purple" title="Credit cards" meta="Outstanding, limit used, due date" chevron onPress={() => router.push('/cards')} />
        <Row testID="invest.insurance" icon="shield" iconTone="teal" title="Insurance" meta="Policies, cover, premiums and renewals" chevron onPress={() => router.push('/insurance')} />
        <Row testID="invest.goals" icon="target" iconTone="green" title="Savings goals" meta="Targets, progress and monthly plan" chevron onPress={() => router.push('/goals')} />
        <Row testID="invest.tax" icon="tax" iconTone="red" title="Tax" meta="NRI tax on Indian interest, TDS and refund" chevron onPress={() => router.push('/tax')} />
        <Row testID="invest.calc" icon="insights" iconTone="purple" title="Return calculator" meta="SIP, one-time, FD and RD. Find the amount, rate or time." chevron onPress={() => router.push('/calculator')} last />
      </Card>

      <Card>
        <Row testID="invest.connect" icon="link" iconTone="green" title="Connect Zerodha, Groww or CAS" meta="Bring in shares and funds on their own" chevron onPress={() => router.push('/connect')} last />
      </Card>

      {soon.length ? (
        <>
          <GroupLabel>Coming up</GroupLabel>
          <Card>
            {soon.map((u, i) => (
              <Row
                key={u.id}
                icon={u.kind === 'deposit' ? 'bank' : 'insights'}
                iconTone={u.kind === 'deposit' ? 'teal' : 'green'}
                title={u.title}
                meta={u.meta}
                chevron
                onPress={() => router.push(u.kind === 'deposit' ? '/deposits' : '/sips')}
                last={i === soon.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: tone(p, 'gray').fg }}>Gain compares today’s value with what you paid. Deposits count at what you put in.</Text>
    </Screen>
  );
}
