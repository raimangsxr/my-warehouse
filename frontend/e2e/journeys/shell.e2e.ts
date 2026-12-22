import type { Page, TestInfo } from '@playwright/test';

import {
  CASA,
  TRASTERO,
  accountAction,
  detailAction,
  expect,
  expectNoHorizontalOverflow,
  expectToast,
  isMobileProject,
  openNav,
  test,
  visit,
} from '../support/fixtures';

const INVENTORY = ['Inicio', 'Cajas', 'Lotes', 'Escanear'];
const HISTORY = ['Actividad', 'Papelera'];
const ADMIN = ['Miembros', 'Conflictos', 'Configuración'];

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Navegación principal' });
const tabbar = (page: Page) => page.getByRole('navigation', { name: 'Navegación inferior' });
const syncPill = (page: Page) => page.getByRole('button', { name: /^Estado de sincronización/ });

/** The warehouse block: the sidebar on desktop, the top bar on mobile. */
const warehouseBlock = (page: Page) => page.getByRole('button', { name: /^Almacén .*Cambiar de almacén$/ }).first();

async function openMore(page: Page): Promise<void> {
  await tabbar(page).getByRole('link', { name: 'Más' }).click();
  await expect(page).toHaveURL(/\/app\/more$/);
  await expect(page.getByRole('heading', { name: 'Más', level: 1 })).toBeVisible();
}

