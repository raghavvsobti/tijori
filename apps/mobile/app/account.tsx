import { entryTitle } from '../lib/present';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { balanceOf, balancesAfter, formatMoney, money } from '@tijori/core';
import { balanceLine } from '../lib/format';
import { Card, GroupLabel, Icon, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { detailLines, flowOf, transferText } from '../lib/account-view';
import { useAppState } from '../lib/app-state';
import { CARD_SETTINGS_KEY, cardDueDate, outstandingOf, type CardSettings } from '../lib/cards';
import { balanceAsOf } from '../lib/clock';
import { LOANS_KEY, blockedOn, type Loan } from '../lib/loans';
import { readJson } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { BANK_DETAILS_KEY, hasDetail, rangeFor, type BankDetails } from '../lib/report';
import { useTheme } from '../lib/theme';
import { POTS_KEY, estimatePot, interestPaid, potSetting, type PotSettings } from '../lib/pots';

/** One account: its balance, this and last month, its transfer details with copy buttons. */
export default function AccountScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { accounts, store, settings, version, categories } = useAppState();
  void version;
  const [copied, setCopied] = useState('');
  const a = accounts.find((x) => x.id === id);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/banks'));
  if (!a) {
    return (
      <SheetScreen testID="account.screen" title="Account" left={<NavLink label="Close" onPress={close} />}>
        <Text style={{ color: p.sub, fontSize: 15 }}>This account is gone.</Text>
      </SheetScreen>
    );
  }
  const today = todayIso();
  const entries = store.entries();
  const after = balancesAfter(entries);
  const fm = (minor: number) => formatMoney(money(minor, a.currency));
  const balance = balanceOf(a.id, a.currency, entries, balanceAsOf()).minor;
  const isCard = a.kind === 'card';
  const owed = outstandingOf(balance);
  const det = readJson<BankDetails>(settings, BANK_DETAILS_KEY, {})[a.id] ?? {};
  const month = flowOf(entries, a.id, rangeFor('month', today, today).from, today);
  const lastR = rangeFor('last', today, today);
  const last = flowOf(entries, a.id, lastR.from, lastR.to);
  const cs = readJson<CardSettings>(settings, CARD_SETTINGS_KEY, {})[a.id] ?? {};
  const blocked = isCard ? blockedOn(readJson<Loan[]>(settings, LOANS_KEY, []), a.id, today) : 0;
  const due = isCard ? cardDueDate(cs, today) : null;
  const lines = detailLines(a, det);
  const isPot = a.kind === 'pot';
  const ps = potSetting(readJson<PotSettings>(settings, POTS_KEY, {}), a.id);
  const est = isPot ? estimatePot(entries, a.id, ps, today) : null;
  const paidYear = isPot ? interestPaid(entries, a.id, `${today.slice(0, 4)}-01-01`, today) : 0;
  const parentAcc = isPot && ps.parentId ? accounts.find((x) => x.id === ps.parentId) : undefined;
  const recent = entries
    .filter((e) => e.accountId === a.id)
    .sort((x, y) => y.occurredAt.localeCompare(x.occurredAt))
    .slice(0, 8);

  const copy = (key: string, text: string) => {
    void Clipboard.setStringAsync(text);
    setCopied(key);
  };
  const stat = (label: string, value: string, color?: string, last_?: boolean) => <Row key={label} title={label} value={value} {...(color ? { valueColor: color } : {})} last={!!last_} />;

  return (
    <SheetScreen
      testID="account.screen"
      title={a.institution}
      left={<NavLink label="Close" onPress={close} />}
      right={<NavLink testID="account.edit" label="Edit" bold onPress={() => router.push({ pathname: '/bank', params: { id: a.id } })} />}
    >
      <Card style={{ padding: 18, gap: 2 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
          {a.kind === 'cash' ? 'Cash' : isCard ? 'Credit card' : isPot ? `Savings pot · ${ps.ratePct}% a year` : 'Bank account'}
          {a.last4 ? ` ••${a.last4}` : ''}
        </Text>
        <Text testID="account.balance" style={{ fontSize: 32, fontWeight: '700', letterSpacing: -0.5, color: isCard ? (owed > 0 ? p.neg : p.text) : p.text }}>
          {isCard ? (owed > 0 ? fm(owed) : 'Nothing owed') : fm(balance)}
        </Text>
        <Text style={{ fontSize: 13, color: p.sub }}>{isCard ? (owed > 0 ? 'You owe' : balance > 0 ? `Credit of ${fm(balance)}` : a.currency) : `Balance in ${a.currency}`}</Text>
      </Card>

      {a.kind === 'bank' ? <PrimaryButton testID="account.import" tone="plain" label="Import statement" onPress={() => router.push({ pathname: '/bank-import', params: { id: a.id } })} /> : null}

      {isPot && est ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <PrimaryButton testID="account.potIn" label="Top up" onPress={() => router.push({ pathname: '/pot-move', params: { id: a.id, dir: 'in' } })} />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton testID="account.potOut" tone="plain" label="Withdraw" onPress={() => router.push({ pathname: '/pot-move', params: { id: a.id, dir: 'out' } })} />
            </View>
          </View>
          <PrimaryButton testID="account.potImport" tone="plain" label="Import statement" onPress={() => router.push({ pathname: '/pot-import', params: { id: a.id } })} />
          <GroupLabel>Interest this month</GroupLabel>
          <Card style={{ padding: 16, gap: 4 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Estimate for {est.paidOn}</Text>
            <Text testID="account.potEstimate" style={{ fontSize: 28, fontWeight: '700', color: p.pos }}>
              {fm(est.monthEndMinor)}
            </Text>
            <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>
              {fm(est.soFarMinor)} earned so far. If {fm(Math.max(0, balance))} stays for the {est.daysLeft} day{est.daysLeft === 1 ? '' : 's'} left, the month ends at {fm(est.monthEndMinor)}.
            </Text>
          </Card>
          <Card>
            {stat('Last month (worked out)', fm(est.lastMonthMinor))}
            {stat('Interest paid this year', fm(paidYear), p.pos)}
            {stat('A year at this balance', fm(est.yearMinor))}
            {stat('Rate', `${ps.ratePct}% a year, ${ps.basis} day year`)}
            {stat('Moves through', parentAcc ? parentAcc.institution : 'Not set', undefined, true)}
          </Card>
          <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Worked out on each day's closing balance. The bank's figure can differ by a few fils.</Text>
        </>
      ) : null}

      {isCard ? (
        <>
          <GroupLabel>Card</GroupLabel>
          <Card>
            {stat('Owed now', fm(owed))}
            {cs.limitMinor ? stat('Limit', fm(cs.limitMinor)) : null}
            {blocked ? stat('Blocked by card loans', fm(blocked)) : null}
            {cs.limitMinor ? stat('Available', fm(Math.max(0, cs.limitMinor - owed - blocked))) : null}
            {due ? stat('Next due', due) : null}
            {cs.minDueMinor ? stat('Minimum due', fm(cs.minDueMinor), undefined, true) : null}
            {!cs.limitMinor && !due && !cs.minDueMinor ? <Row title="Limit and dates" meta="Set them on the Credit cards screen" chevron onPress={() => router.push('/cards')} last /> : null}
          </Card>
        </>
      ) : null}

      <GroupLabel>This month</GroupLabel>
      <Card>
        {stat('Money in', fm(month.earned), p.pos)}
        {stat('Spent', fm(month.spent), month.spent ? p.neg : undefined)}
        {stat('Transfers in', fm(month.transfersIn))}
        {stat('Transfers out', fm(month.transfersOut))}
        {stat('Entries', String(month.count), undefined, true)}
      </Card>
      <GroupLabel>Last month</GroupLabel>
      <Card>
        {stat('Money in', fm(last.earned), p.pos)}
        {stat('Spent', fm(last.spent), last.spent ? p.neg : undefined)}
        {stat('Net', fm(last.earned - last.spent), undefined, true)}
      </Card>

      {a.kind !== 'cash' && !isPot ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <GroupLabel>Details</GroupLabel>
            {lines.length ? (
              <Pressable
                testID="account.copyAll"
                accessibilityLabel={copied === 'all' ? 'Copied' : 'Copy details'}
                hitSlop={10}
                onPress={() => copy('all', a.kind === 'bank' && hasDetail(det) ? transferText(a, det, false) : lines.map((l) => `${l.label}: ${l.value}`).join('\n'))}
                style={{ marginRight: 4, marginTop: 4 }}
              >
                <Icon name={copied === 'all' ? 'check' : 'copy'} size={20} color={copied === 'all' ? p.pos : p.accent} />
              </Pressable>
            ) : null}
          </View>
          <Card>
            {lines.map((l, i) => (
              <Row key={l.label} title={l.label} value={l.value} last={i === lines.length - 1} />
            ))}
          </Card>
          {a.kind === 'bank' && hasDetail(det) ? null : a.kind === 'bank' ? (
            <>
              <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Add the holder name, account number, IBAN or IFSC to copy them all at once.</Text>
              <PrimaryButton testID="account.addDetails" tone="plain" label="Add transfer details" onPress={() => router.push({ pathname: '/bank', params: { id: a.id } })} />
            </>
          ) : null}
        </>
      ) : null}

      {a.smsSenders.length ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>SMS from {a.smsSenders.join(', ')}</Text> : null}

      <GroupLabel>Latest entries</GroupLabel>
      {recent.length ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Tap one to change or delete it. Balance updates and the opening balance are here too.</Text> : null}
      {recent.length ? (
        <Card>
          {recent.map((e, i) => (
            <Row
              key={e.id}
              title={entryTitle(e, categories)}
              meta={e.occurredAt.slice(0, 10)}
              value={formatMoney(e.money, { signed: true })}
              valueColor={e.money.minor < 0 ? p.text : p.pos}
              {...balanceLine(after.get(e.id), a.kind === 'card')}
              chevron
              onPress={() => router.push({ pathname: '/entry', params: { id: e.id } })}
              last={i === recent.length - 1}
            />
          ))}
        </Card>
      ) : (
        <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>No entries yet.</Text>
      )}
      <View style={{ height: 8 }} />
    </SheetScreen>
  );
}
