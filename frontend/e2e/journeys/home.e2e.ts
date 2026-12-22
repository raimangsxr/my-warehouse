import {
  detailAction,
  expect,
  expectNoHorizontalOverflow,
  expectToast,
  isMobileProject,
  openItem,
  pickBox,
  test,
  touchGesture,
  touchPull,
  visit,
} from '../support/fixtures';

const results = (page: import('@playwright/test').Page) => page.getByRole('main');
const summary = (page: import('@playwright/test').Page) => page.locator('.home__summary');

async function setVisibleStock(page: import('@playwright/test').Page, itemName: string, expected: number, target: number): Promise<void> {
  const control = page.locator('app-item-row, app-item-card, tbody tr')
    .filter({ hasText: itemName })
    .locator('mw-direct-quantity')
    .first();
  await control.getByRole('button', { name: `Stock: ${expected}, editar` }).click();
  const dialog = page.getByRole('dialog', { name: `Editar stock de ${itemName}` });
  await dialog.getByRole('spinbutton', { name: 'Stock' }).fill(String(target));
  await dialog.getByRole('button', { name: 'Confirmar' }).click();
}

test.describe('Inicio', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('buscar filtra por nombre, descripción, tags y alias, sin ubicación propia', async ({ page, api }, testInfo) => {
    api.items.find((item) => item.id === 'item-taladro')!.highlight_note = 'Caja azul';
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await expect(summary(page)).toContainText('4 artículos');
    await expect(summary(page)).toContainText('7 unidades');
    await expect(summary(page)).toContainText('3 cajas');
    for (const [term, expected] of [['taladradora', 'Taladro percutor'], ['antiadherente', 'Sartén 28 cm']]) {
      await page.getByRole('searchbox', { name: 'Buscar artículo' }).fill(term);
      await expect(summary(page)).toContainText('1 artículo ');
      await expect(results(page).getByText(expected, { exact: true }).first()).toBeVisible();
    }
    await page.getByRole('searchbox', { name: 'Buscar artículo' }).fill('balda');
    await expect(summary(page)).toContainText('0 artículos');
    await expect(page.getByText('No hay artículos para los filtros seleccionados')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Buscar artículo' }).fill('caja azul');
    await expect(summary(page)).toContainText('1 artículo ');
    await expect(results(page).getByText('Taladro percutor', { exact: true }).first()).toBeVisible();
  });

  test('filtros rápidos: Todos, Favoritos, Sin stock y Con foto', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    const filters = page.getByRole('group', { name: 'Filtros rápidos' });
    await expect(filters.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
    await filters.getByRole('button', { name: 'Favoritos' }).click();
    await expect(summary(page)).toContainText('1 artículo ');
    await expect(results(page).getByText('Taladro percutor', { exact: true }).first()).toBeVisible();
    await filters.getByRole('button', { name: 'Favoritos' }).click();
    await filters.getByRole('button', { name: 'Sin stock' }).click();
    await expect(summary(page)).toContainText('1 artículo ');
    await expect(results(page).getByText('Alargador 5 m', { exact: true }).first()).toBeVisible();
    await filters.getByRole('button', { name: 'Todos' }).click();
    await expect(summary(page)).toContainText('4 artículos');
    await filters.getByRole('button', { name: 'Con foto' }).click();
    await expect(summary(page)).toContainText('1 artículo ');
    await expect(results(page).getByText('Sartén 28 cm', { exact: true }).first()).toBeVisible();
    expect(api.callsTo('GET', /\/items$/).some((call) => call.query.get('with_photo') === 'true')).toBe(true);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('la nube de etiquetas va en su propia fila, filtra por una etiqueta y se quita', async ({ page, api }, testInfo) => {
    test.skip(isMobileProject(testInfo), 'On phones the cloud opens as a sheet (covered below).');
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    const cloud = page.getByRole('region', { name: 'Etiquetas' });
    await expect(page.getByRole('group', { name: 'Filtros rápidos' })).toBeVisible();
    await expect(cloud.getByRole('button', { name: 'Filtrar por etiqueta bricolaje (2 artículos)' })).toContainText('#bricolaje');
    const filtersBox = (await page.getByRole('group', { name: 'Filtros rápidos' }).boundingBox())!;
    const cloudBox = (await cloud.boundingBox())!;
    expect(cloudBox.y).toBeGreaterThanOrEqual(filtersBox.y + filtersBox.height);
    await cloud.getByRole('button', { name: /Filtrar por etiqueta cocina/ }).click();
    await expect(summary(page)).toContainText('1 artículo ');
    await expect(cloud.getByRole('button', { name: /Filtrar por etiqueta cocina/ })).toHaveAttribute('aria-pressed', 'true');
    await cloud.getByRole('button', { name: 'Quitar etiqueta' }).click();
    await expect(summary(page)).toContainText('4 artículos');
  });

  test('en móvil la nube se abre en una hoja inferior y al elegir se cierra con el filtro', async ({ page, api }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'Phones only.');
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('button', { name: 'Etiquetas' }).click();
    const sheet = page.getByRole('dialog', { name: 'Etiquetas' });
    await expect(sheet).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo, 'tag sheet');
    await sheet.getByRole('button', { name: /Filtrar por etiqueta cocina/ }).click();
    await expect(sheet).toBeHidden();
    await expect(summary(page)).toContainText('1 artículo ');
    await page.getByRole('button', { name: 'Etiqueta: #cocina' }).click();
    await page.getByRole('dialog', { name: 'Etiquetas' }).getByRole('button', { name: 'Quitar etiqueta' }).click();
    await expect(summary(page)).toContainText('4 artículos');
  });

  test('editar el stock directamente desde tarjeta o fila y marcar favorito', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    await setVisibleStock(page, 'Juego de destornilladores', 4, 5);
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(5);
    await setVisibleStock(page, 'Juego de destornilladores', 5, 4);
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(4);
    const zeroStockControl = page.locator('app-item-row, app-item-card, app-item-list')
      .filter({ hasText: 'Alargador 5 m' })
      .getByRole('button', { name: 'Stock: 0, editar' });
    await expect(zeroStockControl.first()).toBeEnabled();

    if (isMobileProject(testInfo)) {
      const detail = await openItem(page, testInfo, 'Juego de destornilladores');
      await detail.getByRole('button', { name: 'Favorito Juego de destornilladores' }).click();
      await expectToast(page, 'Juego de destornilladores marcado como favorito');
    } else {
      await page.getByRole('button', { name: 'Favorito Juego de destornilladores' }).click();
    }
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.is_favorite).toBe(true);
  });

  test('un conflicto online muestra el stock vigente y exige confirmar otra vez', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    api.conflictNextStockSet('item-destornilladores', 6);
    const before = api.callsTo('POST', /\/stock\/set$/).length;
    await setVisibleStock(page, 'Juego de destornilladores', 4, 5);
    await expectToast(page, 'El stock cambió. Comprueba el valor y confirma otra vez.');
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(6);

    const currentControl = page.locator('app-item-row, app-item-card, app-item-list')
      .filter({ hasText: 'Juego de destornilladores' })
      .locator('mw-direct-quantity')
      .first();
    await currentControl.getByRole('button', { name: 'Stock: 6, editar' }).click();
    const dialog = page.getByRole('dialog', { name: 'Editar stock de Juego de destornilladores' });
    await dialog.getByRole('spinbutton', { name: 'Stock' }).fill('5');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    expect(api.callsTo('POST', /\/stock\/set$/)).toHaveLength(before + 1);
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(6);

    await setVisibleStock(page, 'Juego de destornilladores', 6, 5);
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(5);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('el detalle muestra los datos del artículo y se cierra con Escape', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    if (!isMobileProject(testInfo)) {
      await page.getByRole('button', { name: 'Abrir Taladro percutor' }).focus();
      await page.keyboard.press('Enter');
    } else {
      await page.getByRole('button', { name: 'Abrir Taladro percutor' }).click();
    }
    const detail = page.locator('app-item-detail-panel');
    await expect(detail.getByRole('heading', { name: 'Taladro percutor' })).toBeVisible();
    await expect(detail).toContainText('Taladro con maletín y brocas');
    await expect(detail).not.toContainText('Ubicación física');
    await expect(detail).toContainText('#eléctrico');
    await expect(detail).toContainText('taladradora');
    await expect(detail.getByRole('navigation', { name: 'Ruta de la caja' }).getByRole('link', { name: 'Herramientas' })).toHaveAttribute('href', '/app/boxes/box-herramientas');
    await expect(detail.getByRole('button', { name: /Stock: 1, editar/ })).toBeVisible();
    await detail.getByRole('button', { name: 'Stock: 1, editar' }).click();
    const stockDialog = page.getByRole('dialog', { name: 'Editar stock de Taladro percutor' });
    await stockDialog.getByRole('spinbutton', { name: 'Stock' }).fill('12');
    await stockDialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-taladro')!.stock).toBe(12);
    await expectNoHorizontalOverflow(page, testInfo, 'item detail');

    if (isMobileProject(testInfo)) {
      await expect(page).toHaveURL(/\/app\/items\/item-taladro\/view$/);
      await page.getByRole('button', { name: 'Volver a la lista' }).click();
      await expect(page).toHaveURL(/\/app\/home$/);
      return;
    }
    await page.keyboard.press('Escape');
    await expect(detail).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Abrir Taladro percutor' })).toBeFocused();
    await openItem(page, testInfo, 'Taladro percutor');
    await page.getByRole('button', { name: 'Cerrar detalle' }).click();
    await expect(detail).toHaveCount(0);
  });

  test('desde el detalle se edita, se mueve y se envía a la papelera con deshacer', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Alargador 5 m');
    await detailAction(page, testInfo, 'Alargador 5 m', 'Mover');
    await pickBox(page, /Cocina/);
    await expectToast(page, 'Artículo movido correctamente');
    expect(api.items.find((item) => item.id === 'item-alargador')!.box_id).toBe('box-cocina');
    await expect(page.locator('app-item-detail-panel').getByRole('navigation', { name: 'Ruta de la caja' })).toContainText('Cocina');

    await page.locator('app-item-detail-panel').getByRole('button', { name: 'Papelera' }).click();
    await expectToast(page, 'Alargador 5 m enviado a la papelera');
    expect(api.items.find((item) => item.id === 'item-alargador')!.deleted_at).not.toBeNull();
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expectToast(page, 'Artículo restaurado');
    expect(api.items.find((item) => item.id === 'item-alargador')!.deleted_at).toBeNull();
    await expect(results(page).getByText('Alargador 5 m', { exact: true }).first()).toBeVisible();

    await detailAction(page, testInfo, 'Alargador 5 m', 'Editar');
    await expect(page).toHaveURL(/\/app\/items\/item-alargador$/);
  });

  test('reprocesar etiquetas desde el detalle actualiza las etiquetas', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Alargador 5 m');
    await detailAction(page, testInfo, 'Alargador 5 m', 'Reprocesar etiquetas');
    await expectToast(page, 'Etiquetas reprocesadas');
    await expect(page.locator('app-item-detail-panel')).toContainText('#revisado');
    if (!isMobileProject(testInfo)) {
      await expect(page.getByRole('region', { name: 'Etiquetas' }).getByRole('button', { name: /Filtrar por etiqueta revisado/ })).toBeVisible();
    }
  });

  test('modo selección: mover, favoritos y papelera con deshacer', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('button', { name: 'Seleccionar', exact: true }).click();
    const bar = page.getByRole('toolbar', { name: 'Acciones de la selección' });
    await expect(bar).toContainText('0 seleccionados');
    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await page.getByRole('checkbox', { name: 'Seleccionar Juego de destornilladores' }).check();
    await expect(bar).toContainText('2 seleccionados');
    await bar.getByRole('button', { name: 'Mover' }).click();
    await pickBox(page, /Cocina/);
    await expectToast(page, 'Lote movido correctamente');
    await expect(bar).toContainText('0 seleccionados');
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.box_id).toBe('box-cocina');
    expect(api.items.find((item) => item.id === 'item-alargador')!.box_id).toBe('box-cocina');

    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await bar.getByRole('button', { name: 'Favorito', exact: true }).click();
    await expectToast(page, 'Favoritos del lote actualizados');
    await expect(bar).toContainText('0 seleccionados');
    expect(api.items.find((item) => item.id === 'item-alargador')!.is_favorite).toBe(true);
    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await bar.getByRole('button', { name: 'Quitar favorito' }).click();
    await expectToast(page, 'Favoritos del lote actualizados');
    await expect(bar).toContainText('0 seleccionados');
    expect(api.items.find((item) => item.id === 'item-alargador')!.is_favorite).toBe(false);

    await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
    await page.getByRole('checkbox', { name: 'Seleccionar Sartén 28 cm' }).check();
    await bar.getByRole('button', { name: 'Papelera' }).click();
    await expectToast(page, '2 artículos enviados a la papelera');
    await expect(results(page).getByText('Alargador 5 m', { exact: true })).toHaveCount(0);
    expect(api.items.find((item) => item.id === 'item-sarten')!.deleted_at).not.toBeNull();
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expectToast(page, '2 artículos restaurados');
    expect(api.items.find((item) => item.id === 'item-sarten')!.deleted_at).toBeNull();
    expect(api.items.find((item) => item.id === 'item-sarten')!.box_id).toBe('box-cocina');
    await expect(results(page).getByText('Alargador 5 m', { exact: true }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo, 'selection bar');
  });

  test('salir del modo selección vacía la selección', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    for (const exit of ['Cancelar', 'Terminar selección']) {
      await page.getByRole('button', { name: 'Seleccionar', exact: true }).click();
      await page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' }).check();
      await expect(page.getByRole('toolbar', { name: 'Acciones de la selección' })).toContainText('1 seleccionado');
      await page.getByRole('button', { name: exit, exact: true }).click();
      await expect(page.getByRole('toolbar', { name: 'Acciones de la selección' })).toHaveCount(0);
      await expect(page.getByRole('checkbox', { name: 'Seleccionar Alargador 5 m' })).toHaveCount(0);
    }
  });

  test('alternar entre tarjetas y lista recuerda la preferencia', async ({ page, api }, testInfo) => {
    test.skip(isMobileProject(testInfo), 'Phones show compact rows; the toggle is desktop-only.');
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('radio', { name: 'Lista' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('table')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('home_view_mode'))).toBe('list');
  });

  test('un Contribuidor ajusta stock en la vista de lista', async ({ page, api, loginAs }, testInfo) => {
    test.skip(isMobileProject(testInfo), 'The list view is desktop-only.');
    await loginAs('luis');
    await page.addInitScript(() => localStorage.setItem('home_view_mode', 'list'));
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    await expect(page.getByRole('table')).toBeVisible();
    await setVisibleStock(page, 'Juego de destornilladores', 4, 3);
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(3);
    await setVisibleStock(page, 'Juego de destornilladores', 3, 4);
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(4);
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

  test('sin conexión el stock se encola y se envía desde el indicador de sincronización', async ({ page, api, context }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    await expect(page.getByRole('button', { name: /Enviar (comandos )?pendientes/ })).toHaveCount(0);
    await context.setOffline(true);
    const stockRoute = /\/api\/warehouses\/[^/]+\/items\/[^/]+\/stock\/set$/;
    let requestCommandId = '';
    await page.route(stockRoute, (route) => {
      requestCommandId = String(route.request().postDataJSON().command_id);
      return route.abort('internetdisconnected');
    });
    await setVisibleStock(page, 'Juego de destornilladores', 4, 5);
    await expectToast(page, 'Sin conexión: cambio de stock en cola para sincronizar');
    await page.unroute(stockRoute);
    await context.setOffline(false);
    const pill = page.getByRole('button', { name: /^Estado de sincronización/ });
    await expect(pill).toHaveAccessibleName('Estado de sincronización: 1 pendiente');
    await pill.click();
    await page.getByRole('button', { name: 'Sincronizar ahora' }).click();
    await expectToast(page, 'Sincronización completada.');
    expect(api.pushed).toHaveLength(1);
    expect(api.pushed[0]).toMatchObject({ type: 'stock.set', command_id: requestCommandId, entity_id: 'item-destornilladores', payload: { target_stock: 5, expected_stock: 4 } });
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(5);
  });

  test('«Añadir» ofrece lote de fotos, artículo a mano y caja nueva', async ({ page, api }, testInfo) => {
    void api;
    const options: Array<[string, RegExp]> = [
      ['Lote de fotos', /\/app\/batches$/],
      ['Artículo a mano', /\/app\/items\/new$/],
      ['Caja nueva', /\/app\/items\/new\?type=box$/],
    ];
    for (const [label, url] of options) {
      await visit(page, testInfo, '/app/home', 'Taladro percutor');
      await page.getByRole('button', { name: 'Añadir', exact: true }).click();
      if (isMobileProject(testInfo)) {
        const sheet = page.getByRole('dialog', { name: 'Añadir' });
        await expect(sheet.getByRole('link')).toHaveCount(3);
        await expect(sheet).not.toContainText('por foto');
        await sheet.getByRole('link', { name: new RegExp(label) }).click();
      } else {
        await expect(page.getByRole('menuitem')).toHaveCount(3);
        await expect(page.getByRole('menuitem', { name: /por foto/ })).toHaveCount(0);
        await page.getByRole('menuitem', { name: label }).click();
      }
      await expect(page).toHaveURL(url);
    }
  });

  test('sin resultados muestra el estado vacío', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('searchbox', { name: 'Buscar artículo' }).fill('inexistente-xyz');
    await expect(page.getByText('No hay artículos para los filtros seleccionados')).toBeVisible();
    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    await expect(summary(page)).toContainText('4 artículos');
  });
});

