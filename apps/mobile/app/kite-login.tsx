import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useRouter } from 'expo-router';
import { NavLink, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { KITE_REDIRECT, kiteLoginUrl, kiteRequestToken } from '../lib/brokers';
import { BROKER_KEYS_KEY, finishKiteLogin, type BrokerKeys } from '../lib/invest-sync';
import { readJson } from '../lib/persisted';
import { syncPrices } from '../lib/price-sync';
import { useTheme } from '../lib/theme';

/** Zerodha's own login page. When it sends you back with a request token, Tijori swaps it for
 *  today's access token and syncs holdings. Your Zerodha password goes to Zerodha only. */
export default function KiteLogin() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const key = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {}).zerodha?.apiKey;
  const [state, setState] = useState<'login' | 'syncing' | 'error'>('login');
  const [message, setMessage] = useState('');
  const done = useRef(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/connect'));

  const onUrl = (url: string): boolean => {
    if (!url.startsWith(KITE_REDIRECT)) return true;
    if (done.current) return false;
    done.current = true;
    const token = kiteRequestToken(url);
    if (!token) {
      setState('error');
      setMessage('Login did not finish. Try again.');
      return false;
    }
    setState('syncing');
    finishKiteLogin(settings, token)
      .then(async (r) => {
        if (r.error) throw new Error(r.error);
        await syncPrices(settings, true);
        close();
      })
      .catch((e: unknown) => {
        setState('error');
        setMessage(e instanceof Error ? e.message : String(e));
      });
    return false;
  };

  return (
    <SheetScreen testID="kite.screen" title="Zerodha login" left={<NavLink label="Cancel" onPress={close} />}>
      {!key ? (
        <Text style={{ fontSize: 15, color: p.neg }}>Add your Zerodha API key first.</Text>
      ) : Platform.OS === 'web' ? (
        <Text style={{ fontSize: 15, color: p.sub }}>Zerodha login works in the Android app.</Text>
      ) : state === 'login' ? (
        <View style={{ height: 620, borderRadius: 16, overflow: 'hidden', backgroundColor: p.card }}>
          <WebView
            source={{ uri: kiteLoginUrl(key) }}
            onShouldStartLoadWithRequest={(req) => onUrl(req.url)}
            onNavigationStateChange={(s) => void onUrl(s.url)}
            incognito
            startInLoadingState
          />
        </View>
      ) : state === 'syncing' ? (
        <View style={{ alignItems: 'center', gap: 12, padding: 32 }}>
          <ActivityIndicator />
          <Text style={{ fontSize: 15, color: p.sub }}>Getting your holdings…</Text>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <Text style={{ fontSize: 15, color: p.neg }}>{message}</Text>
          <NavLink
            label="Try again"
            onPress={() => {
              done.current = false;
              setState('login');
            }}
          />
        </View>
      )}
    </SheetScreen>
  );
}
