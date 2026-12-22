import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { Item } from '../services/item.service';
import { MwQuantityStepperComponent } from '../ui/quantity-stepper.component';
import { MwDirectQuantityComponent } from '../ui/direct-quantity.component';
import { MwMedicationExpiryBadgeComponent } from '../ui/medication-expiry-badge.component';
import { ItemHighlightNoteComponent } from './item-highlight-note.component';

/** Desktop table of items. Every member gets the full stock stepper. */
@Component({
  selector: 'app-item-list',
  standalone: true,
  imports: [PrivateMediaDirective, RouterLink, MatIconModule, MatMenuModule, MwQuantityStepperComponent, MwDirectQuantityComponent, MwMedicationExpiryBadgeComponent, ItemHighlightNoteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-table-wrap">
      <table class="mw-table" aria-label="Listado de artículos">
        <thead>
          <tr>
            @if (showSelection()) {
              <th class="mw-table__select"><span class="mw-sr-only">Selección</span></th>
            }
            <th>Artículo</th>
            <th>Caja</th>
            <th>Stock</th>
            <th>Etiquetas</th>
            <th class="mw-table__actions"><span class="mw-sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (item of items(); track item.id) {
            <tr [class.mw-table__row--selected]="selectedItemIds().has(item.id)" [class.mw-table__row--active]="activeItemId() === item.id">
              @if (showSelection()) {
                <td class="mw-table__select">
                  <input
                    type="checkbox"
                    [checked]="selectedItemIds().has(item.id)"
                    [attr.aria-label]="'Seleccionar ' + item.name"
                    (change)="selectionToggle.emit(item.id)"
                  />
                </td>
              }
              <td>
                <div class="mw-table__item">
                  @if (item.photo_url && enablePhotoPreview()) {
                    <button
                      type="button"
                      class="mw-table__photo mw-table__photo--button"
                      [attr.aria-label]="'Foto de ' + item.name"
                      (mouseenter)="avatarMouseEnter.emit({ item, event: $event })"
                      (mouseleave)="avatarMouseLeave.emit()"
                      (click)="avatarClick.emit({ item, event: $event })"
                    >
                      <img [privateMedia]="item.photo_url" alt="" loading="lazy" />
                    </button>
                  } @else if (item.photo_url) {
                    <span class="mw-table__photo"><img [privateMedia]="item.photo_url" [alt]="'Foto de ' + item.name" loading="lazy" /></span>
                  } @else {
                    <span class="mw-table__photo mw-table__photo--empty" aria-hidden="true"><mat-icon>image</mat-icon></span>
                  }
                  <div class="mw-table__copy">
                    @if (openable() || showSelection()) {
                      <button
                        type="button"
                        class="mw-table__name mw-table__open"
                        [attr.aria-label]="(showSelection() ? 'Seleccionar ' : 'Abrir ') + item.name"
                        (click)="showSelection() ? selectionToggle.emit(item.id) : open.emit(item)"
                      >{{ item.name }}</button>
                    } @else {
                      <span class="mw-table__name">{{ item.name }}</span>
                    }
                    @if (item.box_kind === 'medication' && item.stock > 0 && item.next_expiry) {
                      <mw-medication-expiry-badge [nextExpiry]="item.next_expiry" />
                    }
                    @if (item.highlight_note) {
                      <mw-item-highlight-note [note]="item.highlight_note" />
                    }
                    @if (item.description) {
                      <span class="mw-table__description" [attr.title]="item.description">{{ item.description }}</span>
                    } @else if (showEmptyDescription()) {
                      <span class="mw-table__description mw-table__description--empty">Sin descripción</span>
                    }
                    @if (whereByItemId()[item.id]; as where) {
                      <span class="mw-table__where">{{ where }}</span>
                    }
                  </div>
                </div>
              </td>
              <td class="mw-table__path" [class.mw-table__path--inbound]="item.box_is_inbound">
                @if (canLinkPath(item)) {
                  @for (segment of item.box_path; track $index; let last = $last) {
                    <a [routerLink]="['/app/boxes', pathIdsFor(item)[$index]]">{{ segment }}</a>
                    @if (!last) {
                      <span aria-hidden="true"> › </span>
                    }
                  }
                } @else {
                  {{ item.box_path.join(' › ') }}
                }
              </td>
              <td>
                @if (item.box_kind === 'normal') {
                  <mw-direct-quantity label="Stock" [value]="item.stock" [itemName]="item.name" [min]="0" (confirmedWithExpected)="stockSet.emit({ item, target: $event.target, expected: $event.expected })" />
                } @else {
                  <mw-quantity-stepper label="Stock" [value]="item.stock" [itemName]="item.name" (changed)="stockAdjust.emit({ item, delta: $event })" />
                }
              </td>
              <td>
                <div class="mw-table__tags">
                  @for (tag of item.tags.slice(0, 2); track tag) {
                    <span class="mw-table__tag">#{{ tag }}</span>
                  }
                  @if (item.tags.length > 2) {
                    <span class="mw-table__tag mw-table__tag--more" [attr.title]="item.tags.slice(2).join(', ')">+{{ item.tags.length - 2 }}</span>
                  }
                </div>
              </td>
              <td class="mw-table__actions">
                <div class="mw-table__action-row">
                  <button
                    type="button"
                    class="mw-table__icon"
                    [class.mw-table__icon--on]="item.is_favorite"
                    [attr.aria-label]="'Favorito ' + item.name"
                    [attr.aria-pressed]="item.is_favorite"
                    [attr.title]="item.is_favorite ? 'Quitar favorito' : 'Marcar favorito'"
                    (click)="favoriteToggle.emit(item)"
                  >
                    <mat-icon aria-hidden="true">{{ item.is_favorite ? 'star' : 'star_border' }}</mat-icon>
                  </button>
                  <button type="button" class="mw-table__icon" [matMenuTriggerFor]="moreMenu" [attr.aria-label]="'Más acciones para ' + item.name">
                    <mat-icon aria-hidden="true">more_vert</mat-icon>
                  </button>
                  <mat-menu #moreMenu="matMenu" xPosition="before">
                    <a mat-menu-item [routerLink]="['/app/items', item.id]"><mat-icon>edit</mat-icon><span>Editar</span></a>
                    @if (canReprocess()) {
                      <button mat-menu-item type="button" [disabled]="reprocessingItemIds().has(item.id)" (click)="reprocess.emit(item)">
                        <mat-icon>{{ reprocessingItemIds().has(item.id) ? 'hourglass_top' : 'auto_awesome' }}</mat-icon>
                        <span>{{ reprocessingItemIds().has(item.id) ? 'Reprocesando etiquetas…' : 'Reprocesar etiquetas' }}</span>
                      </button>
                    }
                    <button mat-menu-item type="button" class="mw-menu-danger" (click)="deleteItem.emit(item)"><mat-icon>delete</mat-icon><span>Papelera</span></button>
                  </mat-menu>
                </div>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-table-wrap { overflow-x: auto; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
      .mw-table-wrap:has(.mq--sheet-open) { overflow: visible; }
      .mw-table tr:has(.mq--sheet-open) { position: relative; z-index: 1302; }
      .mw-table { width: 100%; border-collapse: collapse; font-family: var(--mw-font-family); font-size: var(--mw-font-size-sm); color: var(--mw-color-ink-2); }
      .mw-table th {
        padding: var(--mw-space-2) var(--mw-space-3); text-align: left; border-bottom: 1px solid var(--mw-color-border);
        color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.04em;
      }
      .mw-table td { padding: var(--mw-space-2) var(--mw-space-3); border-bottom: 1px solid var(--mw-color-divider); vertical-align: middle; }
      .mw-table tbody tr:last-child td { border-bottom: 0; }
      @media (hover: hover) { .mw-table tbody tr:hover { background: var(--mw-color-surface-hover); } }
      .mw-table__row--selected, .mw-table__row--active { background: var(--mw-color-accent-tint); }
      .mw-table__select { width: 36px; }
      .mw-table__select input { width: 18px; height: 18px; accent-color: var(--mw-color-accent); }
      .mw-table__item { display: flex; align-items: center; gap: var(--mw-space-3); min-width: 220px; }
      .mw-table__photo {
        flex: none; display: grid; place-items: center; width: 44px; height: 44px; padding: 0; overflow: hidden;
        border: 0; border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); color: var(--mw-color-subtle);
      }
      .mw-table__photo img { min-width: 0; min-height: 0; width: 100%; height: 100%; object-fit: cover; object-position: center center; }
      .mw-table__photo--button { cursor: zoom-in; }
      .mw-table__copy { display: grid; gap: 2px; min-width: 0; }
      .mw-table__name { padding: 0; border: 0; background: none; text-align: left; color: var(--mw-color-ink); font: var(--mw-font-weight-semibold) var(--mw-font-size-sm) / 1.3 var(--mw-font-family); }
      .mw-table__open { cursor: pointer; }
      .mw-table__open:hover { color: var(--mw-color-accent-strong); text-decoration: underline; }
      .mw-table__description { max-width: 280px; overflow: hidden; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); text-overflow: ellipsis; white-space: nowrap; }
      .mw-table__description--empty { color: var(--mw-color-subtle); font-style: italic; }
      .mw-table__where { color: var(--mw-color-ink-2); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-medium); }
      .mw-table__path { color: var(--mw-color-muted); min-width: 140px; }
      .mw-table__path a { color: inherit; }
      .mw-table__path--inbound { color: var(--mw-color-warning); }
      .mw-table__tags { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); }
      .mw-table__tag { padding: 2px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); color: var(--mw-color-ink-2); font-size: var(--mw-font-size-xs); }
      .mw-table__tag--more { color: var(--mw-color-muted); }
      .mw-table__actions { width: 1%; white-space: nowrap; }
      .mw-table__action-row { display: flex; gap: var(--mw-space-1); justify-content: flex-end; }
      .mw-table__icon {
        display: grid; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target); border: 0;
        border-radius: var(--mw-radius-md); background: transparent; color: var(--mw-color-muted); cursor: pointer;
      }
      .mw-table__icon:hover { background: var(--mw-color-surface-hover); color: var(--mw-color-ink); }
      .mw-table__icon--on { color: var(--mw-color-warning); }
      .mw-table button:focus-visible, .mw-table a:focus-visible, .mw-table input:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    `,
  ],
})
export class ItemListComponent {
  readonly items = input<Item[]>([]);
  readonly showSelection = input(false, { transform: booleanAttribute });
  readonly selectedItemIds = input<ReadonlySet<string>>(new Set<string>());
  readonly reprocessingItemIds = input<ReadonlySet<string>>(new Set<string>());
  readonly canReprocess = input(false, { transform: booleanAttribute });
  readonly enablePhotoPreview = input(false, { transform: booleanAttribute });
  readonly showPathLinks = input(false, { transform: booleanAttribute });
  readonly boxPathIdsByItemId = input<Record<string, string[]>>({});
  /** Shows «Sin descripción» when an item has none (box contents). */
  readonly showEmptyDescription = input(false, { transform: booleanAttribute });
  /** Where each item is inside the box being viewed, by item id. */
  readonly whereByItemId = input<Record<string, string>>({});
  readonly openable = input(false, { transform: booleanAttribute });
  readonly activeItemId = input<string | null>(null);

  readonly open = output<Item>();
  readonly selectionToggle = output<string>();
  readonly favoriteToggle = output<Item>();
  readonly stockAdjust = output<{ item: Item; delta: 1 | -1 }>();
  readonly stockSet = output<{ item: Item; target: number; expected: number }>();
  readonly reprocess = output<Item>();
  readonly deleteItem = output<Item>();
  readonly avatarMouseEnter = output<{ item: Item; event: MouseEvent }>();
  readonly avatarMouseLeave = output<void>();
  /** Click, Enter or Space on the photo (it is a native button). */
  readonly avatarClick = output<{ item: Item; event: MouseEvent }>();

  canLinkPath(item: Item): boolean {
    return this.showPathLinks() && this.pathIdsFor(item).length === item.box_path.length;
  }

  pathIdsFor(item: Item): string[] {
    return this.boxPathIdsByItemId()[item.id] ?? [];
  }
}
