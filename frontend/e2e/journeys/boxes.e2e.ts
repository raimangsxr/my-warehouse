import { CASA, chooseOption, confirmDestructive, expect, expectNoHorizontalOverflow, expectToast, itemAction, test, visit } from '../support/fixtures';
import type { Page } from '@playwright/test';

/** The tree node whose own summary line has this code (children render inside the parent node). */
const node = (page: Page, code: string) =>
  page
    .getByRole('listitem')
    .filter({ hasText: `Código: ${code}` })
    .filter({ hasNot: page.getByRole('listitem').filter({ hasText: `Código: ${code}` }) });

test.describe('Cajas', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('el árbol muestra niveles, rutas, recuentos y códigos', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes', 'Listado jerárquico');
    await expect(page.getByText('4 nodos cargados')).toBeVisible();
    await expect(node(page, 'GAR1')).toContainText('Items: 3');
    await expect(node(page, 'GAR1')).toContainText('Subcajas: 1');
    await expect(node(page, 'HER2')).toContainText('Ruta: Garaje > Herramientas');
    await expect(node(page, 'ENT').getByRole('button', { name: 'Enviar a papelera' })).toBeDisabled();
    await page.getByRole('button', { name: 'Mostrar hijos de Garaje' }).click();
    await expect(page.getByText('Código: HER2')).toBeHidden();
  });

  test('crear una caja raíz y una subcaja', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/boxes', 'Nueva caja');
    await page.getByRole('textbox', { name: 'Nombre de caja (opcional)' }).fill('Desván');
    await page.getByRole('button', { name: 'Crear caja' }).click();
    await expectToast(page, 'Caja creada correctamente');
    await page.getByRole('textbox', { name: 'Nombre de caja (opcional)' }).fill('Adornos');
    await chooseOption(page, 'Caja padre', /Desván/);
    await page.getByRole('button', { name: 'Crear caja' }).click();
    await expectToast(page, 'Caja creada correctamente');
    const desvan = api.boxes.find((box) => box.name === 'Desván')!;
    expect(api.boxes.find((box) => box.name === 'Adornos')!.parent_box_id).toBe(desvan.id);
  });

  test('renombrar y mover una caja', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/boxes', 'Listado jerárquico');
    await node(page, 'COC3').getByRole('button', { name: 'Renombrar caja' }).click();
    await page.getByRole('textbox', { name: 'Nuevo nombre' }).fill('Cocina principal');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Caja renombrada correctamente');
    await node(page, 'COC3').getByRole('button', { name: 'Mover caja' }).click();
    await chooseOption(page, 'Nueva caja padre', /^N0\s+Garaje$/);
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expectToast(page, 'Caja movida correctamente');
    expect(api.boxes.find((box) => box.id === 'box-cocina')).toMatchObject({ name: 'Cocina principal', parent_box_id: 'box-garaje' });
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('mover excluye la propia caja y sus descendientes', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes', 'Listado jerárquico');
    await node(page, 'GAR1').getByRole('button', { name: 'Mover caja', exact: true }).first().click();
    await page.locator('mat-form-field').filter({ hasText: 'Nueva caja padre' }).click();
    await expect(page.getByRole('option', { name: /Garaje > Herramientas/ })).toBeDisabled();
    await expect(page.getByRole('option', { name: 'Raíz' })).toBeEnabled();
  });

  test('una caja vacía va a la papelera; con contenido pide borrado recursivo', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/boxes', 'Listado jerárquico');
    await node(page, 'COC3').getByRole('button', { name: 'Enviar a papelera' }).click();
    await confirmDestructive(page, nativeDialogs, /contenido/i);
    await expectToast(page, 'Caja y contenido enviados a papelera');
    expect(api.boxes.find((box) => box.id === 'box-cocina')!.deleted_at).not.toBeNull();
    expect(api.items.find((item) => item.id === 'item-sarten')!.deleted_at).not.toBeNull();
    await page.getByRole('textbox', { name: 'Nombre de caja (opcional)' }).fill('Vacía');
    await page.getByRole('button', { name: 'Crear caja' }).click();
    await expectToast(page, 'Caja creada correctamente');
    const empty = api.boxes.find((box) => box.name === 'Vacía')!;
    await node(page, empty.short_code).getByRole('button', { name: 'Enviar a papelera' }).click();
    await expectToast(page, 'Caja enviada a papelera');
    expect(empty.deleted_at).not.toBeNull();
  });

  test('imprimir etiqueta abre la vista de impresión con QR', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes', 'Listado jerárquico');
    const popupPromise = page.waitForEvent('popup');
    await node(page, 'COC3').getByRole('button', { name: 'Imprimir etiqueta' }).click();
    const popup = await popupPromise;
    await expect(popup.locator('body')).toContainText('COC3');
    await expect(popup.locator('img')).toHaveAttribute('src', /qrserver\.com/);
  });

  test('ver caja abre su detalle', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes', 'Listado jerárquico');
    await node(page, 'HER2').getByRole('button', { name: 'Ver caja', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-herramientas$/);
    await expect(page.getByRole('heading', { name: 'Herramientas', level: 1 })).toBeVisible();
    void CASA;
  });
});

