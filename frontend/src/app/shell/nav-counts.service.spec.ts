import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { NavCountsService, changesNavCounts, navCountsInterceptor } from './nav-counts.service';

const API = environment.apiBaseUrl;

describe('NavCountsService', () => {
  let service: NavCountsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-1');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([navCountsInterceptor])), provideHttpClientTesting()],
    });
    service = TestBed.inject(NavCountsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('loads the warehouse context, open batches and trash count', async () => {
    const load = service.load();
    httpMock.expectOne(`${API}/warehouses/overview`).flush([
      { id: 'wh-1', name: 'Casa', created_by: 'u1', created_at: '', role: 'administrator', open_batch_count: 2 },
    ]);
    await vi.waitFor(() => httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-1/boxes/tree`).flush([
      { box: { id: 'b1', deleted_at: '2026-01-01' }, level: 0 },
      { box: { id: 'b2', deleted_at: null }, level: 0 },
    ]));
    httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-1/items`).flush([
      testItem({ id: 'i1', deleted_at: '2026-01-01' }),
      testItem({ id: 'i2', deleted_at: null }),
    ]);
    await load;
    expect(service.contextLoaded()).toBe(true);
    expect(service.counts()).toEqual({ batches: 2, trash: 2 });
  });

  it('asks for a refresh after a successful write to items, boxes, batches or trash', () => {
    const refresh = vi.spyOn(service, 'requestRefresh').mockImplementation(() => undefined);
    const http = TestBed.inject(HttpClient);

    http.get(`${API}/warehouses/wh-1/items`).subscribe();
    httpMock.expectOne(`${API}/warehouses/wh-1/items`).flush([]);
    expect(refresh).not.toHaveBeenCalled();

    http.delete(`${API}/warehouses/wh-1/items/i1`).subscribe();
    httpMock.expectOne(`${API}/warehouses/wh-1/items/i1`).flush({});
    expect(refresh).toHaveBeenCalledTimes(1);

    http.post(`${API}/warehouses/wh-1/items/i1/restore`, {}).subscribe({ error: () => undefined });
    httpMock.expectOne(`${API}/warehouses/wh-1/items/i1/restore`).flush({}, { status: 500, statusText: 'x' });
    expect(refresh).toHaveBeenCalledTimes(1);

    http.patch(`${API}/auth/me`, {}).subscribe();
    httpMock.expectOne(`${API}/auth/me`).flush({});
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('ignores writes that cannot change a badge', () => {
    expect(changesNavCounts('POST', `${API}/warehouses/wh-1/items/i1/stock/adjust`)).toBe(false);
    expect(changesNavCounts('POST', `${API}/warehouses/wh-1/items/i1/favorite`)).toBe(false);
    expect(changesNavCounts('PATCH', `${API}/warehouses/wh-1/items/i1`)).toBe(false);
    expect(changesNavCounts('DELETE', `${API}/warehouses/wh-1/boxes/b1`)).toBe(true);
    expect(changesNavCounts('POST', `${API}/warehouses/wh-1/boxes/b1/restore`)).toBe(true);
    expect(changesNavCounts('POST', `${API}/warehouses/wh-1/items/batch`)).toBe(true);
    expect(changesNavCounts('POST', `${API}/warehouses/wh-1/intake/batches`)).toBe(true);
  });
});
