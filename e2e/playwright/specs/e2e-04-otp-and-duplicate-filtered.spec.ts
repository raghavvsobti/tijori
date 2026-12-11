import { expect, test } from '@playwright/test';
import { byId, injectSms, resetTo } from './helpers';

const CARREFOUR_SMS = 'Purchase of AED 142.30 at CARREFOUR MOE with card ending 4821. Avl bal AED 9,360.00.';

test('E2E-04 · OTP and duplicate are filtered', async ({ page }) => {
  await resetTo(page, 'baseline');
  await injectSms(page, 'ENBD', 'Your OTP for transaction of AED 95.00 is 482913. Do not share.', '2026-11-27T14:05');
  await injectSms(page, 'ENBD', CARREFOUR_SMS, '2026-11-27T13:42');
  await injectSms(page, 'ENBD', CARREFOUR_SMS, '2026-11-27T13:44');

  await expect(byId(page, 'home.pending.count')).toHaveText('1');

  await byId(page, 'tab.more').click();

  await byId(page, 'tab.settings').click();
  await byId(page, 'settings.activity-log').click();
  await expect(page.getByText('OTP skipped')).toBeVisible();
  await expect(page.getByText('Duplicate ignored')).toBeVisible();
});
