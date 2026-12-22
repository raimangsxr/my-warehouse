import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { EMPTY, timer } from 'rxjs';
import { catchError, filter, map, switchMap } from 'rxjs/operators';

import { BoxService } from '../services/box.service';
import { BoxTransferProgress, BoxTransferService } from '../services/box-transfer.service';
import { NotificationService } from '../services/notification.service';
import { ReorganizationPlan, ReorganizationService } from '../services/reorganization.service';
import { SyncService } from '../services/sync.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { BoxDetailComponent } from './box-detail.component';
import { BoxParentDialogService } from './box-parent-dialog';
import { BoxForest, BoxTreeComponent, EMPTY_FOREST, buildForest, initiallyExpanded } from './box-tree';

/** From this width the tree stays next to the box detail. */
const WIDE_QUERY = '(min-width: 1024px)';

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Cajas: one explorer for `/app/boxes` and `/app/boxes/:id`. On wide screens the box tree stays
 * beside the selected box; on smaller ones the box detail is shown alone and «Todas las cajas»
 * goes back up. The selected box always comes from the route, so links and QR scans land on it.
 */
@Component({
  selector: 'app-boxes-explorer',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective, MwEmptyStateComponent, BoxTreeComponent, BoxDetailComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bx" [class.bx--wide]="wide()">
      @if (wide()) {
        <aside class="bx__tree">
          <app-box-tree [forest]="forest()" [expandedIds]="expanded()" [selectedId]="boxId()" [transferStatuses]="transfers()" (toggled)="toggle($event)" />
          <button type="button" mwButton="secondary" class="bx__new" (click)="createBox()">
            <mat-icon aria-hidden="true">add</mat-icon>Nueva caja
          </button>
        </aside>
      }

      <div class="bx__main">
        @if (errorMessage()) {
          <p class="bx__error" role="alert">{{ errorMessage() }}</p>
        }
        @if (boxId(); as id) {
          <app-box-detail [boxId]="id" [forest]="forest()" [transferStatuses]="transfers()" (treeChanged)="loadTree()" />
        } @else {
          <section class="bx__overview" aria-labelledby="boxes-title">
            <header class="bx__header">
              <div>
                <h1 id="boxes-title" class="bx__title">Cajas</h1>
                <p class="bx__summary">{{ summary() }}</p>
              </div>
              <div class="bx__header-actions">
                @if (isAdministrator()) {
                  <a mwButton="secondary" routerLink="/app/reorganization">
                    <mat-icon aria-hidden="true">rule</mat-icon>Organizar
                  </a>
                }
                <button type="button" mwButton="primary" (click)="createBox()">
                  <mat-icon aria-hidden="true">add</mat-icon>Nueva caja
                </button>
              </div>
            </header>
            @if (isAdministrator() && activePlan(); as plan) {
              <section class="bx__organization" aria-labelledby="organization-title">
                <div class="bx__organization-copy">
                  <h2 id="organization-title">Organización en curso</h2>
                  <p>{{ plan.progress.completed_steps }} de {{ plan.progress.total_steps }} artículos confirmados · {{ plan.progress.percent }}%</p>
                </div>
                <div class="bx__organization-actions">
                  <a mwButton="primary" [routerLink]="['/app/reorganization', plan.id]">Continuar</a>
                  <button type="button" mwButton="secondary" (click)="cancelOrganization(plan)">Cancelar</button>
                </div>
              </section>
            }
            @if (incomingTransfers().length) {
              <section class="bx__incoming" aria-labelledby="incoming-title">
                <h2 id="incoming-title">Cajas que están llegando</h2>
                @for (transfer of incomingTransfers(); track transfer.id) {
                  <article class="bx__incoming-card" role="status">
                    <mat-icon aria-hidden="true">move_to_inbox</mat-icon>
                    <div class="bx__incoming-copy">
                      <strong>{{ transfer.status === 'committing' ? 'Finalizando' : 'Recibiendo «' + transfer.root_box_name + '» · ' + progressPercent(transfer) + '%' }}</strong>
                      @if (transfer.status === 'committing') { <span>Recibiendo «{{ transfer.root_box_name }}»</span> }
                      <progress [value]="progressPercent(transfer)" max="100" aria-label="Progreso del traslado"></progress>
                    </div>
                  </article>
                }
              </section>
            }
            @if (outgoingTransfers().length) {
              <section class="bx__incoming" aria-labelledby="outgoing-title">
                <h2 id="outgoing-title">Cajas que están saliendo</h2>
                @for (transfer of outgoingTransfers(); track transfer.id) {
                  <a class="bx__incoming-card bx__transfer-link" [routerLink]="['/app/boxes', transfer.root_box_id]">
                    <mat-icon aria-hidden="true">sync</mat-icon>
                    <span class="bx__incoming-copy">
                      <strong>{{ transfer.status === 'committing' ? 'Finalizando «' + transfer.root_box_name + '»' : 'Trasladando «' + transfer.root_box_name + '» · ' + progressPercent(transfer) + '%' }}</strong>
                      <span>La caja está en solo lectura hasta que termine el traslado.</span>
                      <progress [value]="progressPercent(transfer)" max="100" [attr.aria-label]="'Progreso del traslado de ' + transfer.root_box_name"></progress>
                    </span>
                  </a>
                }
              </section>
            }
            @if (forest().roots.length) {
              <ul class="bx__tiles" aria-label="Cajas principales">
                @for (root of forest().roots; track root.box.id) {
                  <li>
                    <a class="bx__tile" [class.bx__tile--inbound]="root.box.is_inbound" [routerLink]="['/app/boxes', root.box.id]">
                      <mat-icon aria-hidden="true">inventory_2</mat-icon>
                      <span class="bx__tile-copy">
                        <span class="bx__tile-name">
                          {{ root.box.name }}
                          @if (root.box.is_inbound) {
                            <span class="bx__inbound">Entrada</span>
                          }
                        </span>
                        <span class="bx__tile-meta">
                          {{ itemsLabel(root.total_items_recursive) }} · {{ subBoxesLabel(root.total_boxes_recursive) }} · {{ root.box.short_code }}
                        </span>
                      </span>
                      <mat-icon class="bx__tile-chevron" aria-hidden="true">chevron_right</mat-icon>
                    </a>
                  </li>
                }
              </ul>
            } @else if (loaded() && incomingTransfers().length === 0) {
              <mw-empty-state icon="inventory_2" title="No hay cajas todavía" description="Crea la primera para empezar a guardar artículos.">
                <button type="button" mwButton="primary" (click)="createBox()">Nueva caja</button>
              </mw-empty-state>
            }
          </section>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .bx {
        box-sizing: border-box; display: grid; gap: var(--mw-space-6); max-width: 1440px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .bx--wide { grid-template-columns: 300px minmax(0, 1fr); align-items: start; }
      .bx__tree {
        position: sticky; top: calc(var(--mw-topbar-height, 56px) + var(--mw-space-4)); display: grid; gap: var(--mw-space-3);
        max-height: calc(100dvh - var(--mw-topbar-height, 56px) - var(--mw-space-8)); overflow-y: auto; padding: var(--mw-space-4);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
      }
      .bx__new { justify-content: center; }
      .bx__main { display: grid; gap: var(--mw-space-4); min-width: 0; }
      .bx__error { margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }
      .bx__overview { display: grid; gap: var(--mw-space-5); }
      .bx__header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--mw-space-3); }
      .bx__header-actions, .bx__organization-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); }
      .bx__organization {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--mw-space-3);
        padding: var(--mw-space-4); border: 1px solid var(--mw-color-accent); border-radius: var(--mw-radius-lg); background: var(--mw-color-accent-tint);
      }
      .bx__organization-copy h2 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
      .bx__organization-copy p { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bx__header .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .bx__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .bx__summary { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bx__incoming { display: grid; gap: var(--mw-space-2); padding: var(--mw-space-4); border: 1px solid var(--mw-color-accent); border-radius: var(--mw-radius-lg); background: var(--mw-color-accent-tint); }
      .bx__incoming h2 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
      .bx__incoming-card { display: flex; align-items: flex-start; gap: var(--mw-space-3); min-width: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); }
      .bx__incoming-card > .mat-icon { color: var(--mw-color-accent-strong); }
      .bx__transfer-link { color: inherit; text-decoration: none; }
      .bx__transfer-link:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .bx__incoming-copy { display: grid; gap: var(--mw-space-2); min-width: 0; flex: 1; overflow-wrap: anywhere; }
      .bx__incoming-copy strong { color: var(--mw-color-ink); }
      .bx__incoming-copy span { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bx__incoming-copy progress { width: 100%; accent-color: var(--mw-color-accent); }
      .bx__tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--mw-space-3); margin: 0; padding: 0; list-style: none; }
      .bx__tile {
        display: flex; align-items: center; gap: var(--mw-space-3); min-height: 64px; padding: var(--mw-space-3) var(--mw-space-4);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
        box-shadow: var(--mw-shadow-sm); color: inherit; text-decoration: none;
      }
      .bx__tile:hover { border-color: var(--mw-color-accent); }
      .bx__tile:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .bx__tile > .mat-icon:first-child { color: var(--mw-color-accent-strong); }
      .bx__tile--inbound > .mat-icon:first-child { color: var(--mw-color-warning); }
      .bx__tile-copy { display: grid; flex: 1; min-width: 0; gap: 2px; }
      .bx__tile-name { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); overflow-wrap: anywhere; }
      .bx__tile-meta { color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); }
      .bx__tile-chevron { color: var(--mw-color-subtle); }
      .bx__inbound {
        margin-left: var(--mw-space-1); padding: 0 var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-warning-tint);
        color: var(--mw-color-warning); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold);
      }
      @media (max-width: 599.98px) {
        .bx { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
        .bx__tiles { grid-template-columns: minmax(0, 1fr); }
      }
    `,
  ],
})
export class BoxesExplorerComponent {
  private readonly boxService = inject(BoxService);
  private readonly transferService = inject(BoxTransferService);
  private readonly syncService = inject(SyncService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);
  private readonly reorganizationService = inject(ReorganizationService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly parentDialog = inject(BoxParentDialogService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly boxId = toSignal(this.route.paramMap.pipe(map((params) => params.get('id'))), {
    initialValue: this.route.snapshot.paramMap.get('id'),
  });
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;
  readonly activePlan = signal<ReorganizationPlan | null>(null);
  readonly transfers = signal<BoxTransferProgress[]>([]);
  readonly forest = signal<BoxForest>(EMPTY_FOREST);
  readonly loaded = signal(false);
  readonly errorMessage = signal('');
  readonly wide = signal(false);
  readonly expanded = signal<ReadonlySet<string>>(new Set());
  private expansionSeeded = false;
  private readonly completedTransferIds = new Set<string>();

  readonly incomingTransfers = computed(() => {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    return this.transfers().filter((transfer) =>
      transfer.destination_warehouse_id === warehouseId &&
      ['queued', 'preparing', 'committing'].includes(transfer.status),
    );
  });
  readonly outgoingTransfers = computed(() => {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    return this.transfers().filter((transfer) =>
      transfer.origin_warehouse_id === warehouseId &&
      ['queued', 'preparing', 'committing'].includes(transfer.status),
    );
  });

  readonly summary = computed(() => {
    const forest = this.forest();
    const items = forest.roots.reduce((sum, root) => sum + root.total_items_recursive, 0);
    return `${plural(forest.nodes.length, 'caja', 'cajas')} · ${plural(items, 'artículo', 'artículos')}`;
  });

  constructor() {
    inject(BreakpointObserver)
      .observe(WIDE_QUERY)
      .pipe(takeUntilDestroyed())
      .subscribe((result) => this.wide.set(result.matches));

    if (!this.warehouseService.getSelectedWarehouseId()) {
      void this.router.navigateByUrl('/app');
      return;
    }
    this.loadTree();
    this.syncService.synced$
      .pipe(
        filter((warehouseId) => warehouseId === this.warehouseService.getSelectedWarehouseId()),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.loadTree(true));
    timer(0, 2000)
      .pipe(
        switchMap(() => {
          const warehouseId = this.warehouseService.getSelectedWarehouseId();
          return warehouseId ? this.transferService.list(warehouseId).pipe(catchError(() => EMPTY)) : EMPTY;
        }),
        takeUntilDestroyed(),
      )
      .subscribe((transfers) => {
        this.transfers.set(transfers);
        for (const transfer of transfers) {
          if (transfer.status !== 'completed' || this.completedTransferIds.has(transfer.id)) continue;
          this.completedTransferIds.add(transfer.id);
          const warehouseId = this.warehouseService.getSelectedWarehouseId();
          const currentNode = this.boxId() ? this.forest().byId.get(this.boxId()!) : undefined;
          const viewingTransferredSubtree = currentNode?.path_ids.includes(transfer.root_box_id) ?? false;
          if (transfer.origin_warehouse_id === warehouseId) {
            this.notificationService.success(`El traslado de «${transfer.root_box_name}» se completó.`);
            if (viewingTransferredSubtree) void this.router.navigateByUrl('/app/boxes');
            this.loadTree();
          } else if (transfer.destination_warehouse_id === warehouseId) {
            this.notificationService.success(`«${transfer.root_box_name}» ya está disponible en este almacén.`);
            this.loadTree();
          }
        }
      });
    effect(() => {
      const warehouseId = this.warehouseService.getSelectedWarehouseId();
      if (!warehouseId || !this.isAdministrator()) {
        this.activePlan.set(null);
        return;
      }
      untracked(() => this.loadActivePlan(warehouseId));
    });

    // Opening a box (from a link, the tree or a scan) unfolds its ancestors in the tree.
    effect(() => {
      const id = this.boxId();
      const forest = this.forest();
      if (!id) return;
      const node = forest.byId.get(id);
      if (!node) return;
      untracked(() => {
        const ancestors = node.path_ids.slice(0, -1);
        if (ancestors.every((ancestor) => this.expanded().has(ancestor))) return;
        this.expanded.update((current) => new Set([...current, ...ancestors]));
      });
    });
  }

  loadActivePlan(warehouseId = this.warehouseService.getSelectedWarehouseId()): void {
    if (!warehouseId || !this.isAdministrator()) return;
    this.reorganizationService.active(warehouseId).subscribe({
      next: (plan) => this.activePlan.set(plan),
      error: () => this.notificationService.error('No se pudo consultar la organización en curso.'),
    });
  }

  async cancelOrganization(plan: ReorganizationPlan): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Cancelar la organización?',
      message: 'Los traslados ya confirmados se conservan. Los pasos pendientes dejarán de formar parte del plan.',
      itemName: plan.destination_box.name,
      confirmLabel: 'Cancelar organización',
    });
    if (!confirmed) return;
    this.reorganizationService.cancel(warehouseId, plan.id).subscribe({
      next: () => {
        this.activePlan.set(null);
        this.notificationService.success('Organización cancelada.');
      },
      error: () => this.notificationService.error('No se pudo cancelar la organización.'),
    });
  }

  itemsLabel(count: number): string {
    return plural(count, 'artículo', 'artículos');
  }

  subBoxesLabel(count: number): string {
    return plural(count, 'subcaja', 'subcajas');
  }

  progressPercent(transfer: BoxTransferProgress): number {
    const total = transfer.total_boxes + transfer.total_items + transfer.total_photos;
    const prepared = transfer.prepared_boxes + transfer.prepared_items + transfer.prepared_photos;
    return total ? Math.min(100, Math.round((prepared / total) * 100)) : 0;
  }

  toggle(boxId: string): void {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (next.has(boxId)) next.delete(boxId);
      else next.add(boxId);
      return next;
    });
  }

  loadTree(redirectMissingSelectedBox = false): void {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) {
      this.errorMessage.set('Selecciona un warehouse.');
      return;
    }
    this.boxService.tree(warehouseId).subscribe({
      next: (nodes) => {
        const forest = buildForest(nodes);
        this.forest.set(forest);
        this.loaded.set(true);
        this.errorMessage.set('');
        const selectedBoxId = this.boxId();
        if (redirectMissingSelectedBox && selectedBoxId && !forest.byId.has(selectedBoxId)) {
          void this.router.navigateByUrl('/app/boxes');
        }
        const expandable = new Set(forest.nodes.filter((node) => node.children.length > 0).map((node) => node.box.id));
        if (!this.expansionSeeded) {
          this.expansionSeeded = true;
          this.expanded.update((current) => new Set([...current, ...initiallyExpanded(forest)]));
        } else {
          this.expanded.update((current) => new Set([...current].filter((id) => expandable.has(id))));
        }
      },
      error: () => {
        this.loaded.set(true);
        this.errorMessage.set('No se pudo cargar el árbol de cajas.');
      },
    });
  }

  /** «Nueva caja»: inside the box being viewed by default, or at the root. */
  async createBox(): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    const result = await this.parentDialog.open({ forest: this.forest(), mode: 'create', parentId: this.boxId() ?? null });
    if (!result) return;
    this.boxService.create(warehouseId, {
      name: result.name,
      parent_box_id: result.parentId,
      kind: result.kind ?? 'normal',
    }).subscribe({
      next: () => {
        this.notificationService.success('Caja creada correctamente.');
        this.loadTree();
      },
      error: () => this.notificationService.error('No se pudo crear la caja.'),
    });
  }
}
