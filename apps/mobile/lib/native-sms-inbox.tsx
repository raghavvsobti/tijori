import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { addSmsReceivedListener, getPermissionStatus, scanInbox, type SmsMessage } from '../modules/sms-reader';
import { useAppState } from './app-state';

/**
 * Mounted once near the app root (app/_layout.tsx), Android only — iOS and web render nothing and
 * do nothing, same as before #15. Once SMS permission is granted (via the settings.sms-permission
 * row on the Settings screen, or an earlier grant from a previous session), this:
 *   1. scans the existing SMS inbox once for a backlog (modules/sms-reader's scanInbox), and
 *   2. subscribes to new incoming SMS going forward (addSmsReceivedListener, backed by a
 *      BroadcastReceiver on the native side),
 * feeding every message — backlog and live alike — through the exact same `injectSms` action
 * apps/mobile/app/__test/inject-sms.tsx already uses for the test harness, so tracking on/off and
 * the offline inbox queue behave identically to a test-injected message.
 *
 * Re-checks permission on every foreground transition (not just at mount) so that granting it from
 * the Settings screen — which backgrounds the app to show the system dialog — starts the backlog
 * scan and listener as soon as the user returns, with no extra navigation or restart required.
 *
 * UNVERIFIED on a real device: the control flow here has no native code of its own and typechecks,
 * but modules/sms-reader's native module cannot be exercised without an Android SDK/emulator/device
 * — see modules/sms-reader/README.md for exactly what a human needs to check.
 */
export function NativeSmsInbox() {
  const { injectSms } = useAppState();
  const scannedBacklog = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    let cancelled = false;
    let listening = false;
    let subscription: ReturnType<typeof addSmsReceivedListener> = null;

    const onMessage = (m: SmsMessage) => injectSms(m.sender, m.body, m.receivedAt);

    const ensureListening = async () => {
      const status = await getPermissionStatus();
      if (cancelled || status !== 'granted') return;

      if (!scannedBacklog.current) {
        scannedBacklog.current = true;
        const backlog = await scanInbox();
        if (cancelled) return;
        for (const m of backlog) onMessage(m);
      }

      if (!listening) {
        listening = true;
        subscription = addSmsReceivedListener(onMessage);
      }
    };

    void ensureListening();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void ensureListening();
    });

    return () => {
      cancelled = true;
      subscription?.remove();
      appStateSub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectSms]);

  return null;
}
