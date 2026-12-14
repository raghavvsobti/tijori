import { useEffect, useRef } from 'react';
import { closeWhenLocked } from './lock-hold';

/** While `open`, closes this sheet or drawer the moment the app locks, so it never stands in front of the lock screen. */
export function useCloseOnLock(open: boolean, close: () => void): void {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => (open ? closeWhenLocked(() => ref.current()) : undefined), [open]);
}
