import { PASSWORD, expect, expectToast, test, visit } from '../support/fixtures';

test.describe('Perfil', () => {
  test('editar el nombre visible', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/profile', 'Datos personales');
    await expect(page.getByRole('textbox', { name: 'Email' })).toHaveValue('ana@example.com');
    await page.getByRole('textbox', { name: 'Nombre visible' }).fill('Ana G.');
    await page.getByRole('button', { name: 'Guardar perfil' }).click();
    await expectToast(page, 'Perfil actualizado correctamente');
    expect(api.users.find((user) => user.id === 'u-ana')!.display_name).toBe('Ana G.');
  });

  test('cambiar la contraseña valida la actual', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/profile', 'Seguridad');
    await page.getByRole('textbox', { name: 'Contraseña actual' }).fill('equivocada1');
    await page.getByRole('textbox', { name: 'Nueva contraseña' }).fill('otra-clave-22');
    await page.getByRole('button', { name: 'Actualizar contraseña' }).click();
    await expectToast(page, 'No se pudo actualizar la contraseña');
    await page.getByRole('textbox', { name: 'Contraseña actual' }).fill(PASSWORD);
    await page.getByRole('textbox', { name: 'Nueva contraseña' }).fill('otra-clave-22');
    await page.getByRole('button', { name: 'Actualizar contraseña' }).click();
    await expectToast(page, 'Contraseña actualizada correctamente');
    expect(api.users.find((user) => user.id === 'u-ana')!.password).toBe('otra-clave-22');
    await expect(page.getByRole('textbox', { name: 'Contraseña actual' })).toHaveValue('');
  });

  test('el panel de aplicación muestra versión y permite buscar actualizaciones', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('ana');
    // Until the shell loads the role on every route (task 4.2), reach Profile from Home.
    await visit(page, testInfo, '/app/home', 'Consulta rápida de artículos');
    await page.getByRole('button', { name: /Abrir perfil de Ana García|Cuenta/ }).click();
    await page.getByRole('menuitem', { name: 'Perfil' }).click();
    await expect(page.getByRole('heading', { name: 'Aplicación' })).toBeVisible();
    await expect(page.getByText(/Versión instalada/)).toBeVisible();
    await expect(page.getByText(/Service Worker/)).toBeVisible();
    // The update check itself needs a real Service Worker, which the suite blocks on purpose.
    await expect(page.getByRole('button', { name: 'Buscar actualización' })).toBeEnabled();
  });

  test('un Contribuidor no ve los diagnósticos de administración', async ({ page, api, loginAs }, testInfo) => {
    void api;
    await loginAs('luis');
    await page.goto('/app/home');
    await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible();
    await visit(page, testInfo, '/app/profile', 'Aplicación');
    await expect(page.getByText(/Service Worker/)).toHaveCount(0);
  });
});
