import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { upiSenderFor } from '@tijori/core';
import { addUpiNotificationListener, drainUpiNotifications, type UpiNotification } from '../modules/sms-reader';
import { useAppState } from './app-state';
import { alertIfAway } from './native-alerts';

/**
 * Android only. Feeds Google Pay, PhonePe, Paytm and BHIM payment notifications into the same
 * capture pipeline as bank SMS. Live ones arrive while the app runs; ones that came while it was
 * closed wait in the native queue and are read on launch and on every return to the app.
 * A payment that also arrives as a bank SMS is counted once (core's isEchoFromOtherSource).
 */
export function NativeUpiInbox() {
  const { injectSms } = useAppState();

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const feed = (n: UpiNotification) => injectSms(n.sender, n.body, n.receivedAt);
    const drain = () => drainUpiNotifications(upiSenderFor).forEach(feed);
    drain();
    const live = addUpiNotificationListener(upiSenderFor, (n) => alertIfAway(feed(n)));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') drain();
    });
    return () => {
      live?.remove();
      sub.remove();
    };
  }, [injectSms]);

  return null;
}
