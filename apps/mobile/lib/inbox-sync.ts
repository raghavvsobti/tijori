import type { Settings } from '@tijori/capture';
import type { SmsMessage } from '../modules/sms-reader';

export const LAST_SCAN_KEY = 'lastScanAt';

export const lastScanAt = (settings: Settings): number => Number(settings.get(LAST_SCAN_KEY) ?? 0) || 0;

const advance = (settings: Settings, millis: number): void => {
  if (millis > lastScanAt(settings)) settings.set(LAST_SCAN_KEY, String(millis));
};

/** Reads only what arrived since the last scan, so a restart does not re-import the whole inbox.
 *  The scan start time is saved after the messages are handed over, so an interrupted scan reads
 *  the same messages again (the pipeline drops duplicates) instead of skipping any. */
export async function scanBacklog(deps: {
  settings: Settings;
  scan: (sinceMillis: number) => Promise<SmsMessage[]>;
  inject: (m: SmsMessage) => void;
  now: () => number;
}): Promise<number> {
  const startedAt = deps.now();
  const messages = await deps.scan(lastScanAt(deps.settings));
  for (const m of messages) deps.inject(m);
  advance(deps.settings, Math.max(startedAt, ...messages.map((m) => m.receivedAtMillis)));
  return messages.length;
}

/** Marks a live message as read. Skipped while tracking is off: those messages sit in the phone's
 *  inbox and the next scan picks them up, even if the app is closed before tracking returns. */
export function noteLiveMessage(settings: Settings, m: SmsMessage, trackingOn: boolean): void {
  if (trackingOn) advance(settings, m.receivedAtMillis);
}
