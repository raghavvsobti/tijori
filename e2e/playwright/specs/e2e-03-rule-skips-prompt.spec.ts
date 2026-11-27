import { expect, test } from '@playwright/test';
import { byId, injectSms, resetTo } from './helpers';

const ENOC_SMS = 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.';

test('E2E-03 · always-use rule skips the prompt', async ({ page }) => {
  await resetTo(page, 'baseline');
  await injectSms(page, 'ENBD', ENOC_SMS, '2026-11-27T14:05');

  await byId(page, 'home.pending').click();
  await byId(page, 'prompt.always-use').click();
  await byId(page, 'prompt.save').click();
  await byId(page, 'prompt.done').click();

  await injectSms(page, 'ENBD', ENOC_SMS, '2026-11-28T09:00');
  await expect(byId(page, 'home.pending')).not.toBeVisible();

  await byId(page, 'tab.activity').click();
  await expect(byId(page, 'activity.row.ENOC 1042')).toHaveCount(3); // seed + confirmed + rule-auto-saved
});
