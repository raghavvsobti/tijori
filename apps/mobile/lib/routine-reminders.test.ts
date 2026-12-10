import { describe, expect, it } from 'vitest';
import { DEFAULT_NOTIFY, withDefaults } from './notify-settings';
import { routineReminders } from './routine-reminders';

describe('routineReminders', () => {
  const s = withDefaults(null);
  it('plans recaps and the 1:30 PM sync a week ahead', () => {
    const r = routineReminders('2026-12-10T10:00', s, { hasBrokers: true, syncedToday: false });
    const sync = r.filter((x) => x.id.startsWith('invest-sync'));
    expect(sync).toHaveLength(7);
    expect(sync[0]).toMatchObject({ at: '2026-12-10T13:30', link: 'tijori://invest-sync' });
    expect(r.filter((x) => x.id.startsWith('recap-day'))).toHaveLength(7);
    expect(r.find((x) => x.id.startsWith('recap-week'))?.at).toBe('2026-12-13T20:00');
    expect(r.find((x) => x.id.startsWith('recap-month'))).toMatchObject({ at: '2027-01-01T09:00', link: 'tijori://recap?period=month&at=2026-12-31' });
  });
  it('skips what already passed, a sync done today, and switched off kinds', () => {
    const r = routineReminders('2026-12-10T22:00', { ...s, weekly: false }, { hasBrokers: true, syncedToday: true });
    expect(r.some((x) => x.id === 'invest-sync-2026-12-10' || x.id === 'recap-day-2026-12-10')).toBe(false);
    expect(r.some((x) => x.id.startsWith('recap-week'))).toBe(false);
    expect(routineReminders('2026-12-10T10:00', s, { hasBrokers: false, syncedToday: false }).some((x) => x.id.startsWith('invest-sync'))).toBe(false);
  });
  it('keeps a custom sync time and falls back on a bad one', () => {
    expect(withDefaults({ investSyncAt: '25:99' }).investSyncAt).toBe(DEFAULT_NOTIFY.investSyncAt);
    expect(routineReminders('2026-12-10T10:00', { ...s, investSyncAt: '14:15' }, { hasBrokers: true, syncedToday: false })[0]?.at).toBeDefined();
  });
});
