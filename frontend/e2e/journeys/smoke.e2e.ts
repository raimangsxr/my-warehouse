import { expectNoHorizontalOverflow, test, expect } from '../support/fixtures';

test('the app boots on the login screen', async ({ page, api }, testInfo) => {
  void api;
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: /entrar|iniciar/i })).toBeVisible();
  await expectNoHorizontalOverflow(page, testInfo);
});
