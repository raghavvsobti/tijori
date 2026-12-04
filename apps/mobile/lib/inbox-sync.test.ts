import { describe, expect, it } from 'vitest';
import { memoryStorage } from '@tijori/capture';
import type { SmsMessage } from '../modules/sms-reader';
import { lastScanAt, noteLiveMessage, scanBacklog } from './inbox-sync';

const msg = (millis: number): SmsMessage => ({ sender: 'ENBD', body: `m${millis}`, receivedAt: '2026-11-27T14:05', receivedAtMillis: millis });

describe('scanBacklog', () => {
  it('reads the whole inbox the first time, then only what is newer', async () => {
    const { settings } = memoryStorage();
    const seen: number[] = [];
    const scan = async (since: number) => {
      seen.push(since);
      return [msg(1000), msg(2000)].filter((m) => m.receivedAtMillis > since);
    };
    const injected: SmsMessage[] = [];
    const deps = { settings, scan, inject: (m: SmsMessage) => void injected.push(m), now: () => 1500 };

    expect(await scanBacklog(deps)).toBe(2);
    expect(await scanBacklog({ ...deps, now: () => 3000 })).toBe(0);
    expect(seen).toEqual([0, 2000]);
    expect(injected).toHaveLength(2);
    expect(lastScanAt(settings)).toBe(3000);
  });

  it('survives a restart: the position lives in settings, not in memory', async () => {
    const { settings } = memoryStorage();
    const base = { settings, scan: async () => [msg(5000)], inject: () => undefined, now: () => 100 };
    await scanBacklog(base);
    let sinceOnRestart = -1;
    await scanBacklog({ ...base, scan: async (s) => ((sinceOnRestart = s), []) });
    expect(sinceOnRestart).toBe(5000);
  });

  it('never moves the position backwards', async () => {
    const { settings } = memoryStorage();
    settings.set('lastScanAt', '9000');
    await scanBacklog({ settings, scan: async () => [], inject: () => undefined, now: () => 100 });
    expect(lastScanAt(settings)).toBe(9000);
  });

  it('ignores a corrupt saved value and scans everything', () => {
    const { settings } = memoryStorage();
    settings.set('lastScanAt', 'oops');
    expect(lastScanAt(settings)).toBe(0);
  });
});

describe('noteLiveMessage', () => {
  it('advances the position while tracking is on', () => {
    const { settings } = memoryStorage();
    noteLiveMessage(settings, msg(4000), true);
    expect(lastScanAt(settings)).toBe(4000);
  });

  it('leaves it alone while tracking is off, so the next launch still reads the message', () => {
    const { settings } = memoryStorage();
    noteLiveMessage(settings, msg(4000), false);
    expect(lastScanAt(settings)).toBe(0);
  });
});
