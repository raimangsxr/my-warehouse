import { CASA, chooseOption, confirmDestructive, expect, expectNoHorizontalOverflow, expectNoNativeDialogs, expectToast, isMobileProject, openItem, test, visit } from '../support/fixtures';

test.describe('Papelera', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('separa artículos y cajas con su origen y cuándo se borraron', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/trash', 'Lámpara antigua');
    await expect(page.getByRole('tab', { name: /Artículos\s*1/ })).toHaveAttribute('aria-selected', 'true');
    const lamp = page.getByRole('listitem').filter({ hasText: 'Lámpara antigua' });
    await expect(lamp).toContainText('En Garaje');
    await expect(lamp).toContainText(/Borrado (hace|ayer|anteayer)/);
    await page.getByRole('tab', { name: /Cajas\s*1/ }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Caja vieja' })).toContainText(/Borrado (hace|ayer|anteayer)/);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('restaurar varios artículos y deshacer los devuelve a la papelera', async ({ page, api }, testInfo) => {
    api.items.find((entry) => entry.id === 'item-alargador')!.deleted_at = new Date().toISOString();
    await visit(page, testInfo, '/app/trash', 'Lámpara antigua');
    await page.getByRole('searchbox', { name: 'Buscar en la papelera' }).fill('lamp');
    await expect(page.getByRole('listitem').filter({ hasText: 'Alargador 5 m' })).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Buscar en la papelera' }).fill('');
    await page.getByRole('checkbox', { name: 'Seleccionar todo' }).check();
    await page.getByRole('button', { name: 'Restaurar seleccionados (2)' }).click();
    await expectToast(page, '2 artículos restaurados');
    await expect.poll(() => api.items.filter((entry) => ['item-lampara', 'item-alargador'].includes(entry.id) && !entry.deleted_at).length).toBe(2);
    await expect(page.getByText('No hay artículos en la papelera')).toBeVisible();
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect.poll(() => api.items.filter((entry) => ['item-lampara', 'item-alargador'].includes(entry.id) && !!entry.deleted_at).length).toBe(2);
    await expect(page.getByRole('listitem').filter({ hasText: 'Lámpara antigua' })).toBeVisible();
  });

  test('restaurar una caja cuyo padre está borrado lo explica', async ({ page, api }, testInfo) => {
    const parent = api.boxes.find((entry) => entry.id === 'box-garaje')!;
    parent.deleted_at = new Date().toISOString();
    api.boxes.find((entry) => entry.id === 'box-herramientas')!.deleted_at = parent.deleted_at;
    await visit(page, testInfo, '/app/trash', 'Lámpara antigua');
    await page.getByRole('tab', { name: /Cajas/ }).click();
    await page.getByRole('button', { name: 'Restaurar Herramientas' }).click();
    await expect(page.getByText('Su caja padre «Garaje» está en la papelera: restáurala primero.')).toBeVisible();
    expect(api.boxes.find((entry) => entry.id === 'box-herramientas')!.deleted_at).not.toBeNull();
  });
});

