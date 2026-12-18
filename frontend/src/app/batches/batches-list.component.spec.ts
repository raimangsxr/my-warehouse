import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testBox, testIntakeBatch } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxTreeNode } from '../services/box.service';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { BatchesListComponent } from './batches-list.component';

const API = `${environment.apiBaseUrl}/warehouses/wh-test`;
const TREE: BoxTreeNode[] = [
  { box: testBox({ id: 'garaje', name: 'Garaje' }), level: 0, total_items_recursive: 0, total_boxes_recursive: 1 },
  { box: testBox({ id: 'herr', name: 'Herramientas', parent_box_id: 'garaje' }), level: 1, total_items_recursive: 0, total_boxes_recursive: 0 },
  { box: testBox({ id: 'med-root', name: 'Botiquín', kind: 'medication' }), level: 0, total_items_recursive: 0, total_boxes_recursive: 1 },
  { box: testBox({ id: 'med-shelf', name: 'Medicamentos', parent_box_id: 'med-root', kind: 'medication' }), level: 1, total_items_recursive: 0, total_boxes_recursive: 0 },
];

describe('BatchesListComponent', () => {
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(() => localStorage.setItem('mw_selected_warehouse_id', 'wh-test'));
  afterEach(() => httpMock?.verify());

  async function setup(queryParams: Record<string, string> = {}, batches = [testIntakeBatch()]) {
    await TestBed.configureTestingModule({
      imports: [BatchesListComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders(), { provide: ActivatedRoute, useValue: createActivatedRouteMock({}, queryParams) }],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(BatchesListComponent);
    fixture.detectChanges();
    httpMock.expectOne(`${API}/boxes/tree?include_deleted=false`).flush(TREE);
    const list = httpMock.expectOne((request) => request.url === `${API}/intake/batches`);
    expect(list.request.params.get('limit')).toBe('80');
    expect(list.request.params.get('include_committed')).toBe('true');
    list.flush(batches);
    fixture.detectChanges();
    return fixture;
  }

  it('lists batches with their box, status and counts per status', async () => {
    const fixture = await setup({}, [
      testIntakeBatch({ name: null, status: 'review', status_counts: { ready: 2, error: 1, committed: 0 } }),
    ]);
    const el = fixture.nativeElement as HTMLElement;
    const row = el.querySelector('.bl__row') as HTMLElement;
    expect(row.textContent).toContain('Lote sin nombre');
    expect(row.textContent).toContain('Revisión');
    expect(row.textContent).toContain('Caja: Root');
    expect(Array.from(row.querySelectorAll('.bl__count-chip')).map((chip) => chip.textContent?.trim())).toEqual(['Listos: 2', 'Sin identificar: 1']);
    expect(el.textContent).toContain('1 lote cargado');
    const select = el.querySelector('select') as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.textContent?.trim())).toEqual([
      'Garaje',
      'Garaje > Herramientas',
      'Botiquín · Medicamentos',
      'Botiquín > Medicamentos · Medicamentos',
    ]);
    expect(select.disabled).toBe(false);
    expect(el.querySelector('header a')?.textContent).toContain('Volver a Inicio');
  });

  it('fixes the box when it comes from a box and creates the batch there', async () => {
    const fixture = await setup({ boxId: 'herr', lockBox: '1' });
    const el = fixture.nativeElement as HTMLElement;
    expect((el.querySelector('select') as HTMLSelectElement).disabled).toBe(true);
    expect(el.textContent).toContain('Caja fijada por contexto');
    expect(el.querySelector('header a')?.getAttribute('href')).toBe('/app/boxes/herr');
    (el.querySelector('form button[type="submit"]') as HTMLButtonElement).click();
    const create = httpMock.expectOne(`${API}/intake/batches`);
    expect(create.request.body).toEqual({ target_box_id: 'herr', name: null });
    create.flush({ batch: testIntakeBatch({ id: 'nuevo' }), drafts: [] });
    expect(router.navigate).toHaveBeenCalledWith(['/app/batches', 'nuevo']);
  });

  it('allows a locked medication destination and creates the batch there', async () => {
    const fixture = await setup({ boxId: 'med-root', lockBox: '1' });
    const el = fixture.nativeElement as HTMLElement;
    const select = el.querySelector('select') as HTMLSelectElement;

    expect(fixture.componentInstance.boxes().map((box) => box.id)).toEqual([
      'garaje',
      'herr',
      'med-root',
      'med-shelf',
    ]);
    expect(fixture.componentInstance.targetBoxId()).toBe('med-root');
    expect(select.disabled).toBe(true);
    expect(el.textContent).toContain('Botiquín · Medicamentos');
    (el.querySelector('form button[type="submit"]') as HTMLButtonElement).click();
    const create = httpMock.expectOne(`${API}/intake/batches`);
    expect(create.request.body).toEqual({ target_box_id: 'med-root', name: null });
    create.flush({ batch: testIntakeBatch({ id: 'nuevo', target_box_kind: 'medication' }), drafts: [] });
    expect(router.navigate).toHaveBeenCalledWith(['/app/batches', 'nuevo']);
  });

  it('cannot delete a batch while it is processing, and confirms otherwise', async () => {
    const confirm = vi.spyOn(ConfirmDialogService.prototype, 'confirm').mockResolvedValue(true);
    const fixture = await setup({}, [testIntakeBatch({ id: 'p', status: 'processing' }), testIntakeBatch({ id: 'd' })]);
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button[aria-label="Eliminar lote"]')) as HTMLButtonElement[];
    expect(buttons[0].disabled).toBe(true);
    buttons[1].click();
    await fixture.whenStable();
    httpMock.expectOne(`${API}/intake/batches/d`).flush({ message: 'ok' });
    fixture.detectChanges();
    expect(confirm).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelectorAll('.bl__row').length).toBe(1);
    confirm.mockRestore();
  });

  it('redirects old ?batchId links to the batch', async () => {
    await TestBed.configureTestingModule({
      imports: [BatchesListComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders(), { provide: ActivatedRoute, useValue: createActivatedRouteMock({}, { batchId: 'b1' }) }],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(BatchesListComponent);
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(['/app/batches', 'b1']);
    httpMock.match(() => true).forEach((request) => request.flush([]));
  });
});
