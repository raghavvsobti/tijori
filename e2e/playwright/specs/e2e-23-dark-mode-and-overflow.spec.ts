import { test } from '@playwright/test';
import { byId, expectNoTextOverflow, resetTo } from './helpers';

const SCREENS = ['/', '/activity', '/wealth', '/insights', '/settings', '/insights/calendar', '/wealth/bills', '/wealth/stocks', '/wealth/tax'];

test('E2E-23 · every main screen renders in both themes with no text overflowing its box', async ({ page }) => {
  await resetTo(page, 'november');
  for (const path of SCREENS) {
    await page.goto(path);
    await expectNoTextOverflow(page);
  }
  await page.goto('/settings');
  await byId(page, 'settings.appearance.Dark').click();
  for (const path of SCREENS) {
    await page.goto(path);
    await expectNoTextOverflow(page);
  }
});
