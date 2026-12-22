import { CASA, TRASTERO, confirmDestructive, expect, expectNoHorizontalOverflow, expectNoNativeDialogs, expectToast, isMobileProject, itemAction, openNav, test, touchGesture, visit } from '../support/fixtures';
import type { Locator, Page, TestInfo } from '@playwright/test';

const actions = (page: Page) => page.getByRole('group', { name: 'Acciones de la caja' });
const tree = (page: Page) => page.getByRole('list', { name: 'Cajas', exact: true });
const treeLink = (page: Page, name: string) => tree(page).getByRole('link', { name: new RegExp(`^${name}\\b`) });

async function setBoxItemStock(page: Page, itemName: string, expected: number, target: number): Promise<void> {
  const control = page.locator('app-item-row, app-item-card, tbody tr')
    .filter({ hasText: itemName })
    .locator('mw-direct-quantity')
    .first();
  await control.getByRole('button', { name: `Stock: ${expected}, editar` }).click();
  const dialog = page.getByRole('dialog', { name: `Editar stock de ${itemName}` });
  await dialog.getByRole('spinbutton', { name: 'Stock' }).fill(String(target));
  await dialog.getByRole('button', { name: 'Confirmar' }).click();
}

/** Opens the create/move dialog's select by its label and picks an option by its text. */
async function selectParent(page: Page, label: string, option: RegExp) {
  const select = page.getByRole('dialog').getByRole('combobox', { name: label });
  const value = await select.locator('option').filter({ hasText: option }).first().getAttribute('value');
  await select.selectOption(value ?? '');
}

