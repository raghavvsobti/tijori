/** Should a horizontal drag take over from vertical scrolling? Only a clearly sideways move. */
export const isSideways = (dx: number, dy: number): boolean => Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 2;

/** Tab index after a swipe ends: left goes to the next tab, right to the previous. A short or slow
 *  drag stays put; there is nothing before the first tab or after the last. */
export function swipeTarget(index: number, count: number, dx: number, vx: number): number {
  const far = Math.abs(dx) > 70 || (Math.abs(dx) > 30 && Math.abs(vx) > 0.4);
  if (!far) return index;
  const next = dx < 0 ? index + 1 : index - 1;
  return Math.max(0, Math.min(count - 1, next));
}

/** Set while a finger is on a sideways scroller of its own (Home's currency cards), so the tab
 *  swipe leaves that drag alone. */
export const swipeGuard = { inside: false };
