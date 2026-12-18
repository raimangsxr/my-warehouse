import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { Box, BoxTreeNode } from '../services/box.service';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { TrashComponent } from './trash.component';

const base = `${environment.apiBaseUrl}/warehouses/wh-test`;

function node(id: string, name: string, parent: string | null, level: number, deletedAt: string | null): BoxTreeNode {
  const box: Box = {
    id, warehouse_id: 'wh-test', parent_box_id: parent, name, description: null, physical_location: null, short_code: id,
    qr_token: id, is_inbound: false, kind: 'normal', version: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', deleted_at: deletedAt,
  };
  return { box, level, total_items_recursive: 0, total_boxes_recursive: 0 };
}

const tree = [
  node('garaje', 'Garaje', null, 0, null),
  node('estante', 'Estantería', 'garaje', 1, '2026-01-03T00:00:00Z'),
  node('cajon', 'Cajón', 'estante', 2, '2026-01-03T00:00:00Z'),
];

describe('TrashComponent', () => {
  let httpMock: HttpTestingController;
  let notifications: NotificationService;
  let confirmDialog: ConfirmDialogService;
  let undo: (() => void) | undefined;

  beforeEach(async () => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    await TestBed.configureTestingModule({ imports: [TrashComponent], providers: provideCommonTestProviders() }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    notifications = TestBed.inject(NotificationService);
    confirmDialog = TestBed.inject(ConfirmDialogService);
    vi.spyOn(notifications, 'error');
    vi.spyOn(notifications, 'info');
    vi.spyOn(notifications, 'success');
    vi.spyOn(notifications, 'undo').mockImplementation((_message, onUndo) => {
      undo = onUndo;
      return undefined as never;
    });
    vi.spyOn(confirmDialog, 'confirm').mockResolvedValue(false);
  });

  afterEach(() => {
    undo = undefined;
    httpMock.verify();
  });

  function flushLoad(items = [testItem({ id: 'it-1', name: 'Taladro', box_id: 'garaje', box_path: ['Garaje'], deleted_at: '2026-01-02T00:00:00Z' }), testItem({ id: 'it-2', name: 'Martillo', box_id: 'cajon', deleted_at: '2026-01-04T00:00:00Z' })]) {
    httpMock.expectOne((request) => request.url === `${base}/boxes/tree`).flush(tree);
    httpMock.expectOne((request) => request.url === `${base}/items`).flush([...items, testItem({ id: 'alive', name: 'Vivo', deleted_at: null })]);
  }

  function create() {
    const fixture = TestBed.createComponent(TrashComponent);
    fixture.detectChanges();
    flushLoad();
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('separates deleted items and boxes with counts, origin path and newest first', () => {
    const { component, el } = create();

    expect(el.querySelector('#trash-tab-items')?.textContent).toContain('2');
    expect(el.querySelector('#trash-tab-boxes')?.textContent).toContain('2');
    expect(component.itemRows().map((row) => [row.name, row.origin])).toEqual([
      ['Martillo', 'Garaje › Estantería › Cajón'],
      ['Taladro', 'Garaje'],
    ]);
    expect(el.textContent).toContain('Borrado');

    component.setTab('boxes');
    expect(component.boxRows().find((row) => row.id === 'cajon')?.origin).toBe('Garaje › Estantería');
  });

  it('searches within the current tab', () => {
    const { component } = create();
    component.query.set('tala');
    expect(component.visibleRows().map((row) => row.id)).toEqual(['it-1']);
  });

  it('shows permanent deletion only to administrators in the Articles tab', () => {
    const warehouse = TestBed.inject(WarehouseService);
    warehouse.selectedWarehouseRole.set('contributor');
    const contributor = create();
    expect(contributor.el.querySelector('button[aria-label="Eliminar definitivamente Taladro"]')).toBeNull();
    contributor.component.toggle('it-1');
    contributor.fixture.detectChanges();
    expect(contributor.el.textContent).not.toContain('Eliminar definitivamente (1)');

    contributor.component.setTab('boxes');
    contributor.fixture.detectChanges();
    expect(contributor.el.querySelector('button[aria-label="Eliminar definitivamente Estantería"]')).toBeNull();

    warehouse.selectedWarehouseRole.set('administrator');
    const admin = create();
    expect(admin.el.querySelector('button[aria-label="Eliminar definitivamente Taladro"]')).not.toBeNull();
    admin.component.setTab('boxes');
    admin.component.toggle('estante');
    admin.fixture.detectChanges();
    expect(admin.el.querySelector('button[aria-label="Eliminar definitivamente Estantería"]')).toBeNull();
    expect(admin.el.textContent).not.toContain('Eliminar definitivamente (1)');
  });

  it('cancels permanent deletion without sending a request', async () => {
    TestBed.inject(WarehouseService).selectedWarehouseRole.set('administrator');
    const { component } = create();

    await component.purgeOne('it-1');

    expect(confirmDialog.confirm).toHaveBeenCalledWith({
      title: '¿Eliminar definitivamente el artículo?',
      message: 'Esta acción es irreversible. El artículo y su foto local sin referencias compartidas se eliminarán definitivamente.',
      itemName: 'Taladro',
      confirmLabel: 'Eliminar definitivamente',
    });
    httpMock.expectNone((request) => request.method === 'DELETE');
  });

  it('purges one item after confirmation without offering undo', async () => {
    TestBed.inject(WarehouseService).selectedWarehouseRole.set('administrator');
    vi.mocked(confirmDialog.confirm).mockResolvedValue(true);
    const { component } = create();
    const pending = component.purgeOne('it-1');

    await vi.waitFor(() => expect(component.progress()).toEqual({ done: 0, total: 1, action: 'purge' }));
    httpMock.expectOne(`${base}/items/it-1/purge`).flush({ message: 'permanently deleted' });
    await pending;
    flushLoad([testItem({ id: 'it-2', name: 'Martillo', deleted_at: '2026-01-04T00:00:00Z' })]);

    expect(notifications.success).toHaveBeenCalledWith('Artículo eliminado definitivamente.');
    expect(notifications.undo).not.toHaveBeenCalled();
    expect(component.selected().size).toBe(0);
  });

  it('confirms bulk purge and keeps only failed items selected with per-item results', async () => {
    TestBed.inject(WarehouseService).selectedWarehouseRole.set('administrator');
    vi.mocked(confirmDialog.confirm).mockResolvedValue(true);
    const { component, fixture, el } = create();
    component.toggle('it-1');
    component.toggle('it-2');
    fixture.detectChanges();
    const pending = component.purgeSelected();

    await vi.waitFor(() => expect(component.progress()).toEqual({ done: 0, total: 2, action: 'purge' }));
    expect(confirmDialog.confirm).toHaveBeenCalledWith(expect.objectContaining({ itemName: '2 artículos seleccionados', confirmLabel: 'Eliminar definitivamente' }));
    httpMock.expectOne(`${base}/items/it-1/purge`).flush({ message: 'permanently deleted' });
    expect(component.progress()).toEqual({ done: 1, total: 2, action: 'purge' });
    httpMock.expectOne(`${base}/items/it-2/purge`).flush({ detail: 'failure' }, { status: 503, statusText: 'Unavailable' });
    await pending;
    flushLoad([testItem({ id: 'it-2', name: 'Martillo', deleted_at: '2026-01-04T00:00:00Z' })]);
    fixture.detectChanges();

    expect([...component.selected()]).toEqual(['it-2']);
    expect(el.textContent).toContain('No se pudo eliminar definitivamente este artículo. Sigue seleccionado para reintentar.');
    expect(notifications.error).toHaveBeenCalledWith('1 artículo eliminado definitivamente. 1 falló y sigue seleccionado para reintentar.');
    expect(notifications.undo).not.toHaveBeenCalled();
  });

  it('restores several items in sequence and undoes by sending them back to the trash', async () => {
    const { component } = create();
    component.toggleAll(true);
    const done = component.restore('items', [...component.selected()]);

    httpMock.expectOne(`${base}/items/it-2/restore`).flush(testItem({ id: 'it-2' }));
    expect(component.progress()).toEqual({ done: 1, total: 2, action: 'restore' });
    httpMock.expectOne(`${base}/items/it-1/restore`).flush(testItem({ id: 'it-1' }));
    await done;
    flushLoad([]);

    expect(notifications.undo).toHaveBeenCalledWith('2 artículos restaurados.', expect.any(Function));
    expect(component.selected().size).toBe(0);

    undo?.();
    httpMock.expectOne((request) => request.method === 'DELETE' && request.url === `${base}/items/it-2`).flush({ message: 'ok' });
    httpMock.expectOne((request) => request.method === 'DELETE' && request.url === `${base}/items/it-1`).flush({ message: 'ok' });
    flushLoad();
    expect(notifications.info).toHaveBeenCalledWith('2 elementos han vuelto a la papelera.');
  });

  it('restores parents before children and explains a box whose parent is still deleted', async () => {
    const { component, fixture, el } = create();
    component.setTab('boxes');

    const done = component.restore('boxes', ['cajon']);
    httpMock.expectOne(`${base}/boxes/cajon/restore`).flush({ detail: 'Restore parent box first' }, { status: 409, statusText: 'Conflict' });
    await done;
    flushLoad();
    fixture.detectChanges();

    expect(el.textContent).toContain('Su caja padre «Estantería» está en la papelera: restáurala primero.');
    expect(notifications.error).toHaveBeenCalledWith('No se pudo restaurar la caja.');

    const both = component.restore('boxes', ['cajon', 'estante']);
    httpMock.expectOne(`${base}/boxes/estante/restore`).flush(tree[1].box);
    httpMock.expectOne(`${base}/boxes/cajon/restore`).flush(tree[2].box);
    await both;
    flushLoad();
    expect(notifications.undo).toHaveBeenCalledWith('2 cajas restauradas.', expect.any(Function));
  });

  it('shows an error when no warehouse is selected', () => {
    localStorage.removeItem('mw_selected_warehouse_id');
    const fixture = TestBed.createComponent(TrashComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.errorMessage()).toBe('Selecciona un almacén.');
  });
});
