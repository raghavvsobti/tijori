import { useEffect, useRef, useState } from 'react';

/** How many letters to show next. A big backlog is typed faster, so the screen never falls far behind the model. */
export function nextShown(shown: number, total: number): number {
  if (shown >= total) return total;
  const left = total - shown;
  return Math.min(total, shown + Math.max(1, Math.ceil(left / 14)));
}

/**
 * Shows `text` as if it is being typed. `text` may keep growing while a reply streams in.
 * With `on` false, or once `done` is true and everything is shown, the whole text is returned.
 */
export function useTypewriter(text: string, on: boolean): { shown: string; typing: boolean } {
  const [count, setCount] = useState(on ? 0 : text.length);
  const target = useRef(text.length);
  target.current = text.length;
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const tick = () => {
      setCount((c) => nextShown(Math.min(c, target.current), target.current));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on]);
  if (!on) return { shown: text, typing: false };
  const n = Math.min(count, text.length);
  return { shown: text.slice(0, n), typing: n < text.length };
}
