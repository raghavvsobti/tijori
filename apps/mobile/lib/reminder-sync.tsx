import { useEffect } from 'react';
import { withRealMoney } from '@tijori/core';
import { Platform } from 'react-native';
import { cancelReminder, scheduleReminder } from '../modules/sms-reader';
import { useAppState } from './app-state';
import { BILLS_KEY, billReminders, type Bill } from './bills';
import { CARD_SETTINGS_KEY, cardReminders, type CardSettings } from './cards';
import { nowLocal } from './clock';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, remindersFor, type Deposit, type Sip } from './investments';
import { readJson, usePersisted, writeJson } from './persisted';
import { DOCS_KEY, docReminders, type DocItem } from './docs';
import { INSURANCE_KEY, insuranceReminders, type Policy } from './insurance';
import { LOANS_KEY, emiReminders, type Loan } from './loans';
import { NOTIFY_SETTINGS_KEY, planReminders, withDefaults, type NotifySettings } from './notify-settings';
import { BROKER_KEYS_KEY, SYNC_STATUS_KEY, type BrokerKeys, type SyncStatus } from './invest-sync';
import { routineReminders } from './routine-reminders';

const SCHEDULED_KEY = 'scheduledReminders';

/** Keeps the phone's alarms in step with deposits, SIPs, bills and card dues: on launch and on every change, clears
 *  what was scheduled before and schedules what is due now. */
export function ReminderSync() {
  const { settings, accounts } = useAppState();
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [bills] = usePersisted<Bill[]>(settings, BILLS_KEY, []);
  const [cardSettings] = usePersisted<CardSettings>(settings, CARD_SETTINGS_KEY, {});
  const [policies] = usePersisted<Policy[]>(settings, INSURANCE_KEY, []);
  const [docs] = usePersisted<DocItem[]>(settings, DOCS_KEY, []);
  const [loans] = usePersisted<Loan[]>(settings, LOANS_KEY, []);
  const [notify] = usePersisted<Partial<NotifySettings> | null>(settings, NOTIFY_SETTINGS_KEY, null);
  const [syncStatus] = usePersisted<SyncStatus>(settings, SYNC_STATUS_KEY, {});
  const [brokerKeys] = usePersisted<BrokerKeys>(settings, BROKER_KEYS_KEY, {});

  useEffect(() => {
    if (Platform.OS === 'web') return;
    readJson<string[]>(settings, SCHEDULED_KEY, []).forEach(cancelReminder);
    const now = nowLocal();
    // Each kind follows its switch in Notifications, and nothing rings in quiet hours.
    const ns = withDefaults(notify);
    // Notifications ring later, maybe after demo mode is off: build them with real amounts.
    const plan = withRealMoney(() => [
      ...planReminders(remindersFor(deposits, sips, now), ns, 'fdSip'),
      ...planReminders([...billReminders(bills, now), ...cardReminders(accounts, cardSettings, now), ...insuranceReminders(policies, now), ...emiReminders(loans, now), ...docReminders(docs, now)], ns, 'bills'),
    ]);
    // Recaps and the daily broker sync open their own screen on tap.
    const today = now.slice(0, 10);
    const synced = (k: 'zerodha' | 'groww') => !brokerKeys[k] || (syncStatus[k]?.at.slice(0, 10) === today && !syncStatus[k]?.error);
    const routine = withRealMoney(() =>
      routineReminders(now, ns, {
        hasBrokers: !!(brokerKeys.zerodha || brokerKeys.groww),
        syncedToday: synced('zerodha') && synced('groww'),
        hasHoldings: sips.some((x) => x.isin || x.units) || readJson<unknown[]>(settings, STOCKS_KEY, []).length > 0,
      }),
    );
    plan.forEach((r) => scheduleReminder(r.id, r.at, r.title, r.text));
    routine.forEach((r) => scheduleReminder(r.id, r.at, r.title, r.text, r.link));
    writeJson(settings, SCHEDULED_KEY, [...plan.map((r) => r.id), ...routine.map((r) => r.id)]);
  }, [settings, deposits, sips, bills, accounts, cardSettings, policies, loans, docs, notify, syncStatus, brokerKeys]);

  return null;
}
