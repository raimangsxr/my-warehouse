import { expect, test as base, type Locator, type Page, type TestInfo } from '@playwright/test';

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

/** Runs an item action from the «Más acciones» menu of an inventory card or list row. */
export async function itemAction(page: Page, testInfo: TestInfo, itemName: string, action: 'Editar' | 'Reprocesar' | 'Papelera'): Promise<void> {
  void testInfo;
  await page.getByRole('button', { name: `Más acciones para ${itemName}` }).click();
  await page.getByRole('menuitem', { name: action === 'Reprocesar' ? /Reprocesar/ : action }).click();
}

/** Opens an item from Home: the side panel on desktop, the detail screen on phones. Returns the detail. */
export async function openItem(page: Page, testInfo: TestInfo, itemName: string) {
  await page.getByRole('button', { name: `Abrir ${itemName}`, exact: true }).first().click();
  const detail = page.locator('app-item-detail-panel');
  await expect(detail.getByRole('heading', { name: itemName })).toBeVisible();
  if (isMobileProject(testInfo)) await expect(page).toHaveURL(/\/app\/items\/[^/]+\/view$/);
  return detail;
}

/** Runs an action from the item detail (side panel or detail screen). */
export async function detailAction(page: Page, testInfo: TestInfo, itemName: string, action: 'Editar' | 'Mover' | 'Papelera' | 'Reprocesar etiquetas'): Promise<void> {
  const detail = await openItem(page, testInfo, itemName);
  await (action === 'Editar' ? detail.getByRole('link', { name: 'Editar' }) : detail.getByRole('button', { name: action })).click();
}

/** Picks a destination in the «Mover» box picker. */
export async function pickBox(page: Page, box: string | RegExp): Promise<void> {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('radio', { name: box }).check();
  await dialog.getByRole('button', { name: 'Mover aquí' }).click();
  await expect(dialog).toBeHidden();
}

/**
 * Touch gesture with pointer events, as a finger produces them: down, moves, up and, unless the
 * browser would not send one, the click that follows. Coordinates are relative to the element centre.
 */
export async function touchGesture(
  locator: Locator,
  path: Array<[number, number]>,
  options: { holdMs?: number; click?: boolean } = {},
): Promise<void> {
  // Resolve the element once: a gesture can change its accessible name (for example a long press).
  const target = (await locator.elementHandle())!;
  const box = (await target.boundingBox())!;
  const x0 = box.x + box.width / 2;
  const y0 = box.y + box.height / 2;
  const init = (dx: number, dy: number) => ({ pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x0 + dx, clientY: y0 + dy, bubbles: true, cancelable: true });
  await target.dispatchEvent('pointerdown', init(0, 0));
  if (options.holdMs) await locator.page().waitForTimeout(options.holdMs);
  for (const [dx, dy] of path) await target.dispatchEvent('pointermove', init(dx, dy));
  const [lastX, lastY] = path.at(-1) ?? [0, 0];
  await target.dispatchEvent('pointerup', init(lastX, lastY));
  if (options.click !== false) await target.dispatchEvent('click', init(lastX, lastY));
  await target.dispose();
}

/** Pulls the page down with touch events starting at the element (pull-to-refresh). */
export async function touchPull(locator: Locator, distance: number): Promise<void> {
  await locator.evaluate((element, pull) => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + 10;
    const touch = (dy: number) => new Touch({ identifier: 3, target: element, clientX: x, clientY: y + dy });
    const fire = (type: string, dy: number) => {
      const t = touch(dy);
      element.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true }));
    };
    fire('touchstart', 0);
    for (let step = 1; step <= 5; step += 1) fire('touchmove', (pull * step) / 5);
    fire('touchend', pull);
  }, distance);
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
