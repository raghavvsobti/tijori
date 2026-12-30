import { PLAY_BUILD } from '../lib/distribution';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Updates from 'expo-updates';
import { Text } from '../components/text';
import { Card, GroupLabel, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useTheme } from '../lib/theme';
import { findUpdate, installRelease } from '../lib/app-update';
import { appBuild } from '../modules/sms-reader';

/** Which app code is running (built into the APK, or an update), and a button to get the newest one now. */
export default function AppUpdates() {
  const { p } = useTheme();
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState('');

  const on = !PLAY_BUILD && Platform.OS !== 'web' && Updates.isEnabled;
  const facts: [string, string][] = [
    ['Updates', on ? 'On' : Platform.OS === 'web' ? 'Not used on the web' : 'Off in this build'],
    ['Running', Updates.isEmbeddedLaunch ? 'The code built into the app' : 'A downloaded update'],
    ['From', Updates.createdAt ? Updates.createdAt.toLocaleString() : 'Unknown'],
    ['Channel', Updates.channel ?? 'None'],
    ['Version', Updates.runtimeVersion ?? 'Unknown'],
    ['App build', appBuild()?.toString() ?? 'Older than apk-244'],
    ['Update ID', Updates.updateId ? Updates.updateId.slice(0, 8) : 'None'],
  ];
  if (Updates.isEmergencyLaunch) facts.push(['Problem', `The last update failed to start, so Tijori went back to the built-in code. ${Updates.emergencyLaunchReason ?? ''}`.trim()]);

  const check = async () => {
    if (PLAY_BUILD) return;
    setBusy(true);
    setStatus('Checking…');
    try {
      // A newer APK has everything, so look for that first.
      const apk = await findUpdate().catch(() => null);
      if (apk?.kind === 'apk') {
        setStatus(`New app version ${apk.release.build}. Downloading…`);
        const r = await installRelease(apk.release, (x) => setStatus(`Downloading the new app… ${Math.round(x * 100)}%`));
        setStatus(r === 'allow' ? 'Allow Tijori to install apps, then tap the button again.' : r === 'browser' ? 'The download opened in your browser. Tap the file when it finishes.' : 'Android will now ask to install. Your data stays.');
        return;
      }
      if (apk?.kind === 'ota') {
        setStatus('Done. Restarting Tijori…');
        await Updates.reloadAsync();
        return;
      }
      const r = await Updates.checkForUpdateAsync();
      if (!r.isAvailable) {
        setStatus(r.reason ? `No new update. Reason: ${r.reason}` : 'You have the newest version.');
        return;
      }
      setStatus('Downloading the update…');
      const f = await Updates.fetchUpdateAsync();
      if (!f.isNew) {
        setStatus('Nothing new to download.');
        return;
      }
      setStatus('Done. Restarting Tijori…');
      await Updates.reloadAsync();
    } catch (e) {
      setStatus(`Could not update: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const showLog = async () => {
    try {
      const entries = await Updates.readLogEntriesAsync(24 * 60 * 60 * 1000);
      const text = entries
        .slice(-25)
        .map((e) => `${new Date(e.timestamp).toLocaleTimeString()} ${e.level} ${e.code}: ${e.message}`)
        .join('\n');
      setLog(text || 'No log entries in the last day.');
    } catch (e) {
      setLog(`Could not read the log: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <SheetScreen testID="updates.screen" title="App updates" left={<NavLink label="Done" onPress={() => router.back()} testID="updates.close" />}>
      <Text style={{ fontSize: 15, lineHeight: 22, color: p.text, paddingHorizontal: 4 }}>
        {PLAY_BUILD ? 'Google Play manages updates for this version.' : 'Small changes reach Tijori without a new APK. They download when you open the app, and show up the next time you open it. Tap the button to get them now.'}
      </Text>
      <Card style={{ paddingVertical: 4 }}>
        {facts.map(([k, v], i) => (
          <View key={k} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: i ? 0.5 : 0, borderTopColor: p.sep }}>
            <Text style={{ width: 90, fontSize: 14, color: p.sub }}>{k}</Text>
            <Text testID={`updates.${k.toLowerCase().replace(/\s/g, '')}`} selectable style={{ flex: 1, fontSize: 14, color: p.text }}>
              {v}
            </Text>
          </View>
        ))}
      </Card>
      {on ? <PrimaryButton testID="updates.check" label={busy ? 'Please wait…' : 'Get the newest version now'} disabled={busy} onPress={() => void check()} /> : null}
      {status ? (
        <Text testID="updates.status" selectable style={{ fontSize: 14, lineHeight: 20, color: p.text, paddingHorizontal: 4 }}>
          {status}
        </Text>
      ) : null}
      {on ? (
        <>
          <GroupLabel>If updates do not arrive</GroupLabel>
          <PrimaryButton testID="updates.log" tone="plain" label="Show the update log" onPress={() => void showLog()} />
          {log ? (
            <>
              <Card style={{ padding: 12 }}>
                <Text selectable style={{ fontSize: 12, lineHeight: 17, color: p.text, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>
                  {log}
                </Text>
              </Card>
              <PrimaryButton testID="updates.copyLog" tone="plain" label="Copy the log" onPress={() => void Clipboard.setStringAsync(`${facts.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${log}`)} />
            </>
          ) : null}
        </>
      ) : null}
    </SheetScreen>
  );
}
