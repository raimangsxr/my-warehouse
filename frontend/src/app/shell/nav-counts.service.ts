import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Subject, debounceTime, firstValueFrom, tap } from 'rxjs';

import { BoxService } from '../services/box.service';
import { ItemService } from '../services/item.service';
import { WarehouseService } from '../services/warehouse.service';

export interface NavCounts {
  batches: number | null;
  trash: number | null;
}

const WAREHOUSE_WRITE = /\/warehouses\/[^/]+\/(items|boxes|intake)\b/;
/** Writes that can change a badge: deletions, restores, batch actions and batch (lote) changes. */
const BADGE_WRITE = /\/restore$|\/items\/batch$|\/intake\//;

export function changesNavCounts(method: string, url: string): boolean {
  if (method === 'GET' || !WAREHOUSE_WRITE.test(url)) return false;
  return method === 'DELETE' || BADGE_WRITE.test(url);
}

/**
 * Loads the warehouse context (name and role through `overview()`) and the navigation badges.
 * Counts refresh when the shell asks (navigation, warehouse change) and after any successful
 * deletion, restore, batch action or batch change, so a trash and restore round trip shows at once.
 */
@Injectable({ providedIn: 'root' })
export class NavCountsService {
  private readonly warehouseService = inject(WarehouseService);
  private readonly boxService = inject(BoxService);
  private readonly itemService = inject(ItemService);
  private readonly refresh$ = new Subject<void>();
  private loadingFor: string | null = null;
  private loadedAt = 0;
  private static readonly STALE_AFTER_MS = 30_000;

  readonly counts = signal<NavCounts>({ batches: null, trash: null });
  /** True once `overview()` has answered for the current session. */
  readonly contextLoaded = signal(false);

  constructor() {
    this.refresh$.pipe(debounceTime(250)).subscribe(() => void this.load());
  }

  /** Schedules a refresh; repeated calls within a short window collapse into one. */
  requestRefresh(): void {
    this.refresh$.next();
  }

  /** Refreshes on navigation only when the counts are older than a short window. */
  refreshIfStale(): void {
    if (Date.now() - this.loadedAt > NavCountsService.STALE_AFTER_MS) this.requestRefresh();
  }

  reset(): void {
    this.loadedAt = 0;
    this.counts.set({ batches: null, trash: null });
    this.contextLoaded.set(false);
  }

  async load(): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    this.loadingFor = warehouseId;
    this.loadedAt = Date.now();
    try {
      const overview = await firstValueFrom(this.warehouseService.overview());
      this.contextLoaded.set(true);
      if (!warehouseId || this.loadingFor !== warehouseId) return;
      const selected = overview.find((warehouse) => warehouse.id === warehouseId);
      if (!selected) {
        this.counts.set({ batches: null, trash: null });
        return;
      }
      const [nodes, items] = await Promise.all([
        firstValueFrom(this.boxService.tree(warehouseId, true)),
        firstValueFrom(this.itemService.list(warehouseId, { includeDeleted: true })),
      ]);
      if (this.loadingFor !== warehouseId) return;
      this.counts.set({
        batches: selected.open_batch_count ?? null,
        trash: nodes.filter((node) => !!node.box.deleted_at).length + items.filter((item) => !!item.deleted_at).length,
      });
    } catch {
      this.contextLoaded.set(true);
    }
  }
}

/** Notifies `NavCountsService` after successful writes that can change a badge. */
export const navCountsInterceptor: HttpInterceptorFn = (req, next) => {
  if (!changesNavCounts(req.method, req.url)) return next(req);
  const counts = inject(NavCountsService);
  return next(req).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) counts.requestRefresh();
    }),
  );
};
