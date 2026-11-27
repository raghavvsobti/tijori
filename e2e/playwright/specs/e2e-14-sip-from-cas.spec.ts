import { expect, test } from '@playwright/test';
import { byId, resetTo } from './helpers';

test('E2E-14 · importing a CAS fills every SIP with units and values them at the latest NAV', async ({ page }) => {
  await resetTo(page, 'baseline');
  await page.goto('/wealth/sips');
  await byId(page, 'sip.add').click();
  await byId(page, 'sip.import-cas').setInputFiles('e2e/playwright/fixtures/sample-cas.pdf');
  await byId(page, 'sip.cas-password').fill('ABCDE1234F');
  await byId(page, 'sip.import').click();
  await expect(byId(page, 'sip.fund-row')).toHaveCount(3);
  await expect(byId(page, 'sip.current-value')).toHaveText('Rs 5,96,750');
});
