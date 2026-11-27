import { expect, test } from '@playwright/test';
import { byId, resetTo } from './helpers';

test.use({ viewport: { width: 1440, height: 900 } });

test('E2E-24 · desktop shows a sidebar and a detail panel with the original SMS', async ({ page }) => {
  await resetTo(page, 'november');
  await page.goto('/activity');
  await expect(byId(page, 'sidebar')).toBeVisible();
  await byId(page, 'activity.row.Talabat').click();
  await expect(byId(page, 'detail.sms')).toContainText('TALABAT');
});

test('E2E-24b · below 900 px the sidebar collapses into tabs', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await resetTo(page, 'november');
  await expect(byId(page, 'sidebar')).toBeHidden();
  await expect(byId(page, 'tab.activity')).toBeVisible();
});
