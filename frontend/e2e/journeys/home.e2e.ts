import { CASA, chooseOption, confirmDestructive, expect, expectNoHorizontalOverflow, expectToast, isMobileProject, itemAction, test, visit } from '../support/fixtures';

const results = (page: import('@playwright/test').Page) => page.getByRole('main');

test.describe('Inicio', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('buscar filtra por nombre, descripción, tags, alias y ubicación', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await expect(page.getByText('4 artículos')).toBeVisible();
    for (const [term, expected] of [['taladradora', 'Taladro percutor'], ['antiadherente', 'Sartén 28 cm'], ['balda', 'Taladro percutor']]) {
      await page.getByRole('textbox', { name: 'Buscar artículo' }).fill(term);
      await expect(page.getByText('1 artículos')).toBeVisible();
      await expect(results(page).getByText(expected, { exact: true })).toBeVisible();
    }
  });

  test('filtros rápidos de favoritos y stock cero', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('button', { name: 'Solo favoritos' }).click();
    await expect(page.getByText('1 artículos')).toBeVisible();
    await expect(results(page).getByText('Taladro percutor', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Solo favoritos' }).click();
    await page.getByRole('button', { name: 'Stock = 0' }).click();
    await expect(page.getByText('1 artículos')).toBeVisible();
    await expect(results(page).getByText('Alargador 5 m', { exact: true })).toBeVisible();
  });

  test('la nube de tags filtra por un tag y se puede quitar', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('listitem', { name: /Filtrar por tag cocina/ }).click();
    await expect(page.getByText('1 artículos')).toBeVisible();
    await page.getByRole('button', { name: 'Quitar tag' }).click();
    await expect(page.getByText('4 artículos')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('ajustar stock y marcar favorito', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    await page.getByRole('button', { name: 'Incrementar stock de Juego de destornilladores' }).click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(5);
    await page.getByRole('button', { name: 'Reducir stock de Juego de destornilladores' }).click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(4);
    await page.getByRole('button', { name: 'Favorito Juego de destornilladores' }).click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.is_favorite).toBe(true);
  });

  test('editar abre el formulario y reprocesar tags actualiza la nube', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Alargador 5 m');
    await itemAction(page, testInfo, 'Alargador 5 m', 'Reprocesar');
    await expectToast(page, 'Tags reprocesados');
    await expect(page.getByRole('listitem', { name: /Filtrar por tag revisado/ })).toBeVisible();
    await itemAction(page, testInfo, 'Alargador 5 m', 'Editar');
    await expect(page).toHaveURL(/\/app\/items\/item-alargador$/);
    void api;
  });

  test('borrar un artículo lo envía a la papelera tras confirmar', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Alargador 5 m');
    await itemAction(page, testInfo, 'Alargador 5 m', 'Borrar');
    await confirmDestructive(page, nativeDialogs, /papelera/i);
    await expectToast(page, 'Artículo enviado a papelera');
    await expect(results(page).getByText('Alargador 5 m', { exact: true })).toHaveCount(0);
    expect(api.items.find((item) => item.id === 'item-alargador')!.deleted_at).not.toBeNull();
  });

  test('acciones por lote: seleccionar, mover, favoritos y borrar', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('button', { name: /Acciones por lote/ }).click();
    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await page.getByRole('checkbox', { name: 'Seleccionar Juego de destornilladores' }).check();
    await expect(page.getByText('Seleccionados: 2')).toBeVisible();
    await chooseOption(page, 'Mover seleccionados a caja', /Cocina/);
    await page.getByRole('button', { name: 'Mover', exact: true }).click();
    await expectToast(page, 'Lote movido correctamente');
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.box_id).toBe('box-cocina');
    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await page.getByRole('button', { name: 'Marcar favorito' }).click();
    await expectToast(page, 'Favoritos del lote actualizados');
    expect(api.items.find((item) => item.id === 'item-alargador')!.is_favorite).toBe(true);
    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await page.getByRole('button', { name: 'Borrar', exact: true }).click();
    await confirmDestructive(page, nativeDialogs, /seleccionados/i);
    await expectToast(page, 'Lote enviado a papelera');
    expect(api.items.find((item) => item.id === 'item-alargador')!.deleted_at).not.toBeNull();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('cerrar el panel de lote limpia la selección', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('button', { name: /Acciones por lote/ }).click();
    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await expect(page.getByText('Seleccionados: 1')).toBeVisible();
    await page.getByRole('button', { name: /Acciones por lote/ }).click();
    await expect(page.getByText('Seleccionados: 0')).toBeVisible();
  });

  test('alternar entre tarjetas y lista recuerda la preferencia', async ({ page, api }, testInfo) => {
    test.skip(isMobileProject(testInfo), 'Mobile forces the card view (≤700 px); the toggle is desktop-only.');
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('radio', { name: 'Lista' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('table')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('home_view_mode'))).toBe('list');
  });

  test('la vista previa de la foto muestra el detalle y se cierra con Esc', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Sartén 28 cm');
    await page.getByRole('button', { name: 'Foto de Sartén 28 cm' }).click();
    const preview = page.getByLabel('Detalle de Sartén 28 cm').first();
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('Antiadherente');
    await expect(preview).toContainText('Cocina');
    await expectNoHorizontalOverflow(page, testInfo);
    await page.keyboard.press('Escape');
    await page.mouse.move(1, 1);
    await expect(page.getByLabel('Detalle de Sartén 28 cm')).toHaveCount(0);
  });

  test('sin conexión el stock se encola y se envía después', async ({ page, api, context }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    await context.setOffline(true);
    const stockRoute = /\/api\/warehouses\/[^/]+\/items\/[^/]+\/stock\/adjust$/;
    await page.route(stockRoute, (route) => route.abort('internetdisconnected'));
    await page.getByRole('button', { name: 'Incrementar stock de Juego de destornilladores' }).click();
    await expectToast(page, 'Sin conexión: ajuste de stock en cola para sincronizar');
    await expect(page.getByRole('button', { name: 'Enviar comandos pendientes' })).toContainText('(1)');
    await page.unroute(stockRoute);
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Enviar comandos pendientes' }).click();
    await expectToast(page, /Envío completado\. Aplicados: 1/);
    expect(api.pushed).toHaveLength(1);
    expect(api.pushed[0]).toMatchObject({ type: 'stock.adjust', entity_id: 'item-destornilladores', payload: { delta: 1 } });
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(5);
  });

  test('«Nuevo elemento» abre el alta', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('button', { name: 'Nuevo elemento' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new/);
    void CASA;
  });

  test('sin resultados muestra el estado vacío', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('textbox', { name: 'Buscar artículo' }).fill('inexistente-xyz');
    await expect(page.getByText(/No hay artículos|Sin resultados|No se encontraron/i).first()).toBeVisible();
  });
});
