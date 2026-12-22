import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { isConnectivityFailure } from '../services/offline-error';
import { ItemActionsService } from '../services/item-actions.service';
import { MedicationBoxActionsService } from '../services/medication-box-actions.service';
import { Item, ItemService } from '../services/item.service';
import { NotificationService } from '../services/notification.service';
import { SettingsService } from '../services/settings.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { MwSkeletonComponent } from '../ui/skeleton.component';
import { MwSwipeDirective, prefersReducedMotion } from '../ui/swipe.directive';
import { BoxOption, BoxPickerService } from './box-picker';
import { ItemDetailPanelComponent } from './item-detail-panel.component';

/** Swiping the detail right further than this goes back to the list. */
export const SWIPE_BACK_PX = 100;

/**
 * Mobile item detail (`/app/items/:id/view`): the detail panel full screen, with a back button and
 * swipe-right back. Going back uses the browser history, so Home keeps its filters and scroll.
 */
@Component({
  selector: 'app-item-detail-page',
  standalone: true,
  imports: [MatIconModule, MwButtonDirective, MwEmptyStateComponent, MwSkeletonComponent, MwSwipeDirective, ItemDetailPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="mw-item-page"
      mwSwipe
      [class.mw-item-page--dragging]="offset() > 0"
      [style.transform]="offset() ? 'translateX(' + offset() + 'px)' : null"
      (swipeMove)="onSwipeMove($event.dx)"
      (swipeEnd)="onSwipeEnd($event.dx)"
      (swipeCancel)="offset.set(0)"
    >
      <div class="mw-item-page__bar">
        <button type="button" class="mw-item-page__back" aria-label="Volver a la lista" (click)="back()">
          <mat-icon aria-hidden="true">arrow_back</mat-icon>
        </button>
        <span class="mw-item-page__title">Artículo</span>
      </div>

      @if (item(); as current) {
        <app-item-detail-panel
          [item]="current"
          [pathIds]="pathIds()"
          [canReprocess]="isAdministrator()"
          [isReprocessing]="reprocessing()"
          (favoriteToggle)="toggleFavorite(current)"
          (stockAdjust)="adjustStock(current, $event)"
          (stockSet)="setStock(current, $event.target, $event.expected)"
          (medicationStockChanged)="refreshMedicationItem(current)"
          (move)="move(current)"
          (trash)="trash(current)"
          (reprocess)="reprocess(current)"
        />
      } @else if (offline()) {
        <mw-empty-state icon="cloud_off" title="Sin conexión" description="No se pudo cargar el artículo. Comprueba la conexión e inténtalo de nuevo.">
          <button type="button" mwButton="secondary" (click)="retry()">Reintentar</button>
        </mw-empty-state>
      } @else if (notFound()) {
        <mw-empty-state icon="search_off" title="Este artículo ya no está disponible" description="Puede que esté en la papelera o en otro almacén." />
      } @else {
        <mw-skeleton [lines]="6" label="Cargando artículo…" />
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; overflow-x: hidden; }
      .mw-item-page {
        box-sizing: border-box; display: grid; gap: var(--mw-space-3); max-width: 640px; min-height: 100%; margin: 0 auto;
        padding: var(--mw-space-2) var(--mw-space-4) var(--mw-space-8); background: var(--mw-color-bg); transition: transform 180ms ease;
      }
      .mw-item-page--dragging { transition: none; }
      @media (prefers-reduced-motion: reduce) { .mw-item-page { transition: none; } }
      .mw-item-page__bar { display: flex; align-items: center; gap: var(--mw-space-2); }
      .mw-item-page__back {
        display: grid; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target); margin-left: calc(-1 * var(--mw-space-2));
        border: 0; border-radius: var(--mw-radius-pill); background: transparent; color: var(--mw-color-ink); cursor: pointer;
      }
      .mw-item-page__back:hover { background: var(--mw-color-surface-hover); }
      .mw-item-page__back:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .mw-item-page__title { color: var(--mw-color-muted); font: var(--mw-font-weight-semibold) var(--mw-font-size-sm) / 1 var(--mw-font-family); text-transform: uppercase; letter-spacing: 0.06em; }
    `,
  ],
})
export class ItemDetailPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly itemService = inject(ItemService);
  private readonly itemActions = inject(ItemActionsService);
  private readonly medicationBoxActions = inject(MedicationBoxActionsService);
  private readonly settingsService = inject(SettingsService);
  private readonly notificationService = inject(NotificationService);
  private readonly boxPicker = inject(BoxPickerService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly destroyRef = inject(DestroyRef);

  readonly warehouseId = this.warehouseService.getSelectedWarehouseId();
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;
  readonly item = signal<Item | null>(null);
  readonly notFound = signal(false);
  readonly offline = signal(false);
  readonly boxes = signal<BoxOption[]>([]);
  readonly reprocessing = signal(false);
  readonly offset = signal(0);
  readonly pathIds = computed(() => {
    const item = this.item();
    return item ? (this.boxes().find((box) => box.id === item.box_id)?.path_ids ?? []) : [];
  });

  ngOnInit(): void {
    const itemId = this.route.snapshot.paramMap.get('id');
    if (!this.warehouseId || !itemId) {
      void this.router.navigateByUrl('/app/home');
      return;
    }
    // Home keeps its own scroll position; the detail always starts at the top.
    window.scrollTo?.({ top: 0 });
    this.load(itemId);
    this.boxPicker
      .options(this.warehouseId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (boxes) => this.boxes.set(boxes), error: () => this.boxes.set([]) });
  }

  back(): void {
    const navigation = this.router.lastSuccessfulNavigation;
    if (navigation?.previousNavigation) this.location.back();
    else void this.router.navigateByUrl('/app/home');
  }

  onSwipeMove(dx: number): void {
    if (!prefersReducedMotion()) this.offset.set(Math.max(0, dx));
  }

  onSwipeEnd(dx: number): void {
    this.offset.set(0);
    if (dx >= SWIPE_BACK_PX) this.back();
  }

  async toggleFavorite(item: Item): Promise<void> {
    if (!this.warehouseId) return;
    const updated = await this.itemActions.toggleFavorite(this.warehouseId, item, { announce: true });
    if (updated) this.item.set(updated);
  }

  async adjustStock(item: Item, delta: 1 | -1): Promise<void> {
    if (!this.warehouseId) return;
    if (item.box_kind === 'medication') {
      if (await this.medicationBoxActions.adjustStock(this.warehouseId, item, delta)) this.load(item.id);
      return;
    }
    const updated = await this.itemActions.adjustStock(this.warehouseId, item, delta);
    if (updated) this.item.set(updated);
  }

  async setStock(item: Item, target: number, expected: number): Promise<void> {
    if (!this.warehouseId) return;
    const result = await this.itemActions.setStock(this.warehouseId, item, target, expected);
    if (result) this.item.set(result.item);
  }

  refreshMedicationItem(item: Item): void {
    this.load(item.id);
  }

  async move(item: Item): Promise<void> {
    if (!this.warehouseId) return;
    const target = await this.boxPicker.pick({
      boxes: this.boxes(),
      title: `Mover ${item.name}`,
      currentBoxId: item.box_id,
      boxKind: item.box_kind
    });
    if (target && (await this.itemActions.move(this.warehouseId, [item.id], target))) this.load(item.id);
  }

  async trash(item: Item): Promise<void> {
    if (!this.warehouseId) return;
    if (await this.itemActions.trash(this.warehouseId, [item])) this.back();
  }

  reprocess(item: Item): void {
    if (!this.warehouseId || this.reprocessing()) return;
    this.reprocessing.set(true);
    this.settingsService.reprocessItem(this.warehouseId, item.id, ['tags']).subscribe({
      next: (res) => {
        this.reprocessing.set(false);
        this.item.update((current) => (current ? { ...current, tags: res.tags } : current));
        this.notificationService.success('Etiquetas reprocesadas.');
      },
      error: () => {
        this.reprocessing.set(false);
        this.notificationService.error('No se pudieron reprocesar las etiquetas del artículo.');
      },
    });
  }

  private load(itemId: string): void {
    if (!this.warehouseId) return;
    this.itemService.get(this.warehouseId, itemId).subscribe({
      next: (item) => {
        if (item.deleted_at) this.notFound.set(true);
        else this.item.set(item);
      },
      error: (error: unknown) => (isConnectivityFailure(error) ? this.offline : this.notFound).set(true),
    });
  }

  retry(): void {
    const itemId = this.route.snapshot.paramMap.get('id');
    if (!itemId) return;
    this.offline.set(false);
    this.load(itemId);
  }
}
