import { chooseOption, confirmDestructive, expect, expectNoHorizontalOverflow, expectToast, test, visit } from '../support/fixtures';
import { PHOTO } from '../support/files';

test.describe('Formulario de artículo', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('crear un artículo con todos los campos', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/items/new', 'Nuevo artículo');
    const create = page.getByRole('button', { name: 'Crear artículo' });
    await expect(create).toBeDisabled();
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Linterna');
    await chooseOption(page, 'Caja', /Garaje > Herramientas/);
    await page.getByRole('textbox', { name: 'Descripción' }).fill('Linterna frontal');
    await page.getByRole('textbox', { name: 'Ubicación física' }).fill('Cajón 2');
    await page.getByRole('textbox', { name: 'Tags (coma separada)' }).fill('iluminación, camping');
    await page.getByRole('textbox', { name: 'Aliases (coma separada)' }).fill('frontal');
    await create.click();
    await expectToast(page, 'Artículo creado correctamente');
    await expect(page).toHaveURL(/\/app\/home$/);
    expect(api.items.find((item) => item.name === 'Linterna')).toMatchObject({
      box_id: 'box-herramientas',
      description: 'Linterna frontal',
      physical_location: 'Cajón 2',
      tags: ['iluminación', 'camping'],
      aliases: ['frontal'],
    });
  });

  test('crear una caja desde el selector de tipo', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/items/new?type=box', 'Caja');
    await page.getByRole('radio', { name: 'Caja' }).check();
    await page.getByRole('textbox', { name: /Nombre/ }).first().fill('Estante alto');
    await page.getByRole('button', { name: /Crear caja/ }).click();
    await expectToast(page, 'Caja creada correctamente');
    const created = api.boxes.find((box) => box.name === 'Estante alto')!;
    await expect(page).toHaveURL(new RegExp(`/app/boxes/${created.id}$`));
  });

  test('con la caja fijada no se puede cambiar el tipo ni la caja', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/new?boxId=box-cocina&lockBox=1', 'Nuevo artículo');
    await expect(page.getByRole('radiogroup', { name: 'Tipo de elemento' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Caja' })).toContainText('Cocina');
  });

  test('editar, borrar y restaurar un artículo', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/items/item-alargador', 'Editar artículo');
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Alargador 10 m');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Artículo actualizado correctamente');
    expect(api.items.find((item) => item.id === 'item-alargador')!.name).toBe('Alargador 10 m');
    await page.goto('/app/items/item-alargador');
    await page.getByRole('button', { name: 'Borrar' }).click();
    await confirmDestructive(page, nativeDialogs, /papelera/i);
    await expectToast(page, 'Artículo enviado a papelera');
    expect(api.items.find((item) => item.id === 'item-alargador')!.deleted_at).not.toBeNull();
  });

  test('un borrador de foto rellena el formulario con la confianza de la IA', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/from-photo', 'Añadir artículo por foto');
    await page.locator('input[type="file"]').setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Analizar foto' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new/);
    await expect(page.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Linterna LED');
    await expect(page.getByText(/confianza 82%/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'URL foto' })).toHaveValue(/\/media\/.+\/photos\/upload-\d+\.png$/);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('si la IA falla, el alta se abre solo con la foto', async ({ page, api }, testInfo) => {
    api.fail('POST', /\/items\/draft-from-photo$/, 502, 'LLM unavailable');
    await visit(page, testInfo, '/app/items/from-photo?boxId=box-cocina&lockBox=1', 'Añadir artículo por foto');
    await page.locator('input[type="file"]').setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Analizar foto' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new\?boxId=box-cocina&lockBox=1/);
    await expect(page.getByRole('textbox', { name: 'Nombre' })).toHaveValue('');
    await expect(page.getByRole('textbox', { name: 'URL foto' })).toHaveValue(/upload-\d+\.png$/);
  });

  test('un archivo que no es imagen se rechaza en línea', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/from-photo', 'Añadir artículo por foto');
    await page.locator('input[type="file"]').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
    await expect(page.getByText(/formato|imagen|tipo de archivo/i).first()).toBeVisible();
  });

  test('cancelar vuelve a la caja de origen', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/from-photo?boxId=box-cocina&lockBox=1', 'Añadir artículo por foto');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-cocina$/);
  });
});

test.describe('Escanear', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('abrir una caja por su código', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/scan', 'Escáner QR');
    await page.getByRole('textbox', { name: 'Código de caja o token QR' }).fill('coc3');
    await page.getByRole('button', { name: 'Abrir caja' }).click();
    await expectToast(page, 'Caja COC3 resuelta');
    await expect(page).toHaveURL(/\/app\/boxes\/box-cocina$/);
  });

  test('una caja de otro almacén cambia de almacén', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/scan', 'Escáner QR');
    await page.getByRole('textbox', { name: 'Código de caja o token QR' }).fill('EST1');
    await page.getByRole('button', { name: 'Abrir caja' }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-estanteria$/);
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe('c0000000-0000-4000-8000-000000000002');
  });

  test('un código inexistente o ambiguo explica el error', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/scan', 'Escáner QR');
    await page.getByRole('textbox', { name: 'Código de caja o token QR' }).fill('NOPE');
    await page.getByRole('button', { name: 'Abrir caja' }).click();
    await expect(page.getByText('Código o QR no válido, o caja no encontrada.').first()).toBeVisible();
    api.fail('GET', /^\/boxes\/resolve\//, 409, 'Ambiguous');
    await page.getByRole('button', { name: 'Abrir caja' }).click();
    await expect(page.getByText('Ese código coincide con varias cajas accesibles').first()).toBeVisible();
    api.fail('GET', /^\/boxes\/resolve\//, 403, 'Forbidden');
    await page.getByRole('button', { name: 'Abrir caja' }).click();
    await expect(page.getByText('No tienes acceso al warehouse de esta caja.').first()).toBeVisible();
  });

  test('un enlace de QR se resuelve automáticamente', async ({ page, api }) => {
    void api;
    await page.goto('/app/scan/qr-box-garaje');
    await expect(page).toHaveURL(/\/app\/boxes\/box-garaje$/);
    await page.goto('/app/scan?token=qr-box-cocina');
    await expect(page).toHaveURL(/\/app\/boxes\/box-cocina$/);
  });

  test('sin escaneo nativo la cámara indica usar el código manual', async ({ page, api }, testInfo) => {
    void api;
    await page.addInitScript(() => {
      delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    });
    await visit(page, testInfo, '/app/scan', 'Escáner QR');
    await page.getByRole('button', { name: 'Iniciar cámara' }).click();
    await expect(page.getByText(/no soporta BarcodeDetector/).first()).toBeVisible();
  });
});
