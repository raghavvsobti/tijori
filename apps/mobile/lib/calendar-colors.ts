import type { CalendarScope } from './spend-calendar';

/** Colours the user picks for the spending calendar. A missing key means the theme's own colour. */
export const CALENDAR_COLORS_KEY = 'calendarColors';
export type CalendarColorKey = CalendarScope | 'today';
export type CalendarColors = Partial<Record<CalendarColorKey, string>>;

export const SWATCHES: readonly { name: string; hex: string }[] = [
  { name: 'Red', hex: '#E5484D' },
  { name: 'Orange', hex: '#F76B15' },
  { name: 'Amber', hex: '#FFB224' },
  { name: 'Green', hex: '#30A46C' },
  { name: 'Teal', hex: '#12A594' },
  { name: 'Blue', hex: '#0A84FF' },
  { name: 'Purple', hex: '#8E4EC6' },
  { name: 'Pink', hex: '#D6409F' },
  { name: 'Gray', hex: '#8B8D98' },
];

/** `#RGB` or `#RRGGBB` (the # is optional) as `#RRGGBB` in capitals, or null when it is not a colour. */
export function normalizeHex(input: string): string | null {
  const t = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(t)) return `#${t[0]}${t[0]}${t[1]}${t[1]}${t[2]}${t[2]}`.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(t)) return `#${t}`.toUpperCase();
  return null;
}

/** Keep only valid colours from what was stored. */
export function cleanColors(stored: unknown): CalendarColors {
  const out: CalendarColors = {};
  if (!stored || typeof stored !== 'object') return out;
  for (const k of ['out', 'in', 'both', 'today'] as const) {
    const v = (stored as Record<string, unknown>)[k];
    const hex = typeof v === 'string' ? normalizeHex(v) : null;
    if (hex) out[k] = hex;
  }
  return out;
}

/** One colour changed, or put back to the default when `hex` is null. */
export function withColor(colors: CalendarColors, key: CalendarColorKey, hex: string | null): CalendarColors {
  const next = { ...colors };
  if (hex === null) delete next[key];
  else {
    const n = normalizeHex(hex);
    if (n) next[key] = n;
  }
  return next;
}
