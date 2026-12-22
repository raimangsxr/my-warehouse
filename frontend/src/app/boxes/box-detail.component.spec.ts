import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testBox, testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxItem, BoxTreeNode } from '../services/box.service';
import { BoxLabelPrintService } from '../services/box-label-print.service';
import { NotificationService } from '../services/notification.service';
import { SyncService } from '../services/sync.service';
import { WarehouseService, WarehouseRole } from '../services/warehouse.service';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { BOX_VIEW_MODE_KEY, BoxDetailComponent, whereInBox } from './box-detail.component';
import { BoxParentDialogService } from './box-parent-dialog';
import { buildForest } from './box-tree';

const API = `${environment.apiBaseUrl}/warehouses/wh-test`;

function treeNode(id: string, name: string, parent: string | null, level: number, items: number, kind: 'normal' | 'medication' = 'normal'): BoxTreeNode {
  return { box: testBox({ id, name, parent_box_id: parent, short_code: id.toUpperCase(), kind }), level, total_items_recursive: items, total_boxes_recursive: 0 };
}

const FOREST = buildForest([
  treeNode('garaje', 'Garaje', null, 0, 3),
  treeNode('herr', 'Herramientas', 'garaje', 1, 2),
  treeNode('vacia', 'Vacía', null, 0, 0),
]);

function boxItem(id: string, name: string, boxId: string, path: [string, string][], extra: Partial<BoxItem> = {}): BoxItem {
  return {
    ...testItem({ id, name, box_id: boxId, box_path: path.map(([, n]) => n), ...extra }),
    box_path_ids: path.map(([i]) => i),
  } as BoxItem;
}

const ITEMS = [
  boxItem('taladro', 'Taladro', 'herr', [['garaje', 'Garaje'], ['herr', 'Herramientas']], { description: 'Con maletín' }),
  boxItem('alargador', 'Alargador', 'garaje', [['garaje', 'Garaje']], { description: null }),
];

