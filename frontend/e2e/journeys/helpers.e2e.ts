import { expect, expectNoHorizontalOverflow, expectNoNativeDialogs, isMobileProject, test } from '../support/fixtures';

const VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1">';

test.describe('e2e helpers detect what they guard', () => {
  test('overflow helper fails on a page wider than the viewport', async ({ page }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'The overflow check only applies to the mobile profiles.');
    await page.setContent(VIEWPORT + '<div style="width: 2000px; height: 10px">wide</div>');
    await expect(expectNoHorizontalOverflow(page, testInfo, 'wide test page')).rejects.toThrow(/horizontal overflow/);
    await page.setContent(VIEWPORT + '<div style="width: 100%; height: 10px">fits</div>');
    await expectNoHorizontalOverflow(page, testInfo, 'fitting test page');
  });

  test('native dialogs are recorded and rejected by the strict check', async ({ page, nativeDialogs }) => {
    await page.setContent('<button onclick="window.__answer = confirm(\'¿Seguro?\')">Borrar</button>');
    await page.getByRole('button', { name: 'Borrar' }).click();
    await expect.poll(() => nativeDialogs.length).toBe(1);
    expect(nativeDialogs[0]).toBe('confirm: ¿Seguro?');
    expect(() => expectNoNativeDialogs(nativeDialogs)).toThrow();
    expect(() => expectNoNativeDialogs([])).not.toThrow();
    nativeDialogs.length = 0;
  });
});