async function expectSections(page: Page, testInfo: TestInfo, admin: boolean): Promise<void> {
  if (!isMobileProject(testInfo)) {
    const nav = sidebar(page);
    for (const heading of ['Inventario', 'Historial']) await expect(nav.getByRole('heading', { name: heading })).toBeVisible();
    await expect(nav.getByRole('heading', { name: 'Administración' })).toHaveCount(admin ? 1 : 0);
    for (const label of [...INVENTORY, ...HISTORY]) await expect(nav.getByRole('link', { name: label }).first()).toBeVisible();
    for (const label of ADMIN) await expect(nav.getByRole('link', { name: label })).toHaveCount(admin ? 1 : 0);
    return;
  }
  for (const label of [...INVENTORY, 'Más']) await expect(tabbar(page).getByRole('link', { name: label })).toBeVisible();
  await openMore(page);
  const main = page.getByRole('main');
  for (const label of HISTORY) await expect(main.getByRole('link', { name: label })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Administración' })).toHaveCount(admin ? 1 : 0);
  for (const label of ADMIN) await expect(main.getByRole('link', { name: label })).toHaveCount(admin ? 1 : 0);
}

test.describe('Shell y navegación', () => {
  test('la marca y versión del shell se muestran sin cubrir los controles del teléfono', async ({ page, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');

    const brand = page.locator(isMobileProject(testInfo) ? '.mw-topbar .mw-brand' : '.mw-sidebar .mw-brand');
    const logo = brand.locator('img.mw-brand__logo');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('src', '/icons/icon-192x192.png');
    await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(192);
    const version = brand.locator('.mw-brand__version');
    await expect(version).toBeVisible();
    await expect(version).toContainText(/^Versión \S+$/);

    if (!isMobileProject(testInfo)) return;

    const warehouse = page.locator('.mw-topbar mw-warehouse-switcher');
    const sync = page.locator('.mw-topbar mw-sync-indicator');
    await expect(warehouse).toBeVisible();
    await expect(sync).toBeVisible();
    const bounds = await page.evaluate(() => {
      const read = (selector: string) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const { left, right } = element.getBoundingClientRect();
        return { left, right };
      };
      return {
        warehouse: read('.mw-topbar mw-warehouse-switcher'),
        brand: read('.mw-topbar .mw-brand--compact'),
        sync: read('.mw-topbar mw-sync-indicator'),
      };
    });
    expect(bounds.warehouse).not.toBeNull();
    expect(bounds.brand).not.toBeNull();
    expect(bounds.sync).not.toBeNull();
    if (!bounds.warehouse || !bounds.brand || !bounds.sync) throw new Error('Falta un control del toolbar móvil.');
    expect(bounds.warehouse.right).toBeLessThanOrEqual(bounds.brand.left);
    expect(bounds.brand.right).toBeLessThanOrEqual(bounds.sync.left);
  });

  test('un Administrador ve inventario, historial y administración, con la entrada activa marcada', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await visit(page, testInfo, '/app/boxes', /3 artículos · 1 subcaja · GAR1/);
    const active = isMobileProject(testInfo) ? tabbar(page) : sidebar(page);
    await expect(active.getByRole('link', { name: 'Cajas' })).toHaveAttribute('aria-current', 'page');
    await expect(active.getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current', 'page');
    await expectSections(page, testInfo, true);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('un Contribuidor no ve la sección de administración', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('luis');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await expectSections(page, testInfo, false);
  });

  test('las entradas de navegación abren cada sección', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await page.goto('/app/home');
    for (const [label, url, heading] of [
      ['Cajas', /\/app\/boxes$/, 'Cajas'],
      ['Lotes', /\/app\/batches$/, 'Lotes'],
      ['Escanear', /\/app\/scan$/, 'Escanear'],
      ['Papelera', /\/app\/trash$/, 'Papelera'],
      ['Actividad', /\/app\/activity$/, 'Actividad'],
      ['Miembros', /\/app\/members$/, 'Miembros'],
      ['Configuración', /\/app\/settings$/, 'Configuración'],
      ['Conflictos', /\/app\/conflicts$/, 'Conflictos'],
      ['Inicio', /\/app\/home$/, 'Inicio'],
    ] as const) {
      await openNav(page, testInfo, label);
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      await expectNoHorizontalOverflow(page, testInfo);
    }
  });

  test('la cuenta lleva a Perfil y cierra la sesión', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await accountAction(page, testInfo, 'Perfil');
    await expect(page).toHaveURL(/\/app\/profile$/);
    await accountAction(page, testInfo, 'Cerrar sesión');
    await expect(page).toHaveURL(/\/login$/);
    expect(api.callsTo('POST', /^\/auth\/logout$/)).toHaveLength(1);
    expect(await page.evaluate(() => [localStorage.getItem('mw_access_token'), localStorage.getItem('mw_selected_warehouse_id')])).toEqual([null, null]);
  });

  test('cerrar sesión con error de red la cierra localmente', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.route(/\/api\/auth\/logout$/, (route) => route.abort('internetdisconnected'));
    await accountAction(page, testInfo, 'Cerrar sesión');
    await expect(page).toHaveURL(/\/login$/);
    await expectToast(page, /localmente/);
  });

  for (const [url, ready] of [['/app/profile', 'Aplicación'], ['/app/warehouses', 'Crear almacén']] as const) {
    test(`un Administrador conserva nombre, rol y Administración al abrir ${url} directamente`, async ({ page, api, loginAs }, testInfo) => {
      void api;
      await loginAs('ana');
      await visit(page, testInfo, url, ready);
      await expect(warehouseBlock(page)).toContainText('Casa');
      await expect(warehouseBlock(page)).toContainText('Administrador');
      await expect(page.getByText(CASA)).toHaveCount(0);
      if (isMobileProject(testInfo)) {
        await openMore(page);
        await expect(page.getByRole('main').getByRole('link', { name: 'Miembros' })).toBeVisible();
      } else {
        await expect(sidebar(page).getByRole('link', { name: 'Miembros' })).toBeVisible();
      }
    });
  }

  test('sin almacén activo solo se ofrece elegirlo o crearlo, el perfil y cerrar sesión', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('nuevo', { warehouse: null });
    await visit(page, testInfo, '/app/warehouses', 'Crear almacén');
    await expect(page.getByRole('link', { name: 'Elegir o crear almacén' })).toBeVisible();
    await expect(syncPill(page)).toHaveCount(0);
    if (isMobileProject(testInfo)) {
      await expect(tabbar(page)).toHaveCount(0);
    } else {
      await expect(sidebar(page).getByRole('link')).toHaveCount(1);
      await expect(sidebar(page).getByRole('link', { name: 'Almacenes' })).toBeVisible();
    }
    await page.getByRole('button', { name: /^Cuenta de / }).click();
    await expect(page.getByRole('menuitem', { name: 'Perfil' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Cerrar sesión' })).toBeVisible();
  });

  test('cambiar de almacén desde la navegación actualiza el rol y vuelve a Inicio', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await visit(page, testInfo, '/app/activity', 'Actividad');
    await warehouseBlock(page).click();
    if (isMobileProject(testInfo)) {
      const sheet = page.getByRole('dialog', { name: 'Cambiar de almacén' });
      await expect(sheet.getByRole('button', { name: /Casa/ })).toHaveAttribute('aria-current', 'true');
      await expect(sheet.getByRole('button', { name: /Trastero/ })).toContainText('Contribuidor');
      await expectNoHorizontalOverflow(page, testInfo, 'switcher sheet');
      await sheet.getByRole('button', { name: /Trastero/ }).click();
    } else {
      await expect(page.getByRole('menuitem', { name: 'Trastero · Contribuidor' })).toBeVisible();
      await page.getByRole('menuitem', { name: 'Trastero · Contribuidor' }).click();
    }
    await expect(page).toHaveURL(/\/app\/home$/);
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe(TRASTERO);
    await expect(warehouseBlock(page)).toContainText('Trastero');
    await expect(warehouseBlock(page)).toContainText('Contribuidor');
    await expectSections(page, testInfo, false);
  });

  test('Más reúne almacén, historial, administración y cuenta; Escanear abre el escáner', async ({ page, api, loginAs }, testInfo) => {
    void api;
    test.skip(!isMobileProject(testInfo), 'La barra inferior y Más solo existen en móvil.');
    await loginAs('ana');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await openMore(page);
    const main = page.getByRole('main');
    await expect(main.getByRole('button', { name: /^Almacén Casa, Administrador/ })).toBeVisible();
    for (const label of [...HISTORY, ...ADMIN]) await expect(main.getByRole('link', { name: label })).toBeVisible();
    await expect(main.getByRole('link', { name: /^Perfil/ })).toBeVisible();
    await expect(main.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await expect(tabbar(page).getByRole('link', { name: 'Más' })).toHaveAttribute('aria-current', 'page');
    await expectNoHorizontalOverflow(page, testInfo, '/app/more');
    await tabbar(page).getByRole('link', { name: 'Escanear' }).click();
    await expect(page).toHaveURL(/\/app\/scan$/);
    await expect(page.getByRole('heading', { name: 'Escanear', level: 1 })).toBeVisible();
  });

  test('en escritorio /app/more vuelve a Inicio', async ({ page, api, loginAs }, testInfo) => {
    void api;
    test.skip(isMobileProject(testInfo), 'Solo escritorio.');
    await loginAs('ana');
    await page.goto('/app/more');
    await expect(page).toHaveURL(/\/app\/home$/);
  });
});

test.describe('Búsqueda global', () => {
  test.beforeEach(async ({ loginAs }, testInfo) => {
    test.skip(isMobileProject(testInfo), 'La búsqueda global de la barra superior es de escritorio.');
    await loginAs('ana');
  });

  test('⌘K y Ctrl+K enfocan la búsqueda, salvo desde otro campo', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    const global = page.getByRole('searchbox', { name: 'Buscar en el inventario' });
    await page.keyboard.press('Control+k');
    await expect(global).toBeFocused();
    await page.getByRole('heading', { name: 'Inicio', level: 1 }).click();
    await page.keyboard.press('Meta+k');
    await expect(global).toBeFocused();
    const local = page.getByRole('searchbox', { name: 'Buscar artículo' });
    await local.click();
    await page.keyboard.press('Control+k');
    await expect(local).toBeFocused();
  });

  test('buscar desde Actividad lleva a Inicio con el término aplicado', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/activity', 'Actividad');
    const global = page.getByRole('searchbox', { name: 'Buscar en el inventario' });
    await global.fill('taladradora');
    await global.press('Enter');
    await expect(page).toHaveURL(/\/app\/home\?q=taladradora$/);
    await expect(page.getByRole('searchbox', { name: 'Buscar artículo' })).toHaveValue('taladradora');
    await expect(page.locator('.home__summary')).toContainText('1 artículo ');
    await expect(page.getByRole('main').getByText('Taladro percutor', { exact: true })).toBeVisible();
    expect(api.callsTo('GET', /\/items$/).some((call) => call.query.get('q') === 'taladradora')).toBe(true);
  });
});

