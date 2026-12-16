import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { environment } from '../core/environment';
import { ItemDetailPageComponent, SWIPE_BACK_PX } from './item-detail-page.component';

const ITEM_URL = `${environment.apiBaseUrl}/warehouses/wh-test/items/it-1`;

describe('ItemDetailPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => localStorage.setItem('mw_selected_warehouse_id', 'wh-test'));
  afterEach(() => {
    // The detail panel loads the item's «Últimos movimientos»; its own spec covers that request.
    httpMock?.match((request) => request.url.endsWith('/activity')).forEach((request) => request.cancelled || request.flush([]));
    httpMock?.verify();
    vi.restoreAllMocks();
  });

  async function render(item: ReturnType<typeof testItem> | null = testItem({ id: 'it-1', name: 'Taladro', box_id: 'box-b' })) {
    await TestBed.configureTestingModule({
      imports: [ItemDetailPageComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders(), { provide: ActivatedRoute, useValue: createActivatedRouteMock({ id: 'it-1' }) }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ItemDetailPageComponent);
    fixture.detectChanges();
    httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne((request) => request.url.includes('/boxes/tree')).flush([
      { box: { id: 'box-a', name: 'Garaje' }, level: 0 },
      { box: { id: 'box-b', name: 'Herramientas' }, level: 1 },
    ]);
    const request = httpMock.expectOne(ITEM_URL);
    if (item) request.flush(item);
    else request.flush({ detail: 'Item not found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    return fixture;
  }

  it('shows the item with its navigable path and a back button', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-item-detail-panel h2')?.textContent?.trim()).toBe('Taladro');
    expect(fixture.componentInstance.pathIds()).toEqual(['box-a', 'box-b']);
    expect(el.querySelector('button[aria-label="Volver a la lista"]')).not.toBeNull();
  });

  it('explains when the item is gone or trashed', async () => {
    const fixture = await render(null);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Este artículo ya no está disponible');
  });

  it('tells a connection failure apart from a missing item and retries', async () => {
    await TestBed.configureTestingModule({
      imports: [ItemDetailPageComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders(), { provide: ActivatedRoute, useValue: createActivatedRouteMock({ id: 'it-1' }) }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ItemDetailPageComponent);
    fixture.detectChanges();
    httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne((request) => request.url.includes('/boxes/tree')).flush([]);
    httpMock.expectOne(ITEM_URL).error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Sin conexión');
    expect(el.textContent).not.toContain('ya no está disponible');
    (Array.from(el.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Reintentar') as HTMLButtonElement).click();
    httpMock.expectOne(ITEM_URL).flush(testItem({ id: 'it-1', name: 'Taladro' }));
    fixture.detectChanges();
    expect(el.querySelector('app-item-detail-panel h2')?.textContent?.trim()).toBe('Taladro');
  });

  it('goes back to Home on a long enough swipe right, and follows the finger meanwhile', async () => {
    const fixture = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const page = fixture.componentInstance;
    page.onSwipeMove(40);
    expect(page.offset()).toBe(40);
    page.onSwipeMove(-30);
    expect(page.offset()).toBe(0);
    page.onSwipeEnd(SWIPE_BACK_PX - 1);
    expect(navigate).not.toHaveBeenCalled();
    page.onSwipeEnd(SWIPE_BACK_PX);
    expect(page.offset()).toBe(0);
    expect(navigate).toHaveBeenCalledWith('/app/home');
  });
});
