import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testBox } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxTreeNode } from '../services/box.service';
import { ReorganizationPlan } from '../services/reorganization.service';
import { WarehouseRole, WarehouseService } from '../services/warehouse.service';
import { BoxParentDialogService } from './box-parent-dialog';
import { BoxesExplorerComponent } from './boxes-explorer.component';

const API = `${environment.apiBaseUrl}/warehouses/wh-test`;

function treeNode(id: string, name: string, parent: string | null, level: number, items: number, boxes = 0): BoxTreeNode {
  return { box: testBox({ id, name, parent_box_id: parent, short_code: id.toUpperCase() }), level, total_items_recursive: items, total_boxes_recursive: boxes };
}

const TREE = [treeNode('garaje', 'Garaje', null, 0, 3, 1), treeNode('herr', 'Herramientas', 'garaje', 1, 2), treeNode('cocina', 'Cocina', null, 0, 1)];

describe('BoxesExplorerComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => localStorage.setItem('mw_selected_warehouse_id', 'wh-test'));
  afterEach(() => httpMock?.verify());

  async function setup(boxId: string | null, wide: boolean, role?: WarehouseRole, activePlan: ReorganizationPlan | null = null) {
    await TestBed.configureTestingModule({
      imports: [BoxesExplorerComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: (key: string) => (key === 'id' ? boxId : null) } },
            paramMap: of({ get: (key: string) => (key === 'id' ? boxId : null) }),
          },
        },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: wide, breakpoints: {} } satisfies BreakpointState) },
        },
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    if (role) TestBed.inject(WarehouseService).selectedWarehouseRole.set(role);
    const fixture = TestBed.createComponent(BoxesExplorerComponent);
    fixture.detectChanges();
    httpMock.expectOne(`${API}/boxes/tree?include_deleted=false`).flush(TREE);
    if (role === 'administrator') httpMock.expectOne(`${API}/reorganization/active`).flush(activePlan);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the main boxes with their counts when no box is selected', async () => {
    const fixture = await setup(null, false);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Cajas');
    expect(el.textContent).toContain('3 cajas · 4 artículos');
    const tiles = Array.from(el.querySelectorAll('.bx__tile')) as HTMLAnchorElement[];
    expect(tiles.map((tile) => tile.getAttribute('href'))).toEqual(['/app/boxes/garaje', '/app/boxes/cocina']);
    expect(tiles[0].textContent).toContain('3 artículos · 1 subcaja · GARAJE');
    expect(el.querySelector('app-box-tree')).toBeNull();
  });

  it('shows the organize entry to administrators', async () => {
    const admin = await setup(null, false, 'administrator');
    const organize = (admin.nativeElement as HTMLElement).querySelector('a[href="/app/reorganization"]');
    expect(organize?.textContent).toContain('Organizar');
  });

  it('shows the shared active-plan card with progress and a continue link', async () => {
    const activePlan = {
      id: 'plan-1',
      destination_box: { name: 'Caja nueva' },
      progress: { completed_steps: 1, total_steps: 3, remaining_steps: 2, percent: 33 },
    } as unknown as ReorganizationPlan;
    const fixture = await setup(null, false, 'administrator', activePlan);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bx__organization')?.textContent).toContain('1 de 3 artículos confirmados');
    expect(el.querySelector('a[href="/app/reorganization/plan-1"]')?.textContent).toContain('Continuar');
  });

  it('does not request or show a shared plan to contributors', async () => {
    const fixture = await setup(null, false, 'contributor');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/app/reorganization"]')).toBeNull();
    expect(el.textContent).not.toContain('Organización en curso');
  });

  it('keeps the tree beside the selected box on wide screens, with its ancestors unfolded', async () => {
    const fixture = await setup('herr', true);
    httpMock.expectOne(`${API}/boxes/herr`).flush(testBox({ id: 'herr', name: 'Herramientas', parent_box_id: 'garaje' }));
    httpMock.expectOne(`${API}/boxes/herr/items`).flush([]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-box-tree')).toBeTruthy();
    expect(el.querySelector('.tree__link[aria-current="page"]')?.textContent).toContain('Herramientas');
    expect(el.querySelector('app-box-detail h1')?.textContent).toContain('Herramientas');
  });

  it('creates a box inside the selected one and reloads the tree', async () => {
    const fixture = await setup(null, true);
    const open = vi.spyOn(TestBed.inject(BoxParentDialogService), 'open').mockResolvedValue({ name: 'Desván', parentId: null, kind: 'normal' });
    await fixture.componentInstance.createBox();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ mode: 'create', parentId: null }));
    const req = httpMock.expectOne(`${API}/boxes`);
    expect(req.request.body).toEqual({ name: 'Desván', parent_box_id: null, kind: 'normal' });
    req.flush(testBox({ id: 'desvan', name: 'Desván' }));
    httpMock.expectOne(`${API}/boxes/tree?include_deleted=false`).flush([...TREE, treeNode('desvan', 'Desván', null, 0, 0)]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Desván');
  });
});
