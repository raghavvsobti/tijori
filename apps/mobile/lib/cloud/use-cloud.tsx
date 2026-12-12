import { useEffect, useMemo, useRef } from 'react';
import { AppState, Linking } from 'react-native';
import type { HttpFetch } from '../brokers';
import { useAppState } from '../app-state';
import { onAnyWrite } from '../persisted';
import { VAULT_KEY, linkedVault, syncNow, type CloudEnv } from './cloud';
import { SHARED_SETTINGS } from './local';
import { expoPort } from './port-expo';

/** Wrapped, never stored bare: a browser refuses fetch called as a method of another object. */
const http: HttpFetch = (url, init) => (fetch as unknown as HttpFetch)(url, init);
const shared = new Set<string>([...SHARED_SETTINGS, VAULT_KEY]);

/** What cloud sync needs, built from the app's state. The store is read fresh each time, since joining a family swaps it. */
export function useCloudEnv(): CloudEnv {
  const app = useAppState();
  const ref = useRef(app);
  ref.current = app;
  return useMemo<CloudEnv>(
    () => ({
      settings: app.settings,
      store: () => ref.current.store,
      refresh: () => ref.current.refresh(),
      reset: (seed) => ref.current.reset(seed),
      http,
      port: expoPort,
      nowSeconds: () => Math.floor(Date.now() / 1000),
    }),
    [app.settings],
  );
}

/** Opens a page in the phone's browser and waits until the person is back in Tijori, so the lock does not ask again. */
export async function openInBrowser(url: string): Promise<void> {
  const { withoutLock } = await import('../lock-hold');
  await withoutLock(
    () =>
      new Promise<void>((resolve) => {
        let left = false;
        const sub = AppState.addEventListener('change', (s) => {
          if (s !== 'active') left = true;
          else if (left) done();
        });
        const timer = setTimeout(() => done(), 10 * 60_000);
        function done() {
          clearTimeout(timer);
          sub.remove();
          resolve();
        }
        Linking.openURL(url).catch(() => done());
      }),
  );
}

/** How long after the last change to wait before sending it, so a burst of edits goes in one round. */
const QUIET_MS = 4000;

/** Keeps a linked phone in step: on launch, each time the app comes back, and a few seconds after any change. */
export function CloudSync() {
  const env = useCloudEnv();
  const { onboarded, version } = useAppState();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quietUntil = useRef(0);

  const schedule = useRef((delay: number) => {
    if (Date.now() < quietUntil.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(false), delay);
  });

  async function run(checkRole: boolean) {
    if (!linkedVault(env.settings)) return;
    const out = await syncNow(env, { checkRole });
    // Rows just written from other phones fire change events. They are not new changes, so a short quiet spell follows.
    if (out?.received) quietUntil.current = Date.now() + 1500;
  }

  useEffect(() => {
    if (!onboarded) return undefined;
    void run(true);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void run(true);
      else if (timer.current) {
        // Leaving the app: send what is waiting now, not in four seconds.
        clearTimeout(timer.current);
        timer.current = null;
        void run(false);
      }
    });
    const off = onAnyWrite((key) => {
      if (shared.has(key)) schedule.current(QUIET_MS);
    });
    return () => {
      sub.remove();
      off();
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboarded, env]);

  // Every ledger change bumps the version.
  useEffect(() => {
    if (onboarded && version > 0) schedule.current(QUIET_MS);
  }, [onboarded, version]);

  return null;
}
