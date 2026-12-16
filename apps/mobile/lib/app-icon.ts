import { useSyncExternalStore } from 'react';

/** The app icon themes: the same safe in six metals, outside on the launcher and inside as Tijori's mark. */
export const APP_ICON_KEY = 'appIcon';

export const APP_ICONS = [
  { id: 'gold', name: 'Solid Gold', line: 'A safe cast in gold' },
  { id: 'emerald', name: 'Emerald', line: 'Green steel, brass fittings' },
  { id: 'rose', name: 'Rose Gold', line: 'Warm pink gold' },
  { id: 'platinum', name: 'Platinum', line: 'Brushed silver, gold dial' },
  { id: 'midnight', name: 'Midnight', line: 'Black steel, gold trim' },
  { id: 'royal', name: 'Royal', line: 'Ruby lacquer, gold trim' },
] as const;

export type AppIconId = (typeof APP_ICONS)[number]['id'];

export const DEFAULT_APP_ICON: AppIconId = 'gold';

/** A saved choice, or the default when it is missing or no longer offered. */
export function appIcon(saved: string | null | undefined): AppIconId {
  return APP_ICONS.some((i) => i.id === saved) ? (saved as AppIconId) : DEFAULT_APP_ICON;
}

/** The current choice, shared with every mark on screen without reaching into app state. */
let current: AppIconId = DEFAULT_APP_ICON;
const listeners = new Set<() => void>();

export function setCurrentAppIcon(id: AppIconId): void {
  if (id === current) return;
  current = id;
  listeners.forEach((l) => l());
}

export function useCurrentAppIcon(): AppIconId {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => current,
    () => current,
  );
}
