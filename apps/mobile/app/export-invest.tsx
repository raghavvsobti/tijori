import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Text } from '../components/text';
import { Card, GroupLabel, NavLink, PrimaryButton, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { isMetal } from '../lib/assets';
import { todaysTechs } from '../lib/guidance';
import { EXPORT_KINDS, EXPORT_KINDS_KEY, type ExportKind } from '../lib/invest-export';
import { shareInvestments } from '../lib/invest-export-share';
import { usePersisted } from '../lib/persisted';
import { activeDeposits } from '../lib/investments';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';
import { useNetWorth } from '../lib/use-networth';

const ALL = EXPORT_KINDS.map((k) => k.key);

/** Pick which investments go in the Excel file, then make it. */
export default function ExportInvest() {
  const { p } = useTheme();
  const router = useRouter();
  const { settings } = useAppState();
  const { holdings: h } = useNetWorth();
  const [kinds, setKinds] = usePersisted<ExportKind[]>(settings, EXPORT_KINDS_KEY, ALL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = todayIso();

  const counts: Record<ExportKind, number> = {
    deposits: activeDeposits(h.deposits, today).length,
    sips: h.sips.length,
    stocks: h.stocks.length,
    property: h.properties.length,
    metals: h.assets.filter((a) => isMetal(a.kind)).length,
    other: h.assets.filter((a) => !isMetal(a.kind)).length,
  };
  const shown = EXPORT_KINDS.filter((k) => counts[k.key] > 0);
  const picked = shown.filter((k) => kinds.includes(k.key));
  const toggle = (k: ExportKind, on: boolean) => setKinds(on ? [...new Set([...kinds, k])] : kinds.filter((x) => x !== k));
  const allOn = picked.length === shown.length;

  const make = async () => {
    setBusy(true);
    setError('');
    try {
      await shareInvestments({ stocks: h.stocks, sips: h.sips, deposits: h.deposits, properties: h.properties, assets: h.assets, kinds: picked.map((k) => k.key), today });
    } catch (e) {
      setError(`Could not make the file. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetScreen testID="export.screen" title="Export to Excel" left={<NavLink label="Done" onPress={() => router.back()} testID="export.close" />}>
      <Text style={{ fontSize: 15, lineHeight: 22, color: p.text, paddingHorizontal: 4 }}>Pick what goes in the file. You get one line per holding, totals by group, and a summary. You can sort and filter every column in Excel.</Text>

      {shown.length ? (
        <>
          <GroupLabel>What to include</GroupLabel>
          <Card>
            {shown.map((k) => (
              <SettingRow key={k.key} testID={`export.kind.${k.key}`} label={k.label} hint={`${counts[k.key]} ${counts[k.key] === 1 ? 'item' : 'items'}`} switchValue={kinds.includes(k.key)} onSwitch={(on) => toggle(k.key, on)} />
            ))}
            <SettingRow testID="export.all" label="All" hint={allOn ? 'Everything is in' : 'Turn on to add everything'} switchValue={allOn} onSwitch={(on) => setKinds(on ? ALL : [])} last />
          </Card>
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
            {todaysTechs(today) ? 'The file shows if each share and fund is rising or falling, from today’s check in AI guidance.' : 'Want rising and falling in the file? Run the check in AI guidance first.'}
          </Text>
          <PrimaryButton testID="export.make" label={busy ? 'Making the file…' : picked.length ? 'Make Excel file' : 'Pick at least one'} disabled={busy || !picked.length} onPress={() => void make()} />
          {error ? <Text style={{ fontSize: 13, color: p.neg, paddingHorizontal: 4 }}>{error}</Text> : null}
        </>
      ) : (
        <Text style={{ fontSize: 14, color: p.sub, paddingHorizontal: 4 }}>No investments yet. Add some in Investments first.</Text>
      )}
    </SheetScreen>
  );
}
