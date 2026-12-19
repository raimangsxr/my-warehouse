import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../core/environment';
import { configureServiceTest, flushHttp } from '../../testing/test-helpers';
import {
  ReorganizationService,
  type ReorganizationPlan,
  type ReorganizationSuggestionsResponse,
} from './reorganization.service';

const box = {
  id: 'box-source',
  name: 'Garaje',
  short_code: 'GAR1',
  kind: 'normal' as const,
  is_inbound: false,
  deleted_at: null,
  path: ['Garaje'],
  path_ids: ['box-source'],
};

const examplePlan: ReorganizationPlan = {
  id: 'plan-1',
  warehouse_id: 'warehouse-1',
  request_id: 'request-123456',
  status: 'active',
  source_box: box,
  destination_box: { ...box, id: 'box-destination', name: 'Trastero', short_code: 'TRA2' },
  version: 1,
  created_by: 'user-1',
  closed_by: null,
  created_at: '2026-12-19T10:00:00+00:00',
  updated_at: '2026-12-19T10:00:00+00:00',
  groups: [],
  steps: [],
  progress: { total_steps: 0, completed_steps: 0, remaining_steps: 0, percent: 0 },
  summary: {
    total_steps: 0,
    moved_items: 0,
    omitted_items: 0,
    excluded_items: 0,
    pending_items: 0,
    conflict_items: 0,
  },
  can_undo: false,
};

const exampleSuggestions: ReorganizationSuggestionsResponse = {
  vocabulary_version: '1',
  suggestions: [
    {
      id: 'suggestion-1',
      items: [
        {
          id: 'item-1',
          name: 'Pintura',
          version: 1,
          box,
          evidence_terms: ['pintura', 'tarea:pintura'],
        },
      ],
      destination_box: box,
      reasons: ['Término compartido: pintura'],
      confidence: 'Media',
      transfers: 1,
      boxes_to_open: 1,
    },
  ],
};

describe('ReorganizationService contract', () => {
  let service: ReorganizationService;
  let httpMock: ReturnType<typeof configureServiceTest<ReorganizationService>>['httpMock'];

  beforeEach(() => {
    ({ service, httpMock } = configureServiceTest(ReorganizationService));
  });

  afterEach(() => flushHttp(httpMock));

  it('loads the shared active-plan response shape', () => {
    service.active('warehouse-1').subscribe((plan) => expect(plan?.id).toBe('plan-1'));

    const request = httpMock.expectOne(
      `${environment.apiBaseUrl}/warehouses/warehouse-1/reorganization/active`,
    );
    expect(request.request.method).toBe('GET');
    request.flush(examplePlan);
  });

  it('loads versioned affinity suggestions without changing the response shape', () => {
    service.suggestions('warehouse-1').subscribe((response) => {
      expect(response.vocabulary_version).toBe('1');
      expect(response.suggestions[0]?.items[0]?.name).toBe('Pintura');
    });

    const request = httpMock.expectOne(
      `${environment.apiBaseUrl}/warehouses/warehouse-1/reorganization/suggestions`,
    );
    expect(request.request.method).toBe('GET');
    request.flush(exampleSuggestions);
  });

  it('creates a pending plan from selected suggestion items and their inventory versions', () => {
    const payload = {
      request_id: 'suggestion-request-123',
      source: 'suggestion' as const,
      suggestion_id: 'suggestion-1',
      destination_box_id: 'box-destination',
      items: [{ item_id: 'item-1', box_id: 'box-source', version: 1 }],
    };
    service.acceptSuggestion('warehouse-1', payload).subscribe((plan) => {
      expect(plan.id).toBe('plan-1');
    });

    const request = httpMock.expectOne(
      `${environment.apiBaseUrl}/warehouses/warehouse-1/reorganization/plans`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    request.flush(examplePlan);
  });

  it('creates a division with a client request id and selected direct item ids', () => {
    const payload = {
      request_id: 'request-123456',
      source_box_id: 'box-source',
      name: 'Caja nueva',
      physical_location: null,
      item_ids: ['item-1'],
    };
    service.divide('warehouse-1', payload).subscribe((plan) => expect(plan.id).toBe('plan-1'));

    const request = httpMock.expectOne(
      `${environment.apiBaseUrl}/warehouses/warehouse-1/reorganization/divisions`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    request.flush(examplePlan);
  });
});
