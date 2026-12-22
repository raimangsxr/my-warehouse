import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../core/environment';
import { configureServiceTest, flushHttp } from '../../testing/test-helpers';
import { BoxTransferService } from './box-transfer.service';

const API = environment.apiBaseUrl;

describe('BoxTransferService', () => {
  let service: BoxTransferService;
  let httpMock: ReturnType<typeof configureServiceTest<BoxTransferService>>['httpMock'];

  beforeEach(() => {
    ({ service, httpMock } = configureServiceTest(BoxTransferService));
  });

  afterEach(() => flushHttp(httpMock));

  it('reviews a transfer with pending command references', () => {
    service.review('origin', 'box-1', 'destination', [{ entity_ids: ['item-1', 'box-1'] }]).subscribe();
    const request = httpMock.expectOne(`${API}/warehouses/origin/boxes/box-1/transfer-review`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      destination_warehouse_id: 'destination',
      pending_commands: [{ entity_ids: ['item-1', 'box-1'] }],
    });
    request.flush({ blocked: true });
  });

  it('confirms with the reviewed fingerprint and an idempotency key', () => {
    service.confirm('origin', 'box-1', 'destination', 'a'.repeat(64), []).subscribe();
    const request = httpMock.expectOne(`${API}/warehouses/origin/boxes/box-1/transfer`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ destination_warehouse_id: 'destination', fingerprint: 'a'.repeat(64), pending_commands: [] });
    expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    request.flush({ id: 'transfer-1', status: 'queued' });
  });

  it('loads transfer progress and discards a failed transfer from its source warehouse', () => {
    service.list('origin').subscribe((transfers) => expect(transfers[0].status).toBe('failed'));
    httpMock.expectOne(`${API}/warehouses/origin/transfers`).flush([{ id: 'transfer-1', status: 'failed' }]);

    service.discard('origin', 'transfer-1').subscribe();
    const request = httpMock.expectOne(`${API}/warehouses/origin/transfers/transfer-1`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null);
  });
});
