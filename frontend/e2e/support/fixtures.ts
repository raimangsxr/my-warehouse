import { expect, test as base, type Page, type TestInfo } from '@playwright/test';

import { CASA, MockApi } from './mock-api';

export { CASA, TRASTERO, PASSWORD } from './mock-api';
export { expect };

/**
 * Native `confirm`, `alert` and `prompt` dialogs are dismissed, recorded and fail the test:
 * destructive actions must use the in-app confirmation dialog.
 */
export const STRICT_NATIVE_DIALOGS = true;

export type Persona = 'ana' | 'luis' | 'nuevo';

export interface SessionOptions {
  /** Selected warehouse id, or null for none. Defaults to Casa. */
  warehouse?: string | null;
  persistent?: boolean;
}

interface Fixtures {
  api: MockApi;
  nativeDialogs: string[];
  loginAs: (persona: Persona, options?: SessionOptions) => Promise<void>;
}

export const isMobileProject = (testInfo: TestInfo) => testInfo.project.name !== 'desktop';

export const test = base.extend<Fixtures>({
  api: async ({ page }, use) => {
    const api = new MockApi();
    await api.attach(page);
    await use(api);
    expect(api.unhandled, 'requests to endpoints the mock API does not know').toEqual([]);
  },

  nativeDialogs: [
    async ({ page }, use) => {
      const dialogs: string[] = [];
      page.on('dialog', async (dialog) => {
        dialogs.push(`${dialog.type()}: ${dialog.message()}`);
        if (STRICT_NATIVE_DIALOGS) await dialog.dismiss();
        else await dialog.accept();
      });
      await use(dialogs);
      if (STRICT_NATIVE_DIALOGS) expectNoNativeDialogs(dialogs);
    },
    { auto: true },
  ],

  loginAs: async ({ page, api }, use) => {
    await use(async (persona, options = {}) => {
      const user = api.users.find((entry) => entry.email.startsWith(persona))!;
      const warehouse = options.warehouse === undefined ? CASA : options.warehouse;
      await page.addInitScript(
        ({ userId, warehouseId, persistent }) => {
          if (sessionStorage.getItem('e2e-seeded')) return;
          sessionStorage.setItem('e2e-seeded', '1');
          localStorage.setItem('mw_access_token', `access-${userId}`);
          localStorage.setItem('mw_refresh_token', `refresh-${userId}`);
          if (persistent) localStorage.setItem('mw_persistent_session', '1');
          if (warehouseId) localStorage.setItem('mw_selected_warehouse_id', warehouseId);
        },
        { userId: user.id, warehouseId: warehouse, persistent: !!options.persistent },
      );
    });
  },
});

/** Fails when any native confirm/alert/prompt dialog was opened. */
export function expectNoNativeDialogs(dialogs: string[]): void {
  expect(dialogs, 'native confirm/alert/prompt dialogs').toEqual([]);
}

/** Fails when the document is wider than the viewport (mobile profiles only). */
export async function expectNoHorizontalOverflow(page: Page, testInfo: TestInfo, label = page.url()): Promise<void> {
  if (!isMobileProject(testInfo)) return;
  await page.waitForLoadState('domcontentloaded');
  const sizes = await page.evaluate(() => ({
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    viewport: window.innerWidth,
  }));
  expect(sizes.scroll, `horizontal overflow on ${label}`).toBeLessThanOrEqual(sizes.viewport);
}

/** Navigates, waits for the heading or text that proves the screen rendered, and checks overflow. */
export async function visit(page: Page, testInfo: TestInfo, url: string, ready: Parameters<Page['getByText']>[0] | RegExp): Promise<void> {
  await page.goto(url);
  await expect(page.getByText(ready).filter({ visible: true }).first()).toBeVisible();
  await expectNoHorizontalOverflow(page, testInfo, url);
}

/** Opens a navigation entry the way the current viewport exposes it: sidebar, bottom tab or «Más». */
export async function openNav(page: Page, testInfo: TestInfo, label: string | RegExp): Promise<void> {
  if (!isMobileProject(testInfo)) {
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: label }).first().click();
    return;
  }
  const tabs = page.getByRole('navigation', { name: 'Navegación inferior' });
  await expect(tabs).toBeVisible();
  const tab = tabs.getByRole('link', { name: label });
  if ((await tab.count()) > 0) {
    await tab.first().click();
    return;
  }
  await tabs.getByRole('link', { name: 'Más' }).click();
  await expect(page.getByRole('heading', { name: 'Más', level: 1 })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: label }).first().click();
}

/** Runs an account action: the sidebar account menu on desktop, «Más» on mobile. */
export async function accountAction(page: Page, testInfo: TestInfo, action: 'Perfil' | 'Cerrar sesión'): Promise<void> {
  if (!isMobileProject(testInfo)) {
    await page.getByRole('button', { name: /^Cuenta de / }).click();
    await page.getByRole('menuitem', { name: action }).click();
    return;
  }
  await page.getByRole('navigation', { name: 'Navegación inferior' }).getByRole('link', { name: 'Más' }).click();
  const main = page.getByRole('main');
  await (action === 'Perfil' ? main.getByRole('link', { name: /^Perfil/ }) : main.getByRole('button', { name: 'Cerrar sesión' })).click();
}

export async function expectToast(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.locator('mat-snack-bar-container, .mat-mdc-snack-bar-container').getByText(text).first()).toBeVisible();
}

/** Runs an item action from a card, using the inline buttons on desktop and the overflow menu on mobile. */
export async function itemAction(page: Page, testInfo: TestInfo, itemName: string, action: 'Editar' | 'Reprocesar' | 'Borrar'): Promise<void> {
  if (isMobileProject(testInfo)) {
    await page.getByRole('button', { name: `Más acciones para ${itemName}` }).click();
    await page.getByRole('menuitem', { name: new RegExp(action) }).click();
    return;
  }
  const label = action === 'Reprocesar' ? `Reprocesar tags de ${itemName}` : `${action} ${itemName}`;
  await page.getByRole('button', { name: label, exact: true }).click();
}

/** Confirms a destructive action through the in-app dialog: names the element, focuses cancel, no native dialog. */
export async function confirmDestructive(page: Page, nativeDialogs: string[], message: RegExp): Promise<void> {
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(message);
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialog.getByRole('button', { name: /Eliminar|Borrar|Enviar a la papelera|Retirar|Confirmar/ }).last().click();
  await expect(dialog).toBeHidden();
  expectNoNativeDialogs(nativeDialogs);
}

/** Opens a Material select by tapping its form field, as a person would (the floating label covers the trigger). */
export async function chooseOption(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.locator('mat-form-field').filter({ has: page.getByRole('combobox', { name: label, exact: true }) }).first().click();
  await page.getByRole('option', { name: option }).first().click();
}