test.describe('Inicio en móvil: gestos', () => {
  test.beforeEach(async ({ loginAs }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'Touch gestures are for phones.');
    await loginAs('ana');
  });

  const row = (page: import('@playwright/test').Page, name: string) => page.locator('app-item-row').filter({ has: page.getByRole('button', { name: `Abrir ${name}` }) });

  test('las filas compactas muestran artículos en la primera pantalla', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    const first = (await row(page, 'Taladro percutor').boundingBox())!;
    expect(first.y + first.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await expect(page.getByRole('radio', { name: 'Lista' })).toHaveCount(0);
  });

  test('deslizar a la izquierda muestra Mover y Papelera, y se recoge al tocar fuera', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Alargador 5 m');
    const target = row(page, 'Alargador 5 m');
    await touchGesture(target.locator('.mw-row__track'), [[-20, 0], [-60, 2], [-110, 2]]);
    await expect(page.getByRole('button', { name: 'Papelera Alargador 5 m' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mover Alargador 5 m' })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/home$/);
    await expectNoHorizontalOverflow(page, testInfo, 'revealed row');
    await page.getByRole('heading', { name: 'Inicio' }).dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true });
    await expect(page.getByRole('button', { name: 'Papelera Alargador 5 m' })).toBeHidden();

    await touchGesture(target.locator('.mw-row__track'), [[-20, 0], [-110, 0]]);
    await page.getByRole('button', { name: 'Papelera Alargador 5 m' }).click();
    await expectToast(page, 'Alargador 5 m enviado a la papelera');
    expect(api.items.find((item) => item.id === 'item-alargador')!.deleted_at).not.toBeNull();
  });

  test('deslizar a la derecha alterna el favorito con aviso', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    await touchGesture(row(page, 'Juego de destornilladores').locator('.mw-row__track'), [[20, 0], [60, 0], [100, 2]]);
    await expectToast(page, 'Juego de destornilladores marcado como favorito');
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.is_favorite).toBe(true);
    await expect(page).toHaveURL(/\/app\/home$/);
  });

  test('un deslizamiento sobre la edición directa no la activa ni abre el artículo', async ({ page, api }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'La fila compacta y los gestos solo aparecen en móvil; escritorio prueba stock en tarjeta, lista y detalle.');
    await visit(page, testInfo, '/app/home', 'Juego de destornilladores');
    const editor = page.locator('app-item-row').filter({ hasText: 'Juego de destornilladores' }).locator('mw-direct-quantity');
    const trigger = editor.getByRole('button', { name: 'Stock: 4, editar' });
    await touchGesture(trigger, [[-15, 0], [-40, 1]]);
    await page.waitForTimeout(100);
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(4);
    await expect(page).toHaveURL(/\/app\/home$/);
    // A vertical movement is the browser's scroll: it never becomes a swipe.
    await touchGesture(row(page, 'Juego de destornilladores').locator('.mw-row__track'), [[2, 20], [3, 60]], { click: false });
    await expect(page.getByRole('button', { name: 'Papelera Juego de destornilladores' })).toBeHidden();
    // A plain tap still works.
    await trigger.click();
    await expect(page.getByRole('dialog', { name: 'Editar stock de Juego de destornilladores' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Editar stock de Juego de destornilladores' }).getByRole('button', { name: 'Cancelar' }).click();
    expect(api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(4);
  });

  test('mantener pulsada una fila inicia la selección con ese artículo', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Sartén 28 cm');
    await touchGesture(row(page, 'Sartén 28 cm').getByRole('button', { name: 'Abrir Sartén 28 cm' }), [], { holdMs: 650 });
    await expect(page.getByRole('toolbar', { name: 'Acciones de la selección' })).toContainText('1 seleccionado');
    await expect(page.getByRole('checkbox', { name: 'Seleccionar Sartén 28 cm' })).toBeChecked();
    await expect(page).toHaveURL(/\/app\/home$/);
  });

  test('tirar desde arriba sincroniza, y sin llegar al umbral no', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    const list = page.locator('.home');
    await touchPull(list, 30);
    await page.waitForTimeout(150);
    expect(api.callsTo('GET', /^\/sync\/pull$/)).toHaveLength(0);
    await touchPull(list, 120);
    await expectToast(page, 'Sincronización completada.');
    expect(api.callsTo('GET', /^\/sync\/pull$/)).toHaveLength(1);
  });

  test('deslizar el detalle a la derecha vuelve a la lista con los filtros y la posición', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('searchbox', { name: 'Buscar artículo' }).fill('o');
    await page.getByRole('group', { name: 'Filtros rápidos' }).getByRole('button', { name: 'Sin stock' }).click();
    await page.getByRole('group', { name: 'Filtros rápidos' }).getByRole('button', { name: 'Sin stock' }).click();
    await expect(summary(page)).toContainText('artículo');
    await page.evaluate(() => window.scrollTo(0, 120));
    const scrolled = await page.evaluate(() => window.scrollY);
    await openItem(page, testInfo, 'Taladro percutor');
    await touchGesture(page.locator('.mw-item-page'), [[20, 0], [80, 2], [140, 2]], { click: false });
    await expect(page).toHaveURL(/\/app\/home$/);
    await expect(page.getByRole('searchbox', { name: 'Buscar artículo' })).toHaveValue('o');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('arrastrar hacia abajo una hoja la cierra, y un arrastre corto no', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await page.getByRole('button', { name: 'Añadir', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Añadir' });
    const handle = sheet.locator('.mw-sheet__grip-hit-area');
    await touchGesture(handle, [[0, 20], [0, 40]], { click: false });
    await expect(sheet).toBeVisible();
    await touchGesture(handle, [[0, 40], [0, 130]], { click: false });
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/app\/home$/);
  });
});
