import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, View } from 'react-native';
import { Text } from '../components/text';
import * as DocumentPicker from 'expo-document-picker';
import { withoutLock } from '../lib/lock-hold';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { FormInput, FormRow } from '../components/form';
import { Card, GroupLabel, NavLink, PrimaryButton, SettingRow, SheetScreen } from '../components/ui';
import { readPdfText } from '../modules/sms-reader';
import { useAppState } from '../lib/app-state';
import { parseCas, type ImportedHolding } from '../lib/holdings';
import { BROKER_KEYS_KEY, importCas, syncNav, type BrokerKeys } from '../lib/invest-sync';
import { usePersisted } from '../lib/persisted';
import { syncPrices } from '../lib/price-sync';
import { useTheme } from '../lib/theme';

/** Where to ask for a CAS. Both send one PDF with every fund from CAMS and KFintech, by email, usually within the hour. */
export const CAS_SOURCES = [
  { id: 'cams', label: 'Ask CAMS for your CAS', hint: 'camsonline.com · funds from CAMS and KFintech', url: 'https://www.camsonline.com/Investors/Statements/Consolidated-Account-Statement' },
  { id: 'kfin', label: 'Or ask KFintech', hint: 'mfs.kfintech.com · same statement', url: 'https://mfs.kfintech.com/investor/General/ConsolidatedAccountStatement' },
] as const;

