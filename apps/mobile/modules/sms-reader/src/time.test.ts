import { describe, expect, it } from 'vitest';
import { localIsoFromMillis } from './time';

describe('localIsoFromMillis', () => {
  it('writes the phone-local wall-clock time, whatever the time zone', () => {
    expect(localIsoFromMillis(new Date(2026, 10, 27, 14, 5).getTime())).toBe('2026-11-27T14:05');
  });

  it('pads single-digit months, days, hours and minutes', () => {
    expect(localIsoFromMillis(new Date(2026, 0, 3, 4, 7).getTime())).toBe('2026-01-03T04:07');
  });

  it('has no zone marker core would misread', () => {
    expect(localIsoFromMillis(Date.now())).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });
});
