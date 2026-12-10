import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money, type TaxZone } from '@tijori/core';
import { FormInput, FormRow, num } from '../components/form';
import { Card, GroupLabel, Icon, NavLink, Row, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { DEPOSITS_KEY, type Deposit } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { CESS_PCT, TAX_SETTINGS_KEY, accountClass, classToType, fyLabel, fyOf, hasSlabs, shiftFy, taxYear, withAccount, withYear, zoneBarPos, type SourceId, type TaxClass, type TaxSettings } from '../lib/tax';
import { tone, useTheme, type Palette } from '../lib/theme';

const inr = (minor: number) => formatMoney(money(minor, 'INR'));
const ZONE_NAME: Record<TaxZone, string> = { green: 'green', yellow: 'yellow', orange: 'orange', red: 'red' };
const CLASSES: { key: TaxClass; label: string }[] = [
  { key: 'NRE', label: 'NRE' },
  { key: 'NRO', label: 'NRO' },
  { key: 'Resident', label: 'Resident' },
];

/** Zone colours: tones for green, orange and red, plus a yellow the palette does not have. */
function zoneColor(p: Palette, z: TaxZone): string {
  if (z === 'yellow') return p.dark ? '#FFD60A' : '#C99A00';
  return tone(p, z).fg;
}

/** A rupee amount typed by the user. Empty clears it. Saves as you type. */
function MoneyField({ label, value, onChange, placeholder, testID, last }: { label: string; value: number | undefined; onChange: (minor: number | undefined) => void; placeholder: string; testID: string; last?: boolean }) {
  const [text, setText] = useState(value === undefined ? '' : String(value / 100));
  return (
    <FormRow label={label} last={!!last}>
      <FormInput
        testID={testID}
        value={text}
        placeholder={placeholder}
        keyboard="decimal-pad"
        onChange={(t) => {
          setText(t);
          if (!t.trim()) onChange(undefined);
          else if (num(t) >= 0) onChange(Math.round(num(t) * 100));
        }}
      />
    </FormRow>
  );
}

/** Indian tax for an NRI on INR income: zone, tax, where it comes from, and the TDS refund. */
export default function Tax() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, store, accounts, categories, version } = useAppState();
  void version;
  const [deposits, setDeposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [ts, setTs] = usePersisted<TaxSettings>(settings, TAX_SETTINGS_KEY, {});
  const thisFy = fyOf(todayIso());
  const lastFy = shiftFy(thisFy, -1);
  const [fy, setFy] = useState(thisFy);
  const [open, setOpen] = useState<SourceId | null>(null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/deposits'));

  if (!hasSlabs(fy)) {
    return (
      <SheetScreen testID="tax.screen" title="Tax" left={<NavLink testID="tax.back" label="Deposits" onPress={close} />}>
        <Text style={{ fontSize: 15, color: p.sub, marginHorizontal: 4 }}>Tax slabs for {fyLabel(fy)} are not in the app yet.</Text>
      </SheetScreen>
    );
  }

  const y = taxYear({ fy, deposits, entries: store.entries(), accounts, categories, settings: ts });
  const input = ts.years?.[fy] ?? {};
  const zc = zoneColor(p, y.zone.zone);
  const setDepositClass = (id: string, c: TaxClass) => setDeposits(deposits.map((d) => (d.id === id ? { ...d, type: classToType(c) } : d)));
  const inrAccounts = accounts.filter((a) => a.currency === 'INR' && a.kind === 'bank');
  const toggle = (id: SourceId) => setOpen(open === id ? null : id);
  const k = fy; // remount typed fields when the year changes

  const classPicker = (testID: string, value: TaxClass, onChange: (c: TaxClass) => void) => <Segmented<TaxClass> testID={testID} options={CLASSES} value={value} onChange={onChange} />;

  return (
    <SheetScreen testID="tax.screen" title="Tax" left={<NavLink testID="tax.back" label="Deposits" onPress={close} />}>
      <Text style={{ fontSize: 13, color: p.sub, textAlign: 'center', marginTop: -6 }}>{fyLabel(fy)} · NRI · New regime</Text>
      <Segmented<string>
        testID="tax.fy"
        options={[
          { key: thisFy, label: `This year · ${fyLabel(thisFy).slice(3)}` },
          { key: lastFy, label: `Last year · ${fyLabel(lastFy).slice(3)}` },
        ]}
        value={fy}
        onChange={(v) => {
          setFy(v);
          setOpen(null);
        }}
      />

      <Card testID="tax.zone" style={{ padding: 16, gap: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Your total INR income</Text>
        <Text testID="tax.income" style={{ fontSize: 32, fontWeight: '700', letterSpacing: -0.5, color: p.text }}>
          {inr(y.taxable)}
        </Text>
        <Text testID="tax.zoneName" style={{ fontSize: 15, fontWeight: '600', color: zc }}>
          You are in the {ZONE_NAME[y.zone.zone]} zone
        </Text>
        <Text style={{ fontSize: 13, color: p.sub }}>
          {y.zone.rate} slab · {y.zone.range}
        </Text>
        <View style={{ marginTop: 10, marginBottom: 2 }}>
          <View style={{ flexDirection: 'row', gap: 2, height: 8, borderRadius: 4, overflow: 'hidden' }}>
            {(['green', 'yellow', 'orange', 'red'] as TaxZone[]).map((z) => (
              <View key={z} style={{ flex: 1, backgroundColor: zoneColor(p, z), opacity: z === y.zone.zone ? 1 : 0.35 }} />
            ))}
          </View>
          <View style={{ position: 'absolute', top: -3, left: `${zoneBarPos(y.taxable) * 100}%`, marginLeft: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: p.card, borderWidth: 3, borderColor: zc }} />
          <View style={{ flexDirection: 'row', marginTop: 6 }}>
            {['0', '₹4 L', '₹8 L', '₹12 L'].map((t) => (
              <Text key={t} style={{ flex: 1, fontSize: 11, color: p.sub2 }}>
                {t}
              </Text>
            ))}
          </View>
        </View>
        <View style={{ height: 0.5, backgroundColor: p.sep, marginVertical: 10 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ fontSize: 15, color: p.text }}>Payable tax</Text>
          <Text testID="tax.payable" style={{ fontSize: 20, fontWeight: '700', color: p.text }}>
            {inr(y.tax)}
          </Text>
        </View>
        <Text testID="tax.hint" style={{ fontSize: 13, color: p.sub }}>
          {y.toNil > 0 ? `${inr(y.toNil)} more before tax starts` : `Includes ${CESS_PCT}% health & education cess`}
        </Text>
      </Card>

      <GroupLabel>Where it comes from</GroupLabel>
      <Card>
        {y.sources.map((s, i) => {
          const tappable = s.id !== 'other';
          const lines = s.id === 'nroFd' ? y.deposits.filter((l) => l.cls !== 'NRE') : s.id === 'nreFd' ? y.deposits.filter((l) => l.cls === 'NRE') : [];
          return (
            <View key={s.id}>
              <Row
                testID={`tax.source.${s.id}`}
                icon={s.id === 'savings' ? 'cash' : s.id === 'other' ? 'income' : 'bank'}
                iconTone={s.taxable ? (s.id === 'nroFd' ? 'orange' : 'blue') : 'green'}
                title={s.label}
                meta={s.note}
                value={inr(s.amount)}
                valueColor={s.taxable ? p.text : p.sub}
                chevron={tappable}
                {...(tappable ? { onPress: () => toggle(s.id) } : {})}
                last={i === y.sources.length - 1 && open !== s.id}
              />
              {open === s.id && (s.id === 'nroFd' || s.id === 'nreFd') ? (
                <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 10 }}>
                  {lines.length === 0 ? <Text style={{ fontSize: 13, color: p.sub }}>No deposits earned interest here this year.</Text> : null}
                  {lines.map((l) => (
                    <View key={l.deposit.id} style={{ gap: 6 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 13, color: p.text }}>
                          {l.deposit.bank} {l.deposit.kind} · {l.deposit.ratePct}%
                        </Text>
                        <Text style={{ fontSize: 13, color: p.sub }}>{inr(l.interest)}</Text>
                      </View>
                      {classPicker(`tax.deposit.${l.deposit.id}`, l.cls, (c) => setDepositClass(l.deposit.id, c))}
                    </View>
                  ))}
                  <Text style={{ fontSize: 12, color: p.sub }}>Interest that builds up in the year counts, even before it is paid out.</Text>
                </View>
              ) : null}
              {open === s.id && s.id === 'savings' ? (
                <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 10 }}>
                  {inrAccounts.length === 0 ? <Text style={{ fontSize: 13, color: p.sub }}>No INR bank accounts yet.</Text> : null}
                  {inrAccounts.map((a) => (
                    <View key={a.id} style={{ gap: 6 }}>
                      <Text style={{ fontSize: 13, color: p.text }}>
                        {a.institution}
                        {a.last4 ? ` ··${a.last4}` : ''}
                      </Text>
                      {classPicker(`tax.account.${a.id}`, accountClass(a, ts), (c) => setTs(withAccount(ts, a.id, c)))}
                    </View>
                  ))}
                  <Text style={{ fontSize: 12, color: p.sub }}>Interest credits found in your INR accounts. NRE interest is tax-free.</Text>
                </View>
              ) : null}
              {open === s.id ? <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: 16 }} /> : null}
            </View>
          );
        })}
      </Card>

      <GroupLabel>Other income in India</GroupLabel>
      <Card key={`other-${k}`}>
        <MoneyField testID="tax.other" label="Other taxable" value={input.otherMinor} placeholder="₹0" onChange={(v) => setTs(withYear(ts, fy, { otherMinor: v }))} />
        <MoneyField testID="tax.otherTds" label="TDS already cut" value={input.otherTdsMinor} placeholder="₹0" onChange={(v) => setTs(withYear(ts, fy, { otherTdsMinor: v }))} last />
      </Card>

      <GroupLabel>TDS check</GroupLabel>
      <Card key={`tds-${k}`}>
        <View style={{ padding: 16, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Banks withheld</Text>
          <Text testID="tax.withheld" style={{ fontSize: 26, fontWeight: '700', color: p.text }}>
            {inr(y.tdsSources)}
          </Text>
          <Text style={{ fontSize: 13, color: p.sub }}>Estimated at the NRO rate unless you type what the bank cut.</Text>
        </View>
        <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: 16 }} />
        <MoneyField testID="tax.tds.nroFd" label="On NRO FDs" value={input.tds?.nroFd} placeholder={inr(y.sources[0]!.tdsEstimate)} onChange={(v) => setTs(withYear(ts, fy, { tds: { nroFd: v } }))} />
        <MoneyField testID="tax.tds.savings" label="On savings" value={input.tds?.savings} placeholder={inr(y.sources[1]!.tdsEstimate)} onChange={(v) => setTs(withYear(ts, fy, { tds: { savings: v } }))} />
        <MoneyField testID="tax.ais" label="As per AIS/26AS" value={input.aisTdsMinor} placeholder="From the tax portal" onChange={(v) => setTs(withYear(ts, fy, { aisTdsMinor: v }))} last={!y.ais.typed} />
        {y.ais.typed ? (
          <View testID="tax.aisCheck" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
            <Icon name={y.ais.matches ? 'check' : 'unknown'} size={16} color={y.ais.matches ? tone(p, 'green').fg : tone(p, 'orange').fg} />
            <Text style={{ flex: 1, fontSize: 13, color: y.ais.matches ? tone(p, 'green').fg : tone(p, 'orange').fg }}>
              {y.ais.matches ? 'Matches your AIS' : `AIS shows ${inr(Math.abs(y.ais.diff))} ${y.ais.diff > 0 ? 'more' : 'less'}. The refund uses the AIS figure.`}
            </Text>
          </View>
        ) : null}
      </Card>

      <Card testID="tax.result" style={{ padding: 16, gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ fontSize: 15, color: p.text }}>{y.balance >= 0 ? 'You get back when you file' : 'You pay when you file'}</Text>
          <Text testID="tax.balance" style={{ fontSize: 20, fontWeight: '700', color: y.balance >= 0 ? p.pos : p.neg }}>
            {inr(Math.abs(y.balance))}
          </Text>
        </View>
        <Text testID="tax.due" style={{ fontSize: 13, color: p.sub }}>
          File by {y.due.label} {y.balance >= 0 ? 'to claim it.' : 'and pay it before then.'}
        </Text>
      </Card>

      <Text style={{ fontSize: 12, color: p.sub, marginHorizontal: 4, lineHeight: 17 }}>
        This is an estimate. It covers interest and the other income you add, at new regime slabs with no rebate for NRIs. Surcharge above ₹50 L and capital gains are left out. Check it against your AIS before you file.
      </Text>
    </SheetScreen>
  );
}
