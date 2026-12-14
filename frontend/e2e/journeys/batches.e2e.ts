import { chooseOption, confirmDestructive, expect, expectNoHorizontalOverflow, expectToast, test, visit } from '../support/fixtures';
import { PHOTO } from '../support/files';

test.describe('Lotes', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('el listado muestra nombre, caja, estado, antigüedad y recuentos', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/batches', 'Listado de lotes');
    await expect(page.getByText('2 lotes cargados')).toBeVisible();
    const ferreteria = page.getByRole('article').filter({ hasText: 'Compra ferretería' });
    await expect(ferreteria).toContainText('Caja: Herramientas');
    await expect(ferreteria).toContainText('Revisión');
    await expect(ferreteria).toContainText(/hace 2 día/);
    await expect(page.getByRole('article').filter({ hasText: 'Lote sin nombre' })).toBeVisible();
    await page.getByRole('button', { name: 'Actualizar listado' }).click();
    await expect.poll(() => api.callsTo('GET', /\/intake\/batches$/).length).toBeGreaterThan(1);
    expect(api.callsTo('GET', /\/intake\/batches$/)[0].query.get('include_committed')).toBe('true');
  });

  test('crear un lote abre su detalle', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches', 'Nuevo lote');
    await chooseOption(page, 'Caja destino', /Cocina/);
    await page.getByRole('textbox', { name: 'Nombre del lote (opcional)' }).fill('Menaje');
    await page.getByRole('button', { name: 'Crear lote' }).click();
    await expectToast(page, 'Lote creado');
    const created = api.batches.find((batch) => batch.name === 'Menaje')!;
    expect(created.target_box_id).toBe('box-cocina');
    await expect(page).toHaveURL(new RegExp(`/app/batches/${created.id}$`));
  });

  test('eliminar un lote pide confirmación', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/batches', 'Lote sin nombre');
    await page.getByRole('article').filter({ hasText: 'Lote sin nombre' }).getByRole('button', { name: 'Eliminar lote' }).click();
    await confirmDestructive(page, nativeDialogs, /Eliminar el lote/i);
    await expectToast(page, 'Lote eliminado');
    expect(api.batches.some((batch) => batch.id === 'batch-vacio')).toBe(false);
  });

  test('la caja fijada desde una caja cambia el texto de volver', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/batches?boxId=box-cocina&lockBox=1', 'Nuevo lote');
    await expect(page.getByRole('link', { name: 'Volver a la caja' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Caja destino' })).toContainText('Cocina');
  });

  test('?batchId y la ruta antigua redirigen', async ({ page, api }) => {
    void api;
    await page.goto('/app/batches?batchId=batch-ferreteria');
    await expect(page).toHaveURL(/\/app\/batches\/batch-ferreteria$/);
    await page.goto('/app/items/intake-batch');
    await expect(page).toHaveURL(/\/app\/batches$/);
  });
});

test.describe('Detalle de lote', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('el tablero agrupa por estado y abre el primer borrador con error', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    for (const column of ['Nuevo', 'Procesado', 'Error', 'Guardado']) {
      await expect(page.getByRole('heading', { name: column, level: 2 })).toBeVisible();
    }
    await expect(page.getByText('No se pudo analizar la foto').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marcar como procesado' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('editar un borrador procesado y ajustar su cantidad', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await page.getByRole('button', { name: /^Martillo/ }).first().click();
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Martillo grande');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expectToast(page, 'Artículo actualizado');
    expect(api.drafts.find((draft) => draft.id === 'draft-martillo')!.name).toBe('Martillo grande');
    await page.getByRole('button', { name: 'Incrementar cantidad de Martillo grande', exact: true }).first().click();
    await expect.poll(() => api.drafts.find((draft) => draft.id === 'draft-martillo')!.quantity).toBe(2);
  });

  test('marcar como procesado un borrador con error exige nombre', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Nivel de burbuja');
    await page.getByRole('button', { name: 'Marcar como procesado' }).click();
    await expectToast(page, 'Artículo marcado como procesado');
    expect(api.drafts.find((draft) => draft.id === 'draft-error')).toMatchObject({ name: 'Nivel de burbuja', status: 'ready' });
  });

  test('reprocesar errores relanza solo los fallidos', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await page.getByRole('button', { name: 'Reprocesar errores' }).click();
    await expect.poll(() => api.callsTo('POST', /\/start$/).at(-1)?.body).toEqual({ retry_errors: true });
  });

  test('borrar un borrador pide confirmación', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await page.getByRole('button', { name: 'Eliminar artículo' }).click();
    await confirmDestructive(page, nativeDialogs, /del lote/i);
    await expectToast(page, 'Artículo eliminado del lote');
    expect(api.drafts.some((draft) => draft.id === 'draft-error')).toBe(false);
  });

  test('guardar procesados crea los artículos en la caja', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await page.getByRole('button', { name: 'Guardar procesados' }).click();
    await expectToast(page, /Se guardaron 1 artículo/);
    expect(api.items.some((item) => item.name === 'Martillo' && item.box_id === 'box-herramientas')).toBe(true);
  });

  test('añadir fotos las sube y crea borradores nuevos', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-vacio', 'Lote sin nombre');
    await page.locator('input[type="file"]').first().setInputFiles([PHOTO, { ...PHOTO, name: 'foto-2.png' }]);
    await expect.poll(() => api.callsTo('POST', /\/intake\/batches\/batch-vacio\/photos$/).length, { timeout: 15_000 }).toBe(2);
    await expect.poll(() => api.drafts.filter((draft) => draft.batch_id === 'batch-vacio').length).toBe(2);
  });

  test('eliminar el lote vuelve al listado', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await page.getByRole('group', { name: 'Acciones del lote' }).getByRole('button', { name: 'Eliminar lote' }).click();
    await confirmDestructive(page, nativeDialogs, /Eliminar el lote/i);
    await expectToast(page, 'Lote eliminado');
    await expect(page).toHaveURL(/\/app\/batches$/);
    expect(api.batches.some((batch) => batch.id === 'batch-ferreteria')).toBe(false);
  });
});
