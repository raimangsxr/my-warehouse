import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatIconModule } from '@angular/material/icon';
import { Observable, concatMap, from, firstValueFrom, map, of, catchError, toArray } from 'rxjs';

import { BoxService, BoxTreeNode } from '../services/box.service';
import { Item, ItemService } from '../services/item.service';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { RelativeTimePipe } from '../ui/relative-time.pipe';

export type TrashTab = 'items' | 'boxes';

interface TrashRow {
  id: string;
  name: string;
  origin: string;
  deletedAt: string;
}

interface RestoreOutcome {
  id: string;
  ok: boolean;
  parentDeleted: boolean;
}

interface PurgeOutcome {
  id: string;
  ok: boolean;
}

/**
 * Papelera: deleted items and boxes in two tabs, each with its origin path and when it was deleted, a
 * search, restore with «Deshacer», and administrator-only permanent item purge with partial results.
 */
@Component({
  selector: 'app-trash',
  standalone: true,
  imports: [MatIconModule, MwButtonDirective, MwEmptyStateComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="trash">
      <header class="trash__header">
        <h1 class="trash__title">Papelera</h1>
        <p class="trash__subtitle">Restaura lo que quieras conservar. Los administradores pueden eliminar artículos definitivamente.</p>
      </header>

      <div class="trash__tabs" role="tablist" aria-label="Tipo de elemento">
        <button type="button" role="tab" id="trash-tab-items" aria-controls="trash-panel" class="trash__tab" [attr.aria-selected]="tab() === 'items'" (click)="setTab('items')">
          Artículos <span class="trash__count">{{ itemRows().length }}</span>
        </button>
        <button type="button" role="tab" id="trash-tab-boxes" aria-controls="trash-panel" class="trash__tab" [attr.aria-selected]="tab() === 'boxes'" (click)="setTab('boxes')">
          Cajas <span class="trash__count">{{ boxRows().length }}</span>
        </button>
      </div>

      <section id="trash-panel" role="tabpanel" class="trash__panel" [attr.aria-labelledby]="tab() === 'items' ? 'trash-tab-items' : 'trash-tab-boxes'">
        @if (errorMessage()) {
          <p class="trash__error" role="alert">{{ errorMessage() }}</p>
        }

        @if (rows().length) {
          <div class="trash__toolbar">
            <label class="trash__search">
              <span class="trash__sr">Buscar en la papelera</span>
              <mat-icon aria-hidden="true">search</mat-icon>
              <input type="search" autocomplete="off" [placeholder]="tab() === 'items' ? 'Buscar artículos borrados' : 'Buscar cajas borradas'" [value]="query()" (input)="query.set($any($event.target).value)" />
            </label>
            <label class="trash__all">
              <input type="checkbox" [checked]="allVisibleSelected()" [disabled]="!visibleRows().length || busy()" (change)="toggleAll($any($event.target).checked)" />
              Seleccionar todo
            </label>
            @if (selected().size) {
              <button type="button" mwButton="primary" size="sm" [loading]="progress()?.action === 'restore'" [disabled]="busy()" (click)="restoreSelected()">
                Restaurar seleccionados ({{ selected().size }})
              </button>
              @if (tab() === 'items' && isAdministrator()) {
                <button type="button" mwButton="danger" size="sm" [loading]="progress()?.action === 'purge'" [disabled]="busy()" (click)="purgeSelected()">
                  Eliminar definitivamente ({{ selected().size }})
                </button>
              }
            }
          </div>
        }

        @if (progress(); as current) {
          <p class="trash__progress" role="status">{{ current.action === 'purge' ? 'Eliminando definitivamente' : 'Restaurando' }} {{ current.done }} de {{ current.total }}…</p>
          <progress class="trash__bar" [value]="current.done" [max]="current.total"></progress>
        }

        @if (visibleRows().length) {
          <ul class="trash__list">
            @for (row of visibleRows(); track row.id) {
              <li class="trash__row" [class.trash__row--selected]="selected().has(row.id)">
                <input type="checkbox" class="trash__check" [checked]="selected().has(row.id)" [disabled]="busy()" [attr.aria-label]="'Seleccionar ' + row.name" (change)="toggle(row.id)" />
                <mat-icon class="trash__icon" aria-hidden="true">{{ tab() === 'items' ? 'inventory' : 'inventory_2' }}</mat-icon>
                <div class="trash__body">
                  <p class="trash__name">{{ row.name }}</p>
                  <p class="trash__meta">
                    @if (row.origin) {
                      <span>{{ tab() === 'items' ? 'En' : 'Dentro de' }} {{ row.origin }}</span> ·
                    }
                    <span>Borrado {{ row.deletedAt | relativeTime }}</span>
                  </p>
                  @if (hints()[row.id]; as hint) {
                    <p class="trash__hint" role="alert">{{ hint }}</p>
                  }
                </div>
                <button type="button" mwButton="secondary" size="sm" [disabled]="busy()" [attr.aria-label]="'Restaurar ' + row.name" (click)="restoreOne(row.id)">Restaurar</button>
                @if (tab() === 'items' && isAdministrator()) {
                  <button type="button" mwButton="danger" size="sm" [disabled]="busy()" [attr.aria-label]="'Eliminar definitivamente ' + row.name" (click)="purgeOne(row.id)">Eliminar definitivamente</button>
                }
              </li>
            }
          </ul>
        } @else if (loaded()) {
          @if (rows().length) {
            <mw-empty-state icon="search_off" title="Nada coincide con la búsqueda" description="Prueba con otro nombre." />
          } @else {
            <mw-empty-state
              icon="delete_outline"
              [title]="tab() === 'items' ? 'No hay artículos en la papelera' : 'No hay cajas en la papelera'"
              description="Los artículos enviados a la papelera se pueden restaurar; los administradores también pueden eliminarlos definitivamente."
            />
          }
        }
      </section>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .trash {
        box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 880px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .trash__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .trash__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
      .trash__tabs { display: flex; gap: var(--mw-space-1); border-bottom: 1px solid var(--mw-color-border); }
      .trash__tab {
        display: inline-flex; align-items: center; gap: var(--mw-space-2); min-height: var(--mw-touch-target); padding: 0 var(--mw-space-4);
        border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--mw-color-muted);
        font: var(--mw-font-weight-medium) var(--mw-font-size-md) / 1 var(--mw-font-family); cursor: pointer;
      }
      .trash__tab[aria-selected='true'] { border-bottom-color: var(--mw-color-accent); color: var(--mw-color-ink); }
      .trash__tab:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: -2px; }
      .trash__count { min-width: 20px; padding: 2px 6px; border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); font-size: var(--mw-font-size-xs); }
      .trash__panel { display: grid; gap: var(--mw-space-3); min-width: 0; }
      .trash__error { margin: 0; color: var(--mw-color-danger); }
      .trash__toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-3); }
      .trash__search {
        display: flex; flex: 1 1 220px; align-items: center; gap: var(--mw-space-2); min-width: 0; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface);
      }
      .trash__search:focus-within { border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .trash__search .mat-icon { flex: none; color: var(--mw-color-muted); }
      .trash__search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--mw-color-ink); font: inherit; font-size: var(--mw-font-size-md); }
      .trash__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
      .trash__all { display: inline-flex; align-items: center; gap: var(--mw-space-2); min-height: var(--mw-touch-target); font-size: var(--mw-font-size-sm); }
      .trash__progress { margin: 0; font-size: var(--mw-font-size-sm); }
      .trash__bar { width: 100%; height: 6px; accent-color: var(--mw-color-accent); }
      .trash__list { display: grid; margin: 0; padding: 0; list-style: none; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
      .trash__row { display: flex; align-items: center; gap: var(--mw-space-3); min-width: 0; padding: var(--mw-space-3) var(--mw-space-4); }
      .trash__row + .trash__row { border-top: 1px solid var(--mw-color-border); }
      .trash__row--selected { background: var(--mw-color-accent-tint); }
      .trash__check { flex: none; width: 20px; height: 20px; accent-color: var(--mw-color-accent); }
      .trash__icon { flex: none; color: var(--mw-color-muted); }
      .trash__body { flex: 1; min-width: 0; }
      .trash__name { margin: 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-medium); overflow-wrap: anywhere; }
      .trash__meta { margin: 2px 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); overflow-wrap: anywhere; }
      .trash__hint { margin: var(--mw-space-1) 0 0; color: var(--mw-color-warning); font-size: var(--mw-font-size-sm); }
      @media (max-width: 599.98px) {
        .trash { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
        .trash__row { flex-wrap: wrap; padding: var(--mw-space-3); }
        .trash__body { flex-basis: calc(100% - 80px); }
        .trash__row > button { margin-left: auto; }
        .trash__row > button + button { margin-left: 0; }
      }
    `,
  ],
})
export class TrashComponent implements OnInit {
  private readonly boxService = inject(BoxService);
  private readonly itemService = inject(ItemService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);

  readonly selectedWarehouseId = this.warehouseService.getSelectedWarehouseId();
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;

  readonly tab = signal<TrashTab>('items');
  readonly query = signal('');
  readonly boxes = signal<BoxTreeNode[]>([]);
  readonly items = signal<Item[]>([]);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly hints = signal<Record<string, string>>({});
  readonly progress = signal<{ done: number; total: number; action: 'restore' | 'purge' } | null>(null);
  readonly loaded = signal(false);
  readonly errorMessage = signal('');

  readonly busy = computed(() => this.progress() !== null);
  private readonly boxById = computed(() => new Map(this.boxes().map((node) => [node.box.id, node])));

  readonly deletedBoxes = computed(() => this.boxes().filter((node) => !!node.box.deleted_at));
  readonly deletedItems = computed(() => this.items().filter((item) => !!item.deleted_at));

  readonly itemRows = computed<TrashRow[]>(() =>
    this.deletedItems()
      .map((item) => ({ id: item.id, name: item.name, origin: this.pathOf(item.box_id) || item.box_path.join(' › '), deletedAt: item.deleted_at as string }))
      .sort(byDeletedDesc),
  );
  readonly boxRows = computed<TrashRow[]>(() =>
    this.deletedBoxes()
      .map((node) => ({ id: node.box.id, name: node.box.name, origin: this.pathOf(node.box.parent_box_id), deletedAt: node.box.deleted_at as string }))
      .sort(byDeletedDesc),
  );
  readonly rows = computed(() => (this.tab() === 'items' ? this.itemRows() : this.boxRows()));
  readonly visibleRows = computed(() => {
    const needle = normalize(this.query());
    return needle ? this.rows().filter((row) => normalize(`${row.name} ${row.origin}`).includes(needle)) : this.rows();
  });
  readonly allVisibleSelected = computed(() => {
    const rows = this.visibleRows();
    return rows.length > 0 && rows.every((row) => this.selected().has(row.id));
  });

  ngOnInit(): void {
    this.reload();
  }

  setTab(tab: TrashTab): void {
    if (this.tab() === tab) return;
    this.tab.set(tab);
    this.query.set('');
    this.selected.set(new Set());
  }

  toggle(id: string): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  toggleAll(checked: boolean): void {
    this.selected.set(checked ? new Set(this.visibleRows().map((row) => row.id)) : new Set());
  }

  restoreItem(itemId: string): void {
    void this.restore('items', [itemId]);
  }

  restoreBox(boxId: string): void {
    void this.restore('boxes', [boxId]);
  }

  restoreOne(id: string): void {
    void this.restore(this.tab(), [id]);
  }

  restoreSelected(): void {
    void this.restore(this.tab(), [...this.selected()]);
  }

  async purgeOne(id: string): Promise<void> {
    if (this.tab() !== 'items' || !this.isAdministrator() || this.busy()) return;
    const item = this.deletedItems().find((candidate) => candidate.id === id);
    if (!item) return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Eliminar definitivamente el artículo?',
      message: 'Esta acción es irreversible. El artículo y su foto local sin referencias compartidas se eliminarán definitivamente.',
      itemName: item.name,
      confirmLabel: 'Eliminar definitivamente',
    });
    if (!confirmed) return;
    await this.purgeItems([id]);
  }

  async purgeSelected(): Promise<void> {
    if (this.tab() !== 'items' || !this.isAdministrator()) return;
    const ids = [...this.selected()].filter((id) => this.deletedItems().some((item) => item.id === id));
    if (!ids.length || this.busy()) return;
    const itemName = ids.length === 1 ? this.deletedItems().find((item) => item.id === ids[0])?.name : `${ids.length} artículos seleccionados`;
    const confirmed = await this.confirmDialog.confirm({
      title: ids.length === 1 ? '¿Eliminar definitivamente el artículo?' : '¿Eliminar definitivamente los artículos?',
      message: 'Esta acción es irreversible y no se puede deshacer.',
      itemName,
      confirmLabel: 'Eliminar definitivamente',
    });
    if (!confirmed) return;
    await this.purgeItems(ids);
  }

  /**
   * Restores the ids one after the other (parents before children for boxes), then announces the
   * result with «Deshacer», which sends the restored ones back to the trash.
   */
  async restore(kind: TrashTab, ids: string[]): Promise<void> {
    const warehouseId = this.selectedWarehouseId;
    if (!warehouseId || !ids.length || this.busy()) return;
    const ordered = kind === 'boxes' ? [...ids].sort((a, b) => (this.boxById().get(a)?.level ?? 0) - (this.boxById().get(b)?.level ?? 0)) : ids;
    this.progress.set({ done: 0, total: ordered.length, action: 'restore' });
    this.hints.set({});

    const outcomes = await firstValueFrom(
      from(ordered).pipe(
        concatMap((id) =>
          this.restoreCall(kind, warehouseId, id).pipe(
            map((): RestoreOutcome => ({ id, ok: true, parentDeleted: false })),
            catchError((error: unknown) => of<RestoreOutcome>({ id, ok: false, parentDeleted: kind === 'boxes' && isParentDeleted(error) })),
            map((outcome) => {
              this.progress.update((current) => current && { ...current, done: current.done + 1 });
              return outcome;
            }),
          ),
        ),
        toArray(),
      ),
    );

    this.progress.set(null);
    const restored = outcomes.filter((outcome) => outcome.ok).map((outcome) => outcome.id);
    const failed = outcomes.filter((outcome) => !outcome.ok);
    this.hints.set(Object.fromEntries(failed.map((outcome) => [outcome.id, this.failureHint(kind, outcome)])));
    this.selected.set(new Set(failed.map((outcome) => outcome.id)));
    this.announce(kind, warehouseId, restored, failed.length);
    this.reload();
  }

  private async purgeItems(ids: string[]): Promise<void> {
    const warehouseId = this.selectedWarehouseId;
    if (!warehouseId || !ids.length || this.busy()) return;
    this.progress.set({ done: 0, total: ids.length, action: 'purge' });
    this.hints.set({});

    const outcomes = await firstValueFrom(
      from(ids).pipe(
        concatMap((id) =>
          this.itemService.purge(warehouseId, id).pipe(
            map((): PurgeOutcome => ({ id, ok: true })),
            catchError(() => of<PurgeOutcome>({ id, ok: false })),
            map((outcome) => {
              this.progress.update((current) => current && { ...current, done: current.done + 1 });
              return outcome;
            }),
          ),
        ),
        toArray(),
      ),
    );

    this.progress.set(null);
    const purged = outcomes.filter((outcome) => outcome.ok).map((outcome) => outcome.id);
    const failed = outcomes.filter((outcome) => !outcome.ok).map((outcome) => outcome.id);
    this.items.update((items) => items.filter((item) => !purged.includes(item.id)));
    this.selected.set(new Set(failed));
    this.hints.set(Object.fromEntries(failed.map((id) => [id, 'No se pudo eliminar definitivamente este artículo. Sigue seleccionado para reintentar.'])));
    this.reload();

    if (!failed.length) {
      this.notificationService.success(purged.length === 1 ? 'Artículo eliminado definitivamente.' : `${purged.length} artículos eliminados definitivamente.`);
    } else if (!purged.length) {
      this.notificationService.error(failed.length === 1 ? 'No se pudo eliminar definitivamente el artículo. Sigue seleccionado para reintentar.' : `No se pudieron eliminar definitivamente ${failed.length} artículos. Siguen seleccionados para reintentar.`);
    } else {
      const purgedText = `${purged.length} ${purged.length === 1 ? 'artículo eliminado' : 'artículos eliminados'} definitivamente.`;
      const failedText = `${failed.length} ${failed.length === 1 ? 'falló' : 'fallaron'} y ${failed.length === 1 ? 'sigue seleccionado' : 'siguen seleccionados'} para reintentar.`;
      this.notificationService.error(`${purgedText} ${failedText}`);
    }
  }

  private announce(kind: TrashTab, warehouseId: string, restored: string[], failures: number): void {
    const failText = failures ? ` ${failures === 1 ? 'Uno no se pudo restaurar' : `${failures} no se pudieron restaurar`}.` : '';
    if (!restored.length) {
      const message = kind === 'boxes' ? 'No se pudo restaurar la caja.' : 'No se pudo restaurar el artículo.';
      this.errorMessage.set(failures > 1 ? `${failures} elementos no se pudieron restaurar.` : message);
      this.notificationService.error(this.errorMessage());
      return;
    }
    this.errorMessage.set('');
    const what = restored.length === 1 ? (kind === 'boxes' ? 'Caja restaurada' : 'Artículo restaurado') : `${restored.length} ${kind === 'boxes' ? 'cajas restauradas' : 'artículos restaurados'}`;
    this.notificationService.undo(`${what}.${failText}`, () => this.undoRestore(kind, warehouseId, restored));
  }

  /** «Deshacer»: sends the restored ids back to the trash through the delete endpoints. */
  private undoRestore(kind: TrashTab, warehouseId: string, ids: string[]): void {
    const ordered = kind === 'boxes' ? [...ids].reverse() : ids;
    from(ordered)
      .pipe(
        concatMap((id) =>
          (kind === 'boxes' ? this.boxService.delete(warehouseId, id) : this.itemService.delete(warehouseId, id)).pipe(
            map(() => true),
            catchError(() => of(false)),
          ),
        ),
        toArray(),
      )
      .subscribe((results) => {
        const failed = results.filter((ok) => !ok).length;
        if (failed) this.notificationService.error(failed === results.length ? 'No se pudo deshacer la restauración.' : `${failed} elementos no volvieron a la papelera.`);
        else this.notificationService.info(ids.length === 1 ? 'Ha vuelto a la papelera.' : `${ids.length} elementos han vuelto a la papelera.`);
        this.reload();
      });
  }

  private failureHint(kind: TrashTab, outcome: RestoreOutcome): string {
    if (kind === 'items') return 'No se pudo restaurar este artículo.';
    if (!outcome.parentDeleted) return 'No se pudo restaurar esta caja.';
    const parentId = this.boxById().get(outcome.id)?.box.parent_box_id;
    const parent = parentId ? this.boxById().get(parentId)?.box.name : null;
    return parent ? `Su caja padre «${parent}» está en la papelera: restáurala primero.` : 'Su caja padre está en la papelera: restáurala primero.';
  }

  private restoreCall(kind: TrashTab, warehouseId: string, id: string): Observable<unknown> {
    return kind === 'boxes' ? this.boxService.restore(warehouseId, id) : this.itemService.restore(warehouseId, id);
  }

  /** «Garaje › Estantería» for a box id, with deleted boxes included. */
  private pathOf(boxId: string | null): string {
    const names: string[] = [];
    const seen = new Set<string>();
    let current = boxId ? this.boxById().get(boxId) : undefined;
    while (current && !seen.has(current.box.id)) {
      seen.add(current.box.id);
      names.unshift(current.box.name);
      current = current.box.parent_box_id ? this.boxById().get(current.box.parent_box_id) : undefined;
    }
    return names.join(' › ');
  }

  private reload(): void {
    if (!this.selectedWarehouseId) {
      this.errorMessage.set('Selecciona un almacén.');
      return;
    }
    let pending = 2;
    const done = () => {
      pending -= 1;
      if (!pending) this.loaded.set(true);
    };
    this.boxService.tree(this.selectedWarehouseId, true).subscribe({
      next: (nodes) => {
        this.boxes.set(nodes);
        done();
      },
      error: () => {
        this.errorMessage.set('No se pudo cargar la papelera de cajas.');
        this.notificationService.error(this.errorMessage());
        done();
      },
    });
    this.itemService.list(this.selectedWarehouseId, { includeDeleted: true }).subscribe({
      next: (items) => {
        this.items.set(items);
        done();
      },
      error: () => {
        this.errorMessage.set('No se pudo cargar la papelera de artículos.');
        this.notificationService.error(this.errorMessage());
        done();
      },
    });
  }
}

function isParentDeleted(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) return false;
  const detail = typeof error.error?.detail === 'string' ? error.error.detail : '';
  return /parent/i.test(detail);
}

function byDeletedDesc(a: TrashRow, b: TrashRow): number {
  return b.deletedAt.localeCompare(a.deletedAt);
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
