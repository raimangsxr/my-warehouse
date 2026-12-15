import { confirmDestructive, expect, expectNoHorizontalOverflow, expectToast, test, visit } from '../support/fixtures';
import { PHOTO } from '../support/files';
import type { Locator, Page } from '@playwright/test';

const AI_UNCONFIGURED = 'No hay API key de IA configurada para procesar el lote.';

/** Opens a draft from the grid: selects it in the side editor on desktop, opens the sheet on phones. */
async function openDraft(page: Page, name: RegExp): Promise<Locator> {
  await page.getByRole('list').getByRole('button', { name }).first().click();
  const editor = page.locator('app-draft-editor').filter({ visible: true });
  await expect(editor).toBeVisible();
  return editor;
}

const saveBar = (page: Page) => page.locator('footer.br__savebar');
const saveButton = (page: Page) => saveBar(page).getByRole('button');

/** WCAG contrast ratio between an element's text colour and its background. */
async function contrastOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const luminance = (value: string) => {
      const [r, g, b] = channels(value).map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [light, dark] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  });
}

test.describe('Lotes', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('el listado muestra nombre, caja, estado, antigüedad y recuentos', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches', 'Listado de lotes');
    await expect(page.getByText('2 lotes cargados')).toBeVisible();
    const ferreteria = page.getByRole('article').filter({ hasText: 'Compra ferretería' });
    await expect(ferreteria).toContainText('Caja: Herramientas');
    await expect(ferreteria).toContainText('Revisión');
    await expect(ferreteria).toContainText(/Creado (anteayer|hace 2 días)/);
    await expect(ferreteria.getByRole('list', { name: 'Borradores por estado' })).toContainText('Listos: 1');
    await expect(ferreteria.getByRole('list', { name: 'Borradores por estado' })).toContainText('Sin identificar: 1');
    await expect(ferreteria.getByRole('list', { name: 'Borradores por estado' })).toContainText('Guardados: 1');
    await expect(page.getByRole('article').filter({ hasText: 'Lote sin nombre' })).toBeVisible();
    await page.getByRole('button', { name: 'Actualizar listado' }).click();
    await expect.poll(() => api.callsTo('GET', /\/intake\/batches$/).length).toBeGreaterThan(1);
    expect(api.callsTo('GET', /\/intake\/batches$/)[0].query.get('include_committed')).toBe('true');
    await ferreteria.getByRole('link', { name: 'Abrir lote Compra ferretería' }).click();
    await expect(page).toHaveURL(/\/app\/batches\/batch-ferreteria$/);
  });

  test('crear un lote abre su detalle', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches', 'Nuevo lote');
    const select = page.getByRole('combobox', { name: 'Caja destino' });
    await select.selectOption({ label: 'Cocina' });
    await page.getByRole('textbox', { name: 'Nombre del lote (opcional)' }).fill('Menaje');
    await page.getByRole('button', { name: 'Crear lote' }).click();
    await expectToast(page, 'Lote creado');
    const created = api.batches.find((batch) => batch.name === 'Menaje')!;
    expect(created.target_box_id).toBe('box-cocina');
    await expect(page).toHaveURL(new RegExp(`/app/batches/${created.id}$`));
    await expect(page.getByText('Todavía no hay artículos en este lote.')).toBeVisible();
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
    await expect(page.getByRole('link', { name: 'Volver a la caja' })).toHaveAttribute('href', '/app/boxes/box-cocina');
    const select = page.getByRole('combobox', { name: 'Caja destino' });
    await expect(select).toBeDisabled();
    await expect(select.locator('option:checked')).toHaveText('Cocina');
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

  test('la revisión muestra los pasos, filtra por estado y abre un borrador', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await expect(page.getByRole('list', { name: 'Pasos del lote' })).toContainText('2 · Revisar');
    await expect(page.getByText('Destino:')).toContainText('Herramientas');
    const filters = page.getByRole('group', { name: 'Filtrar por estado' });
    for (const [label, count] of [['Todos', 3], ['Procesando', 0], ['Listos', 1], ['Revisar', 0], ['Sin identificar', 1], ['Guardados', 1]] as const) {
      await expect(filters.getByRole('button', { name: new RegExp(`^${label} ${count}$`) })).toBeVisible();
    }
    await filters.getByRole('button', { name: /^Listos/ }).click();
    await expect(filters.getByRole('button', { name: /^Listos/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Martillo, Listo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sierra, Guardado' })).toHaveCount(0);
    await filters.getByRole('button', { name: /^Todos/ }).click();
    const editor = await openDraft(page, /^Sin nombre, Sin identificar$/);
    await expect(editor.getByRole('alert')).toContainText('No se pudo analizar la foto');
    await expect(editor.getByRole('button', { name: 'Marcar como listo' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('un único aviso agrupa los fallos de IA, con acceso a Ajustes y reprocesado', async ({ page, api }, testInfo) => {
    const failed = api.drafts.find((draft) => draft.id === 'draft-error')!;
    failed.error_message = AI_UNCONFIGURED;
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    const notice = page.getByRole('status').filter({ hasText: 'La IA no está configurada' });
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText('1 foto no se pudo identificar');
    await expect(notice.getByRole('link', { name: 'Configurar IA' })).toHaveAttribute('href', '/app/settings#ia');
    await expect(page.locator('.br__card').getByText(AI_UNCONFIGURED)).toHaveCount(0);
    await notice.getByRole('button', { name: 'Reprocesar 1 foto' }).click();
    await expect.poll(() => api.callsTo('POST', /\/start$/).at(-1)?.body).toEqual({ retry_errors: true });
    await expect(page.getByRole('status').filter({ hasText: 'La IA no está configurada' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('editar un borrador listo y ajustar su cantidad', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    const editor = await openDraft(page, /^Martillo, Listo$/);
    await editor.getByRole('textbox', { name: 'Nombre' }).fill('Martillo grande');
    await editor.getByRole('button', { name: 'Guardar cambios' }).click();
    await expectToast(page, 'Artículo actualizado');
    expect(api.drafts.find((draft) => draft.id === 'draft-martillo')!.name).toBe('Martillo grande');
    await editor.getByRole('button', { name: 'Sumar una unidad a Martillo grande' }).click();
    await expect.poll(() => api.drafts.find((draft) => draft.id === 'draft-martillo')!.quantity).toBe(2);
  });

  test('completar a mano un borrador sin identificar exige nombre y lo pasa a Listo', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    const editor = await openDraft(page, /^Sin nombre, Sin identificar$/);
    await editor.getByRole('button', { name: 'Marcar como listo' }).click();
    await expectToast(page, 'El nombre es obligatorio para marcar el artículo como listo.');
    await editor.getByRole('textbox', { name: 'Nombre' }).fill('Nivel de burbuja');
    await editor.getByRole('button', { name: 'Marcar como listo' }).click();
    await expectToast(page, 'Artículo marcado como listo');
    expect(api.drafts.find((draft) => draft.id === 'draft-error')).toMatchObject({ name: 'Nivel de burbuja', status: 'ready' });
    await expect(saveButton(page)).toHaveText(/Guardar los 2 artículos en Herramientas/);
  });

  test('borrar un borrador pide confirmación', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    const editor = await openDraft(page, /^Sin nombre, Sin identificar$/);
    await editor.getByRole('button', { name: 'Eliminar del lote' }).click();
    await confirmDestructive(page, nativeDialogs, /del lote/i);
    await expectToast(page, 'Artículo eliminado del lote');
    expect(api.drafts.some((draft) => draft.id === 'draft-error')).toBe(false);
  });

  test('guardado parcial: ámbar legible, guarda los listos y deja el resto en el lote', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await expect(saveBar(page)).toHaveAttribute('data-mode', 'partial');
    await expect(saveBar(page)).toContainText('1 de 2 listos');
    await expect(saveBar(page)).toContainText('1 borrador requiere atención y se quedará en el lote.');
    await expect(saveButton(page)).toHaveText(/Guardar 1 de 2 \(parcial\)/);
    expect(await contrastOf(saveButton(page))).toBeGreaterThanOrEqual(4.5);
    await saveButton(page).click();
    await expectToast(page, 'Se guardaron 1 artículo en Herramientas.');
    expect(api.items.some((item) => item.name === 'Martillo' && item.box_id === 'box-herramientas')).toBe(true);
    expect(api.drafts.find((draft) => draft.id === 'draft-error')!.status).toBe('error');
    await expect(saveBar(page)).toHaveAttribute('data-mode', 'none');
    await expect(saveButton(page)).toBeDisabled();
    await expect(saveButton(page)).toHaveText(/Nada listo para guardar/);
  });

  test('todo listo: verde con el número de artículos y la caja', async ({ page, api }, testInfo) => {
    api.drafts.find((draft) => draft.id === 'draft-error')!.status = 'rejected';
    await visit(page, testInfo, '/app/batches/batch-ferreteria', 'Compra ferretería');
    await expect(saveBar(page)).toHaveAttribute('data-mode', 'complete');
    await expect(saveButton(page)).toHaveText(/Guardar el artículo en Herramientas/);
    await expect(saveBar(page)).toContainText('Todo revisado.');
    expect(await contrastOf(saveButton(page))).toBeGreaterThanOrEqual(4.5);
    await saveButton(page).click();
    await expectToast(page, 'Se guardaron 1 artículo en Herramientas.');
    await expect(page.getByRole('list', { name: 'Pasos del lote' }).locator('[aria-current="step"]')).toContainText('3 · Guardar');
  });

  test('añadir fotos las sube en orden, lanza su procesamiento y crea borradores', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-vacio', 'Lote sin nombre');
    await expect(page.getByRole('list', { name: 'Pasos del lote' }).locator('[aria-current="step"]')).toContainText('1 · Capturar');
    await page.locator('input[type="file"]').first().setInputFiles([PHOTO, { ...PHOTO, name: 'foto-2.png' }]);
    await expect.poll(() => api.callsTo('POST', /\/intake\/batches\/batch-vacio\/photos$/).length, { timeout: 15_000 }).toBe(2);
    await expect.poll(() => api.callsTo('POST', /\/intake\/batches\/batch-vacio\/start$/).map((call) => call.body)).toEqual([{ retry_errors: false }]);
    await expect(page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /^Listos 2$/ })).toBeVisible();
    await expect(saveButton(page)).toHaveText(/Guardar los 2 artículos en Cocina/);
  });

  test('sin clave de IA las fotos subidas acaban en un único aviso, no en «Procesando» para siempre', async ({ page, api }, testInfo) => {
    api.aiUnconfigured = true;
    await visit(page, testInfo, '/app/batches/batch-vacio', 'Lote sin nombre');
    await page.locator('input[type="file"]').first().setInputFiles([PHOTO, { ...PHOTO, name: 'foto-2.png' }]);
    const notice = page.getByRole('status').filter({ hasText: 'La IA no está configurada' });
    await expect(notice).toContainText('2 fotos no se pudieron identificar');
    await expect(page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /^Sin identificar 2$/ })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /^Procesando 0$/ })).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();
    expect(api.callsTo('POST', /\/intake\/batches\/batch-vacio\/start$/)).toHaveLength(1);
    await expectNoHorizontalOverflow(page, testInfo);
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
