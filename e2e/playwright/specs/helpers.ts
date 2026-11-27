import { expect, type Page } from '@playwright/test';

/** Same test hooks as Maestro: the web build exposes them on the tijori-test:// route. */
export async function resetTo(page: Page, seed: string): Promise<void> {
  await page.goto(`/__test/reset?seed=${seed}`);
  await expect(page.getByTestId('home.screen')).toBeVisible();
}

export const byId = (page: Page, id: string) => page.getByTestId(id);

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
