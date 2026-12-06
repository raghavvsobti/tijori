import { useEffect } from 'react';
import { Platform } from 'react-native';
import { cancelReminder, scheduleReminder } from '../modules/sms-reader';
import { useAppState } from './app-state';
import { nowLocal } from './clock';
import { DEPOSITS_KEY, SIPS_KEY, remindersFor, type Deposit, type Sip } from './investments';
import { readJson, usePersisted, writeJson } from './persisted';

const SCHEDULED_KEY = 'scheduledReminders';

/** Keeps the phone's alarms in step with deposits and SIPs: on launch and on every change, clears
 *  what was scheduled before and schedules what is due now. */
export function ReminderSync() {
  const { settings } = useAppState();
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    readJson<string[]>(settings, SCHEDULED_KEY, []).forEach(cancelReminder);
    const plan = remindersFor(deposits, sips, nowLocal());
    plan.forEach((r) => scheduleReminder(r.id, r.at, r.title, r.text));
    writeJson(settings, SCHEDULED_KEY, plan.map((r) => r.id));
  }, [settings, deposits, sips]);

  return null;
}
