import { expect, test } from '@playwright/test';
import { byId, resetTo } from './helpers';

test('E2E-16 · a statement upload reports matched, missing and differing lines', async ({ page }) => {
  await resetTo(page, 'october-enbd');
  await page.goto('/settings/statements');
  await byId(page, 'statements.upload').setInputFiles('e2e/playwright/fixtures/enbd-october-64-lines.csv');
  await expect(byId(page, 'audit.matched-pct')).toHaveText('97% matched');
  await expect(byId(page, 'audit.missing')).toHaveText('1');
  await expect(byId(page, 'audit.differs')).toHaveText('1');
  await byId(page, 'audit.issue.Annual card fee.add').click();
  await expect(byId(page, 'audit.matched-pct')).toHaveText('98% matched');
});
