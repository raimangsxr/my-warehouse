import { ChangeDetectionStrategy, Component, ElementRef, booleanAttribute, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { Item } from '../services/item.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwQuantityStepperComponent } from '../ui/quantity-stepper.component';
import { ItemRecentActivityComponent } from '../activity/item-recent-activity.component';

/**
 * Item detail: photo, name, description, navigable box path, stock stepper, tags, aliases and
 * location, the item's «Últimos movimientos», with Editar, Mover and Papelera (and «Reprocesar etiquetas» for administrators).
 * Used as the desktop side panel and as the body of the mobile detail screen.
 */
@Component({
  selector: 'app-item-detail-panel',
  standalone: true,
  imports: [PrivateMediaDirective, RouterLink, MatIconModule, MwButtonDirective, MwQuantityStepperComponent, ItemRecentActivityComponent],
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
      </div>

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

      <div class="mw-detail__stock">
        <span class="mw-detail__label">Stock</span>
        <mw-quantity-stepper label="Stock" [value]="item().stock" [itemName]="item().name" (changed)="stockAdjust.emit($event)" />
      </div>

      <dl class="mw-detail__facts">
        @if (item().physical_location) {
          <div>
            <dt>Ubicación física</dt>
            <dd>{{ item().physical_location }}</dd>
          </div>
        }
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
        display: grid; place-items: center; aspect-ratio: 4 / 3; overflow: hidden; border-radius: var(--mw-radius-lg); background: var(--mw-color-surface-muted);
      }
      .mw-detail__photo img { width: 100%; height: 100%; object-fit: contain; }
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
      .mw-detail__label, .mw-detail__facts dt { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.04em; }
      .mw-detail__facts { display: grid; gap: var(--mw-space-3); margin: 0; }
      .mw-detail__facts:empty { display: none; }
      .mw-detail__facts div { display: grid; gap: var(--mw-space-1); }
      .mw-detail__facts dd { margin: 0; overflow-wrap: anywhere; }
      .mw-detail__chips { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); }
      .mw-detail__chip { max-width: 100%; padding: 2px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); font-size: var(--mw-font-size-sm); overflow-wrap: anywhere; }
      .mw-detail__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .mw-detail__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .mw-detail button:focus-visible, .mw-detail a:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    `,
  ],
})
export class ItemDetailPanelComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly item = input.required<Item>();
  /** Box ids from the root to the item's box, when known: they make the path navigable. */
  readonly pathIds = input<string[]>([]);
  readonly closable = input(false, { transform: booleanAttribute });
  readonly canReprocess = input(false, { transform: booleanAttribute });
  readonly isReprocessing = input(false, { transform: booleanAttribute });

  readonly closed = output<void>();
  readonly favoriteToggle = output<void>();
  readonly stockAdjust = output<1 | -1>();
  readonly move = output<void>();
  readonly trash = output<void>();
  readonly reprocess = output<void>();

  readonly headingId = computed(() => `mw-detail-${this.item().id}`);

  /** Moves focus to the item name, so screen readers announce the opened detail. */
  focusHeading(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.mw-detail__name')?.focus();
  }
}
