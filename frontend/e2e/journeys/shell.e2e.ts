import { CASA, expect, expectNoHorizontalOverflow, expectToast, isMobileProject, openNav, test } from '../support/fixtures';

const INVENTORY = ['Inicio', 'Cajas', 'Lotes', /Escanear/, 'Papelera', 'Actividad'];
const ADMIN = ['Conflictos', 'Miembros', 'Configuración'];

test.describe('Shell y navegación', () => {
  test('un Administrador ve inventario, historial y administración', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await page.goto('/app/home');
    await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible();
    if (isMobileProject(testInfo)) await page.getByRole('button', { name: 'Abrir menú' }).click();
    const nav = page.getByRole('navigation');
    for (const label of [...INVENTORY, ...ADMIN]) await expect(nav.getByRole('link', { name: label }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('un Contribuidor no ve la sección de administración', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('luis');
    await page.goto('/app/home');
    await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible();
    if (isMobileProject(testInfo)) await page.getByRole('button', { name: 'Abrir menú' }).click();
    const nav = page.getByRole('navigation');
    for (const label of INVENTORY) await expect(nav.getByRole('link', { name: label }).first()).toBeVisible();
    for (const label of ADMIN) await expect(nav.getByRole('link', { name: label })).toHaveCount(0);
  });

  test('las entradas de navegación abren cada sección', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await page.goto('/app/home');
    for (const [label, url, heading] of [
      ['Cajas', /\/app\/boxes$/, 'Árbol de cajas'],
      ['Lotes', /\/app\/batches$/, 'Lotes'],
      [/Escanear/, /\/app\/scan$/, 'Escáner QR'],
      ['Papelera', /\/app\/trash$/, 'Papelera'],
      ['Actividad', /\/app\/activity$/, 'Actividad'],
      ['Miembros', /\/app\/members$/, 'Miembros y roles'],
      ['Configuración', /\/app\/settings$/, 'Configuración'],
      ['Conflictos', /\/app\/conflicts$/, 'Conflictos de sync'],
      ['Inicio', /\/app\/home$/, 'Inicio'],
    ] as const) {
      await openNav(page, testInfo, label);
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      await expectNoHorizontalOverflow(page, testInfo);
    }
  });

  test('el menú de cuenta lleva a Perfil y cierra la sesión', async ({ page, api, loginAs }) => {
    await loginAs('ana');
    await page.goto('/app/home');
    await page.getByRole('button', { name: /Abrir perfil de Ana García|Cuenta/ }).click();
    await page.getByRole('menuitem', { name: 'Perfil' }).click();
    await expect(page).toHaveURL(/\/app\/profile$/);
    await page.getByRole('button', { name: /Abrir perfil de Ana García|Cuenta/ }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(api.callsTo('POST', /^\/auth\/logout$/)).toHaveLength(1);
    expect(await page.evaluate(() => [localStorage.getItem('mw_access_token'), localStorage.getItem('mw_selected_warehouse_id')])).toEqual([null, null]);
  });

  test('cerrar sesión con error de red la cierra localmente', async ({ page, api, loginAs }) => {
    await loginAs('ana');
    await page.goto('/app/home');
    await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible();
    await page.route(/\/api\/auth\/logout$/, (route) => route.abort('internetdisconnected'));
    await page.getByRole('button', { name: /Abrir perfil de Ana García|Cuenta/ }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expectToast(page, /localmente/);
    void api;
    void CASA;
  });
});
