/**
 * The dock holds five things and never scrolls: Home, three pages, and More. The three are the pages you pinned,
 * and where you pinned fewer, the pages you open most. Every other page lives one tap away, behind More.
 */
export const DOCK_PAGES = 3;

/** Pages that fill an empty slot before anything has been opened, most useful first. Settings never takes a slot by itself. */
export const DOCK_ORDER = ['activity', 'budgets', 'wealth', 'invest', 'flow', 'insights', 'byaaz', 'docs'] as const;

/** How often each page was opened. */
export type TabUse = Record<string, number>;

/**
 * The pages in the dock, in the order the app lists its pages. `all` is every page but Home, in that order.
 * A page has to be opened three times more than a starter page to push it out, so one curious visit changes nothing.
 */
export function dockPages(all: readonly string[], pins: readonly string[], use: TabUse, slots = DOCK_PAGES): string[] {
  const picked = pins.filter((k, i) => all.includes(k) && pins.indexOf(k) === i).slice(-slots);
  const score = (k: string) => {
    const rank = DOCK_ORDER.indexOf(k as (typeof DOCK_ORDER)[number]);
    return (use[k] ?? 0) + (rank >= 0 && rank < slots ? 3 : 0) - (rank < 0 ? 0 : rank) * 0.01;
  };
  const rest = all.filter((k) => !picked.includes(k) && DOCK_ORDER.includes(k as (typeof DOCK_ORDER)[number])).sort((a, b) => score(b) - score(a));
  const chosen = [...picked, ...rest].slice(0, slots);
  return all.filter((k) => chosen.includes(k));
}

/** Pin or unpin a page. A fourth pin pushes out the oldest one. */
export function togglePin(pins: readonly string[], key: string, slots = DOCK_PAGES): string[] {
  if (pins.includes(key)) return pins.filter((k) => k !== key);
  return [...pins, key].slice(-slots);
}

/** One more visit to a page. Counts are halved when one passes 200, so old habits fade and new ones show. */
export function countVisit(use: TabUse, key: string): TabUse {
  const next = { ...use, [key]: (use[key] ?? 0) + 1 };
  if (next[key]! <= 200) return next;
  return Object.fromEntries(Object.entries(next).map(([k, v]) => [k, Math.floor(v / 2)]));
}
