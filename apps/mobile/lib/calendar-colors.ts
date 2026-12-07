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

/** Colours by how much was spent in a day, using limits the user sets per currency. Applies to the Out view. */
export const CALENDAR_SCALE_KEY = 'calendarScale';
export interface CalendarScaleSetting {
  on: boolean;
  /** Four colours: nothing spent, up to the first limit, up to the second limit, above it. */
  colors: [string, string, string, string];
  /** Limits in whole currency units, by currency code. */
  limits: Record<string, [number, number]>;
  /** Income view: colour days by what came in. Colours are for salary, cash deposits and other credits such as transfers. */
  inOn: boolean;
  inColors: [string, string, string];
  /** Both view: colour a day by which side is bigger. Colours are for more in, more out, and nothing or even. */
  bothOn: boolean;
  bothColors: [string, string, string];
}
export const BOTH_NAMES = ['More came in', 'More went out', 'Nothing or even'] as const;
export const DEFAULT_BOTH_COLORS: CalendarScaleSetting['bothColors'] = ['#30A46C', '#E5484D', '#FFB224'];
export const INCOME_NAMES = ['Salary', 'Cash deposit', 'Transfer or other'] as const;
export const DEFAULT_INCOME_COLORS: CalendarScaleSetting['inColors'] = ['#1E7B4F', '#1E7B4F', '#7DD3A8'];
export const BAND_NAMES = ['Nothing spent', 'Low', 'High', 'Too high'] as const;
export const DEFAULT_BAND_COLORS: CalendarScaleSetting['colors'] = ['#1E7B4F', '#30A46C', '#E5484D', '#9B1C1F'];
const DEFAULT_LIMITS: Record<string, [number, number]> = { AED: [25, 50], USD: [10, 30], INR: [1000, 3000] };

export const limitsFor = (s: CalendarScaleSetting, currency: string): [number, number] => s.limits[currency] ?? DEFAULT_LIMITS[currency] ?? [25, 50];

export function cleanScale(stored: unknown): CalendarScaleSetting {
  const base: CalendarScaleSetting = { on: false, colors: [...DEFAULT_BAND_COLORS], limits: {}, inOn: true, inColors: [...DEFAULT_INCOME_COLORS], bothOn: true, bothColors: [...DEFAULT_BOTH_COLORS] };
  if (!stored || typeof stored !== 'object') return base;
  const o = stored as Record<string, unknown>;
  base.on = o.on === true;
  base.inOn = o.inOn !== false;
  base.bothOn = o.bothOn !== false;
  if (Array.isArray(o.bothColors)) {
    base.bothColors = base.bothColors.map((d, i) => {
      const v = (o.bothColors as unknown[])[i];
      return typeof v === 'string' ? (normalizeHex(v) ?? d) : d;
    }) as CalendarScaleSetting['bothColors'];
  }
  if (Array.isArray(o.inColors)) {
    base.inColors = base.inColors.map((d, i) => {
      const v = (o.inColors as unknown[])[i];
      return typeof v === 'string' ? (normalizeHex(v) ?? d) : d;
    }) as CalendarScaleSetting['inColors'];
  }
  if (Array.isArray(o.colors)) {
    base.colors = base.colors.map((d, i) => (typeof o.colors === 'object' && typeof (o.colors as unknown[])[i] === 'string' ? (normalizeHex((o.colors as string[])[i]!) ?? d) : d)) as CalendarScaleSetting['colors'];
  }
  if (o.limits && typeof o.limits === 'object') {
    for (const [cur, v] of Object.entries(o.limits as Record<string, unknown>)) {
      if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number' && v[0] >= 0 && v[1] >= v[0]) base.limits[cur] = [v[0], v[1]];
    }
  }
  return base;
}

/** Which of the four bands a day falls in. Amount and limits share one unit. */
export function bandOf(amount: number, low: number, high: number): 0 | 1 | 2 | 3 {
  if (amount <= 0) return 0;
  if (amount <= low) return 1;
  if (amount <= high) return 2;
  return 3;
}

/** True when white text reads better on this colour than dark text. */
export function isDarkColor(hex: string): boolean {
  const n = normalizeHex(hex);
  if (!n) return false;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16));
  return (0.299 * r! + 0.587 * g! + 0.114 * b!) / 255 < 0.6;
}

/** Both view: 0 when more came in, 1 when more went out, 2 when nothing moved or the two are equal. */
export const bothBand = (inMinor: number, outMinor: number): 0 | 1 | 2 => (inMinor > outMinor ? 0 : outMinor > inMinor ? 1 : 2);
