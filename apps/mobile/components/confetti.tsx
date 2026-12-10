import { useEffect } from 'react';

/** Web and tests: no confetti, it just finishes. confetti.native.tsx draws it on the phone. */
export function Confetti({ onDone }: { burst: number; onDone: () => void; colors?: string[] }) {
  useEffect(() => {
    const id = setTimeout(onDone, 4600);
    return () => clearTimeout(id);
  }, [onDone]);
  return null;
}
