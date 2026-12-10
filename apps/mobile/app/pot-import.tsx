import { useState } from 'react';
import { Platform } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { File } from 'expo-file-system';
import { balanceOf, formatMoney, money } from '@tijori/core';
import { Card, GroupLabel, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { balanceAsOf } from '../lib/clock';
import { withoutLock } from '../lib/lock-hold';
import { parseStatement, planImport, type ImportPlan } from '../lib/pot-import';
import { useTheme } from '../lib/theme';
import { readXls } from '../lib/xls';

/** Loads a Liv statement (.xls) into a savings pot: top ups, withdrawals and interest, with the right balance. */
export default function PotImport() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { accounts, store, categories, addCategory, replaceEntries } = useAppState();
  const pot = accounts.find((a) => a.id === id && a.kind === 'pot');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/banks'));
  if (!pot) return null;
  const fm = (minor: number) => formatMoney(money(minor, pot.currency));
  const now = balanceOf(pot.id, pot.currency, store.entries(), balanceAsOf()).minor;

  const pick = async () => {
    setError('');
    setPlan(null);
    try {
      if (Platform.OS === 'web') throw new Error('Pick the file on the phone');
      const r = await withoutLock(() => File.pickFileAsync({ mimeTypes: ['application/vnd.ms-excel', 'application/octet-stream', '*/*'] }));
      if (r.canceled || !r.result) return;
      const bytes = new Uint8Array(await r.result.arrayBuffer());
      const rows = parseStatement(readXls(bytes));
      const interest = categories.find((c) => c.kind === 'income' && c.name.toLowerCase() === 'interest');
      const next = planImport(rows, store.entries(), pot.id, interest?.id);
      if (rows.some((x) => x.currency !== pot.currency)) throw new Error(`The statement is not in ${pot.currency}`);
      setPlan(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file');
    }
  };

  const apply = () => {
    if (!plan) return;
    const cat = plan.needsInterestCategory ? addCategory('Interest', 'income') : undefined;
    const add = cat ? plan.add.map((e) => (e.kind === 'income' ? { ...e, categoryId: cat.id } : e)) : plan.add;
    replaceEntries(plan.remove, add);
    close();
  };

  const match = plan ? plan.closingMinor === plan.statementClosingMinor : false;
  return (
    <SheetScreen testID="pot-import.screen" title="Import statement" left={<NavLink label="Cancel" onPress={close} />} right={plan && match ? <NavLink testID="pot-import.apply" label="Import" bold onPress={apply} /> : undefined}>
      <Text style={{ fontSize: 15, color: p.sub }}>Pick the Transactions.xls file from Liv. Tijori loads every top up, withdrawal and interest payment into {pot.institution} and replaces the entries up to the last day of the file.</Text>
      <PrimaryButton testID="pot-import.pick" label={plan ? 'Pick another file' : 'Pick statement file'} onPress={pick} />
      {error ? (
        <Text testID="pot-import.error" style={{ fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      {plan ? (
        <>
          <GroupLabel>Preview</GroupLabel>
          <Card style={{ padding: 16, gap: 6 }}>
            <Text style={{ fontSize: 15, color: p.text }}>
              {plan.add.length} rows, {plan.from} to {plan.to}
            </Text>
            <Text style={{ fontSize: 15, color: p.text }}>Interest paid: {fm(plan.interestMinor)}</Text>
            <Text style={{ fontSize: 15, color: p.text }}>Balance after import: {fm(plan.closingMinor)}</Text>
            <Text style={{ fontSize: 15, color: p.sub }}>Balance now: {fm(now)}</Text>
            <Text style={{ fontSize: 15, color: p.sub }}>Entries replaced: {plan.remove.length}</Text>
            <Text testID="pot-import.match" style={{ fontSize: 13, color: match ? p.pos : p.neg }}>
              {match ? 'Matches the statement balance.' : `Does not match the statement balance of ${fm(plan.statementClosingMinor)}. Nothing was changed.`}
            </Text>
          </Card>
        </>
      ) : null}
    </SheetScreen>
  );
}
