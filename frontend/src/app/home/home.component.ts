import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { EMPTY, Subject, of, timer } from 'rxjs';
import { catchError, filter, finalize, map, switchMap, tap } from 'rxjs/operators';

import { BoxOption, BoxPickerService } from '../inventory/box-picker';
import { ItemCardComponent } from '../inventory/item-card.component';
import { ItemDetailPanelComponent } from '../inventory/item-detail-panel.component';
import { ItemListComponent } from '../inventory/item-list.component';
import { ItemRowComponent } from '../inventory/item-row.component';
import { PhotoPreviewComponent, PhotoPreviewController } from '../inventory/photo-preview';
import { ItemActionsService } from '../services/item-actions.service';
import { MedicationBoxActionsService } from '../services/medication-box-actions.service';
import { Item, ItemService, TagCloudEntry } from '../services/item.service';
import { ManualSyncService } from '../services/manual-sync.service';
import { NotificationService } from '../services/notification.service';
import { SettingsService } from '../services/settings.service';
import { SyncService } from '../services/sync.service';
import { WarehouseService } from '../services/warehouse.service';
import { ADD_ACTIONS } from '../shell/navigation';
import { MwBottomSheetComponent } from '../ui/bottom-sheet.component';
import { MwButtonDirective } from '../ui/button.directive';
import { MwChipComponent } from '../ui/chip.component';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { MwPullDirective } from '../ui/swipe.directive';
import { HomeFiltersComponent, HomeQuickFilters, NO_QUICK_FILTERS } from './home-filters.component';
import { HomeStateService } from './home-state.service';
import { SelectionBarComponent } from './selection-bar.component';
import { TagCloudComponent } from './tag-cloud.component';

type HomeViewMode = 'cards' | 'list';

