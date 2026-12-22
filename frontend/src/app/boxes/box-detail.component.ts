import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { EMPTY, Subject, firstValueFrom, of, timer } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';

import { BoxOption, BoxPickerService } from '../inventory/box-picker';
import { ItemCardComponent } from '../inventory/item-card.component';
import { ItemListComponent } from '../inventory/item-list.component';
import { ItemRowComponent } from '../inventory/item-row.component';
import { PhotoPreviewComponent, PhotoPreviewController } from '../inventory/photo-preview';
import { Box, BoxItem, BoxService } from '../services/box.service';
import { BoxLabelPrintService } from '../services/box-label-print.service';
import { ItemActionsService } from '../services/item-actions.service';
import { MedicationBoxActionsService } from '../services/medication-box-actions.service';
import { ItemService } from '../services/item.service';
import { BoxTransferProgress, BoxTransferService } from '../services/box-transfer.service';
import { BoxTransferDialogService } from './box-transfer-dialog';
import { NotificationService } from '../services/notification.service';
import { isConnectivityFailure } from '../services/offline-error';
import { SettingsService } from '../services/settings.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { BoxParentDialogService } from './box-parent-dialog';
import { BoxForest, EMPTY_FOREST } from './box-tree';

type DetailViewMode = 'cards' | 'list';
export const BOX_VIEW_MODE_KEY = 'box_detail_view_mode';
const PHONE_QUERY = '(max-width: 599.98px)';
const SEARCH_DEBOUNCE_MS = 300;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function readViewMode(): DetailViewMode {
  const saved = localStorage.getItem(BOX_VIEW_MODE_KEY);
  return saved === 'list' ? 'list' : 'cards';
}

/** Where an item is relative to the box being viewed: «Directamente aquí» or the sub-box path. */
export function whereInBox(item: Pick<BoxItem, 'box_id' | 'box_path' | 'box_path_ids'>, boxId: string): string {
  if (item.box_id === boxId) return 'Directamente aquí';
  const index = item.box_path_ids.indexOf(boxId);
  const below = index >= 0 ? item.box_path.slice(index + 1) : item.box_path.slice(-1);
  return below.join(' › ') || 'Directamente aquí';
}

/**
 * Detail of one box inside the explorer: breadcrumbs, labelled actions (Añadir artículo, Nuevo lote
 * en esta caja, Imprimir etiqueta QR, Generar informe for Administrators, Mover, Renombrar, Papelera),
 * sub-box tiles and the items of the whole subtree with their description and where they are, with a
 * recursive search.
 */
