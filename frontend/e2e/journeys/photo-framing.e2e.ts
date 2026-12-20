import type { Locator, Page, TestInfo } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

import {
  CASA,
  expect,
  expectNoHorizontalOverflow,
  isMobileProject,
  openItem,
  test,
  visit,
} from '../support/fixtures';

const ITEM_ID = 'item-taladro';
const ITEM_NAME = 'Taladro percutor';
const MARKED_PHOTO_URL = `/media/${CASA}/photos/marked-vertical.png`;
const MARKED_PORTRAIT = `
  <svg xmlns="http://www.w3.org/2000/svg" width="100" height="200" viewBox="0 0 100 200">
    <rect width="100" height="200" fill="#fff" />
    <rect width="100" height="60" fill="#d33" />
    <rect y="60" width="100" height="80" fill="#36c" />
    <rect y="140" width="100" height="60" fill="#2a5" />
    <text x="50" y="34" text-anchor="middle" fill="#fff" font-size="14">TOP</text>
    <text x="50" y="106" text-anchor="middle" fill="#fff" font-size="14">CENTER</text>
    <text x="50" y="178" text-anchor="middle" fill="#fff" font-size="14">BOTTOM</text>
  </svg>
`;

interface PhotoGeometry {
  naturalWidth: number;
  naturalHeight: number;
  orientation: string;
  objectFit: string;
  objectPosition: string;
  minWidth: string;
  minHeight: string;
  frameWidth: number;
  frameHeight: number;
  imageWidth: number;
  imageHeight: number;
  imageOffsetX: number;
  imageOffsetY: number;
  cropTop: number;
  cropBottom: number;
  imageComplete: boolean;
}

async function seedMarkedPortrait(page: Page, api: { items: Array<{ id: string; photo_url: string | null }> }): Promise<void> {
  const item = api.items.find((candidate) => candidate.id === ITEM_ID);
  if (!item) throw new Error(`Missing e2e item ${ITEM_ID}`);
  item.photo_url = MARKED_PHOTO_URL;
  await page.route('**/api/private-media/**/marked-vertical.png', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MARKED_PORTRAIT }),
  );
}

async function captureGeometry(frame: Locator, testInfo: TestInfo, label: string): Promise<PhotoGeometry> {
  await frame.scrollIntoViewIfNeeded();
  await expect.poll(() => frame.evaluate((frameElement) => {
    const image = frameElement instanceof HTMLImageElement ? frameElement : frameElement.querySelector('img');
    return !!image?.complete && image.naturalWidth > 0;
  })).toBe(true);
  const geometry = await frame.evaluate((frameElement): PhotoGeometry => {
    const element = frameElement instanceof HTMLImageElement ? frameElement : frameElement.querySelector('img') as HTMLImageElement;
    const style = getComputedStyle(element);
    const image = element.getBoundingClientRect();
    const frame = frameElement.getBoundingClientRect();
    const [xPosition = '50%', yPosition = '50%'] = style.objectPosition.split(' ');
    const percent = (value: string) => value === 'center' ? 50 : Number.parseFloat(value);
    const scale = style.objectFit === 'cover'
      ? Math.max(image.width / element.naturalWidth, image.height / element.naturalHeight)
      : Math.min(image.width / element.naturalWidth, image.height / element.naturalHeight);
    const renderedWidth = element.naturalWidth * scale;
    const renderedHeight = element.naturalHeight * scale;
    const renderedTop = image.top + (image.height - renderedHeight) * percent(yPosition) / 100;
    const renderedBottom = renderedTop + renderedHeight;
    const visibleTop = Math.max(frame.top, renderedTop);
    const visibleBottom = Math.min(frame.bottom, renderedBottom);
    const cropTop = Math.max(0, visibleTop - renderedTop) / scale;
    const cropBottom = Math.max(0, renderedBottom - visibleBottom) / scale;

    return {
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight,
      orientation: element.naturalHeight > element.naturalWidth ? 'portrait' : 'landscape-or-square',
      objectFit: style.objectFit,
      objectPosition: style.objectPosition,
      minWidth: style.minWidth,
      minHeight: style.minHeight,
      frameWidth: frame.width,
      frameHeight: frame.height,
      imageWidth: image.width,
      imageHeight: image.height,
      imageOffsetX: image.left - frame.left,
      imageOffsetY: image.top - frame.top,
      cropTop,
      cropBottom,
      imageComplete: element.complete,
    };
  });
  const screenshotPath = testInfo.outputPath(`${label}-marked-portrait.png`);
  const geometryPath = testInfo.outputPath(`${label}-geometry.json`);
  await frame.screenshot({ path: screenshotPath });
  await writeFile(geometryPath, JSON.stringify(geometry, null, 2));
  await testInfo.attach(`${label}-marked-portrait`, { path: screenshotPath, contentType: 'image/png' });
  await testInfo.attach(`${label}-geometry`, { path: geometryPath, contentType: 'application/json' });
  console.log(`[photo-framing] ${testInfo.project.name} ${label} ${JSON.stringify(geometry)}`);
  return geometry;
}