/** Pulling the list down further than this, from the top, starts a manual sync. */
export const PULL_TO_SYNC_PX = 60;
const VIEW_MODE_KEY = 'home_view_mode';
const PHONE_QUERY = '(max-width: 599.98px)';
/** From this width the detail panel sits next to the results instead of over them. */
const WIDE_QUERY = '(min-width: 1280px)';
const SEARCH_DEBOUNCE_MS = 300;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    RouterLink,
    MatIconModule,
    MwBottomSheetComponent,
    MwButtonDirective,
    MwChipComponent,
    MwEmptyStateComponent,
    MwPullDirective,
    HomeFiltersComponent,
    TagCloudComponent,
    SelectionBarComponent,
    ItemCardComponent,
    ItemListComponent,
    ItemRowComponent,
    ItemDetailPanelComponent,
    PhotoPreviewComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:keydown.escape)': 'onEscape()' },
  template: `
    <div class="home" [mwPull]="phone() && !selecting()" (pullMove)="pullDistance.set($event.dy)" (pullEnd)="onPullEnd($event.dy)">
      @if (pullDistance() > 0 || manualSync.syncing()) {
        <div class="home__pull" role="status" [style.height.px]="manualSync.syncing() ? 40 : pullIndicatorHeight()">
          <mat-icon aria-hidden="true" [class.home__pull-spin]="manualSync.syncing()">sync</mat-icon>
          <span>{{ manualSync.syncing() ? 'Sincronizando…' : pullDistance() >= pullThreshold ? 'Suelta para sincronizar' : 'Tira para sincronizar' }}</span>
        </div>
      }

      <header class="home__header">
        <div class="home__heading">
          <h1 class="home__title">Inicio</h1>
          <p class="home__summary" aria-live="polite">
            <span>{{ countLabel() }}</span>
            <span aria-hidden="true"> · </span><span>{{ unitsLabel() }}</span>
            <span aria-hidden="true"> · </span><span>{{ boxesLabel() }}</span>
          </p>
        </div>
        <div class="home__header-actions">
          <button type="button" mwButton="secondary" [attr.aria-pressed]="selecting()" (click)="toggleSelecting()">
            <mat-icon aria-hidden="true">{{ selecting() ? 'done' : 'checklist' }}</mat-icon>
            {{ selecting() ? 'Terminar selección' : 'Seleccionar' }}
          </button>
          @if (!phone()) {
            <div class="home__view" role="radiogroup" aria-label="Vista de resultados">
              <button type="button" role="radio" class="home__view-btn" [attr.aria-checked]="viewMode() === 'cards'" (click)="setViewMode('cards')">
                <mat-icon aria-hidden="true">grid_view</mat-icon><span>Tarjetas</span>
              </button>
              <button type="button" role="radio" class="home__view-btn" [attr.aria-checked]="viewMode() === 'list'" (click)="setViewMode('list')">
                <mat-icon aria-hidden="true">table_rows</mat-icon><span>Lista</span>
              </button>
            </div>
          }
        </div>
      </header>

      <div class="home__search">
        <mat-icon aria-hidden="true">search</mat-icon>
        <input
          type="search"
          aria-label="Buscar artículo"
          placeholder="Nombre, descripción, etiqueta, alias o ubicación"
          autocomplete="off"
          [value]="q()"
          (input)="setQuery($any($event.target).value)"
        />
        @if (q()) {
          <button type="button" class="home__search-clear" aria-label="Borrar búsqueda" (click)="setQuery('')"><mat-icon aria-hidden="true">close</mat-icon></button>
        }
      </div>

      <app-home-filters [value]="filters()" (changed)="setFilters($event)">
        @if (phone() && tags().length) {
          <mw-chip [pressed]="!!tag()" (toggled)="tagSheetOpen.set(true)">{{ tag() ? 'Etiqueta: #' + tag() : 'Etiquetas' }}</mw-chip>
        }
      </app-home-filters>

      @if (!phone() && tags().length) {
        <section class="home__tags" aria-label="Etiquetas">
          <span class="home__tags-label">Etiquetas</span>
          <app-tag-cloud [tags]="tags()" [active]="tag()" [compact]="true" (selected)="setTag($event)" />
        </section>
      }

      @if (errorMessage()) {
        <p class="home__error" role="alert">{{ errorMessage() }}</p>
      }
      <div class="home__progress" [class.home__progress--on]="loading()" role="progressbar" aria-label="Cargando artículos" [attr.aria-hidden]="loading() ? null : 'true'"></div>

      <div class="home__layout" [class.home__layout--panel]="!!openItem() && !phone() && wide()">
        <div class="home__results">
          @if (items().length === 0) {
            @if (!loading()) {
              <mw-empty-state icon="search_off" title="No hay artículos para los filtros seleccionados" description="Prueba con otra búsqueda o quita algún filtro.">
                @if (hasFilters()) {
                  <button type="button" mwButton="secondary" (click)="clearFilters()">Quitar filtros</button>
                }
              </mw-empty-state>
            }
          } @else if (phone()) {
            <ul class="home__rows" aria-label="Artículos">
              @for (item of items(); track item.id) {
                <li>
                  <app-item-row
                    [item]="item"
                    [selecting]="selecting()"
                    [isSelected]="selectedIds().has(item.id)"
                    [revealed]="revealedRowId() === item.id"
                    (open)="openItem$(item)"
                    (selectionToggle)="toggleSelected(item.id)"
                    (favoriteToggle)="toggleFavorite(item, true)"
                    (stockAdjust)="adjustStock(item, $event)"
                    (stockSet)="setStock(item, $event.target, $event.expected)"
                    (move)="moveItems([item])"
                    (trash)="trashItems([item])"
                    (longPress)="startSelection(item.id)"
                    (revealChange)="revealedRowId.set($event ? item.id : null)"
                    (photoClick)="preview.onPhotoActivate(item, $event)"
                  />
                </li>
              }
            </ul>
          } @else if (viewMode() === 'list') {
            <app-item-list
              [items]="items()"
              [openable]="true"
              [activeItemId]="openItemId()"
              [showSelection]="selecting()"
              [selectedItemIds]="selectedIds()"
              [reprocessingItemIds]="reprocessingIds()"
              [canReprocess]="isAdministrator()"
              [enablePhotoPreview]="true"
              (open)="openItem$($event)"
              (selectionToggle)="toggleSelected($event)"
              (favoriteToggle)="toggleFavorite($event)"
              (stockAdjust)="adjustStock($event.item, $event.delta)"
              (stockSet)="setStock($event.item, $event.target, $event.expected)"
              (reprocess)="reprocessTags($event)"
              (deleteItem)="trashItems([$event])"
              (avatarMouseEnter)="preview.onPhotoEnter($event.item, $event.event)"
              (avatarMouseLeave)="preview.onPhotoLeave()"
              (avatarClick)="preview.onPhotoActivate($event.item, $event.event)"
            />
          } @else {
            <div class="home__grid">
              @for (item of items(); track item.id) {
                <app-item-card
                  [attr.data-item-id]="item.id"
                  [item]="item"
                  [openable]="true"
                  [active]="openItemId() === item.id"
                  [showSelection]="selecting()"
                  [isSelected]="selectedIds().has(item.id)"
                  [isReprocessing]="reprocessingIds().has(item.id)"
                  [canReprocess]="isAdministrator()"
                  [enablePhotoPreview]="true"
                  (open)="openItem$(item)"
                  (selectionToggle)="toggleSelected(item.id)"
                  (favoriteToggle)="toggleFavorite(item)"
                  (stockAdjust)="adjustStock(item, $event)"
                  (stockSet)="setStock(item, $event.target, $event.expected)"
                  (reprocess)="reprocessTags(item)"
                  (deleteItem)="trashItems([item])"
                  (avatarMouseEnter)="preview.onPhotoEnter(item, $event)"
                  (avatarMouseLeave)="preview.onPhotoLeave()"
                  (avatarClick)="preview.onPhotoActivate(item, $event)"
                />
              }
            </div>
          }
        </div>

        @if (openItem(); as item) {
          @if (!phone()) {
            @if (!wide()) {
              <div class="home__panel-backdrop" (click)="closePanel()"></div>
            }
            <aside class="home__panel" [class.home__panel--drawer]="!wide()" aria-label="Detalle del artículo">
              <app-item-detail-panel
                [item]="item"
                [pathIds]="pathIdsFor(item)"
                [closable]="true"
                [canReprocess]="isAdministrator()"
                [isReprocessing]="reprocessingIds().has(item.id)"
                (closed)="closePanel()"
                (favoriteToggle)="toggleFavorite(item)"
                (stockAdjust)="adjustStock(item, $event)"
                (stockSet)="setStock(item, $event.target, $event.expected)"
                (medicationStockChanged)="reload()"
                (move)="moveItems([item])"
                (trash)="trashItems([item])"
                (reprocess)="reprocessTags(item)"
              />
            </aside>
          }
        }
      </div>

      @if (selecting()) {
        <app-selection-bar
          class="home__selbar"
          [count]="selectedIds().size"
          [busy]="batchBusy()"
          (move)="moveSelection()"
          (favorite)="favoriteSelection($event)"
          (trash)="trashSelection()"
          (cancel)="exitSelection()"
        />
      } @else if (phone()) {
        <button type="button" class="home__fab" aria-label="Añadir" (click)="addSheetOpen.set(true)">
          <mat-icon aria-hidden="true">add</mat-icon>
        </button>
      }

      <mw-bottom-sheet label="Añadir" [open]="addSheetOpen()" (closed)="addSheetOpen.set(false)">
        <div class="home__add">
          @for (action of addActions; track action.label) {
            <a class="home__add-option" [routerLink]="action.route" [queryParams]="action.queryParams ?? null" (click)="addSheetOpen.set(false)">
              <mat-icon aria-hidden="true">{{ action.icon }}</mat-icon>
              <span class="home__add-copy">
                <span class="home__add-label">{{ action.label }}</span>
                <span class="home__add-description">{{ action.description }}</span>
              </span>
            </a>
          }
        </div>
      </mw-bottom-sheet>

      <mw-bottom-sheet label="Etiquetas" [open]="tagSheetOpen()" (closed)="tagSheetOpen.set(false)">
        <app-tag-cloud [tags]="tags()" [active]="tag()" (selected)="setTag($event); tagSheetOpen.set(false)" />
      </mw-bottom-sheet>

      <app-photo-preview [controller]="preview" />
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .home {
        box-sizing: border-box; display: grid; gap: var(--mw-space-4); max-width: 1440px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .home__pull {
        display: flex; align-items: center; justify-content: center; gap: var(--mw-space-2); max-height: 96px; overflow: hidden;
        color: var(--mw-color-accent-strong); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-semibold);
      }
      .home__pull-spin { animation: home-spin 900ms linear infinite; }
      @keyframes home-spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .home__pull-spin { animation: none; } }

      .home__header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--mw-space-3); }
      .home__heading { min-width: 0; }
      .home__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .home__summary { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .home__header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); }
      .home__header-actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .home__view { display: inline-flex; padding: 2px; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); }
      .home__view-btn {
        display: inline-flex; align-items: center; gap: var(--mw-space-1); min-height: 36px; padding: 0 var(--mw-space-3); border: 0;
        border-radius: var(--mw-radius-sm); background: transparent; color: var(--mw-color-muted);
        font: var(--mw-font-weight-medium) var(--mw-font-size-sm) / 1 var(--mw-font-family); cursor: pointer;
      }
      .home__view-btn[aria-checked='true'] { background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }

      .home__search {
        display: flex; align-items: center; gap: var(--mw-space-2); min-width: 0; padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-muted);
      }
      .home__search:focus-within { border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .home__search input {
        flex: 1; min-width: 0; min-height: var(--mw-touch-target); border: 0; outline: none; background: transparent;
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-md) / 1.2 var(--mw-font-family);
      }
      .home__search-clear { display: grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: var(--mw-radius-pill); background: transparent; color: var(--mw-color-muted); cursor: pointer; }

      .home__tags { display: flex; align-items: baseline; gap: var(--mw-space-3); min-width: 0; padding-top: var(--mw-space-3); border-top: 1px solid var(--mw-color-divider); }
      .home__tags-label { flex: none; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.04em; }
      .home__tags app-tag-cloud { flex: 1; }
      .home__error { margin: 0; padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint); color: var(--mw-color-danger-strong); }
      .home__progress { height: 3px; border-radius: var(--mw-radius-pill); background: transparent; }
      .home__progress--on { background: linear-gradient(90deg, var(--mw-color-accent-soft), var(--mw-color-accent), var(--mw-color-accent-soft)); background-size: 200% 100%; animation: home-progress 1.1s linear infinite; }
      @keyframes home-progress { to { background-position: -200% 0; } }
      @media (prefers-reduced-motion: reduce) { .home__progress--on { animation: none; } }

      .home__layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--mw-space-5); align-items: start; }
      .home__layout--panel { grid-template-columns: minmax(0, 1fr) 400px; }
      .home__results { min-width: 0; }
      .home__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--mw-space-4); }
      .home__panel {
        position: sticky; top: calc(var(--mw-topbar-height) + var(--mw-space-4)); box-sizing: border-box; max-height: calc(100dvh - var(--mw-topbar-height) - var(--mw-space-8));
        overflow-y: auto; padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-xl);
        background: var(--mw-color-surface); box-shadow: var(--mw-shadow-md);
      }
      .home__panel--drawer {
        position: fixed; z-index: 35; top: 0; right: 0; bottom: 0; width: min(420px, 100vw); max-height: none;
        border-radius: var(--mw-radius-xl) 0 0 var(--mw-radius-xl); box-shadow: var(--mw-shadow-lg);
      }
      .home__panel-backdrop { position: fixed; inset: 0; z-index: 34; background: var(--mw-color-scrim); }

      .home__rows { display: grid; margin: 0 calc(-1 * var(--mw-space-4)); padding: 0; list-style: none; border-top: 1px solid var(--mw-color-divider); }
      .home__rows li { border-bottom: 1px solid var(--mw-color-divider); }

      .home__selbar { position: sticky; z-index: 20; bottom: var(--mw-space-4); }
      .home__fab {
        position: fixed; z-index: 25; right: max(var(--mw-space-4), env(safe-area-inset-right));
        bottom: calc(var(--mw-tabbar-height) + env(safe-area-inset-bottom) + var(--mw-space-4));
        display: grid; place-items: center; width: 56px; height: 56px; border: 0; border-radius: var(--mw-radius-pill);
        background: var(--mw-color-accent); color: var(--mw-color-on-accent); box-shadow: var(--mw-shadow-lg); cursor: pointer;
      }
      .home__fab .mat-icon { width: 28px; height: 28px; font-size: 28px; }
      .home__add { display: grid; gap: var(--mw-space-2); }
      .home__add-option {
        display: flex; align-items: center; gap: var(--mw-space-3); min-height: 56px; padding: var(--mw-space-2) var(--mw-space-3);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); color: var(--mw-color-ink); text-decoration: none;
      }
      .home__add-option:hover { background: var(--mw-color-surface-hover); }
      .home__add-option .mat-icon { flex: none; color: var(--mw-color-accent); }
      .home__add-copy { display: grid; gap: 2px; min-width: 0; }
      .home__add-label { font-weight: var(--mw-font-weight-semibold); }
      .home__add-description { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .home button:focus-visible, .home a:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }

      @media (max-width: 1023.98px) { .home { padding: var(--mw-space-5) var(--mw-space-5) var(--mw-space-8); } }
      @media (max-width: 599.98px) {
        .home { gap: var(--mw-space-3); padding: var(--mw-space-3) var(--mw-space-4) calc(var(--mw-space-10) + 56px); }
        .home__title { font-size: var(--mw-font-size-xl); }
        .home__header { align-items: center; }
        .home__selbar { bottom: calc(var(--mw-tabbar-height) + env(safe-area-inset-bottom) + var(--mw-space-2)); }
      }
    `,
  ],
})
export class HomeComponent implements OnInit {
  private readonly itemService = inject(ItemService);
  private readonly itemActions = inject(ItemActionsService);
  private readonly medicationBoxActions = inject(MedicationBoxActionsService);
  private readonly settingsService = inject(SettingsService);
  private readonly syncService = inject(SyncService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);
  private readonly boxPicker = inject(BoxPickerService);
  private readonly dialog = inject(MatDialog);
  private readonly state = inject(HomeStateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  readonly manualSync = inject(ManualSyncService);

  readonly selectedWarehouseId = this.warehouseService.getSelectedWarehouseId();
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;
  readonly addActions = ADD_ACTIONS;
  readonly pullThreshold = PULL_TO_SYNC_PX;
  readonly preview = new PhotoPreviewController();

  readonly phone = signal(false);
  readonly wide = signal(true);
  readonly q = this.state.q;
  readonly filters = this.state.filters;
  readonly tag = this.state.tag;
  readonly items = signal<Item[]>([]);
  readonly tags = signal<TagCloudEntry[]>([]);
  readonly boxes = signal<BoxOption[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly viewMode = signal<HomeViewMode>(readStoredViewMode());
  readonly selecting = signal(false);
  readonly selectedIds = signal<ReadonlySet<string>>(new Set());
  readonly batchBusy = signal(false);
  readonly reprocessingIds = signal<ReadonlySet<string>>(new Set());
  readonly openItemId = signal<string | null>(null);
  readonly revealedRowId = signal<string | null>(null);
  readonly pullDistance = signal(0);
  readonly addSheetOpen = signal(false);
  readonly tagSheetOpen = signal(false);

  readonly openItem = computed(() => this.items().find((item) => item.id === this.openItemId()) ?? null);
  readonly hasFilters = computed(() => !!this.q() || !!this.tag() || Object.values(this.filters()).some(Boolean));
  readonly countLabel = computed(() => plural(this.items().length, 'artículo', 'artículos'));
  readonly unitsLabel = computed(() => plural(this.items().reduce((total, item) => total + item.stock, 0), 'unidad', 'unidades'));
  readonly boxesLabel = computed(() => plural(new Set(this.items().map((item) => item.box_id)).size, 'caja', 'cajas'));
  readonly pullIndicatorHeight = computed(() => Math.min(96, this.pullDistance()));

  private readonly panel = viewChild(ItemDetailPanelComponent);
  private readonly loadRequests$ = new Subject<boolean>();
  private loadVersion = 0;
  private panelTrigger: HTMLElement | null = null;

  constructor() {
    const breakpoints = inject(BreakpointObserver);
    breakpoints
      .observe([PHONE_QUERY, WIDE_QUERY])
      .pipe(takeUntilDestroyed())
      .subscribe((result) => {
        this.phone.set(result.breakpoints[PHONE_QUERY] ?? false);
        this.wide.set(result.breakpoints[WIDE_QUERY] ?? false);
      });
  }

  ngOnInit(): void {
    if (!this.selectedWarehouseId) {
      this.router.navigateByUrl('/app');
      return;
    }
    const warehouseId = this.selectedWarehouseId;
    this.state.enter(warehouseId);

    this.loadRequests$
      .pipe(
        switchMap((debounced) => {
          const version = ++this.loadVersion;
          this.loading.set(true);
          return (debounced ? timer(SEARCH_DEBOUNCE_MS) : of(0)).pipe(
            switchMap(() =>
              this.itemService.list(warehouseId, {
                q: this.q(),
                tag: this.tag() ?? undefined,
                favoritesOnly: this.filters().favoritesOnly,
                stockZero: this.filters().stockZero,
                withPhoto: this.filters().withPhoto ? true : undefined,
              }),
            ),
            tap((items) => {
              this.errorMessage.set('');
              this.setItems(items);
              const ids = new Set(items.map((item) => item.id));
              this.selectedIds.update((selected) => new Set([...selected].filter((id) => ids.has(id))));
              this.restoreScroll();
            }),
            catchError(() => {
              this.errorMessage.set('No se pudieron cargar los artículos.');
              return EMPTY;
            }),
            finalize(() => {
              if (version === this.loadVersion) this.loading.set(false);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    // The global search in the top bar lands here as ?q=.
    const initialQuery = this.route.snapshot.queryParamMap.get('q');
    if (initialQuery !== null) this.q.set(initialQuery);
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('q')),
        filter((q): q is string => q !== null && q !== this.q()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((q) => this.setQuery(q));

    this.loadTags();
    this.boxPicker
      .options(warehouseId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (boxes) => this.boxes.set(boxes), error: () => this.boxes.set([]) });
    this.reload();

    this.syncService.synced$
      .pipe(
        filter((id) => id === warehouseId),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.reload());

    // «Deshacer» after sending to the trash, here or from the item detail screen.
    this.itemActions.restored$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.reload();
      this.loadTags();
    });
  }

  reload(): void {
    this.loadRequests$.next(false);
  }

  setQuery(q: string): void {
    this.q.set(q);
    this.loadRequests$.next(true);
  }

  setFilters(filters: HomeQuickFilters): void {
    this.filters.set(filters);
    this.reload();
  }

  setTag(tag: string | null): void {
    this.tag.set(tag);
    this.reload();
  }

  clearFilters(): void {
    this.q.set('');
    this.filters.set(NO_QUICK_FILTERS);
    this.tag.set(null);
    this.reload();
  }

  setViewMode(mode: HomeViewMode): void {
    this.viewMode.set(mode);
    localStorage.setItem(VIEW_MODE_KEY, mode);
  }

  pathIdsFor(item: Item): string[] {
    return this.boxes().find((box) => box.id === item.box_id)?.path_ids ?? [];
  }

  /** Opens the item detail: the side panel on desktop and tablet, the detail screen on phones. */
  openItem$(item: Item): void {
    if (this.phone()) {
      this.state.scrollY = window.scrollY;
      void this.router.navigate(['/app/items', item.id, 'view']);
      return;
    }
    this.panelTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.openItemId.set(item.id);
    afterNextRender(() => this.panel()?.focusHeading(), { injector: this.injector });
  }

  closePanel(): void {
    const closedId = this.openItemId();
    if (!closedId) return;
    this.openItemId.set(null);
    const trigger = this.panelTrigger;
    this.panelTrigger = null;
    afterNextRender(
      () => {
        const target =
          trigger && trigger.isConnected ? trigger : document.querySelector<HTMLElement>(`[data-item-id="${closedId}"] .mw-card__open`);
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  onEscape(): void {
    // The box picker (or any dialog) handles its own Escape; keep the panel open behind it.
    if (this.dialog.openDialogs.length > 0) return;
    if (this.preview.item()) {
      this.preview.close(true);
      return;
    }
    if (this.addSheetOpen() || this.tagSheetOpen()) return;
    this.closePanel();
  }

  onPullEnd(distance: number): void {
    this.pullDistance.set(0);
    if (distance >= PULL_TO_SYNC_PX) void this.manualSync.run();
  }

  // Selection mode

  toggleSelecting(): void {
    if (this.selecting()) this.exitSelection();
    else this.startSelection();
  }

  startSelection(itemId?: string): void {
    this.selecting.set(true);
    this.revealedRowId.set(null);
    if (itemId) this.selectedIds.set(new Set([itemId]));
  }

  exitSelection(): void {
    this.selecting.set(false);
    this.selectedIds.set(new Set());
  }

  toggleSelected(itemId: string): void {
    this.selectedIds.update((selected) => {
      const next = new Set(selected);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  async moveSelection(): Promise<void> {
    const selected = this.items().filter((item) => this.selectedIds().has(item.id));
    if (selected.length === 0) return;
    if (await this.moveItems(selected)) this.selectedIds.set(new Set());
  }

  async favoriteSelection(value: boolean): Promise<void> {
    const warehouseId = this.selectedWarehouseId;
    const ids = [...this.selectedIds()];
    if (!warehouseId || ids.length === 0) return;
    this.batchBusy.set(true);
    const done = await this.itemActions.setFavorites(warehouseId, ids, value);
    this.batchBusy.set(false);
    if (done) {
      this.selectedIds.set(new Set());
      this.reload();
    }
  }

  async trashSelection(): Promise<void> {
    const selected = this.items().filter((item) => this.selectedIds().has(item.id));
    if (selected.length === 0) return;
    this.batchBusy.set(true);
    const done = await this.trashItems(selected);
    this.batchBusy.set(false);
    if (done) this.selectedIds.set(new Set());
  }

  // Item actions

  async toggleFavorite(item: Item, announce = false): Promise<void> {
    if (!this.selectedWarehouseId) return;
    const updated = await this.itemActions.toggleFavorite(this.selectedWarehouseId, item, { announce });
    if (updated) this.upsertItem(updated);
  }

  async adjustStock(item: Item, delta: 1 | -1): Promise<void> {
    if (!this.selectedWarehouseId) return;
    if (item.box_kind === 'medication') {
      if (await this.medicationBoxActions.adjustStock(this.selectedWarehouseId, item, delta)) this.reload();
      return;
    }
    const updated = await this.itemActions.adjustStock(this.selectedWarehouseId, item, delta);
    if (updated) this.upsertItem(updated);
  }

  async setStock(item: Item, target: number, expected: number): Promise<void> {
    if (!this.selectedWarehouseId) return;
    const result = await this.itemActions.setStock(this.selectedWarehouseId, item, target, expected);
    if (result) this.upsertItem(result.item);
  }

  /** Asks for a box and moves the items there. Resolves to true when they moved. */
  async moveItems(items: Item[]): Promise<boolean> {
    const warehouseId = this.selectedWarehouseId;
    if (!warehouseId || items.length === 0) return false;
    const kinds = new Set(items.map((item) => item.box_kind));
    if (kinds.size > 1) {
      this.notificationService.error('Selecciona artículos del mismo tipo para moverlos juntos.');
      return false;
    }
    const boxIds = new Set(items.map((item) => item.box_id));
    const target = await this.boxPicker.pick({
      boxes: this.boxes(),
      title: items.length === 1 ? `Mover ${items[0].name}` : `Mover ${items.length} artículos`,
      currentBoxId: boxIds.size === 1 ? items[0].box_id : null,
      boxKind: items[0].box_kind
    });
    if (!target) return false;
    this.batchBusy.set(true);
    const moved = await this.itemActions.move(warehouseId, items.map((item) => item.id), target);
    this.batchBusy.set(false);
    if (moved) this.reload();
    return moved;
  }

  /** Sends items to the trash with «Deshacer». Resolves to true when they left the list. */
  async trashItems(items: Item[]): Promise<boolean> {
    const warehouseId = this.selectedWarehouseId;
    if (!warehouseId || items.length === 0) return false;
    const done = await this.itemActions.trash(warehouseId, items);
    if (done) {
      const ids = new Set(items.map((item) => item.id));
      this.setItems(this.items().filter((item) => !ids.has(item.id)));
      if (this.openItemId() && ids.has(this.openItemId()!)) this.closePanel();
      this.loadTags();
    }
    return done;
  }

  reprocessTags(item: Item): void {
    const warehouseId = this.selectedWarehouseId;
    if (!warehouseId || this.reprocessingIds().has(item.id)) return;
    this.reprocessingIds.update((ids) => new Set(ids).add(item.id));
    const finish = () => this.reprocessingIds.update((ids) => new Set([...ids].filter((id) => id !== item.id)));
    this.settingsService.reprocessItem(warehouseId, item.id, ['tags']).subscribe({
      next: (res) => {
        finish();
        const current = this.items().find((entry) => entry.id === item.id) ?? item;
        this.upsertItem({ ...current, tags: res.tags });
        this.loadTags();
        this.notificationService.success('Etiquetas reprocesadas.');
      },
      error: () => {
        finish();
        this.notificationService.error('No se pudieron reprocesar las etiquetas del artículo.');
      },
    });
  }

  private loadTags(): void {
    if (!this.selectedWarehouseId) return;
    this.itemService.tagsCloud(this.selectedWarehouseId).subscribe({
      next: (tags) => this.tags.set(tags),
      error: () => this.tags.set([]),
    });
  }

  private setItems(items: Item[]): void {
    this.items.set(items);
    this.preview.refresh(items);
  }

  private upsertItem(updated: Item): void {
    this.setItems(this.items().map((item) => (item.id === updated.id ? updated : item)));
  }

  private restoreScroll(): void {
    const y = this.state.scrollY;
    if (y === null) return;
    this.state.scrollY = null;
    afterNextRender(() => window.scrollTo({ top: y }), { injector: this.injector });
  }
}

function readStoredViewMode(): HomeViewMode {
  const saved = localStorage.getItem(VIEW_MODE_KEY);
  return saved === 'list' ? 'list' : 'cards';
}
