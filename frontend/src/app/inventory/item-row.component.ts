import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, booleanAttribute, computed, effect, inject, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { Item } from '../services/item.service';
import { MwQuantityStepperComponent } from '../ui/quantity-stepper.component';
import { MwDirectQuantityComponent } from '../ui/direct-quantity.component';
import { MwMedicationExpiryBadgeComponent } from '../ui/medication-expiry-badge.component';
import { MwSwipeDirective, prefersReducedMotion } from '../ui/swipe.directive';
import { ItemHighlightNoteComponent } from './item-highlight-note.component';

/** Swiping left past this reveals the actions. */
export const REVEAL_THRESHOLD_PX = 70;
/** Width of the revealed actions (Mover and Papelera). */
export const REVEAL_WIDTH_PX = 152;
/** Swiping right past this toggles the favourite. */
export const FAVORITE_THRESHOLD_PX = 80;

/**
 * Compact mobile row: photo, name, box path and stock stepper. Gestures (each with a button
 * alternative in the item detail or in Home): swipe left reveals Mover and Papelera, swipe right
 * toggles the favourite, a long press starts the selection.
 */
@Component({
  selector: 'app-item-row',
  standalone: true,
  imports: [PrivateMediaDirective, MatIconModule, MwQuantityStepperComponent, MwDirectQuantityComponent, MwMedicationExpiryBadgeComponent, ItemHighlightNoteComponent, MwSwipeDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-row" [class.mw-row--selected]="isSelected()" [class.mw-row--dragging]="dragging()">
      <div class="mw-row__under mw-row__under--favorite" [class.mw-row__under--armed]="offset() >= favoriteThreshold" aria-hidden="true">
        <mat-icon>{{ item().is_favorite ? 'star_border' : 'star' }}</mat-icon>
        <span>{{ item().is_favorite ? 'Quitar favorito' : 'Favorito' }}</span>
      </div>
      <div class="mw-row__actions" [attr.inert]="revealed() ? null : ''" [attr.aria-hidden]="revealed() ? null : 'true'">
        <button type="button" class="mw-row__action" [attr.aria-label]="'Mover ' + item().name" (click)="collapse(); move.emit()">
          <mat-icon aria-hidden="true">drive_file_move</mat-icon><span>Mover</span>
        </button>
        <button type="button" class="mw-row__action mw-row__action--danger" [attr.aria-label]="'Papelera ' + item().name" (click)="collapse(); trash.emit()">
          <mat-icon aria-hidden="true">delete</mat-icon><span>Papelera</span>
        </button>
      </div>

      <div
        class="mw-row__track"
        [mwSwipe]="!selecting()"
        mwSwipeLongPress
        [style.transform]="offset() ? 'translateX(' + offset() + 'px)' : null"
        (swipeMove)="onSwipeMove($event.dx)"
        (swipeEnd)="onSwipeEnd($event.dx)"
        (swipeCancel)="onSwipeCancel()"
        (longPress)="longPress.emit()"
      >
        @if (selecting()) {
          <input class="mw-row__check" type="checkbox" [checked]="isSelected()" [attr.aria-label]="'Seleccionar ' + item().name" (change)="selectionToggle.emit()" />
        }
        @if (item().photo_url) {
          <button type="button" class="mw-row__photo" [attr.aria-label]="'Foto de ' + item().name" (click)="photoClick.emit($event)">
            <img [privateMedia]="item().photo_url" alt="" loading="lazy" />
          </button>
        } @else {
          <span class="mw-row__photo mw-row__photo--empty" aria-hidden="true"><mat-icon>image</mat-icon></span>
        }
        <button type="button" class="mw-row__open" [attr.aria-label]="(selecting() ? 'Seleccionar ' : 'Abrir ') + item().name" (click)="onOpen()">
          <span class="mw-row__name">
            @if (item().is_favorite) {
              <mat-icon class="mw-row__fav" aria-hidden="true">star</mat-icon>
            }
            <span class="mw-row__name-text">{{ item().name }}</span>
          </span>
          @if (item().box_kind === 'medication' && item().stock > 0 && item().next_expiry) {
            <mw-medication-expiry-badge [nextExpiry]="item().next_expiry" />
          }
          @if (item().highlight_note) {
            <mw-item-highlight-note [note]="item().highlight_note!" />
          }
          @if (showDescription()) {
            <span class="mw-row__description" [class.mw-row__description--empty]="!item().description">{{ item().description || 'Sin descripción' }}</span>
          }
          @if (where(); as where) {
            <span class="mw-row__path">{{ where }}</span>
          } @else {
            <span class="mw-row__path" [class.mw-row__path--inbound]="item().box_is_inbound">{{ item().box_path.join(' › ') }}</span>
          }
        </button>
        @if (item().box_kind === 'normal') {
          <mw-direct-quantity label="Stock" [value]="item().stock" [itemName]="item().name" [min]="0" (confirmedWithExpected)="stockSet.emit({ item: item(), target: $event.target, expected: $event.expected })" />
        } @else {
          <mw-quantity-stepper label="Stock" [value]="item().stock" [itemName]="item().name" (changed)="stockAdjust.emit($event)" />
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-row { position: relative; overflow: hidden; background: var(--mw-color-surface); }
      .mw-row:has(.mq--sheet-open) { z-index: 1302; overflow: visible; }
      .mw-row__track {
        position: relative; z-index: 1; display: flex; align-items: center; gap: var(--mw-space-2); min-width: 0;
        padding: var(--mw-space-2) var(--mw-space-3); background: var(--mw-color-surface);
        transition: transform 180ms ease; -webkit-touch-callout: none; user-select: none;
      }
      .mw-row--dragging .mw-row__track { transition: none; }
      .mw-row--selected .mw-row__track { background: var(--mw-color-accent-tint); }
      @media (prefers-reduced-motion: reduce) { .mw-row__track { transition: none; } }

      .mw-row__under {
        position: absolute; inset: 0; display: flex; align-items: center; gap: var(--mw-space-2); padding: 0 var(--mw-space-4);
        background: var(--mw-color-surface-muted); color: var(--mw-color-muted); font: var(--mw-font-weight-semibold) var(--mw-font-size-sm) / 1 var(--mw-font-family);
      }
      .mw-row__under--armed { background: var(--mw-color-warning-tint); color: var(--mw-color-warning); }
      .mw-row__actions { position: absolute; z-index: 0; top: 0; right: 0; bottom: 0; display: flex; width: 152px; }
      .mw-row__actions[inert] { visibility: hidden; }
      .mw-row__action {
        flex: 1; display: grid; place-content: center; justify-items: center; gap: 2px; border: 0;
        background: var(--mw-color-accent); color: var(--mw-color-on-accent); font: var(--mw-font-weight-semibold) var(--mw-font-size-xs) / 1 var(--mw-font-family); cursor: pointer;
      }
      .mw-row__action--danger { background: var(--mw-color-danger); }

      .mw-row__check { flex: none; width: 20px; height: 20px; margin: 0 var(--mw-space-1); accent-color: var(--mw-color-accent); }
      .mw-row__photo {
        flex: none; display: grid; place-items: center; width: 52px; height: 52px; padding: 0; overflow: hidden;
        border: 0; border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); color: var(--mw-color-subtle);
      }
      .mw-row__photo img { min-width: 0; min-height: 0; width: 100%; height: 100%; object-fit: cover; object-position: center center; }
      .mw-row__open {
        flex: 1; display: grid; gap: 2px; min-width: 0; min-height: var(--mw-touch-target); padding: 0; border: 0;
        background: none; text-align: left; font-family: var(--mw-font-family); cursor: pointer;
      }
      .mw-row__name {
        display: flex; align-items: center; gap: 2px; min-width: 0; color: var(--mw-color-ink);
        font-size: var(--mw-font-size-md); font-weight: var(--mw-font-weight-semibold); line-height: var(--mw-line-height-tight);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .mw-row__name-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .mw-row__fav { flex: none; width: 16px; height: 16px; font-size: 16px; color: var(--mw-color-warning); }
      .mw-row__path { min-width: 0; overflow: hidden; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); text-overflow: ellipsis; white-space: nowrap; }
      .mw-row__description { min-width: 0; overflow: hidden; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-xs); text-overflow: ellipsis; white-space: nowrap; }
      .mw-row__description--empty { color: var(--mw-color-subtle); font-style: italic; }
      .mw-row__path--inbound { color: var(--mw-color-warning); }
      .mw-row mw-quantity-stepper { flex: none; }
      .mw-row mw-direct-quantity { flex: none; }
      .mw-row button:focus-visible, .mw-row input:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: -2px; }
      @media (max-width: 359px) {
        .mw-row__photo { width: 44px; height: 44px; }
        .mw-row__track { gap: var(--mw-space-1); padding: var(--mw-space-2); }
      }
    `,
  ],
})
export class ItemRowComponent implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly item = input.required<Item>();
  readonly selecting = input(false, { transform: booleanAttribute });
  readonly isSelected = input(false, { transform: booleanAttribute });
  /** Whether this row shows its Mover and Papelera actions (only one row at a time). */
  readonly revealed = input(false, { transform: booleanAttribute });
  /** Shows the description line, «Sin descripción» when empty (box contents). */
  readonly showDescription = input(false, { transform: booleanAttribute });
  /** Replaces the box path with where the item is inside the box being viewed. */
  readonly where = input<string | null>(null);

  readonly open = output<void>();
  readonly selectionToggle = output<void>();
  readonly favoriteToggle = output<void>();
  readonly stockAdjust = output<1 | -1>();
  readonly stockSet = output<{ item: Item; target: number; expected: number }>();
  readonly move = output<void>();
  readonly trash = output<void>();
  readonly longPress = output<void>();
  readonly revealChange = output<boolean>();
  readonly photoClick = output<MouseEvent>();

  readonly favoriteThreshold = FAVORITE_THRESHOLD_PX;
  readonly dragging = signal(false);
  private readonly dragOffset = signal<number | null>(null);
  readonly offset = computed(() => this.dragOffset() ?? (this.revealed() ? -REVEAL_WIDTH_PX : 0));

  private readonly onDocumentPointerDown = (event: PointerEvent) => {
    if (!this.host.contains(event.target as Node)) this.collapse();
  };

  constructor() {
    effect(() => {
      if (this.revealed()) document.addEventListener('pointerdown', this.onDocumentPointerDown, true);
      else document.removeEventListener('pointerdown', this.onDocumentPointerDown, true);
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('pointerdown', this.onDocumentPointerDown, true);
  }

  onSwipeMove(dx: number): void {
    if (prefersReducedMotion()) return;
    const base = this.revealed() ? -REVEAL_WIDTH_PX : 0;
    this.dragging.set(true);
    this.dragOffset.set(Math.max(-REVEAL_WIDTH_PX - 24, Math.min(FAVORITE_THRESHOLD_PX + 24, base + dx)));
  }

  onSwipeEnd(dx: number): void {
    this.dragging.set(false);
    this.dragOffset.set(null);
    if (this.revealed()) {
      if (dx > REVEAL_THRESHOLD_PX / 2) this.revealChange.emit(false);
      return;
    }
    if (dx <= -REVEAL_THRESHOLD_PX) this.revealChange.emit(true);
    else if (dx >= FAVORITE_THRESHOLD_PX) this.favoriteToggle.emit();
  }

  onSwipeCancel(): void {
    this.dragging.set(false);
    this.dragOffset.set(null);
  }

  onOpen(): void {
    if (this.selecting()) {
      this.selectionToggle.emit();
      return;
    }
    if (this.revealed()) {
      this.collapse();
      return;
    }
    this.open.emit();
  }

  collapse(): void {
    if (this.revealed()) this.revealChange.emit(false);
  }
}
