import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { balanceOf, withRealMoney, type CurrencyCode } from '@tijori/core';
import { Card, Chip, GroupLabel, IconTile, NavLink, PrimaryButton, Row, SettingRow, SheetScreen, Segmented, noOutline } from '../components/ui';
import { PressScale } from '../components/motion';
import { useAppState } from '../lib/app-state';
import { CARD_SETTINGS_KEY, cardName, type CardSettings } from '../lib/cards';
import { balanceAsOf, nowLocal } from '../lib/clock';
import { newId } from '../lib/ids';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, type Deposit, type Sip, type Stock } from '../lib/investments';
import { ASSETS_KEY, PROPERTIES_KEY, type OtherAsset, type Property } from '../lib/assets';
import { LOANS_KEY, type Loan } from '../lib/loans';
import { BUDGETS_KEY, readJson, usePersisted, writeJson, type Budget } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import {
  BANK_DETAILS_KEY,
  PRESET_LABEL,
  REPORTS_KEY,
  SECTIONS,
  addSaved,
  buildReport,
  filterEntries,
  hasDetail,
  presetFilters,
  rangeFor,
  reportCsv,
  reportText,
  transferText,
  type BankDetails,
  type Preset,
  type RangeKey,
  type ReportFilters,
  type SavedReport,
  type SortKey,
} from '../lib/report';
import { reportHtml } from '../lib/report-html';
import { removeFiles, saveFile } from '../lib/report-files';
import { useNetWorth } from '../lib/use-networth';
import { useTheme, type IconName, type Tone } from '../lib/theme';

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
  const nw = useNetWorth();
  const today = todayIso();
  const entries = store.entries();
  const first = entries.reduce((m, e) => (e.occurredAt.slice(0, 10) < m ? e.occurredAt.slice(0, 10) : m), today);
  const [f, setF] = useState<ReportFilters>(() => presetFilters('me', today, first));
  const [saved, setSaved] = usePersisted<SavedReport[]>(settings, REPORTS_KEY, []);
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
    const balances = Object.fromEntries(accounts.map((a) => [a.id, balanceOf(a.id, a.currency, entries, balanceAsOf()).minor]));
    const data = buildReport({
      name: settings.get('userName') ?? '',
      now: nowLocal(),
      today,
      filters: f,
      accounts,
      balances,
      entries,
      categories,
      budgets: readJson<Budget[]>(settings, BUDGETS_KEY, []),
      cardSettings: readJson<CardSettings>(settings, CARD_SETTINGS_KEY, {}),
      bankDetails: details,
      deposits: readJson<Deposit[]>(settings, DEPOSITS_KEY, []),
      sips: readJson<Sip[]>(settings, SIPS_KEY, []),
      stocks: readJson<Stock[]>(settings, STOCKS_KEY, []),
      properties: readJson<Property[]>(settings, PROPERTIES_KEY, []),
      assets: readJson<OtherAsset[]>(settings, ASSETS_KEY, []),
      loans: readJson<Loan[]>(settings, LOANS_KEY, []),
      netWorth: nw.currencies.map((c) => nw.byCurrency[c]!),
    });
    const id = newId('rep');
    // Reports leave the app, so they always carry real amounts, even in demo mode or with amounts hidden.
    withRealMoney(() => {
      saveFile(id, 'html', reportHtml(data));
      saveFile(id, 'txt', reportText(data));
      saveFile(id, 'csv', reportCsv(data));
    });
    const rec: SavedReport = { id, createdAt: nowLocal(), preset: f.preset, label: `${PRESET_LABEL[f.preset]} ${f.from} to ${f.to}`, filters: f, sections: f.sections.length };
    const next = addSaved(saved, rec);
    for (const gone of saved.filter((s) => !next.some((n) => n.id === s.id))) removeFiles(gone.id);
    setSaved(next);
    router.push(`/report-view?id=${id}`);
  };

  const input = { ...noOutline, flex: 1, minWidth: 0, fontSize: 17, color: p.text, textAlign: 'right' as const, paddingVertical: 10 };
  const dateRow = (label: string, key: 'from' | 'to', last?: boolean) => (
    <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text style={{ fontSize: 17, color: p.text, width: 80 }}>{label}</Text>
      <TextInput testID={`report.${key}`} value={f[key]} onChangeText={(v) => set({ [key]: v, range: 'custom' } as Partial<ReportFilters>)} placeholder="YYYY-MM-DD" placeholderTextColor={p.chev} style={input} />
    </View>
  );
  const withDetails = accounts.filter((a) => a.kind === 'bank' && hasDetail(details[a.id]));

  return (
    <SheetScreen testID="report.screen" title="Report" left={<NavLink label="Close" onPress={close} />}>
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

      {error ? (
        <Text testID="report.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      <PrimaryButton testID="report.make" label="Make report" onPress={make} />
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

      <GroupLabel>Past reports</GroupLabel>
      {saved.length ? (
        <Card>
          {saved.map((s, i) => (
            <Row
              key={s.id}
              testID={`report.past.${i}`}
              icon="doc"
              iconTone="purple"
              title={s.label}
              meta={`Made ${s.createdAt.slice(0, 10)}, ${s.sections} parts`}
              chevron
              onPress={() => router.push(`/report-view?id=${s.id}`)}
              last={i === saved.length - 1}
            />
          ))}
        </Card>
      ) : (
        <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Reports you make show up here.</Text>
      )}
    </SheetScreen>
  );
}
