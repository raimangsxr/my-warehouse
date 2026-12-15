import { CASA, TRASTERO, expect, expectToast, test, visit } from '../support/fixtures';

test.describe('Almacenes', () => {
  test('las tarjetas muestran rol, estado, recuentos y miembros', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await visit(page, testInfo, '/app/warehouses', 'Casa');
    const casa = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Casa' }) });
    await expect(casa).toContainText('Administrador');
    await expect(casa).toContainText('Activo');
    await expect(casa).toContainText('Predeterminado');
    await expect(casa).toContainText('Artículos');
    await expect(casa).toContainText('Luis Pérez');
    await expect(casa.getByRole('button', { name: 'Abierto' })).toBeDisabled();
    const trastero = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Trastero' }) });
    await expect(trastero).toContainText('Contribuidor');
    await expect(page.getByText(/Versión \d+\.\d+\.\d+/)).toBeVisible();
  });

  test('abrir otro almacén lo selecciona y va a Inicio', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    await visit(page, testInfo, '/app/warehouses', 'Trastero');
    const trastero = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Trastero' }) });
    await trastero.getByRole('button', { name: 'Abrir' }).click();
    await expect(page).toHaveURL(/\/app\/home$/);
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe(TRASTERO);
    await expect(page.getByText('Bicicleta')).toBeVisible();
  });

  test('marcar por defecto guarda el predeterminado', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/warehouses', 'Trastero');
    const trastero = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Trastero' }) });
    await trastero.getByRole('button', { name: 'Marcar por defecto' }).click();
    await expectToast(page, 'Trastero es ahora tu warehouse predeterminado');
    expect(api.users.find((user) => user.id === 'u-ana')!.default_warehouse_id).toBe(TRASTERO);
  });

  test('crear un almacén lo selecciona y abre Inicio', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/warehouses', 'Crear warehouse');
    await page.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Oficina');
    await page.getByRole('button', { name: 'Crear warehouse' }).click();
    await expect(page).toHaveURL(/\/app\/home$/);
    const created = api.warehouses.find((warehouse) => warehouse.name === 'Oficina')!;
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe(created.id);
  });

  test('invitar a un miembro muestra el enlace y el estado de entrega', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/warehouses', 'Invitar miembro');
    await page.getByRole('textbox', { name: 'Email (opcional)' }).fill('pepa@example.com');
    await page.getByRole('button', { name: 'Generar invitación' }).click();
    await expect(page.getByText(/\/invites\/invite-/).first()).toBeVisible();
    await expect(page.getByText('SMTP no configurado').first()).toBeVisible();
    expect(api.callsTo('POST', new RegExp(`^/warehouses/${CASA}/invites$`))[0].body).toMatchObject({ email: 'pepa@example.com', role: 'contributor' });
  });

  test('eliminar un almacén exige escribir su nombre', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/warehouses', 'Casa');
    const casa = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Casa' }) });
    await casa.getByRole('button', { name: 'Eliminar' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Eliminar almacén' })).toBeVisible();
    const confirm = dialog.getByRole('button', { name: 'Eliminar permanentemente' });
    await expect(confirm).toBeDisabled();
    await dialog.getByRole('textbox', { name: 'Nombre del almacén' }).fill('Cas');
    await expect(confirm).toBeDisabled();
    await dialog.getByRole('textbox', { name: 'Nombre del almacén' }).fill('Casa');
    await confirm.click();
    await expectToast(page, 'Almacén eliminado correctamente');
    expect(api.warehouses.some((warehouse) => warehouse.id === CASA)).toBe(false);
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBeNull();
  });

  test('sin almacenes se ofrece crear el primero', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('nuevo', { warehouse: null });
    await visit(page, testInfo, '/app/warehouses', 'Crear warehouse');
    await expect(page.getByRole('heading', { name: 'Invitar miembro' })).toHaveCount(0);
  });
});
