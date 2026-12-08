import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BANK_PROFILES, balanceOf, findProfile, formatMoney, type Account, type AccountKind, type CurrencyCode } from '@tijori/core';
import { Card, GroupLabel, NavLink, PrimaryButton, Segmented, SheetScreen, noOutline } from '../components/ui';
import * as Clipboard from 'expo-clipboard';
import { useAppState } from '../lib/app-state';
import { readJson, writeJson } from '../lib/persisted';
import { BANK_DETAILS_KEY, hasDetail, transferText, type BankDetail, type BankDetails } from '../lib/report';
import { newId } from '../lib/ids';
import { tryParseAmount } from '../lib/amount';
import { balanceAsOf, nowLocal } from '../lib/clock';
import { useTheme } from '../lib/theme';

const CURRENCIES: CurrencyCode[] = ['AED', 'USD', 'INR'];
const splitSenders = (t: string) => [
  ...new Set(
    t
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

/** Add an account (no id) or edit one (?id=). For a bank Tijori knows, picking it fills in the
 *  SMS senders; for any other bank, the user types the sender name from their SMS app. */
export default function BankSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id, kind: kindParam } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const { accounts, saveAccount, removeAccount, addEntry, store, settings } = useAppState();
  const existing = accounts.find((a) => a.id === id);
  const [name, setName] = useState(existing?.institution ?? '');
  const [kind, setKind] = useState<AccountKind>(existing?.kind ?? (kindParam === 'card' || kindParam === 'cash' ? kindParam : 'bank'));
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? accounts[0]?.currency ?? 'AED');
  const [last4, setLast4] = useState(existing?.last4 ?? '');
  const [senders, setSenders] = useState(existing?.smsSenders.join(', ') ?? '');
  const current = existing ? balanceOf(existing.id, existing.currency, store.entries(), balanceAsOf()).minor : 0;
  const [balanceText, setBalanceText] = useState(existing ? ((existing.kind === 'card' ? -current : current) / 100).toFixed(2) : '');
  const saved0 = existing ? (readJson<BankDetails>(settings, BANK_DETAILS_KEY, {})[existing.id] ?? {}) : {};
  const [det, setDet] = useState<BankDetail>(saved0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/banks'));
  const isCash = kind === 'cash';
  const isCard = kind === 'card';
  const used = existing ? store.entries().filter((e) => e.accountId === existing.id).length : 0;
  const known = BANK_PROFILES.filter((b) => b.currency === currency);

  const pickKnown = (bank: string) => {
    const prof = BANK_PROFILES.find((b) => b.bank === bank)!;
    setName(prof.bank);
    setSenders(prof.senders.join(', '));
  };

  const save = () => {
    if (!name.trim()) return setError('Add a name, like SBI or ADCB');
    if (last4 && !/^\d{4}$/.test(last4)) return setError('Last 4 digits should be 4 numbers, or leave it empty');
    const list = isCash ? [] : splitSenders(senders);
    if (!isCash && list.length === 0) return setError('Add the SMS sender name so Tijori can read this bank’s messages');
    const clash = accounts.find((a) => a.id !== existing?.id && a.currency === currency && a.institution.toLowerCase() === name.trim().toLowerCase() && (a.last4 ?? '') === last4);
    if (clash) return setError('You already have this account');
    const account: Account = {
      id: existing?.id ?? newId('acc'),
      profileId: existing?.profileId ?? 'me',
      currency,
      kind,
      institution: name.trim(),
      smsSenders: list,
      ...(last4 ? { last4 } : {}),
    };
    // A typed balance different from the ledger's becomes one "Balance update" entry for the
    // difference, so the history still explains every change.
    let target: number | null = null;
    if (balanceText.trim()) {
      const neg = balanceText.trim().startsWith('-');
      const parsed = tryParseAmount(balanceText.replace('-', ''), currency);
      if (!parsed) return setError('Balance should be a number, like 12,480.50');
      // A card is typed as what you owe, so owing 5,000 is a ledger balance of minus 5,000.
      const typed = neg ? -parsed.minor : parsed.minor;
      target = isCard ? -typed : typed;
    }
    saveAccount(account);
    {
      const all = readJson<BankDetails>(settings, BANK_DETAILS_KEY, {});
      const clean = Object.fromEntries(
        Object.entries(det)
          .map(([k, v]) => [k, (v ?? '').trim()])
          .filter(([, v]) => v),
      ) as BankDetail;
      const next = { ...all };
      if (kind === 'bank' && hasDetail(clean)) next[account.id] = clean;
      else delete next[account.id];
      writeJson(settings, BANK_DETAILS_KEY, next);
    }
    if (target !== null && target !== current) {
      addEntry({
        id: newId('ent'),
        accountId: account.id,
        kind: existing ? 'adjustment' : 'opening',
        money: { minor: target - current, currency },
        occurredAt: nowLocal(),
        source: 'manual',
        merchant: existing ? 'Balance update' : 'Opening balance',
      });
    }
    close();
  };

  const input = { ...noOutline, flex: 1, minWidth: 0, fontSize: 17, color: p.text, textAlign: 'right' as const, paddingVertical: 10 };
  const field = (label: string, el: React.ReactNode, last?: boolean) => (
    <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text numberOfLines={1} style={{ fontSize: 17, color: p.text, width: 118, flexShrink: 0 }}>
        {label}
      </Text>
      {el}
    </View>
  );
  const matched = !isCash && senders ? splitSenders(senders).some((s) => findProfile(s, BANK_PROFILES)) : false;

  return (
    <SheetScreen testID="bank.screen" title={existing ? 'Edit account' : 'New account'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="bank.save" label="Save" bold onPress={save} />}>
      <Segmented<AccountKind>
        testID="bank.kind"
        options={[
          { key: 'bank', label: 'Bank' },
          { key: 'card', label: 'Card' },
          { key: 'cash', label: 'Cash' },
        ]}
        value={kind}
        onChange={setKind}
      />
      {!existing ? <Segmented<CurrencyCode> testID="bank.currency" options={CURRENCIES.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} /> : null}

      {!existing && !isCash && known.length > 0 ? (
        <>
          <GroupLabel>Quick pick</GroupLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {known.map((b) => (
              <Pressable key={b.bank} onPress={() => pickKnown(b.bank)} style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', backgroundColor: name === b.bank ? '#0A66D6' : p.card }}>
                <Text style={{ fontSize: 14, fontWeight: '500', color: name === b.bank ? '#FFFFFF' : p.text }}>{b.bank}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Card>
        {field('Name', <TextInput testID="bank.name" value={name} onChangeText={setName} placeholder={isCash ? 'Cash wallet' : 'SBI, ADCB, Citi…'} placeholderTextColor={p.chev} style={input} />)}
        {field(
          isCard ? 'Owed now' : 'Balance now',
          <TextInput testID="bank.balance" value={balanceText} onChangeText={setBalanceText} placeholder="0.00" placeholderTextColor={p.chev} keyboardType="numbers-and-punctuation" style={input} />,
          isCash,
        )}
        {!isCash ? field('Last 4 digits', <TextInput testID="bank.last4" value={last4} onChangeText={setLast4} placeholder="Optional" placeholderTextColor={p.chev} keyboardType="number-pad" maxLength={4} style={input} />) : null}
        {!isCash ? field('SMS from', <TextInput testID="bank.senders" value={senders} onChangeText={setSenders} placeholder="e.g. SBIINB" placeholderTextColor={p.chev} autoCapitalize="characters" style={input} />, true) : null}
      </Card>
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
        {isCard
          ? existing
            ? current > 0
              ? `Tijori has ${formatMoney({ minor: current, currency })} as credit on this card, so it shows nothing owed. If you owe an amount, type it as a plain number like 2019.87, without a minus sign.`
              : `Tijori shows ${formatMoney({ minor: Math.max(0, -current), currency })} owed. Type the outstanding your card app shows and Tijori logs the difference. A card is not part of your balance or net worth.`
            : 'What you owe on this card today. Leave empty for zero. A card is not part of your balance or net worth.'
          : existing
            ? `Tijori has ${formatMoney({ minor: current, currency })}. Type what your bank shows and Tijori logs the difference as a balance update.`
            : 'What this account holds today. Leave empty for zero.'}
      </Text>
      {kind === 'bank' ? (
        <>
          <GroupLabel>Transfer details</GroupLabel>
          <Card>
            {field('Holder name', <TextInput testID="bank.holder" value={det.holder ?? ''} onChangeText={(v) => setDet({ ...det, holder: v })} placeholder="Name on account" placeholderTextColor={p.chev} style={input} />)}
            {field('Account no.', <TextInput testID="bank.number" value={det.number ?? ''} onChangeText={(v) => setDet({ ...det, number: v })} placeholder="Optional" placeholderTextColor={p.chev} keyboardType="number-pad" style={input} />)}
            {field(
              'IBAN',
              <TextInput
                testID="bank.iban"
                value={det.iban ?? ''}
                onChangeText={(v) => setDet({ ...det, iban: v.toUpperCase().replace(/\s/g, '') })}
                placeholder="AE..."
                placeholderTextColor={p.chev}
                autoCapitalize="characters"
                style={input}
              />,
            )}
            {field(
              'IFSC',
              <TextInput
                testID="bank.ifsc"
                value={det.ifsc ?? ''}
                onChangeText={(v) => setDet({ ...det, ifsc: v.toUpperCase().replace(/\s/g, '') })}
                placeholder="Indian banks"
                placeholderTextColor={p.chev}
                autoCapitalize="characters"
                style={input}
              />,
            )}
            {field(
              'SWIFT / BIC',
              <TextInput
                testID="bank.swift"
                value={det.swift ?? ''}
                onChangeText={(v) => setDet({ ...det, swift: v.toUpperCase().replace(/\s/g, '') })}
                placeholder="Optional"
                placeholderTextColor={p.chev}
                autoCapitalize="characters"
                style={input}
              />,
            )}
            {field('Branch', <TextInput testID="bank.branch" value={det.branch ?? ''} onChangeText={(v) => setDet({ ...det, branch: v })} placeholder="Optional" placeholderTextColor={p.chev} style={input} />, true)}
          </Card>
          <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Stays on this phone. It goes into a report or backup only when you choose to share one.</Text>
          {name.trim() && hasDetail(det) ? (
            <PrimaryButton
              testID="bank.copy"
              tone="plain"
              label={copied ? 'Copied' : 'Copy details to share'}
              onPress={() => {
                void Clipboard.setStringAsync(transferText({ institution: name.trim(), currency, kind, ...(last4 ? { last4 } : {}) }, det, false));
                setCopied(true);
              }}
            />
          ) : null}
        </>
      ) : null}
      {!isCash ? (
        <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
          Open your SMS app and look at who sends this bank’s alerts, like “AD-SBIINB” or “ADCBAlert”. Type that name. Separate more than one with a comma.
          {matched ? ' Tijori knows this bank’s messages.' : senders ? ' Tijori reads it with its general bank reader.' : ''}
        </Text>
      ) : null}
      {error ? (
        <Text testID="bank.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}

      {existing ? (
        confirmDelete ? (
          <View style={{ gap: 8, marginTop: 12 }}>
            <Text style={{ textAlign: 'center', fontSize: 13, color: p.sub }}>{used ? `Its ${used} past entr${used === 1 ? 'y stays' : 'ies stay'} in Activity.` : 'Nothing is logged on it yet.'}</Text>
            <PrimaryButton
              testID="bank.delete.confirm"
              label={`Remove ${existing.institution}`}
              onPress={() => {
                removeAccount(existing.id);
                close();
              }}
            />
            <PrimaryButton tone="plain" label="Keep it" onPress={() => setConfirmDelete(false)} />
          </View>
        ) : (
          <Pressable testID="bank.delete" onPress={() => setConfirmDelete(true)} style={{ marginTop: 12, height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 17, color: p.neg }}>Remove account</Text>
          </Pressable>
        )
      ) : null}
    </SheetScreen>
  );
}
