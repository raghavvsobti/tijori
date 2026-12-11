import { expect, test } from '@playwright/test';
import { byId, injectSms, resetTo } from './helpers';

test('E2E-05 · tracking off, then catch up', async ({ page }) => {
  await resetTo(page, 'baseline');
  await byId(page, 'tab.more').click();
  await byId(page, 'tab.settings').click();
  await byId(page, 'settings.tracking').click();

  await injectSms(page, 'ENBD', 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.', '2026-11-27T14:05');
  await injectSms(page, 'ENBD', 'Purchase of AED 142.30 at CARREFOUR MOE with card ending 4821. Avl bal AED 9,360.00.', '2026-11-27T15:00');
  await expect(byId(page, 'home.pending')).not.toBeVisible();

  await byId(page, 'tab.more').click();

  await byId(page, 'tab.settings').click();
  await byId(page, 'settings.tracking').click();
  await expect(byId(page, 'catchup.count')).toHaveText('2');
  await byId(page, 'catchup.review').click();
  await expect(byId(page, 'prompt.position')).toHaveText('1 of 2');
});
