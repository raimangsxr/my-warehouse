import { JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { Box, BoxService } from '../services/box.service';
import { Item, ItemService } from '../services/item.service';
import { NotificationService } from '../services/notification.service';
import { SyncConflict, SyncService } from '../services/sync.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { RelativeTimePipe } from '../ui/relative-time.pipe';

export interface ConflictChange {
  label: string;
  client: string;
  server: string | null;
}

export interface ConflictView {
  conflict: SyncConflict;
  kind: string;
  name: string;
  deleted: boolean;
  changes: ConflictChange[];
}

const ITEM_FIELDS: ReadonlyArray<[string, string]> = [
  ['name', 'Nombre'],
  ['description', 'Descripción'],
  ['box_id', 'Caja'],
  ['physical_location', 'Ubicación física'],
  ['tags', 'Etiquetas'],
  ['aliases', 'Alias'],
  ['photo_url', 'Foto'],
];

const BOX_FIELDS: ReadonlyArray<[string, string]> = [
  ['name', 'Nombre'],
  ['description', 'Descripción'],
  ['physical_location', 'Ubicación física'],
  ['new_parent_box_id', 'Caja contenedora'],
];

/**
 * Conflictos: each open sync conflict named by its item or box, with what this device wanted to change
 * next to the value now on the server, «Mantener servidor» / «Mantener cliente», and the raw command
 * under «Detalles técnicos».
 */
@Component({
  selector: 'app-conflicts',
  standalone: true,
  imports: [JsonPipe, MatIconModule, MwButtonDirective, MwEmptyStateComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cf">
      <header class="cf__header">
        <div>
          <h1 class="cf__title">Conflictos</h1>
          <p class="cf__subtitle">Cambios hechos sin conexión que chocan con lo que ya estaba guardado.</p>
        </div>
        <button type="button" mwButton="secondary" [loading]="loading()" [disabled]="loading()" (click)="reload()">
          <mat-icon aria-hidden="true">refresh</mat-icon>Actualizar
        </button>
      </header>

      @if (errorMessage()) {
        <p class="cf__error" role="alert">{{ errorMessage() }}</p>
      }

      @if (views().length) {
        <ul class="cf__list">
          @for (view of views(); track view.conflict.id) {
            <li class="cf__card">
              <div class="cf__head">
                <mat-icon class="cf__icon" aria-hidden="true">{{ view.conflict.entity_type === 'box' ? 'inventory_2' : 'inventory' }}</mat-icon>
                <div class="cf__who">
                  <h2 class="cf__name">{{ view.name }}</h2>
                  <p class="cf__meta">{{ view.kind }}{{ view.deleted ? ' · en la papelera' : '' }} · {{ view.conflict.created_at | relativeTime }}</p>
                </div>
              </div>

              @if (view.changes.length) {
                <table class="cf__diff">
                  <caption class="mw-sr-only">Cambio de este dispositivo frente al servidor</caption>
                  <thead>
                    <tr><th scope="col">Dato</th><th scope="col">Este dispositivo</th><th scope="col">Servidor</th></tr>
                  </thead>
                  <tbody>
                    @for (change of view.changes; track change.label) {
                      <tr>
                        <th scope="row">{{ change.label }}</th>
                        <td class="cf__client">{{ change.client }}</td>
                        <td>{{ change.server ?? '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              } @else {
                <p class="cf__plain">Este dispositivo quería borrar o restaurar este elemento, pero había cambiado en el servidor.</p>
              }

              @if (view.conflict.reason === 'transferred' || view.conflict.reason === 'transfer_in_progress') {
                <p class="cf__transfer-reason" role="status">
                  {{ view.conflict.reason === 'transferred'
                    ? 'El elemento se trasladó a otro almacén. Puedes descartar este cambio offline; no se aplicará en el origen.'
                    : 'El cambio coincide con un traslado en curso. El servidor no lo aplicará mientras se resuelve el traslado.' }}
                </p>
              }

              <div class="cf__actions">
                <button type="button" mwButton="secondary" [disabled]="loading()" (click)="resolve(view.conflict, 'keep_server')">
                  {{ view.conflict.reason === 'transferred' ? 'Descartar' : 'Mantener servidor' }}
                </button>
                @if (view.conflict.reason !== 'transferred') {
                  <button type="button" mwButton="primary" [disabled]="loading()" (click)="resolve(view.conflict, 'keep_client')">Mantener cliente</button>
                }
              </div>

              <details class="cf__details">
                <summary>Detalles técnicos</summary>
                <dl class="cf__tech">
                  <div><dt>Comando</dt><dd>{{ view.conflict.command_id }}</dd></div>
                  <div><dt>Versión base</dt><dd>{{ view.conflict.base_version ?? 'n/d' }}</dd></div>
                  <div><dt>Versión del servidor</dt><dd>{{ view.conflict.server_version ?? 'n/d' }}</dd></div>
                  <div><dt>Elemento</dt><dd>{{ view.conflict.entity_type }} · {{ view.conflict.entity_id }}</dd></div>
                </dl>
                <pre class="cf__json">{{ view.conflict.client_payload | json }}</pre>
              </details>
            </li>
          }
        </ul>
      } @else if (loaded() && !errorMessage()) {
        <mw-empty-state icon="task_alt" title="No hay conflictos abiertos" description="Los cambios sin conexión se han aplicado sin problemas." />
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .cf {
        box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 880px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .cf__header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--mw-space-3); }
      .cf__header .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .cf__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .cf__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
      .cf__error { margin: 0; color: var(--mw-color-danger); }
      .cf__list { display: grid; gap: var(--mw-space-3); margin: 0; padding: 0; list-style: none; }
      .cf__card { display: grid; gap: var(--mw-space-3); min-width: 0; padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-left: 3px solid var(--mw-color-warning); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
      .cf__head { display: flex; align-items: flex-start; gap: var(--mw-space-3); }
      .cf__icon { flex: none; color: var(--mw-color-warning); }
      .cf__who { min-width: 0; }
      .cf__name { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); overflow-wrap: anywhere; }
      .cf__meta { margin: 2px 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .cf__diff { width: 100%; border-collapse: collapse; font-size: var(--mw-font-size-sm); table-layout: fixed; }
      .cf__diff th, .cf__diff td { padding: var(--mw-space-2); border-bottom: 1px solid var(--mw-color-border); text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      .cf__diff thead th { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); }
      .cf__diff tbody th { width: 28%; font-weight: var(--mw-font-weight-medium); }
      .cf__client { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-medium); }
      .cf__plain { margin: 0; }
      .cf__transfer-reason { margin: 0; padding: var(--mw-space-3); border-left: 3px solid var(--mw-color-warning); border-radius: var(--mw-radius-md); background: var(--mw-color-warning-tint); color: var(--mw-color-ink); overflow-wrap: anywhere; }
      .cf__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .cf__details summary { cursor: pointer; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .cf__details summary:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .cf__tech { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--mw-space-2); margin: var(--mw-space-2) 0; font-size: var(--mw-font-size-sm); }
      .cf__tech dt { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .cf__tech dd { margin: 0; overflow-wrap: anywhere; font-family: var(--mw-font-mono, monospace); }
      .cf__json { max-width: 100%; margin: 0; padding: var(--mw-space-3); overflow: auto; border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); font-size: var(--mw-font-size-xs); }
      @media (max-width: 599.98px) {
        .cf { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
        .cf__card { padding: var(--mw-space-3); }
        .cf__actions > button { flex: 1 1 100%; }
      }
    `,
  ],
})
export class ConflictsComponent implements OnInit {
  private readonly syncService = inject(SyncService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);
  private readonly itemService = inject(ItemService);
  private readonly boxService = inject(BoxService);

  readonly selectedWarehouseId = this.warehouseService.getSelectedWarehouseId();

  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly errorMessage = signal('');
  readonly conflictList = signal<SyncConflict[]>([]);
  readonly items = signal<ReadonlyMap<string, Item>>(new Map());
  readonly boxes = signal<ReadonlyMap<string, Box>>(new Map());

  readonly views = computed(() => this.conflictList().map((conflict) => this.describe(conflict)));

  /** Lookups are cached per entity id for the life of the screen; deleted entities are included. */
  private boxTree?: Promise<void>;
  private deletedItems?: Promise<Item[]>;
  private readonly itemLookups = new Map<string, Promise<void>>();

  get conflicts(): SyncConflict[] {
    return this.conflictList();
  }

  ngOnInit(): void {
    void this.reload();
  }

  async reload(): Promise<void> {
    if (!this.selectedWarehouseId) {
      this.errorMessage.set('Selecciona un almacén.');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    // A reload reads the names again: renamed or restored elements and earlier failures refresh.
    this.boxTree = undefined;
    this.deletedItems = undefined;
    this.itemLookups.clear();
    try {
      await this.syncService.pull(this.selectedWarehouseId);
      this.setConflicts(await this.syncService.listConflicts(this.selectedWarehouseId));
    } catch {
      this.errorMessage.set('No se pudo cargar la lista de conflictos.');
      this.notificationService.error(this.errorMessage());
    } finally {
      this.loading.set(false);
      this.loaded.set(true);
    }
  }

  async resolve(conflict: SyncConflict, resolution: 'keep_server' | 'keep_client'): Promise<void> {
    if (!this.selectedWarehouseId) return;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.syncService.resolveConflict(this.selectedWarehouseId, conflict.id, resolution);
      this.setConflicts(await this.syncService.listConflicts(this.selectedWarehouseId));
      this.notificationService.success(resolution === 'keep_server' ? 'Se mantiene lo guardado en el servidor.' : 'Se aplica el cambio de este dispositivo.');
    } catch {
      this.errorMessage.set('No se pudo resolver el conflicto.');
      this.notificationService.error(this.errorMessage());
    } finally {
      this.loading.set(false);
    }
  }

  private setConflicts(conflicts: SyncConflict[]): void {
    this.conflictList.set(conflicts);
    // Names arrive after the list (the cards show a generic name until then) and never block it.
    void this.resolveNames(conflicts).catch(() => undefined);
  }

  private async resolveNames(conflicts: SyncConflict[]): Promise<void> {
    const warehouseId = this.selectedWarehouseId;
    if (!warehouseId || !conflicts.length) return;
    this.boxTree ??= firstValueFrom(this.boxService.tree(warehouseId, true)).then(
      (nodes) => this.boxes.set(new Map(nodes.map((node) => [node.box.id, node.box]))),
      () => undefined,
    );
    const itemIds = [...new Set(conflicts.filter((conflict) => conflict.entity_type === 'item').map((conflict) => conflict.entity_id))];
    await Promise.all([this.boxTree, ...itemIds.map((id) => this.lookupItem(warehouseId, id))]);
  }

  private lookupItem(warehouseId: string, itemId: string): Promise<void> {
    let lookup = this.itemLookups.get(itemId);
    if (!lookup) {
      lookup = firstValueFrom(this.itemService.get(warehouseId, itemId))
        .catch(async () => {
          // The item GET hides deleted items: fall back to the list that includes them, read once.
          this.deletedItems ??= firstValueFrom(this.itemService.list(warehouseId, { includeDeleted: true })).catch(() => []);
          return (await this.deletedItems).find((item) => item.id === itemId) ?? null;
        })
        .then((item) => {
          if (item) this.items.update((current) => new Map(current).set(item.id, item));
          // Not found: forget the lookup so a later list asks again instead of caching the miss.
          else this.itemLookups.delete(itemId);
        });
      this.itemLookups.set(itemId, lookup);
    }
    return lookup;
  }

  private describe(conflict: SyncConflict): ConflictView {
    const payload = conflict.client_payload ?? {};
    const isBox = conflict.entity_type === 'box';
    const entity: Item | Box | undefined = isBox ? this.boxes().get(conflict.entity_id) : this.items().get(conflict.entity_id);
    const payloadName = typeof payload['name'] === 'string' ? (payload['name'] as string) : '';
    const name = entity?.name || payloadName || (isBox ? 'Una caja' : 'Un artículo');
    const fields = isBox ? BOX_FIELDS : ITEM_FIELDS;
    const changes = fields
      .filter(([key]) => key in payload)
      .map(([key, label]) => ({
        label,
        client: this.format(key, payload[key]),
        server: entity ? this.format(key, this.serverValue(entity, key)) : null,
      }));
    return { conflict, kind: isBox ? 'Caja' : 'Artículo', name, deleted: !!entity?.deleted_at, changes };
  }

  private serverValue(entity: Item | Box, key: string): unknown {
    if (key === 'new_parent_box_id') return (entity as Box).parent_box_id;
    return (entity as unknown as Record<string, unknown>)[key];
  }

  private format(key: string, value: unknown): string {
    if (value === null || value === undefined || value === '') return key === 'new_parent_box_id' ? 'Raíz del almacén' : 'Vacío';
    if (key === 'box_id' || key === 'new_parent_box_id') return this.boxes().get(String(value))?.name ?? 'Otra caja';
    if (key === 'photo_url') return 'Foto nueva';
    if (Array.isArray(value)) return value.length ? value.join(', ') : 'Ninguna';
    return String(value);
  }
}
