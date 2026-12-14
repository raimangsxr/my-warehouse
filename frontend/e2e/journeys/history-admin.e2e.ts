import { CASA, chooseOption, confirmDestructive, expect, expectNoHorizontalOverflow, expectToast, test, visit } from '../support/fixtures';

test.describe('Papelera', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('restaurar un artículo y una caja', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/trash', 'Restaura cajas y artículos');
    await page.getByRole('article').filter({ hasText: 'Lámpara antigua' }).getByRole('button', { name: 'Restaurar' }).click();
    await expectToast(page, 'Artículo restaurado correctamente');
    expect(api.items.find((item) => item.id === 'item-lampara')!.deleted_at).toBeNull();
    await page.getByRole('article').filter({ hasText: 'Caja vieja' }).getByRole('button', { name: 'Restaurar' }).click();
    await expectToast(page, 'Caja restaurada correctamente');
    expect(api.boxes.find((box) => box.id === 'box-vieja')!.deleted_at).toBeNull();
    await expect(page.getByText(/No hay (cajas|artículos)/).first()).toBeVisible();
  });

  test('restaurar una caja cuyo padre está borrado lo explica', async ({ page, api }, testInfo) => {
    const parent = api.boxes.find((box) => box.id === 'box-garaje')!;
    parent.deleted_at = new Date().toISOString();
    api.boxes.find((box) => box.id === 'box-herramientas')!.deleted_at = parent.deleted_at;
    await visit(page, testInfo, '/app/trash', 'Restaura cajas y artículos');
    await page.getByRole('article').filter({ hasText: 'Herramientas' }).getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByText(/padre/i).first()).toBeVisible();
  });
});

test.describe('Actividad', () => {
  test('muestra los últimos eventos', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/activity', 'Eventos recientes');
    await expect(page.getByRole('article')).toHaveCount(2);
    await expect(page.getByText('item.created')).toBeVisible();
    expect(api.callsTo('GET', new RegExp(`^/warehouses/${CASA}/activity$`))[0].query.get('limit')).toBe('50');
  });

  test('sin eventos muestra el estado vacío', async ({ page, api, loginAs }, testInfo) => {
    api.activity.length = 0;
    await loginAs('ana');
    await visit(page, testInfo, '/app/activity', 'Eventos recientes');
    await expect(page.getByText('Sin actividad reciente.')).toBeVisible();
  });
});

test.describe('Conflictos', () => {
  test('resolver un conflicto manteniendo el servidor', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/conflicts', 'Conflictos de sync');
    await page.getByRole('button', { name: 'Actualizar' }).click();
    await expect(page.getByText('Sartén grande').first()).toBeVisible();
    await page.getByRole('button', { name: 'Mantener servidor' }).click();
    await expectToast(page, 'Conflicto resuelto correctamente');
    expect(api.callsTo('POST', /^\/sync\/resolve$/)[0].body).toMatchObject({ conflict_id: 'conflict-1', resolution: 'keep_server' });
    await expect(page.getByText('No hay conflictos abiertos.')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('resolver manteniendo el cliente', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/conflicts', 'Conflictos de sync');
    await page.getByRole('button', { name: 'Actualizar' }).click();
    await page.getByRole('button', { name: 'Mantener cliente' }).click();
    await expectToast(page, 'Conflicto resuelto correctamente');
    expect(api.callsTo('POST', /^\/sync\/resolve$/)[0].body).toMatchObject({ resolution: 'keep_client' });
  });
});

test.describe('Miembros', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('cambiar el rol de un miembro', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/members', 'Miembros y roles');
    const luis = page.locator('div, li, article').filter({ hasText: 'luis@example.com' }).filter({ has: page.getByRole('combobox', { name: 'Rol' }) }).last();
    await luis.locator('mat-form-field').click();
    await page.getByRole('option', { name: 'Administrador' }).click();
    await luis.getByRole('button', { name: 'Guardar rol' }).click();
    await expectToast(page, 'Rol actualizado correctamente');
    expect(api.roleOf('u-luis', CASA)).toBe('administrator');
  });

  test('no se puede dejar el almacén sin Administrador', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/members', 'Miembros y roles');
    const ana = page.locator('div, li, article').filter({ hasText: 'ana@example.com' }).filter({ has: page.getByRole('combobox', { name: 'Rol' }) }).last();
    await ana.locator('mat-form-field').click();
    await page.getByRole('option', { name: 'Contribuidor' }).click();
    await ana.getByRole('button', { name: 'Guardar rol' }).click();
    await expect(page.getByText(/al menos un Administrador/).first()).toBeVisible();
  });

  test('retirar a un miembro pide confirmación y no se ofrece para uno mismo', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/members', 'Miembros y roles');
    await expect(page.getByRole('button', { name: 'Retirar a Ana García' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Retirar a Luis Pérez' }).click();
    await confirmDestructive(page, nativeDialogs, /Luis Pérez/);
    await expectToast(page, 'Miembro retirado correctamente');
    expect(api.roleOf('u-luis', CASA)).toBeNull();
    await expect(page.getByRole('table')).toContainText('Eliminar el warehouse');
  });
});