test.describe('Actividad', () => {
  test('cuenta quién hizo qué en frases agrupadas por día', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/activity', 'Luis Pérez sumó 1 unidad a Juego de destornilladores (ahora 4)');
    await expect(page.getByText('Luis Pérez movió Taladro percutor de Garaje a Herramientas')).toBeVisible();
    await expect(page.getByText('Ana García dio de alta Taladro percutor')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ayer' })).toBeVisible();
    await expect(page.getByText('item.created')).toHaveCount(0);
    await expect(page.getByText('u-ana')).toHaveCount(0);
    expect(api.callsTo('GET', new RegExp(`^/warehouses/${CASA}/activity$`))[0].query.get('limit')).toBe('50');
    await page.getByRole('link', { name: /Juego de destornilladores/ }).click();
    await expect(page).toHaveURL(/\/app\/items\/item-destornilladores\/view$/);
  });

  test('filtra por tipo y persona en el servidor y busca en las frases', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/activity', 'Ana García dio de alta Taladro percutor');
    await page.getByRole('button', { name: 'Movimientos', exact: true }).click();
    await expect.poll(() => api.callsTo('GET', /\/activity$/).at(-1)?.query.get('event_group')).toBe('move');
    await expect(page.getByText(/Taladro percutor de Garaje a Herramientas/)).toBeVisible();
    await expect(page.getByText('Ana García dio de alta Taladro percutor')).toHaveCount(0);
    await page.getByRole('button', { name: 'Todo', exact: true }).click();
    await page.getByRole('combobox', { name: 'Persona' }).selectOption({ label: 'Ana García' });
    await expect.poll(() => api.callsTo('GET', /\/activity$/).at(-1)?.query.get('actor_user_id')).toBe('u-ana');
    await expect(page.locator('ol.act__list').getByText(/Luis Pérez/)).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Buscar en la actividad' }).fill('correo');
    await expect(page.getByText('Ana García actualizó la configuración de correo')).toBeVisible();
    await expect(page.getByText('Ana García dio de alta Taladro percutor')).toHaveCount(0);
  });

  test('carga la actividad anterior con el cursor sin repetir eventos', async ({ page, api, loginAs }, testInfo) => {
    const base = Date.now() - 10 * 86_400_000;
    for (let index = 0; index < 55; index += 1) {
      api.activity.push({
        id: `ev-old-${index}`, warehouse_id: CASA, actor_user_id: 'u-ana', event_type: 'stock.adjusted', entity_type: 'item',
        entity_id: 'item-alargador', metadata: { delta: 1 }, created_at: new Date(base - index * 60_000).toISOString(),
      });
    }
    await loginAs('ana');
    await visit(page, testInfo, '/app/activity', 'Ana García dio de alta Taladro percutor');
    await expect(page.locator('ol.act__list > li')).toHaveCount(50);
    await page.getByRole('button', { name: 'Cargar actividad anterior' }).click();
    await expect(page.locator('ol.act__list > li')).toHaveCount(59);
    const calls = api.callsTo('GET', /\/activity$/);
    expect(calls.at(-1)!.query.get('before')).toBe('ev-old-45');
    await expect(page.getByRole('button', { name: 'Cargar actividad anterior' })).toHaveCount(0);
  });

  test('sin eventos muestra el estado vacío', async ({ page, api, loginAs }, testInfo) => {
    api.activity.length = 0;
    await loginAs('ana');
    await visit(page, testInfo, '/app/activity', 'Todavía no hay actividad');
  });

  test('«Últimos movimientos» del artículo enlaza a su actividad', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await openItem(page, testInfo, 'Taladro percutor');
    const recent = page.getByRole('region', { name: 'Últimos movimientos' });
    await expect(recent).toContainText('Luis Pérez lo movió desde Garaje a Herramientas');
    await expect(recent).toContainText('Ana García lo dio de alta');
    const query = api.callsTo('GET', /\/activity$/).at(-1)!.query;
    expect([query.get('entity_id'), query.get('limit')]).toEqual(['item-taladro', '5']);
    await recent.getByRole('link', { name: 'Ver toda la actividad' }).click();
    await expect(page).toHaveURL(/\/app\/activity\?entity=item-taladro$/);
    await expect(page.getByText('Solo la actividad de')).toContainText('Taladro percutor');
    await expect(page.getByText(/destornilladores/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Ver toda la actividad' }).click();
    await expect(page.getByText(/destornilladores/).first()).toBeVisible();
  });

  test('un artículo sin historial no muestra «Últimos movimientos»', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await visit(page, testInfo, '/app/home', 'Sartén 28 cm');
    await openItem(page, testInfo, 'Sartén 28 cm');
    await expect(page.getByRole('heading', { name: 'Sartén 28 cm' }).first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Últimos movimientos' })).toHaveCount(0);
  });
});

