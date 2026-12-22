import { ChangeDetectionStrategy, Component, ElementRef, booleanAttribute, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { Item } from '../services/item.service';
import { MwQuantityStepperComponent } from '../ui/quantity-stepper.component';
import { MwDirectQuantityComponent } from '../ui/direct-quantity.component';
import { MwMedicationExpiryBadgeComponent } from '../ui/medication-expiry-badge.component';
import { MwSwipeDirective } from '../ui/swipe.directive';
import { ItemHighlightNoteComponent } from './item-highlight-note.component';

/**
 * Inventory card: large photo (hover/tap preview), name, box path, labelled stock stepper,
 * favourite star and a «Más acciones» menu (Editar, Reprocesar etiquetas, Papelera).
 * When `openable`, activating the card (click, Enter or Space on its name) emits `open`.
 */
@Component({
  selector: 'app-item-card',
  standalone: true,
  imports: [PrivateMediaDirective, RouterLink, MatIconModule, MatMenuModule, MwQuantityStepperComponent, MwDirectQuantityComponent, MwMedicationExpiryBadgeComponent, ItemHighlightNoteComponent, MwSwipeDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="mw-card" mwSwipe [class.mw-card--selected]="isSelected()" [class.mw-card--active]="active()">
      <div class="mw-card__media">
        @if (item().photo_url && enablePhotoPreview()) {
          <button
            type="button"
            class="mw-card__photo mw-card__photo--button"
            [attr.aria-label]="'Foto de ' + item().name"
            (mouseenter)="avatarMouseEnter.emit($event)"
            (mouseleave)="avatarMouseLeave.emit()"
            (click)="onAvatarClick($event)"
          >
            <img [privateMedia]="item().photo_url" alt="" loading="lazy" />
          </button>
        } @else if (item().photo_url) {
          <div class="mw-card__photo"><img [privateMedia]="item().photo_url" [alt]="'Foto de ' + item().name" loading="lazy" /></div>
        } @else {
          <div class="mw-card__photo mw-card__photo--empty" aria-hidden="true"><mat-icon>image</mat-icon></div>
        }

        @if (showSelection()) {
          <label class="mw-card__check">
            <input type="checkbox" [checked]="isSelected()" [attr.aria-label]="'Seleccionar ' + item().name" (change)="selectionToggle.emit()" />
          </label>
        }
        @if (item().highlight_note && item().photo_url) {
          <mw-item-highlight-note [note]="item().highlight_note!" variant="overlay" />
        }
        <button
          type="button"
          class="mw-card__star"
          [class.mw-card__star--on]="item().is_favorite"
          [attr.aria-label]="'Favorito ' + item().name"
          [attr.aria-pressed]="item().is_favorite"
          [attr.title]="item().is_favorite ? 'Quitar favorito' : 'Marcar favorito'"
          (click)="favoriteToggle.emit()"
        >
          <mat-icon aria-hidden="true">{{ item().is_favorite ? 'star' : 'star_border' }}</mat-icon>
        </button>
      </div>

      <div class="mw-card__body">
        @if (openable() || showSelection()) {
          <button type="button" class="mw-card__name mw-card__open" [attr.aria-label]="openLabel()" (click)="onOpen()">{{ item().name }}</button>
        } @else {
          <p class="mw-card__name">{{ item().name }}</p>
        }
        @if (item().box_kind === 'medication' && item().stock > 0 && item().next_expiry) {
          <mw-medication-expiry-badge [nextExpiry]="item().next_expiry" />
        }
        @if (item().highlight_note && !item().photo_url) {
          <mw-item-highlight-note [note]="item().highlight_note!" />
        }
        @if (item().description) {
          <p class="mw-card__description">{{ item().description }}</p>
        } @else if (showEmptyDescription()) {
          <p class="mw-card__description mw-card__description--empty">Sin descripción</p>
        }
        @if (where()) {
          <p class="mw-card__where"><mat-icon aria-hidden="true">subdirectory_arrow_right</mat-icon><span>{{ where() }}</span></p>
        }
        <p class="mw-card__path" [class.mw-card__path--inbound]="item().box_is_inbound">
          <mat-icon aria-hidden="true">inventory_2</mat-icon>
          @if (canLinkPath()) {
            <span>
              @for (segment of item().box_path; track $index; let last = $last) {
                <a class="mw-card__path-link" [routerLink]="['/app/boxes', boxPathIds()[$index]]">{{ segment }}</a>
                @if (!last) {
                  <span aria-hidden="true"> › </span>
                }
              }
            </span>
          } @else {
            <span>{{ item().box_path.join(' › ') }}</span>
          }
        </p>
      </div>

      <div class="mw-card__footer">
        <span class="mw-card__stock-label" aria-hidden="true">Stock</span>
        @if (item().box_kind === 'normal') {
          <mw-direct-quantity label="Stock" [value]="item().stock" [itemName]="item().name" [min]="0" (confirmedWithExpected)="stockSet.emit({ item: item(), target: $event.target, expected: $event.expected })" />
        } @else {
          <mw-quantity-stepper label="Stock" [value]="item().stock" [itemName]="item().name" (changed)="stockAdjust.emit($event)" />
        }
        <button type="button" class="mw-card__more" [matMenuTriggerFor]="moreMenu" [attr.aria-label]="'Más acciones para ' + item().name">
          <mat-icon aria-hidden="true">more_vert</mat-icon>
        </button>
        <mat-menu #moreMenu="matMenu" xPosition="before">
          <a mat-menu-item [routerLink]="['/app/items', item().id]"><mat-icon>edit</mat-icon><span>Editar</span></a>
          @if (canReprocess()) {
            <button mat-menu-item type="button" [disabled]="isReprocessing()" (click)="reprocess.emit()">
              <mat-icon>{{ isReprocessing() ? 'hourglass_top' : 'auto_awesome' }}</mat-icon>
              <span>{{ isReprocessing() ? 'Reprocesando etiquetas…' : 'Reprocesar etiquetas' }}</span>
            </button>
          }
          <button mat-menu-item type="button" class="mw-menu-danger" (click)="deleteItem.emit()"><mat-icon>delete</mat-icon><span>Papelera</span></button>
        </mat-menu>
      </div>
    </article>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-card {
        position: relative; display: flex; flex-direction: column; height: 100%; overflow: hidden;
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
        box-shadow: var(--mw-shadow-sm); transition: box-shadow 120ms ease, border-color 120ms ease;
      }
      .mw-card:has(.mq--sheet-open) { z-index: 1302; overflow: visible; }
      @media (hover: hover) { .mw-card:hover { box-shadow: var(--mw-shadow-md); border-color: var(--mw-color-border-strong); } }
      .mw-card--selected, .mw-card--active { border-color: var(--mw-color-accent); box-shadow: 0 0 0 2px var(--mw-color-accent-soft); }
      .mw-card:focus-within { border-color: var(--mw-color-accent); }

      .mw-card__media { position: relative; aspect-ratio: 4 / 3; background: var(--mw-color-surface-muted); }
      .mw-card__photo { position: absolute; inset: 0; display: grid; place-items: center; width: 100%; height: 100%; padding: 0; border: 0; background: transparent; overflow: hidden; }
      .mw-card__photo img { min-width: 0; min-height: 0; width: 100%; height: 100%; object-fit: cover; object-position: center center; }
      .mw-card__photo--button { z-index: 2; cursor: zoom-in; }
      .mw-card__photo--empty { color: var(--mw-color-subtle); }
      .mw-card__photo--empty .mat-icon { width: 40px; height: 40px; font-size: 40px; }
      .mw-card__check {
        position: absolute; z-index: 3; top: var(--mw-space-2); left: var(--mw-space-2); display: grid; place-items: center;
        width: 36px; height: 36px; border-radius: var(--mw-radius-md); background: var(--mw-color-surface); box-shadow: var(--mw-shadow-sm);
      }
      .mw-card__check input { width: 18px; height: 18px; margin: 0; accent-color: var(--mw-color-accent); }
      .mw-card__star {
        position: absolute; z-index: 3; top: var(--mw-space-2); right: var(--mw-space-2); display: grid; place-items: center;
        width: var(--mw-touch-target); height: var(--mw-touch-target); border: 0; border-radius: var(--mw-radius-pill);
        background: var(--mw-color-surface); color: var(--mw-color-muted); box-shadow: var(--mw-shadow-sm); cursor: pointer;
      }
      .mw-card__star--on { color: var(--mw-color-warning); }

      .mw-card__body { display: grid; gap: var(--mw-space-1); padding: var(--mw-space-3) var(--mw-space-3) 0; min-width: 0; }
      .mw-card__name {
        margin: 0; padding: 0; border: 0; background: none; text-align: left; color: var(--mw-color-ink);
        font: var(--mw-font-weight-semibold) var(--mw-font-size-md) / var(--mw-line-height-tight) var(--mw-font-family);
        overflow-wrap: anywhere;
      }
      .mw-card__open { cursor: pointer; }
      .mw-card__open::after { content: ''; position: absolute; inset: 0; z-index: 1; }
      .mw-card__open:focus-visible { outline: none; }
      .mw-card__open:focus-visible::after { border-radius: var(--mw-radius-lg); box-shadow: inset 0 0 0 2px var(--mw-color-focus); }
      .mw-card__description {
        margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm);
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      }
      .mw-card__description--empty { color: var(--mw-color-subtle); font-style: italic; }
      .mw-card__where { display: flex; align-items: flex-start; gap: var(--mw-space-1); margin: 0; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-medium); overflow-wrap: anywhere; }
      .mw-card__where .mat-icon { flex: none; width: 14px; height: 14px; font-size: 14px; }
      .mw-card__path { display: flex; align-items: flex-start; gap: var(--mw-space-1); margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); overflow-wrap: anywhere; }
      .mw-card__path .mat-icon { flex: none; width: 14px; height: 14px; font-size: 14px; }
      .mw-card__path--inbound { color: var(--mw-color-warning); }
      .mw-card__path-link { position: relative; z-index: 2; color: inherit; }

      .mw-card__footer { display: flex; align-items: center; gap: var(--mw-space-2); margin-top: auto; padding: var(--mw-space-3); }
      .mw-card__footer mw-quantity-stepper, .mw-card__footer mw-direct-quantity, .mw-card__more { position: relative; z-index: 2; }
      .mw-card__stock-label { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.04em; }
      .mw-card__more {
        display: grid; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target); margin-left: auto;
        border: 0; border-radius: var(--mw-radius-md); background: transparent; color: var(--mw-color-muted); cursor: pointer;
      }
      .mw-card__more:hover { background: var(--mw-color-surface-hover); color: var(--mw-color-ink); }
      .mw-card button:focus-visible, .mw-card a:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    `,
  ],
})
export class ItemCardComponent {
  readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly item = input.required<Item>();
  readonly showSelection = input(false, { transform: booleanAttribute });
  readonly isSelected = input(false, { transform: booleanAttribute });
  readonly isReprocessing = input(false, { transform: booleanAttribute });
  readonly canReprocess = input(false, { transform: booleanAttribute });
  readonly enablePhotoPreview = input(false, { transform: booleanAttribute });
  readonly showPathLinks = input(false, { transform: booleanAttribute });
  readonly boxPathIds = input<string[]>([]);
  /** Shows «Sin descripción» when the item has none (box contents). */
  readonly showEmptyDescription = input(false, { transform: booleanAttribute });
  /** Where the item is inside the box being viewed: «Directamente aquí» or the sub-box. */
  readonly where = input<string | null>(null);
  /** Whether activating the card opens its detail. */
  readonly openable = input(false, { transform: booleanAttribute });
  /** Highlights the card whose detail is open. */
  readonly active = input(false, { transform: booleanAttribute });

  readonly open = output<void>();
  readonly selectionToggle = output<void>();
  readonly favoriteToggle = output<void>();
  readonly stockAdjust = output<1 | -1>();
  readonly stockSet = output<{ item: Item; target: number; expected: number }>();
  readonly reprocess = output<void>();
  readonly deleteItem = output<void>();
  readonly avatarMouseEnter = output<MouseEvent>();
  readonly avatarMouseLeave = output<void>();
  /** Click, Enter or Space on the photo (it is a native button). */
  readonly avatarClick = output<MouseEvent>();

  readonly canLinkPath = computed(() => this.showPathLinks() && this.boxPathIds().length === this.item().box_path.length);
  readonly openLabel = computed(() => (this.showSelection() ? `Seleccionar ${this.item().name}` : `Abrir ${this.item().name}`));

  /** In selection mode the card toggles its selection instead of opening. */
  onOpen(): void {
    if (this.showSelection()) this.selectionToggle.emit();
    else this.open.emit();
  }

  /** Focuses the control that opens the card, so a closed detail can return focus here. */
  focus(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.mw-card__open')?.focus();
  }

  onAvatarClick(event: MouseEvent): void {
    if (!this.enablePhotoPreview() || !this.item().photo_url) return;
    this.avatarClick.emit(event);
  }
}
