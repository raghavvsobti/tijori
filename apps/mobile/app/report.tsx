import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import type { CurrencyCode } from '@tijori/core';
import { Card, Chip, GroupLabel, IconTile, NavLink, PrimaryButton, Row, SettingRow, SheetScreen, Segmented, noOutline } from '../components/ui';
import { PressScale } from '../components/motion';
import { useAppState } from '../lib/app-state';
import { cardName } from '../lib/cards';
import { nowLocal } from '../lib/clock';
import { readJson } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { BANK_DETAILS_KEY, PRESET_LABEL, SECTIONS, fyFilters, fyList, filterEntries, hasDetail, presetFilters, rangeFor, transferText, type BankDetails, type Preset, type RangeKey, type ReportFilters, type SortKey } from '../lib/report';
import { useMakeReport } from '../lib/use-make-report';
import { importReport } from '../lib/report-import';
import { fyLabel, fyOf } from '../lib/tax';
import { withoutLock } from '../lib/lock-hold';
import { readPdfText } from '../modules/sms-reader';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useTheme, type IconName, type Tone } from '../lib/theme';
import { DateField } from '../components/date-field';

const RANGES: { key: RangeKey; label: string }[] = [
  { key: 'month', label: 'This month' },
  { key: 'last', label: 'Last month' },
  { key: '3m', label: '3 months' },
  { key: '6m', label: '6 months' },
  { key: 'year', label: 'This year' },
  { key: 'fy', label: 'Financial year' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Custom' },
];

const PRESETS: { key: Preset; icon: IconName; tone: Tone; about: string }[] = [
  { key: 'me', icon: 'eye', tone: 'green', about: 'This year, with account details shown' },
  { key: 'ca', icon: 'tax', tone: 'orange', about: 'Financial year and every transaction' },
  { key: 'claude', icon: 'message', tone: 'purple', about: 'Six months, ready to paste for advice' },
];

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const wrap = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 };