test.describe('Conflictos', () => {
  test('identifica el artículo y compara el cambio con el servidor', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await visit(page, testInfo, '/app/conflicts', 'Sartén 28 cm');
    const card = page.getByRole('listitem').filter({ hasText: 'Sartén 28 cm' });
    await expect(card.getByRole('row', { name: /Nombre/ })).toContainText('Sartén grande');
    await expect(card.getByRole('row', { name: /Nombre/ })).toContainText('Sartén 28 cm');
    await expect(card.getByText('cmd-old-1')).toBeHidden();
    await card.getByText('Detalles técnicos').click();
    await expect(card.getByText('cmd-old-1')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('resolver manteniendo el servidor o el cliente', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/conflicts', 'Sartén 28 cm');
    await page.getByRole('button', { name: 'Mantener servidor' }).click();
    await expectToast(page, 'Se mantiene lo guardado en el servidor.');
    expect(api.callsTo('POST', /^\/sync\/resolve$/)[0].body).toMatchObject({ conflict_id: 'conflict-1', resolution: 'keep_server' });
    await expect(page.getByText('No hay conflictos abiertos')).toBeVisible();

    api.conflicts.push({ ...api.conflicts[0], id: 'conflict-2', status: 'open', resolved_at: null });
    await page.getByRole('button', { name: 'Actualizar' }).click();
    await page.getByRole('button', { name: 'Mantener cliente' }).click();
    await expectToast(page, 'Se aplica el cambio de este dispositivo.');
    expect(api.callsTo('POST', /^\/sync\/resolve$/).at(-1)!.body).toMatchObject({ conflict_id: 'conflict-2', resolution: 'keep_client' });
  });

  test('el comando offline sobre un artículo trasladado solo permite descartarlo', async ({ page, api, loginAs }, testInfo) => {
    api.conflicts.push({
      ...api.conflicts[0],
      id: 'conflict-transfer',
      entity_id: 'item-taladro',
      reason: 'transferred',
      client_payload: { name: 'Taladro modificado sin conexión' },
      status: 'open',
      resolved_at: null,
    });
    await loginAs('ana');
    await visit(page, testInfo, '/app/conflicts', 'Sartén 28 cm');
    const card = page.getByRole('listitem').filter({ hasText: 'Taladro percutor' });
    await expect(card.getByRole('status')).toContainText('El elemento se trasladó a otro almacén');
    await expect(card.getByRole('button', { name: 'Descartar' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Mantener cliente' })).toHaveCount(0);
    const discard = card.getByRole('button', { name: 'Descartar' });
    if (isMobileProject(testInfo)) await discard.tap();
    else await discard.click();
    await expectToast(page, 'Se mantiene lo guardado en el servidor.');
    expect(api.callsTo('POST', /^\/sync\/resolve$/).at(-1)!.body).toMatchObject({
      conflict_id: 'conflict-transfer',
      resolution: 'keep_server',
    });
    await expect(card).toHaveCount(0);
    await expectNoHorizontalOverflow(page, testInfo, 'transferred conflict');
  });
});

test.describe('Miembros', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('invitar al almacén activo muestra el enlace y el estado de entrega', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/members', 'Invitar a Casa');
    await expect(page.getByRole('combobox', { name: 'Rol' }).first()).toContainText('Contribuidor');
    await page.getByRole('textbox', { name: 'Email (opcional)' }).fill('pepa@example.com');
    await page.getByRole('button', { name: 'Generar invitación' }).click();
    await expect(page.getByText('SMTP no configurado: comparte el enlace manualmente.').first()).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Enlace de invitación' })).toHaveValue(/\/invites\/invite-/);
    expect(api.callsTo('POST', new RegExp(`^/warehouses/${CASA}/invites$`))[0].body).toMatchObject({ email: 'pepa@example.com', role: 'contributor' });
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('cambiar el rol de un miembro', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/members', 'Personas con acceso');
    const luis = page.getByRole('listitem').filter({ hasText: 'Luis Pérez' });
    await luis.locator('mat-form-field').click();
    await page.getByRole('option', { name: 'Administrador' }).click();
    await luis.getByRole('button', { name: 'Guardar rol' }).click();
    await expectToast(page, 'Rol actualizado correctamente');
    expect(api.roleOf('u-luis', CASA)).toBe('administrator');
  });

  test('no se puede dejar el almacén sin Administrador', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/members', 'Personas con acceso');
    const ana = page.getByRole('listitem').filter({ hasText: 'Ana García' });
    await ana.locator('mat-form-field').click();
    await page.getByRole('option', { name: 'Contribuidor' }).click();
    await ana.getByRole('button', { name: 'Guardar rol' }).click();
    await expect(page.getByText(/al menos un Administrador/).first()).toBeVisible();
  });

  test('retirar a un miembro pide confirmación y no se ofrece para uno mismo', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/members', 'Personas con acceso');
    await expect(page.getByRole('button', { name: 'Retirar a Ana García' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Retirar a Luis Pérez' }).click();
    await confirmDestructive(page, nativeDialogs, /Luis Pérez/);
    await expectToast(page, 'Luis Pérez ya no tiene acceso al almacén.');
    expect(api.roleOf('u-luis', CASA)).toBeNull();
    await expect(page.getByRole('table')).toContainText('Eliminar el almacén');
  });
});

test.describe('Configuración', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('cada sección muestra su estado y la IA sin clave dice «Falta la clave»', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/app/settings', 'Correo SMTP');
    await expect(page.getByRole('tab', { name: /Correo\s*:\s*Sin configurar/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: /IA\s*:\s*Falta la clave/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Avisos de medicamentos\s*:\s*SMTP pendiente/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Sincronización\s*:/ })).toBeVisible();
    await page.getByRole('tab', { name: /Avisos de medicamentos/ }).click();
    await expect(page).toHaveURL(/#medicamentos$/);
    await expect(page.getByText('Los avisos requieren configurar SMTP para este almacén.')).toBeVisible();
    await page.getByRole('tab', { name: /IA/ }).click();
    await expect(page).toHaveURL(/#ia$/);
    await expect(page.getByText('Falta la clave: sin ella no hay sugerencias automáticas.')).toBeVisible();
  });

  test('guardar horario e intentos conserva el aviso de SMTP pendiente', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/settings#medicamentos', 'Avisos de medicamentos');
    await expect(page.getByText('Los avisos requieren configurar SMTP para este almacén.')).toBeVisible();
    await page.getByRole('spinbutton', { name: 'Día del mes' }).fill('12');
    await page.getByRole('spinbutton', { name: 'Hora local' }).fill('19');
    await page.getByRole('spinbutton', { name: 'Límite de intentos por mes' }).fill('5');
    await page.getByRole('button', { name: 'Guardar avisos' }).click();

    await expectToast(page, 'Configuración de avisos guardada.');
    expect(api.medicationExpiry[CASA]).toMatchObject({
      day_of_month: 12,
      hour_of_day: 19,
      max_attempts: 5,
      smtp_configured: false
    });
    await expect(page.getByRole('tab', { name: /Avisos de medicamentos\s*:\s*SMTP pendiente/ })).toBeVisible();
  });

  test('guardar y probar el correo; la contraseña guardada no se vuelve a mostrar', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/settings#correo', 'Correo SMTP');
    await page.getByRole('textbox', { name: 'Servidor (host)' }).fill('smtp.example.com');
    await page.getByRole('textbox', { name: 'Usuario' }).fill('mailer');
    await page.getByRole('textbox', { name: 'Contraseña' }).fill('secreto');
    await chooseOption(page, 'Cifrado', /SSL/);
    await page.getByRole('textbox', { name: 'Dirección del remitente' }).fill('inventario@example.com');
    await page.getByRole('button', { name: 'Guardar correo' }).click();
    await expectToast(page, 'Correo guardado.');
    expect(api.smtp[CASA]).toMatchObject({ host: 'smtp.example.com', encryption_mode: 'ssl', has_password: true });
    await expect(page.getByRole('tab', { name: /Correo\s*:\s*Configurado/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Avisos de medicamentos\s*:\s*Día 1 · 02:00/ })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /Nueva contraseña \(vacío para mantener/ })).toHaveValue('');
    await expect(page.getByText(/Contraseña guardada:/)).toBeVisible();
    await expect(page.getByText('secreto')).toHaveCount(0);
    await page.getByRole('tab', { name: /Avisos de medicamentos/ }).click();
    await expect(page.getByText('Los avisos requieren configurar SMTP para este almacén.')).toHaveCount(0);
    await page.getByRole('tab', { name: /Correo/ }).click();
    await page.getByRole('textbox', { name: 'Enviar un correo de prueba a' }).fill('ana@example.com');
    await page.getByRole('button', { name: 'Enviar prueba' }).click();
    await expectToast(page, 'Email de prueba enviado a ana@example.com');
  });

  test('configurar la IA y reordenar los modelos sin volver a leer la clave', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/settings#ia', 'IA (Gemini)');
    await chooseOption(page, 'Idioma de las sugerencias', /Inglés/);
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Clave de API' }).fill('clave-api');
    await page.getByRole('button', { name: 'Mostrar clave de API' }).click();
    await page.getByRole('checkbox', { name: 'Sugerir alias automáticamente' }).uncheck();
    await page.getByRole('spinbutton', { name: 'Fotos procesadas a la vez en un lote' }).fill('6');
    await page.getByRole('button', { name: 'Bajar Gemini 3.1 Flash Lite' }).click();
    await page.getByRole('button', { name: 'Guardar IA' }).click();
    await expectToast(page, 'IA guardada.');
    expect(api.llm[CASA]).toMatchObject({
      language: 'en',
      auto_alias_enabled: false,
      intake_parallelism: 6,
      has_api_key: true,
      model_priority: ['gemini-3-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'],
    });
    await expect(page.getByRole('tab', { name: /IA\s*:\s*Configurada/ })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /Nueva clave de API/ })).toHaveValue('');
    await page.reload();
    await expect(page.getByText('Hay una clave guardada. No se muestra; escribe otra para reemplazarla.')).toBeVisible();
    await expect(page.getByRole('textbox', { name: /Nueva clave de API/ })).toHaveValue('');
    await page.getByRole('button', { name: 'Restablecer orden' }).click();
    await expect(page.locator('.cfg__model').first()).toContainText('Gemini 3.1 Flash Lite');
  });

  test('forzar sync, ver el estado e ir a conflictos', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/settings#sync', 'Sincronización');
    await page.getByRole('button', { name: 'Forzar sync' }).click();
    await expect.poll(() => api.callsTo('GET', /^\/sync\/pull$/).length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Refrescar estado' }).click();
    await expect(page.getByText('Conflictos abiertos').locator('..')).toContainText('1');
    await expect(page.getByRole('tab', { name: /Sincronización\s*:\s*1 conflicto/ })).toBeVisible();
    await page.getByRole('link', { name: 'Ir a conflictos' }).click();
    await expect(page).toHaveURL(/\/app\/conflicts$/);
  });

  test('exportar descarga un JSON; importar pide confirmación con el nombre del archivo', async ({ page, api, nativeDialogs }, testInfo) => {
    await visit(page, testInfo, '/app/settings#copias', 'Exportar JSON');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar JSON' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.json$/);
    const backup = { schema_version: 1, exported_at: '2026-12-01T00:00:00Z', warehouse: { id: CASA, name: 'Casa' }, boxes: [{}, {}], items: [{}], stock_movements: [] };
    const file = { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) };

    await page.getByLabel('Elegir archivo JSON').setInputFiles(file);
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('backup.json');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    expect(api.callsTo('POST', new RegExp(`^/warehouses/${CASA}/import$`))).toHaveLength(0);

    await page.getByLabel('Elegir archivo JSON').setInputFiles(file);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Importar' }).click();
    await expectToast(page, 'Importación completada correctamente');
    await expect(page.getByText('Importado: 2 cajas, 1 artículos, 0 cajas físicas y 0 movimientos.')).toBeVisible();
    expectNoNativeDialogs(nativeDialogs);
    await expectNoHorizontalOverflow(page, testInfo);
  });
});

test.describe('Historial y administración en el móvil', () => {
  test('las pantallas caben en el ancho sin desbordar', async ({ page, api, loginAs }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'Solo en los perfiles móviles');
    void api;
    await loginAs('ana');
    for (const [url, ready] of [
      ['/app/activity', 'Ana García dio de alta Taladro percutor'],
      ['/app/trash', 'Lámpara antigua'],
      ['/app/conflicts', 'Sartén 28 cm'],
      ['/app/members', 'Personas con acceso'],
      ['/app/settings#ia', 'IA (Gemini)'],
      ['/app/warehouses', 'Crear almacén'],
      ['/app/profile', 'Datos personales'],
    ] as const) {
      await visit(page, testInfo, url, ready);
    }
  });
});
