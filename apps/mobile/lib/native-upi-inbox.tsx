import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { upiSenderFor, type Account } from '@tijori/core';
import { addUpiNudgeListener, drainUpiNotifications } from '../modules/sms-reader';
import { useAppState } from './app-state';
import { alertIfAway } from './native-alerts';
import { firstUpiTarget, linkUpi, upiAccount } from './upi-link';

/**
 * Android only. Feeds Google Pay, PhonePe, Paytm and BHIM payment notifications into the same
 * capture pipeline as bank SMS. The native listener queues every one; this drains the queue on
 * launch, on each return to the app, and on each live nudge. A payment that also arrives as a bank
 * SMS is counted once (core's findEchoSource).
 */
export function NativeUpiInbox() {
  const { injectSms, accounts, saveAccount } = useAppState();
  const accountsRef = useRef<Account[]>(accounts);
  accountsRef.current = accounts;

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const drain = () => {
      const items = drainUpiNotifications(upiSenderFor);
      if (items.length === 0) return;
      // UPI money lands in a bank account. With none linked yet, use the first INR bank so the
      // payment is not dropped; Settings > UPI apps can change it.
      if (!upiAccount(accountsRef.current)) {
        const target = firstUpiTarget(accountsRef.current);
        if (target) linkUpi(accountsRef.current, target.id).forEach(saveAccount);
      }
      for (const n of items) alertIfAway(injectSms(n.sender, n.body, n.receivedAt), n.body);
    };
    drain();
    const nudge = addUpiNudgeListener(drain);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') drain();
    });
    return () => {
      nudge?.remove();
      sub.remove();
    };
  }, [injectSms, saveAccount]);

  return null;
}
