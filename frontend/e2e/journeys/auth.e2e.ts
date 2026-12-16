import { CASA, PASSWORD, TRASTERO, expect, expectNoHorizontalOverflow, expectToast, test, visit } from '../support/fixtures';

test.describe('Autenticación y guards', () => {
  test('login con credenciales válidas entra al almacén predeterminado', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/login', 'Inicia sesión');
    await page.getByRole('textbox', { name: 'Email' }).fill('ana@example.com');
    await page.getByRole('textbox', { name: 'Contraseña' }).fill(PASSWORD);
    await page.getByRole('checkbox', { name: 'Mantener sesión en este dispositivo' }).check();
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/app\/home$/);
    expect(api.callsTo('POST', /^\/auth\/login$/)[0].body).toMatchObject({ remember_me: true });
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe(CASA);
    expect(await page.evaluate(() => localStorage.getItem('mw_persistent_session'))).toBe('1');
  });

  test('login con credenciales incorrectas muestra el error en línea', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/login', 'Inicia sesión');
    await page.getByRole('textbox', { name: 'Email' }).fill('ana@example.com');
    await page.getByRole('textbox', { name: 'Contraseña' }).fill('incorrecta1');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.locator('main, body').getByText(/credenciales|incorrect|inválid|invalid/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('una ruta protegida sin sesión redirige a login y vuelve tras entrar', async ({ page, api }) => {
    void api;
    await page.goto('/app/profile');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fapp%2Fprofile/);
    await expect(page.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', /redirect=%2Fapp%2Fprofile/);
    await page.getByRole('textbox', { name: 'Email' }).fill('ana@example.com');
    await page.getByRole('textbox', { name: 'Contraseña' }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/app\/profile$/);
  });

  test('una sesión iniciada no puede volver a login', async ({ page, api, loginAs }) => {
    void api;
    await loginAs('ana');
    await page.goto('/login');
    await expect(page).toHaveURL(/\/app(\/home)?$/);
  });

  test('registro crea la cuenta e inicia sesión', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/signup', 'Crea tu cuenta');
    await page.getByRole('textbox', { name: 'Email' }).fill('marta@example.com');
    await page.getByRole('textbox', { name: 'Contraseña' }).fill('clave-segura-1');
    await page.getByRole('button', { name: 'Registrarme' }).click();
    await expect(page).toHaveURL(/\/app\/warehouses$/);
    expect(api.users.some((user) => user.email === 'marta@example.com')).toBe(true);
    await expect(page.getByRole('link', { name: 'Ya tengo cuenta' })).toHaveCount(0);
  });

  test('las pantallas de acceso comparten el titular y caben en el ancho', async ({ page, api }, testInfo) => {
    void api;
    for (const [url, heading] of [
      ['/login', 'Inicia sesión'],
      ['/signup', 'Crea tu cuenta'],
      ['/forgot-password', 'Recupera tu contraseña'],
      ['/reset-password', 'Elige una contraseña nueva'],
    ] as const) {
      await visit(page, testInfo, url, heading);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      await expect(page.getByText('Sabe qué hay en cada caja sin abrirla')).toBeVisible();
    }
  });

  test('el registro indica la robustez de la contraseña y solo exige 8 caracteres', async ({ page, api }, testInfo) => {
    void api;
    await visit(page, testInfo, '/signup', 'Crea tu cuenta');
    await page.getByRole('textbox', { name: 'Email' }).fill('marta@example.com');
    const password = page.getByRole('textbox', { name: 'Contraseña' });
    const submit = page.getByRole('button', { name: 'Registrarme' });
    await password.fill('corta');
    await expect(page.getByText('Demasiado corta: usa al menos 8 caracteres')).toBeVisible();
    await expect(submit).toBeDisabled();
    await password.fill('ocho-car');
    await expect(page.getByText('Aceptable: con 12 caracteres o más será segura')).toBeVisible();
    await expect(submit).toBeEnabled();
    await password.fill('doce-caracteres');
    await expect(page.getByText('Segura', { exact: true })).toBeVisible();
    await expect(submit).toBeEnabled();
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('recuperar contraseña no muestra ningún token', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/forgot-password', 'Recupera tu contraseña');
    await page.getByRole('textbox', { name: 'Email' }).fill('ana@example.com');
    await page.getByRole('button', { name: /Generar enlace|Enviar enlace/ }).click();
    await expect.poll(() => api.callsTo('POST', /^\/auth\/forgot-password$/).length).toBe(1);
    await expect(page.getByText(/Token dev/i)).toHaveCount(0);
    await expectNoHorizontalOverflow(page, testInfo);
  });

  test('restablecer contraseña con el token del enlace vuelve a login', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/reset-password?token=token-de-prueba-123', 'Elige una contraseña nueva');
    await expect(page.getByRole('textbox', { name: 'Token' })).toHaveValue('token-de-prueba-123');
    await page.getByRole('textbox', { name: 'Nueva contraseña' }).fill('nueva-clave-99');
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(api.callsTo('POST', /^\/auth\/reset-password$/)[0].body).toMatchObject({ token: 'token-de-prueba-123', new_password: 'nueva-clave-99' });
  });

  test('aceptar una invitación válida selecciona el almacén y abre Inicio', async ({ page, api, loginAs }) => {
    await loginAs('nuevo', { warehouse: null });
    await page.goto('/invites/valid-invite');
    await expect(page).toHaveURL(/\/app\/home$/);
    expect(await page.evaluate(() => localStorage.getItem('mw_selected_warehouse_id'))).toBe(TRASTERO);
    expect(api.callsTo('PUT', /^\/auth\/me\/default-warehouse$/)).toHaveLength(1);
  });

  for (const [token, message] of [
    ['expired-invite', /caducad|expirad|usad/i],
    ['other-email-invite', /no corresponde a tu email|otra cuenta/i],
    ['missing-invite', /no válid|no existe|inválid/i],
  ] as const) {
    test(`una invitación rechazada (${token}) explica el motivo`, async ({ page, api, loginAs }, testInfo) => {
      void api;
      await loginAs('ana');
      await page.goto(`/invites/${token}`);
      await expect(page.getByText(message).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Ir a (mis )?(warehouses|almacenes)/i })).toBeVisible();
      await expectNoHorizontalOverflow(page, testInfo);
    });
  }

  test('un almacén seleccionado que ya no existe se limpia con aviso', async ({ page, api, loginAs }) => {
    void api;
    await loginAs('ana', { warehouse: 'c0000000-0000-4000-8000-0000000000ff' });
    await page.goto('/app/boxes');
    await expectToast(page, 'Este almacén ya no está disponible');
    await expect(page).toHaveURL(/\/app(\/home|\/warehouses)?$/);
  });

  test('sin almacenes, la entrada lleva a la gestión de almacenes', async ({ page, api, loginAs }) => {
    void api;
    await loginAs('nuevo', { warehouse: null });
    await page.goto('/app');
    await expect(page).toHaveURL(/\/app\/warehouses$/);
  });

  test('un predeterminado no válido cae al almacén más antiguo y lo guarda', async ({ page, api, loginAs }) => {
    api.users.find((user) => user.id === 'u-ana')!.default_warehouse_id = 'c0000000-0000-4000-8000-0000000000ff';
    await loginAs('ana', { warehouse: null });
    await page.goto('/app');
    await expect(page).toHaveURL(/\/app\/home$/);
    expect(api.callsTo('PUT', /^\/auth\/me\/default-warehouse$/)[0].body).toEqual({ warehouse_id: CASA });
    await expectToast(page, /predeterminado/);
  });

  test('un Contribuidor no puede abrir secciones de administración', async ({ page, api, loginAs }) => {
    void api;
    await loginAs('luis');
    await page.goto('/app/settings');
    await expect(page).toHaveURL(/\/app\/home$/);
    await expectToast(page, 'Necesitas el rol Administrador');
  });

  test('un 401 sin sesión persistente cierra la sesión y vuelve a login', async ({ page, api, loginAs }) => {
    await loginAs('ana');
    api.fail('GET', /^\/warehouses\/[^/]+\/boxes\/tree$/, 401, 'Token expired');
    await page.goto('/app/boxes');
    await expect(page).toHaveURL(/\/login\?redirect=/);
    expect(await page.evaluate(() => localStorage.getItem('mw_access_token'))).toBeNull();
  });
});