@Component({
  selector: 'app-box-detail',
  standalone: true,
  imports: [
    RouterLink,
    MatIconModule,
    MwButtonDirective,
    MwEmptyStateComponent,
    ItemCardComponent,
    ItemListComponent,
    ItemRowComponent,
    PhotoPreviewComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:keydown.escape)': 'onEscape()' },
  template: `
    @if (box(); as box) {
      <article class="bd" aria-labelledby="box-title">
        <nav class="bd__crumbs" aria-label="Ruta">
          <a routerLink="/app/boxes">Todas las cajas</a>
          @for (crumb of crumbs(); track crumb.id) {
            <span aria-hidden="true">›</span>
            <a [routerLink]="['/app/boxes', crumb.id]">{{ crumb.name }}</a>
          }
          <span aria-hidden="true">›</span>
          <span aria-current="page" class="bd__crumb-current">{{ box.name }}</span>
        </nav>

        <header class="bd__header">
          <span class="bd__icon" aria-hidden="true"><mat-icon>inventory_2</mat-icon></span>
          <div class="bd__heading">
            @if (renaming()) {
              <form class="bd__rename" (submit)="$event.preventDefault(); saveRename()">
                <label class="bd__rename-field">
                  <span class="mw-sr-only">Nuevo nombre</span>
                  <input
                    #renameInput
                    class="bd__rename-input"
                    aria-label="Nuevo nombre"
                    maxlength="120"
                    [value]="renameValue()"
                    (input)="renameValue.set($any($event.target).value)"
                    (keydown.escape)="$event.stopPropagation(); cancelRename()"
                  />
                </label>
                <button type="submit" mwButton="primary" size="sm" [disabled]="!renameValue().trim()" [loading]="busy()">Guardar</button>
                <button type="button" mwButton="ghost" size="sm" (click)="cancelRename()">Cancelar</button>
              </form>
            } @else {
              <h1 id="box-title" class="bd__title">{{ box.name }}</h1>
            }
            <p class="bd__meta">
              <span>Código: <strong>{{ box.short_code }}</strong></span>
              @if (box.physical_location) {
                <span>Ubicación: <strong>{{ box.physical_location }}</strong></span>
              }
              <span>{{ summary() }}</span>
              @if (box.is_inbound) {
                <span class="bd__inbound">Caja de entrada</span>
              }
              <span class="bd__kind" [class.bd__kind--medication]="box.kind === 'medication'">
                {{ box.kind === 'medication' ? 'Caja de medicamentos' : 'Caja normal' }}
              </span>
            </p>
            @if (box.description) {
              <p class="bd__description">{{ box.description }}</p>
            }
            <p class="bd__token">Token QR: {{ box.qr_token }}</p>
          </div>
        </header>

        @if (transferForBox(); as transfer) {
          @if (isActiveTransfer(transfer)) {
            <section class="bd__transfer" role="status" aria-live="polite">
              <mat-icon aria-hidden="true">sync</mat-icon>
              <div class="bd__transfer-copy">
                <strong>{{ transfer.status === 'committing' ? 'Finalizando traslado' : 'Trasladándose a otro almacén · ' + transferPercent(transfer) + '%' }}</strong>
                <span>La caja está en solo lectura hasta que termine el traslado.</span>
                <progress [value]="transferPercent(transfer)" max="100" aria-label="Progreso del traslado"></progress>
              </div>
            </section>
          } @else if (transfer.status === 'failed' && isOriginTransfer(transfer)) {
            <section class="bd__transfer bd__transfer--failed" aria-labelledby="transfer-failed-title">
              <mat-icon aria-hidden="true">error_outline</mat-icon>
              <div class="bd__transfer-copy">
                <strong id="transfer-failed-title">El traslado no se completó</strong>
                <span>{{ transfer.error_message || 'La caja permanece en este almacén.' }}</span>
                @if (isAdministrator()) {
                  <div class="bd__transfer-actions">
                    <button type="button" mwButton="primary" [disabled]="busy()" (click)="retryTransfer(transfer)">Reintentar</button>
                    <button type="button" mwButton="secondary" [disabled]="busy()" (click)="discardTransfer(transfer)">Descartar</button>
                  </div>
                }
              </div>
            </section>
          }
        }

        @if (!transferActive()) {
        <div class="bd__actions" role="group" aria-label="Acciones de la caja">
          <a mwButton="primary" [routerLink]="['/app/items/new']" [queryParams]="{ boxId: box.id }">
            <mat-icon aria-hidden="true">add</mat-icon>Añadir artículo
          </a>
          @if (isAdministrator() && box.kind === 'normal') {
            <a mwButton="secondary" [routerLink]="['/app/reorganization/divide', box.id]">
              <mat-icon aria-hidden="true">call_split</mat-icon>Dividir caja
            </a>
          }
          @if (box.kind !== 'medication') {
            <a mwButton="secondary" [routerLink]="['/app/batches']" [queryParams]="{ boxId: box.id, lockBox: 1 }">
              <mat-icon aria-hidden="true">collections</mat-icon>Nuevo lote en esta caja
            </a>
          }
          <button type="button" mwButton="secondary" (click)="printLabel(box)">
            <mat-icon aria-hidden="true">qr_code_2</mat-icon>Imprimir etiqueta QR
          </button>
          @if (isAdministrator()) {
            @if (transferDestinations().length && !box.is_inbound) {
              <button type="button" mwButton="secondary" [disabled]="busy()" (click)="startTransfer(box)">
                <mat-icon aria-hidden="true">move_to_inbox</mat-icon>Mover a otro almacén
              </button>
            }
            <a mwButton="secondary" [routerLink]="['/app/reports']" [queryParams]="{ boxId: box.id, returnTo: '/app/boxes/' + box.id }">
              <mat-icon aria-hidden="true">summarize</mat-icon>Generar informe
            </a>
          }
          <button type="button" mwButton="secondary" [disabled]="box.is_inbound || busy()" (click)="moveBox(box)">
            <mat-icon aria-hidden="true">drive_file_move</mat-icon>Mover
          </button>
          <button #renameButton type="button" mwButton="secondary" [disabled]="busy()" (click)="startRename(box)">
            <mat-icon aria-hidden="true">edit</mat-icon>Renombrar
          </button>
          <button
            type="button"
            mwButton="danger"
            [disabled]="box.is_inbound || busy()"
            [attr.title]="box.is_inbound ? 'La caja de entrada no se puede enviar a la papelera' : null"
            (click)="trashBox(box)"
          >
            <mat-icon aria-hidden="true">delete</mat-icon>Papelera
          </button>
        </div>
        }

        @if (children().length) {
          <section class="bd__section" aria-labelledby="box-children-title">
            <h2 id="box-children-title" class="bd__section-title">Subcajas</h2>
            <ul class="bd__tiles">
              @for (child of children(); track child.box.id) {
                <li>
                  @if (transferActive()) {
                    <span class="bd__tile bd__tile--disabled" aria-disabled="true">
                      <mat-icon aria-hidden="true">inventory_2</mat-icon>
                      <span class="bd__tile-copy">
                        <span class="bd__tile-name">{{ child.box.name }}</span>
                        <span class="bd__tile-meta">En traslado</span>
                      </span>
                    </span>
                  } @else {
                  <a class="bd__tile" [routerLink]="['/app/boxes', child.box.id]">
                    <mat-icon aria-hidden="true">inventory_2</mat-icon>
                    <span class="bd__tile-copy">
                      <span class="bd__tile-name">{{ child.box.name }}</span>
                      <span class="bd__tile-meta">{{ itemsLabel(child.total_items_recursive) }} · {{ child.box.short_code }}</span>
                    </span>
                    <mat-icon class="bd__tile-chevron" aria-hidden="true">chevron_right</mat-icon>
                  </a>
                  }
                </li>
              }
            </ul>
          </section>
        }

        <section class="bd__section" aria-labelledby="box-items-title">
          <div class="bd__items-head">
            <div>
              <h2 id="box-items-title" class="bd__section-title">Artículos aquí y en subcajas</h2>
              <p class="bd__count" aria-live="polite">{{ items().length }} resultados</p>
            </div>
            @if (!phone()) {
              <div class="bd__view" role="radiogroup" aria-label="Vista de resultados">
                <button type="button" role="radio" class="bd__view-btn" [attr.aria-checked]="viewMode() === 'cards'" (click)="setViewMode('cards')">
                  <mat-icon aria-hidden="true">grid_view</mat-icon><span>Tarjetas</span>
                </button>
                <button type="button" role="radio" class="bd__view-btn" [attr.aria-checked]="viewMode() === 'list'" (click)="setViewMode('list')">
                  <mat-icon aria-hidden="true">table_rows</mat-icon><span>Lista</span>
                </button>
              </div>
            }
          </div>

          <div class="bd__search">
            <mat-icon aria-hidden="true">search</mat-icon>
            <input
              type="search"
              aria-label="Buscar dentro de esta caja"
              placeholder="Buscar dentro de esta caja"
              autocomplete="off"
              [value]="q()"
              (input)="setQuery($any($event.target).value)"
            />
            @if (q()) {
              <button type="button" class="bd__search-clear" aria-label="Limpiar búsqueda" (click)="setQuery('', true)"><mat-icon aria-hidden="true">close</mat-icon></button>
            }
          </div>

          @if (transferActive()) {
            <ul class="bd__readonly-items" aria-label="Artículos en traslado">
              @for (item of items(); track item.id) {
                <li><strong>{{ item.name }}</strong><span>{{ whereOf(item) }} · Stock: {{ item.stock }}</span></li>
              }
            </ul>
          } @else if (items().length === 0) {
            @if (itemsLoaded()) {
              <mw-empty-state
                icon="inventory_2"
                [title]="q() ? 'Ningún artículo coincide con la búsqueda' : 'No hay artículos para mostrar en esta caja.'"
                [description]="q() ? 'Prueba con otras palabras.' : 'Añade uno o crea un lote de fotos en esta caja.'"
              />
            }
          } @else if (phone()) {
            <ul class="bd__rows" aria-label="Artículos de la caja">
              @for (item of items(); track item.id) {
                <li>
                  <app-item-row
                    [item]="item"
                    [showDescription]="true"
                    [where]="whereOf(item)"
                    [revealed]="revealedRowId() === item.id"
                    (open)="openItem(item)"
                    (favoriteToggle)="toggleFavorite(item)"
                    (stockAdjust)="adjustStock(item, $event)"
                    (stockSet)="setStock(item, $event.target, $event.expected)"
                    (move)="moveItem(item)"
                    (trash)="trashItem(item)"
                    (revealChange)="revealedRowId.set($event ? item.id : null)"
                    (photoClick)="preview.onPhotoActivate(item, $event)"
                  />
                </li>
              }
            </ul>
          } @else if (viewMode() === 'list') {
            <app-item-list
              [items]="items()"
              [showEmptyDescription]="true"
              [whereByItemId]="whereByItemId()"
              [reprocessingItemIds]="reprocessingIds()"
              [canReprocess]="isAdministrator()"
              [enablePhotoPreview]="true"
              [showPathLinks]="true"
              [boxPathIdsByItemId]="pathIdsByItemId()"
              (favoriteToggle)="toggleFavorite($event)"
              (stockAdjust)="adjustStock($event.item, $event.delta)"
              (stockSet)="setStock($event.item, $event.target, $event.expected)"
              (reprocess)="reprocessTags($event)"
              (deleteItem)="trashItem($event)"
              (avatarMouseEnter)="preview.onPhotoEnter($event.item, $event.event)"
              (avatarMouseLeave)="preview.onPhotoLeave()"
              (avatarClick)="preview.onPhotoActivate($event.item, $event.event)"
            />
          } @else {
            <div class="bd__grid">
              @for (item of items(); track item.id) {
                <app-item-card
                  [item]="item"
                  [showEmptyDescription]="true"
                  [where]="whereOf(item)"
                  [isReprocessing]="reprocessingIds().has(item.id)"
                  [canReprocess]="isAdministrator()"
                  [enablePhotoPreview]="true"
                  [showPathLinks]="true"
                  [boxPathIds]="item.box_path_ids"
                  (favoriteToggle)="toggleFavorite(item)"
                  (stockAdjust)="adjustStock(item, $event)"
                  (stockSet)="setStock(item, $event.target, $event.expected)"
                  (reprocess)="reprocessTags(item)"
                  (deleteItem)="trashItem(item)"
                  (avatarMouseEnter)="preview.onPhotoEnter(item, $event)"
                  (avatarMouseLeave)="preview.onPhotoLeave()"
                  (avatarClick)="preview.onPhotoActivate(item, $event)"
                />
              }
            </div>
          }
        </section>

        <app-photo-preview [controller]="preview" />
      </article>
    } @else {
      <div class="bd__loading" role="status" aria-label="Cargando caja"></div>
    }
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .bd { display: grid; gap: var(--mw-space-5); min-width: 0; color: var(--mw-color-ink-2); }
      .bd__crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-1); font-size: var(--mw-font-size-sm); color: var(--mw-color-subtle); }
      .bd__crumbs a { color: var(--mw-color-accent-strong); text-decoration: none; border-radius: var(--mw-radius-sm); }
      .bd__crumbs a:hover { text-decoration: underline; }
      .bd__crumbs a:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .bd__crumb-current { color: var(--mw-color-ink-2); font-weight: var(--mw-font-weight-medium); overflow-wrap: anywhere; }
      .bd__header { display: flex; align-items: flex-start; gap: var(--mw-space-3); min-width: 0; }
      .bd__icon {
        display: grid; flex: none; place-items: center; width: 48px; height: 48px; border-radius: var(--mw-radius-lg);
        background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong);
      }
      .bd__heading { display: grid; gap: var(--mw-space-1); min-width: 0; flex: 1; }
      .bd__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); overflow-wrap: anywhere; }
      .bd__rename { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); }
      .bd__rename-field { flex: 1 1 220px; min-width: 0; }
      .bd__rename-input {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-accent);
        border-radius: var(--mw-radius-md); color: var(--mw-color-ink); font: var(--mw-font-weight-semibold) var(--mw-font-size-xl) / 1.2 var(--mw-font-family);
        box-shadow: 0 0 0 3px var(--mw-color-accent-soft); outline: none;
      }
      .bd__meta { display: flex; flex-wrap: wrap; gap: var(--mw-space-1) var(--mw-space-4); margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bd__meta strong { color: var(--mw-color-ink-2); font-weight: var(--mw-font-weight-semibold); }
      .bd__inbound {
        padding: 0 var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-warning-tint);
        color: var(--mw-color-warning); font-weight: var(--mw-font-weight-semibold);
      }
      .bd__kind {
        padding: 0 var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted);
        color: var(--mw-color-muted); font-weight: var(--mw-font-weight-medium);
      }
      .bd__kind--medication { background: var(--mw-color-info-tint); color: var(--mw-color-info); }
      .bd__description { margin: 0; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-md); overflow-wrap: anywhere; }
      .bd__token { margin: 0; color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); overflow-wrap: anywhere; }
      .bd__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .bd__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .bd__transfer { display: flex; align-items: flex-start; gap: var(--mw-space-3); padding: var(--mw-space-4); border: 1px solid var(--mw-color-accent); border-radius: var(--mw-radius-lg); background: var(--mw-color-accent-tint); }
      .bd__transfer > .mat-icon { flex: none; color: var(--mw-color-accent-strong); }
      .bd__transfer--failed { border-color: var(--mw-color-danger); background: var(--mw-color-danger-tint); }
      .bd__transfer--failed > .mat-icon { color: var(--mw-color-danger); }
      .bd__transfer-copy { display: grid; gap: var(--mw-space-2); min-width: 0; flex: 1; overflow-wrap: anywhere; }
      .bd__transfer-copy strong { color: var(--mw-color-ink); }
      .bd__transfer-copy span { color: var(--mw-color-muted); line-height: 1.45; }
      .bd__transfer-copy progress { width: 100%; accent-color: var(--mw-color-accent); }
      .bd__transfer-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }

      .bd__section { display: grid; gap: var(--mw-space-3); min-width: 0; }
      .bd__section-title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
      .bd__tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
      .bd__tile {
        display: flex; align-items: center; gap: var(--mw-space-3); min-height: 56px; padding: var(--mw-space-2) var(--mw-space-3);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); background: var(--mw-color-surface);
        color: inherit; text-decoration: none;
      }
      .bd__tile:hover { border-color: var(--mw-color-accent); background: var(--mw-color-accent-tint); }
      .bd__tile:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .bd__tile > .mat-icon:first-child { color: var(--mw-color-accent-strong); }
      .bd__tile-copy { display: grid; flex: 1; min-width: 0; }
      .bd__tile-name { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-medium); overflow-wrap: anywhere; }
      .bd__tile-meta { color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); }
      .bd__tile-chevron { color: var(--mw-color-subtle); }
      .bd__tile--disabled { color: var(--mw-color-muted); background: var(--mw-color-surface-muted); }
      .bd__readonly-items { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
      .bd__readonly-items li { display: grid; gap: var(--mw-space-1); min-width: 0; padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); overflow-wrap: anywhere; }
      .bd__readonly-items strong { color: var(--mw-color-ink); }
      .bd__readonly-items span { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }

      .bd__items-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--mw-space-3); }
      .bd__count { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bd__view { display: inline-flex; padding: 2px; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); }
      .bd__view-btn {
        display: inline-flex; align-items: center; gap: var(--mw-space-1); min-height: 36px; padding: 0 var(--mw-space-3); border: 0;
        border-radius: var(--mw-radius-sm); background: transparent; color: var(--mw-color-muted);
        font: var(--mw-font-weight-medium) var(--mw-font-size-sm) / 1 var(--mw-font-family); cursor: pointer;
      }
      .bd__view-btn .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .bd__view-btn[aria-checked='true'] { background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }
      .bd__search {
        display: flex; align-items: center; gap: var(--mw-space-2); min-width: 0; padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-muted);
      }
      .bd__search:focus-within { border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .bd__search input {
        flex: 1; min-width: 0; min-height: var(--mw-touch-target); border: 0; outline: none; background: transparent;
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-md) / 1.2 var(--mw-font-family);
      }
      .bd__search-clear { display: grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: var(--mw-radius-pill); background: transparent; color: var(--mw-color-muted); cursor: pointer; }
      .bd__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--mw-space-3); }
      .bd__rows { display: grid; margin: 0 calc(var(--mw-space-4) * -1); padding: 0; list-style: none; border-top: 1px solid var(--mw-color-divider); }
      .bd__rows li { border-bottom: 1px solid var(--mw-color-divider); }
      .bd__loading { min-height: 200px; border-radius: var(--mw-radius-lg); background: var(--mw-color-surface-muted); }

      @media (max-width: 599.98px) {
        .bd { gap: var(--mw-space-4); }
        .bd__icon { display: none; }
        .bd__title { font-size: var(--mw-font-size-xl); }
        .bd__actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .bd__actions > :first-child { grid-column: 1 / -1; }
        .bd__actions .mw-btn { justify-content: center; min-width: 0; padding-inline: var(--mw-space-2); white-space: normal; text-align: center; }
        .bd__tiles { grid-template-columns: minmax(0, 1fr); }
        .bd__transfer-actions { display: grid; grid-template-columns: minmax(0, 1fr); }
        .bd__transfer-actions .mw-btn { justify-content: center; }
      }
    `,
  ],
})
export class BoxDetailComponent {
  private readonly boxService = inject(BoxService);
  private readonly itemService = inject(ItemService);
  private readonly transferService = inject(BoxTransferService);
  private readonly transferDialog = inject(BoxTransferDialogService);
  private readonly settingsService = inject(SettingsService);
  private readonly labelPrint = inject(BoxLabelPrintService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly itemActions = inject(ItemActionsService);
  private readonly medicationBoxActions = inject(MedicationBoxActionsService);
  private readonly boxPicker = inject(BoxPickerService);
  private readonly parentDialog = inject(BoxParentDialogService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly boxId = input.required<string>();
  readonly forest = input<BoxForest>(EMPTY_FOREST);
  readonly transferStatuses = input<BoxTransferProgress[]>([]);
  /** The tree changed (rename, move, trash or item moves): the explorer reloads it. */
  readonly treeChanged = output<void>();

  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;
  readonly box = signal<Box | null>(null);
  readonly items = signal<BoxItem[]>([]);
  readonly itemsLoaded = signal(false);
  readonly q = signal('');
  readonly viewMode = signal<DetailViewMode>(readViewMode());
  readonly phone = signal(false);
  readonly busy = signal(false);
  readonly renaming = signal(false);
  readonly renameValue = signal('');
  readonly reprocessingIds = signal<ReadonlySet<string>>(new Set());
  readonly revealedRowId = signal<string | null>(null);
  readonly preview = new PhotoPreviewController();
  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');
  private readonly renameButton = viewChild<ElementRef<HTMLButtonElement>>('renameButton');

  private readonly itemLoads = new Subject<{ debounced: boolean }>();

  readonly node = computed(() => this.forest().byId.get(this.boxId()) ?? null);
  readonly children = computed(() => this.node()?.children ?? []);
  readonly transferForBox = computed(() => {
    const pathIds = this.node()?.path_ids ?? [this.boxId()];
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    return this.transferStatuses().find((transfer) =>
      transfer.origin_warehouse_id === warehouseId &&
      pathIds.includes(transfer.root_box_id) &&
      ['queued', 'preparing', 'committing', 'failed'].includes(transfer.status),
    ) ?? null;
  });
  readonly transferActive = computed(() => {
    const transfer = this.transferForBox();
    return !!transfer && this.isActiveTransfer(transfer);
  });
  readonly transferDestinations = computed(() => {
    const selectedId = this.warehouseService.getSelectedWarehouseId();
    return this.warehouseService.warehouses().filter((warehouse) =>
      warehouse.id !== selectedId && warehouse.role === 'administrator',
    );
  });
  /** Ancestors of the box, from the tree; empty until it loads. */
  readonly crumbs = computed(() => {
    const node = this.node();
    if (!node) return [];
    return node.path_ids.slice(0, -1).map((id, index) => ({ id, name: node.path_names[index] }));
  });
  readonly summary = computed(() => {
    const node = this.node();
    const subBoxes = node ? node.children.length : 0;
    return `${plural(subBoxes, 'subcaja', 'subcajas')} · ${plural(node?.total_items_recursive ?? this.items().length, 'artículo', 'artículos')}`;
  });
  readonly whereByItemId = computed(() => {
    const boxId = this.boxId();
    return Object.fromEntries(this.items().map((item) => [item.id, whereInBox(item, boxId)]));
  });
  readonly pathIdsByItemId = computed(() => Object.fromEntries(this.items().map((item) => [item.id, item.box_path_ids])));

  constructor() {
    inject(BreakpointObserver)
      .observe(PHONE_QUERY)
      .pipe(takeUntilDestroyed())
      .subscribe((result) => this.phone.set(result.matches));

    this.itemLoads
      .pipe(
        switchMap(({ debounced }) =>
          (debounced ? timer(SEARCH_DEBOUNCE_MS) : of(0)).pipe(
            switchMap(() => {
              const warehouseId = this.warehouseService.getSelectedWarehouseId();
              const box = this.box();
              if (!warehouseId || !box) return EMPTY;
              return this.boxService.listRecursiveItems(warehouseId, box.id, this.q().trim()).pipe(
                tap((items) => {
                  this.items.set(items);
                  this.itemsLoaded.set(true);
                }),
                catchError(() => {
                  this.notificationService.error('No se pudieron cargar los artículos de la caja.');
                  return EMPTY;
                }),
              );
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    // A new box id (tree, breadcrumbs, sub-box tiles, path links) loads that box in place.
    effect(() => {
      const boxId = this.boxId();
      untracked(() => this.loadBox(boxId));
    });

    this.itemActions.restored$.pipe(takeUntilDestroyed()).subscribe(() => this.reloadItems());
  }

  itemsLabel(count: number): string {
    return plural(count, 'artículo', 'artículos');
  }

  whereOf(item: BoxItem): string {
    return this.whereByItemId()[item.id] ?? whereInBox(item, this.boxId());
  }

  onEscape(): void {
    if (this.dialog.openDialogs.length > 0) return;
    if (this.preview.item()) this.preview.close(true);
  }

  setViewMode(mode: DetailViewMode): void {
    this.viewMode.set(mode);
    localStorage.setItem(BOX_VIEW_MODE_KEY, mode);
  }

  setQuery(value: string, immediate = false): void {
    this.q.set(value);
    this.itemLoads.next({ debounced: !immediate });
  }

  reloadItems(): void {
    this.itemLoads.next({ debounced: false });
  }

  printLabel(box: Box): void {
    this.labelPrint.printLabel(box);
  }

  isActiveTransfer(transfer: BoxTransferProgress): boolean {
    return ['queued', 'preparing', 'committing'].includes(transfer.status);
  }

  isOriginTransfer(transfer: BoxTransferProgress): boolean {
    return transfer.origin_warehouse_id === this.warehouseService.getSelectedWarehouseId();
  }

  transferPercent(transfer: BoxTransferProgress): number {
    const total = transfer.total_boxes + transfer.total_items + transfer.total_photos;
    const prepared = transfer.prepared_boxes + transfer.prepared_items + transfer.prepared_photos;
    return total ? Math.min(100, Math.round((prepared / total) * 100)) : 0;
  }

  async startTransfer(box: Box): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    const destinations = this.transferDestinations();
    if (!warehouseId || !this.isAdministrator() || !destinations.length || box.is_inbound || this.transferActive()) return;
    const accepted = await this.transferDialog.open({
      warehouseId,
      boxId: box.id,
      boxName: box.name,
      destinations,
    });
    if (!accepted) return;
    this.notificationService.info('Traslado iniciado. Puedes volver a esta caja para consultar el progreso.');
    this.treeChanged.emit();
  }

  async retryTransfer(transfer: BoxTransferProgress): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId || !this.isAdministrator() || this.busy()) return;
    const destinations = this.transferDestinations();
    const accepted = await this.transferDialog.open({
      warehouseId,
      boxId: transfer.root_box_id,
      boxName: transfer.root_box_name,
      destinations,
      destinationWarehouseId: destinations.some((warehouse) => warehouse.id === transfer.destination_warehouse_id)
        ? transfer.destination_warehouse_id
        : null,
    });
    if (accepted) this.notificationService.info('Nuevo traslado en marcha.');
  }

  async discardTransfer(transfer: BoxTransferProgress): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId || !this.isAdministrator() || this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.transferService.discard(warehouseId, transfer.id));
      this.notificationService.success('Traslado fallido descartado. La caja sigue en este almacén.');
      this.treeChanged.emit();
    } catch {
      this.notificationService.error('No se pudo descartar el traslado.');
    } finally {
      this.busy.set(false);
    }
  }

  startRename(box: Box): void {
    this.renameValue.set(box.name);
    this.renaming.set(true);
    setTimeout(() => {
      const input = this.renameInput()?.nativeElement;
      input?.focus();
      input?.select();
    });
  }

  cancelRename(): void {
    this.endRename();
  }

  /** Leaves the inline form and gives focus back to «Renombrar». */
  private endRename(): void {
    this.renaming.set(false);
    setTimeout(() => this.renameButton()?.nativeElement.focus());
  }

  saveRename(): void {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    const box = this.box();
    const name = this.renameValue().trim();
    if (!warehouseId || !box || !name || this.busy()) return;
    if (name === box.name) {
      this.endRename();
      return;
    }
    this.busy.set(true);
    this.boxService.update(warehouseId, box.id, { name }).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.box.set(updated);
        this.endRename();
        this.notificationService.success('Caja renombrada correctamente.');
        this.treeChanged.emit();
      },
      error: () => {
        this.busy.set(false);
        this.notificationService.error('No se pudo actualizar la caja.');
      },
    });
  }

  async moveBox(box: Box): Promise<void> {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId || box.is_inbound) return;
    const result = await this.parentDialog.open({ forest: this.forest(), mode: 'move', boxId: box.id, parentId: box.parent_box_id, boxName: box.name });
    if (!result) return;
    this.busy.set(true);
    this.boxService.move(warehouseId, box.id, result.parentId).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.box.set(updated);
        this.notificationService.success('Caja movida correctamente.');
        this.treeChanged.emit();
        this.reloadItems();
      },
      error: () => {
        this.busy.set(false);
        this.notificationService.error('No se pudo mover la caja. Verifica que no se cree un ciclo.');
      },
    });
  }

  /** Sends the box to the trash; with content it confirms first and trashes it all. */
  async trashBox(box: Box): Promise<void> {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId || box.is_inbound || this.busy()) return;
    const node = this.node();
    const knownContent = !!node && (node.children.length > 0 || node.total_items_recursive > 0);
    if (knownContent) {
      await this.confirmForcedTrash(warehouseId, box);
      return;
    }
    this.busy.set(true);
    this.boxService.delete(warehouseId, box.id, false).subscribe({
      next: () => {
        this.busy.set(false);
        this.notificationService.success('Caja enviada a papelera.');
        this.leaveTrashedBox(box);
      },
      error: async (error: unknown) => {
        this.busy.set(false);
        // The API answers 400 (or 409) when the box still has content; anything else is a plain failure.
        const status = (error as { status?: number } | null)?.status;
        if (isConnectivityFailure(error) || (status !== 400 && status !== 409)) {
          this.notificationService.error('No se pudo enviar la caja a papelera.');
          return;
        }
        await this.confirmForcedTrash(warehouseId, box);
      },
    });
  }

  async toggleFavorite(item: BoxItem): Promise<void> {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    const updated = await this.itemActions.toggleFavorite(warehouseId, item);
    if (updated) this.upsertItem(updated);
  }

  async adjustStock(item: BoxItem, delta: 1 | -1): Promise<void> {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    if (item.box_kind === 'medication') {
      if (await this.medicationBoxActions.adjustStock(warehouseId, item, delta)) this.reloadItems();
      return;
    }
    const updated = await this.itemActions.adjustStock(warehouseId, item, delta);
    if (updated) this.upsertItem(updated);
  }

  async setStock(item: BoxItem, target: number, expected: number): Promise<void> {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    const result = await this.itemActions.setStock(warehouseId, item, target, expected);
    if (result) this.upsertItem(result.item);
  }

  async moveItem(item: BoxItem): Promise<void> {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    const boxes: BoxOption[] = this.forest().nodes.map((node) => ({
      id: node.box.id,
      kind: node.box.kind,
      level: node.level,
      path_label: node.path_label,
      path_ids: node.path_ids
    }));
    const target = await this.boxPicker.pick({
      boxes,
      title: `Mover ${item.name}`,
      currentBoxId: item.box_id,
      boxKind: item.box_kind
    });
    if (!target) return;
    if (await this.itemActions.move(warehouseId, [item.id], target)) {
      this.reloadItems();
      this.treeChanged.emit();
    }
  }

  async trashItem(item: BoxItem): Promise<void> {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Enviar el artículo a la papelera?',
      message: 'Podrás restaurarlo desde la papelera.',
      itemName: item.name,
      confirmLabel: 'Enviar a la papelera',
    });
    if (!confirmed) return;
    this.itemService.delete(warehouseId, item.id).subscribe({
      next: () => {
        this.items.update((items) => items.filter((current) => current.id !== item.id));
        this.notificationService.success('Artículo enviado a papelera.');
        this.treeChanged.emit();
      },
      error: () => this.notificationService.error('No se pudo borrar el artículo.'),
    });
  }

  reprocessTags(item: BoxItem): void {
    if (this.transferActive()) return;
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId || this.reprocessingIds().has(item.id)) return;
    this.reprocessingIds.update((ids) => new Set(ids).add(item.id));
    const done = () => this.reprocessingIds.update((ids) => new Set([...ids].filter((id) => id !== item.id)));
    this.settingsService.reprocessItem(warehouseId, item.id, ['tags']).subscribe({
      next: (res) => {
        done();
        this.upsertItem({ id: item.id, tags: res.tags });
        this.notificationService.success('Etiquetas reprocesadas.');
      },
      error: () => {
        done();
        this.notificationService.error('No se pudieron reprocesar los tags del artículo.');
      },
    });
  }

  openItem(item: BoxItem): void {
    void this.router.navigate(['/app/items', item.id, 'view']);
  }

  private loadBox(boxId: string): void {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) {
      void this.router.navigateByUrl('/app/boxes');
      return;
    }
    this.renaming.set(false);
    this.revealedRowId.set(null);
    this.preview.close(true);
    if (this.box()?.id !== boxId) {
      this.box.set(null);
      this.items.set([]);
      this.itemsLoaded.set(false);
      this.q.set('');
    }
    this.boxService
      .get(warehouseId, boxId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (box) => {
          if (box.id !== this.boxId()) return;
          this.box.set(box);
          this.reloadItems();
        },
        error: () => {
          if (boxId !== this.boxId()) return;
          this.notificationService.error('No se pudo cargar la caja.');
          void this.router.navigateByUrl('/app/boxes');
        },
      });
  }

  private async confirmForcedTrash(warehouseId: string, box: Box): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Enviar la caja y su contenido a la papelera?',
      message: 'La caja tiene contenido. Se enviarán a la papelera la caja, sus subcajas y sus artículos.',
      itemName: box.name,
      confirmLabel: 'Enviar a la papelera',
    });
    if (!confirmed) return;
    this.busy.set(true);
    this.boxService.delete(warehouseId, box.id, true).subscribe({
      next: () => {
        this.busy.set(false);
        this.notificationService.success('Caja y contenido enviados a papelera.');
        this.leaveTrashedBox(box);
      },
      error: () => {
        this.busy.set(false);
        this.notificationService.error('No se pudo enviar la caja a papelera.');
      },
    });
  }

  /** After trashing the box, go up to its parent (or the overview) and refresh the tree. */
  private leaveTrashedBox(box: Box): void {
    this.treeChanged.emit();
    void this.router.navigate(box.parent_box_id ? ['/app/boxes', box.parent_box_id] : ['/app/boxes']);
  }

  private upsertItem(updated: Partial<BoxItem> & { id: string }): void {
    this.items.update((items) => items.map((current) => (current.id === updated.id ? { ...current, ...updated } : current)));
  }
}
