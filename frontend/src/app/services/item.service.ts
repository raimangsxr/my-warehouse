import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../core/environment';

export interface Item {
  id: string;
  warehouse_id: string;
  box_id: string;
  name: string;
  description: string | null;
  highlight_note: string | null;
  photo_url: string | null;
  tags: string[];
  aliases: string[];
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  stock: number;
  box_kind: 'normal' | 'medication';
  next_expiry: string | null;
  is_favorite: boolean;
  box_path: string[];
  box_is_inbound: boolean;
}

export interface TagCloudEntry {
  tag: string;
  count: number;
}

export interface ItemPhotoDraft {
  name: string;
  description: string | null;
  tags: string[];
  aliases: string[];
  confidence: number;
  warnings: string[];
  llm_used: boolean;
}

export interface UploadedPhoto {
  photo_url: string;
  content_type: string;
  size_bytes: number;
}

export type BatchAction = 'move' | 'favorite' | 'unfavorite' | 'delete';

@Injectable({ providedIn: 'root' })
export class ItemService {
  constructor(private readonly http: HttpClient) {}

  list(
    warehouseId: string,
    options: {
      q?: string;
      tag?: string;
      favoritesOnly?: boolean;
      stockZero?: boolean;
      withPhoto?: boolean | null;
      includeDeleted?: boolean;
    } = {}
  ): Observable<Item[]> {
    let params = new HttpParams();
    if (options.q) {
      params = params.set('q', options.q);
    }
    if (options.tag) {
      params = params.set('tag', options.tag);
    }
    if (options.favoritesOnly) {
      params = params.set('favorites_only', true);
    }
    if (options.stockZero) {
      params = params.set('stock_zero', true);
    }
    if (options.withPhoto !== undefined && options.withPhoto !== null) {
      params = params.set('with_photo', options.withPhoto);
    }
    if (options.includeDeleted) {
      params = params.set('include_deleted', true);
    }

    return this.http.get<Item[]>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items`, { params });
  }

  tagsCloud(warehouseId: string): Observable<TagCloudEntry[]> {
    return this.http.get<TagCloudEntry[]>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/tags/cloud`);
  }

  get(warehouseId: string, itemId: string): Observable<Item> {
    return this.http.get<Item>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}`);
  }

  create(
    warehouseId: string,
    payload: {
      box_id: string;
      name: string;
      description?: string | null;
      highlight_note?: string | null;
      photo_url?: string | null;
      tags?: string[];
      aliases?: string[];
      medication_box?: {
        expiry_month: number;
        expiry_year: number;
        content_level: 'mucho' | 'poco';
        command_id: string;
      };
    }
  ): Observable<Item> {
    return this.http.post<Item>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items`, payload);
  }

  draftFromPhoto(warehouseId: string, imageDataUrl: string): Observable<ItemPhotoDraft> {
    return this.http.post<ItemPhotoDraft>(
      `${environment.apiBaseUrl}/warehouses/${warehouseId}/items/draft-from-photo`,
      { image_data_url: imageDataUrl }
    );
  }

  uploadPhoto(warehouseId: string, file: File): Observable<UploadedPhoto> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<UploadedPhoto>(`${environment.apiBaseUrl}/photos/upload?warehouse_id=${warehouseId}`, formData);
  }

  update(
    warehouseId: string,
    itemId: string,
    payload: {
      box_id?: string;
      name?: string;
      description?: string | null;
      highlight_note?: string | null;
      photo_url?: string | null;
      tags?: string[];
      aliases?: string[];
    }
  ): Observable<Item> {
    return this.http.patch<Item>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}`, payload);
  }

  delete(warehouseId: string, itemId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}`);
  }

  purge(warehouseId: string, itemId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}/purge`);
  }

  restore(warehouseId: string, itemId: string): Observable<Item> {
    return this.http.post<Item>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}/restore`, {});
  }

  setFavorite(warehouseId: string, itemId: string, isFavorite: boolean): Observable<Item> {
    return this.http.post<Item>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}/favorite`, {
      is_favorite: isFavorite
    });
  }

  adjustStock(
    warehouseId: string,
    itemId: string,
    delta: 1 | -1,
    commandId: string,
    note?: string
  ): Observable<Item> {
    return this.http.post<Item>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}/stock/adjust`, {
      delta,
      command_id: commandId,
      note
    });
  }

  setStock(
    warehouseId: string,
    itemId: string,
    targetStock: number,
    expectedStock: number,
    commandId: string
  ): Observable<Item> {
    return this.http.post<Item>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/${itemId}/stock/set`, {
      target_stock: targetStock,
      expected_stock: expectedStock,
      command_id: commandId,
    });
  }

  batch(
    warehouseId: string,
    payload: { item_ids: string[]; action: BatchAction; target_box_id?: string }
  ): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${environment.apiBaseUrl}/warehouses/${warehouseId}/items/batch`, payload);
  }
}
