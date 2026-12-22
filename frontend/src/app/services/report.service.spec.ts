import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../core/environment';
import { configureServiceTest, flushHttp } from '../../testing/test-helpers';
import { exampleInventoryReport } from '../../testing/inventory-report-fixtures';
import { ReportService, inventoryReportFailure } from './report.service';

describe('ReportService', () => {
  let service: ReportService;
  let httpMock: ReturnType<typeof configureServiceTest<ReportService>>['httpMock'];
  const url = `${environment.apiBaseUrl}/warehouses/warehouse-1/report`;

  beforeEach(() => {
    ({ service, httpMock } = configureServiceTest(ReportService));
  });

  afterEach(() => flushHttp(httpMock));

  it('requests the warehouse report without box parameters', () => {
    service.inventoryReport('warehouse-1').subscribe((report) => expect(report.summary.item_count).toBe(3));

    const request = httpMock.expectOne((req) => req.url === url);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys()).toEqual([]);
    request.flush(exampleInventoryReport());
  });

  it('requests a box report with and without its sub-boxes', () => {
    service.inventoryReport('warehouse-1', { boxId: 'box-taller' }).subscribe();
    service.inventoryReport('warehouse-1', { boxId: 'box-taller', includeSubboxes: false }).subscribe();

    const [withSubboxes, direct] = httpMock.match((req) => req.url === url);
    expect(withSubboxes.request.params.get('box_id')).toBe('box-taller');
    expect(withSubboxes.request.params.get('include_subboxes')).toBe('true');
    expect(direct.request.params.get('include_subboxes')).toBe('false');
    withSubboxes.flush(exampleInventoryReport());
    direct.flush(exampleInventoryReport());
  });

  it('keeps the same fields as the backend response', () => {
    const report = exampleInventoryReport();
    // Same key sets as asserted in backend/tests/test_inventory_report.py.
    expect(Object.keys(report).sort()).toEqual(['boxes', 'generated_at', 'generated_by', 'scope', 'summary', 'warehouse']);
    expect(Object.keys(report.boxes[0]).sort()).toEqual(['depth', 'id', 'is_inbound', 'items', 'kind', 'name', 'path']);
    expect(Object.keys(report.boxes[0].items[0]).sort()).toEqual([
      'created_at', 'description', 'highlight_note', 'id', 'medication_boxes', 'name', 'photo_url', 'stock', 'tags', 'updated_at',
    ]);
  });

  it('tells a network failure apart from API errors', () => {
    const failure = (status: number) => inventoryReportFailure(new HttpErrorResponse({ status }));
    expect(failure(0)).toBe('offline');
    expect(failure(403)).toBe('forbidden');
    expect(failure(404)).toBe('not-found');
    expect(failure(500)).toBe('error');
    expect(inventoryReportFailure(new Error('boom'))).toBe('error');
  });
});
