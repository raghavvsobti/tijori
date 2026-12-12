import { writeJson } from './persisted';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { useAppState } from './app-state';
import { findTestSeed } from './test-seeds';

/** The native half of the tijori-test:// contract (e2e/README.md): `tijori-test://reset?seed=` and
 *  `tijori-test://inject-sms?sender=&body=&at=`, delivered as a real OS deep link on iOS/Android
 *  and handled here via expo-linking. The web half of the same contract is two ordinary routes,
 *  `app/__test/reset.tsx` and `app/__test/inject-sms.tsx` — Expo Router's static web build 404s
 *  any URL that isn't a real route before a pathname-watching component like this one would ever
 *  get to run, so web can't share this listener the way it first looked like it could. Mounted
 *  only when isTestMode() (EXPO_PUBLIC_TIJORI_TEST=1), see app/_layout.tsx. */
declare global {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Window {
    __TIJORI_TEST__?: { injectSms: (sender: string, body: string, at: string) => void; setJson: (key: string, value: unknown) => void };
  }
}

export function TestHarness() {
  const app = useAppState();
  const handledUrls = useRef(new Set<string>());

  // `/__test/inject-sms` (the route file) is a real `page.goto`, which on web reloads the whole
  // document and loses everything `/__test/reset` just seeded — there is no process boundary to
  // cross on web the way a native deep link crosses into an already-running app. Exposing the same
  // action on `window` lets Playwright call it in-page, with no navigation, which is what actually
  // matches what a native deep link does: act on the live app, not start a new one.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    window.__TIJORI_TEST__ = { injectSms: app.injectSms, setJson: (key, value) => writeJson(app.settings, key, value) };
    return () => {
      delete window.__TIJORI_TEST__;
    };
  }, [app.injectSms, app.settings]);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const handle = ({ url }: { url: string }) => {
      if (handledUrls.current.has(url)) return;
      handledUrls.current.add(url);
      const { hostname, queryParams } = Linking.parse(url);
      if (hostname === 'reset' && queryParams?.['seed']) {
        const seed = findTestSeed(String(queryParams['seed']));
        if (seed) app.reset(seed);
      } else if (hostname === 'inject-sms' && queryParams?.['sender'] && queryParams?.['body'] && queryParams?.['at']) {
        app.injectSms(String(queryParams['sender']), String(queryParams['body']), String(queryParams['at']));
      }
    };
    const sub = Linking.addEventListener('url', handle);
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
