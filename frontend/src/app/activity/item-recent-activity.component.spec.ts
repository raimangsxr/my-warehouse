import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ItemRecentActivityComponent } from './item-recent-activity.component';

const activityUrl = (warehouseId: string) => `${environment.apiBaseUrl}/warehouses/${warehouseId}/activity`;

describe('ItemRecentActivityComponent', () => {
  let httpMock: HttpTestingController;

  afterEach(() => httpMock.verify());

  function render() {
    TestBed.configureTestingModule({ imports: [ItemRecentActivityComponent], providers: [provideRouter([]), ...provideCommonTestProviders()] });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ItemRecentActivityComponent);
    const item = testItem({ id: 'it-1', name: 'Taladro' });
    fixture.componentRef.setInput('item', item);
    fixture.detectChanges();
    return { fixture, item, el: fixture.nativeElement as HTMLElement };
  }

  it('lists the last five events of the item from its point of view, with a link to the full history', () => {
    const { fixture, item, el } = render();
    const req = httpMock.expectOne((request) => request.url === activityUrl(item.warehouse_id));
    expect(req.request.params.get('entity_id')).toBe('it-1');
    expect(req.request.params.get('limit')).toBe('5');
    req.flush([
      {
        id: 'e1', warehouse_id: item.warehouse_id, actor_user_id: 'u1', actor_display_name: 'Ana', event_type: 'stock.adjusted',
        entity_type: 'item', entity_id: 'it-1', entity_label: 'Taladro', metadata: { delta: 1, stock_after: 3 }, created_at: new Date().toISOString(),
      },
    ]);
    fixture.detectChanges();

    expect(el.querySelector('h3')?.textContent).toBe('Últimos movimientos');
    expect(el.querySelector('li')?.textContent).toContain('Ana sumó 1 unidad');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/app/activity?entity=it-1');
  });

  it('stays hidden without events and reloads when the item changes', () => {
    const { fixture, item, el } = render();
    httpMock.expectOne((request) => request.url === activityUrl(item.warehouse_id)).flush([]);
    fixture.detectChanges();
    expect(el.querySelector('section')).toBeNull();

    fixture.componentRef.setInput('item', { ...item, stock: item.stock + 1 });
    fixture.detectChanges();
    httpMock.expectOne((request) => request.url === activityUrl(item.warehouse_id)).flush([]);
  });

  it('drops the movements of the previous item as soon as another item is shown', () => {
    const { fixture, item, el } = render();
    httpMock.expectOne((request) => request.url === activityUrl(item.warehouse_id)).flush([
      {
        id: 'e1', warehouse_id: item.warehouse_id, actor_user_id: 'u1', actor_display_name: 'Ana', event_type: 'stock.adjusted',
        entity_type: 'item', entity_id: 'it-1', entity_label: 'Taladro', metadata: { delta: 1, stock_after: 3 }, created_at: new Date().toISOString(),
      },
    ]);
    fixture.detectChanges();
    expect(el.querySelectorAll('li').length).toBe(1);

    fixture.componentRef.setInput('item', { ...item, id: 'it-2', name: 'Sierra' });
    fixture.detectChanges();
    expect(el.querySelector('section')).toBeNull();
    const next = httpMock.expectOne((request) => request.url === activityUrl(item.warehouse_id));
    expect(next.request.params.get('entity_id')).toBe('it-2');
    next.flush([]);
  });
});
