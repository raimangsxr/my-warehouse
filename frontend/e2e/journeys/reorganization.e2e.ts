import { expect, expectNoHorizontalOverflow, test } from '../support/fixtures';

async function expectActionClearOfBottomNav(page: import('@playwright/test').Page, action: import('@playwright/test').Locator) {
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeVisible();
  const actionBox = await action.boundingBox();
  const bottomNav = page.getByRole('navigation', { name: 'Navegación inferior' });
  if (actionBox && await bottomNav.isVisible()) {
    const navBox = await bottomNav.boundingBox();
    expect(navBox).toBeTruthy();
    expect(actionBox.y + actionBox.height).toBeLessThanOrEqual(navBox!.y + 1);
    expect(actionBox.height).toBeGreaterThanOrEqual(44);
  }
}

test.describe('Organización guiada de cajas', () => {
  test('revisa una sugerencia, excluye un artículo, cambia el destino y abre la guía', async ({ page, loginAs, api }, testInfo) => {
    await loginAs('ana');
    await page.goto('/app/boxes');
    await expect(page.getByRole('heading', { name: 'Cajas', level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'Organizar' }).click();
    await expect(page.getByRole('heading', { name: 'Sugerencias para agrupar' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);

    const layoutColumns = await page.locator('.rl__layout').evaluate(
      (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length,
    );
    expect(layoutColumns).toBe(testInfo.project.name === 'desktop' ? 2 : 1);
    const suggestion = page.locator('.rl__suggestion').first();
    await suggestion.focus();
    await page.keyboard.press('Enter');
    const detail = page.locator('#rl-detail');
    await expect(detail.getByRole('heading', { name: /Taladro percutor/ })).toBeVisible();
    await expect(detail.getByText('Etiquetas compartidas: bricolaje y eléctrico')).toBeVisible();

    await detail.getByRole('checkbox', { name: 'Incluir Juego de destornilladores' }).uncheck();
    await detail.getByLabel('Caja de destino').selectOption('box-cocina');
    await expect(detail.getByText(/2 traslados · 2 cajas de origen/)).toBeVisible();
    const accept = detail.getByRole('button', { name: 'Aceptar y abrir guía' });
    const actionPosition = await accept.evaluate((element) => getComputedStyle(element.parentElement!).position);
    expect(actionPosition).toBe(testInfo.project.name === 'compact' ? 'static' : 'sticky');
    await expectActionClearOfBottomNav(page, accept);
    await expectNoHorizontalOverflow(page, testInfo);
    await accept.click();

    await expect(page.getByRole('heading', { name: 'Guía de traslados', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /→ Cocina/ })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Trasladar (Taladro percutor|Alargador)/ })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Resumen del plan' }).getByText('2', { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
    expect(api.reorganizationPlans).toHaveLength(1);
    expect(api.reorganizationPlans[0]?.steps.map((step) => step.item_id).sort()).toEqual([
      'item-alargador',
      'item-taladro',
    ]);
    expect(api.reorganizationPlans[0]?.steps.every((step) => step.status === 'pending')).toBe(true);
    expect(api.items.find((item) => item.id === 'item-alargador')?.box_id).toBe('box-garaje');
    expect(api.items.find((item) => item.id === 'item-taladro')?.box_id).toBe('box-herramientas');
    expect(api.unhandled).toEqual([]);
  });

  test('shows the empty state with a path to divide a box', async ({ page, loginAs, api }, testInfo) => {
    api.suggestionsAvailable = false;
    await loginAs('ana');
    await page.goto('/app/boxes');
    await page.getByRole('link', { name: 'Organizar' }).click();
    await expect(page.getByRole('heading', { name: 'No hay relaciones claras todavía' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);

    await page.getByRole('link', { name: 'Ver cajas para dividir' }).click();
    await expect(page.getByRole('heading', { name: 'Dividir caja' })).toBeVisible();
    const divideLink = page.locator('.rl__box').filter({ hasText: 'Herramientas' });
    await expect(divideLink.getByText('Dividir caja')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
    expect(api.unhandled).toEqual([]);
  });

  test('offers continue and cancel when a plan is already active', async ({ page, loginAs, api }, testInfo) => {
    api.seedActiveReorganizationPlan();
    await loginAs('ana');
    await page.goto('/app/boxes');
    await page.getByRole('link', { name: 'Organizar' }).click();
    await expect(page.getByRole('heading', { name: 'Organización en curso' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Continuar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancelar organización' })).toBeVisible();
    expect(api.callsTo('GET', /\/reorganization\/suggestions$/)).toHaveLength(0);
    await expectNoHorizontalOverflow(page, testInfo);

    await page.getByRole('button', { name: 'Cancelar organización' }).click();
    const dialog = page.getByRole('alertdialog', { name: '¿Cancelar la organización?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar organización' }).click();
    await expect(page.getByRole('heading', { name: 'Sugerencias para agrupar' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
    expect(api.reorganizationPlans[0]?.status).toBe('cancelled');
    expect(api.unhandled).toEqual([]);
  });

  test('divide, resuelve conflicto, verifica destino, deshace, reanuda y cierra', async ({ page, loginAs, api }, testInfo) => {
    await loginAs('ana');
    await page.goto('/app/boxes');
    await expect(page.getByRole('heading', { name: 'Cajas', level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);

    await page.getByRole('link', { name: 'Organizar' }).click();
    await expect(page.getByRole('heading', { name: 'Organizar cajas', level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
    await page.locator('.rl__box').filter({ hasText: 'Herramientas' }).click();
    await expect(page.getByRole('heading', { name: 'Dividir caja', level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
    await expect(page.getByRole('heading', { name: 'Artículos directamente en Herramientas' })).toBeVisible();
    await page.getByRole('button', { name: 'Seleccionar todos' }).click();
    await expect(page.getByText('2 seleccionados')).toBeVisible();
    await page.getByRole('textbox', { name: 'Nombre de la caja' }).fill('Caja organizada');
    await page.getByRole('textbox', { name: 'Ubicación física' }).fill('Estante 4');
    await page.getByRole('button', { name: 'Crear plan' }).click();

    await expect(page.getByRole('heading', { name: 'Guía de traslados', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Herramientas → Caja organizada' })).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
    const columnCount = await page.locator('.rg__layout').evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    expect(columnCount).toBe(testInfo.project.name === 'desktop' ? 2 : 1);
    const actionPosition = await page.locator('.rg__actions').evaluate((element) => getComputedStyle(element).position);
    expect(actionPosition).toBe(testInfo.project.name === 'compact' ? 'static' : 'sticky');
    const secondItem = page.getByRole('checkbox', { name: 'Trasladar Juego de destornilladores' });
    await expect(secondItem).toBeChecked();
    await secondItem.uncheck();
    const confirmFirst = page.getByRole('button', { name: /Confirmar traslado/ });
    await expectActionClearOfBottomNav(page, confirmFirst);
    await confirmFirst.click();
    await expect(page.getByRole('heading', { name: /Pasos en conflicto/ })).toBeVisible();
    await expect(page.locator('.rg__conflict').getByText(/El artículo cambió desde que se creó el plan/)).toBeVisible();

    await page.getByRole('button', { name: 'Aceptar ubicación actual' }).click();
    await expect(page.getByRole('heading', { name: /Pasos en conflicto/ })).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Trasladar Juego de destornilladores' }).check();
    const scanDestination = page.getByRole('link', { name: 'Escanear destino' });
    await expectActionClearOfBottomNav(page, scanDestination);
    await scanDestination.click();
    await expect(page.getByRole('heading', { name: 'Verificar destino', level: 1 })).toBeVisible();
    const identifier = page.getByRole('textbox', { name: 'Código de caja o token QR' });
    await identifier.fill('ENT');
    await page.getByRole('button', { name: 'Buscar caja' }).click();
    await expect(page.getByRole('alert')).toContainText('Esta no es la caja destino');
    await expectNoHorizontalOverflow(page, testInfo);
    await identifier.fill('ORG1');
    await page.getByRole('button', { name: 'Buscar caja' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Destino verificado' })).toBeVisible();
    const searchButton = page.getByRole('button', { name: 'Buscar caja' });
    await expectActionClearOfBottomNav(page, searchButton);
    await page.getByRole('link', { name: 'Volver a la guía' }).click();
    await expect(page.getByText('Destino verificado por QR o código.')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);

    const confirmSecond = page.getByRole('button', { name: /Confirmar traslado/ });
    await expectActionClearOfBottomNav(page, confirmSecond);
    await confirmSecond.click();
    await expect(page.getByRole('button', { name: 'Deshacer último grupo' })).toBeVisible();
    await page.getByRole('button', { name: 'Deshacer último grupo' }).click();
    await expect(page.getByRole('alertdialog', { name: '¿Deshacer el último grupo?' })).toBeVisible();
    await page.getByRole('button', { name: 'Deshacer grupo' }).click();
    await expect(page.getByRole('checkbox', { name: 'Trasladar Juego de destornilladores' })).toBeVisible();

    await page.getByRole('link', { name: 'Volver a Cajas' }).click();
    await expect(page.getByRole('heading', { name: 'Organización en curso' })).toBeVisible();
    await expect(page.getByText('1 de 2 artículos confirmados')).toBeVisible();
    await page.getByRole('link', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Guía de traslados', level: 1 })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Trasladar Juego de destornilladores' })).toBeChecked();
    await page.getByRole('button', { name: /Confirmar traslado/ }).click();
    await expect(page.getByRole('heading', { name: 'Todos los pasos están resueltos' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar organización' }).click();
    await expect(page.getByRole('heading', { name: 'Organización cerrada' })).toBeVisible();
    await expect(page.getByText('1 artículos trasladados · 1 omitidos · 0 excluidos.')).toBeVisible();
    await expectNoHorizontalOverflow(page, testInfo);
    expect(api.reorganizationPlans[0]?.status).toBe('completed');
    expect(api.unhandled).toEqual([]);
  });

  test('un contributor no ve la organización y la ruta protegida lo devuelve a Inicio', async ({ page, loginAs }, testInfo) => {
    await loginAs('luis');
    await page.goto('/app/boxes');
    await expect(page.getByRole('heading', { name: 'Cajas', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Organizar' })).toHaveCount(0);
    await page.goto('/app/boxes/box-herramientas');
    await expect(page.getByRole('heading', { name: 'Herramientas', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Dividir caja' })).toHaveCount(0);
    await page.goto('/app/reorganization');
    await expect(page).toHaveURL(/\/app\/home$/);
    await expectNoHorizontalOverflow(page, testInfo);
  });
});
