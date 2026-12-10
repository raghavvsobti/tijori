import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Text, TextInput } from '../components/text';
import { Card, GroupLabel, NavLink, PrimaryButton, Row, Segmented, SheetScreen, noOutline } from '../components/ui';
import { tryParseAmount } from '../lib/amount';
import { useAppState } from '../lib/app-state';
import { BYAAZ_KEY, dmy, invoiceData, rateLabel, spanLabel, statement, type ByaazLoan } from '../lib/byaaz';
import { nowLocal } from '../lib/clock';
import { newId } from '../lib/ids';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useMakeReport } from '../lib/use-make-report';
import { useTheme } from '../lib/theme';

const INVOICE_NO_KEY = 'byaazInvoiceNo';
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** A new loan given at interest, or (with ?id=) its account: payments, invoice, close. `?edit=1` changes the terms. */
export default function ByaazLoanSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id, edit } = useLocalSearchParams<{ id?: string; edit?: string }>();
  const { settings, accounts } = useAppState();
  const [loans, setLoans] = usePersisted<ByaazLoan[]>(settings, BYAAZ_KEY, []);
  const { keep } = useMakeReport();
  const existing = loans.find((x) => x.id === id);
  const today = todayIso();
  const currencies = [...new Set<CurrencyCode>([...accounts.map((a) => a.currency), 'INR'])];
  const [person, setPerson] = useState(existing?.person ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? currencies[0] ?? 'INR');
  const [amount, setAmount] = useState(existing ? String(existing.principalMinor / 100) : '');
  const [rate, setRate] = useState(existing ? String(existing.ratePct) : '');
  const [per, setPer] = useState<'month' | 'year'>(existing?.per ?? 'month');
  const [kind, setKind] = useState<'simple' | 'compound'>(existing?.kind ?? 'simple');
  const [startOn, setStartOn] = useState(existing?.startOn ?? today);
  const [dueOn, setDueOn] = useState(existing?.dueOn ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [paid, setPaid] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [paidNote, setPaidNote] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'' | 'delete' | 'close'>('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/byaaz'));
  const input = { ...noOutline, flex: 1, minWidth: 0, fontSize: 17, color: p.text, textAlign: 'right' as const, paddingVertical: 10 };
  const field = (label: string, el: React.ReactNode, last?: boolean) => (
    <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text numberOfLines={1} style={{ fontSize: 17, color: p.text, width: 104, flexShrink: 0 }}>
        {label}
      </Text>
      {el}
    </View>
  );
  const patch = (next: ByaazLoan) => setLoans(loans.map((x) => (x.id === next.id ? next : x)));

  if (existing && !edit) {
    const s = statement(existing, today);
    const fmt = (minor: number) => formatMoney(money(minor, existing.currency));
    const record = () => {
      const m = tryParseAmount(paid, existing.currency);
      if (!m || m.minor <= 0) return setError('Enter an amount like 5,000');
      if (!isDate(paidOn) || paidOn < existing.startOn || paidOn > today) return setError('Paid on a date between the loan date and today, as YYYY-MM-DD');
      setError('');
      patch({ ...existing, payments: [...existing.payments, { id: newId('byp'), on: paidOn, minor: m.minor, ...(paidNote.trim() ? { note: paidNote.trim() } : {}) }] });
      setPaid('');
      setPaidNote('');
    };
    const invoice = () => {
      const n = Number(settings.get(INVOICE_NO_KEY) ?? '0') + 1;
      settings.set(INVOICE_NO_KEY, String(n));
      const number = `BYZ-${String(n).padStart(4, '0')}`;
      const data = invoiceData(existing, { today, now: nowLocal(), lender: settings.get('userName') ?? '', number });
      router.push(`/report-view?id=${keep(data, { preset: 'me', label: `Invoice ${number} ${existing.person}`, filters: data.filters, sections: data.blocks.length })}`);
    };
    const rows = [...s.rows].reverse();
    return (
      <SheetScreen
        testID="byaazloan.screen"
        title={existing.person}
        left={<NavLink label="Close" onPress={close} />}
        right={<NavLink testID="byaazloan.edit" label="Edit" onPress={() => router.push(`/byaaz-loan?id=${existing.id}&edit=1`)} />}
      >
        <View style={{ alignItems: 'center', paddingVertical: 14, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: s.overdue ? p.neg : p.sub, textTransform: 'uppercase' }}>{s.settled ? 'Settled' : s.overdue ? 'Overdue, owes you' : 'Owes you today'}</Text>
          <Text testID="byaazloan.due" style={{ fontSize: 38, fontWeight: '700', letterSpacing: -0.6, color: p.text }}>
            {fmt(s.totalDue)}
          </Text>
          <Text style={{ fontSize: 15, color: p.sub }}>
            {fmt(s.principalLeft)} principal, {fmt(s.interestDue)} interest
          </Text>
        </View>
        <Card>
          <Row icon="cash" iconTone="green" title={`Given ${dmy(existing.startOn)}`} meta={`${spanLabel(s.months)} ago`} value={fmt(existing.principalMinor)} />
          <Row icon="income" iconTone="orange" title="Interest" meta={rateLabel(existing)} value={s.settled ? fmt(s.interestCharged) : fmt(s.perMonth)} subValue={s.settled ? 'charged in all' : 'each month now'} />
          <Row icon="check" iconTone="blue" title="Paid so far" meta={`${fmt(s.interestPaid)} interest, ${fmt(s.principalPaid)} principal`} value={fmt(s.paid)} last={!existing.dueOn && !existing.phone && !existing.note} />
          {existing.dueOn ? <Row icon="calendar" iconTone={s.overdue ? 'red' : 'gray'} title="Pay back by" value={dmy(existing.dueOn)} last={!existing.phone && !existing.note} /> : null}
          {existing.phone ? <Row icon="call" iconTone="gray" title="Phone" value={existing.phone} last={!existing.note} /> : null}
          {existing.note ? <Row icon="tag" iconTone="gray" title="For" value={existing.note} last /> : null}
        </Card>

        {s.settled ? null : (
          <>
            <GroupLabel>Money received</GroupLabel>
            <Card>
              {field('Amount', <TextInput testID="byaazloan.paid" value={paid} onChangeText={setPaid} placeholder={`${existing.currency} 0.00`} placeholderTextColor={p.chev} keyboardType="decimal-pad" style={input} />)}
              {field('Paid on', <TextInput testID="byaazloan.paid-on" value={paidOn} onChangeText={setPaidOn} placeholder="YYYY-MM-DD" placeholderTextColor={p.chev} style={input} />)}
              {field('Note', <TextInput value={paidNote} onChangeText={setPaidNote} placeholder="Cash, UPI…" placeholderTextColor={p.chev} style={input} />, true)}
            </Card>
            {error ? (
              <Text testID="byaazloan.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
                {error}
              </Text>
            ) : (
              <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, marginHorizontal: 4 }}>A payment clears the interest first. What is left comes off the principal.</Text>
            )}
            <PrimaryButton testID="byaazloan.record" label="Record payment" onPress={record} />
          </>
        )}
        <PrimaryButton testID="byaazloan.invoice" tone={s.settled ? 'accent' : 'plain'} label={s.settled ? 'Make final statement' : 'Make invoice'} onPress={invoice} />

        <GroupLabel>Account</GroupLabel>
        <Card>
          {rows.map((r, i) => (
            <Row
              key={`${r.date}-${i}`}
              testID={`byaazloan.row.${i}`}
              icon={r.what === 'Payment' ? 'check' : r.what === 'Loan given' ? 'cash' : 'income'}
              iconTone={r.what === 'Payment' ? 'blue' : r.what === 'Loan given' ? 'green' : 'orange'}
              title={r.note ? `${r.what}: ${r.note}` : r.what}
              meta={`${dmy(r.date)} · left ${fmt(r.principalAfter + r.interestDueAfter)}`}
              value={r.what === 'Payment' ? `-${fmt(r.paidMinor)}` : r.what === 'Loan given' ? fmt(r.principalAfter) : `+${fmt(r.interestMinor)}`}
              {...(r.what === 'Payment' && r.interestMinor ? { subValue: `+${fmt(r.interestMinor)} interest` } : {})}
              last={i === rows.length - 1}
            />
          ))}
        </Card>

        {confirm ? (
          <View style={{ gap: 8, marginTop: 8 }}>
            <PrimaryButton
              testID="byaazloan.confirm"
              label={confirm === 'delete' ? 'Delete this loan and its account' : 'Close it. Interest stops today.'}
              onPress={() => {
                if (confirm === 'delete') setLoans(loans.filter((x) => x.id !== existing.id));
                else patch({ ...existing, closedOn: today });
                close();
              }}
            />
            <PrimaryButton tone="plain" label="Keep it" onPress={() => setConfirm('')} />
          </View>
        ) : (
          <>
            {existing.closedOn ? (
              <PrimaryButton
                tone="plain"
                label="Open it again"
                onPress={() => {
                  const { closedOn: _gone, ...rest } = existing;
                  patch(rest);
                }}
              />
            ) : (
              <PrimaryButton testID="byaazloan.close" tone="plain" label={s.totalDue ? 'Close without full payment' : 'Mark as closed'} onPress={() => setConfirm('close')} />
            )}
            <PrimaryButton testID="byaazloan.delete" tone="plain" label="Delete loan" onPress={() => setConfirm('delete')} />
          </>
        )}
      </SheetScreen>
    );
  }

  const m = tryParseAmount(amount, currency);
  const r = Number(rate.replace(',', '.'));
  const preview = m && m.minor > 0 && r > 0 ? formatMoney(money(Math.round((m.minor * (per === 'month' ? r : r / 12)) / 100), currency)) : '';
  const save = () => {
    if (!person.trim()) return setError('Add the name of the person');
    if (!m || m.minor <= 0) return setError('Enter the amount lent, like 1,00,000');
    if (!(r > 0) || r > 100) return setError('Enter the interest rate, like 2');
    if (!isDate(startOn) || startOn > today) return setError('Given on a date up to today, as YYYY-MM-DD');
    if (dueOn && (!isDate(dueOn) || dueOn < startOn)) return setError('Pay back date after the loan date, or leave it empty');
    const next: ByaazLoan = {
      id: existing?.id ?? newId('byz'),
      person: person.trim(),
      currency,
      principalMinor: m.minor,
      ratePct: r,
      per,
      kind,
      startOn,
      payments: existing?.payments.filter((x) => x.on >= startOn) ?? [],
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(dueOn ? { dueOn } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(existing?.closedOn ? { closedOn: existing.closedOn } : {}),
    };
    setLoans(existing ? loans.map((x) => (x.id === next.id ? next : x)) : [...loans, next]);
    close();
  };

  return (
    <SheetScreen testID="byaazloan.form" title={existing ? 'Edit loan' : 'New loan'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="byaazloan.save" label="Save" bold onPress={save} />}>
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} /> : null}
      <Card>
        {field('Given to', <TextInput testID="byaazloan.person" value={person} onChangeText={setPerson} placeholder="Name" placeholderTextColor={p.chev} style={input} />)}
        {field('Phone', <TextInput value={phone} onChangeText={setPhone} placeholder="Optional" placeholderTextColor={p.chev} keyboardType="phone-pad" style={input} />)}
        {field('Amount', <TextInput testID="byaazloan.amount" value={amount} onChangeText={setAmount} placeholder={`${currency} 0.00`} placeholderTextColor={p.chev} keyboardType="decimal-pad" style={input} />)}
        {field('Given on', <TextInput testID="byaazloan.start" value={startOn} onChangeText={setStartOn} placeholder="YYYY-MM-DD" placeholderTextColor={p.chev} style={input} />)}
        {field('Pay back by', <TextInput value={dueOn} onChangeText={setDueOn} placeholder="Optional, YYYY-MM-DD" placeholderTextColor={p.chev} style={input} />)}
        {field('For', <TextInput value={note} onChangeText={setNote} placeholder="Shop, wedding…" placeholderTextColor={p.chev} style={input} />, true)}
      </Card>

      <GroupLabel>Interest</GroupLabel>
      <Card>{field('Rate %', <TextInput testID="byaazloan.rate" value={rate} onChangeText={setRate} placeholder="2" placeholderTextColor={p.chev} keyboardType="decimal-pad" style={input} />, true)}</Card>
      <Segmented<'month' | 'year'>
        testID="byaazloan.per"
        options={[
          { key: 'month', label: 'Per month' },
          { key: 'year', label: 'Per year' },
        ]}
        value={per}
        onChange={setPer}
      />
      <Segmented<'simple' | 'compound'>
        testID="byaazloan.kind"
        options={[
          { key: 'simple', label: 'Simple' },
          { key: 'compound', label: 'Compound' },
        ]}
        value={kind}
        onChange={setKind}
      />
      {error ? (
        <Text testID="byaazloan.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
          {error}
        </Text>
      ) : (
        <Text testID="byaazloan.preview" style={{ fontSize: 13, lineHeight: 18, color: p.sub, marginHorizontal: 4 }}>
          {preview ? `${preview} interest a month to start. ` : ''}
          {kind === 'simple' ? 'Simple: interest on the principal left only.' : 'Compound: interest not paid by each monthly date joins the principal.'}
        </Text>
      )}
    </SheetScreen>
  );
}
