import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { Card, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BrokerError } from '../lib/brokers';
import { nowLocal } from '../lib/clock';
import { BROKER_KEYS_KEY, SYNC_STATUS_KEY, kiteTokenLive, syncGroww, syncNav, syncZerodha, type BrokerKeys, type SyncResult, type SyncStatus } from '../lib/invest-sync';
import { readJson, usePersisted } from '../lib/persisted';
import { syncPrices } from '../lib/price-sync';
import { useTheme } from '../lib/theme';

type Step = 'idle' | 'busy' | 'login' | 'done' | 'error';

/** Opened from the 1:30 PM reminder. Starts on its own: Groww syncs straight away, Zerodha opens its daily login if needed. */
export default function InvestSync() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [status] = usePersisted<SyncStatus>(settings, SYNC_STATUS_KEY, {});
  const keys = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {});
  const [z, setZ] = useState<Step>('idle');
  const [g, setG] = useState<Step>('idle');
  const [msg, setMsg] = useState<{ zerodha?: string; groww?: string }>({});
  const started = useRef(false);
  const today = nowLocal().slice(0, 10);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));
  const doneToday = (r?: SyncResult) => !!r && !r.error && r.at.slice(0, 10) === today;

  const runZerodha = async (openLogin: boolean) => {
    if (!keys.zerodha) return;
    if (!kiteTokenLive(readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {}).zerodha?.tokenAt, nowLocal())) {
      setZ('login');
      if (openLogin) router.push('/kite-login');
      return;
    }
    setZ('busy');
    try {
      const r = await syncZerodha(settings);
      if (r.error) throw new Error(r.error);
      setZ('done');
    } catch (e) {
      if (e instanceof BrokerError && e.needsLogin) {
        setZ('login');
        if (openLogin) router.push('/kite-login');
      } else {
        setZ('error');
        setMsg((m) => ({ ...m, zerodha: e instanceof Error ? e.message : String(e) }));
      }
    }
  };

  const runGroww = async () => {
    if (!keys.groww) return;
    setG('busy');
    try {
      const r = await syncGroww(settings);
      if (r.error) throw new Error(r.error);
      setG('done');
    } catch (e) {
      setG('error');
      setMsg((m) => ({ ...m, groww: e instanceof Error ? e.message : String(e) }));
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void Promise.all([runGroww(), runZerodha(true)]).then(async () => {
      await syncNav(settings).catch(() => null);
      await syncPrices(settings, true).catch(() => null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back from the Zerodha login: it synced there.
  const zShown: Step = z === 'login' && doneToday(status.zerodha) ? 'done' : z;
  const label = (s: Step, r?: SyncResult) =>
    s === 'busy' ? 'Syncing…' : s === 'login' ? 'Needs today’s login' : s === 'error' ? 'Failed' : s === 'done' || doneToday(r) ? `Synced · ${r ? `${r.shares} shares, ${r.funds} funds` : ''}` : 'Waiting';
  const color = (s: Step) => (s === 'error' ? p.neg : s === 'login' ? p.neg : s === 'done' ? p.pos : p.sub);

  if (!keys.zerodha && !keys.groww) {
    return (
      <SheetScreen testID="investSync.screen" title="Sync investments" left={<NavLink label="Close" onPress={close} />}>
        <Text style={{ fontSize: 15, color: p.sub }}>No broker is connected yet. Add the Zerodha or Groww API keys once, and this reminder syncs them in one tap.</Text>
        <PrimaryButton label="Connect a broker" onPress={() => router.replace('/connect')} />
      </SheetScreen>
    );
  }

  return (
    <SheetScreen testID="investSync.screen" title="Sync investments" left={<NavLink label="Close" onPress={close} />} right={<NavLink label="Settings" onPress={() => router.push('/connect')} />}>
      <GroupLabel>Brokers</GroupLabel>
      <Card>
        {keys.groww ? (
          <Row testID="investSync.groww" icon="insights" iconTone="green" title="Groww" meta={msg.groww ?? label(g, status.groww)} metaColor={color(g)} trailing={g === 'busy' ? <ActivityIndicator /> : undefined} last={!keys.zerodha} />
        ) : null}
        {keys.zerodha ? (
          <Row testID="investSync.zerodha" icon="insights" iconTone="blue" title="Zerodha" meta={msg.zerodha ?? label(zShown, status.zerodha)} metaColor={color(zShown)} trailing={z === 'busy' ? <ActivityIndicator /> : undefined} last />
        ) : null}
      </Card>
      <View style={{ gap: 10 }}>
        {zShown === 'login' ? <PrimaryButton testID="investSync.login" label="Log in to Zerodha" onPress={() => router.push('/kite-login')} /> : null}
        {g === 'error' || zShown === 'error' ? (
          <PrimaryButton
            testID="investSync.retry"
            tone="plain"
            label="Try again"
            onPress={() => {
              setMsg({});
              if (g === 'error') void runGroww();
              if (zShown === 'error') void runZerodha(true);
            }}
          />
        ) : null}
        {(!keys.groww || g === 'done') && (!keys.zerodha || zShown === 'done') ? <PrimaryButton testID="investSync.done" label="Done" onPress={close} /> : null}
      </View>
      <Text style={{ fontSize: 13, color: p.sub }}>Groww syncs on its own. Zerodha asks for a login once a day, its rule. Tijori opens that page for you.</Text>
    </SheetScreen>
  );
}
