import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../core/environment';
import { generateUuid } from '../core/uuid';

export interface BoxTransferPendingCommand {
  entity_ids: string[];
}

export interface BoxTransferReview {
  origin_warehouse_id: string;
  destination_warehouse_id: string;
  destination_warehouse_name: string;
  root_box_id: string;
  root_box_name: string;
  box_count: number;
  item_count: number;
  deleted_item_count: number;
  photo_count: number;
  duplicate_top_level_names: string[];
  intake_batch_count: number;
  unsaved_draft_count: number;
  pending_offline_command_count: number;
  arrival_parent_box_id: null;
  fingerprint: string;
  blockers: Array<{ code: string; message: string; plan_id?: string | null }>;
  blocked: boolean;
}

export interface BoxTransferProgress {
  id: string;
  origin_warehouse_id: string;
  destination_warehouse_id: string | null;
  root_box_id: string;
  root_box_name: string;
  status: 'queued' | 'preparing' | 'committing' | 'completed' | 'failed';
  total_boxes: number;
  prepared_boxes: number;
  total_items: number;
  prepared_items: number;
  total_photos: number;
  prepared_photos: number;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export type BoxTransferAccepted = Pick<
  BoxTransferProgress,
  | 'id'
  | 'origin_warehouse_id'
  | 'destination_warehouse_id'
  | 'root_box_id'
  | 'root_box_name'
  | 'status'
  | 'total_boxes'
  | 'prepared_boxes'
  | 'total_items'
  | 'prepared_items'
  | 'total_photos'
  | 'prepared_photos'
  | 'error_message'
>;

@Injectable({ providedIn: 'root' })
export class BoxTransferService {
  constructor(private readonly http: HttpClient) {}

  list(warehouseId: string): Observable<BoxTransferProgress[]> {
    return this.http.get<BoxTransferProgress[]>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/transfers`);
  }

  review(
    warehouseId: string,
    boxId: string,
    destinationWarehouseId: string,
    pendingCommands: BoxTransferPendingCommand[],
  ): Observable<BoxTransferReview> {
    return this.http.post<BoxTransferReview>(
      `${environment.apiBaseUrl}/warehouses/${warehouseId}/boxes/${boxId}/transfer-review`,
      { destination_warehouse_id: destinationWarehouseId, pending_commands: pendingCommands },
    );
  }

  confirm(
    warehouseId: string,
    boxId: string,
    destinationWarehouseId: string,
    fingerprint: string,
    pendingCommands: BoxTransferPendingCommand[],
  ): Observable<BoxTransferAccepted> {
    return this.http.post<BoxTransferAccepted>(
      `${environment.apiBaseUrl}/warehouses/${warehouseId}/boxes/${boxId}/transfer`,
      { destination_warehouse_id: destinationWarehouseId, fingerprint, pending_commands: pendingCommands },
      { headers: new HttpHeaders({ 'Idempotency-Key': generateUuid() }) },
    );
  }

  get(warehouseId: string, transferId: string): Observable<BoxTransferProgress> {
    return this.http.get<BoxTransferProgress>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/transfers/${transferId}`);
  }

  discard(warehouseId: string, transferId: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/transfers/${transferId}`);
  }
}
