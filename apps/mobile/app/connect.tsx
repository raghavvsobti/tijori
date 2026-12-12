import { useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { FormInput, FormRow } from '../components/form';
import { Card, GroupLabel, NavLink, PrimaryButton, Segmented, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BrokerError } from '../lib/brokers';
import { BROKER_KEYS_KEY, SYNC_STATUS_KEY, kiteTokenLive, syncGroww, syncNav, syncZerodha, type BrokerKeys, type SyncResult, type SyncStatus } from '../lib/invest-sync';
import { nowLocal } from '../lib/clock';
import { usePersisted } from '../lib/persisted';
import { syncPrices } from '../lib/price-sync';
import { useTheme } from '../lib/theme';
import { withoutLock } from '../lib/lock-hold';
import { CAS_SOURCES } from '../lib/cas-sources';

const said = (r: SyncResult | undefined) =>
  !r ? 'Not synced yet' : r.error ? `${r.at.replace('T', ' ')} · ${r.error}` : `${r.at.replace('T', ' ')} · ${r.shares} share${r.shares === 1 ? '' : 's'}, ${r.funds} fund${r.funds === 1 ? '' : 's'}`;

/** Links Zerodha, Groww and the CAS statement. Keys stay in this phone's database. */
export default function Connect() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [keys, setKeys] = usePersisted<BrokerKeys>(settings, BROKER_KEYS_KEY, {});
  const [status] = usePersisted<SyncStatus>(settings, SYNC_STATUS_KEY, {});
  const [zKey, setZKey] = useState(keys.zerodha?.apiKey ?? '');
  const [zSecret, setZSecret] = useState(keys.zerodha?.secret ?? '');
  const [gKey, setGKey] = useState(keys.groww?.apiKey ?? '');
  const [gSecret, setGSecret] = useState(keys.groww?.secret ?? '');
  // New links start on the automatic way. A key saved before this choice existed keeps asking for approval.
  const [gMode, setGMode] = useState<'totp' | 'approval'>(keys.groww ? (keys.groww.mode ?? 'approval') : 'totp');
  const [busy, setBusy] = useState<'zerodha' | 'groww' | 'nav' | null>(null);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));
  const zLive = kiteTokenLive(keys.zerodha?.tokenAt, nowLocal());

  const saveZerodha = () => {
    if (!zKey.trim() || !zSecret.trim()) return false;
    const same = keys.zerodha?.apiKey === zKey.trim() && keys.zerodha?.secret === zSecret.trim();
    setKeys({ ...keys, zerodha: same ? keys.zerodha! : { apiKey: zKey.trim(), secret: zSecret.trim() } });
    return true;
  };

  const zerodha = async () => {
    setError('');
    if (!saveZerodha()) return setError('Add the Zerodha API key and secret');
    if (!zLive) return router.push('/kite-login');
    setBusy('zerodha');
    try {
      await syncZerodha(settings);
      await syncPrices(settings, true);
    } catch (e) {
      if (e instanceof BrokerError && e.needsLogin) router.push('/kite-login');
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const groww = async () => {
    setError('');
    if (!gKey.trim() || !gSecret.trim()) return setError(gMode === 'totp' ? 'Add the Groww TOTP token and TOTP secret' : 'Add the Groww API key and secret');
    setKeys({ ...keys, groww: { apiKey: gKey.trim(), secret: gSecret.trim(), mode: gMode } });
    setBusy('groww');
    try {
      const r = await syncGroww(settings);
      if (r.error) setError(r.error);
      else await syncPrices(settings, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const nav = async () => {
    setBusy('nav');
    await syncNav(settings, true);
    setBusy(null);
  };

  const forget = (which: 'zerodha' | 'groww') => {
    const next = { ...keys };
    delete next[which];
    setKeys(next);
    if (which === 'zerodha') {
      setZKey('');
      setZSecret('');
    } else {
      setGKey('');
      setGSecret('');
    }
  };

  return (
    <SheetScreen testID="connect.screen" title="Connect investments" left={<NavLink label="Close" onPress={close} />}>
      <GroupLabel>Every broker and mutual fund · free</GroupLabel>
      <Card>
        <SettingRow testID="connect.cas" icon="doc" iconTone="green" label="Import CAS statement" hint={said(status.cas)} onPress={() => router.push('/cas-import')} />
        <SettingRow testID="connect.cas-get" icon="link" iconTone="blue" label="Get your CAS from CAMS" hint="Free. The PDF comes to your email" onPress={() => void withoutLock(() => Linking.openURL(CAS_SOURCES[0].url))} last />
      </Card>
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>
        The PDF from CAMS, KFintech, CDSL, NSDL or MF Central. It lists every share and fund under your PAN. Fastest way: open the PDF from the email and choose Tijori. The password is remembered after the first time.
      </Text>

      <GroupLabel>Zerodha · free</GroupLabel>
      <Card>
        <FormRow label="API key">
          <FormInput testID="connect.zerodha.key" value={zKey} onChange={setZKey} placeholder="Kite API key" raw />
        </FormRow>
        <FormRow label="API secret" last>
          <FormInput testID="connect.zerodha.secret" value={zSecret} onChange={setZSecret} placeholder="Secret" secure />
        </FormRow>
      </Card>
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>
        {said(status.zerodha)}. Zerodha asks for a login once a day. {zLive ? 'Today’s login is active.' : ''}
      </Text>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <PrimaryButton testID="connect.zerodha.sync" label={busy === 'zerodha' ? 'Syncing…' : zLive ? 'Sync now' : 'Log in and sync'} onPress={() => void zerodha()} disabled={busy !== null} />
        </View>
        {keys.zerodha ? <NavLink label="Remove" color={p.neg} onPress={() => forget('zerodha')} /> : null}
      </View>

      <GroupLabel>Groww · paid plan</GroupLabel>
      <Segmented<'totp' | 'approval'>
        testID="connect.groww.mode"
        options={[
          { key: 'totp', label: 'Automatic' },
          { key: 'approval', label: 'Approve daily' },
        ]}
        value={gMode}
        onChange={(m) => {
          setGMode(m);
          setGKey('');
          setGSecret('');
        }}
      />
      <Card>
        <FormRow label={gMode === 'totp' ? 'TOTP token' : 'API key'}>
          <FormInput testID="connect.groww.key" value={gKey} onChange={setGKey} placeholder={gMode === 'totp' ? 'Groww TOTP token' : 'Groww API key'} raw />
        </FormRow>
        <FormRow label={gMode === 'totp' ? 'TOTP secret' : 'API secret'} last>
          <FormInput testID="connect.groww.secret" value={gSecret} onChange={setGSecret} placeholder="Secret" secure />
        </FormRow>
      </Card>
      <Text style={{ marginHorizontal: 16, fontSize: 13, lineHeight: 18, color: p.sub }}>
        {said(status.groww)}.{' '}
        {gMode === 'totp'
          ? 'Set it up once and Tijori syncs on its own each day. On the Groww API keys page, open the menu beside Generate API Key, pick Generate TOTP token, then copy the token and the secret here.'
          : 'Groww wants you to approve the key on its website each day.'}{' '}
        <Text style={{ color: p.link }} onPress={() => void Linking.openURL('https://groww.in/trade-api/api-keys')}>
          Open Groww
        </Text>
      </Text>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <PrimaryButton testID="connect.groww.sync" label={busy === 'groww' ? 'Syncing…' : 'Sync Groww'} onPress={() => void groww()} disabled={busy !== null} tone="plain" />
        </View>
        {keys.groww ? <NavLink label="Remove" color={p.neg} onPress={() => forget('groww')} /> : null}
      </View>

      <GroupLabel>Mutual fund prices</GroupLabel>
      <Card>
        <SettingRow
          label="NAV from AMFI"
          hint={
            status.nav
              ? said(status.nav)
                  .replace(/, 0 shares?/, '')
                  .replace('0 shares, ', '')
              : 'Updates every day for imported funds'
          }
          value={busy === 'nav' ? '…' : 'Update'}
          onPress={() => void nav()}
          last
        />
      </Card>

      {busy ? <ActivityIndicator style={{ marginTop: 8 }} /> : null}
      {error ? (
        <Text testID="connect.error" style={{ marginHorizontal: 16, fontSize: 15, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>Keys stay in Tijori on this phone. Tijori only reads holdings. It never places orders.</Text>
    </SheetScreen>
  );
}
