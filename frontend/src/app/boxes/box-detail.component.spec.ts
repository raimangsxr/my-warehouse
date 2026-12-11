import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testBox, testItem } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxLabelPrintService } from '../services/box-label-print.service';
import { SyncService } from '../services/sync.service';
import { NotificationService } from '../services/notification.service';
import { BoxDetailComponent } from './box-detail.component';

describe('BoxDetailComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    localStorage.removeItem('box_detail_view_mode');
  });

  afterEach(() => {
    httpMock?.verify();
  });

  async function createComponent() {
    await TestBed.configureTestingModule({
      imports: [BoxDetailComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock({ id: 'box-1' }) }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(BoxDetailComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/boxes/box-1`).flush(testBox({ id: 'box-1', name: 'Shelf A' }));
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/boxes/box-1/items`).flush([]);

    return fixture;
  }

  it('should create', async () => {
    const fixture = await createComponent();
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.componentInstance.box?.name).toBe('Shelf A');
  });

  it('persists selected view mode', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    component.setViewMode('list');
    expect(component.viewMode).toBe('list');
    expect(localStorage.getItem('box_detail_view_mode')).toBe('list');
  });

  it('clears search and reloads items', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    component.searchForm.controls.q.setValue('hammer');
    component.clearSearch();

    expect(component.searchForm.controls.q.value).toBe('');

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/boxes/box-1/items`);
    req.flush([]);
    expect(component.items).toEqual([]);
  });

  it('prints box label via print service', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    const printService = TestBed.inject(BoxLabelPrintService);
    vi.spyOn(printService, 'printLabel');

    component.printLabel();

    expect(printService.printLabel).toHaveBeenCalledWith(component.box);
  });

  it.each([0, 400, 403, 404, 409, 500])('classifies favorite and stock failures with status %i', async (status) => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    const enqueue = vi.spyOn(TestBed.inject(SyncService), 'enqueueCommand').mockResolvedValue();
    const error = vi.spyOn(TestBed.inject(NotificationService), 'error');
    const item = { ...testItem({ id: 'item-failure', stock: 3, is_favorite: false }), box_path_ids: ['box-1'] };
    component.items = [item];

    component.toggleFavorite(item);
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

});
