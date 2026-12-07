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

