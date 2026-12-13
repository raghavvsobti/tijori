import type { ReactNode } from 'react';

/** The phone app needs no frame: it already fills a phone. The web version is in web-frame.web.tsx. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
