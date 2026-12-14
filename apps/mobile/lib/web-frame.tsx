import type { ReactNode } from 'react';

/** The phone app needs no frame: it already fills a phone. The web version is in web-frame.web.tsx. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** True on a wide browser window, where the web app shows its side menu. Never on a phone. */
export const useWide = (): boolean => false;
/** True where the web sign-in page has room for two halves. Never on a phone. */
export const useSplit = (): boolean => false;
