import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import * as DocumentPicker from 'expo-document-picker';
import { withoutLock } from '../lib/lock-hold';
import { readPdfText } from '../modules/sms-reader';
import { useRouter } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { auditStatement, formatMoney, type AuditResult, type StatementLine } from '@tijori/core';
import { Card, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { nowLocal } from '../lib/clock';
import { newId } from '../lib/ids';
import { AUDITS_KEY, usePersisted, type AuditRecord } from '../lib/persisted';
import { parseStatement } from '../lib/plans';
import { accountLabel } from '../lib/present';
import { tone, useTheme } from '../lib/theme';

/** Monthly statement audit: paste the statement's rows, Tijori matches each to a saved entry and
 *  lists what is missing or differs. Missing lines can be added in one tap. */
export default function Statements() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, store, settings, addEntry } = useAppState();
  const banks = accounts.filter((a) => a.kind !== 'cash');
  const [accountId, setAccountId] = useState(banks[0]?.id ?? accounts[0]?.id ?? '');
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ audit: AuditResult; lines: StatementLine[]; skipped: number } | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [history, setHistory] = usePersisted<AuditRecord[]>(settings, AUDITS_KEY, []);
  const account = accounts.find((a) => a.id === accountId);
  const [pdfPassword, setPdfPassword] = useState('');
  const [pdfNote, setPdfNote] = useState('');

  const pickPdf = async () => {
    setPdfNote('');
    const r = await withoutLock(() => DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true }));
    if (r.canceled || !r.assets?.[0]) return;
    try {
      setPdfNote('Reading…');
      const t = await readPdfText(r.assets[0].uri, pdfPassword.trim());
      setText(t);
      setPdfNote('PDF read. Tap Check against Tijori.');
    } catch (e) {
      const code = (e as { code?: string }).code;
      setPdfNote(code === 'BAD_PASSWORD' ? 'This PDF needs a password. Type it above and pick again.' : e instanceof Error ? e.message : String(e));
    }
  };
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  const run = () => {
    if (!account) return;
    const { lines, skipped } = parseStatement(text, account.currency);
    const audit = auditStatement(
      lines,
      store.entries().filter((e) => e.accountId === account.id),
    );
    setResult({ audit, lines, skipped: skipped.length });
    setAdded([]);
    if (lines.length) setHistory([{ at: nowLocal().slice(0, 10), account: accountLabel(account), matchedPct: audit.matchedPct, lines: lines.length }, ...history].slice(0, 12));
  };

  const addMissing = (l: StatementLine) => {
    if (!account) return;
    addEntry({ id: newId('ent'), accountId: account.id, kind: l.amount.minor < 0 ? 'expense' : 'income', money: l.amount, occurredAt: `${l.date}T12:00`, source: 'statement', merchant: l.description });
    setAdded((a) => [...a, l.id]);
  };

  const ring = result ? result.audit.matchedPct : 0;
  const C = 2 * Math.PI * 15;

  return (
    <SheetScreen testID="statements.screen" title="Statements" left={<NavLink label="Close" onPress={close} />}>
      <GroupLabel>Account</GroupLabel>
      <Card>
        {banks.map((a, i) => (
          <Row
            key={a.id}
            icon="bank"
            iconTone="blue"
            title={accountLabel(a)}
            meta={a.currency}
            trailing={a.id === accountId ? <Text style={{ color: p.link, fontWeight: '600' }}>Selected</Text> : undefined}
            onPress={() => setAccountId(a.id)}
            last={i === banks.length - 1}
          />
        ))}
      </Card>

      {Platform.OS !== 'web' ? (
        <>
          <GroupLabel>Statement PDF</GroupLabel>
          <Card>
            <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ fontSize: 17, color: p.text, width: 100 }}>Password</Text>
              <TextInput
                value={pdfPassword}
                onChangeText={setPdfPassword}
                placeholder="If the PDF has one"
                placeholderTextColor={p.chev}
                secureTextEntry
                autoCapitalize="none"
                style={{ ...noOutline, flex: 1, fontSize: 17, color: p.text, textAlign: 'right', paddingVertical: 10 }}
              />
            </View>
          </Card>
          <PrimaryButton testID="statements.pdf" label="Pick statement PDF" tone="plain" onPress={() => void pickPdf()} />
          {pdfNote ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>{pdfNote}</Text> : null}
        </>
      ) : null}

      <GroupLabel>Statement rows</GroupLabel>
      <Card style={{ padding: 12 }}>
        <TextInput
          testID="statements.input"
          value={text}
          onChangeText={setText}
          multiline
          placeholder={'Paste rows from your bank statement:\n2026-11-14, Annual card fee, -300.00\n22/11/2026, Spinneys, 68.00 Dr'}
          placeholderTextColor={p.chev}
          style={{ ...noOutline, minHeight: 120, fontSize: 14, color: p.text, textAlignVertical: 'top' }}
        />
      </Card>
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Copy the rows from your bank app or a CSV export. One row per line: date, description, amount.</Text>
      <PrimaryButton testID="statements.run" label="Check against Tijori" disabled={!text.trim() || !account} onPress={run} />

      {result ? (
        <>
          <GroupLabel>{`Audit · ${accountLabel(account)}`}</GroupLabel>
          <Card style={{ padding: 16, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Svg width={56} height={56} viewBox="0 0 36 36">
                <Circle cx={18} cy={18} r={15} fill="none" stroke={p.track} strokeWidth={4} />
                <Circle cx={18} cy={18} r={15} fill="none" stroke={p.on} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${(C * ring) / 100} ${C}`} transform="rotate(-90 18 18)" />
              </Svg>
              <View>
                <Text testID="statements.matched" style={{ fontSize: 20, fontWeight: '700', color: p.text }}>
                  {ring}% matched
                </Text>
                <Text style={{ fontSize: 13, color: p.sub }}>
                  {result.audit.matched.length} of {result.lines.length} statement lines{result.skipped ? ` · ${result.skipped} row${result.skipped === 1 ? '' : 's'} unreadable` : ''}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {[
                [result.audit.matched.length, 'Matched', p.pos],
                [result.audit.missingInApp.length, 'Missing in app', p.neg],
                [result.audit.amountDiffers.length, 'Amount differs', tone(p, 'orange').fg],
              ].map(([n, label, color]) => (
                <View key={label as string} style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={{ fontSize: 22, fontWeight: '700', color: color as string }}>{n as number}</Text>
                  <Text style={{ fontSize: 12, color: p.sub }}>{label as string}</Text>
                </View>
              ))}
            </View>
          </Card>

          {result.audit.missingInApp.length + result.audit.amountDiffers.length > 0 ? (
            <>
              <GroupLabel>Needs review</GroupLabel>
              <Card>
                {result.audit.missingInApp.map((l) => (
                  <Row
                    key={l.id}
                    icon="unknown"
                    iconTone="red"
                    title={`${l.description} · ${l.date.slice(5)}`}
                    meta={`On statement, not in app · ${formatMoney(l.amount)}`}
                    trailing={
                      added.includes(l.id) ? (
                        <Text style={{ color: p.pos, fontWeight: '600' }}>Added</Text>
                      ) : (
                        <Pressable onPress={() => addMissing(l)} style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, backgroundColor: p.fill, justifyContent: 'center' }}>
                          <Text style={{ color: p.link, fontWeight: '600' }}>Add</Text>
                        </Pressable>
                      )
                    }
                  />
                ))}
                {result.audit.amountDiffers.map((d, i) => {
                  const l = result.lines.find((x) => x.id === d.lineId)!;
                  return (
                    <Row
                      key={d.lineId}
                      icon="tag"
                      iconTone="orange"
                      title={`${l.description} · ${l.date.slice(5)}`}
                      meta={`App ${formatMoney(d.app)} · statement ${formatMoney(d.statement)}`}
                      last={i === result.audit.amountDiffers.length - 1}
                    />
                  );
                })}
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      {history.length > 0 ? (
        <>
          <GroupLabel>Past audits</GroupLabel>
          <Card>
            {history.map((h, i) => (
              <Row
                key={`${h.at}-${i}`}
                icon="check"
                iconTone={h.matchedPct === 100 ? 'green' : 'orange'}
                title={`${h.account} · ${h.at}`}
                meta={h.matchedPct === 100 ? 'All matched' : `${h.matchedPct}% of ${h.lines} lines matched`}
                last={i === history.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}
    </SheetScreen>
  );
}
