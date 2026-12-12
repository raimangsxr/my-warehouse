import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { environment } from '../core/environment';
import { createStandaloneComponent } from '../../testing/component-test-helpers';
import { NotificationService } from '../services/notification.service';
import { SyncService } from '../services/sync.service';
import { WarehouseService } from '../services/warehouse.service';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
  });

  afterEach(() => {
    if (httpMock) {
      httpMock.verify();
    }
  });

  async function createHome() {
    const fixture = await createStandaloneComponent(HomeComponent);
    httpMock = TestBed.inject(HttpTestingController);

    // Initial ngOnInit requests
    httpMock.expectOne((request) => request.url.includes('/tags/cloud')).flush([]);
    httpMock.expectOne((request) => request.url.includes('/boxes/tree')).flush([]);
    httpMock.expectOne((request) => request.url.includes('/items')).flush([]);

    return fixture;
  }

  it('should create', async () => {
    const fixture = await createHome();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('explains which item text fields are searchable', async () => {
    const fixture = await createHome();
    const input: HTMLInputElement | null = fixture.nativeElement.querySelector('input[formControlName="q"]');

    expect(input?.placeholder).toBe('título, descripción, tags, alias, ubicación');
  });

  it('persists selected view mode in localStorage', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;

    component.setViewMode('list');
    expect(localStorage.getItem('home_view_mode')).toBe('list');
    expect(component.viewMode).toBe('list');
  });

  it('toggles batch selection state', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;

    component.toggleBatchActions();
    expect(component.batchActionsExpanded).toBe(true);

    component.toggleSelected('item-1');
    expect(component.selectedItemIds.has('item-1')).toBe(true);

    component.toggleBatchActions();
    expect(component.batchActionsExpanded).toBe(false);
    expect(component.selectedItemIds.size).toBe(0);
  });

  it('toggles active tag filter', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;

    component.toggleTag('tools');
    expect(component.activeTag).toBe('tools');

    httpMock.expectOne((request) => request.url.includes('/items')).flush([]);

    component.toggleTag('tools');
    expect(component.activeTag).toBeNull();
    httpMock.expectOne((request) => request.url.includes('/items')).flush([]);
  });

  it('updates favorite state after API success', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const item = testItem({ id: 'item-1', is_favorite: false });
    component.items = [item];

    component.toggleFavorite(item);

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-1/favorite`);
    req.flush(testItem({ id: 'item-1', is_favorite: true }));

    expect(component.items[0].is_favorite).toBe(true);
  });

  it('adjusts stock after API success', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const item = testItem({ id: 'item-1', stock: 3 });
    component.items = [item];

    component.adjustStock(item, 1);

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-1/stock/adjust`);
    expect(req.request.body).toMatchObject({ delta: 1 });
    req.flush(testItem({ id: 'item-1', stock: 4 }));

    expect(component.items[0].stock).toBe(4);
  });

  it('deletes item after confirmation', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const item = testItem({ id: 'item-del', name: 'To delete' });
    component.items = [item];
    component.selectedItemIds.add(item.id);

    component.deleteItem(item);

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-del`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'deleted' });

    expect(component.items).toEqual([]);
    expect(component.selectedItemIds.has(item.id)).toBe(false);
    expect(notificationService.success).toHaveBeenCalledWith('Artículo enviado a papelera.');
  });

  it('toggles quick filter controls', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;

    expect(component.filtersForm.controls.favoritesOnly.value).toBe(false);
    component.toggleQuickFilter('favoritesOnly');
    expect(component.filtersForm.controls.favoritesOnly.value).toBe(true);

    component.toggleQuickFilter('stockZero');
    expect(component.filtersForm.controls.stockZero.value).toBe(true);
  });

  it('batch moves selected items to target box', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');

    component.selectedItemIds.add('item-1');
    component.selectedItemIds.add('item-2');
    component.targetBoxId = 'box-target';
    component.batchMove();

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/batch`);
    expect(req.request.body).toEqual({
      item_ids: ['item-1', 'item-2'],
      action: 'move',
      target_box_id: 'box-target'
    });
    req.flush({ message: 'ok' });
    httpMock.expectOne((request) => request.url.includes('/items')).flush([]);

    expect(notificationService.success).toHaveBeenCalledWith('Lote movido correctamente.');
  });

  it('batch deletes selected items after confirmation', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    component.selectedItemIds.add('item-1');
    component.batchDelete();

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/batch`);
    expect(req.request.body).toEqual({
      item_ids: ['item-1'],
      action: 'delete'
    });
    req.flush({ message: 'ok' });
    httpMock.expectOne((request) => request.url.includes('/items')).flush([]);

    expect(notificationService.success).toHaveBeenCalledWith('Lote enviado a papelera.');
  });

  it('batch favorites selected items', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');

    component.selectedItemIds.add('item-1');
    component.batchFavorite(true);

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/batch`);
    expect(req.request.body).toEqual({
      item_ids: ['item-1'],
      action: 'favorite'
    });
    req.flush({ message: 'ok' });
    httpMock.expectOne((request) => request.url.includes('/items')).flush([]);

    expect(notificationService.success).toHaveBeenCalledWith('Favoritos del lote actualizados.');
  });

  it.each([0, 400, 403, 404, 409, 500])('classifies favorite and stock failures with status %i', async (status) => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const sync = TestBed.inject(SyncService);
    const notifications = TestBed.inject(NotificationService);
    const enqueue = vi.spyOn(sync, 'enqueueCommand').mockResolvedValue();
    const error = vi.spyOn(notifications, 'error');
    component.items = [testItem({ id: 'item-failure', stock: 3, is_favorite: false })];

    component.toggleFavorite(component.items[0]);
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-failure/favorite`)
      .flush({}, { status, statusText: 'failure' });
    await vi.waitFor(() => expect(enqueue).toHaveBeenCalledTimes(status === 0 ? 1 : 0));
    if (status === 0) await vi.waitFor(() => expect(component.items[0].is_favorite).toBe(true));
    else expect(component.items[0].is_favorite).toBe(false);

    component.adjustStock(component.items[0], 1);
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-failure/stock/adjust`)
      .flush({}, { status, statusText: 'failure' });
    await vi.waitFor(() => expect(enqueue).toHaveBeenCalledTimes(status === 0 ? 2 : 0));
    if (status === 0) await vi.waitFor(() => expect(component.items[0].stock).toBe(4));
    else expect(component.items[0].stock).toBe(3);
    expect(error).toHaveBeenCalledTimes(status === 0 ? 0 : 2);
  });

  it('lets a contributor send pending commands without administrative pull', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    TestBed.inject(WarehouseService).selectedWarehouseRole.set('contributor');
    const sync = TestBed.inject(SyncService);
    const push = vi.spyOn(sync, 'pushQueue').mockResolvedValue({
      queueCountBefore: 2, queueCountAfter: 0, applied: 2, skipped: 0, conflicts: 0, lastSeq: 0
    });
    const pull = vi.spyOn(sync, 'pull');
    component.syncQueueCount = 2;
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('[aria-label="Enviar comandos pendientes"]');
    expect(button.disabled).toBe(false);
    button.click();
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('wh-test'));
    await vi.waitFor(() => expect(component.syncQueueCount).toBe(0));
    expect(pull).not.toHaveBeenCalled();
    httpMock.expectOne((request) => request.url.includes('/items')).flush([]);
  });

  it('keeps the queue visible after a rejected manual push', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const sync = TestBed.inject(SyncService);
    vi.spyOn(sync, 'pushQueue').mockRejectedValue(new Error('Forbidden'));
    vi.spyOn(sync, 'getQueueCount').mockResolvedValue(2);
    component.syncQueueCount = 2;
    await component.sendPendingCommands();
    expect(component.syncQueueCount).toBe(2);
    expect(TestBed.inject(WarehouseService).selectedWarehouseRole()).not.toBe('administrator');
  });


  it('does not present an offline manual attempt as sent', async () => {
    const fixture = await createHome();
    const component = fixture.componentInstance;
    const sync = TestBed.inject(SyncService);
    vi.spyOn(sync, 'isOnline').mockReturnValue(false);
    const push = vi.spyOn(sync, 'pushQueue');
    const error = vi.spyOn(TestBed.inject(NotificationService), 'error');
    component.syncQueueCount = 1;
    await component.sendPendingCommands();
    expect(push).not.toHaveBeenCalled();
    expect(component.syncQueueCount).toBe(1);
    expect(error).toHaveBeenCalledWith('Sin conexión: los comandos siguen pendientes.');
  });

});