function expectCenteredCover(geometry: PhotoGeometry): void {
  expect(geometry.naturalWidth).toBe(100);
  expect(geometry.naturalHeight).toBe(200);
  expect(geometry.orientation).toBe('portrait');
  expect(geometry.objectFit).toBe('cover');
  expect(geometry.objectPosition).toBe('50% 50%');
  expect(Math.abs(geometry.cropTop - geometry.cropBottom)).toBeLessThan(0.1);
}

function expectCenteredContain(geometry: PhotoGeometry): void {
  expect(geometry.naturalWidth).toBe(100);
  expect(geometry.naturalHeight).toBe(200);
  expect(geometry.orientation).toBe('portrait');
  expect(geometry.objectFit).toBe('contain');
  expect(geometry.objectPosition).toBe('50% 50%');
  expect(geometry.cropTop).toBeLessThan(0.1);
  expect(geometry.cropBottom).toBeLessThan(0.1);
}

function photoForHome(page: Page, mode: 'list' | 'cards' | 'row'): Locator {
  if (mode === 'list') return page.locator('app-item-list tr').filter({ has: page.getByRole('button', { name: `Foto de ${ITEM_NAME}` }) }).locator('.mw-table__photo img');
  if (mode === 'cards') return page.locator('app-item-card').filter({ hasText: ITEM_NAME }).locator('.mw-card__photo img');
  return page.locator('app-item-row').filter({ has: page.getByRole('button', { name: `Abrir ${ITEM_NAME}` }) }).locator('.mw-row__photo img');
}

function photoForBox(page: Page, mode: 'list' | 'cards' | 'row'): Locator {
  if (mode === 'list') return page.locator('app-item-list tr').filter({ has: page.getByRole('button', { name: `Foto de ${ITEM_NAME}` }) }).locator('.mw-table__photo img');
  if (mode === 'cards') return page.locator('app-item-card').filter({ hasText: ITEM_NAME }).locator('.mw-card__photo img');
  return page.locator('app-item-row').filter({ has: page.getByRole('button', { name: `Abrir ${ITEM_NAME}` }) }).locator('.mw-row__photo img');
}

async function assertNoDocumentOverflow(page: Page): Promise<void> {
  const sizes = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  expect(sizes.scrollWidth, 'document horizontal overflow').toBeLessThanOrEqual(sizes.viewportWidth);
}