/** Builds a report of everything in Tijori, with filters and sorting, and keeps a list of past ones. */
export default function ReportScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, store, accounts, categories, version } = useAppState();
  void version;
  const today = todayIso();
  const entries = store.entries();
  const first = entries.reduce((m, e) => (e.occurredAt.slice(0, 10) < m ? e.occurredAt.slice(0, 10) : m), today);
  const [f, setF] = useState<ReportFilters>(() => presetFilters('me', today, first));
  const { saved, make: makeReport, keep } = useMakeReport();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  const details = readJson<BankDetails>(settings, BANK_DETAILS_KEY, {});
  const currencies = useMemo(() => [...new Set(accounts.map((a) => a.currency))] as CurrencyCode[], [accounts]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/insights'));
  const set = (patch: Partial<ReportFilters>) => setF((cur) => ({ ...cur, ...patch }));
  const cats = categories.filter((c) => c.kind !== 'investment');
  const count = useMemo(() => filterEntries(entries, f).length, [entries, f]);

  const make = () => {
    if (f.from > f.to) return setError('The start date is after the end date');
    if (!f.sections.length) return setError('Pick at least one part to include');
    setError('');
    const id = makeReport(f);
    router.push(`/report-view?id=${id}`);
  };

  const years = fyList(first, today);
  const openFy = (fy: string) => {
    const have = saved.find((r) => r.kind === 'fy' && r.fy === fy);
    router.push(`/report-view?id=${have ? have.id : makeReport(fyFilters(fy, today, first), fy)}`);
  };
  const imports = saved.filter((r) => r.kind === 'import');
  const past = saved.filter((r) => !r.kind);

  /** Picks a CSV, text or PDF file and redraws it as a Tijori report, kept under Imported files. */
  const importFile = async () => {
    setNote('');
    const r = await withoutLock(() => DocumentPicker.getDocumentAsync({ type: ['text/*', 'application/pdf', 'application/csv', 'application/vnd.ms-excel', 'application/octet-stream'], copyToCacheDirectory: true }));
    const picked = r.canceled ? undefined : r.assets?.[0];
    if (!picked) return;
    setBusy('import');
    try {
      const isPdf = /\.pdf$/i.test(picked.name) || picked.mimeType === 'application/pdf';
      if (/\.(xlsx?|numbers|docx?)$/i.test(picked.name)) throw new Error('Excel files do not open here yet. In Excel or Sheets, save it as CSV and pick that file.');
      const text = isPdf ? await readPdfText(picked.uri, password.trim()) : picked.file ? await picked.file.text() : await new File(picked.uri).text();
      const known = currencies.find((c) => new RegExp(`\\b${c}\\b`).test(text)) ?? currencies[0] ?? 'AED';
      const out = importReport({ fileName: picked.name, text, currency: known, now: nowLocal(), name: settings.get('userName') ?? '' });
      if (!out.tables) throw new Error(isPdf ? 'No rows with a date and an amount in this PDF. A scanned PDF has no text to read.' : 'No table in this file. It needs rows with columns, like a CSV.');
      setNeedsPassword(false);
      const id = keep(out.data, { preset: 'me', label: picked.name, filters: out.data.filters, sections: out.data.blocks.length, kind: 'import' });
      router.push(`/report-view?id=${id}`);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'BAD_PASSWORD') setNeedsPassword(true);
      setNote(code === 'BAD_PASSWORD' ? 'This PDF needs a password. Type it and pick the file again.' : e instanceof Error ? e.message : 'This file did not open.');
    }
    setBusy('');
  };

  const input = { ...noOutline, flex: 1, minWidth: 0, fontSize: 17, color: p.text, textAlign: 'right' as const, paddingVertical: 10 };
  const dateRow = (label: string, key: 'from' | 'to', last?: boolean) => (
    <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text style={{ fontSize: 17, color: p.text, width: 80 }}>{label}</Text>
      <DateField testID={`report.${key}`} value={f[key]} onChange={(v) => set({ [key]: v, range: 'custom' } as Partial<ReportFilters>)} title={label} max={today} {...(key === 'to' ? { min: f.from } : {})} />
    </View>
  );
  const withDetails = accounts.filter((a) => a.kind === 'bank' && hasDetail(details[a.id]));

  return (
    <SheetScreen
      testID="report.screen"
      title="Report"
      left={<NavLink label="Close" onPress={close} />}
      footer={
        <>
          {error ? (
            <Text testID="report.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
              {error}
            </Text>
          ) : null}
          <PrimaryButton testID="report.make" label="Make report" onPress={make} />
        </>
      }
    >
      <View testID="report.preset" style={{ gap: 8 }}>
        {PRESETS.map((o) => {
          const on = f.preset === o.key;
          return (
            <PressScale
              key={o.key}
              testID={`report.preset.${o.key}`}
              scaleTo={0.98}
              onPress={() => setF(presetFilters(o.key, today, first))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: p.card, borderWidth: 1.5, borderColor: on ? p.accent : p.line }}
            >
              <IconTile name={o.icon} tint={o.tone} size={38} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>{PRESET_LABEL[o.key]}</Text>
                <Text style={{ fontSize: 13, color: p.sub, marginTop: 1 }}>{o.about}</Text>
              </View>
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? p.accent : p.chev, alignItems: 'center', justifyContent: 'center' }}>
                {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.accent }} /> : null}
              </View>
            </PressScale>
          );
        })}
      </View>
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
        {count} {count === 1 ? 'entry' : 'entries'} in these dates and filters, {f.sections.length} of {SECTIONS.length} parts. {f.hideNumbers ? 'Account numbers hidden.' : 'Account numbers shown.'}
      </Text>

      <GroupLabel>Dates</GroupLabel>
      <View style={wrap}>
        {RANGES.map((r) => (
          <Chip key={r.key} testID={`report.range.${r.key}`} label={r.label} on={f.range === r.key} onPress={() => set(r.key === 'custom' ? { range: 'custom' } : { range: r.key, ...rangeFor(r.key, today, first) })} />
        ))}
      </View>
      <Card>
        {dateRow('From', 'from')}
        {dateRow('To', 'to', true)}
      </Card>

      <GroupLabel>Accounts</GroupLabel>
      <View style={wrap}>
        <Chip label="All" on={f.accountIds.length === 0} onPress={() => set({ accountIds: [] })} />
        {accounts.map((a) => (
          <Chip key={a.id} label={cardName(a)} on={f.accountIds.includes(a.id)} onPress={() => set({ accountIds: toggle(f.accountIds, a.id) })} />
        ))}
      </View>
      {currencies.length > 1 ? (
        <>
          <GroupLabel>Currency</GroupLabel>
          <View style={wrap}>
            <Chip label="All" on={f.currencies.length === 0} onPress={() => set({ currencies: [] })} />
            {currencies.map((c) => (
              <Chip key={c} label={c} on={f.currencies.includes(c)} onPress={() => set({ currencies: toggle(f.currencies, c) })} />
            ))}
          </View>
        </>
      ) : null}
      <GroupLabel>Categories</GroupLabel>
      <View style={wrap}>
        <Chip label="All" on={f.categoryIds.length === 0} onPress={() => set({ categoryIds: [] })} />
        {cats.map((c) => (
          <Chip key={c.id} label={c.name} on={f.categoryIds.includes(c.id)} onPress={() => set({ categoryIds: toggle(f.categoryIds, c.id) })} />
        ))}
      </View>

      <GroupLabel>Include</GroupLabel>
      <Card>
        {SECTIONS.map((s, i) => (
          <SettingRow key={s.key} testID={`report.section.${s.key}`} label={s.label} switchValue={f.sections.includes(s.key)} onSwitch={() => set({ sections: toggle(f.sections, s.key) })} last={i === SECTIONS.length - 1} />
        ))}
      </Card>

      <GroupLabel>Sort lists by</GroupLabel>
      <Segmented<SortKey>
        testID="report.sort"
        options={[
          { key: 'amount', label: 'Amount' },
          { key: 'name', label: 'Name' },
          { key: 'date', label: 'Date' },
        ]}
        value={f.sort}
        onChange={(sort) => set({ sort })}
      />
      <Card>
        <SettingRow testID="report.hide" label="Hide account numbers" hint="Shows only the last 4 digits of numbers and IBANs" switchValue={f.hideNumbers} onSwitch={(hideNumbers) => set({ hideNumbers })} last />
      </Card>

      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Keep reports private. They hold your balances and holdings. Broker keys never go in.</Text>

      <GroupLabel>Copy account details</GroupLabel>
      {withDetails.length ? (
        <Card>
          {withDetails.map((a, i) => (
            <Row
              key={a.id}
              testID={`report.copy.${a.id}`}
              icon="bank"
              iconTone="blue"
              title={cardName(a)}
              meta={copied === a.id ? 'Copied' : `${a.currency}, tap to copy`}
              onPress={() => {
                void Clipboard.setStringAsync(transferText(a, details[a.id]!, false));
                setCopied(a.id);
              }}
              last={i === withDetails.length - 1}
            />
          ))}
        </Card>
      ) : (
        <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Add holder name, account number, IBAN or IFSC on a bank account. It shows up here for one tap copy.</Text>
      )}

      <GroupLabel>Financial years</GroupLabel>
      <Card>
        {years.map((fy, i) => {
          const have = saved.find((r) => r.kind === 'fy' && r.fy === fy);
          const running = fy === fyOf(today);
          return (
            <Row
              key={fy}
              testID={`report.fy.${fy}`}
              icon="calendar"
              iconTone={have ? 'green' : 'gray'}
              title={running ? `${fyLabel(fy)}, so far` : fyLabel(fy)}
              meta={have ? `Kept on ${have.createdAt.slice(0, 10)}` : 'Tap to make and keep'}
              chevron
              onPress={() => openFy(fy)}
              last={i === years.length - 1}
            />
          );
        })}
      </Card>
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>One full report for each year, 1 April to 31 March, with every transaction. It stays here until you delete it, ready to share with your CA.</Text>

      <GroupLabel>Imported files</GroupLabel>
      {imports.length ? (
        <Card>
          {imports.map((s, i) => (
            <Row
              key={s.id}
              testID={`report.import.${i}`}
              icon="doc"
              iconTone="teal"
              title={s.label}
              meta={`Brought in ${s.createdAt.slice(0, 10)}`}
              chevron
              onPress={() => router.push(`/report-view?id=${s.id}`)}
              last={i === imports.length - 1}
            />
          ))}
        </Card>
      ) : null}
      {needsPassword ? (
        <Card>
          <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 17, color: p.text }}>PDF password</Text>
            <TextInput testID="report.import.password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="Password" placeholderTextColor={p.chev} style={input} />
          </View>
        </Card>
      ) : null}
      <PrimaryButton testID="report.import" tone="plain" label={busy === 'import' ? 'Reading…' : 'Import a file'} disabled={busy !== ''} onPress={() => void importFile()} />
      {note ? (
        <Text testID="report.import.note" style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.neg }}>
          {note}
        </Text>
      ) : null}
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
        Pick a bank statement, an old report or a sheet as CSV, text or PDF. Tijori redraws it in its own design with a summary and a month chart, and keeps it here. Nothing is added to your entries.
      </Text>

      <GroupLabel>Past reports</GroupLabel>
      {past.length ? (
        <Card>
          {past.map((s, i) => (
            <Row
              key={s.id}
              testID={`report.past.${i}`}
              icon="doc"
              iconTone="purple"
              title={s.label}
              meta={`Made ${s.createdAt.slice(0, 10)}, ${s.sections} parts`}
              chevron
              onPress={() => router.push(`/report-view?id=${s.id}`)}
              last={i === past.length - 1}
            />
          ))}
        </Card>
      ) : (
        <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Reports you make show up here. The newest 30 stay.</Text>
      )}
    </SheetScreen>
  );
}