describe('BoxDetailComponent', () => {
  let httpMock: HttpTestingController;
  let fixture: ComponentFixture<BoxDetailComponent>;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    localStorage.removeItem(BOX_VIEW_MODE_KEY);
  });

  afterEach(() => {
    httpMock?.verify();
  });

  async function configure() {
    await TestBed.configureTestingModule({
      imports: [BoxDetailComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  }

  async function setup(boxId = 'garaje', items: BoxItem[] = ITEMS, role?: WarehouseRole) {
    await configure();
    if (role) TestBed.inject(WarehouseService).selectedWarehouseRole.set(role);
    fixture = TestBed.createComponent(BoxDetailComponent);
    fixture.componentRef.setInput('boxId', boxId);
    fixture.componentRef.setInput('forest', FOREST);
    fixture.detectChanges();
    const node = FOREST.byId.get(boxId)!;
    httpMock
      .expectOne(`${API}/boxes/${boxId}`)
      .flush(testBox({ id: boxId, name: node.box.name, parent_box_id: node.box.parent_box_id, short_code: node.box.short_code, qr_token: `qr-${boxId}` }));
    httpMock.expectOne(`${API}/boxes/${boxId}/items`).flush(items);
    fixture.detectChanges();
    return fixture;
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  /** Action labels without the icon ligature text. */
  const actionLabels = (selector = '.bd__actions > *') =>
    Array.from(host().querySelectorAll(selector)).map((el) => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('mat-icon').forEach((icon) => icon.remove());
      return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
    });

  it('shows breadcrumbs, code, QR token and the labelled box actions, without single-photo entry', async () => {
    await setup('herr', [ITEMS[0]]);
    const crumbs = Array.from(host().querySelectorAll('nav[aria-label="Ruta"] a')) as HTMLAnchorElement[];
    expect(crumbs.map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Todas las cajas', '/app/boxes'],
      ['Garaje', '/app/boxes/garaje'],
    ]);
    expect(text()).toContain('Código: HERR');
    expect(text()).toContain('Token QR: qr-herr');
    expect(actionLabels()).toEqual(['Añadir artículo', 'Nuevo lote en esta caja', 'Imprimir etiqueta QR', 'Mover', 'Renombrar', 'Papelera']);
    expect(text()).not.toContain('Añadir por foto');
    const links = Array.from(host().querySelectorAll('.bd__actions a')) as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/app/items/new?boxId=herr', '/app/batches?boxId=herr&lockBox=1']);
  });

  it('labels medication boxes in their detail without offering type conversion', async () => {
    await configure();
    TestBed.inject(WarehouseService).selectedWarehouseRole.set('administrator');
    const medicationForest = buildForest([treeNode('botiquin', 'Botiquín', null, 0, 0, 'medication')]);
    fixture = TestBed.createComponent(BoxDetailComponent);
    fixture.componentRef.setInput('boxId', 'botiquin');
    fixture.componentRef.setInput('forest', medicationForest);
    fixture.detectChanges();
    httpMock.expectOne(`${API}/boxes/botiquin`).flush(
      testBox({ id: 'botiquin', name: 'Botiquín', kind: 'medication', qr_token: 'qr-botiquin' })
    );
    httpMock.expectOne(`${API}/boxes/botiquin/items`).flush([]);
    fixture.detectChanges();

    expect(host().querySelector('.bd__kind')?.textContent).toContain('Caja de medicamentos');
    expect(host().querySelector('.bd__kind select')).toBeNull();
    expect(actionLabels()).not.toContain('Nuevo lote en esta caja');
    expect(actionLabels()).not.toContain('Dividir caja');
  });

  it('offers box division to administrators on normal boxes only', async () => {
    await setup('garaje', ITEMS, 'administrator');
    const divisionLink = host().querySelector('.bd__actions a[href="/app/reorganization/divide/garaje"]');
    expect(divisionLink?.textContent).toContain('Dividir caja');
  });

  it('hides box division from contributors', async () => {
    await setup('garaje', ITEMS, 'contributor');
    expect(host().querySelector('.bd__actions a[href^="/app/reorganization/divide/"]')).toBeNull();
  });

  it('offers administrators a report of the box that returns to it', async () => {
    await setup('garaje', ITEMS, 'administrator');
    expect(actionLabels()).toContain('Generar informe');
    const reportLink = host().querySelector('.bd__actions a[href^="/app/reports"]') as HTMLAnchorElement;
    const url = new URL(reportLink.getAttribute('href')!, 'https://example.test');
    expect(url.pathname).toBe('/app/reports');
    expect(url.searchParams.get('boxId')).toBe('garaje');
    expect(url.searchParams.get('returnTo')).toBe('/app/boxes/garaje');
  });

  it('hides the box report from contributors', async () => {
    await setup('garaje', ITEMS, 'contributor');
    expect(actionLabels()).not.toContain('Generar informe');
    expect(host().querySelector('.bd__actions a[href^="/app/reports"]')).toBeNull();
  });

  it('lists sub-boxes as tiles that open them', async () => {
    await setup('garaje');
    const tile = host().querySelector('.bd__tile') as HTMLAnchorElement;
    expect(tile.getAttribute('href')).toBe('/app/boxes/herr');
    expect(tile.textContent).toContain('Herramientas');
    expect(tile.textContent).toContain('2 artículos');
  });

  it('shows each item with its description or «Sin descripción» and where it is inside the box', async () => {
    await setup('garaje');
    const cards = Array.from(host().querySelectorAll('app-item-card')) as HTMLElement[];
    expect(cards[0].textContent).toContain('Con maletín');
    expect(cards[0].querySelector('.mw-card__where')?.textContent).toContain('Herramientas');
    expect(cards[1].textContent).toContain('Sin descripción');
    expect(cards[1].querySelector('.mw-card__where')?.textContent).toContain('Directamente aquí');
    expect(text()).toContain('2 resultados');
  });

  it('keeps the Tarjetas/Lista preference', async () => {
    await setup();
    fixture.componentInstance.setViewMode('list');
    fixture.detectChanges();
    expect(localStorage.getItem(BOX_VIEW_MODE_KEY)).toBe('list');
    const list = host().querySelector('app-item-list') as HTMLElement;
    expect(list.textContent).toContain('Sin descripción');
    expect(list.textContent).toContain('Directamente aquí');
  });

  it('searches the subtree, cancelling a slower older query', async () => {
    await setup();
    const component = fixture.componentInstance;
    component.setQuery('slow');
    await new Promise((resolve) => setTimeout(resolve, 320));
    const slow = httpMock.expectOne((req) => req.url.endsWith('/boxes/garaje/items') && req.params.get('q') === 'slow');
    component.setQuery('latest');
    expect(slow.cancelled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 320));
    httpMock.expectOne((req) => req.params.get('q') === 'latest').flush([ITEMS[0]]);
    expect(component.items().map((item) => item.id)).toEqual(['taladro']);
    component.setQuery('', true);
    httpMock.expectOne((req) => req.url.endsWith('/boxes/garaje/items') && !req.params.has('q')).flush(ITEMS);
    expect(component.items()).toHaveLength(2);
  });

  it('loads another box in place when the box id changes', async () => {
    await setup('garaje');
    fixture.componentRef.setInput('boxId', 'herr');
    fixture.detectChanges();
    httpMock.expectOne(`${API}/boxes/herr`).flush(testBox({ id: 'herr', name: 'Herramientas', parent_box_id: 'garaje' }));
    httpMock.expectOne(`${API}/boxes/herr/items`).flush([ITEMS[0]]);
    fixture.detectChanges();
    expect(host().querySelector('h1')?.textContent).toContain('Herramientas');
  });

  it('renames inline', async () => {
    await setup('herr', []);
    const changed = vi.fn();
    fixture.componentInstance.treeChanged.subscribe(changed);
    fixture.componentInstance.startRename(fixture.componentInstance.box()!);
    fixture.componentInstance.renameValue.set('Herramientas grandes');
    fixture.componentInstance.saveRename();
    const req = httpMock.expectOne(`${API}/boxes/herr`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ name: 'Herramientas grandes' });
    req.flush(testBox({ id: 'herr', name: 'Herramientas grandes' }));
    fixture.detectChanges();
    expect(host().querySelector('h1')?.textContent).toContain('Herramientas grandes');
    expect(changed).toHaveBeenCalled();
  });

  it('moves the box to the parent chosen in the dialog', async () => {
    await setup('herr', []);
    const open = vi.spyOn(TestBed.inject(BoxParentDialogService), 'open').mockResolvedValue({ name: null, parentId: null });
    await fixture.componentInstance.moveBox(fixture.componentInstance.box()!);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ mode: 'move', boxId: 'herr', parentId: 'garaje' }));
    const req = httpMock.expectOne(`${API}/boxes/herr/move`);
    expect(req.request.body).toEqual({ new_parent_box_id: null });
    req.flush(testBox({ id: 'herr', parent_box_id: null }));
    httpMock.expectOne(`${API}/boxes/herr/items`).flush([]);
  });

  it('trashes an empty box without asking and goes up', async () => {
    await setup('vacia', []);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const confirm = vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm');
    await fixture.componentInstance.trashBox(fixture.componentInstance.box()!);
    const req = httpMock.expectOne(`${API}/boxes/vacia`);
    expect(req.request.body).toEqual({ force: false });
    req.flush({ message: 'ok' });
    expect(confirm).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/app/boxes']);
  });

  it('asks before trashing a box with content, then trashes it all', async () => {
    await setup('herr', []);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(true);
    await fixture.componentInstance.trashBox(fixture.componentInstance.box()!);
    const req = httpMock.expectOne(`${API}/boxes/herr`);
    expect(req.request.body).toEqual({ force: true });
    req.flush({ message: 'ok' });
    expect(navigate).toHaveBeenCalledWith(['/app/boxes', 'garaje']);
  });

  it('does not offer moving or trashing the inbound box', async () => {
    await configure();
    fixture = TestBed.createComponent(BoxDetailComponent);
    fixture.componentRef.setInput('boxId', 'ent');
    fixture.detectChanges();
    httpMock.expectOne(`${API}/boxes/ent`).flush(testBox({ id: 'ent', name: 'Entrada', is_inbound: true }));
    httpMock.expectOne(`${API}/boxes/ent/items`).flush([]);
    fixture.detectChanges();
    expect(actionLabels('.bd__actions button[disabled]')).toEqual(['Mover', 'Papelera']);
  });

  it('prints the box label', async () => {
    await setup();
    const print = vi.spyOn(TestBed.inject(BoxLabelPrintService), 'printLabel').mockImplementation(() => undefined);
    (Array.from(host().querySelectorAll('.bd__actions button')) as HTMLButtonElement[]).find((b) => b.textContent?.includes('Imprimir'))!.click();
    expect(print).toHaveBeenCalledWith(expect.objectContaining({ id: 'garaje', qr_token: 'qr-garaje' }));
  });

  it('goes back to the boxes when the box cannot be loaded', async () => {
    await configure();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const error = vi.spyOn(TestBed.inject(NotificationService), 'error');
    fixture = TestBed.createComponent(BoxDetailComponent);
    fixture.componentRef.setInput('boxId', 'missing');
    fixture.detectChanges();
    httpMock.expectOne(`${API}/boxes/missing`).flush('', { status: 404, statusText: 'Not Found' });
    expect(error).toHaveBeenCalledWith('No se pudo cargar la caja.');
    expect(navigate).toHaveBeenCalledWith('/app/boxes');
  });

  it.each([0, 400, 500])('classifies favorite failures with status %i', async (status) => {
    await setup();
    const component = fixture.componentInstance;
    const enqueue = vi.spyOn(TestBed.inject(SyncService), 'enqueueCommand').mockResolvedValue();
    const item = component.items()[1];
    void component.toggleFavorite(item);
    httpMock.expectOne(`${API}/items/${item.id}/favorite`).flush({}, { status, statusText: 'failure' });
    await vi.waitFor(() => expect(enqueue).toHaveBeenCalledTimes(status === 0 ? 1 : 0));
    if (status === 0) await vi.waitFor(() => expect(component.items()[1].is_favorite).toBe(!item.is_favorite));
    else expect(component.items()[1].is_favorite).toBe(item.is_favorite);
  });
});

describe('whereInBox', () => {
  it('says «Directamente aquí» for the box itself and the sub-box path otherwise', () => {
    expect(whereInBox(ITEMS[1], 'garaje')).toBe('Directamente aquí');
    expect(whereInBox(ITEMS[0], 'garaje')).toBe('Herramientas');
    expect(whereInBox({ box_id: 'c', box_path: ['A', 'B', 'C'], box_path_ids: ['a', 'b', 'c'] }, 'a')).toBe('B › C');
  });
});
