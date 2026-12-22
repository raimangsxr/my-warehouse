import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ItemActionsService } from './item-actions.service';
import { NotificationService } from './notification.service';
import { SyncService } from './sync.service';

const base = `${environment.apiBaseUrl}/warehouses/wh-test/items`;

describe('ItemActionsService', () => {
  let service: ItemActionsService;
  let httpMock: HttpTestingController;
  let enqueue: MockInstance<SyncService['enqueueCommand']>;
  let notifications: NotificationService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...provideCommonTestProviders()] });
    service = TestBed.inject(ItemActionsService);
    httpMock = TestBed.inject(HttpTestingController);
    notifications = TestBed.inject(NotificationService);
    enqueue = vi.spyOn(TestBed.inject(SyncService), 'enqueueCommand').mockResolvedValue();
  });

  afterEach(() => httpMock.verify());

  it('returns the server item when the favourite succeeds', async () => {
    const item = { ...testItem({ id: 'i1', is_favorite: false }), extra: 'kept' };
    const pending = service.toggleFavorite('wh-test', item);
    const req = httpMock.expectOne(`${base}/i1/favorite`);
    expect(req.request.body).toEqual({ is_favorite: true });
    req.flush(testItem({ id: 'i1', is_favorite: true }));
    const result = await pending;
    expect(result?.is_favorite).toBe(true);
    expect(result?.extra).toBe('kept');
    expect(enqueue).not.toHaveBeenCalled();
  });

  it.each([0, 400, 403, 404, 409, 500])('classifies favourite and stock failures with status %i', async (status) => {
    const error = vi.spyOn(notifications, 'error');
    const info = vi.spyOn(notifications, 'info');
    const item = testItem({ id: 'i2', stock: 3, is_favorite: false });

    const favorite = service.toggleFavorite('wh-test', item);
    httpMock.expectOne(`${base}/i2/favorite`).flush({}, { status, statusText: 'failure' });
    const favoriteResult = await favorite;

    const stock = service.adjustStock('wh-test', item, 1);
    await vi.waitFor(() => httpMock.expectOne(`${base}/i2/stock/adjust`).flush({}, { status, statusText: 'failure' }));
    const stockResult = await stock;

    if (status === 0) {
      expect(favoriteResult?.is_favorite).toBe(true);
      expect(stockResult?.stock).toBe(4);
      expect(enqueue).toHaveBeenCalledTimes(2);
      expect(enqueue.mock.calls[0][1]).toMatchObject({ type: 'item.favorite', entity_id: 'i2', payload: {} });
      expect(enqueue.mock.calls[1][1]).toMatchObject({ type: 'stock.adjust', entity_id: 'i2', payload: { delta: 1 } });
      expect(info).toHaveBeenCalledTimes(2);
      expect(error).not.toHaveBeenCalled();
    } else {
      expect(favoriteResult).toBeNull();
      expect(stockResult).toBeNull();
      expect(enqueue).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledTimes(2);
    }
  });

  it('uses the command id it queues for the online stock request', async () => {
    const pending = service.adjustStock('wh-test', testItem({ id: 'i3', stock: 1 }), -1);
    const req = httpMock.expectOne(`${base}/i3/stock/adjust`);
    expect(req.request.body.delta).toBe(-1);
    expect(req.request.body.command_id).toEqual(expect.any(String));
    req.flush(testItem({ id: 'i3', stock: 0 }));
    expect((await pending)?.stock).toBe(0);
  });

  it('sets stock with the opening value and returns the server response', async () => {
    const item = testItem({ id: 'set-stock', stock: 1 });
    const pending = service.setStock('wh-test', item, 300, 1);
    const req = httpMock.expectOne(`${base}/set-stock/stock/set`);
    expect(req.request.body).toMatchObject({ target_stock: 300, expected_stock: 1 });
    expect(req.request.body.command_id).toEqual(expect.any(String));
    req.flush(testItem({ id: 'set-stock', stock: 300 }));
    expect(await pending).toMatchObject({ conflict: false, item: { stock: 300 } });
  });

  it('queues the exact same absolute command id after a connectivity failure', async () => {
    const item = testItem({ id: 'offline-set', stock: 4 });
    const pending = service.setStock('wh-test', item, 300, 4);
    const req = httpMock.expectOne(`${base}/offline-set/stock/set`);
    const commandId = req.request.body.command_id;
    req.error(new ProgressEvent('error'), { status: 0, statusText: 'offline' });
    expect(await pending).toMatchObject({ conflict: false, item: { stock: 300 } });
    expect(enqueue).toHaveBeenCalledWith('wh-test', {
      command_id: commandId,
      type: 'stock.set',
      entity_id: 'offline-set',
      payload: { target_stock: 300, expected_stock: 4 },
    });
  });

  it('surfaces the current value after a 409 and requires another edit', async () => {
    const info = vi.spyOn(notifications, 'info');
    const pending = service.setStock('wh-test', testItem({ id: 'conflicted-set', stock: 4 }), 300, 4);
    httpMock.expectOne(`${base}/conflicted-set/stock/set`).flush(
      { detail: { message: 'Stock changed', current_stock: 8 } },
      { status: 409, statusText: 'Conflict' },
    );
    expect(await pending).toMatchObject({ conflict: true, item: { stock: 8 } });
    expect(info).toHaveBeenCalledWith('El stock cambió. Comprueba el valor y confirma otra vez.');
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('does not queue or optimistically adjust a medication when the simple stock request is offline', async () => {
    const error = vi.spyOn(notifications, 'error');
    const item = testItem({ id: 'med-offline', stock: 2, box_kind: 'medication' });
    const pending = service.adjustStock('wh-test', item, 1);
    httpMock.expectOne(`${base}/med-offline/stock/adjust`).error(new ProgressEvent('error'), {
      status: 0,
      statusText: 'offline'
    });

    expect(await pending).toBeNull();
    expect(enqueue).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('Sin conexión: el ajuste requiere confirmar una caja física.');
  });

  it('moves and favourites in batch, reporting the result', async () => {
    const success = vi.spyOn(notifications, 'success');
    const move = service.move('wh-test', ['a', 'b'], 'box-9');
    const req = httpMock.expectOne(`${base}/batch`);
    expect(req.request.body).toEqual({ item_ids: ['a', 'b'], action: 'move', target_box_id: 'box-9' });
    req.flush({ message: 'ok' });
    expect(await move).toBe(true);
    expect(success).toHaveBeenCalledWith('Lote movido correctamente.');

    const favorites = service.setFavorites('wh-test', ['a'], false);
    const favReq = httpMock.expectOne(`${base}/batch`);
    expect(favReq.request.body).toEqual({ item_ids: ['a'], action: 'unfavorite' });
    favReq.flush({}, { status: 500, statusText: 'boom' });
    expect(await favorites).toBe(false);
  });

  it('sends to the trash with an undo that restores every item', async () => {
    let undo: (() => void) | undefined;
    vi.spyOn(notifications, 'undo').mockImplementation((_message, onUndo) => {
      undo = onUndo;
      return {} as never;
    });
    const onRestored = vi.fn();
    const items = [testItem({ id: 'a', name: 'A' }), testItem({ id: 'b', name: 'B' })];

    const trash = service.trash('wh-test', items, onRestored);
    const req = httpMock.expectOne(`${base}/batch`);
    expect(req.request.body).toEqual({ item_ids: ['a', 'b'], action: 'delete' });
    req.flush({ message: 'ok' });
    expect(await trash).toBe(true);
    expect(notifications.undo).toHaveBeenCalledWith('2 artículos enviados a la papelera.', expect.any(Function), 'Deshacer', 6000);

    undo!();
    httpMock.expectOne(`${base}/a/restore`).flush(testItem({ id: 'a' }));
    httpMock.expectOne(`${base}/b/restore`).flush(testItem({ id: 'b' }));
    await vi.waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1));
  });

  it('trashes a single item with DELETE and keeps it when the request fails', async () => {
    const error = vi.spyOn(notifications, 'error');
    const undo = vi.spyOn(notifications, 'undo');
    const trash = service.trash('wh-test', [testItem({ id: 'solo', name: 'Solo' })]);
    const req = httpMock.expectOne(`${base}/solo`);
    expect(req.request.method).toBe('DELETE');
    req.flush({}, { status: 500, statusText: 'boom' });
    expect(await trash).toBe(false);
    expect(error).toHaveBeenCalledWith('No se pudo borrar el artículo.');
    expect(undo).not.toHaveBeenCalled();
  });
});