test.describe('Indicador de sincronización', () => {
  const stockRoute = /\/api\/warehouses\/[^/]+\/items\/[^/]+\/stock\/set$/;

  async function queueOfflineStock(page: Page, context: import('@playwright/test').BrowserContext, testInfo: TestInfo): Promise<void> {
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    await expect(syncPill(page)).toHaveAccessibleName('Estado de sincronización: Al día');
    await context.setOffline(true);
    await expect(syncPill(page)).toHaveAccessibleName('Estado de sincronización: Sin conexión');
    await page.route(stockRoute, (route) => route.abort('internetdisconnected'));
    const control = page.locator('app-item-row, app-item-card').filter({ hasText: 'Juego de destornilladores' }).locator('mw-direct-quantity');
    await control.getByRole('button', { name: 'Stock: 4, editar' }).click();
    const dialog = page.getByRole('dialog', { name: 'Editar stock de Juego de destornilladores' });
    await dialog.getByRole('spinbutton', { name: 'Stock' }).fill('5');
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    await expectToast(page, 'Sin conexión: cambio de stock en cola para sincronizar');
    // Navigation keeps working while offline.
    await openNav(page, testInfo, 'Cajas');
    await expect(page).toHaveURL(/\/app\/boxes$/);
    await page.unroute(stockRoute);
    await context.setOffline(false);
    await expect(syncPill(page)).toHaveAccessibleName('Estado de sincronización: 1 pendiente');
  }

  for (const persona of ['luis', 'ana'] as const) {
    test(`${persona === 'luis' ? 'un Contribuidor' : 'un Administrador'} sincroniza los pendientes desde el indicador`, async ({ page, api, loginAs, context }, testInfo) => {
      await loginAs(persona);
      await queueOfflineStock(page, context, testInfo);
      await syncPill(page).click();
      await expect(page.getByText('Tienes 1 cambio pendiente de enviar.')).toBeVisible();
      await expect(page.getByRole('menu').getByRole('link', { name: 'Conflictos' })).toHaveCount(persona === 'ana' ? 1 : 0);
      await page.getByRole('button', { name: 'Sincronizar ahora' }).click();
      await expectToast(page, 'Sincronización completada.');
      await expect(syncPill(page)).toHaveAccessibleName('Estado de sincronización: Al día');
      expect(api.pushed).toHaveLength(1);
      expect(api.pushed[0]).toMatchObject({ type: 'stock.set', entity_id: 'item-destornilladores', payload: { target_stock: 5, expected_stock: 4 } });
      expect(api.callsTo('GET', /^\/sync\/pull$/)).toHaveLength(persona === 'ana' ? 1 : 0);
      await expectNoHorizontalOverflow(page, testInfo, 'sync popover');
    });
  }
});