/** Pick a CAS PDF, open it with the PAN password, check what Tijori found, then import. */
export default function CasImport() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [keys, setKeys] = usePersisted<BrokerKeys>(settings, BROKER_KEYS_KEY, {});
  const [password, setPassword] = useState(keys.casPassword ?? '');
  const [found, setFound] = useState<ImportedHolding[] | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [raw, setRaw] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/connect'));
  const keyOf = (h: ImportedHolding) => h.isin ?? h.name;
  const fmt = (m: number) => formatMoney(money(m, 'INR'));

  const pick = async () => {
    setError('');
    const r = await withoutLock(() => DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true }));
    if (r.canceled || !r.assets?.[0]) return;
    await read(r.assets[0].uri);
  };

  const read = async (uri: string) => {
    setError('');
    setBusy(true);
    try {
      const text = await readPdfText(uri, password.trim());
      setRaw(text);
      const list = parseCas(text);
      setFound(list);
      setOff(new Set());
      if (password.trim()) setKeys({ ...keys, casPassword: password.trim() });
      if (list.length === 0) setError('No holdings found in this PDF. Tap Show PDF text below and send a screenshot.');
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(
        code === 'BAD_PASSWORD' || /password/i.test(String(e))
          ? password.trim()
            ? 'Wrong password. For a CAMS or KFintech CAS use the password you set on the form. For others, your PAN in capitals, like ABCDE1234F.'
            : shared
              ? 'This PDF has a password. Type it above (the one you set, or your PAN in capitals), then tap Read the opened PDF again.'
              : 'This PDF has a password. Type it above (the one you set, or your PAN in capitals), then pick it again.'
          : e instanceof Error
            ? e.message
            : String(e),
      );
    } finally {
      setBusy(false);
    }
  };

  // Opened from an email or a file manager with "Open with Tijori": read that PDF right away with the saved password.
  const { uri: shared } = useLocalSearchParams<{ uri?: string }>();
  const opened = useRef('');
  useEffect(() => {
    if (!shared || opened.current === shared || Platform.OS === 'web') return;
    opened.current = shared;
    void read(shared);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  const chosen = (found ?? []).filter((h) => !off.has(keyOf(h)));
  const save = async () => {
    setBusy(true);
    const r = await importCas(settings, chosen);
    setBusy(false);
    if (r.error) return setError(r.error);
    void syncPrices(settings, true);
    void syncNav(settings, true);
    router.replace('/invest');
  };

  const list = (kind: 'stock' | 'fund') => (found ?? []).filter((h) => h.kind === kind);
  const section = (title: string, rows: ImportedHolding[]) =>
    rows.length ? (
      <>
        <GroupLabel>{title}</GroupLabel>
        <Card>
          {rows.map((h, i) => {
            const on = !off.has(keyOf(h));
            return (
              <Pressable
                key={keyOf(h)}
                testID={`cas.row.${keyOf(h)}`}
                onPress={() => {
                  const next = new Set(off);
                  if (on) next.add(keyOf(h));
                  else next.delete(keyOf(h));
                  setOff(next);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: i === rows.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
              >
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? p.accent : p.chev, backgroundColor: on ? p.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Text style={{ color: p.onAccent, fontSize: 13, fontWeight: '700' }}>✓</Text> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontSize: 16, color: on ? p.text : p.sub }}>
                    {h.name}
                  </Text>
                  <Text style={{ fontSize: 13, color: p.sub }}>
                    {h.units} {h.kind === 'fund' ? 'units' : 'shares'} · {h.isin}
                  </Text>
                </View>
                <Text style={{ fontSize: 15, fontWeight: '600', color: on ? p.text : p.sub }}>{h.valueMinor ? fmt(h.valueMinor) : ''}</Text>
              </Pressable>
            );
          })}
        </Card>
      </>
    ) : null;

  return (
    <SheetScreen
      testID="cas.screen"
      title="Import CAS"
      left={<NavLink label="Cancel" onPress={close} />}
      right={found && chosen.length ? <NavLink testID="cas.save" label={`Import ${chosen.length}`} bold onPress={() => void save()} /> : undefined}
    >
      {Platform.OS === 'web' ? <Text style={{ fontSize: 15, color: p.sub }}>Reading PDFs works in the Android app.</Text> : null}
      {!found ? (
        <>
          <GroupLabel>No CAS yet?</GroupLabel>
          <Card>
            {CAS_SOURCES.map((c, i) => (
              <SettingRow key={c.id} testID={`cas.get.${c.id}`} icon="link" iconTone="green" label={c.label} hint={c.hint} onPress={() => void withoutLock(() => Linking.openURL(c.url))} last={i === CAS_SOURCES.length - 1} />
            ))}
          </Card>
          <Text style={{ marginHorizontal: 16, fontSize: 13, lineHeight: 18, color: p.sub }}>
            On the form pick Detailed, a period up to today, and type a password you will remember. The PDF reaches your email. Open it from there and choose Tijori.
          </Text>
        </>
      ) : null}
      <Card>
        <FormRow label="PDF password" last>
          <FormInput testID="cas.password" value={password} onChange={setPassword} placeholder="Your PAN, or the one you set" raw secure />
        </FormRow>
      </Card>
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>Works with the CAMS or KFintech CAS, the MF Central CAS, and the CDSL or NSDL CAS. Tijori reads it on your phone. Nothing is uploaded.</Text>
      {shared && !found?.length ? <PrimaryButton testID="cas.reopen" label={busy ? 'Reading…' : 'Read the opened PDF again'} onPress={() => void read(shared)} disabled={busy} /> : null}
      <PrimaryButton testID="cas.pick" tone={shared && !found?.length ? 'plain' : 'accent'} label={busy ? 'Reading…' : found ? 'Pick another PDF' : 'Pick CAS PDF'} onPress={() => void pick()} disabled={busy} />
      {busy ? <ActivityIndicator /> : null}
      {error ? (
        <Text testID="cas.error" style={{ marginHorizontal: 16, fontSize: 15, color: p.neg }}>
          {error}
        </Text>
      ) : null}

      {found?.length ? (
        <Card style={{ padding: 16, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Found</Text>
          <Text style={{ fontSize: 28, fontWeight: '700', color: p.text }}>{fmt(chosen.reduce((s, h) => s + (h.valueMinor ?? 0), 0))}</Text>
          <Text style={{ fontSize: 13, color: p.sub }}>
            {list('stock').length} shares · {list('fund').length} funds. Tap one to leave it out. Holdings from your last CAS import get replaced.
          </Text>
        </Card>
      ) : null}
      {section('Shares', list('stock'))}
      {section('Mutual funds', list('fund'))}

      {raw ? (
        <>
          <NavLink label={showRaw ? 'Hide PDF text' : 'Show PDF text'} onPress={() => setShowRaw(!showRaw)} />
          {showRaw ? (
            <Card style={{ padding: 12 }}>
              <Text selectable style={{ fontSize: 11, color: p.sub, fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo' }}>
                {raw.slice(0, 6000)}
              </Text>
            </Card>
          ) : null}
        </>
      ) : null}
    </SheetScreen>
  );
}
