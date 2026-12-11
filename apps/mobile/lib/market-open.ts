/** A small signal so a widget tap (the "markets" route) can open the markets drawer on the tabs. */
type Listener = () => void;
const listeners = new Set<Listener>();
let pending = false;

export function requestMarkets(): void {
  if (listeners.size === 0) pending = true;
  listeners.forEach((l) => l());
}

export function onMarketsRequest(l: Listener): () => void {
  listeners.add(l);
  if (pending) {
    pending = false;
    l();
  }
  return () => listeners.delete(l);
}
