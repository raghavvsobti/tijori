import { PLAY_BUILD } from '../../lib/distribution';
import { Alert } from 'react-native';
import { signOutHere } from '../../lib/cloud/leave';
import { SESSION_KEY } from '../../lib/cloud/cloud';
import type { CloudSession } from '../../lib/cloud/auth';
import { useCloudEnv } from '../../lib/cloud/use-cloud';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { APP_ICONS, APP_ICON_KEY, DEFAULT_APP_ICON, appIcon } from '../../lib/app-icon';
import { BLOCK_SHOTS_KEY, LOCK_AFTER_KEY, LOCK_DOORS, LOCK_DOOR_KEY, lockAfterLabel, lockDoor, nextLockAfter } from '../../lib/lock-look';
import { findTransferFixes } from '@tijori/core';
import { AppState, Linking, Platform, View } from 'react-native';
import { Text } from '../../components/text';
import { useRouter } from 'expo-router';
import { Card, GroupLabel, Screen, Segmented, SettingRow } from '../../components/ui';
import { useThemePicker } from '../../components/theme-picker';
import { CELEBRATE_KEY } from '../../lib/celebrate';
import { useAppState } from '../../lib/app-state';
import { useTheme, type Appearance } from '../../lib/theme';
import { upiAccount } from '../../lib/upi-link';
import { APP_LOCK_KEY, UNLOCK_SOUND_KEY, canLock, unlock } from '../../lib/app-lock';
import { usePersisted } from '../../lib/persisted';
import { canNotify, getPermissionStatus, notify, requestNotifyPermission, requestPermission, type SmsPermissionStatus } from '../../modules/sms-reader';

/** Android only: current READ_SMS/RECEIVE_SMS grant, tap to request it. After a denial, the only
 *  way back is the app's page in system settings. */
function SmsPermissionRow() {
  const [status, setStatus] = useState<SmsPermissionStatus>('undetermined');
  useEffect(() => {
    void getPermissionStatus().then(setStatus);
  }, []);
  const onRequest = useCallback(() => {
    if (status === 'denied') {
      void Linking.openSettings();
      return;
    }
    void requestPermission().then((s) => {
      setStatus(s);
      // Ask for alerts right after SMS access: the two only make sense together.
      if (s === 'granted' && !canNotify()) void requestNotifyPermission();
    });
  }, [status]);
  const value = status === 'granted' ? 'Allowed' : status === 'denied' ? 'Open settings' : 'Allow';
  return <SettingRow testID="settings.sms-permission" icon="sms" iconTone="green" label="SMS access" value={value} onPress={onRequest} />;
}

/** Android only: transaction alerts. On Android 13+ this needs the notification permission. */
function AlertsRow() {
  const [on, setOn] = useState(canNotify());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setOn(canNotify());
    });
    return () => sub.remove();
  }, []);
  const onPress = useCallback(() => {
    if (on) return void Linking.openSettings();
    void requestNotifyPermission().then((granted) => (granted ? setOn(true) : Linking.openSettings()));
  }, [on]);
  return (
    <>
      <SettingRow testID="settings.alerts" icon="bell" iconTone="red" label="Transaction alerts" hint="A notification for each detected payment" value={on ? 'On' : 'Turn on'} onPress={onPress} />
      {on ? (
        <SettingRow testID="settings.alerts.test" icon="check" iconTone="green" label="Send test alert" hint="Checks that alerts reach your phone" onPress={() => notify('AED 95.00 at ENOC 1042', 'Test alert from Tijori. Tap to open.')} />
      ) : null}
    </>
  );
}

