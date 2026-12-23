export interface TryAgainOptions {
  /** How many times to try before giving up. */
  tries?: number;
  /** One try is given up after this long. Some native loaders never answer when they fail. */
  waitMs?: number;
  /** The rest between two tries. */
  restMs?: number;
}

/** Runs `load` until it gives something. A null, an error and no answer at all each count as a failed try. Null when every try failed. */
export async function tryAgain<T>(load: () => Promise<T | null>, { tries = 4, waitMs = 2500, restMs = 300 }: TryAgainOptions = {}): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const got = await Promise.race([load(), new Promise<null>((done) => (timer = setTimeout(() => done(null), waitMs)))]);
      if (got !== null) return got;
    } catch {
      // counts as a failed try
    } finally {
      clearTimeout(timer);
    }
    if (i < tries - 1) await new Promise((done) => setTimeout(done, restMs));
  }
  return null;
}