test.describe('Contadores de navegación', () => {
  test('Lotes y Papelera muestran su número y la Papelera se actualiza al borrar y restaurar', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    const trashCount = () =>
      api.items.filter((item) => item.warehouse_id === CASA && item.deleted_at).length +
      api.boxes.filter((box) => box.warehouse_id === CASA && box.deleted_at).length;
    const openBatches = api.batches.filter((batch) => batch.warehouse_id === CASA && batch.status !== 'committed').length;
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');

    const batchesLink = isMobileProject(testInfo) ? tabbar(page).getByRole('link', { name: /^Lotes/ }) : sidebar(page).getByRole('link', { name: /^Lotes/ });
    await expect(batchesLink).toHaveAccessibleName(new RegExp(`^Lotes\\W+${openBatches} lotes abiertos$`));

    const trashLink = async () => {
      if (isMobileProject(testInfo)) {
        await openMore(page);
        return page.getByRole('main').getByRole('link', { name: /^Papelera/ });
      }
      return sidebar(page).getByRole('link', { name: /^Papelera/ });
    };
    const before = trashCount();
    await expect(await trashLink()).toContainText(String(before));

    if (isMobileProject(testInfo)) await tabbar(page).getByRole('link', { name: 'Inicio' }).click();
    await detailAction(page, testInfo, 'Juego de destornilladores', 'Papelera');
    await expectToast(page, 'Juego de destornilladores enviado a la papelera.');
    expect(trashCount()).toBe(before + 1);
    await expect(await trashLink()).toContainText(String(before + 1));

    await openNav(page, testInfo, 'Papelera');
    await page.getByRole('button', { name: 'Restaurar Juego de destornilladores' }).click();
    await expectToast(page, 'Artículo restaurado.');
    await expect(await trashLink()).toContainText(String(before));
  });
});
