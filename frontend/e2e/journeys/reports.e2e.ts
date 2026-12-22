import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, expectNoHorizontalOverflow, expectToast, isMobileProject, openNav, test, visit } from '../support/fixtures';

/** Fails unless the control is inside the viewport and is what a click at its centre would hit. */
async function expectReachable(page: Page, control: Locator, label: string): Promise<void> {
  await expect(control, label).toBeVisible();
  const box = (await control.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x, `${label}: left edge`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${label}: right edge`).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y, `${label}: top edge`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${label}: bottom edge`).toBeLessThanOrEqual(viewport.height + 1);
  const hit = await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return !!target && (target === element || element.contains(target));
  });
  expect(hit, `${label}: covered by another element`).toBe(true);
}

async function groupTitles(page: Page): Promise<string[]> {
  return (await page.locator('.rep__group-title span').allTextContents()).map((title) => title.trim());
}

async function expectPrintReady(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
  await expect(page.getByText(/Cargando fotos/)).toHaveCount(0);
}

async function checkPrintLayout(page: Page, testInfo: TestInfo): Promise<void> {
  await page.emulateMedia({ media: 'print' });
  try {
    for (const selector of ['.mw-skip', '.mw-sidebar', '.mw-topbar', '.mw-tabbar', '.rep__toolbar']) {
      await expect(page.locator(selector), `${selector} printed`).toBeHidden();
    }
    await expect(page.locator('.rep__header')).toBeVisible();
    // One named page for the whole document: switching to it inside would start with a blank page.
    expect(await page.evaluate(() => [getComputedStyle(document.body).page, getComputedStyle(document.querySelector('.rep__doc')!).page]))
      .toEqual(['mw-report', 'auto']);
    // Two columns on paper in every viewport: the first two cards of a group share a row.
    const cards = page.locator('.rep__group').filter({ hasText: 'Juego de destornilladores' }).locator('.rep__card');
    const [first, second] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
    expect(Math.abs(first.y - second.y)).toBeLessThan(2);
    expect(second.x).toBeGreaterThan(first.x + first.width - 1);
    expect(await cards.first().evaluate((card) => getComputedStyle(card).breakInside)).toBe('avoid');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (!isMobileProject(testInfo)) {
      const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
      expect(pdf.byteLength).toBeGreaterThan(10_000);
      await testInfo.attach('informe.pdf', { body: pdf, contentType: 'application/pdf' });
    }
  } finally {
    await page.emulateMedia({ media: 'screen' });
  }
}

