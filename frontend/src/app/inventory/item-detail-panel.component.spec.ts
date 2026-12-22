import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { environment } from '../core/environment';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { MedicationBoxActionsService } from '../services/medication-box-actions.service';
import { MedicationBox } from '../services/medication-box.service';
import { ItemDetailPanelComponent } from './item-detail-panel.component';

describe('ItemDetailPanelComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => localStorage.setItem('mw_selected_warehouse_id', 'wh-test'));

  afterEach(() => {
    httpMock?.match(() => true).forEach((request) => request.cancelled || request.flush([]));
    httpMock?.verify();
    vi.restoreAllMocks();
  });

  function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ imports: [ItemDetailPanelComponent], providers: [provideRouter([]), ...provideCommonTestProviders()] });
    const fixture = TestBed.createComponent(ItemDetailPanelComponent);
    fixture.componentRef.setInput(
      'item',
      testItem({ id: 'it-1', name: 'Taladro', box_path: ['Garaje', 'Herramientas'], tags: ['bricolaje'], aliases: ['taladradora'] }),
    );
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    httpMock = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    const events: string[] = [];
    const panel = fixture.componentInstance;
    for (const name of ['closed', 'favoriteToggle', 'move', 'trash', 'reprocess'] as const) panel[name].subscribe(() => events.push(name));
    panel.stockSet.subscribe(({ target, expected }) => events.push(`stock:${target}:${expected}`));
    const button = (label: string) => Array.from(el.querySelectorAll('button')).find((node) => (node.getAttribute('aria-label') ?? node.textContent?.replace(node.querySelector('mat-icon')?.textContent ?? '', '').trim()) === label) as HTMLButtonElement | undefined;
    return { fixture, el, panel, events, button, httpMock };
  }

  it('is a region named by the item, with its data and a navigable box path', () => {
    const { el } = render({ pathIds: ['box-garaje', 'box-herramientas'] });
    const section = el.querySelector('section') as HTMLElement;
    const heading = el.querySelector('h2') as HTMLElement;
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent?.trim()).toBe('Taladro');
    const links = Array.from(el.querySelectorAll('nav[aria-label="Ruta de la caja"] a')).map((link) => [link.textContent?.trim(), link.getAttribute('href')]);
    expect(links).toEqual([
      ['Garaje', '/app/boxes/box-garaje'],
      ['Herramientas', '/app/boxes/box-herramientas'],
    ]);
    const text = el.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).not.toContain('Ubicación física');
    expect(text).toContain('#bricolaje');
    expect(text).toContain('taladradora');
    expect(el.querySelector('a[href="/app/items/it-1"]')?.textContent).toContain('Editar');
  });

  it('emits its actions and hides close and reprocess unless enabled', () => {
    const { fixture, el, events, button } = render();
    expect(button('Cerrar detalle')).toBeUndefined();
    expect(button('Reprocesar etiquetas')).toBeUndefined();
    button('Favorito Taladro')!.click();
    button('Stock: 3, editar')!.click();
    fixture.detectChanges();
    const input = el.querySelector('.mq__input') as HTMLInputElement;
    input.value = '8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const submit = el.querySelector('.mq__actions button[type="submit"]') as HTMLButtonElement;
    submit.click();
    fixture.detectChanges();
    button('Mover')!.click();
    button('Papelera')!.click();
    expect(events).toEqual(['favoriteToggle', 'stock:8:3', 'move', 'trash']);
  });

  it('offers close and reprocess when asked, and focuses the heading', () => {
    const { el, panel, events, button } = render({ closable: true, canReprocess: true });
    document.body.appendChild(el);
    button('Cerrar detalle')!.click();
    button('Reprocesar etiquetas')!.click();
    expect(events).toEqual(['closed', 'reprocess']);
    panel.focusHeading();
    expect(document.activeElement).toBe(el.querySelector('h2'));
    el.remove();
  });

  it('orders available boxes stably and lets members update content or confirm a removal', async () => {
    const medication = testItem({ id: 'it-1', name: 'Analgésico', box_kind: 'medication', stock: 2, next_expiry: '03/2027' });
    const { fixture, el, panel, httpMock } = render({ item: medication });
    const boxesUrl = `${environment.apiBaseUrl}/warehouses/wh-test/items/it-1/medication-boxes`;
    httpMock.expectOne(boxesUrl).flush([
      medicationBox('z-equal', 3, 2027, '2026-02-01T00:00:00Z'),
      medicationBox('a-equal', 3, 2027, '2026-02-01T00:00:00Z'),
      medicationBox('late', 9, 2028),
      medicationBox('retired', 1, 2027, '2026-03-01T00:00:00Z', '2026-03-02T00:00:00Z'),
    ]);
    fixture.detectChanges();
    const labels = () => Array.from(el.querySelectorAll('.mw-detail__medication-box-title')).map((node) => `${node.querySelector('strong')?.textContent?.trim()} ${node.querySelector('span')?.textContent?.trim()}`.replace(/\s+/g, ' '));
    expect(labels()).toEqual(['Caja 1 · 03/2027', 'Caja 2 · 03/2027', 'Caja 3 · 09/2028']);
    expect(el.textContent).toContain('Caducidad próxima: 03/2027');

    const actions = TestBed.inject(MedicationBoxActionsService);
    const update = vi.spyOn(actions, 'updateContent').mockResolvedValue(true);
    const remove = vi.spyOn(actions, 'removeFromDetail').mockResolvedValue(true);
    const changed: string[] = [];
    panel.medicationStockChanged.subscribe(() => changed.push('stock'));
    const content = el.querySelector('.mw-detail__medication-box mw-content-level-toggle [role="radio"]:last-child') as HTMLButtonElement;
    content.click();
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith('wh-test', medication, expect.objectContaining({ id: 'a-equal' }), 'poco'));
    expect(panel.medicationBoxes()[0].content_level).toBe('poco');

    (el.querySelector('[aria-label="Retirar Caja 1"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith('wh-test', medication, expect.objectContaining({ id: 'a-equal' }), 1));
    await vi.waitFor(() => expect(panel.medicationBoxes().map((box) => box.id)).toEqual(['z-equal', 'late']));
    fixture.detectChanges();
    expect(changed).toEqual(['stock']);
    expect(labels()).toEqual(['Caja 1 · 03/2027', 'Caja 2 · 09/2028']);
  });

  it('adds from the header and restores content after a failed save', async () => {
    const medication = testItem({ id: 'it-1', name: 'Analgésico', box_kind: 'medication', stock: 1, next_expiry: '03/2027' });
    const { fixture, el, panel, httpMock } = render({ item: medication });
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/it-1/medication-boxes`).flush([medicationBox('b-1', 3, 2027)]);
    fixture.detectChanges();
    const actions = TestBed.inject(MedicationBoxActionsService);
    vi.spyOn(actions, 'adjustStock').mockResolvedValue(true);
    const update = vi.spyOn(actions, 'updateContent').mockImplementation(async () => {
      actions.contentErrors.set({ 'b-1': 'Sin conexión: no se pudo guardar el contenido.' });
      return false;
    });
    const changed = vi.fn();
    panel.medicationStockChanged.subscribe(changed);
    (Array.from(el.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Añadir caja') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(actions.adjustStock).toHaveBeenCalledWith('wh-test', medication, 1);
    const poco = el.querySelector('mw-content-level-toggle [role="radio"]:last-child') as HTMLButtonElement;
    poco.click();
    await vi.waitFor(() => expect(update).toHaveBeenCalled());
    fixture.detectChanges();
    expect(panel.medicationBoxes()[0].content_level).toBe('mucho');
    expect(el.querySelector('mw-content-level-toggle [role="radio"]:first-child')?.getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('.mw-detail__medication-error')?.textContent).toContain('Sin conexión');
  });

  it('shows connectivity failure in the box section and retries', () => {
    const medication = testItem({ id: 'it-1', box_kind: 'medication', stock: 1 });
    const { fixture, el, httpMock } = render({ item: medication });
    const url = `${environment.apiBaseUrl}/warehouses/wh-test/items/it-1/medication-boxes`;
    httpMock.expectOne(url).error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    expect(el.querySelector('.mw-detail__medication-error')?.textContent).toContain('Sin conexión');
    (Array.from(el.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Reintentar') as HTMLButtonElement).click();
    httpMock.expectOne(url).flush([]);
    fixture.detectChanges();
    expect(el.textContent).toContain('Sin cajas físicas disponibles');
  });

  it('shows no next expiry when a medication has no available physical boxes', () => {
    const medication = testItem({ id: 'it-1', name: 'Agotado', box_kind: 'medication', stock: 0, next_expiry: null });
    const { fixture, el, httpMock } = render({ item: medication });
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/it-1/medication-boxes`).flush([]);
    fixture.detectChanges();
    expect(el.textContent).toContain('Caducidad próxima: —');
    expect(el.textContent).toContain('Sin cajas físicas disponibles. El artículo sigue en el inventario.');
    expect(el.querySelector('mw-quantity-stepper')).toBeNull();
    expect(el.textContent).toContain('Añadir caja');
  });
});

function medicationBox(
  id: string,
  expiry_month: number,
  expiry_year: number,
  created_at = '2026-01-01T00:00:00Z',
  removed_at: string | null = null,
): MedicationBox {
  return {
    id,
    warehouse_id: 'wh-test',
    item_id: 'it-1',
    expiry_month,
    expiry_year,
    content_level: 'mucho',
    version: 1,
    created_at,
    updated_at: created_at,
    removed_at,
  };
}
