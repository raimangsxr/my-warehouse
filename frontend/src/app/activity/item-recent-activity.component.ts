import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { Item } from '../services/item.service';
import { ActivityEvent, WarehouseService } from '../services/warehouse.service';
import { RelativeTimePipe } from '../ui/relative-time.pipe';
import { describeActivity } from './activity-model';

export const ITEM_RECENT_ACTIVITY_LIMIT = 5;

/**
 * «Últimos movimientos»: the latest events of one item, written from the item's point of view, with a
 * link to the full history filtered by it. Reloads whenever the item changes (stock, edit, move); hidden
 * while there is nothing to show or the history could not be read.
 */
@Component({
  selector: 'app-item-recent-activity',
  standalone: true,
  imports: [RouterLink, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows().length) {
      <section class="recent" aria-labelledby="recent-activity-title">
        <h3 class="recent__title" id="recent-activity-title">Últimos movimientos</h3>
        <ol class="recent__list">
          @for (row of rows(); track row.id) {
            <li class="recent__row">
              <span class="recent__sentence">{{ row.sentence }}</span>
              <time class="recent__time" [attr.datetime]="row.createdAt">{{ row.createdAt | relativeTime }}</time>
            </li>
          }
        </ol>
        <a class="recent__all" routerLink="/app/activity" [queryParams]="{ entity: item().id }">Ver toda la actividad</a>
      </section>
    }
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .recent { display: grid; gap: var(--mw-space-2); }
      .recent__title { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.04em; }
      .recent__list { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
      .recent__row { display: flex; align-items: baseline; justify-content: space-between; gap: var(--mw-space-2); min-width: 0; font-size: var(--mw-font-size-sm); }
      .recent__sentence { min-width: 0; color: var(--mw-color-ink-2); overflow-wrap: anywhere; }
      .recent__time { flex: none; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .recent__all { justify-self: start; color: var(--mw-color-accent-strong); font-size: var(--mw-font-size-sm); }
      .recent__all:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    `,
  ],
})
export class ItemRecentActivityComponent {
  private readonly warehouseService = inject(WarehouseService);
  readonly item = input.required<Item>();
  readonly events = signal<ActivityEvent[]>([]);
  readonly rows = computed(() =>
    this.events().map((event) => ({ id: event.id, sentence: describeActivity(event, 'item').sentence, createdAt: event.created_at })),
  );

  private request?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
    effect(() => {
      const item = this.item();
      untracked(() => this.load(item));
    });
  }

  private loadedItemId?: string;

  private load(item: Item): void {
    this.request?.unsubscribe();
    // Another item: never show the previous item's movements while the new ones load.
    if (item.id !== this.loadedItemId) this.events.set([]);
    this.loadedItemId = item.id;
    const warehouseId = item.warehouse_id || this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    this.request = this.warehouseService
      .activity(warehouseId, { entity_id: item.id, limit: ITEM_RECENT_ACTIVITY_LIMIT })
      .subscribe({
        next: (events) => this.events.set(events),
        error: () => this.events.set([]),
      });
  }
}
