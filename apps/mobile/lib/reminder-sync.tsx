import { useEffect } from 'react';
import { Platform } from 'react-native';
import { cancelReminder, scheduleReminder } from '../modules/sms-reader';
import { useAppState } from './app-state';
import { BILLS_KEY, billReminders, type Bill } from './bills';
import { CARD_SETTINGS_KEY, cardReminders, type CardSettings } from './cards';
import { nowLocal } from './clock';
import { DEPOSITS_KEY, SIPS_KEY, remindersFor, type Deposit, type Sip } from './investments';
import { readJson, usePersisted, writeJson } from './persisted';
import { DOCS_KEY, docReminders, type DocItem } from './docs';
import { INSURANCE_KEY, insuranceReminders, type Policy } from './insurance';
import { LOANS_KEY, emiReminders, type Loan } from './loans';
import { NOTIFY_SETTINGS_KEY, planReminders, withDefaults, type NotifySettings } from './notify-settings';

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

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    readJson<string[]>(settings, SCHEDULED_KEY, []).forEach(cancelReminder);
    const now = nowLocal();
    // Each kind follows its switch in Notifications, and nothing rings in quiet hours.
    const ns = withDefaults(notify);
    const plan = [
      ...planReminders(remindersFor(deposits, sips, now), ns, 'fdSip'),
      ...planReminders([...billReminders(bills, now), ...cardReminders(accounts, cardSettings, now), ...insuranceReminders(policies, now), ...emiReminders(loans, now), ...docReminders(docs, now)], ns, 'bills'),
    ];
    plan.forEach((r) => scheduleReminder(r.id, r.at, r.title, r.text));
    writeJson(
      settings,
      SCHEDULED_KEY,
      plan.map((r) => r.id),
    );
  }, [settings, deposits, sips, bills, accounts, cardSettings, policies, loans, docs, notify]);

  return null;
}
