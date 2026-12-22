import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../core/environment';
import { isConnectivityFailure } from './offline-error';

/** Mirrors `InventoryReportResponse` in backend/app/schemas/inventory_report.py. */
export interface InventoryReport {
  generated_at: string;
  generated_by: string;
  warehouse: { id: string; name: string };
  scope: InventoryReportScope;
  summary: InventoryReportSummary;
  boxes: InventoryReportBox[];
}

export interface InventoryReportScope {
  kind: 'warehouse' | 'box';
  box: InventoryReportScopeBox | null;
  include_subboxes: boolean;
}

export interface InventoryReportScopeBox {
  id: string;
  name: string;
  path: string[];
  short_code: string;
  qr_token: string;
  kind: 'normal' | 'medication';
}

export interface InventoryReportSummary {
  box_count: number;
  item_count: number;
  total_units: number;
}

export interface InventoryReportBox {
  id: string;
  name: string;
  path: string[];
  depth: number;
  kind: 'normal' | 'medication';
  is_inbound: boolean;
  items: InventoryReportItem[];
}

export interface InventoryReportItem {
  id: string;
  name: string;
  description: string | null;
  highlight_note: string | null;
  photo_url: string | null;
  tags: string[];
  stock: number;
  created_at: string;
  updated_at: string;
  medication_boxes: InventoryReportMedicationBox[];
}

export interface InventoryReportMedicationBox {
  id: string;
  expiry_month: number;
  expiry_year: number;
  content_level: 'mucho' | 'poco';
}

export interface InventoryReportRequest {
  boxId?: string | null;
  includeSubboxes?: boolean;
}

/** Why a report could not be shown: no connection, no access, the box is gone, or another API error. */
export type InventoryReportFailure = 'offline' | 'forbidden' | 'not-found' | 'error';

export function inventoryReportFailure(error: unknown): InventoryReportFailure {
  if (isConnectivityFailure(error)) return 'offline';
  if (error instanceof HttpErrorResponse) {
    if (error.status === 403) return 'forbidden';
    if (error.status === 404) return 'not-found';
  }
  return 'error';
}

@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly http = inject(HttpClient);

  inventoryReport(warehouseId: string, request: InventoryReportRequest = {}): Observable<InventoryReport> {
    let params = new HttpParams();
    if (request.boxId) {
      params = params.set('box_id', request.boxId);
      params = params.set('include_subboxes', String(request.includeSubboxes ?? true));
    }
    return this.http.get<InventoryReport>(
      `${environment.apiBaseUrl}/warehouses/${encodeURIComponent(warehouseId)}/report`,
      { params },
    );
  }
}
