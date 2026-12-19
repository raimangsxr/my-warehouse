import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../core/environment';

export type ReorganizationPlanStatus = 'active' | 'completed' | 'cancelled';
export type ReorganizationStepStatus = 'pending' | 'done' | 'skipped' | 'excluded' | 'conflict' | 'resolved';
export type ReorganizationStepAction = 'exclude' | 'skip' | 'retarget' | 'accept_location';

export interface ReorganizationDivisionRequest {
  request_id: string;
  source_box_id: string;
  name: string;
  physical_location?: string | null;
  item_ids: string[];
}

export interface ReorganizationSuggestionPlanItemSelection {
  item_id: string;
  box_id: string;
  version: number;
}

export interface ReorganizationSuggestionPlanRequest {
  request_id: string;
  source: 'suggestion';
  suggestion_id: string;
  destination_box_id: string;
  items: ReorganizationSuggestionPlanItemSelection[];
}

export interface ReorganizationStepUpdateRequest {
  action: ReorganizationStepAction;
  destination_box_id?: string | null;
}

export interface ReorganizationConfirmationRequest {
  confirmation_id: string;
  selected_step_ids: string[];
}

export interface ReorganizationUndoRequest {
  undo_id: string;
}

export interface ReorganizationBoxSummary {
  id: string;
  name: string;
  short_code: string;
  kind: 'normal' | 'medication';
  is_inbound: boolean;
  deleted_at: string | null;
  path: string[];
  path_ids: string[];
}

export interface ReorganizationSuggestionItem {
  id: string;
  name: string;
  version: number;
  box: ReorganizationBoxSummary;
  evidence_terms: string[];
}

export interface ReorganizationSuggestion {
  id: string;
  items: ReorganizationSuggestionItem[];
  destination_box: ReorganizationBoxSummary;
  reasons: string[];
  confidence: 'Alta' | 'Media';
  transfers: number;
  boxes_to_open: number;
}

export interface ReorganizationSuggestionsResponse {
  suggestions: ReorganizationSuggestion[];
  vocabulary_version: string;
}

export interface ReorganizationItemSummary {
  id: string;
  name: string;
  photo_url: string | null;
  version: number | null;
  box_id: string | null;
  deleted_at: string | null;
}

export interface ReorganizationStep {
  id: string;
  item_id: string;
  source_box_id: string;
  destination_box_id: string;
  item_version: number;
  status: ReorganizationStepStatus;
  confirmation_id: string | null;
  group_seq: number | null;
  undo_id: string | null;
  conflict_reason: string | null;
  item: ReorganizationItemSummary | null;
  source_box: ReorganizationBoxSummary | null;
  destination_box: ReorganizationBoxSummary | null;
  current_box: ReorganizationBoxSummary | null;
  current_version: number | null;
}

export interface ReorganizationGroup {
  id: string;
  sequence: number;
  source_box: ReorganizationBoxSummary;
  destination_box: ReorganizationBoxSummary;
  steps: ReorganizationStep[];
  requires_staging: boolean;
}

export interface ReorganizationProgress {
  total_steps: number;
  completed_steps: number;
  remaining_steps: number;
  percent: number;
}

export interface ReorganizationSummary {
  total_steps: number;
  moved_items: number;
  omitted_items: number;
  excluded_items: number;
  pending_items: number;
  conflict_items: number;
}

export interface ReorganizationPlan {
  id: string;
  warehouse_id: string;
  request_id: string;
  status: ReorganizationPlanStatus;
  source_box: ReorganizationBoxSummary;
  destination_box: ReorganizationBoxSummary;
  version: number;
  created_by: string;
  closed_by: string | null;
  created_at: string;
  updated_at: string;
  groups: ReorganizationGroup[];
  steps: ReorganizationStep[];
  progress: ReorganizationProgress;
  summary: ReorganizationSummary;
  can_undo: boolean;
}

export interface ReorganizationConfirmationResult {
  confirmation_id: string;
  applied_step_ids: string[];
  conflict_step_ids: string[];
  pending_step_ids: string[];
  idempotent_replay: boolean;
  plan: ReorganizationPlan;
}

export interface ReorganizationConfirmationStatus {
  confirmation_id: string;
  status: 'applied';
  result: ReorganizationConfirmationResult;
}

export interface ReorganizationUndoResult {
  undo_id: string;
  restored_step_ids: string[];
  conflict_step_ids: string[];
  idempotent_replay: boolean;
  plan: ReorganizationPlan;
}

export interface ReorganizationError {
  code: string;
  message: string;
  step_id: string | null;
  current_box: ReorganizationBoxSummary | null;
  current_version: number | null;
  suggestion: string | null;
}

@Injectable({ providedIn: 'root' })
export class ReorganizationService {
  constructor(private readonly http: HttpClient) {}

  active(warehouseId: string): Observable<ReorganizationPlan | null> {
    return this.http.get<ReorganizationPlan | null>(this.url(warehouseId, '/active'));
  }

  suggestions(warehouseId: string): Observable<ReorganizationSuggestionsResponse> {
    return this.http.get<ReorganizationSuggestionsResponse>(this.url(warehouseId, '/suggestions'));
  }

  divide(warehouseId: string, payload: ReorganizationDivisionRequest): Observable<ReorganizationPlan> {
    return this.http.post<ReorganizationPlan>(this.url(warehouseId, '/divisions'), payload);
  }

  acceptSuggestion(
    warehouseId: string,
    payload: ReorganizationSuggestionPlanRequest,
  ): Observable<ReorganizationPlan> {
    return this.http.post<ReorganizationPlan>(this.url(warehouseId, '/plans'), payload);
  }

  get(warehouseId: string, planId: string): Observable<ReorganizationPlan> {
    return this.http.get<ReorganizationPlan>(this.url(warehouseId, `/plans/${planId}`));
  }

  cancel(warehouseId: string, planId: string): Observable<ReorganizationPlan> {
    return this.http.post<ReorganizationPlan>(this.url(warehouseId, `/plans/${planId}/cancel`), {});
  }

  updateStep(warehouseId: string, planId: string, stepId: string, payload: ReorganizationStepUpdateRequest): Observable<ReorganizationPlan> {
    return this.http.patch<ReorganizationPlan>(this.url(warehouseId, `/plans/${planId}/steps/${stepId}`), payload);
  }

  confirm(warehouseId: string, planId: string, payload: ReorganizationConfirmationRequest): Observable<ReorganizationConfirmationResult> {
    return this.http.post<ReorganizationConfirmationResult>(this.url(warehouseId, `/plans/${planId}/confirmations`), payload);
  }

  confirmationStatus(warehouseId: string, planId: string, confirmationId: string): Observable<ReorganizationConfirmationStatus> {
    return this.http.get<ReorganizationConfirmationStatus>(
      this.url(warehouseId, `/plans/${planId}/confirmations/${encodeURIComponent(confirmationId)}`),
    );
  }

  undo(warehouseId: string, planId: string, payload: ReorganizationUndoRequest): Observable<ReorganizationUndoResult> {
    return this.http.post<ReorganizationUndoResult>(this.url(warehouseId, `/plans/${planId}/undo`), payload);
  }

  close(warehouseId: string, planId: string): Observable<ReorganizationPlan> {
    return this.http.post<ReorganizationPlan>(this.url(warehouseId, `/plans/${planId}/close`), {});
  }

  private url(warehouseId: string, path: string): string {
    return `${environment.apiBaseUrl}/warehouses/${warehouseId}/reorganization${path}`;
  }
}
