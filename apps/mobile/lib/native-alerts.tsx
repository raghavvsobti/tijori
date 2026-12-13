import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { Settings } from '@tijori/capture';
import type { InjectResult } from './app-state';
import { useAppState } from './app-state';
import { alertFor, alertSound, watchedSenders } from './alerts';
import { nowLocal } from './clock';
import { NOTIFY_SETTINGS_KEY, msToQuietChange, shouldAlert, withDefaults, type NotifySettings } from './notify-settings';
import { readJson, usePersisted } from './persisted';
import { canNotify, notify, requestNotifyPermission, setCreditSound, setDebitSound, setPrivateAlerts, setWatch } from '../modules/sms-reader';

// Set by NativeAlertWatch, so alertIfAway can read the user's alert choices without a hook.
let alertSettings: Settings | null = null;
const notifyChoices = (): NotifySettings => withDefaults(alertSettings ? readJson<Partial<NotifySettings> | null>(alertSettings, NOTIFY_SETTINGS_KEY, null) : null);

/** Alerts for every detected transaction the running app captures, foreground or background.
 *  (With the app closed, the native receivers alert on their own.) Respects the Notifications
 *  screen: nothing when that kind is off, and nothing in quiet hours (the payment still waits in Review). */
export function alertIfAway(result: InjectResult, body = ''): void {
  if (Platform.OS !== 'android') return;
  const choices = notifyChoices();
  if (result.notice) return shouldAlert('fdSip', choices, nowLocal()) ? notify(result.notice.title, result.notice.text, null, result.notice.link ?? null) : undefined;
  if (!result.candidate || !shouldAlert('detected', choices, nowLocal())) return;
  const { title, text } = alertFor(result.candidate, result.big);
  const sound = alertSound(result.candidate, body);
  notify(title, text, sound === 'debit' ? (choices.debitSound ? 'debit' : null) : choices.creditSound ? sound : null);
}

/** An alert about someone this phone follows, such as a payment on Mummy's phone. Same rules as detected payments: off when that kind is off, quiet in quiet hours. */
export function alertAboutPerson(title: string, text: string): void {
  if (Platform.OS !== 'android') return;
  const choices = notifyChoices();
  if (!shouldAlert('detected', choices, nowLocal())) return;
  notify(title, text, null, '/activity');
}

/** Keeps the native side told which senders are the user's and whether tracking is on, so the
 *  background receivers alert only for real accounts, and never while tracking is off. */
export function NativeAlertWatch() {
  const { accounts, trackingOn, settings, onboarded } = useAppState();
  alertSettings = settings;
  const [stored] = usePersisted<Partial<NotifySettings> | null>(settings, NOTIFY_SETTINGS_KEY, null);
  const choices = withDefaults(stored);
  // Re-checks at each quiet-hours boundary and whenever the app comes back, so the background
  // receivers go silent at night and speak up again in the morning.
  const [tick, setTick] = useState(0);
  const wait = msToQuietChange(choices, nowLocal());
  useEffect(() => {
    if (wait === null) return;
    const t = setTimeout(() => setTick((n) => n + 1), wait + 1000);
    return () => clearTimeout(t);
  }, [wait, tick]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setTick((n) => n + 1));
    return () => sub.remove();
  }, []);
  void tick;
  const alertsNow = shouldAlert('detected', choices, nowLocal());
  // Android 13+ shows no alert without this permission. Ask once, right after setup.
  useEffect(() => {
    if (Platform.OS !== 'android' || !onboarded || canNotify() || settings.get('askedNotify') === '1') return;
    settings.set('askedNotify', '1');
    void requestNotifyPermission();
  }, [onboarded, settings]);
  const key = watchedSenders(accounts).join('|');
  useEffect(() => {
    // The native flag only gates background alerts; messages are still queued and read either way.
    if (Platform.OS === 'android') setWatch(key ? key.split('|') : [], trackingOn && alertsNow);
  }, [key, trackingOn, alertsNow]);
  useEffect(() => {
    if (Platform.OS === 'android') setCreditSound(choices.creditSound);
  }, [choices.creditSound]);
  useEffect(() => {
    if (Platform.OS === 'android') setDebitSound(choices.debitSound);
  }, [choices.debitSound]);
  useEffect(() => {
    if (Platform.OS === 'android') setPrivateAlerts(choices.privateAlerts);
  }, [choices.privateAlerts]);
  return null;
}
