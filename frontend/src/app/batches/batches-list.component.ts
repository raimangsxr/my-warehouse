import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs/operators';

import { BoxKind, BoxService } from '../services/box.service';
import { IntakeBatch, IntakeService } from '../services/intake.service';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { RelativeTimePipe } from '../ui/relative-time.pipe';
import { MwStatusBadgeComponent, MwTone } from '../ui/status-badge.component';
import { FILTERS, countBatchSummary, plural } from './batch-model';

const STATUS: Record<IntakeBatch['status'], { label: string; tone: MwTone }> = {
  drafting: { label: 'Activo', tone: 'info' },
  processing: { label: 'Procesando', tone: 'neutral' },
  review: { label: 'Revisión', tone: 'warning' },
  committed: { label: 'Completado', tone: 'success' },
};

interface BoxChoice {
  id: string;
  label: string;
  kind: BoxKind;
}

/**
 * Lotes: create a batch for a box (fixed when it comes from a box) and list the warehouse's
 * batches with their box, status, age and per-status counts, to open or delete them.
 */
@Component({
  selector: 'app-batches-list',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective, MwEmptyStateComponent, MwStatusBadgeComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bl">
      <header class="bl__header">
        <div>
          <h1 class="bl__title">Lotes</h1>
          <p class="bl__subtitle">Fotografía varios artículos, revísalos y guárdalos de una vez en una caja.</p>
        </div>
        <a mwButton="ghost" [routerLink]="parentBoxId() ? ['/app/boxes', parentBoxId()] : ['/app/home']">
          <mat-icon aria-hidden="true">arrow_back</mat-icon>{{ parentBoxId() ? 'Volver a la caja' : 'Volver a Inicio' }}
        </a>
      </header>

      <section class="bl__card" aria-labelledby="bl-new-title">
        <h2 id="bl-new-title" class="bl__card-title">Nuevo lote</h2>
        @if (boxLocked()) {
          <p class="bl__note">Caja fijada por contexto: el lote se creará en la caja seleccionada.</p>
        }
        <form class="bl__form" (submit)="$event.preventDefault(); createBatch()">
          <label class="bl__field">
            <span class="bl__label">Caja destino</span>
            <select class="bl__control" [disabled]="boxLocked() || creating()" [value]="targetBoxId() ?? ''" (change)="targetBoxId.set($any($event.target).value || null)">
              @if (!boxes().length) {
                <option value="">Cargando cajas…</option>
              }
              @for (box of boxes(); track box.id) {
                <option [value]="box.id" [selected]="box.id === targetBoxId()">{{ box.label }}</option>
              }
            </select>
          </label>
          <label class="bl__field bl__field--grow">
            <span class="bl__label">Nombre del lote (opcional)</span>
            <input class="bl__control" maxlength="120" autocomplete="off" placeholder="p. ej. Compra ferretería" [disabled]="creating()" [value]="batchName()" (input)="batchName.set($any($event.target).value)" />
          </label>
          <button type="submit" mwButton="primary" [loading]="creating()" [disabled]="!targetBoxId()">
            <mat-icon aria-hidden="true">add</mat-icon>Crear lote
          </button>
        </form>
        @if (errorMessage()) {
          <p class="bl__error" role="alert">{{ errorMessage() }}</p>
        }
      </section>

      <section class="bl__list-section" aria-labelledby="bl-list-title">
        <div class="bl__list-head">
          <div>
            <h2 id="bl-list-title" class="bl__card-title">Listado de lotes</h2>
            <p class="bl__count" aria-live="polite">{{ countLabel() }}</p>
          </div>
          <button type="button" mwButton="ghost" size="sm" aria-label="Actualizar listado" [loading]="loading()" (click)="loadBatches()">
            <mat-icon aria-hidden="true">refresh</mat-icon>Actualizar
          </button>
        </div>
        @if (batches().length) {
          <ul class="bl__list">
            @for (batch of batches(); track batch.id) {
              <li>
                <article class="bl__row" [attr.aria-label]="titleOf(batch)">
                  <div class="bl__row-main">
                    <p class="bl__row-title">
                      <a class="bl__row-link" [routerLink]="['/app/batches', batch.id]">{{ titleOf(batch) }}</a>
                      <mw-status-badge [tone]="statusOf(batch).tone">{{ statusOf(batch).label }}</mw-status-badge>
                    </p>
                    <p class="bl__row-meta">
                      @if (batch.target_box_name) {
                        <span>Caja: {{ batch.target_box_name }}</span><span aria-hidden="true"> · </span>
                      }
                      <span>Creado {{ batch.created_at | relativeTime }}</span>
                    </p>
                    <ul class="bl__counts" aria-label="Borradores por estado">
                      @for (entry of countsOf(batch); track entry.label) {
                        <li class="bl__count-chip">{{ entry.label }}: {{ entry.count }}</li>
                      }
                    </ul>
                  </div>
                  <div class="bl__row-actions">
                    <a mwButton="secondary" size="sm" [routerLink]="['/app/batches', batch.id]" [attr.aria-label]="'Abrir lote ' + titleOf(batch)">Abrir</a>
                    <button
                      type="button"
                      mwButton="ghost"
                      size="sm"
                      class="bl__danger"
                      aria-label="Eliminar lote"
                      [disabled]="batch.status === 'processing'"
                      [attr.title]="batch.status === 'processing' ? 'No se puede eliminar mientras se procesa' : null"
                      (click)="deleteBatch(batch)"
                    >
                      <mat-icon aria-hidden="true">delete</mat-icon>Eliminar
                    </button>
                  </div>
                </article>
              </li>
            }
          </ul>
        } @else if (!loading()) {
          <mw-empty-state icon="collections" title="No hay lotes en este almacén" description="Crea uno para fotografiar varios artículos seguidos." />
        }
      </section>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .bl {
        box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 1120px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .bl__header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--mw-space-3); }
      .bl__header .mat-icon, .bl__form .mat-icon, .bl__list-head .mat-icon, .bl__row-actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .bl__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .bl__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-md); }
      .bl__card { display: grid; gap: var(--mw-space-3); padding: var(--mw-space-4) var(--mw-space-5); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
      .bl__card-title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
      .bl__note { margin: 0; color: var(--mw-color-info); font-size: var(--mw-font-size-sm); }
      .bl__form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--mw-space-3); }
      .bl__field { display: grid; gap: var(--mw-space-1); flex: 1 1 220px; min-width: 0; }
      .bl__field--grow { flex: 2 1 240px; }
      .bl__label { color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .bl__control {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface);
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-md) / 1.2 var(--mw-font-family);
      }
      .bl__control:focus { outline: none; border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .bl__control:disabled { background: var(--mw-color-surface-muted); color: var(--mw-color-muted); }
      .bl__error { margin: 0; color: var(--mw-color-danger); font-size: var(--mw-font-size-sm); }
      .bl__list-section { display: grid; gap: var(--mw-space-3); }
      .bl__list-head { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--mw-space-3); }
      .bl__count { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bl__list { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
      .bl__row {
        display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-3); padding: var(--mw-space-3) var(--mw-space-4);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
      }
      .bl__row-main { display: grid; flex: 1 1 280px; gap: var(--mw-space-1); min-width: 0; }
      .bl__row-title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); margin: 0; }
      .bl__row-link { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); text-decoration: none; overflow-wrap: anywhere; }
      .bl__row-link:hover { color: var(--mw-color-accent-strong); text-decoration: underline; }
      .bl__row-link:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; border-radius: var(--mw-radius-sm); }
      .bl__row-meta { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bl__counts { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); margin: 0; padding: 0; list-style: none; }
      .bl__count-chip {
        padding: 1px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted);
        color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-medium);
      }
      .bl__row-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .bl__danger { color: var(--mw-color-danger); }
      @media (max-width: 599.98px) {
        .bl { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
        .bl__card { padding: var(--mw-space-3) var(--mw-space-4); }
        .bl__form > button { flex: 1 1 100%; }
        .bl__row-actions { flex: 1 1 100%; }
        .bl__row-actions > * { flex: 1; justify-content: center; }
      }
    `,
  ],
})
export class BatchesListComponent implements OnInit {
  private readonly warehouseService = inject(WarehouseService);
  private readonly boxService = inject(BoxService);
  private readonly intakeService = inject(IntakeService);
  private readonly notificationService = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly warehouseId = this.warehouseService.getSelectedWarehouseId();
  readonly boxes = signal<BoxChoice[]>([]);
  readonly batches = signal<IntakeBatch[]>([]);
  readonly batchName = signal('');
  readonly targetBoxId = signal<string | null>(null);
  readonly parentBoxId = signal<string | null>(null);
  readonly boxLocked = signal(false);
  readonly loading = signal(false);
  readonly creating = signal(false);
  readonly errorMessage = signal('');
  readonly countLabel = computed(() => `${plural(this.batches().length, 'lote cargado', 'lotes cargados')}`);

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const batchId = params.get('batchId');
      if (batchId) {
        void this.router.navigate(['/app/batches', batchId]);
        return;
      }
      const boxId = params.get('boxId');
      const lockBox = params.get('lockBox');
      this.parentBoxId.set(boxId);
      this.boxLocked.set(lockBox === '1' || lockBox === 'true');
      if (boxId) this.targetBoxId.set(boxId);
    });
  }

  ngOnInit(): void {
    if (!this.warehouseId) {
      void this.router.navigateByUrl('/app');
      return;
    }
    this.loadBoxes();
    this.loadBatches();
  }

  titleOf(batch: IntakeBatch): string {
    return batch.name?.trim() || 'Lote sin nombre';
  }

  statusOf(batch: IntakeBatch): { label: string; tone: MwTone } {
    return STATUS[batch.status] ?? { label: batch.status, tone: 'neutral' };
  }

  /** Non-zero counts per status, in the review's order. */
  countsOf(batch: IntakeBatch): Array<{ label: string; count: number }> {
    const counts = countBatchSummary(batch);
    const entries = FILTERS.filter((option) => option.id !== 'all')
      .map((option) => ({ label: option.label, count: counts[option.id] }))
      .filter((entry) => entry.count > 0);
    return entries.length ? entries : [{ label: 'Sin fotos', count: 0 }];
  }

  createBatch(): void {
    const targetBoxId = this.targetBoxId();
    if (!this.warehouseId || !targetBoxId || this.creating()) return;
    if (!this.boxes().some((box) => box.id === targetBoxId)) {
      this.setError('Elige una caja activa del almacén para crear el lote.');
      return;
    }
    this.creating.set(true);
    this.errorMessage.set('');
    this.intakeService
      .createBatch(this.warehouseId, { target_box_id: targetBoxId, name: this.batchName().trim() || null })
      .pipe(finalize(() => this.creating.set(false)))
      .subscribe({
        next: (response) => {
          this.notificationService.success('Lote creado.');
          this.batchName.set('');
          void this.router.navigate(['/app/batches', response.batch.id]);
        },
        error: () => this.setError('No se pudo crear el lote.'),
      });
  }

  async deleteBatch(batch: IntakeBatch): Promise<void> {
    if (!this.warehouseId || batch.status === 'processing') return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Eliminar el lote?',
      message: 'Esta acción no se puede deshacer.',
      itemName: this.titleOf(batch),
      confirmLabel: 'Eliminar lote',
    });
    if (!confirmed) return;
    this.intakeService.deleteBatch(this.warehouseId, batch.id).subscribe({
      next: () => {
        this.batches.update((batches) => batches.filter((row) => row.id !== batch.id));
        this.notificationService.success('Lote eliminado.');
      },
      error: () => this.setError('No se pudo eliminar el lote.'),
    });
  }

  loadBatches(): void {
    if (!this.warehouseId) return;
    this.loading.set(true);
    this.intakeService
      .listBatches(this.warehouseId, { include_committed: true, only_mine: false, limit: 80 })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (batches) => this.batches.set(batches),
        error: () => {
          this.batches.set([]);
          this.setError('No se pudo cargar el listado de lotes.');
        },
      });
  }

  private loadBoxes(): void {
    if (!this.warehouseId) return;
    this.boxService.tree(this.warehouseId).subscribe({
      next: (nodes) => {
        const names: string[] = [];
        const choices = nodes.map((node) => {
          names[node.level] = node.box.name;
          names.length = node.level + 1;
          const label = names.join(' > ');
          return {
            id: node.box.id,
            label: node.box.kind === 'medication' ? `${label} · Medicamentos` : label,
            kind: node.box.kind,
          };
        });
        this.boxes.set(choices);
        const target = this.targetBoxId();
        const targetIsAllowed = target !== null && choices.some((box) => box.id === target);
        if (target && !targetIsAllowed && this.boxLocked()) {
          this.targetBoxId.set(null);
          this.errorMessage.set('La caja seleccionada ya no está disponible.');
        } else if (target && !targetIsAllowed) {
          this.targetBoxId.set(choices[0]?.id ?? null);
        } else if (!target && choices.length > 0 && !this.boxLocked()) {
          this.targetBoxId.set(choices[0].id);
        }
      },
      error: () => this.setError('No se pudieron cargar las cajas del warehouse.'),
    });
  }

  private setError(message: string): void {
    this.errorMessage.set(message);
    this.notificationService.error(message);
  }
}
