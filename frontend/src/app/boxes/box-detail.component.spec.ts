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

  it.each(['cards', 'list'] as const)('shows and pins item details from the %s view', async (viewMode) => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    const item = {
      ...testItem({
        id: `preview-${viewMode}`,
        name: `Artículo ${viewMode}`,
        photo_url: 'https://example.com/item.jpg',
        stock: 0,
        tags: ['muestra']
      }),
      box_path_ids: ['box-1']
    };
    component.items = [item];
    component.viewMode = viewMode;
    component.isMobileView = false;
    fixture.detectChanges();

    const avatar = fixture.nativeElement.querySelector(`button[aria-label="Foto de ${item.name}"]`) as HTMLElement;
    expect(avatar).toBeTruthy();
    avatar.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(component.avatarPreviewItem?.id).toBe(item.id);
    expect(component.avatarPreviewPinned).toBe(false);
    expect(fixture.nativeElement.querySelector('.item-detail-name')?.textContent).toContain(item.name);
    expect(fixture.nativeElement.querySelector('.item-detail-stock')?.textContent).toContain('Stock: 0');

    (fixture.nativeElement.querySelector('.avatar-preview-panel') as HTMLElement).dispatchEvent(new MouseEvent('mouseenter'));
    avatar.dispatchEvent(new MouseEvent('mouseleave'));
    await new Promise((resolve) => setTimeout(resolve, 80));
    fixture.detectChanges();
    expect(component.avatarPreviewItem?.id).toBe(item.id);

    avatar.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(component.avatarPreviewPinned).toBe(true);
    expect(fixture.nativeElement.querySelector('.avatar-preview-backdrop')).toBeTruthy();

    (fixture.nativeElement.querySelector('.avatar-preview-backdrop') as HTMLElement).click();
    fixture.detectChanges();
    expect(component.avatarPreviewItem).toBeNull();

    // The photo is a native button: Enter and Space activate it with a click.
    avatar.click();
    fixture.detectChanges();
    expect(component.avatarPreviewItem?.id).toBe(item.id);
    expect(component.avatarPreviewPinned).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.avatarPreviewItem).toBeNull();
  });

  it('opens the item detail modal on a mobile tap and closes it from the panel', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    const item = { ...testItem({ id: 'preview-touch', photo_url: 'https://example.com/item.jpg' }), box_path_ids: ['box-1'] };
    component.items = [item];
    component.viewMode = 'cards';
    component.isMobileView = true;
    fixture.detectChanges();

    const avatar = fixture.nativeElement.querySelector(`button[aria-label="Foto de ${item.name}"]`) as HTMLElement;
    avatar.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(component.avatarPreviewItem?.id).toBe(item.id);
    expect(fixture.nativeElement.querySelector('.avatar-preview-panel')?.classList.contains('avatar-preview-modal')).toBe(true);
    expect(fixture.nativeElement.querySelector('.item-detail-close')).toBeTruthy();

    (fixture.nativeElement.querySelector('.item-detail-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.avatarPreviewItem).toBeNull();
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

  it('cancels the previous recursive search when a newer query is entered', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    component.searchForm.controls.q.setValue('slow query');
    await new Promise((resolve) => setTimeout(resolve, 320));
    const slowRequest = httpMock.expectOne(
      (request) => request.url.endsWith('/boxes/box-1/items') && request.params.get('q') === 'slow query'
    );

    component.searchForm.controls.q.setValue('latest query');
    expect(slowRequest.cancelled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 320));

    const latestRequest = httpMock.expectOne(
      (request) => request.url.endsWith('/boxes/box-1/items') && request.params.get('q') === 'latest query'
    );
    const latestItem = { ...testItem({ id: 'latest-box-search-result', name: 'Latest result' }), box_path_ids: ['box-1'] };
    latestRequest.flush([latestItem]);

    expect(component.items.map((item) => item.id)).toEqual([latestItem.id]);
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
