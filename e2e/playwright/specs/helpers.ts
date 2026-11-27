import { expect, type Page } from '@playwright/test';

/** Same test hooks as Maestro: the web build exposes them on the tijori-test:// route. */
export async function resetTo(page: Page, seed: string): Promise<void> {
  await page.goto(`/__test/reset?seed=${seed}`);
  await expect(page.getByTestId('home.screen')).toBeVisible();
}

export const byId = (page: Page, id: string) => page.getByTestId(id);

/** Same test hook as Maestro's inject-sms subflow: sends a message through the real capture
 *  pipeline (parse, dedupe, rules, balance check) without touching a real SMS inbox. Calls the
 *  hook in-page rather than `page.goto`-ing `/__test/inject-sms`: a `goto` is a full web
 *  navigation, which would reload the document and lose whatever `resetTo` just seeded — there's
 *  no running-app process for it to land in the way a native deep link has. */
export async function injectSms(page: Page, sender: string, body: string, at: string): Promise<void> {
  await page.waitForFunction(() => Boolean(window.__TIJORI_TEST__));
  await page.evaluate(
    ([sender, body, at]) => window.__TIJORI_TEST__!.injectSms(sender, body, at),
    [sender, body, at],
  );
}

declare global {
  interface Window {
    __TIJORI_TEST__?: { injectSms: (sender: string, body: string, at: string) => void };
  }
}

/** Fails when any visible text node is wider than its box (the overflow bug class we fixed in design). */
export async function expectNoTextOverflow(page: Page): Promise<void> {
  const overflowing = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => {
        const cs = getComputedStyle(el);
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue?.trim());
        return hasText && cs.overflow === 'visible' && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
      })
      .map((el) => el.innerText.slice(0, 40)),
  );
  expect(overflowing, `text overflowing its box: ${overflowing.join(' | ')}`).toEqual([]);
}
