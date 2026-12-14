// Tijori locks the moment it leaves the screen. Trips it starts itself (camera, file picker,
// opening a bill in another app) are on hold: those come back without asking.
let holdUntil = 0;

export const onHold = (): boolean => Date.now() <= holdUntil;

/** Runs something that leaves the app for a moment (a picker, the camera) without locking on return. */
export async function withoutLock<T>(fn: () => Promise<T>): Promise<T> {
  holdUntil = Date.now() + 10 * 60_000;
  try {
    return await fn();
  } finally {
    // the app comes back to 'active' just after the picker resolves
    setTimeout(() => {
      holdUntil = 0;
    }, 1500);
  }
}

// A sheet or drawer is drawn above everything, the lock screen too. So when the door shuts, they close first.
const closers = new Set<() => void>();

/** Called by the lock as the door shuts: closes every open sheet and drawer, so none stands in front of it. */
export function doorShutting(): void {
  for (const close of [...closers]) close();
}

/** Registers a sheet's close. Returns the way to take it off again. */
export function closeWhenLocked(close: () => void): () => void {
  closers.add(close);
  return () => {
    closers.delete(close);
  };
}
