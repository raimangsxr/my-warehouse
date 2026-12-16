import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { Box, BoxTreeNode } from '../services/box.service';
import { NotificationService } from '../services/notification.service';
import { TrashComponent } from './trash.component';

const base = `${environment.apiBaseUrl}/warehouses/wh-test`;

function node(id: string, name: string, parent: string | null, level: number, deletedAt: string | null): BoxTreeNode {
  const box: Box = {
    id, warehouse_id: 'wh-test', parent_box_id: parent, name, description: null, physical_location: null, short_code: id,
    qr_token: id, is_inbound: false, version: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', deleted_at: deletedAt,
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
  let undo: (() => void) | undefined;

  beforeEach(async () => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    await TestBed.configureTestingModule({ imports: [TrashComponent], providers: provideCommonTestProviders() }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    notifications = TestBed.inject(NotificationService);
    vi.spyOn(notifications, 'error');
    vi.spyOn(notifications, 'info');
    vi.spyOn(notifications, 'undo').mockImplementation((_message, onUndo) => {
      undo = onUndo;
      return undefined as never;
    });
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

  it('restores several items in sequence and undoes by sending them back to the trash', async () => {
    const { component } = create();
    component.toggleAll(true);
    const done = component.restore('items', [...component.selected()]);

    httpMock.expectOne(`${base}/items/it-2/restore`).flush(testItem({ id: 'it-2' }));
    expect(component.progress()).toEqual({ done: 1, total: 2 });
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
