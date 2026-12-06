import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { InjectResult } from './app-state';
import { useAppState } from './app-state';
import { alertFor, watchedSenders } from './alerts';
import { canNotify, notify, requestNotifyPermission, setWatch } from '../modules/sms-reader';

/** Alerts for every detected transaction the running app captures, foreground or background.
 *  (With the app closed, the native receivers alert on their own.) */
export function alertIfAway(result: InjectResult): void {
  if (Platform.OS !== 'android') return;
  if (result.notice) return notify(result.notice.title, result.notice.text);
  if (!result.candidate) return;
  const { title, text } = alertFor(result.candidate);
  notify(title, text);
}

/** Keeps the native side told which senders are the user's and whether tracking is on, so the
 *  background receivers alert only for real accounts, and never while tracking is off. */
export function NativeAlertWatch() {
  const { accounts, trackingOn, settings, onboarded } = useAppState();
  // Android 13+ shows no alert without this permission. Ask once, right after setup.
  useEffect(() => {
    if (Platform.OS !== 'android' || !onboarded || canNotify() || settings.get('askedNotify') === '1') return;
    settings.set('askedNotify', '1');
    void requestNotifyPermission();
  }, [onboarded, settings]);
  const key = watchedSenders(accounts).join('|');
  useEffect(() => {
    if (Platform.OS === 'android') setWatch(key ? key.split('|') : [], trackingOn);
  }, [key, trackingOn]);
  return null;
}
