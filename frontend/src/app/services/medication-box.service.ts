import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../core/environment';

export type MedicationContentLevel = 'mucho' | 'poco';

export interface MedicationBox {
  id: string;
  warehouse_id: string;
  item_id: string;
  expiry_month: number;
  expiry_year: number;
  content_level: MedicationContentLevel;
  version: number;
  created_at: string;
  updated_at: string;
  removed_at: string | null;
}

export interface MedicationBoxActionResponse {
  medication_box: MedicationBox;
  stock: number;
}

@Injectable({ providedIn: 'root' })
export class MedicationBoxService {
  private readonly http = inject(HttpClient);

  list(warehouseId: string, itemId: string): Observable<MedicationBox[]> {
    return this.http.get<MedicationBox[]>(this.itemUrl(warehouseId, itemId));
  }

  add(
    warehouseId: string,
    itemId: string,
    payload: {
      expiry_month: number;
      expiry_year: number;
      content_level: MedicationContentLevel;
      command_id: string;
    },
  ): Observable<MedicationBoxActionResponse> {
    return this.http.post<MedicationBoxActionResponse>(this.itemUrl(warehouseId, itemId), payload);
  }

  updateContent(
    warehouseId: string,
    itemId: string,
    medicationBoxId: string,
    contentLevel: MedicationContentLevel,
  ): Observable<MedicationBoxActionResponse> {
    return this.http.patch<MedicationBoxActionResponse>(
      `${this.itemUrl(warehouseId, itemId)}/${medicationBoxId}`,
      { content_level: contentLevel },
    );
  }

  remove(
    warehouseId: string,
    itemId: string,
    medicationBoxId: string,
    commandId: string,
  ): Observable<MedicationBoxActionResponse> {
    return this.http.post<MedicationBoxActionResponse>(
      `${this.itemUrl(warehouseId, itemId)}/${medicationBoxId}/remove`,
      { command_id: commandId },
    );
  }

  private itemUrl(warehouseId: string, itemId: string): string {
    return `${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}/medication-boxes`;
  }
}