/** Opens the «Nueva caja» dialog from the explorer: the tree header on desktop, the overview otherwise. */
async function openNewBox(page: Page) {
  await page.getByRole('button', { name: 'Nueva caja' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Nueva caja' })).toBeVisible();
}

const wide = (testInfo: TestInfo) => !isMobileProject(testInfo);

test.describe('Cajas', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('la vista general muestra las cajas principales con recuentos, código y la de entrada', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes', /3 artículos · 1 subcaja · GAR1/);
    const tiles = page.getByRole('list', { name: 'Cajas principales' }).getByRole('link');
    await expect(tiles).toHaveCount(3);
    await expect(tiles.filter({ hasText: 'Garaje' })).toContainText('3 artículos · 1 subcaja · GAR1');
    await expect(tiles.filter({ hasText: 'Entrada' }).first()).toContainText('ENT');
    await tiles.filter({ hasText: 'Garaje' }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-garaje$/);
    await expect(page.getByRole('heading', { name: 'Garaje', level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('en escritorio el árbol sigue junto al detalle, con niveles plegables y filtro', async ({ page, api }, testInfo) => {
    void api;
    test.skip(!wide(testInfo), 'The tree pane is shown from 1024 px.');
    await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
    await expect(treeLink(page, 'Herramientas')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Plegar Garaje' })).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: 'Plegar Garaje' }).click();
    await expect(treeLink(page, 'Herramientas')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Desplegar Garaje' })).toHaveAttribute('aria-expanded', 'false');
    await page.getByRole('searchbox', { name: 'Filtrar cajas' }).fill('herr');
    await expect(treeLink(page, 'Herramientas')).toContainText('Garaje');
    await page.getByRole('searchbox', { name: 'Filtrar cajas' }).fill('');
    await treeLink(page, 'Cocina').click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-cocina$/);
    await expect(page.getByRole('heading', { name: 'Cocina', level: 1 })).toBeVisible();
    await expect(treeLink(page, 'Cocina')).toHaveAttribute('aria-current', 'page');
    // Same explorer instance: the fold made above survives selecting another box.
    await expect(page.getByRole('button', { name: 'Desplegar Garaje' })).toBeVisible();
  });

  test('crear una caja raíz y una subcaja', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/boxes', /3 artículos · 1 subcaja · GAR1/);
    await openNewBox(page);
    await page.getByRole('textbox', { name: 'Nombre de caja (opcional)' }).fill('Desván');
    await page.getByRole('button', { name: 'Crear caja' }).click();
    await expectToast(page, 'Caja creada correctamente');
    await openNewBox(page);
    await page.getByRole('textbox', { name: 'Nombre de caja (opcional)' }).fill('Adornos');
    await selectParent(page, 'Caja padre', /Desván/);
    await page.getByRole('button', { name: 'Crear caja' }).click();
    await expectToast(page, 'Caja creada correctamente');
    const desvan = api.boxes.find((box) => box.name === 'Desván')!;
    await expect.poll(() => api.boxes.find((box) => box.name === 'Adornos')?.parent_box_id).toBe(desvan.id);
  });
});

test.describe('Detalle de caja', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('una caja anidada muestra migas navegables, contenido recursivo, código y token QR', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
    const crumbs = page.getByRole('navigation', { name: 'Ruta' });
    await expect(crumbs.getByRole('link', { name: 'Todas las cajas' })).toHaveAttribute('href', '/app/boxes');
    await expect(page.getByText('Código: HER2')).toBeVisible();
    await expect(page.getByText('Token QR: qr-box-herramientas')).toBeVisible();
    await crumbs.getByRole('link', { name: 'Garaje' }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-garaje$/);
    await expect(page.getByRole('heading', { name: 'Garaje', level: 1 })).toBeVisible();
    await expect(page.getByText('3 resultados')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Buscar dentro de esta caja' }).fill('taladr');
    await expect(page.getByText('1 resultados')).toBeVisible();
    await page.getByRole('button', { name: 'Limpiar búsqueda' }).click();
    await expect(page.getByText('3 resultados')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('la búsqueda de caja encuentra notas, restringe su subárbol y muestra vacío', async ({ page, api }, testInfo) => {
    api.items.find((item) => item.id === 'item-taladro')!.highlight_note = 'Cajón azul';
    api.items.find((item) => item.id === 'item-sarten')!.highlight_note = 'Cajón azul';
    await visit(page, testInfo, '/app/boxes/box-garaje', 'Taladro percutor');
    await page.getByRole('searchbox', { name: 'Buscar dentro de esta caja' }).fill('cajon azul');
    await expect(page.getByText('1 resultados')).toBeVisible();
    await expect(page.getByText('Taladro percutor', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Sartén 28 cm', { exact: true })).toHaveCount(0);
    expect(api.callsTo('GET', /\/boxes\/box-garaje\/items$/).at(-1)?.query.get('q')).toBe('cajon azul');

    await page.getByRole('searchbox', { name: 'Buscar dentro de esta caja' }).fill('no existe');
    await expect(page.getByRole('status', { name: 'Ningún artículo coincide con la búsqueda' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('cada artículo muestra su descripción o «Sin descripción», dónde está y su stock', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-garaje', 'Taladro percutor');
    const entry = (name: string) =>
      isMobileProject(testInfo)
        ? page.locator('app-item-row').filter({ has: page.getByRole('button', { name: `Abrir ${name}` }) })
        : page.locator('app-item-card').filter({ hasText: name });
    await expect(entry('Taladro percutor')).toContainText('Taladro con maletín y brocas');
    await expect(entry('Taladro percutor')).toContainText('Herramientas');
    await expect(entry('Alargador 5 m')).toContainText('Sin descripción');
    await expect(entry('Alargador 5 m')).toContainText('Directamente aquí');
    await expect(entry('Juego de destornilladores').getByRole('button', { name: 'Stock: 4, editar' })).toBeVisible();
  });

  test('la vista de lista se recuerda entre cajas', async ({ page, api }, testInfo) => {
    void api;
    test.skip(isMobileProject(testInfo), 'Phones always show compact rows.');
    await visit(page, testInfo, '/app/boxes/box-garaje', 'Taladro percutor');
    await page.getByRole('radio', { name: 'Lista' }).click();
    await expect(page.locator('app-item-list')).toBeVisible();
    await page.goto('/app/boxes/box-cocina');
    await expect(page.getByRole('radio', { name: 'Lista' })).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => localStorage.getItem('box_detail_view_mode'))).toBe('list');
  });

  test('las acciones están etiquetadas y llevan al alta y al lote con la caja', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-cocina', 'Sartén 28 cm');
    for (const label of ['Añadir artículo', 'Nuevo lote en esta caja', 'Imprimir etiqueta QR', 'Mover', 'Renombrar', 'Papelera']) {
      await expect(actions(page).getByRole(label.startsWith('Añadir') || label.startsWith('Nuevo') ? 'link' : 'button', { name: label })).toBeVisible();
    }
    await expect(actions(page).getByRole('button', { name: 'Mover a otro almacén' })).toHaveCount(0);
    await expect(page.getByText(/por foto/i)).toHaveCount(0);
    await expectNoHorizontalOverflow(page, testInfo);
    await actions(page).getByRole('link', { name: 'Añadir artículo' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new\?boxId=box-cocina$/);
    await page.goBack();
    await actions(page).getByRole('link', { name: 'Nuevo lote en esta caja' }).click();
    await expect(page).toHaveURL(/\/app\/batches\?boxId=box-cocina&lockBox=1$/);
  });

  test('la caja de entrada no se puede mover ni enviar a la papelera', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-entrada', 'Caja de entrada');
    await expect(actions(page).getByRole('button', { name: 'Mover' })).toBeDisabled();
    await expect(actions(page).getByRole('button', { name: 'Papelera' })).toBeDisabled();
  });

  test('renombrar y mover una caja', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/boxes/box-cocina', 'Sartén 28 cm');
    await actions(page).getByRole('button', { name: 'Renombrar' }).click();
    await page.getByRole('textbox', { name: 'Nuevo nombre' }).fill('Cocina principal');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Caja renombrada correctamente');
    await expect(page.getByRole('heading', { name: 'Cocina principal', level: 1 })).toBeVisible();
    await actions(page).getByRole('button', { name: 'Mover' }).click();
    await selectParent(page, 'Nueva caja padre', /Garaje$/);
    await page.getByRole('button', { name: 'Mover aquí' }).click();
    await expectToast(page, 'Caja movida correctamente');
    expect(api.boxes.find((box) => box.id === 'box-cocina')).toMatchObject({ name: 'Cocina principal', parent_box_id: 'box-garaje' });
    await expect(page.getByRole('navigation', { name: 'Ruta' }).getByRole('link', { name: 'Garaje' })).toBeVisible();
  });

  test('mover excluye la propia caja y sus descendientes', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-garaje', 'Taladro percutor');
    await actions(page).getByRole('button', { name: 'Mover' }).click();
    const select = page.getByRole('dialog').getByRole('combobox', { name: 'Nueva caja padre' });
    await expect(select.locator('option').filter({ hasText: 'Garaje > Herramientas' })).toBeDisabled();
    await expect(select.locator('option').filter({ hasText: /^Garaje$/ })).toBeDisabled();
    await expect(select.locator('option').filter({ hasText: 'Raíz (sin caja superior)' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Mover aquí' })).toBeDisabled();
  });

  test('una caja con contenido pide confirmar el borrado recursivo; una vacía va directa', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/boxes/box-cocina', 'Sartén 28 cm');
    await actions(page).getByRole('button', { name: 'Papelera' }).click();
    await confirmDestructive(page, nativeDialogs, /contenido/i);
    await expectToast(page, 'Caja y contenido enviados a papelera');
    await expect(page).toHaveURL(/\/app\/boxes$/);
    expect(api.boxes.find((box) => box.id === 'box-cocina')!.deleted_at).not.toBeNull();
    expect(api.items.find((item) => item.id === 'item-sarten')!.deleted_at).not.toBeNull();

    await openNewBox(page);
    await page.getByRole('textbox', { name: 'Nombre de caja (opcional)' }).fill('Vacía');
    await page.getByRole('button', { name: 'Crear caja' }).click();
    await expectToast(page, 'Caja creada correctamente');
    const empty = api.boxes.find((box) => box.name === 'Vacía')!;
    await page.goto(`/app/boxes/${empty.id}`);
    await actions(page).getByRole('button', { name: 'Papelera' }).click();
    await expectToast(page, 'Caja enviada a papelera');
    expect(empty.deleted_at).not.toBeNull();
    expectNoNativeDialogs(nativeDialogs);
  });

  test('imprimir la etiqueta genera el QR en local, sin peticiones a otros dominios', async ({ page, api }, testInfo) => {
    void api;
    const foreign: string[] = [];
    page.context().on('request', (request) => {
      const url = new URL(request.url());
      if (/^(https?|wss?):$/.test(url.protocol) && !['localhost', '127.0.0.1'].includes(url.hostname)) foreign.push(request.url());
    });
    await visit(page, testInfo, '/app/boxes/box-cocina', 'Sartén 28 cm');
    const popupPromise = page.waitForEvent('popup');
    await actions(page).getByRole('button', { name: 'Imprimir etiqueta QR' }).click();
    const popup = await popupPromise;
    await expect(popup.locator('body')).toContainText('Cocina');
    await expect(popup.locator('body')).toContainText('COC3');
    await expect(popup.locator('svg.qr')).toBeVisible();
    await expect(popup.locator('img')).toHaveCount(0);
    expect(foreign.filter((url) => !/fonts\.(googleapis|gstatic)\.com/.test(url))).toEqual([]);
  });

  test('ajustar stock y enviar un artículo a la papelera desde la caja', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
    await setBoxItemStock(page, 'Juego de destornilladores', 4, 5);
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(5);
    if (isMobileProject(testInfo)) {
      const row = page.locator('app-item-row').filter({ has: page.getByRole('button', { name: 'Abrir Juego de destornilladores' }) });
      await touchGesture(row.locator('.mw-row__track'), [[-20, 0], [-110, 0]]);
      await page.getByRole('button', { name: 'Papelera Juego de destornilladores' }).click();
    } else {
      await itemAction(page, testInfo, 'Juego de destornilladores', 'Papelera');
    }
    await confirmDestructive(page, nativeDialogs, /papelera/i);
    await expectToast(page, 'Artículo enviado a papelera');
    await expect(page.getByText('1 resultados')).toBeVisible();
  });

  test('una caja que no existe vuelve a Cajas con aviso', async ({ page, api }) => {
    void api;
    await page.goto('/app/boxes/box-no-existe');
    await expectToast(page, 'No se pudo cargar la caja');
    await expect(page).toHaveURL(/\/app\/boxes$/);
  });
});

test('una administradora de ambos almacenes revisa y confirma un traslado visible en origen y destino', async ({ page, api, loginAs }, testInfo) => {
  api.memberships.find((entry) => entry.warehouse_id === TRASTERO && entry.user_id === 'u-ana')!.role = 'administrator';
  await loginAs('ana');
  await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');

  const activate = async (control: Locator) => {
    if (isMobileProject(testInfo)) await control.tap();
    else await control.click();
  };

  await activate(page.getByRole('button', { name: 'Mover a otro almacén' }));
  const dialog = page.getByRole('dialog', { name: 'Mover «Herramientas» a otro almacén' });
  const destination = dialog.getByRole('combobox', { name: 'Almacén de destino' });
  await destination.selectOption({ label: 'Trastero' });
  const review = dialog.getByRole('button', { name: 'Revisar traslado' });
  await expect(review).toBeVisible();
  if (isMobileProject(testInfo)) await review.tap();
  else { await review.focus(); await review.press('Enter'); }

  await expect(dialog.getByRole('heading', { name: 'Revisión del traslado' })).toBeVisible();
  await expect(dialog.getByText('Destino:').locator('..')).toContainText('Trastero');
  await expect(dialog.getByText('Cajas', { exact: true }).locator('..')).toContainText('1');
  await expect(dialog.getByText('Artículos', { exact: true }).locator('..')).toContainText('2');
  const confirm = dialog.getByRole('button', { name: 'Confirmar traslado' });
  await expect(confirm).toBeVisible();
  if (isMobileProject(testInfo)) await confirm.tap();
  else { await confirm.focus(); await confirm.press('Enter'); }
  await expect(dialog).toHaveCount(0);

  await expect(page.getByRole('status').filter({ hasText: 'Trasladándose a otro almacén' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mover a otro almacén' })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, testInfo, 'transfer progress at origin');

  await activate(page.getByRole('navigation', { name: 'Ruta' }).getByRole('link', { name: 'Todas las cajas' }));
  await expect(page.getByRole('heading', { name: 'Cajas que están saliendo' })).toBeVisible();
  const outgoing = page.getByRole('link', { name: /Trasladando «Herramientas»/ });
  await expect(outgoing.getByRole('progressbar', { name: 'Progreso del traslado de Herramientas' })).toBeVisible();
  await expectNoHorizontalOverflow(page, testInfo, 'transfer overview at origin');
  await activate(outgoing);
  await expect(page.getByRole('status').filter({ hasText: 'Trasladándose a otro almacén' })).toBeVisible();

  const warehouseBlock = page.getByRole('button', { name: /^Almacén Casa, Administrador/ }).first();
  await activate(warehouseBlock);
  if (isMobileProject(testInfo)) {
    const sheet = page.getByRole('dialog', { name: 'Cambiar de almacén' });
    await expect(sheet.getByRole('button', { name: /Trastero/ })).toContainText('Administrador');
    await activate(sheet.getByRole('button', { name: /Trastero/ }));
  } else {
    await activate(page.getByRole('menuitem', { name: 'Trastero · Administrador' }));
  }
  await expect(page).toHaveURL(/\/app\/home$/);
  await openNav(page, testInfo, 'Cajas');
  await expect(page.getByRole('heading', { name: 'Cajas que están llegando' })).toBeVisible();
  const incoming = page.getByRole('status').filter({ hasText: 'Herramientas' });
  await expect(incoming).toContainText('Recibiendo');
  await expect(incoming.getByRole('progressbar', { name: 'Progreso del traslado' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Cajas principales' }).getByRole('link', { name: /Herramientas/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, testInfo, 'transfer progress at destination');

  expect(api.callsTo('POST', /\/boxes\/box-herramientas\/transfer-review$/)).toHaveLength(1);
  expect(api.callsTo('POST', /\/boxes\/box-herramientas\/transfer$/)).toHaveLength(1);
  expect(api.boxTransfers[0]).toMatchObject({ status: 'queued', origin_warehouse_id: CASA, destination_warehouse_id: TRASTERO });
});

test('el traslado fallido se reintenta tras una revisión nueva', async ({ page, api, loginAs }, testInfo) => {
  api.memberships.find((entry) => entry.warehouse_id === TRASTERO && entry.user_id === 'u-ana')!.role = 'administrator';
  api.seedFailedBoxTransfer();
  await loginAs('ana');
  await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
  await expect(page.getByRole('region', { name: 'El traslado no se completó' })).toBeVisible();
  await expect(page.getByText('No se pudo copiar una foto. La caja sigue en el almacén de origen.')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Reintentar' });
  if (isMobileProject(testInfo)) await retry.tap();
  else await retry.click();

  const dialog = page.getByRole('dialog', { name: 'Mover «Herramientas» a otro almacén' });
  const destination = dialog.getByRole('combobox', { name: 'Almacén de destino' });
  if (await destination.inputValue() !== TRASTERO) await destination.selectOption({ label: 'Trastero' });
  const review = dialog.getByRole('button', { name: 'Revisar traslado' });
  if (isMobileProject(testInfo)) await review.tap();
  else await review.click();
  const confirm = dialog.getByRole('button', { name: 'Confirmar traslado' });
  if (isMobileProject(testInfo)) await confirm.tap();
  else await confirm.click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Trasladándose a otro almacén' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'El traslado no se completó' })).toHaveCount(0);
  expect(api.boxTransfers).toHaveLength(2);
  expect(api.callsTo('POST', /\/boxes\/box-herramientas\/transfer-review$/)).toHaveLength(1);
  expect(api.callsTo('POST', /\/boxes\/box-herramientas\/transfer$/)).toHaveLength(1);
  await expectNoHorizontalOverflow(page, testInfo, 'transfer retry');
});

test('el traslado fallido se descarta y la caja permanece editable en el origen', async ({ page, api, loginAs }, testInfo) => {
  api.seedFailedBoxTransfer();
  await loginAs('ana');
  await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
  await expect(page.getByRole('region', { name: 'El traslado no se completó' })).toBeVisible();
  const discard = page.getByRole('button', { name: 'Descartar' });
  if (isMobileProject(testInfo)) await discard.tap();
  else await discard.click();
  await expectToast(page, 'Traslado fallido descartado. La caja sigue en este almacén.');
  await expect(page.getByRole('region', { name: 'El traslado no se completó' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Renombrar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Herramientas', level: 1 })).toBeVisible();
  expect(api.callsTo('DELETE', /\/transfers\/transfer-1$/)).toHaveLength(1);
  expect(api.boxTransfers).toHaveLength(0);
  await expectNoHorizontalOverflow(page, testInfo, 'discarded transfer');
});

test('el almacén de destino muestra la caja al terminar el traslado', async ({ page, api, loginAs }, testInfo) => {
  api.memberships.find((entry) => entry.warehouse_id === TRASTERO && entry.user_id === 'u-ana')!.role = 'administrator';
  const transfer = api.seedFailedBoxTransfer();
  transfer.status = 'preparing';
  transfer.error_message = null;
  await loginAs('ana', { warehouse: TRASTERO });
  await visit(page, testInfo, '/app/boxes', 'Cajas que están llegando');
  await expect(page.getByRole('status').filter({ hasText: 'Herramientas' })).toContainText('Recibiendo');

  api.completeBoxTransfer(transfer.id);
  await expectToast(page, '«Herramientas» ya está disponible en este almacén.');
  const roots = page.getByRole('list', { name: 'Cajas principales' });
  await expect(roots.getByRole('link', { name: /Herramientas/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cajas que están llegando' })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, testInfo, 'completed transfer at destination');
});

test('el origen anuncia el fin y retira la caja del almacén', async ({ page, api, loginAs }, testInfo) => {
  const transfer = api.seedFailedBoxTransfer();
  transfer.status = 'preparing';
  transfer.error_message = null;
  await loginAs('ana');
  await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
  api.completeBoxTransfer(transfer.id);

  await expectToast(page, 'El traslado de «Herramientas» se completó.');
  await expect(page).toHaveURL(/\/app\/boxes$/);
  await expect(page.getByRole('list', { name: 'Cajas principales' }).getByRole('link', { name: /Herramientas/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, testInfo, 'completed transfer at origin');
});

test('la revisión explica que el traslado necesita conexión', async ({ page, api, loginAs }, testInfo) => {
  api.memberships.find((entry) => entry.warehouse_id === TRASTERO && entry.user_id === 'u-ana')!.role = 'administrator';
  await loginAs('ana');
  await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
  const transferAction = page.getByRole('button', { name: 'Mover a otro almacén' });
  if (isMobileProject(testInfo)) await transferAction.tap();
  else await transferAction.click();
  const dialog = page.getByRole('dialog', { name: 'Mover «Herramientas» a otro almacén' });
  await dialog.getByRole('combobox', { name: 'Almacén de destino' }).selectOption({ label: 'Trastero' });
  await page.context().setOffline(true);
  await expect(dialog.getByRole('alert')).toContainText('El traslado requiere conexión');
  await expect(dialog.getByRole('button', { name: 'Revisar traslado' })).toBeDisabled();
  await page.context().setOffline(false);
  await expect(dialog.getByRole('button', { name: 'Revisar traslado' })).toBeEnabled();
  await expectNoHorizontalOverflow(page, testInfo, 'offline transfer review');
});

test('la revisión bloqueada ofrece sincronizar y volver a revisar', async ({ page, api, loginAs }, testInfo) => {
  api.memberships.find((entry) => entry.warehouse_id === TRASTERO && entry.user_id === 'u-ana')!.role = 'administrator';
  api.blockNextTransferReview();
  await loginAs('ana');
  await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
  const transferAction = page.getByRole('button', { name: 'Mover a otro almacén' });
  if (isMobileProject(testInfo)) await transferAction.tap();
  else await transferAction.click();
  const dialog = page.getByRole('dialog', { name: 'Mover «Herramientas» a otro almacén' });
  await dialog.getByRole('combobox', { name: 'Almacén de destino' }).selectOption({ label: 'Trastero' });
  const review = dialog.getByRole('button', { name: 'Revisar traslado' });
  if (isMobileProject(testInfo)) await review.tap();
  else await review.click();
  await expect(dialog.getByRole('alert').filter({ hasText: 'comandos pendientes en este dispositivo' })).toBeVisible();
  const syncAndReview = dialog.getByRole('button', { name: 'Sincronizar y revisar' });
  await expect(syncAndReview).toBeVisible();
  if (isMobileProject(testInfo)) await syncAndReview.tap();
  else await syncAndReview.click();
  await expect(dialog.getByRole('heading', { name: 'Revisión del traslado' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Confirmar traslado' })).toBeEnabled();
  expect(api.callsTo('POST', /\/boxes\/box-herramientas\/transfer-review$/)).toHaveLength(2);
  expect(api.callsTo('GET', /^\/sync\/pull$/)).toHaveLength(1);
  await expectNoHorizontalOverflow(page, testInfo, 'blocked transfer review');
});
