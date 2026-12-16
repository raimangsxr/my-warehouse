import { TestBed } from '@angular/core/testing';
import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../core/environment';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ActivityEvent } from '../services/warehouse.service';
import { ACTIVITY_PAGE_SIZE, ActivityComponent } from './activity.component';

const activityUrl = `${environment.apiBaseUrl}/warehouses/wh-test/activity`;

function event(id: string, overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    id,
    warehouse_id: 'wh-test',
    actor_user_id: 'user-1',
    actor_display_name: 'Ana',
    event_type: 'item.created',
    entity_type: 'item',
    entity_id: `item-${id}`,
    entity_label: `Artículo ${id}`,
    metadata: {},
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

describe('ActivityComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    await TestBed.configureTestingModule({
      imports: [ActivityComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function create() {
    const fixture = TestBed.createComponent(ActivityComponent);
    fixture.detectChanges();
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/overview`).flush([
      {
        id: 'wh-test',
        name: 'Casa',
        role: 'administrator',
        members: [
          { user_id: 'user-2', display_name: 'Luis', email: 'luis@example.test', role: 'contributor' },
          { user_id: 'user-1', display_name: 'Ana', email: 'ana@example.test', role: 'administrator' },
        ],
      },
    ]);
    return fixture;
  }

  function expectActivity(): TestRequest {
    return httpMock.expectOne((request) => request.url === activityUrl);
  }

  it('loads the first page of the selected warehouse and shows sentences', () => {
    const fixture = create();
    const req = expectActivity();
    expect(req.request.params.get('limit')).toBe('50');
    expect(req.request.params.has('before')).toBe(false);
    req.flush([event('1')]);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Hoy');
    expect(text).toContain('Ana dio de alta Artículo 1');
    expect(fixture.componentInstance.people().map((person) => person.label)).toEqual(['Ana', 'Luis']);
    expect(fixture.componentInstance.hasMore()).toBe(false);
  });

  it('sends type and person filters to the server and resets the list', () => {
    const fixture = create();
    expectActivity().flush([event('1')]);

    fixture.componentInstance.setGroup('stock');
    let req = expectActivity();
    expect(req.request.params.get('event_group')).toBe('stock');
    req.flush([]);

    fixture.componentInstance.setActor('user-2');
    req = expectActivity();
    expect(req.request.params.get('event_group')).toBe('stock');
    expect(req.request.params.get('actor_user_id')).toBe('user-2');
    req.flush([]);
    fixture.detectChanges();

    expect(fixture.componentInstance.events()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('No hay actividad con estos filtros');
  });

  it('loads older activity with the id of the last event shown', () => {
    const fixture = create();
    const page = Array.from({ length: ACTIVITY_PAGE_SIZE }, (_, index) => event(`p${index}`));
    expectActivity().flush(page);
    expect(fixture.componentInstance.hasMore()).toBe(true);

    fixture.componentInstance.loadMore();
    const req = expectActivity();
    expect(req.request.params.get('before')).toBe(`p${ACTIVITY_PAGE_SIZE - 1}`);
    req.flush([event('older')]);

    expect(fixture.componentInstance.events()).toHaveLength(ACTIVITY_PAGE_SIZE + 1);
    expect(fixture.componentInstance.hasMore()).toBe(false);
  });

  it('searches the loaded sentences without calling the server', () => {
    const fixture = create();
    expectActivity().flush([event('1', { entity_label: 'Taladro' }), event('2', { entity_label: 'Martillo' })]);

    fixture.componentInstance.query.set('taladro');
    fixture.detectChanges();

    expect(fixture.componentInstance.visibleRows().map((row) => row.event.id)).toEqual(['1']);
  });

  it('shows an error when no warehouse is selected', () => {
    localStorage.removeItem('mw_selected_warehouse_id');
    const fixture = TestBed.createComponent(ActivityComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.errorMessage()).toBe('Selecciona un almacén.');
    httpMock.expectNone((request) => request.url === activityUrl);
  });
});