test.describe('Configuración', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('guardar y probar el SMTP del almacén', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/settings', 'Email SMTP');
    await page.getByRole('textbox', { name: 'Host' }).fill('smtp.example.com');
    await page.getByRole('textbox', { name: 'Usuario' }).fill('mailer');
    await page.getByRole('textbox', { name: 'Password (vacío para mantener)' }).fill('secreto');
    await chooseOption(page, 'Encriptación', /SSL/);
    await page.getByRole('textbox', { name: 'From address' }).fill('inventario@example.com');
    await page.getByRole('button', { name: 'Guardar SMTP' }).click();
    await expectToast(page, /SMTP/);
    expect(api.smtp[CASA]).toMatchObject({ host: 'smtp.example.com', encryption_mode: 'ssl', has_password: true });
    await page.getByRole('textbox', { name: 'Email destino para test' }).fill('ana@example.com');
    await page.getByRole('button', { name: 'Test SMTP' }).click();
    await expectToast(page, 'Email de prueba enviado a ana@example.com');
  });

  test('configurar el LLM y reordenar los modelos', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/settings', 'LLM (Gemini)');
    await chooseOption(page, 'Idioma de salida', /Inglés|English/);
    await page.getByRole('textbox', { name: 'API key' }).fill('clave-api');
    await page.getByRole('button', { name: 'Mostrar API key' }).click();
    await page.getByRole('checkbox', { name: 'Auto-alias' }).uncheck();
    await page.getByRole('spinbutton', { name: 'Workers intake por lote' }).fill('6');
    await page.getByRole('button', { name: 'Bajar prioridad' }).first().click();
    await page.getByRole('button', { name: 'Guardar LLM' }).click();
    await expectToast(page, /LLM|guardad/i);
    expect(api.llm[CASA]).toMatchObject({
      language: 'en',
      auto_alias_enabled: false,
      intake_parallelism: 6,
      has_api_key: true,
      model_priority: ['gemini-3-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'],
    });
    await page.getByRole('button', { name: 'Restablecer orden por defecto' }).click();
    await expect(page.getByText(/1\s*Gemini 3\.1 Flash Lite/).first()).toBeVisible();
  });

  test('forzar sync y ver el estado offline', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/settings', 'Offline + Sync');
    await page.getByRole('button', { name: 'Forzar sync' }).click();
    await expect.poll(() => api.callsTo('GET', /^\/sync\/pull$/).length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Refrescar estado' }).click();
    await expect(page.getByText('Conflictos abiertos:').locator('..')).toContainText('1');
    await page.getByRole('button', { name: 'Ir a conflictos' }).click();
    await expect(page).toHaveURL(/\/app\/conflicts$/);
  });

  test('exportar descarga un JSON e importar muestra los recuentos', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/settings', 'Export / Import');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar JSON' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.json$/);
    const backup = { schema_version: 1, exported_at: '2026-12-01T00:00:00Z', warehouse: { id: CASA, name: 'Casa' }, boxes: [{}, {}], items: [{}], stock_movements: [] };
    await page.locator('input[type="file"]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await expectToast(page, 'Importación completada correctamente');
    await expect(page.getByText('Boxes: 2, Items: 1').filter({ visible: true }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });
});
