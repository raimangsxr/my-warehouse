import { expect, expectNoHorizontalOverflow, openItem, test, visit } from '../support/fixtures';

const MEDICATION = 'Paracetamol infantil de uso prolongado';

async function checkLayout(page: import('@playwright/test').Page, testInfo: import('@playwright/test').TestInfo, label: string) {
  await expectNoHorizontalOverflow(page, testInfo, label);
  const controls = page.locator('mw-expiry-input input:visible, mw-content-level-toggle button:visible');
  for (const control of await controls.all()) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  }
}

test.describe('Medicamentos', () => {
  test.beforeEach(async ({ loginAs, api }) => {
    api.seedMedicationFixtures();
    await loginAs('ana');
  });

  test('insignia, alta y retirada desde el inventario; detalle con sus cajas', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/home', MEDICATION);
    await expect(page.getByText('Caducado · 03/2026').first()).toBeVisible();
    await expect(page.getByRole('button', { name: `Sumar una unidad a ${MEDICATION}` }).first()).toBeVisible();
    await page.getByRole('button', { name: `Sumar una unidad a ${MEDICATION}` }).first().click();
    const add = page.getByRole('dialog', { name: 'Añadir caja física' });
    await expect(add).toBeVisible();
    const year = new Date().getFullYear() + 1;
    const expiry = add.getByRole('textbox', { name: 'Caducidad MM/AAAA' });
    for (const digit of `04${year}`) await expiry.press(digit);
    await expect(expiry).toHaveValue(`04/${year}`);
    await add.getByRole('radio', { name: /Poco/ }).click();
    await checkLayout(page, testInfo, 'alta de medicamento');
    await add.getByRole('button', { name: 'Añadir caja' }).click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-paracetamol')!.stock).toBe(4);
    await expect(page.getByText('Caducado · 03/2026').first()).toBeVisible();

    await page.getByRole('button', { name: `Restar una unidad de ${MEDICATION}` }).first().click();
    const remove = page.getByRole('dialog', { name: 'Retirar caja física' });
    await expect(remove).toBeVisible();
    await expect(remove.getByRole('radio').first()).toBeChecked();
    await expect(remove.getByText(/Caja 1 · 03\/2026/).first()).toBeVisible();
    await remove.getByRole('button', { name: 'Confirmar retirada' }).click();
    await expect.poll(() => api.medicationBoxes.find((box) => box.id === 'med-fixture-2')!.removed_at).not.toBeNull();
    await expect.poll(() => api.items.find((item) => item.id === 'item-paracetamol')!.stock).toBe(3);

    const detail = await openItem(page, testInfo, MEDICATION);
    await expect(detail.locator('mw-quantity-stepper')).toHaveCount(0);
    await expect(detail.getByRole('heading', { name: 'Cajas físicas' })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Añadir caja' })).toBeVisible();
    await expect(detail.locator('.mw-detail__medication-box')).toHaveCount(3);
    await checkLayout(page, testInfo, 'detalle de medicamento');
    await detail.getByRole('button', { name: 'Añadir caja' }).click();
    const addDetail = page.getByRole('dialog', { name: 'Añadir caja física' });
    await addDetail.getByRole('textbox', { name: 'Caducidad MM/AAAA' }).fill(`05/${year}`);
    await addDetail.getByRole('radio', { name: /Mucho/ }).click();
    await addDetail.getByRole('button', { name: 'Añadir caja' }).click();
    await expect.poll(() => api.items.find((item) => item.id === 'item-paracetamol')!.stock).toBe(4);
    await expect(detail.locator('.mw-detail__medication-box')).toHaveCount(4);
    const first = detail.locator('.mw-detail__medication-box').first();
    await first.getByRole('radio', { name: /Mucho/ }).click();

    await expect.poll(() => api.medicationBoxes.find((box) => box.expiry_month === 4 && box.expiry_year === year)!.content_level).toBe('mucho');
    await first.getByRole('button', { name: 'Retirar Caja 1' }).click();
    await page.getByRole('alertdialog', { name: '¿Retirar esta caja física?' }).getByRole('button', { name: 'Retirar caja' }).click();
    await expect.poll(() => api.medicationBoxes.find((box) => box.expiry_month === 4 && box.expiry_year === year)!.removed_at).not.toBeNull();
    await checkLayout(page, testInfo, 'detalle tras retirar');
  });

  test('editar la caja física de un borrador de lote', async ({ page, api }, testInfo) => {
    await visit(page, testInfo, '/app/batches/batch-botiquin', 'Medicamentos');
    await page.getByRole('list').getByRole('button', { name: /Jarabe, Revisar/ }).first().click();
    const editor = page.locator('app-draft-editor').filter({ visible: true });
    await expect(editor).toBeVisible();
    const year = new Date().getFullYear() + 1;
    const expiry = editor.getByRole('textbox', { name: 'Caducidad MM/AAAA' });
    await expect(expiry).toBeEnabled();
    await expiry.fill(`03${year}`);
    await expect(expiry).toHaveValue(`03/${year}`);
    await editor.getByRole('radio', { name: /Mucho/ }).click();
    await expect.poll(() => api.drafts.find((draft) => draft.id === 'draft-med')!.medication_boxes[0]).toMatchObject({
      expiry_month: 3, expiry_year: year, content_level: 'mucho',
    });
    await expiry.fill('03/2040');
    await expect(editor.getByText('Año fuera del rango permitido.')).toBeVisible();
    await expect.poll(() => api.drafts.find((draft) => draft.id === 'draft-med')!.medication_boxes[0].expiry_year).toBeNull();
    await checkLayout(page, testInfo, 'borrador de medicamento');
    await expect(editor.getByRole('button', { name: 'Quitar caja 1' })).toBeVisible();
  });
});