/** Asks before signing out: a browser's own box on the web, the phone's on a phone. */
function confirmLeave(): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm('Sign out of Tijori?'));
  return new Promise((resolve) =>
    Alert.alert('Sign out?', 'Sync stops on this phone. Your data stays here.', [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Sign out', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export default function Settings() {
  const router = useRouter();
  const { p, appearance, setAppearance, demo, setDemo, hidden, setHidden } = useTheme();
  const themes = useThemePicker();
  const { trackingOn, setTracking, catchup, catchupTotal, accounts, settings, store, categories, version } = useAppState();
  const twice = useMemo(() => {
    const f = findTransferFixes(store.entries(), categories);
    return f.pairs.length + f.singles.length;
  }, [store, categories, version]);
  const [lockOn, setLockOn] = usePersisted<boolean>(settings, APP_LOCK_KEY, true);
  const [lockAfter, setLockAfter] = usePersisted<number>(settings, LOCK_AFTER_KEY, 0);
  const [blockShots, setBlockShots] = usePersisted<boolean>(settings, BLOCK_SHOTS_KEY, false);
  const [savedDoor] = usePersisted<string>(settings, LOCK_DOOR_KEY, 'wheel');
  const [savedIcon] = usePersisted<string>(settings, APP_ICON_KEY, DEFAULT_APP_ICON);
  const [lockSound, setLockSound] = usePersisted<boolean>(settings, UNLOCK_SOUND_KEY, true);
  const [lockable, setLockable] = useState(false);
  const [simple, setSimple] = usePersisted<boolean>(settings, 'simpleMode', false);
  const [session] = usePersisted<CloudSession | null>(settings, SESSION_KEY, null);
  const [webDoor, setWebDoor] = usePersisted<boolean>(settings, 'webDoor', true);
  const env = useCloudEnv();
  const [celebrate, setCelebrate] = usePersisted<boolean>(settings, CELEBRATE_KEY, true);
  useEffect(() => {
    void canLock().then(setLockable);
  }, []);
  const banks = accounts.filter((a) => a.kind === 'bank').length;
  const currencies = [...new Set(accounts.map((a) => a.currency))].join(' · ');

  return (
    <Screen title="Settings">
      {session ? (
        <Card testID="settings.account">
          <SettingRow testID="settings.account.who" icon="family" iconTone="blue" label={session.name || session.email} hint={session.name ? session.email : 'Signed in with Google'} onPress={() => router.push('/cloud')} />
          <SettingRow testID="settings.audit" icon="doc" iconTone="purple" label="Audit log" hint="Who changed what, and when. Every person, every device" onPress={() => router.push('/audit')} />
          <SettingRow
            testID="settings.signout"
            icon="logout"
            iconTone="red"
            label="Sign out"
            hint={Platform.OS === 'web' ? 'This browser forgets your data. It stays in your family Tijori' : 'Stops sync on this phone. Your data stays here'}
            onPress={() => void confirmLeave().then((yes) => (yes ? signOutHere(env).catch(() => undefined) : undefined))}
            last
          />
        </Card>
      ) : null}
      <Card>
        <SettingRow testID="settings.khazanchi" icon="message" iconTone="orange" label="Khazanchi" hint="Your AI assistant: ask, add entries, plan" onPress={() => router.push('/khazanchi' as never)} />
        <SettingRow testID="settings.guide" icon="book" iconTone="blue" label="Guide" hint="Short steps for every feature" onPress={() => router.push('/guide')} />
        <SettingRow testID="settings.tour" icon="gift" iconTone="pink" label="App tour" hint="Ten cards, one minute" onPress={() => router.push('/tour')} last />
      </Card>
      {PLAY_BUILD || Platform.OS === 'web' ? null : (
        <View style={{ gap: 6 }}>
          <Card>
            <SettingRow label="Track bank messages" switchValue={trackingOn} onSwitch={setTracking} testID="settings.tracking" last />
          </Card>
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, marginHorizontal: 16 }}>
            {trackingOn ? 'Reads bank SMS only. Bank apps work as normal.' : 'Paused. Bank apps work as normal. Messages wait until you turn this back on.'}
          </Text>
        </View>
      )}

      {catchup && catchup.length > 0 ? (
        <Card>
          <SettingRow testID="catchup.review" icon="pause" iconTone="orange" label="Catch up" hint={`${catchupTotal} came in while tracking was off`} value="Review" onPress={() => router.push('/prompt')} last />
          <Text testID="catchup.count" style={{ position: 'absolute', opacity: 0 }}>
            {catchupTotal}
          </Text>
        </Card>
      ) : null}

      <GroupLabel>Capture & setup</GroupLabel>
      <Card>
        {!PLAY_BUILD && Platform.OS === 'android' ? <SmsPermissionRow /> : null}
        {PLAY_BUILD ? <Text style={{ padding: 12, color: p.sub }}>Paste bank messages in Add expense/income or import statements. This version never reads your SMS inbox.</Text> : null}
        {Platform.OS === 'android' || Platform.OS === 'ios' ? <AlertsRow /> : null}
        {Platform.OS === 'ios' ? (
          <SettingRow testID="settings.iphone-sms" icon="sms" iconTone="green" label="Bank messages on iPhone" hint="A Shortcut hands each bank SMS to Tijori" value="Set up" onPress={() => router.push('/guide?topic=iphone-sms')} />
        ) : null}
        {!PLAY_BUILD && Platform.OS === 'android' ? (
          <SettingRow testID="settings.upi" icon="bell" iconTone="purple" label="UPI apps" hint="Google Pay, PhonePe, Paytm" value={upiAccount(accounts) ? 'On' : 'Off'} onPress={() => router.push('/upi')} />
        ) : null}
        <SettingRow testID="settings.connect" icon="link" iconTone="green" label="Investments" hint="Zerodha, Groww, CAS statement" onPress={() => router.push('/connect')} />
        {Platform.OS !== 'web' ? <SettingRow testID="settings.bank-messages" icon="message" iconTone="orange" label="Bank messages" hint="FD names and messages you teach Tijori" onPress={() => router.push('/bank-messages')} /> : null}
        {Platform.OS !== 'web' ? <SettingRow testID="settings.notifications" icon="bell" iconTone="red" label="Notifications" hint="Which alerts, and quiet hours" onPress={() => router.push('/notifications')} /> : null}
        <SettingRow testID="settings.cloud" icon="cloud" iconTone="blue" label="Family sync" hint="Google sign-in, same data on every phone" onPress={() => router.push('/cloud')} />
        <SettingRow testID="settings.backup" icon="backup" iconTone="green" label="Backup & export" hint="JSON backup, CSV export, restore" onPress={() => router.push('/backup')} />
        <SettingRow
          testID="settings.simple"
          icon="home2"
          iconTone="orange"
          label="Simple mode"
          hint="Big buttons for family. Balance, spends and Give & Take"
          switchValue={simple}
          onSwitch={(v) => {
            setSimple(v);
            if (v) router.replace('/simple');
          }}
        />
        <SettingRow testID="settings.calendar-colors" icon="calendar" iconTone="purple" label="Calendar colors" hint="Spending, income and today" onPress={() => router.push('/calendar-colors')} />
        <SettingRow testID="settings.counts" icon="wealth" iconTone="green" label="Investments total" hint="Leave out property, gold and more" onPress={() => router.push('/counts')} />
        <SettingRow testID="settings.tax" icon="tax" iconTone="red" label="Tax" hint="India, NRI, new regime" onPress={() => router.push('/tax')} />
        <SettingRow testID="settings.categories" icon="tag" iconTone="orange" label="Categories" hint="Names, budgets and auto-assign words" onPress={() => router.push('/categories')} />
        <SettingRow testID="settings.fx" icon="transfer" iconTone="blue" label="Conversion rates" hint="For one total net worth" onPress={() => router.push('/fx')} />
        <SettingRow testID="settings.banks" icon="bank" iconTone="teal" label="Banks & accounts" value={`${currencies}${banks ? ` · ${banks} bank${banks === 1 ? '' : 's'}` : ''}`} onPress={() => router.push('/banks')} last />
      </Card>

      <GroupLabel>Data & privacy</GroupLabel>
      <Card>
        <SettingRow testID="settings.statements" icon="bills" iconTone="blue" label="Statements & audit" hint="Check a month against your bank" onPress={() => router.push('/statements')} />
        <SettingRow
          testID="settings.transfers"
          icon="transfer"
          iconTone="blue"
          label="Own account transfers"
          hint={twice ? `${twice} counted twice. Tap to fix` : 'Moves between your accounts, kept out of spending'}
          onPress={() => router.push('/transfers')}
        />
        <SettingRow testID="settings.activity-log" icon="log" iconTone="gray" label="Activity log" onPress={() => router.push('/activity-log')} />
        {lockable ? (
          <SettingRow
            testID="settings.lock"
            icon="lock"
            iconTone="purple"
            label="App lock"
            hint="Fingerprint, face or phone PIN on every open"
            switchValue={lockOn}
            onSwitch={(v) => {
              // Turning it off asks first, so someone holding an unlocked phone can't switch it off.
              if (v) setLockOn(true);
              else void unlock().then((ok) => ok && setLockOn(false));
            }}
          />
        ) : null}
        {lockable && lockOn ? (
          <SettingRow
            testID="settings.lockAfter"
            icon="pause"
            iconTone="purple"
            label="Lock again after"
            hint="How long Tijori stays open when you step out to another app. Tap to change"
            value={lockAfterLabel(lockAfter)}
            onPress={() => {
              const next = nextLockAfter(lockAfter);
              // A longer wait is a weaker lock, so it asks first.
              if (next === 0) setLockAfter(0);
              else void unlock().then((ok) => ok && setLockAfter(next));
            }}
          />
        ) : null}
        {Platform.OS === 'android' ? (
          <SettingRow testID="settings.blockShots" icon="eyeOff" iconTone="red" label="Block screenshots" hint="No screenshots or screen recording, and a blank card in recent apps" switchValue={blockShots} onSwitch={setBlockShots} />
        ) : null}
        {lockable && lockOn ? (
          <SettingRow testID="settings.lockSound" icon="music" iconTone="purple" label="Unlock sound" hint="The safe opens with a click and a clunk. Silent when the phone is on silent" switchValue={lockSound} onSwitch={setLockSound} />
        ) : null}
        {Platform.OS === 'web' ? (
          <SettingRow testID="settings.webDoor" icon="lock" iconTone="purple" label="Vault door" hint="The safe door stands in front each time you open Tijori here. The wheel opens it" switchValue={webDoor} onSwitch={setWebDoor} />
        ) : null}
        {(lockable && lockOn) || (Platform.OS === 'web' && webDoor) ? (
          <SettingRow
            testID="settings.lockDoor"
            icon="lock"
            iconTone="orange"
            label="Door design"
            hint="How the lock screen looks and opens"
            value={LOCK_DOORS.find((d) => d.id === lockDoor(savedDoor))!.name}
            onPress={() => router.push('/lock-door')}
          />
        ) : null}
        <SettingRow testID="settings.updates" icon="refresh" iconTone="blue" label="App updates" hint={PLAY_BUILD ? "Updates through Google Play" : "See which version runs, and get the newest now"} onPress={() => router.push('/app-updates')} />
        <SettingRow
          testID="settings.appIcon"
          icon="metal"
          iconTone="orange"
          label="App icon"
          hint="The safe on your home screen and inside Tijori"
          value={APP_ICONS.find((i) => i.id === appIcon(savedIcon))!.name}
          onPress={() => router.push('/app-icon')}
        />
        <SettingRow testID="settings.hide" icon="eyeOff" iconTone="gray" label="Hide amounts" hint="Shows •••• instead of numbers. The eye on Home does the same" switchValue={hidden} onSwitch={setHidden} />
        <SettingRow
          testID="settings.demo"
          icon="family"
          iconTone="orange"
          label="Demo mode"
          hint={demo ? 'On: every amount is made up. Your data stays as it is' : 'Made-up amounts, for showing the app to someone'}
          switchValue={demo}
          onSwitch={setDemo}
        />
        <SettingRow icon="lock" iconTone="green" label="Storage" value={Platform.OS === 'web' ? 'In this browser' : 'On this phone'} last />
      </Card>

      <GroupLabel>Theme</GroupLabel>
      {themes.everyday}
      <GroupLabel>Festival themes</GroupLabel>
      {themes.festive}

      <GroupLabel>Claude</GroupLabel>
      <Card>
        <SettingRow testID="settings.claude" icon="search" iconTone="purple" label="Use with Claude" hint="Ask Claude about your money, or have it add entries and make invoices" onPress={() => router.push('/claude')} last />
      </Card>

      <Card>
        <SettingRow testID="settings.celebrate" icon="income" iconTone="green" label="Confetti when money comes in" hint="Salary, interest, any income" switchValue={celebrate} onSwitch={setCelebrate} last />
      </Card>

      <GroupLabel>Light or dark</GroupLabel>
      <Segmented<Appearance>
        testID="settings.appearance"
        options={[
          { key: 'light', label: 'Light' },
          { key: 'dark', label: 'Dark' },
          { key: 'system', label: 'Auto' },
        ]}
        value={appearance}
        onChange={setAppearance}
      />
      <Text testID="settings.credit" style={{ marginTop: 14, marginBottom: 6, textAlign: 'center', fontSize: 13, color: p.sub }}>
        Built with love by Raghav Sobti
      </Text>
    </Screen>
  );
}
