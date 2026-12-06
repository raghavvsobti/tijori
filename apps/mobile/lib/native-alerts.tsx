import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import type { InjectResult } from './app-state';
import { useAppState } from './app-state';
import { alertFor, watchedSenders } from './alerts';
import { notify, setWatch } from '../modules/sms-reader';

/** Alerts for a transaction detected while the app runs in the background. In the foreground the
 *  Home card shows it instead. (With the app closed, the native receivers alert on their own.) */
export function alertIfAway(result: InjectResult): void {
  if (Platform.OS !== 'android' || !result.candidate || AppState.currentState === 'active') return;
  const { title, text } = alertFor(result.candidate);
  notify(title, text);
}

/** Keeps the native side told which senders are the user's and whether tracking is on, so the
 *  background receivers alert only for real accounts, and never while tracking is off. */
export function NativeAlertWatch() {
  const { accounts, trackingOn } = useAppState();
  const key = watchedSenders(accounts).join('|');
  useEffect(() => {
    if (Platform.OS === 'android') setWatch(key ? key.split('|') : [], trackingOn);
  }, [key, trackingOn]);
  return null;
}
