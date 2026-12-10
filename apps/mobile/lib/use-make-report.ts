import { balanceOf, withRealMoney } from '@tijori/core';
import { useAppState } from './app-state';
import { ASSETS_KEY, PROPERTIES_KEY, type OtherAsset, type Property } from './assets';
import { CARD_SETTINGS_KEY, type CardSettings } from './cards';
import { balanceAsOf, nowLocal } from './clock';
import { newId } from './ids';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, type Deposit, type Sip, type Stock } from './investments';
import { LOANS_KEY, type Loan } from './loans';
import { BUDGETS_KEY, readJson, usePersisted, type Budget } from './persisted';
import { todayIso } from './plans';
import { BANK_DETAILS_KEY, PRESET_LABEL, REPORTS_KEY, addSaved, buildReport, reportCsv, reportText, type BankDetails, type ReportData, type ReportFilters, type SavedReport } from './report';
import { reportHtml } from './report-html';
import { removeFiles, saveFile } from './report-files';
import { fyLabel } from './tax';
import { useNetWorth } from './use-networth';

/** Makes reports and keeps the list of saved ones. Every report screen goes through here. */
export function useMakeReport() {
  const { settings, store, accounts, categories } = useAppState();
  const nw = useNetWorth();
  const [saved, setSaved] = usePersisted<SavedReport[]>(settings, REPORTS_KEY, []);

  /** Writes the three files and adds the record. Reports that fall off the list lose their files. */
  const keep = (data: ReportData, rec: Omit<SavedReport, 'id' | 'createdAt'>): string => {
    const id = newId('rep');
    // Reports leave the app, so they always carry real amounts, even in demo mode or with amounts hidden.
    withRealMoney(() => {
      saveFile(id, 'html', reportHtml(data));
      saveFile(id, 'txt', reportText(data));
      saveFile(id, 'csv', reportCsv(data));
    });
    const next = addSaved(saved, { ...rec, id, createdAt: nowLocal() });
    for (const gone of saved.filter((s) => !next.some((n) => n.id === s.id))) removeFiles(gone.id);
    setSaved(next);
    return id;
  };

  /** A report from what is in Tijori. Pass `fy` to keep it as that financial year's report. */
  const make = (f: ReportFilters, fy?: string): string => {
    const entries = store.entries();
    const balances = Object.fromEntries(accounts.map((a) => [a.id, balanceOf(a.id, a.currency, entries, balanceAsOf()).minor]));
    const data = buildReport({
      name: settings.get('userName') ?? '',
      now: nowLocal(),
      today: todayIso(),
      filters: f,
      accounts,
      balances,
      entries,
      categories,
      budgets: readJson<Budget[]>(settings, BUDGETS_KEY, []),
      cardSettings: readJson<CardSettings>(settings, CARD_SETTINGS_KEY, {}),
      bankDetails: readJson<BankDetails>(settings, BANK_DETAILS_KEY, {}),
      deposits: readJson<Deposit[]>(settings, DEPOSITS_KEY, []),
      sips: readJson<Sip[]>(settings, SIPS_KEY, []),
      stocks: readJson<Stock[]>(settings, STOCKS_KEY, []),
      properties: readJson<Property[]>(settings, PROPERTIES_KEY, []),
      assets: readJson<OtherAsset[]>(settings, ASSETS_KEY, []),
      loans: readJson<Loan[]>(settings, LOANS_KEY, []),
      netWorth: nw.currencies.map((c) => nw.byCurrency[c]!),
    });
    if (fy) data.heading = `Financial year ${fy.replace('-', '–')}`;
    return keep(data, { preset: f.preset, label: fy ? fyLabel(fy) : `${PRESET_LABEL[f.preset]} ${f.from} to ${f.to}`, filters: f, sections: f.sections.length, ...(fy ? { kind: 'fy' as const, fy } : {}) });
  };

  const remove = (id: string) => {
    removeFiles(id);
    setSaved(saved.filter((s) => s.id !== id));
  };

  return { saved, make, keep, remove };
}
