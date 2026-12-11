import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { FormInput, FormRow, isDate, num } from '../components/form';
import { Card, Empty, GroupLabel, NavLink, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { shortDate } from '../lib/bills';
import { newId } from '../lib/ids';
import { addDays } from '@tijori/core';
import { LOANS_KEY, emiFor, emisLeft, endsOn, nextEmi, totalPayable, type Loan } from '../lib/loans';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';

/** A loan or EMI taken on a credit card. Give the amount, the months and the charges. Tijori works out the EMI,
 *  shows it every month in Upcoming and takes the unpaid amount off the card's available limit. */
export default function LoanSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id, card } = useLocalSearchParams<{ id?: string; card?: string }>();
  const { settings, accounts } = useAppState();
  const [loans, setLoans] = usePersisted<Loan[]>(settings, LOANS_KEY, []);
  const ex = loans.find((l) => l.id === id);
  const cards = accounts.filter((a) => a.kind === 'card');
  const [cardId, setCardId] = useState(ex?.cardId ?? card ?? cards[0]?.id ?? '');
  const acc = cards.find((a) => a.id === cardId);
  const currency = acc?.currency ?? ex?.currency ?? 'AED';
  const [name, setName] = useState(ex?.name ?? '');
  const [amount, setAmount] = useState(ex?.principalMinor ? String(ex.principalMinor / 100) : '');
  const [rate, setRate] = useState(ex?.ratePct !== undefined ? String(ex.ratePct) : '0');
  const today = todayIso();
  // A loan saved before first EMI dates existed starts from its next EMI, with what is left as the months.
  const exFirst = ex ? (ex.firstOn ?? nextEmi(ex, today) ?? '') : '';
  const [tenure, setTenure] = useState(ex ? String(ex.firstOn ? (ex.tenure ?? ex.left) : emisLeft(ex, today)) : '');
  const [fee, setFee] = useState(ex?.feeMinor ? String(ex.feeMinor / 100) : '');
  const [vat, setVat] = useState('');
  const [emiText, setEmiText] = useState(ex ? String(ex.emiMinor / 100) : '');
  const [emiTouched, setEmiTouched] = useState(!!ex);
  const [first, setFirst] = useState(exFirst);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/cards'));

  const months = Math.round(num(tenure));
  const autoEmi = emiFor(Math.round(num(amount) * 100), num(rate), months);
  const emiMinor = emiTouched ? Math.round(num(emiText) * 100) : autoEmi;
  const firstOk = isDate(first);
  const d = firstOk ? Math.min(28, Number(first.slice(8, 10))) : 0;
  const valid = !!acc && name.trim().length > 0 && num(amount) > 0 && months >= 1 && emiMinor > 0 && firstOk;
  const draft: Loan | null = valid
    ? {
        id: ex?.id ?? newId('loan'),
        name: name.trim(),
        currency,
        emiMinor,
        day: d,
        left: months,
        asOf: addDays(first, -1),
        firstOn: first,
        cardId,
        principalMinor: Math.round(num(amount) * 100),
        ratePct: Math.max(0, num(rate)),
        tenure: months,
        ...(num(fee) + num(vat) > 0 ? { feeMinor: Math.round((num(fee) + num(vat)) * 100) } : {}),
      }
    : null;
  const next = draft ? nextEmi(draft, today) : null;
  const end = draft ? endsOn(draft, today) : null;
  const fmt = (m: number) => formatMoney(money(m, currency));

  const save = () => {
    if (!draft) return setError('Fill the name, loan amount, months and the first EMI date');
    setLoans(ex ? loans.map((l) => (l.id === ex.id ? draft : l)) : [...loans, draft]);
    close();
  };

  if (cards.length === 0) {
    return (
      <SheetScreen testID="loan.screen" title="Card loan" left={<NavLink label="Close" onPress={close} />}>
        <Card>
          <Empty testID="loan.no-card" title="Add a credit card first" body="A loan or EMI sits on a credit card. Add the card, then add the loan from it." />
        </Card>
      </SheetScreen>
    );
  }

  return (
    <SheetScreen testID="loan.screen" title={ex ? 'Edit card loan' : 'New card loan'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="loan.save" label="Save" bold onPress={save} />}>
      <GroupLabel>On card</GroupLabel>
      <Card>
        {cards.map((a, i) => (
          <Pressable
            key={a.id}
            testID={`loan.card.${a.id}`}
            onPress={() => setCardId(a.id)}
            style={{ minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', borderBottomWidth: i === cards.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
          >
            <Text style={{ flex: 1, fontSize: 17, color: p.text }}>{`${a.institution}${a.last4 ? ` ••${a.last4}` : ''} · ${a.currency}`}</Text>
            {cardId === a.id ? <Text style={{ fontSize: 17, color: p.link }}>✓</Text> : null}
          </Pressable>
        ))}
      </Card>

      <Card>
        <FormRow label="Name">
          <FormInput testID="loan.name" value={name} onChange={setName} placeholder="Phone, Laptop, Cash loan" />
        </FormRow>
        <FormRow label="Loan amount">
          <FormInput testID="loan.amount" value={amount} onChange={setAmount} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Months">
          <FormInput testID="loan.tenure" value={tenure} onChange={setTenure} placeholder="12" keyboard="number-pad" />
        </FormRow>
        <FormRow label="Interest % a year">
          <FormInput testID="loan.rate" value={rate} onChange={setRate} placeholder="0" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Processing charges">
          <FormInput testID="loan.fee" value={fee} onChange={setFee} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="VAT on charges">
          <FormInput testID="loan.vat" value={vat} onChange={setVat} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="EMI each month">
          <FormInput
            testID="loan.emi"
            value={emiTouched ? emiText : autoEmi ? String(autoEmi / 100) : ''}
            onChange={(t) => {
              setEmiTouched(true);
              setEmiText(t);
            }}
            placeholder="Worked out for you"
            keyboard="decimal-pad"
          />
        </FormRow>
        <FormRow label="First EMI date" last>
          <DateField testID="loan.first" value={first} onChange={setFirst} title="First EMI on" />
        </FormRow>
      </Card>

      {draft ? (
        <Text testID="loan.summary" style={{ marginHorizontal: 16, fontSize: 13, lineHeight: 19, color: p.sub }}>
          {`${fmt(draft.emiMinor)} a month for ${emisLeft(draft, today)} more months. Next EMI ${next ? shortDate(next) : '-'}, last one ${end ? shortDate(end) : '-'}. You pay ${fmt(totalPayable(draft))} in all, with charges. About ${fmt(draft.emiMinor * draft.left)} of it is still ahead and ${fmt(draft.principalMinor ?? 0)} of the card limit is blocked until you repay.`}
        </Text>
      ) : null}
      {emiTouched && !ex ? (
        <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.link }} onPress={() => setEmiTouched(false)}>
          Use the worked out EMI again
        </Text>
      ) : null}
      {error ? <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.neg }}>{error}</Text> : null}
      {ex ? (
        <Pressable
          testID="loan.delete"
          onPress={() => {
            setLoans(loans.filter((l) => l.id !== ex.id));
            close();
          }}
          style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 17, fontWeight: '600', color: p.neg }}>Delete</Text>
        </Pressable>
      ) : null}
      <View style={{ height: 8 }} />
    </SheetScreen>
  );
}