test.describe('Informes de inventario', () => {
  test.beforeEach(async ({ page, api }) => {
    api.seedReportFixtures();
    await page.addInitScript(() => {
      (window as unknown as { __prints: number }).__prints = 0;
      window.print = () => {
        (window as unknown as { __prints: number }).__prints += 1;
      };
    });
  });

  test('informe del almacén: vista previa, fotos, impresión y cambio de alcance', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    await openNav(page, testInfo, 'Informes');
    await expect(page).toHaveURL(/\/app\/reports$/);

    const report = page.getByRole('article', { name: 'Informe de inventario' });
    await expect(report.getByRole('heading', { name: 'Informe de inventario', level: 1 })).toBeVisible();
    const meta = report.locator('.rep__meta');
    for (const value of ['Casa', 'Almacén completo', 'Ana García', '22 de diciembre de 2026']) await expect(meta).toContainText(value);
    await expect(report.locator('.rep__brand')).toContainText('my-warehouse');
    await expect(report.locator('.rep__summary')).toContainText('7');

    expect(await groupTitles(page)).toEqual([
      'Entrada', 'Botiquín', 'Cocina', 'Garaje', 'Garaje › Caja vacía', 'Garaje › Herramientas',
    ]);
    await expect(report.locator('.rep__group').filter({ hasText: 'Caja vacía' })).toContainText('Sin artículos');
    const taladro = report.locator('.rep__card').filter({ hasText: 'Taladro percutor' });
    await expect(taladro).toContainText('Prestado');
    await expect(taladro).toContainText('Taladro con maletín y brocas');
    await expect(taladro).toContainText('bricolaje');
    await expect(taladro).not.toContainText('taladradora');
    await expect(report.locator('.rep__card').filter({ hasText: 'Alargador 5 m' })).toContainText('Sin foto');
    await expect(report.locator('.rep__card').filter({ hasText: 'Lámpara antigua' })).toHaveCount(0);
    const paracetamol = report.locator('.rep__card').filter({ hasText: 'Paracetamol infantil' });
    await expect(paracetamol.locator('.rep__med tbody tr')).toHaveCount(3);
    await expect(paracetamol.locator('.rep__med tbody tr').first()).toContainText('03/2026');
    await expect(paracetamol.locator('.rep__med tbody tr').first()).toContainText('Caducada');

    await expectPrintReady(page);
    await expect(report.locator('.rep__card').filter({ hasText: 'Caja de fusibles' })).toContainText('Foto no disponible');
    await expect(taladro.locator('img.rep__photo-img--ready')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo, 'informe del almacén');

    const printButton = page.getByRole('button', { name: 'Imprimir' });
    await expectReachable(page, printButton, 'Imprimir');
    await expectReachable(page, page.getByRole('radio', { name: 'Una caja' }), 'Una caja');
    await page.locator('.rep__group').last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 4000);
    await expectReachable(page, printButton, 'Imprimir tras desplazarse');
    await printButton.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __prints: number }).__prints)).toBe(1);

    await checkPrintLayout(page, testInfo);

    await page.getByRole('radio', { name: 'Una caja' }).click();
    const picker = page.getByRole('dialog');
    await expect(picker).toBeVisible();
    await picker.getByRole('radio', { name: 'Garaje', exact: true }).check();
    await picker.getByRole('button', { name: 'Generar informe' }).click();
    await expect(page).toHaveURL(/boxId=box-garaje/);
    await expect(meta).toContainText('Caja Garaje con sus subcajas');
    expect(await groupTitles(page)).toEqual(['Garaje', 'Garaje › Caja vacía', 'Garaje › Herramientas']);
    await expect(report.locator('.rep__box-id')).toContainText('Código: GAR1');
    // Served over HTTPS: the box QR is generated locally and never shows the token as text.
    await expect(report.locator('.rep__qr svg[aria-label="QR de la caja Garaje"]')).toBeVisible();
    await expect(report).not.toContainText('qr-box-garaje');
    await expectNoHorizontalOverflow(page, testInfo, 'informe de caja');

    const subboxes = page.getByRole('switch', { name: 'Incluir subcajas' });
    await expectReachable(page, subboxes, 'Incluir subcajas');
    await subboxes.uncheck();
    await expect(meta).toContainText('solo contenido directo');
    expect(await groupTitles(page)).toEqual(['Garaje']);
    expect(api.callsTo('GET', /\/report$/).at(-1)!.query.get('include_subboxes')).toBe('false');
    await expectPrintReady(page);

    await page.getByRole('radio', { name: 'Almacén completo' }).click();
    await expect(meta).toContainText('Almacén completo');
    await expect(page).toHaveURL(/\/app\/reports$/);
  });

  test('informe de una caja desde su detalle y vuelta a la caja', async ({ page, loginAs }, testInfo) => {
    await loginAs('ana');
    await visit(page, testInfo, '/app/boxes/box-herramientas', 'Taladro percutor');
    const action = page.getByRole('group', { name: 'Acciones de la caja' }).getByRole('link', { name: 'Generar informe' });
    await action.scrollIntoViewIfNeeded();
    await expectReachable(page, action, 'Generar informe');
    await action.click();

    await expect(page).toHaveURL(/\/app\/reports\?.*boxId=box-herramientas/);
    const report = page.getByRole('article', { name: 'Informe de inventario' });
    await expect(report.locator('.rep__meta')).toContainText('Caja Garaje › Herramientas con sus subcajas');
    expect(await groupTitles(page)).toEqual(['Garaje › Herramientas']);
    await expect(report.locator('.rep__card')).toHaveCount(2);
    await expectPrintReady(page);
    await expectNoHorizontalOverflow(page, testInfo, 'informe desde la caja');

    const back = page.getByRole('link', { name: 'Volver' });
    await expectReachable(page, back, 'Volver');
    await back.click();
    await expect(page).toHaveURL(/\/app\/boxes\/box-herramientas$/);
  });

  test('un Contribuidor no tiene acceso a los informes', async ({ page, api, loginAs }, testInfo) => {
    await loginAs('luis');
    await visit(page, testInfo, '/app/home', 'Taladro percutor');
    if (isMobileProject(testInfo)) {
      await page.getByRole('navigation', { name: 'Navegación inferior' }).getByRole('link', { name: 'Más' }).click();
      await expect(page.getByRole('heading', { name: 'Más', level: 1 })).toBeVisible();
      await expect(page.getByRole('main').getByRole('link', { name: 'Informes' })).toHaveCount(0);
    } else {
      await expect(page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Informes' })).toHaveCount(0);
    }

    await visit(page, testInfo, '/app/boxes/box-herramientas', 'Taladro percutor');
    await expect(page.getByRole('link', { name: 'Generar informe' })).toHaveCount(0);

    await page.goto('/app/reports');
    await expect(page).toHaveURL(/\/app\/home$/);
    await expectToast(page, 'Necesitas el rol Administrador');
    expect(api.callsTo('GET', /\/report$/)).toHaveLength(0);
  });
});
