import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { File } from 'expo-file-system';
import { formatMoney, money } from '@tijori/core';
import { Card, GroupLabel, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { parseBankStatement, planBankImport, type ParsedStatement, type StatementPlan } from '../lib/bank-import';
import { withoutLock } from '../lib/lock-hold';
import { useTheme } from '../lib/theme';
import { readXls } from '../lib/xls';
import { recallPdfText } from '../lib/share-in';
import { readPdfText } from '../modules/sms-reader';
import { FormInput, FormRow } from '../components/form';

/** Loads a bank statement (.xls or .csv) into an account: new lines are added, lines already there are skipped, and the balance is made to match. */
export default function BankImport() {
  const router = useRouter();
  const { p } = useTheme();
  const { id, file } = useLocalSearchParams<{ id?: string; file?: string }>();
  const { accounts, store, replaceEntries } = useAppState();
  const acc = accounts.find((a) => a.id === id);
  const [parsed, setParsed] = useState<{ st: ParsedStatement; plan: StatementPlan } | null>(null);
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [lockedPdf, setLockedPdf] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/banks'));
  const shared = useRef('');
  useEffect(() => {
    if (!file || !acc || shared.current === file) return;
    shared.current = file;
    new File(file)
      .arrayBuffer()
      .then((b) => {
        const bytes = new Uint8Array(b);
        return bytes[0] === 0x25 && bytes[1] === 0x50 ? loadPdf(file) : load(bytes);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not read this file'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, acc?.id]);
  if (!acc) return null;
  const fm = (minor: number) => formatMoney(money(minor, acc.currency));

  /** A PDF statement: text from the share screen if it was unlocked there, else read now with the password typed here. */
  const loadPdf = async (uri: string) => {
    if (!acc) return;
    let text = recallPdfText(uri);
    if (text === undefined) {
      try {
        text = await readPdfText(uri, password.trim());
      } catch (e) {
        if ((e as { code?: string })?.code === 'BAD_PASSWORD' || /password/i.test(String(e))) {
          setLockedPdf(uri);
          throw new Error(password.trim() ? 'Wrong password. Try again.' : 'This PDF has a password. Type it below.');
        }
        throw e;
      }
    }
    setLockedPdf('');
    const st = parseBankStatement({ text, account: acc.last4 });
    if (st.currency && st.currency !== acc.currency) throw new Error(`This statement is in ${st.currency}. ${acc.institution} is in ${acc.currency}.`);
    setParsed({ st, plan: planBankImport(st, store.entries(), acc.id, acc.currency, store.recentMessages()) });
  };

  const load = (bytes: Uint8Array) => {
    if (!acc) return;
    const isXls = bytes[0] === 0xd0 && bytes[1] === 0xcf;
    const st = parseBankStatement(isXls ? { rows: readXls(bytes) } : { text: new TextDecoder('utf-8').decode(bytes) });
    if (st.currency && st.currency !== acc.currency) throw new Error(`This statement is in ${st.currency}. ${acc.institution} is in ${acc.currency}.`);
    setParsed({ st, plan: planBankImport(st, store.entries(), acc.id, acc.currency, store.recentMessages()) });
  };

  const pick = async () => {
    setError('');
    setParsed(null);
    try {
      if (Platform.OS === 'web') throw new Error('Pick the file on the phone');
      const r = await withoutLock(() => File.pickFileAsync({ mimeTypes: ['*/*'] }));
      if (r.canceled || !r.result) return;
      const bytes = new Uint8Array(await r.result.arrayBuffer());
      if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) await loadPdf(r.result.uri);
      else load(bytes);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file');
    }
  };

  const apply = () => {
    if (!parsed) return;
    replaceEntries(parsed.plan.remove, parsed.plan.add);
    close();
  };

  const plan = parsed?.plan;
  const lines = plan ? plan.add.filter((e) => e.kind !== 'adjustment').length : 0;
  return (
    <SheetScreen testID="bank-import.screen" title="Import statement" left={<NavLink label="Cancel" onPress={close} />} right={plan ? <NavLink testID="bank-import.apply" label="Import" bold onPress={apply} /> : undefined}>
      <Text style={{ fontSize: 15, color: p.sub }}>
        Pick the statement file from {acc.institution}. Liv (.xls), Axis (.csv or PDF) and HDFC (.xls) work. Clear SMS matches are skipped. Uncertain matches are kept and flagged in the preview.
      </Text>
      <PrimaryButton testID="bank-import.pick" label={plan ? 'Pick another file' : 'Pick statement file'} onPress={pick} />
      {error ? (
        <Text testID="bank-import.error" style={{ fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      {lockedPdf ? (
        <>
          <Card>
            <FormRow label="PDF password" last>
              <FormInput testID="bank-import.password" value={password} onChange={setPassword} placeholder="The password for this statement" raw secure />
            </FormRow>
          </Card>
          <PrimaryButton
            testID="bank-import.unlock"
            label="Open the PDF"
            disabled={!password.trim()}
            onPress={() => {
              setError('');
              loadPdf(lockedPdf).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not read this file'));
            }}
          />
        </>
      ) : null}
      {plan && parsed ? (
        <>
          <GroupLabel>Preview</GroupLabel>
          <Card style={{ padding: 16, gap: 6 }}>
            <Text style={{ fontSize: 15, color: p.text }}>
              {parsed.st.rows.length} lines, {plan.from} to {plan.to}
            </Text>
            <Text style={{ fontSize: 15, color: p.text }}>New: {lines}</Text>
            <Text style={{ fontSize: 15, color: p.sub }}>Already in Tijori: {plan.duplicates}</Text>
            {plan.possibleSmsOverlaps > 0 ? <Text style={{ fontSize: 13, color: p.sub }}>Possible SMS overlaps kept: {plan.possibleSmsOverlaps}. Review these transactions after import.</Text> : null}
            <Text style={{ fontSize: 15, color: p.text }}>Balance after import: {fm(plan.closingMinor)}</Text>
            {plan.adjustMinor !== 0 ? <Text style={{ fontSize: 13, color: p.sub }}>A balance adjustment of {fm(plan.adjustMinor)} brings the ledger to the statement balance. It does not verify individual transactions.</Text> : null}
          </Card>
        </>
      ) : null}
    </SheetScreen>
  );
}
