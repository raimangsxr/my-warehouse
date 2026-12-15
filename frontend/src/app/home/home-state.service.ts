import { Injectable, signal } from '@angular/core';

import { HomeQuickFilters, NO_QUICK_FILTERS } from './home-filters.component';

/**
 * Home's search, filters and scroll position, kept while the person visits an item and comes back
 * (mobile detail screen, swipe back). Reset when the warehouse changes.
 */
@Injectable({ providedIn: 'root' })
export class HomeStateService {
  readonly warehouseId = signal<string | null>(null);
  readonly q = signal('');
  readonly filters = signal<HomeQuickFilters>(NO_QUICK_FILTERS);
  readonly tag = signal<string | null>(null);
  /** Window scroll position to restore once the list is back, or null. */
  scrollY: number | null = null;

  /** Starts over when Home opens for another warehouse. */
  enter(warehouseId: string): void {
    if (this.warehouseId() === warehouseId) return;
    this.warehouseId.set(warehouseId);
    this.q.set('');
    this.filters.set(NO_QUICK_FILTERS);
    this.tag.set(null);
    this.scrollY = null;
  }
}
