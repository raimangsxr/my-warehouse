import { accountAction, chooseOption, confirmDestructive, expect, expectNoHorizontalOverflow, expectToast, openItem, PASSWORD, test, TRASTERO, visit } from '../support/fixtures';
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
    await page.getByRole('textbox', { name: 'Nota destacada' }).fill('Estante azul');
    await expect(page.getByRole('textbox', { name: /Ubicación física/ })).toHaveCount(0);
    const tags = page.getByRole('textbox', { name: 'Etiquetas' });
    await tags.fill('iluminación');
    await tags.press('Enter');
    await tags.fill('camping,');
    await expect(page.getByRole('button', { name: 'Quitar camping' })).toBeVisible();
    const aliases = page.getByRole('textbox', { name: 'Alias' });
    await aliases.fill('frontal');
    await aliases.press('Enter');
    await expect(page.getByRole('button', { name: 'Quitar frontal' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo, 'item form');
    await create.click();
    await expectToast(page, 'Artículo creado correctamente');
    await expect(page).toHaveURL(/\/app\/home$/);
    expect(api.items.find((item) => item.name === 'Linterna')).toMatchObject({
      box_id: 'box-herramientas',
      description: 'Linterna frontal',
      highlight_note: 'Estante azul',
      tags: ['iluminación', 'camping'],
      aliases: ['frontal'],
    });
    expect(api.items.find((item) => item.name === 'Linterna')).not.toHaveProperty('physical_location');
  });

  test('crear, editar y consultar un artículo sin ubicación propia', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/items/new', 'Nuevo artículo');
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Artículo sin ubicación');
    await chooseOption(page, 'Caja', /Garaje > Herramientas/);
    await page.getByRole('textbox', { name: 'Descripción' }).fill('Prueba de detalle responsive');
    await expect(page.locator('.mw-form__fields > mat-form-field')).toHaveCount(4);
    await page.locator('input.mw-photo__file').setInputFiles(PHOTO);
    await expect(page.getByRole('img', { name: 'Foto de Artículo sin ubicación' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /Ubicación física/ })).toHaveCount(0);
    await expectNoHorizontalOverflow(page, testInfo, 'new item form');
    await page.getByRole('button', { name: 'Crear artículo' }).click();
    await expectToast(page, 'Artículo creado correctamente');

    const created = api.items.find((item) => item.name === 'Artículo sin ubicación')!;
    expect(created).toBeTruthy();
    expect(created).not.toHaveProperty('physical_location');
    await expect(page).toHaveURL(/\/app\/home$/);
    await expect(page.getByRole('button', { name: 'Abrir Artículo sin ubicación' })).toBeVisible();

    const firstDetail = await openItem(page, testInfo, 'Artículo sin ubicación');
    await expect(firstDetail).not.toContainText('Ubicación física');
    await firstDetail.getByRole('link', { name: 'Editar' }).click();
    await expect(page).toHaveURL(new RegExp(`/app/items/${created.id}$`));
    await expect(page.getByRole('textbox', { name: /Ubicación física/ })).toHaveCount(0);
    await expect(page.locator('.mw-form__fields > mat-form-field')).toHaveCount(4);
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Artículo editado');
    await page.getByRole('textbox', { name: 'Descripción' }).fill('Detalle actualizado sin campo de ubicación');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Artículo actualizado correctamente');
    expect(api.items.find((item) => item.id === created.id)).toMatchObject({
      name: 'Artículo editado',
      description: 'Detalle actualizado sin campo de ubicación',
    });
    await expect(page).toHaveURL(/\/app\/home$/);

    const photo = page.getByRole('button', { name: 'Foto de Artículo editado' });
    await photo.scrollIntoViewIfNeeded();
    await photo.click();
    const preview = page.getByLabel('Detalle de Artículo editado').first();
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('Detalle actualizado sin campo de ubicación');
    await expect(preview).not.toContainText('Ubicación física');
    await expectNoHorizontalOverflow(page, testInfo, 'item quick view');
    if (testInfo.project.name === 'desktop') {
      await page.keyboard.press('Escape');
      await page.mouse.move(1, 1);
    } else {
      await preview.getByRole('button', { name: 'Cerrar detalle de Artículo editado' }).click();
    }
    await expect(page.getByLabel('Detalle de Artículo editado')).toHaveCount(0);

    const editedDetail = await openItem(page, testInfo, 'Artículo editado');
    await expect(editedDetail).toContainText('Detalle actualizado sin campo de ubicación');
    await expect(editedDetail).not.toContainText('Ubicación física');
    await expectNoHorizontalOverflow(page, testInfo, 'item detail');
    if (testInfo.project.name === 'desktop') {
      await editedDetail.getByRole('button', { name: 'Cerrar detalle' }).click();
      await expect(page.locator('app-item-detail-panel')).toHaveCount(0);
    } else {
      await page.getByRole('button', { name: 'Volver a la lista' }).click();
      await expect(page).toHaveURL(/\/app\/home$/);
    }
  });

  test('crear, editar, borrar y mostrar una nota destacada en tarjeta, vista rápida y detalle', async ({ page, api }, testInfo) => {
    const note = 'Caja azul en balda superior del armario';
    await visit(page, testInfo, '/app/items/item-sarten', 'Editar artículo');
    await page.getByRole('textbox', { name: 'Nota destacada' }).fill(note);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Artículo actualizado correctamente');
    expect(api.items.find((item) => item.id === 'item-sarten')?.highlight_note).toBe(note);

    await visit(page, testInfo, '/app/home', 'Sartén 28 cm');
    const itemSurface = page.locator('app-item-row, app-item-card').filter({ hasText: 'Sartén 28 cm' }).first();
    const inlineOrOverlay = itemSurface.locator('mw-item-highlight-note .mw-highlight-note');
    await expect(inlineOrOverlay).toHaveText(note);
    await expect(inlineOrOverlay).toHaveAttribute('title', note);
    if (testInfo.project.name === 'desktop') {
      expect(await inlineOrOverlay.evaluate((element) => getComputedStyle(element).textOverflow)).toBe('ellipsis');
      await expect(inlineOrOverlay).toHaveClass(/mw-highlight-note--overlay/);
    } else {
      await expect(inlineOrOverlay).not.toHaveClass(/mw-highlight-note--overlay/);
    }
    await expectNoHorizontalOverflow(page, testInfo, 'highlight note on inventory surface');

    await itemSurface.getByRole('button', { name: 'Foto de Sartén 28 cm' }).click();
    const preview = page.getByLabel('Detalle de Sartén 28 cm').first();
    const previewNote = preview.locator('mw-item-highlight-note .mw-highlight-note');
    await expect(previewNote).toHaveText(note);
    await expect(previewNote).toHaveAttribute('aria-label', `Nota destacada: ${note}`);
    await expect(previewNote).toHaveClass(/mw-highlight-note--overlay/);
    await expectNoHorizontalOverflow(page, testInfo, 'highlight note in quick view');
    if (testInfo.project.name === 'desktop') {
      await page.keyboard.press('Escape');
      await page.mouse.move(1, 1);
    } else {
      await preview.getByRole('button', { name: 'Cerrar detalle de Sartén 28 cm' }).click();
    }
    await expect(page.getByLabel('Detalle de Sartén 28 cm')).toHaveCount(0);

    const detail = await openItem(page, testInfo, 'Sartén 28 cm');
    const detailNote = detail.locator('mw-item-highlight-note .mw-highlight-note');
    await expect(detailNote).toHaveText(note);
    await expect(detailNote).toHaveAttribute('title', note);
    await expect(detailNote).toHaveClass(/mw-highlight-note--overlay/);
    await expectNoHorizontalOverflow(page, testInfo, 'highlight note in item detail');
    await detail.getByRole('link', { name: 'Editar' }).click();
    await page.getByRole('textbox', { name: 'Nota destacada' }).fill('');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Artículo actualizado correctamente');
    expect(api.items.find((item) => item.id === 'item-sarten')?.highlight_note).toBeNull();
    await visit(page, testInfo, '/app/home', 'Sartén 28 cm');
    await expect(page.locator('mw-item-highlight-note')).toHaveCount(0);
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

  test('sin caja de contexto la caja empieza vacía y hay que elegirla', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/new', 'Nuevo artículo');
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Linterna');
    await expect(page.getByRole('combobox', { name: 'Caja' })).toContainText('Elige una caja');
    await expect(page.getByRole('button', { name: 'Crear artículo' })).toBeDisabled();
    await chooseOption(page, 'Caja', /Cocina/);
    await expect(page.getByRole('button', { name: 'Crear artículo' })).toBeEnabled();
  });

  test('con la caja fijada no se puede cambiar el tipo ni la caja', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/new?boxId=box-cocina&lockBox=1', 'Nuevo artículo');
    await expect(page.getByRole('radiogroup', { name: 'Tipo de elemento' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Caja' })).toContainText('Cocina');
    await page.getByRole('button', { name: 'Rellenar con una foto' }).click();
    await expect(page).toHaveURL(/\/app\/items\/from-photo\?boxId=box-cocina&lockBox=1$/);
  });

  test('desde una caja, la caja viene elegida pero se puede cambiar', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/new?boxId=box-cocina', 'Nuevo artículo');
    await expect(page.getByRole('combobox', { name: 'Caja' })).toContainText('Cocina');
    await chooseOption(page, 'Caja', /Garaje > Herramientas/);
    await expect(page.getByRole('combobox', { name: 'Caja' })).toContainText('Herramientas');
  });

  test('editar, borrar y restaurar un artículo', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/items/item-alargador', 'Editar artículo');
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Alargador 10 m');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Artículo actualizado correctamente');
    expect(api.items.find((item) => item.id === 'item-alargador')!.name).toBe('Alargador 10 m');
    await page.goto('/app/items/item-alargador');
    await expect(page.getByRole('button', { name: 'Restaurar' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Borrar' }).click();
    await confirmDestructive(page, nativeDialogs, /papelera/i);
    await expectToast(page, 'Artículo enviado a papelera');
    expect(api.items.find((item) => item.id === 'item-alargador')!.deleted_at).not.toBeNull();

    // A trashed item opens read-only with «Restaurar» and no «Borrar».
    await visit(page, testInfo, '/app/items/item-alargador', 'Este artículo está en la papelera');
    await expect(page.getByRole('button', { name: 'Borrar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await page.getByRole('button', { name: 'Restaurar' }).click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-alargador')!.deleted_at).toBeNull();
    await expect(page.getByRole('button', { name: 'Borrar' })).toBeVisible();
  });

  test('la foto se muestra como imagen y se puede quitar', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/items/item-sarten', 'Editar artículo');
    await expect(page.getByRole('img', { name: 'Foto de Sartén 28 cm' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'URL de la foto' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Usar una URL' }).click();
    await expect(page.getByRole('textbox', { name: 'URL de la foto' })).toHaveValue('');
    await page.getByRole('button', { name: 'Quitar foto' }).click();
    await expect(page.getByText('Sin foto')).toBeVisible();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Artículo actualizado correctamente');
    expect(api.items.find((item) => item.id === 'item-sarten')!.photo_url).toBeFalsy();
  });

  test('subir una foto desde el formulario valida el archivo y la muestra', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/item-alargador', 'Editar artículo');
    const file = page.locator('input.mw-photo__file');
    await file.setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
    await expect(page.getByRole('alert').filter({ hasText: 'Formato no soportado. Usa PNG, JPG, WEBP, HEIC o HEIF.' })).toBeVisible();
    await file.setInputFiles({ name: 'vacia.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
    await expect(page.getByRole('alert').filter({ hasText: 'La imagen seleccionada está vacía. Repite la captura.' })).toBeVisible();
    await file.setInputFiles(PHOTO);
    await expect(page.getByRole('img', { name: 'Foto de Alargador 5 m' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar foto' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'URL de la foto' })).toHaveCount(0);
  });

  test('un borrador de foto rellena el formulario con la confianza de la IA', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/from-photo', 'Añadir artículo por foto');
    await page.getByRole('button', { name: 'Elegir de galería' }).click();
    await page.locator('[data-testid="item-gallery-input"]').setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Analizar foto' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new/);
    await expect(page.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Linterna LED');
    await expect(page.getByText(/confianza 82%/)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Foto de Linterna LED' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'URL de la foto' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('Hacer foto en el alta individual conserva el flujo de análisis', async ({ page }, testInfo) => {
    await visit(page, testInfo, '/app/items/from-photo', 'Añadir artículo por foto');
    await page.getByRole('button', { name: 'Hacer foto' }).click();
    await page.locator('[data-testid="item-camera-input"]').setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Analizar foto' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new/);
    await expect(page.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Linterna LED');
    await expect(page.getByRole('img', { name: 'Foto de Linterna LED' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('si la IA falla, el alta se abre solo con la foto', async ({ page, api }, testInfo) => {
    api.fail('POST', /\/items\/draft-from-photo$/, 502, 'LLM unavailable');
    await visit(page, testInfo, '/app/items/from-photo?boxId=box-cocina&lockBox=1', 'Añadir artículo por foto');
    await page.getByRole('button', { name: 'Elegir de galería' }).click();
    await page.locator('[data-testid="item-gallery-input"]').setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Analizar foto' }).click();
    await expect(page).toHaveURL(/\/app\/items\/new\?boxId=box-cocina&lockBox=1/);
    await expect(page.getByRole('textbox', { name: 'Nombre' })).toHaveValue('');
    await expect(page.getByRole('img', { name: 'Foto del artículo' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Caja' })).toContainText('Cocina');
  });

  test('un archivo que no es imagen se rechaza en línea', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/items/from-photo', 'Añadir artículo por foto');
    await page.locator('[data-testid="item-gallery-input"]').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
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

  const manual = async (page: import('@playwright/test').Page, code: string) => {
    await page.getByRole('textbox', { name: 'Código de caja o token QR' }).fill(code);
    await page.getByRole('button', { name: 'Buscar caja' }).click();
  };

  test('un código leído muestra la caja encontrada con su ruta y acciones directas', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/scan', 'Escanear');
    await expect(page.getByRole('heading', { name: 'Escanear', level: 1 })).toBeVisible();
    await manual(page, 'her2');
    const card = page.getByRole('region', { name: 'Caja encontrada' });
    await expect(card).toContainText('Caja encontrada · HER2');
    await expect(card.getByRole('heading', { name: 'Herramientas' })).toBeVisible();
    await expect(card).toContainText('Garaje');
    await expect(card).toContainText('2 artículos');
    await expect(card.getByRole('link', { name: 'Nuevo lote aquí' })).toHaveAttribute('href', '/app/batches?boxId=box-herramientas&lockBox=1');
    await expect(page).toHaveURL(/\/app\/scan$/);
    await expectNoHorizontalOverflow(page, testInfo);
    await card.getByRole('link', { name: 'Abrir caja' }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-herramientas$/);
  });

  test('una caja de otro almacén cambia de almacén y lo indica', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/scan', 'Escanear');
    await manual(page, 'EST1');
    const card = page.getByRole('region', { name: 'Caja encontrada' });
    await expect(card).toContainText('Estantería');
    await expect(card).toContainText('Has cambiado al almacén «Trastero».');
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe('c0000000-0000-4000-8000-000000000002');
    await card.getByRole('link', { name: 'Abrir caja' }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-estanteria$/);
  });

  test('un código inexistente, ambiguo o ajeno explica el error sin salir de Escanear', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/scan', 'Escanear');
    await manual(page, 'NOPE');
    await expect(page.getByRole('alert').filter({ hasText: 'Código o QR no válido, o caja no encontrada.' })).toBeVisible();
    api.fail('GET', /^\/boxes\/resolve\//, 409, 'Ambiguous');
    await page.getByRole('button', { name: 'Buscar caja' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Ese código coincide con varias cajas accesibles' })).toBeVisible();
    api.fail('GET', /^\/boxes\/resolve\//, 403, 'Forbidden');
    await page.getByRole('button', { name: 'Buscar caja' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes.' })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/scan$/);
    await expect(page.getByRole('region', { name: 'Caja encontrada' })).toHaveCount(0);
  });

  test('las cajas escaneadas aparecen como recientes y se olvidan al cerrar sesión', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/scan', 'Escanear');
    await expect(page.getByText('Las cajas que identifiques aparecerán aquí para volver a ellas.')).toBeVisible();
    for (const code of ['GAR1', 'COC3', 'HER2']) {
      await manual(page, code);
      await expect(page.getByRole('region', { name: 'Caja encontrada' })).toContainText(`Caja encontrada · ${code}`);
    }
    const recent = page.getByRole('region', { name: 'Escaneadas recientemente' }).getByRole('link');
    await expect(recent).toHaveCount(3);
    await expect(recent.first()).toContainText('Herramientas');
    await expect(recent.first()).toContainText(/HER2 · ahora mismo/);
    await page.reload();
    await expect(recent).toHaveCount(3);
    await recent.filter({ hasText: 'Cocina' }).click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-cocina$/);
    await accountAction(page, testInfo, 'Cerrar sesión');
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('mw_recent_scans:')))).toEqual([]);
  });

  test('un enlace externo abre el detalle de la caja y su contenido', async ({ page, api }, testInfo) => {
    void api;
    await page.goto('/app/scan/qr-box-garaje');
    await expect(page).toHaveURL(/\/app\/boxes\/box-garaje$/);
    await expect(page.getByRole('heading', { name: 'Garaje', level: 1 })).toBeVisible();
    await expect(page.getByText('Alargador 5 m')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);

    await page.goto('/app/scan?token=qr-box-cocina');
    await expect(page).toHaveURL(/\/app\/boxes\/box-cocina$/);
    await expect(page.getByRole('heading', { name: 'Cocina', level: 1 })).toBeVisible();
    await expect(page.getByText('Sartén 28 cm')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('la cámara interna acepta una etiqueta nueva y la entrada manual mantiene el token antiguo', async ({ page, api }, testInfo) => {
    void api;
    await page.addInitScript(() => {
      class TestBarcodeDetector {
        async detect() {
          return [{ rawValue: `${window.location.origin}/app/scan/qr-box-cocina` }];
        }
      }
      Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: TestBarcodeDetector });
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: async () => new MediaStream(), enumerateDevices: async () => [] },
      });
    });
    await visit(page, testInfo, '/app/scan', 'Escanear');

    await manual(page, 'qr-box-garaje');
    await expect(page.getByRole('region', { name: 'Caja encontrada' })).toContainText('Caja encontrada · GAR1');
    await page.getByRole('button', { name: 'Iniciar cámara' }).click();
    const result = page.getByRole('region', { name: 'Caja encontrada' });
    await expect(result).toContainText('Caja encontrada · COC3');
    await expect(result.getByRole('link', { name: 'Abrir caja' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('un QR de otro almacén accesible selecciona ese almacén antes de abrir el detalle', async ({ page, api }, testInfo) => {
    void api;
    await page.goto('/app/scan/qr-box-estanteria');
    await expect(page).toHaveURL(/\/app\/boxes\/box-estanteria$/);
    await expect(page.getByRole('heading', { name: 'Estantería', level: 1 })).toBeVisible();
    await expect(page.getByText('Bicicleta')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe(TRASTERO);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('un QR sin acceso o borrado muestra un error sin datos de la caja', async ({ page, api }, testInfo) => {
    const membership = api.memberships.findIndex((entry) => entry.user_id === 'u-ana' && entry.warehouse_id === TRASTERO);
    expect(membership).toBeGreaterThanOrEqual(0);
    api.memberships.splice(membership, 1);
    await page.goto('/app/scan/qr-box-estanteria');
    await expect(page.getByRole('alert')).toContainText('No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes.');
    await expect(page.getByRole('heading', { name: 'Estantería' })).toHaveCount(0);

    await page.goto('/app/scan/qr-missing-box');
    await expect(page.getByRole('alert')).toContainText('Código o QR no válido, o caja no encontrada.');
    await expect(page.getByRole('heading', { name: 'Caja privada' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('sin escaneo nativo la cámara indica usar el código manual', async ({ page, api }, testInfo) => {
    void api;
    await page.addInitScript(() => {
      delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    });
    await visit(page, testInfo, '/app/scan', 'Escanear');
    await page.getByRole('button', { name: 'Iniciar cámara' }).click();
    await expect(page.getByText(/no soporta BarcodeDetector/).first()).toBeVisible();
  });
});

test.describe('Apertura externa sin sesión', () => {
  test('conserva el QR durante el login y abre el contenido del detalle', async ({ page, api }, testInfo) => {
    void api;
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.removeItem('mw_access_token');
      localStorage.removeItem('mw_refresh_token');
      localStorage.removeItem('mw_selected_warehouse_id');
    });

    await page.goto('/app/scan/qr-box-garaje');
    await expect(page).toHaveURL(/\/login\?redirect=/);
    await page.getByLabel('Email').fill('ana@example.com');
    await page.getByLabel('Contraseña').fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page).toHaveURL(/\/app\/boxes\/box-garaje$/);
    await expect(page.getByRole('heading', { name: 'Garaje', level: 1 })).toBeVisible();
    await expect(page.getByText('Alargador 5 m')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });
});
