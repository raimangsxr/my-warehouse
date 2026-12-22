import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { environment } from '../core/environment';
import { createStandaloneComponent } from '../../testing/component-test-helpers';
import { BoxPickerService } from '../inventory/box-picker';
import { ManualSyncService } from '../services/manual-sync.service';
import { MedicationBoxActionsService } from '../services/medication-box-actions.service';
import { NotificationService } from '../services/notification.service';
import { SyncService } from '../services/sync.service';
import { HomeComponent } from './home.component';
import { TagCloudComponent } from './tag-cloud.component';

const ITEMS_URL = `${environment.apiBaseUrl}/warehouses/wh-test/items`;

describe('HomeComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    localStorage.removeItem('home_view_mode');
  });

  afterEach(() => {
    // The detail panel loads the item's «Últimos movimientos»; its own spec covers that request.
    httpMock?.match((request) => request.url.endsWith('/activity')).forEach((request) => request.cancelled || request.flush([]));
    httpMock?.match((request) => request.url.endsWith('/medication-boxes')).forEach((request) => request.cancelled || request.flush([]));
    httpMock?.verify();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function createHome(items = [] as ReturnType<typeof testItem>[]) {
    const fixture = await createStandaloneComponent(HomeComponent);
    httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne((request) => request.url.includes('/tags/cloud')).flush([{ tag: 'cocina', count: 2 }, { tag: 'taller', count: 1 }]);
    httpMock.expectOne((request) => request.url.includes('/boxes/tree')).flush([]);
    httpMock.expectOne((request) => request.url === ITEMS_URL).flush(items);
    fixture.detectChanges();
    return fixture;
  }

  function expectItemsRequest(predicate: (request: TestRequest['request']) => boolean = () => true): TestRequest {
    return httpMock.expectOne((request) => request.url === ITEMS_URL && request.method === 'GET' && predicate(request));
  }

  it('summarises items, units and boxes', async () => {
    const fixture = await createHome([
      testItem({ id: 'a', stock: 2, box_id: 'box-1' }),
      testItem({ id: 'b', stock: 1, box_id: 'box-1' }),
      testItem({ id: 'c', stock: 0, box_id: 'box-2' })
    ]);
    expect(fixture.nativeElement.querySelector('.home__summary').textContent.replace(/\s+/g, ' ')).toContain('3 artículos · 3 unidades · 2 cajas');
  });

  it('explains which item text fields are searchable', async () => {
    const fixture = await createHome();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[aria-label="Buscar artículo"]');
    expect(input.placeholder).toBe('Nombre, descripción, etiqueta, alias o ubicación');
  });

  it('debounces the search and cancels a pending one when a newer query is entered', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;

    component.setQuery('slow query');
    httpMock.expectNone((request) => request.url === ITEMS_URL);
    await new Promise((resolve) => setTimeout(resolve, 320));
    const slowRequest = expectItemsRequest((request) => request.params.get('q') === 'slow query');

    component.setQuery('latest query');
    expect(slowRequest.cancelled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 320));
    const latest = testItem({ id: 'latest-search-result', name: 'Latest result' });
    expectItemsRequest((request) => request.params.get('q') === 'latest query').flush([latest]);

    expect(component.items().map((item) => item.id)).toEqual([latest.id]);
  });

  it('maps the quick filters to the item query, «Con foto» included', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;

    component.setFilters({ favoritesOnly: true, stockZero: true, withPhoto: true });
    const request = expectItemsRequest();
    expect(request.request.params.get('favorites_only')).toBe('true');
    expect(request.request.params.get('stock_zero')).toBe('true');
    expect(request.request.params.get('with_photo')).toBe('true');
    request.flush([]);

    component.setFilters({ favoritesOnly: false, stockZero: false, withPhoto: false });
    const cleared = expectItemsRequest();
    expect(cleared.request.params.has('with_photo')).toBe(false);
    expect(cleared.request.params.has('favorites_only')).toBe(false);
    cleared.flush([]);
  });

  it('filters by one tag at a time and clears it', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;

    (fixture.nativeElement.querySelector('[aria-label^="Filtrar por etiqueta cocina"]') as HTMLButtonElement).click();
    expectItemsRequest((request) => request.params.get('tag') === 'cocina').flush([]);
    expect(component.tag()).toBe('cocina');
    fixture.detectChanges();

    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    buttons.find((button) => button.textContent?.trim() === 'Quitar etiqueta')!.click();
    expectItemsRequest((request) => !request.params.has('tag')).flush([]);
    expect(component.tag()).toBeNull();
  });

  it('uses the compact cloud on desktop and keeps the full tag sheet on mobile', async () => {
    const fixture = await createHome();
    const root = fixture.nativeElement as HTMLElement;
    let cloud = fixture.debugElement.query(By.directive(TagCloudComponent)).componentInstance as TagCloudComponent;
    expect(cloud.compact()).toBe(true);
    expect(root.querySelector('.home__tags')).not.toBeNull();

    fixture.componentInstance.phone.set(true);
    fixture.detectChanges();
    expect(root.querySelector('.home__tags')).toBeNull();

    const tagsChip = Array.from(root.querySelectorAll('mw-chip button')).find((button) => button.textContent?.trim() === 'Etiquetas') as HTMLButtonElement;
    tagsChip.click();
    fixture.detectChanges();
    expect(root.querySelector('mw-bottom-sheet .mw-sheet[aria-label="Etiquetas"]')).not.toBeNull();
    cloud = fixture.debugElement.query(By.directive(TagCloudComponent)).componentInstance as TagCloudComponent;
    expect(cloud.compact()).toBe(false);
    expect(cloud.displayedTags().map((entry) => entry.tag)).toEqual(['cocina', 'taller']);
    expect(cloud.displayedTags()).toHaveLength(2);
  });

  it('persists the selected view mode in localStorage', async () => {
    const fixture = await createHome();
    fixture.componentInstance.setViewMode('list');
    expect(localStorage.getItem('home_view_mode')).toBe('list');
    expect(fixture.componentInstance.viewMode()).toBe('list');
  });

  it.each(['cards', 'list'] as const)('shows and pins the photo quick view from the %s view', async (viewMode) => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const item = testItem({ id: `preview-${viewMode}`, name: `Artículo ${viewMode}`, photo_url: 'https://example.com/item.jpg', stock: 0, tags: ['muestra'] });
    component.items.set([item]);
    component.setViewMode(viewMode);
    fixture.detectChanges();

    const photo = fixture.nativeElement.querySelector(`[aria-label="Foto de ${item.name}"]`) as HTMLElement;
    photo.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    expect(component.preview.item()?.id).toBe(item.id);
    expect(component.preview.pinned()).toBe(false);
    expect(fixture.nativeElement.querySelector('.item-detail-stock')?.textContent).toContain('Stock: 0');

    (fixture.nativeElement.querySelector('.mw-preview') as HTMLElement).dispatchEvent(new MouseEvent('mouseenter'));
    photo.dispatchEvent(new MouseEvent('mouseleave'));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(component.preview.item()?.id).toBe(item.id);

    photo.click();
    fixture.detectChanges();
    expect(component.preview.pinned()).toBe(true);
    (fixture.nativeElement.querySelector('.mw-preview__backdrop') as HTMLElement).click();
    fixture.detectChanges();
    expect(component.preview.item()).toBeNull();

    photo.click();
    fixture.detectChanges();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.preview.item()).toBeNull();
  });

  it('opens the photo quick view as a modal on touch screens', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('pointer: coarse'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    }));
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const item = testItem({ id: 'preview-touch', photo_url: 'https://example.com/item.jpg' });
    component.items.set([item]);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector(`[aria-label="Foto de ${item.name}"]`) as HTMLElement).click();
    fixture.detectChanges();
    expect(component.preview.modal()).toBe(true);
    (fixture.nativeElement.querySelector('.item-detail-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.preview.item()).toBeNull();
  });

  it('opens the detail panel from a card, closes it with Escape and returns the focus', async () => {
    const item = testItem({ id: 'detail-1', name: 'Taladro', description: 'Percutor', aliases: ['taladradora'] });
    const fixture = await createHome([item]);
    const open = fixture.nativeElement.querySelector('[aria-label="Abrir Taladro"]') as HTMLButtonElement;
    open.focus();
    open.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const panel = fixture.nativeElement.querySelector('aside[aria-label="Detalle del artículo"]') as HTMLElement;
    expect(panel.textContent).toContain('Percutor');
    expect(panel.textContent).not.toContain('Ubicación física');
    expect(panel.textContent).toContain('taladradora');
    await vi.waitFor(() => expect(document.activeElement?.classList.contains('mw-detail__name')).toBe(true));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('aside[aria-label="Detalle del artículo"]')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(open));
  });

  it('keeps the panel open when Escape closes a dialog above it', async () => {
    const item = testItem({ id: 'detail-2', name: 'Sierra' });
    const fixture = await createHome([item]);
    (fixture.nativeElement.querySelector('[aria-label="Abrir Sierra"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const dialog = TestBed.inject(MatDialog);
    vi.spyOn(dialog, 'openDialogs', 'get').mockReturnValue([{} as MatDialogRef<unknown>]);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('aside[aria-label="Detalle del artículo"]')).not.toBeNull();
  });

  it('opens the detail screen on phones', async () => {
    const fixture = await createHome();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.componentInstance.phone.set(true);
    fixture.componentInstance.openItem$(testItem({ id: 'phone-item' }));
    expect(navigate).toHaveBeenCalledWith(['/app/items', 'phone-item', 'view']);
  });

  it('updates the favourite and the stock after API success', async () => {
    const fixture = await createHome([testItem({ id: 'item-1', name: 'Martillo', is_favorite: false, stock: 2 })]);
    const component = fixture.componentInstance;

    (fixture.nativeElement.querySelector('[aria-label="Favorito Martillo"]') as HTMLButtonElement).click();
    httpMock.expectOne(`${ITEMS_URL}/item-1/favorite`).flush(testItem({ id: 'item-1', name: 'Martillo', is_favorite: true, stock: 2 }));
    await vi.waitFor(() => expect(component.items()[0].is_favorite).toBe(true));

    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[aria-label="Stock: 2, editar"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const stockInput = fixture.nativeElement.querySelector('.mq__input') as HTMLInputElement;
    stockInput.value = '3';
    stockInput.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.mq__actions button[type="submit"]') as HTMLButtonElement).click();
    const stock = httpMock.expectOne(`${ITEMS_URL}/item-1/stock/set`);
    expect(stock.request.body).toEqual({ target_stock: 3, expected_stock: 2, command_id: expect.any(String) });
    stock.flush(testItem({ id: 'item-1', name: 'Martillo', is_favorite: true, stock: 3 }));
    await vi.waitFor(() => expect(component.items()[0].stock).toBe(3));
  });

  it('routes medication stock buttons through physical-box actions and reloads after confirmation', async () => {
    const medication = testItem({ id: 'item-med', name: 'Analgésico', box_kind: 'medication', stock: 1 });
    const fixture = await createHome([medication]);
    const component = fixture.componentInstance;
    const medicationActions = TestBed.inject(MedicationBoxActionsService);
    const adjust = vi.spyOn(medicationActions, 'adjustStock').mockResolvedValue(true);

    (fixture.nativeElement.querySelector('[aria-label="Sumar una unidad a Analgésico"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(adjust).toHaveBeenCalledWith('wh-test', medication, 1));
    const refreshed = expectItemsRequest();
    refreshed.flush([testItem({ ...medication, stock: 2, next_expiry: '03/2028' })]);
    await vi.waitFor(() => expect(component.items()[0].stock).toBe(2));
    httpMock.expectNone(`${ITEMS_URL}/item-med/stock/adjust`);
  });

  it('shows physical medication boxes in the desktop side panel', async () => {
    const medication = testItem({ id: 'item-med-detail', name: 'Analgésico', box_kind: 'medication', stock: 1, next_expiry: '03/2028' });
    const fixture = await createHome([medication]);
    const component = fixture.componentInstance;
    component.phone.set(false);
    component.wide.set(true);
    component.openItem$(medication);
    fixture.detectChanges();

    httpMock.expectOne(`${ITEMS_URL}/item-med-detail/medication-boxes`).flush([
      {
        id: 'physical-1',
        warehouse_id: 'wh-test',
        item_id: medication.id,
        expiry_month: 3,
        expiry_year: 2028,
        content_level: 'poco',
        version: 1,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        removed_at: null
      }
    ]);
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('aside[aria-label="Detalle del artículo"]') as HTMLElement;
    expect(panel.textContent).toContain('Caja 1');
    expect(panel.textContent).toContain('03/2028');
    expect(panel.querySelector('mw-content-level-toggle [role="radio"]:last-child')?.getAttribute('aria-checked')).toBe('true');
  });

  it('reports an offline queued action as info without an error message', async () => {
    const fixture = await createHome([testItem({ id: 'item-offline', stock: 3 })]);
    const component = fixture.componentInstance;
    vi.spyOn(TestBed.inject(SyncService), 'enqueueCommand').mockResolvedValue();
    const notifications = TestBed.inject(NotificationService);
    const info = vi.spyOn(notifications, 'info');
    const error = vi.spyOn(notifications, 'error');

    void component.adjustStock(component.items()[0], 1);
    httpMock.expectOne(`${ITEMS_URL}/item-offline/stock/adjust`).flush({}, { status: 0, statusText: 'offline' });

    await vi.waitFor(() => expect(component.items()[0].stock).toBe(4));
    expect(info).toHaveBeenCalledWith('Sin conexión: ajuste de stock en cola para sincronizar.');
    expect(error).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBe('');
  });

  it('sends one item to the trash without a confirmation and undoes it', async () => {
    const fixture = await createHome([testItem({ id: 'gone', name: 'Viejo' }), testItem({ id: 'kept' })]);
    const component = fixture.componentInstance;
    let undo: (() => void) | undefined;
    vi.spyOn(TestBed.inject(NotificationService), 'undo').mockImplementation((_message, onUndo) => {
      undo = onUndo;
      return {} as never;
    });

    const trashed = component.trashItems([component.items()[0]]);
    httpMock.expectOne((request) => request.method === 'DELETE' && request.url === `${ITEMS_URL}/gone`).flush({ message: 'ok' });
    expect(await trashed).toBe(true);
    expect(component.items().map((item) => item.id)).toEqual(['kept']);
    httpMock.expectOne((request) => request.url.includes('/tags/cloud')).flush([]);

    undo!();
    httpMock.expectOne(`${ITEMS_URL}/gone/restore`).flush(testItem({ id: 'gone' }));
    await vi.waitFor(() => expectItemsRequest().flush([testItem({ id: 'gone' }), testItem({ id: 'kept' })]));
    httpMock.expectOne((request) => request.url.includes('/tags/cloud')).flush([]);
    expect(component.items()).toHaveLength(2);
  });

  it('enters and leaves the selection mode, clearing the selection', async () => {
    const fixture = await createHome([testItem({ id: 'a', name: 'Uno' }), testItem({ id: 'b', name: 'Dos' })]);
    const component = fixture.componentInstance;

    component.toggleSelecting();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('input[aria-label="Seleccionar Uno"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect([...component.selectedIds()]).toEqual(['a']);
    expect(fixture.nativeElement.querySelector('.mw-selbar__count').textContent).toContain('1 seleccionado');

    const buttons = [...fixture.nativeElement.querySelectorAll('.mw-selbar button')] as HTMLButtonElement[];
    buttons.find((button) => button.textContent?.trim() === 'Cancelar')!.click();
    fixture.detectChanges();
    expect(component.selecting()).toBe(false);
    expect(component.selectedIds().size).toBe(0);
    expect(fixture.nativeElement.querySelector('input[aria-label="Seleccionar Uno"]')).toBeNull();

    component.startSelection('b');
    expect([...component.selectedIds()]).toEqual(['b']);
  });

  it('moves the selection to the picked box', async () => {
    const fixture = await createHome([testItem({ id: 'a', box_id: 'box-1' }), testItem({ id: 'b', box_id: 'box-2' })]);
    const component = fixture.componentInstance;
    const pick = vi.spyOn(TestBed.inject(BoxPickerService), 'pick').mockResolvedValue('box-9');
    component.startSelection('a');
    component.toggleSelected('b');

    const moved = component.moveSelection();
    const batch = await vi.waitFor(() => httpMock.expectOne(`${ITEMS_URL}/batch`));
    expect(pick).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Mover 2 artículos',
      currentBoxId: null,
      boxKind: 'normal'
    }));
    expect(batch.request.body).toEqual({ item_ids: ['a', 'b'], action: 'move', target_box_id: 'box-9' });
    batch.flush({ message: 'ok' });
    await moved;
    expectItemsRequest().flush([]);
    expect(component.selectedIds().size).toBe(0);
  });

  it('does not open a bulk move for mixed normal and medication items', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const pick = vi.spyOn(TestBed.inject(BoxPickerService), 'pick').mockResolvedValue('box-9');
    const notification = vi.spyOn(TestBed.inject(NotificationService), 'error');

    const moved = await component.moveItems([
      testItem({ id: 'normal', box_kind: 'normal' }),
      testItem({ id: 'medication', box_kind: 'medication' })
    ]);

    expect(moved).toBe(false);
    expect(pick).not.toHaveBeenCalled();
    expect(notification).toHaveBeenCalledWith('Selecciona artículos del mismo tipo para moverlos juntos.');
  });

  it('applies the batch favourite and the trash with undo to the selection', async () => {
    const fixture = await createHome([testItem({ id: 'a' }), testItem({ id: 'b' })]);
    const component = fixture.componentInstance;
    const undo = vi.spyOn(TestBed.inject(NotificationService), 'undo').mockReturnValue({} as never);
    component.startSelection('a');
    component.toggleSelected('b');

    const favorite = component.favoriteSelection(true);
    const favoriteRequest = httpMock.expectOne(`${ITEMS_URL}/batch`);
    expect(favoriteRequest.request.body).toEqual({ item_ids: ['a', 'b'], action: 'favorite' });
    favoriteRequest.flush({ message: 'ok' });
    await favorite;
    expectItemsRequest().flush([testItem({ id: 'a' }), testItem({ id: 'b' })]);
    expect(component.selectedIds().size).toBe(0);

    component.toggleSelected('a');
    component.toggleSelected('b');
    const trash = component.trashSelection();
    const trashRequest = httpMock.expectOne(`${ITEMS_URL}/batch`);
    expect(trashRequest.request.body).toEqual({ item_ids: ['a', 'b'], action: 'delete' });
    trashRequest.flush({ message: 'ok' });
    await trash;
    httpMock.expectOne((request) => request.url.includes('/tags/cloud')).flush([]);
    expect(component.items()).toEqual([]);
    expect(undo).toHaveBeenCalledWith('2 artículos enviados a la papelera.', expect.any(Function), 'Deshacer', 6000);
  });

  it('syncs when pulled past the threshold and not before', async () => {
    const fixture = await createHome();
    const run = vi.spyOn(TestBed.inject(ManualSyncService), 'run').mockResolvedValue(true);
    fixture.componentInstance.onPullEnd(30);
    expect(run).not.toHaveBeenCalled();
    fixture.componentInstance.onPullEnd(70);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
