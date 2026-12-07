import { describe, expect, it } from 'vitest';
import { DEFAULT_NOTIFY, afterQuiet, inQuietHours, isTime, msToQuietChange, planReminders, shouldAlert, withDefaults, type NotifySettings } from './notify-settings';

const quiet = (from: string, to: string, on = true): NotifySettings => ({ ...DEFAULT_NOTIFY, quiet: { on, from, to } });

describe('notify settings', () => {
  it('fills missing keys and bad times from the defaults', () => {
    expect(withDefaults(null)).toEqual(DEFAULT_NOTIFY);
    const s = withDefaults({ detected: false, quiet: { on: true, from: '25:00', to: '06:30' } });
    expect(s.detected).toBe(false);
    expect(s.weekly).toBe(true);
    expect(s.quiet).toEqual({ on: true, from: '23:00', to: '06:30' });
    expect(isTime('07:05')).toBe(true);
    expect(isTime('7:05')).toBe(false);
  });

  it('knows quiet hours across midnight and within a day', () => {
    const night = quiet('23:00', '07:00');
    expect(inQuietHours(night, '2026-12-07T23:00')).toBe(true);
    expect(inQuietHours(night, '2026-12-07T02:15')).toBe(true);
    expect(inQuietHours(night, '2026-12-07T07:00')).toBe(false);
    expect(inQuietHours(night, '2026-12-07T12:00')).toBe(false);
    expect(inQuietHours(night, '22:59')).toBe(false);
    const nap = quiet('13:00', '15:00');
    expect(inQuietHours(nap, '2026-12-07T14:00')).toBe(true);
    expect(inQuietHours(nap, '2026-12-07T15:00')).toBe(false);
    expect(inQuietHours(quiet('23:00', '07:00', false), '2026-12-07T02:00')).toBe(false);
    expect(inQuietHours(quiet('08:00', '08:00'), '2026-12-07T08:00')).toBe(false);
  });

  it('alerts only for kinds that are on, and only urgent ones in quiet hours', () => {
    const s = quiet('23:00', '07:00');
    expect(shouldAlert('detected', s, '2026-12-07T12:00')).toBe(true);
    expect(shouldAlert('detected', s, '2026-12-07T01:00')).toBe(false);
    expect(shouldAlert('detected', s, '2026-12-07T01:00', true)).toBe(true);
    expect(shouldAlert('detected', { ...s, detected: false }, '2026-12-07T12:00')).toBe(false);
    expect(shouldAlert('fdSip', { ...s, fdSip: false }, '2026-12-07T12:00', true)).toBe(false);
  });

  it('times the next quiet-hours change', () => {
    const s = quiet('23:00', '07:00');
    expect(msToQuietChange(s, '2026-12-07T22:00')).toBe(60 * 60_000);
    expect(msToQuietChange(s, '2026-12-07T23:00')).toBe(8 * 60 * 60_000);
    expect(msToQuietChange(s, '2026-12-07T06:59')).toBe(60_000);
    expect(msToQuietChange(quiet('23:00', '07:00', false), '2026-12-07T06:59')).toBeNull();
  });

  it('moves reminders out of quiet hours and drops ones turned off', () => {
    const s = quiet('23:00', '07:00');
    expect(afterQuiet(s, '2026-12-07T09:00')).toBe('2026-12-07T09:00');
    expect(afterQuiet(s, '2026-12-07T05:00')).toBe('2026-12-07T07:00');
    expect(afterQuiet(s, '2026-12-31T23:30')).toBe('2027-01-01T07:00');
    const plan = [
      { id: 'a', at: '2026-12-07T23:30' },
      { id: 'b', at: '2026-12-08T10:00' },
    ];
    expect(planReminders(plan, s, 'fdSip')).toEqual([
      { id: 'a', at: '2026-12-08T07:00' },
      { id: 'b', at: '2026-12-08T10:00' },
    ]);
    expect(planReminders(plan, { ...s, fdSip: false }, 'fdSip')).toEqual([]);
  });
});
