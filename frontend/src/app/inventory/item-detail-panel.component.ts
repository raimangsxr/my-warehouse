import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnChanges, SimpleChanges, booleanAttribute, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { Item } from '../services/item.service';
import { MedicationBoxActionsService } from '../services/medication-box-actions.service';
import { isConnectivityFailure } from '../services/offline-error';
import { MedicationBox, MedicationBoxService, MedicationContentLevel } from '../services/medication-box.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { compareMedicationBoxes } from '../ui/medication-expiry';
import { MwDirectQuantityComponent } from '../ui/direct-quantity.component';
import { MwContentLevelToggleComponent } from '../ui/content-level-toggle.component';
import { MwMedicationExpiryBadgeComponent } from '../ui/medication-expiry-badge.component';
import { ItemRecentActivityComponent } from '../activity/item-recent-activity.component';
import { ItemHighlightNoteComponent } from './item-highlight-note.component';

/**
 * Item detail: photo, name, description, navigable box path, stock stepper, tags, aliases and
 * location, the item's «Últimos movimientos», with Editar, Mover and Papelera (and «Reprocesar etiquetas» for administrators).
 * Used as the desktop side panel and as the body of the mobile detail screen.
 */
@Component({
  selector: 'app-item-detail-panel',
  standalone: true,
  imports: [PrivateMediaDirective, RouterLink, MatIconModule, MwButtonDirective, MwDirectQuantityComponent, MwContentLevelToggleComponent, MwMedicationExpiryBadgeComponent, ItemRecentActivityComponent, ItemHighlightNoteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mw-detail" [attr.aria-labelledby]="headingId()">
      @if (closable()) {
        <div class="mw-detail__bar">
          <span class="mw-detail__eyebrow">Artículo</span>
          <button type="button" class="mw-detail__close" aria-label="Cerrar detalle" (click)="closed.emit()">
            <mat-icon aria-hidden="true">close</mat-icon>
          </button>
        </div>
      }

      <div class="mw-detail__photo" [class.mw-detail__photo--empty]="!item().photo_url">
        @if (item().photo_url) {
          <img [privateMedia]="item().photo_url" [alt]="'Foto de ' + item().name" />
        } @else {
          <mat-icon aria-hidden="true">image</mat-icon>
          <span>Sin foto</span>
        }
        @if (item().highlight_note && item().photo_url) {
          <mw-item-highlight-note [note]="item().highlight_note!" variant="overlay" />
        }
      </div>
      @if (item().highlight_note && !item().photo_url) {
        <mw-item-highlight-note [note]="item().highlight_note!" />
      }

      <div class="mw-detail__title-row">
        <h2 class="mw-detail__name" [id]="headingId()" tabindex="-1">{{ item().name }}</h2>
        <button
          type="button"
          class="mw-detail__star"
          [class.mw-detail__star--on]="item().is_favorite"
          [attr.aria-pressed]="item().is_favorite"
          [attr.aria-label]="'Favorito ' + item().name"
          [attr.title]="item().is_favorite ? 'Quitar favorito' : 'Marcar favorito'"
          (click)="favoriteToggle.emit()"
        >
          <mat-icon aria-hidden="true">{{ item().is_favorite ? 'star' : 'star_border' }}</mat-icon>
        </button>
      </div>

      @if (item().box_path.length) {
        <nav class="mw-detail__path" aria-label="Ruta de la caja" [class.mw-detail__path--inbound]="item().box_is_inbound">
          <mat-icon aria-hidden="true">inventory_2</mat-icon>
          <ol>
            @for (segment of item().box_path; track $index; let last = $last) {
              <li>
                @if (pathIds()[$index]; as boxId) {
                  <a [routerLink]="['/app/boxes', boxId]">{{ segment }}</a>
                } @else {
                  <span>{{ segment }}</span>
                }
              </li>
            }
          </ol>
        </nav>
      }

      @if (item().description) {
        <p class="mw-detail__description">{{ item().description }}</p>
      }

      @if (item().box_kind !== 'medication') {
      <div class="mw-detail__stock">
        <span class="mw-detail__label">Stock</span>
        <mw-direct-quantity label="Stock" [value]="item().stock" [itemName]="item().name" [min]="0" (confirmedWithExpected)="stockSet.emit($event)" />
      </div>

      }

      @if (item().box_kind === 'medication') {
        <section class="mw-detail__medication" [attr.aria-labelledby]="'medication-boxes-title-' + item().id">
          <div class="mw-detail__medication-heading">
            <div>
              <h3 [id]="'medication-boxes-title-' + item().id">Cajas físicas</h3>
              <p>{{ medicationBoxes().length }} {{ medicationBoxes().length === 1 ? 'caja' : 'cajas' }}</p>
              <p>Caducidad próxima: <strong>{{ item().next_expiry || '—' }}</strong>
                @if (item().next_expiry && item().stock > 0) { <mw-medication-expiry-badge [nextExpiry]="item().next_expiry" /> }
              </p>
            </div>
            <button type="button" mwButton="primary" size="sm" (click)="addMedicationBox()">Añadir caja</button>
          </div>
          @if (medicationBoxesLoading()) {
            <p role="status">Cargando cajas físicas…</p>
          } @else if (medicationBoxesError()) {
            <p class="mw-detail__medication-error" role="alert">{{ medicationBoxesError() }}</p>
            <button type="button" mwButton="secondary" size="sm" (click)="loadMedicationBoxes()">Reintentar</button>
          } @else if (medicationBoxes().length === 0) {
            <p>Sin cajas físicas disponibles. El artículo sigue en el inventario.</p>
          } @else {
            <ol class="mw-detail__medication-list">
              @for (box of medicationBoxes(); track box.id; let index = $index) {
                <li class="mw-detail__medication-box">
                  <div class="mw-detail__medication-box-title">
                    <strong>Caja {{ index + 1 }}</strong>
                    <span>&nbsp;·&nbsp;{{ expiryLabel(box) }}</span>
                    <mw-medication-expiry-badge [nextExpiry]="expiryLabel(box)" />
                  </div>
                  <div class="mw-detail__content-control">
                    <span>Contenido</span>
                    <mw-content-level-toggle [selected]="box.content_level" #level
                      [busy]="savingMedicationBoxes().has(box.id)"
                      (selectionChange)="changeMedicationBoxContent(box, $event, level)" />
                    @if (savingMedicationBoxes().has(box.id)) { <span role="status">Guardando…</span> }
                    @if (medicationBoxErrors()[box.id]) { <span role="alert" class="mw-detail__medication-error">{{ medicationBoxErrors()[box.id] }}</span> }
                  </div>
                  <button
                    type="button"
                    mwButton="danger"
                    size="sm"
                    [disabled]="savingMedicationBoxes().has(box.id)"
                    [attr.aria-label]="'Retirar Caja ' + (index + 1)"
                    (click)="removeMedicationBox(box, index + 1)"
                  >Retirar</button>
                </li>
              }
            </ol>
          }
        </section>
      }

      <dl class="mw-detail__facts">
        @if (item().tags.length) {
          <div>
            <dt>Etiquetas</dt>
            <dd class="mw-detail__chips">
              @for (tag of item().tags; track tag) {
                <span class="mw-detail__chip">#{{ tag }}</span>
              }
            </dd>
          </div>
        }
        @if (item().aliases.length) {
          <div>
            <dt>Alias</dt>
            <dd class="mw-detail__chips">
              @for (alias of item().aliases; track alias) {
                <span class="mw-detail__chip">{{ alias }}</span>
              }
            </dd>
          </div>
        }
      </dl>

      <app-item-recent-activity [item]="item()" />

      <div class="mw-detail__actions">
        <a mwButton="secondary" [routerLink]="['/app/items', item().id]"><mat-icon aria-hidden="true">edit</mat-icon>Editar</a>
        <button type="button" mwButton="secondary" (click)="move.emit()"><mat-icon aria-hidden="true">drive_file_move</mat-icon>Mover</button>
        <button type="button" mwButton="danger" (click)="trash.emit()"><mat-icon aria-hidden="true">delete</mat-icon>Papelera</button>
        @if (canReprocess()) {
          <button type="button" mwButton="ghost" [loading]="isReprocessing()" [disabled]="isReprocessing()" (click)="reprocess.emit()">
            <mat-icon aria-hidden="true">auto_awesome</mat-icon>Reprocesar etiquetas
          </button>
        }
      </div>
    </section>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      :host:has(.mq--sheet-open) { position: relative; z-index: 1302; }
      .mw-detail { display: grid; gap: var(--mw-space-4); min-width: 0; font-family: var(--mw-font-family); color: var(--mw-color-ink-2); }
      .mw-detail__bar { display: flex; align-items: center; justify-content: space-between; gap: var(--mw-space-2); }
      .mw-detail__eyebrow { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.06em; }
      .mw-detail__close, .mw-detail__star {
        flex: none; display: grid; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target);
        border: 0; border-radius: var(--mw-radius-md); background: transparent; color: var(--mw-color-muted); cursor: pointer;
      }
      .mw-detail__close:hover, .mw-detail__star:hover { background: var(--mw-color-surface-hover); color: var(--mw-color-ink); }
      .mw-detail__star--on, .mw-detail__star--on:hover { color: var(--mw-color-warning); }
      .mw-detail__photo {
        position: relative; display: grid; place-items: center; aspect-ratio: 4 / 3; overflow: hidden; border-radius: var(--mw-radius-lg); background: var(--mw-color-surface-muted);
      }
      .mw-detail__photo img { min-width: 0; min-height: 0; width: 100%; height: 100%; object-fit: contain; object-position: center center; }
      .mw-detail__photo--empty { gap: var(--mw-space-1); align-content: center; color: var(--mw-color-subtle); font-size: var(--mw-font-size-sm); }
      .mw-detail__photo--empty .mat-icon { width: 40px; height: 40px; font-size: 40px; }
      .mw-detail__title-row { display: flex; align-items: flex-start; gap: var(--mw-space-2); }
      .mw-detail__name { flex: 1; min-width: 0; margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-xl); line-height: var(--mw-line-height-tight); overflow-wrap: anywhere; outline: none; }
      .mw-detail__path { display: flex; align-items: flex-start; gap: var(--mw-space-1); color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .mw-detail__path .mat-icon { flex: none; width: 18px; height: 18px; font-size: 18px; }
      .mw-detail__path ol { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); min-width: 0; margin: 0; padding: 0; list-style: none; }
      .mw-detail__path li { overflow-wrap: anywhere; }
      .mw-detail__path li + li::before { content: '›'; margin-right: var(--mw-space-1); }
      .mw-detail__path a { color: var(--mw-color-accent-strong); }
      .mw-detail__path--inbound { color: var(--mw-color-warning); }
      .mw-detail__description { margin: 0; line-height: var(--mw-line-height-normal); overflow-wrap: anywhere; white-space: pre-line; }
      .mw-detail__stock { display: flex; align-items: center; justify-content: space-between; gap: var(--mw-space-3); padding: var(--mw-space-3); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface-muted); }
      .mw-detail__medication { display: grid; gap: var(--mw-space-2); padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); }
      .mw-detail__medication-heading { display: flex; justify-content: space-between; gap: var(--mw-space-2); }
      .mw-detail__medication-heading h3 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
      .mw-detail__medication-heading p, .mw-detail__medication > p { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .mw-detail__medication-error { color: var(--mw-color-danger-strong) !important; }
      .mw-detail__medication-list { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
      .mw-detail__medication-box { display: grid; grid-template-columns: minmax(0, 1fr) minmax(110px, auto) auto; align-items: center; gap: var(--mw-space-2); padding-top: var(--mw-space-2); border-top: 1px solid var(--mw-color-divider); }
      .mw-detail__medication-box-title { display: grid; gap: 2px; min-width: 0; color: var(--mw-color-ink-2); }
      .mw-detail__medication-box-title span { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .mw-detail__content-control { display: grid; gap: 2px; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .mw-detail__content-control select { min-height: var(--mw-touch-target); padding: 0 var(--mw-space-2); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-ink); font: inherit; }
      .mw-detail__label, .mw-detail__facts dt { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.04em; }
      .mw-detail__facts { display: grid; gap: var(--mw-space-3); margin: 0; }
      .mw-detail__facts:empty { display: none; }
      .mw-detail__facts div { display: grid; gap: var(--mw-space-1); }
      .mw-detail__facts dd { margin: 0; overflow-wrap: anywhere; }
      .mw-detail__chips { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); }
      .mw-detail__chip { max-width: 100%; padding: 2px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); font-size: var(--mw-font-size-sm); overflow-wrap: anywhere; }
      .mw-detail__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .mw-detail__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .mw-detail button:focus-visible, .mw-detail a:focus-visible, .mw-detail select:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      @media (max-width: 420px) { .mw-detail__medication-box { grid-template-columns: minmax(0, 1fr) auto; } .mw-detail__content-control { grid-column: 1; } .mw-detail__medication-box > button { grid-column: 2; grid-row: 2; } }
    `,
  ],
})
export class ItemDetailPanelComponent implements OnChanges {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly warehouseService = inject(WarehouseService);
  private readonly medicationBoxService = inject(MedicationBoxService);
  private readonly medicationBoxActions = inject(MedicationBoxActionsService);
  private readonly destroyRef = inject(DestroyRef);
  private medicationBoxLoadVersion = 0;
  readonly item = input.required<Item>();
  /** Box ids from the root to the item's box, when known: they make the path navigable. */
  readonly pathIds = input<string[]>([]);
  readonly closable = input(false, { transform: booleanAttribute });
  readonly canReprocess = input(false, { transform: booleanAttribute });
  readonly isReprocessing = input(false, { transform: booleanAttribute });

  readonly closed = output<void>();
  readonly favoriteToggle = output<void>();
  readonly stockAdjust = output<1 | -1>();
  readonly stockSet = output<{ target: number; expected: number }>();
  readonly move = output<void>();
  readonly trash = output<void>();
  readonly reprocess = output<void>();
  readonly medicationStockChanged = output<void>();
  readonly medicationBoxes = signal<MedicationBox[]>([]);
  readonly medicationBoxesLoading = signal(false);
  readonly medicationBoxesError = signal('');
  readonly savingMedicationBoxes = signal<ReadonlySet<string>>(new Set());
  readonly medicationBoxErrors = signal<Record<string, string>>({});

  readonly headingId = computed(() => `mw-detail-${this.item().id}`);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['item']) this.loadMedicationBoxes();
  }

  async addMedicationBox(): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    if (await this.medicationBoxActions.adjustStock(warehouseId, this.item(), 1)) this.medicationStockChanged.emit();
  }

  async changeMedicationBoxContent(box: MedicationBox, value: string, control?: MwContentLevelToggleComponent): Promise<void> {
    if (value !== 'mucho' && value !== 'poco') return;
    const contentLevel = value as MedicationContentLevel;
    if (box.content_level === contentLevel || this.savingMedicationBoxes().has(box.id)) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    this.medicationBoxErrors.update((errors) => ({ ...errors, [box.id]: '' }));
    this.setMedicationBoxSaving(box.id, true);
    try {
      const saved = await this.medicationBoxActions.updateContent(warehouseId, this.item(), box, contentLevel);
      if (saved) {
        this.medicationBoxes.update((boxes) => boxes.map((candidate) =>
          candidate.id === box.id ? { ...candidate, content_level: contentLevel } : candidate));
      } else {
        control?.writeValue(box.content_level);
        this.medicationBoxErrors.update((errors) => ({ ...errors, [box.id]: this.medicationBoxActions.contentErrors()[box.id] }));
      }
    } finally {
      this.setMedicationBoxSaving(box.id, false);
    }
  }

  async removeMedicationBox(box: MedicationBox, ordinal: number): Promise<void> {
    if (this.savingMedicationBoxes().has(box.id)) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    this.setMedicationBoxSaving(box.id, true);
    try {
      const removed = await this.medicationBoxActions.removeFromDetail(warehouseId, this.item(), box, ordinal);
      if (removed) {
        this.medicationBoxes.update((boxes) => boxes.filter((candidate) => candidate.id !== box.id));
        this.medicationStockChanged.emit();
      }
    } finally {
      this.setMedicationBoxSaving(box.id, false);
    }
  }

  expiryLabel(box: MedicationBox): string {
    return `${String(box.expiry_month).padStart(2, '0')}/${box.expiry_year}`;
  }

  /** Moves focus to the item name, so screen readers announce the opened detail. */
  focusHeading(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.mw-detail__name')?.focus();
  }

  loadMedicationBoxes(): void {
    const version = ++this.medicationBoxLoadVersion;
    const item = this.item();
    this.medicationBoxesError.set('');
    this.medicationBoxErrors.set({});
    if (item.box_kind !== 'medication') {
      this.medicationBoxes.set([]);
      this.medicationBoxesLoading.set(false);
      return;
    }
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) {
      this.medicationBoxes.set([]);
      this.medicationBoxesLoading.set(false);
      return;
    }
    this.medicationBoxes.set([]);
    this.medicationBoxesLoading.set(true);
    this.medicationBoxService.list(warehouseId, item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (boxes) => {
          if (version !== this.medicationBoxLoadVersion) return;
          this.medicationBoxes.set(boxes
            .filter((box) => box.removed_at === null)
            .sort(compareMedicationBoxes));
          this.medicationBoxesLoading.set(false);
        },
        error: (error: unknown) => {
          if (version !== this.medicationBoxLoadVersion) return;
          this.medicationBoxesError.set(isConnectivityFailure(error) ? 'Sin conexión: no se pudieron cargar las cajas físicas.' : 'No se pudieron cargar las cajas físicas.');
          this.medicationBoxesLoading.set(false);
        },
      });
  }

  private setMedicationBoxSaving(boxId: string, saving: boolean): void {
    this.savingMedicationBoxes.update((current) => {
      const next = new Set(current);
      if (saving) next.add(boxId);
      else next.delete(boxId);
      return next;
    });
  }
}