test.describe('Detalle de caja', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('muestra el contenido recursivo, el código y el token QR', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-garaje', 'Detalle recursivo de contenido');
    await expect(page.getByText('3 resultados')).toBeVisible();
    await expect(page.getByText('Código: GAR1')).toBeVisible();
    await expect(page.getByText('Token QR: qr-box-garaje')).toBeVisible();
    await page.getByRole('textbox', { name: 'Buscar dentro de esta caja' }).fill('taladr');
    await expect(page.getByText('1 resultados')).toBeVisible();
    await page.getByRole('button', { name: 'Limpiar' }).click();
    await expect(page.getByText('3 resultados')).toBeVisible();
  });

  test('las rutas enlazan a las cajas del camino', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-garaje', 'Taladro percutor');
    const card = page.getByRole('article').filter({ hasText: 'Taladro percutor' });
    await expect(card.getByRole('link', { name: 'Garaje' })).toHaveAttribute('href', '/app/boxes/box-garaje');
    await expect(card.getByRole('link', { name: 'Herramientas' })).toHaveAttribute('href', '/app/boxes/box-herramientas');
  });

  test('las acciones de la caja llevan al alta con la caja fijada', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/boxes/box-cocina', 'Sartén 28 cm');
    await page.getByRole('button', { name: 'Nuevo elemento' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new\?boxId=box-cocina$/);
    await page.goBack();
    await page.getByRole('button', { name: 'Añadir por foto' }).click();
    await expect(page).toHaveURL(/\/app\/items\/from-photo\?boxId=box-cocina&lockBox=1$/);
    await page.goBack();
    await page.getByRole('button', { name: 'Captura masiva' }).click();
    await expect(page).toHaveURL(/\/app\/batches\?boxId=box-cocina&lockBox=1$/);
  });

  test('ajustar stock y borrar un artículo desde la caja', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/boxes/box-herramientas', 'Juego de destornilladores');
    await page.getByRole('button', { name: 'Sumar una unidad a Juego de destornilladores' }).first().click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-destornilladores')!.stock).toBe(5);
    await itemAction(page, testInfo, 'Juego de destornilladores', 'Papelera');
    await confirmDestructive(page, nativeDialogs, /papelera/i);
    await expectToast(page, 'Artículo enviado a papelera');
    await expect(page.getByText('1 resultados')).toBeVisible();
  });

  test('una caja que no existe vuelve al árbol con aviso', async ({ page, api }) => {
    void api;
    await page.goto('/app/boxes/box-no-existe');
    await expectToast(page, 'No se pudo cargar la caja');
    await expect(page).toHaveURL(/\/app\/boxes$/);
  });
});