test.describe('Encuadre de fotos de artículo', () => {
  test.beforeEach(async ({ loginAs }) => {
    await loginAs('ana');
  });

  test('Inicio centra la miniatura vertical en lista, tarjetas y fila móvil', async ({ page, api }, testInfo) => {
    await seedMarkedPortrait(page, api);
    await visit(page, testInfo, '/app/home', ITEM_NAME);

    const modes: Array<'list' | 'cards' | 'row'> = isMobileProject(testInfo) ? ['row'] : ['list', 'cards'];
    const geometries: PhotoGeometry[] = [];
    for (const mode of modes) {
      if (mode !== 'row') {
        await page.getByRole('radiogroup', { name: 'Vista de resultados' }).getByRole('radio', { name: mode === 'list' ? 'Lista' : 'Tarjetas' }).click();
      }
      const geometry = await captureGeometry(photoForHome(page, mode).locator('..'), testInfo, `home-${mode}`);
      geometries.push(geometry);
      await expectNoHorizontalOverflow(page, testInfo, `home ${mode} photo`);
      await assertNoDocumentOverflow(page);
    }
    for (const geometry of geometries) expectCenteredCover(geometry);
  });

  test('Detalle de caja centra la miniatura vertical en lista, tarjetas y fila móvil', async ({ page, api }, testInfo) => {
    await seedMarkedPortrait(page, api);
    await visit(page, testInfo, '/app/boxes/box-herramientas', ITEM_NAME);

    const modes: Array<'list' | 'cards' | 'row'> = isMobileProject(testInfo) ? ['row'] : ['list', 'cards'];
    const geometries: PhotoGeometry[] = [];
    for (const mode of modes) {
      if (mode !== 'row') {
        await page.getByRole('radiogroup', { name: 'Vista de resultados' }).getByRole('radio', { name: mode === 'list' ? 'Lista' : 'Tarjetas' }).click();
      }
      const geometry = await captureGeometry(photoForBox(page, mode).locator('..'), testInfo, `box-${mode}`);
      geometries.push(geometry);
      await expectNoHorizontalOverflow(page, testInfo, `box ${mode} photo`);
      await assertNoDocumentOverflow(page);
    }
    for (const geometry of geometries) expectCenteredCover(geometry);
  });

  test('detalle y vista rápida muestran la foto completa, centrada y con cierre accesible', async ({ page, api }, testInfo) => {
    await seedMarkedPortrait(page, api);
    await visit(page, testInfo, '/app/home', ITEM_NAME);

    const itemDetail = await openItem(page, testInfo, ITEM_NAME);
    const detailImage = itemDetail.locator('.mw-detail__photo img');
    const detailGeometry = await captureGeometry(detailImage.locator('..'), testInfo, 'item-detail');
    await assertNoDocumentOverflow(page);

    if (isMobileProject(testInfo)) {
      const back = page.getByRole('button', { name: 'Volver a la lista' });
      await expect(back).toBeVisible();
      await back.tap();
      await expect(page).toHaveURL(/\/app\/home$/);
      await page.getByRole('button', { name: `Foto de ${ITEM_NAME}` }).tap();
    } else {
      const close = itemDetail.getByRole('button', { name: 'Cerrar detalle' });
      await expect(close).toBeVisible();
      await close.click();
      await expect(itemDetail).toHaveCount(0);

      const photoButton = page.getByRole('button', { name: `Foto de ${ITEM_NAME}` });
      await photoButton.click();
      const firstPreview = page.getByLabel(`Detalle de ${ITEM_NAME}`).first();
      await expect(firstPreview).toBeVisible();
      await page.keyboard.press('Escape');
      await page.mouse.move(1, 1);
      await expect(page.getByLabel(`Detalle de ${ITEM_NAME}`)).toHaveCount(0);

      await photoButton.focus();
      await page.keyboard.press('Enter');
    }

    const preview = page.getByLabel(`Detalle de ${ITEM_NAME}`).first();
    await expect(preview).toBeVisible();
    const previewGeometry = await captureGeometry(preview.locator('.item-detail-photo'), testInfo, 'quick-view');
    expectCenteredContain(detailGeometry);
    expectCenteredContain(previewGeometry);
    await assertNoDocumentOverflow(page);

    if (isMobileProject(testInfo)) {
      const close = preview.getByRole('button', { name: `Cerrar detalle de ${ITEM_NAME}` });
      await expect(close).toBeVisible();
      await close.tap();
    } else {
      await page.keyboard.press('Escape');
      await page.mouse.move(1, 1);
    }
    await expect(page.getByLabel(`Detalle de ${ITEM_NAME}`)).toHaveCount(0);
    await assertNoDocumentOverflow(page);
  });
});
