import { useState } from 'react';
import { daysSince } from '../lib/checklist';
import { Alert, Platform, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { CurrencyCode } from '@tijori/core';
import { Card, GroupLabel, NavLink, PrimaryButton, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { LAST_BACKUP_KEY, backupFileName, buildBackup, csvFileName, entriesCsv, parseBackup, restoreBackup, wipeAll, type CsvPick } from '../lib/backup';
import { nowLocal } from '../lib/clock';
import { withoutLock } from '../lib/lock-hold';
import { accountLabel } from '../lib/present';
import { useTheme } from '../lib/theme';

/** Asks twice on a phone, once in the browser build (which has no multi-button alerts). */
function confirm(title: string, body: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm(`${title}\n\n${body}`));
  return new Promise((resolve) =>
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** Writes a file into the cache folder and opens the share sheet for it. */
async function shareText(name: string, text: string, mimeType: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  await withoutLock(() => Sharing.shareAsync(f.uri, { mimeType, dialogTitle: name }));
}

const when = (at: string) => `${at.slice(8, 10)}/${at.slice(5, 7)}/${at.slice(0, 4)} at ${at.slice(11, 16)}`;

/** Back up everything to a file, export entries as CSV, restore from a file, or wipe the phone. */
export default function BackupScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { store, settings, accounts, categories, reset, version } = useAppState();
  void version;
  const [last, setLast] = useState(() => settings.get(LAST_BACKUP_KEY) ?? '');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const currencies = [...new Set(accounts.map((a) => a.currency))] as CurrencyCode[];

  const run = async (fn: () => Promise<void>) => {
    setError('');
    setMsg('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const backUp = () =>
    run(async () => {
      const at = nowLocal();
      const b = buildBackup(settings, store, at);
      await shareText(backupFileName(at), JSON.stringify(b), 'application/json');
      settings.set(LAST_BACKUP_KEY, at);
      setLast(at);
      setMsg(`Backed up ${b.ledger.entries.length} entries and ${Object.keys(b.settings).length} settings.`);
    });

  const exportCsv = (label: string, pick: CsvPick) =>
    run(async () => {
      await shareText(csvFileName(label, nowLocal()), entriesCsv(store.entries(), accounts, categories, pick), 'text/csv');
    });

  const restore = () =>
    run(async () => {
      const r = await withoutLock(() => DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true }));
      if (r.canceled || !r.assets?.[0]) return;
      const parsed = parseBackup(await new File(r.assets[0].uri).text());
      if (!parsed.ok) return setError(parsed.error);
      const b = parsed.backup;
      const ok = await confirm('Restore this backup?', `It replaces everything on this phone with ${b.ledger.entries.length} entries from ${b.createdAt ? when(b.createdAt) : 'the file'}.`, 'Restore');
      if (!ok) return;
      restoreBackup(b, { reset, settings });
      setMsg('Restored. Restart Tijori to refresh every screen.');
    });

  const wipe = async () => {
    if (!(await confirm('Delete all data?', 'Every entry, account, plan and setting on this phone goes. Back up first if you may want it later.', 'Delete'))) return;
    if (!(await confirm('Are you sure?', 'This cannot be undone.', 'Delete everything'))) return;
    wipeAll({ reset, settings });
    router.replace('/setup');
  };

  const age = daysSince(last ?? '', new Date());
  const stale = age === null || age > 30;
  return (
    <SheetScreen testID="backup.screen" title="Backup & export" left={<NavLink testID="backup.back" label="Settings" onPress={close} />}>
      <Card style={{ padding: 16, gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Last backup</Text>
          <Text testID="backup.last" style={{ fontSize: 17, fontWeight: '600', color: stale ? p.neg : p.text }}>
            {last ? when(last) : 'Never'}
          </Text>
          {stale ? (
            <Text testID="backup.stale" style={{ fontSize: 13, lineHeight: 18, color: p.neg }}>
              {age === null ? 'Your data lives only on this phone. Lose the phone and it is gone.' : `That was ${age} days ago. Entries since then are not in any backup.`}
            </Text>
          ) : null}
        </View>
        <PrimaryButton testID="backup.now" label={busy ? 'Working' : 'Back up'} disabled={busy} onPress={() => void backUp()} />
        <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>One file with every entry, account, category and setting, broker keys included. It is not encrypted. Keep this file private.</Text>
      </Card>
      {msg ? (
        <Text testID="backup.message" style={{ fontSize: 13, color: p.pos, marginHorizontal: 16 }}>
          {msg}
        </Text>
      ) : null}
      {error ? (
        <Text testID="backup.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 16 }}>
          {error}
        </Text>
      ) : null}

      <GroupLabel>Export entries as CSV</GroupLabel>
      <Card>
        {currencies.map((c, i) => (
          <SettingRow
            key={c}
            testID={`backup.csv.currency.${c}`}
            icon="doc"
            iconTone="green"
            label={`All ${c} entries`}
            onPress={() => void exportCsv(`all-${c}`, { currency: c })}
            last={i === currencies.length - 1 && accounts.length === 0}
          />
        ))}
        {accounts.map((a, i) => (
          <SettingRow
            key={a.id}
            testID={`backup.csv.account.${a.id}`}
            icon={a.kind === 'cash' ? 'cash' : a.kind === 'card' ? 'card' : a.kind === 'pot' ? 'piggy' : 'bank'}
            iconTone="blue"
            label={accountLabel(a)}
            hint={a.currency}
            onPress={() => void exportCsv(accountLabel(a), { accountId: a.id })}
            last={i === accounts.length - 1}
          />
        ))}
        {accounts.length === 0 ? <SettingRow label="No accounts yet" last /> : null}
      </Card>

      <GroupLabel>Restore</GroupLabel>
      <Card>
        <SettingRow testID="backup.restore" icon="refund" iconTone="orange" label="Restore from a backup" hint="Replaces everything on this phone" onPress={() => void restore()} last />
      </Card>

      <GroupLabel>Danger zone</GroupLabel>
      <Card>
        <SettingRow testID="backup.delete" icon="trash" iconTone="red" label="Delete all data on this device" danger onPress={() => void wipe()} last />
      </Card>
    </SheetScreen>
  );
}
