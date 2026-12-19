import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { map } from 'rxjs/operators';

import { BoxService, BoxTreeNode } from '../services/box.service';
import {
  ReorganizationConfirmationRequest,
  ReorganizationGroup,
  ReorganizationPlan,
  ReorganizationService,
  ReorganizationStep,
  ReorganizationStepUpdateRequest,
} from '../services/reorganization.service';
import { isConnectivityFailure } from '../services/offline-error';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { ConfirmDialogService } from '../ui/confirm-dialog';

@Component({
  selector: 'app-reorganization-guide',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="rg" aria-labelledby="rg-title">
      <a class="rg__back" routerLink="/app/boxes">‹ Volver a Cajas</a>
      <header class="rg__header">
        <div><p class="rg__eyebrow">Organización compartida</p><h1 id="rg-title">Guía de traslados</h1></div>
        @if (plan(); as current) { <span class="rg__progress-chip">{{ current.progress.percent }}% completado</span> }
      </header>

      @if (loading()) { <p class="rg__status" role="status">Cargando el plan…</p> }
      @if (error()) {
        <section class="rg__error" role="alert"><p>{{ error() }}</p><button type="button" mwButton="secondary" (click)="loadPlan()">Reintentar</button></section>
      }

      @if (plan(); as current) {
        @if (current.status !== 'active') {
          <section class="rg__closed" aria-labelledby="rg-closed-title">
            <h2 id="rg-closed-title">{{ current.status === 'completed' ? 'Organización cerrada' : 'Organización cancelada' }}</h2>
            <p>{{ current.summary.moved_items }} artículos trasladados · {{ current.summary.omitted_items }} omitidos · {{ current.summary.excluded_items }} excluidos.</p>
            <a mwButton="primary" routerLink="/app/boxes">Volver a Cajas</a>
          </section>
        } @else {
          <div class="rg__layout">
            <section class="rg__primary" aria-label="Grupo y resolución de pasos">
              @if (pendingGroups(current)[0]; as group) {
                <article class="rg__group" aria-labelledby="rg-group-title">
                  <p class="rg__group-kicker">Grupo {{ group.sequence }} · {{ group.steps.length }} artículos</p>
                  <h2 #groupHeading id="rg-group-title" tabindex="-1">{{ group.source_box.name }} → {{ group.destination_box.name }}</h2>
                  @if (group.requires_staging) { <p class="rg__staging" role="note">Este orden requiere una caja de apoyo temporal para evitar un ciclo.</p> }
                  <div class="rg__route" aria-label="Ruta del traslado">
                    <div><span>ORIGEN</span><strong>{{ pathOf(group.source_box.path) }}</strong><small>Código {{ group.source_box.short_code }}</small></div>
                    <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                    <div><span>DESTINO</span><strong>{{ pathOf(group.destination_box.path) }}</strong><small>Código {{ group.destination_box.short_code }}</small></div>
                  </div>
                  @if (isVerified(group)) { <p class="rg__verified" role="status"><mat-icon aria-hidden="true">verified</mat-icon>Destino verificado por QR o código.</p> }
                  <ul class="rg__steps" aria-label="Artículos que se trasladan">
                    @for (step of group.steps; track step.id) {
                      <li class="rg__step">
                        <label class="rg__step-select">
                          <input type="checkbox" [checked]="selectedStepIds().has(step.id)" [attr.aria-label]="'Trasladar ' + (step.item?.name ?? 'artículo')" (change)="toggleStep(step.id)" />
                          @if (step.item?.photo_url) { <img [src]="step.item?.photo_url" alt="" loading="lazy" /> }
                          @else { <span class="rg__photo-placeholder"><mat-icon aria-hidden="true">inventory_2</mat-icon></span> }
                          <span class="rg__step-copy"><strong>{{ step.item?.name ?? 'Artículo no disponible' }}</strong><small>{{ step.item?.box_id === group.source_box.id ? 'Directamente en origen' : 'Revisa su ubicación antes de moverlo' }}</small></span>
                        </label>
                        <div class="rg__retarget">
                          <label [for]="'target-' + step.id">Destino de este artículo</label>
                          <select [id]="'target-' + step.id" [value]="destinationFor(step.id)" (change)="setDestination(step.id, $any($event.target).value)">
                            @for (box of targetBoxes(step); track box.box.id) { <option [value]="box.box.id">{{ box.box.name }} · {{ box.box.short_code }}</option> }
                          </select>
                          <button type="button" mwButton="ghost" size="sm" [disabled]="busy() || destinationFor(step.id) === step.destination_box_id" (click)="updateStep(step, { action: 'retarget', destination_box_id: destinationFor(step.id) })">Cambiar destino</button>
                        </div>
                      </li>
                    }
                  </ul>

                  @if (uncertain()) {
                    <section class="rg__uncertain" aria-labelledby="rg-uncertain-title">
                      <h3 id="rg-uncertain-title">Por comprobar</h3>
                      @if (safeToRetry()) {
                        <p>El servidor no registró esta confirmación. Puedes reintentar con el mismo identificador.</p>
                        <button type="button" mwButton="primary" [disabled]="busy()" (click)="retryConfirmation()">Reintentar confirmación</button>
                      } @else {
                        <p>No se pudo verificar el resultado. Consulta el estado antes de volver a enviar.</p>
                        <button type="button" mwButton="secondary" [disabled]="busy()" (click)="checkConfirmation()">Consultar estado</button>
                      }
                    </section>
                  }
                  <div class="rg__actions" aria-label="Acciones del grupo">
                    <a mwButton="secondary" [routerLink]="['/app/scan']" [queryParams]="{ verifyDestination: group.destination_box.id, expectedName: group.destination_box.name, expectedCode: group.destination_box.short_code, planId: current.id }">
                      <mat-icon aria-hidden="true">qr_code_scanner</mat-icon>Escanear destino
                    </a>
                    <button type="button" mwButton="primary" [disabled]="!selectedStepIds().size || busy() || uncertain()" (click)="confirmGroup(group)">
                      <mat-icon aria-hidden="true">done_all</mat-icon>Confirmar traslado ({{ selectedStepIds().size }})
                    </button>
                  </div>
                </article>
              } @else if (isReadyToClose(current)) {
                <section class="rg__finished" aria-labelledby="rg-finished-title">
                  <mat-icon aria-hidden="true">task_alt</mat-icon>
                  <h2 id="rg-finished-title">Todos los pasos están resueltos</h2>
                  <p>{{ current.summary.moved_items }} artículos trasladados · {{ current.summary.omitted_items }} omitidos · {{ current.summary.excluded_items }} excluidos.</p>
                  <button type="button" mwButton="primary" [disabled]="busy()" (click)="closePlan()">Cerrar organización</button>
                </section>
              } @else {
                <section class="rg__waiting" role="status"><h2>No hay traslados pendientes</h2><p>Resuelve los conflictos para poder cerrar el plan.</p></section>
              }

              @if (conflictSteps(current).length) {
                <section class="rg__conflicts" aria-labelledby="rg-conflicts-title">
                  <h2 id="rg-conflicts-title">Pasos en conflicto <span>{{ conflictSteps(current).length }}</span></h2>
                  <p>El artículo cambió desde que se creó el plan. Elige cómo continuar.</p>
                  @for (step of conflictSteps(current); track step.id) {
                    <article class="rg__conflict">
                      <div><strong>{{ step.item?.name ?? 'Artículo no disponible' }}</strong><p>{{ step.conflict_reason || 'La ubicación o la versión del artículo cambió.' }} @if (step.current_box) { Ahora: {{ step.current_box.name }} ({{ step.current_box.short_code }}). }</p></div>
                      <label [for]="'conflict-target-' + step.id">Nueva caja destino</label>
                      <select [id]="'conflict-target-' + step.id" [value]="destinationFor(step.id)" (change)="setDestination(step.id, $any($event.target).value)">
                        <option value="">Elige una caja normal</option>
                        @for (box of targetBoxes(step); track box.box.id) { <option [value]="box.box.id">{{ box.box.name }} · {{ box.box.short_code }}</option> }
                      </select>
                      <div class="rg__conflict-actions">
                        <button type="button" mwButton="secondary" size="sm" [disabled]="busy()" (click)="updateStep(step, { action: 'skip' })">Omitir paso</button>
                        <button type="button" mwButton="secondary" size="sm" [disabled]="busy()" (click)="updateStep(step, { action: 'accept_location' })">Aceptar ubicación actual</button>
                        <button type="button" mwButton="primary" size="sm" [disabled]="busy() || !destinationFor(step.id)" (click)="updateStep(step, { action: 'retarget', destination_box_id: destinationFor(step.id) })">Cambiar destino</button>
                      </div>
                    </article>
                  }
                </section>
              }
            </section>

            <aside class="rg__summary" aria-labelledby="rg-summary-title">
              <h2 id="rg-summary-title">Resumen del plan</h2>
              <div class="rg__meter" role="progressbar" aria-label="Progreso del plan" [attr.aria-valuenow]="current.progress.percent" aria-valuemin="0" aria-valuemax="100"><span [style.width.%]="current.progress.percent"></span></div>
              <p class="rg__percent">{{ current.progress.percent }}% completado</p>
              <dl>
                <div><dt>Pendientes</dt><dd>{{ current.progress.remaining_steps }}</dd></div>
                <div><dt>Trasladados</dt><dd>{{ current.summary.moved_items }}</dd></div>
                <div><dt>Omitidos</dt><dd>{{ current.summary.omitted_items }}</dd></div>
                <div><dt>Excluidos</dt><dd>{{ current.summary.excluded_items }}</dd></div>
                <div><dt>Conflictos</dt><dd>{{ current.summary.conflict_items }}</dd></div>
              </dl>
              @if (announcement()) { <p class="rg__announcement" role="status" aria-live="polite">{{ announcement() }}</p> }
              @if (current.can_undo) { <button type="button" mwButton="secondary" class="rg__wide-action" [disabled]="busy()" (click)="undoLast()">Deshacer último grupo</button> }
              <button type="button" mwButton="secondary" class="rg__wide-action" [disabled]="busy()" (click)="cancelPlan()">Cancelar organización</button>
              <a class="rg__box-link" routerLink="/app/boxes">Ir a Cajas</a>
            </aside>
          </div>
        }
      }
    </main>
  `,
  styles: [`
    :host { display: block; }
    .rg { box-sizing: border-box; display: grid; gap: var(--mw-space-4); max-width: 1440px; min-width: 0; margin: 0 auto; padding: var(--mw-space-6); color: var(--mw-color-ink-2); font-family: var(--mw-font-family); }
    .rg__back { color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); text-decoration: none; }
    .rg__header { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: var(--mw-space-3); }
    .rg__eyebrow { margin: 0 0 var(--mw-space-1); color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rg__header h1 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); }
    .rg__progress-chip { padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-pill); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
    .rg__layout { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(260px, 0.75fr); align-items: start; gap: var(--mw-space-4); }
    .rg__primary, .rg__summary { display: grid; gap: var(--mw-space-4); min-width: 0; }
    .rg__group, .rg__summary, .rg__conflicts, .rg__finished, .rg__waiting, .rg__closed { min-width: 0; padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
    .rg__group h2, .rg__summary h2, .rg__conflicts h2, .rg__finished h2, .rg__waiting h2, .rg__closed h2 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); overflow-wrap: anywhere; }
    .rg__group-kicker { margin: 0 0 var(--mw-space-1); color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rg__staging { padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-warning-tint); color: var(--mw-color-warning); }
    .rg__route { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: var(--mw-space-3); margin: var(--mw-space-4) 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); }
    .rg__route > div { display: grid; min-width: 0; gap: 3px; }
    .rg__route > div > span { color: var(--mw-color-subtle); font-size: 11px; font-weight: var(--mw-font-weight-bold); letter-spacing: .06em; }
    .rg__route strong, .rg__route small { overflow-wrap: anywhere; }
    .rg__route strong { color: var(--mw-color-ink); }
    .rg__route small { color: var(--mw-color-muted); }
    .rg__verified { display: flex; align-items: center; gap: var(--mw-space-1); color: var(--mw-color-success); }
    .rg__steps { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
    .rg__step { display: grid; gap: var(--mw-space-2); padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); }
    .rg__step-select { display: flex; align-items: center; gap: var(--mw-space-3); min-height: 48px; cursor: pointer; }
    .rg__step-select input { width: 22px; height: 22px; flex: none; accent-color: var(--mw-color-accent); }
    .rg__step-select img, .rg__photo-placeholder { display: grid; place-items: center; width: 48px; height: 48px; flex: none; border-radius: var(--mw-radius-md); object-fit: cover; background: var(--mw-color-surface-muted); color: var(--mw-color-subtle); }
    .rg__step-copy { display: grid; min-width: 0; gap: 3px; }
    .rg__step-copy strong { color: var(--mw-color-ink); overflow-wrap: anywhere; }
    .rg__step-copy small { color: var(--mw-color-muted); }
    .rg__retarget { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); padding-left: 36px; }
    .rg__retarget label { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rg__retarget select, .rg__conflict select { box-sizing: border-box; min-height: 40px; min-width: min(100%, 220px); padding: var(--mw-space-2); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-ink); font: inherit; }
    .rg__actions { position: sticky; bottom: calc(var(--mw-tabbar-height, 72px) + env(safe-area-inset-bottom) + var(--mw-space-2)); z-index: 2; display: flex; flex-wrap: wrap; gap: var(--mw-space-2); margin-top: var(--mw-space-4); padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: color-mix(in srgb, var(--mw-color-surface) 94%, transparent); box-shadow: var(--mw-shadow-md); }
    .rg__actions > * { flex: 1; }
    .rg__summary { position: sticky; top: calc(var(--mw-topbar-height, 56px) + var(--mw-space-4)); }
    .rg__meter { height: 10px; overflow: hidden; border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); }
    .rg__meter span { display: block; height: 100%; border-radius: inherit; background: var(--mw-color-accent); transition: width 180ms ease-out; }
    .rg__percent { margin: calc(-1 * var(--mw-space-2)) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rg__summary dl { display: grid; gap: var(--mw-space-2); margin: 0; }
    .rg__summary dl div { display: flex; justify-content: space-between; gap: var(--mw-space-2); }
    .rg__summary dt { color: var(--mw-color-muted); }
    .rg__summary dd { margin: 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
    .rg__wide-action { width: 100%; }
    .rg__box-link { justify-self: center; color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
    .rg__conflicts > p, .rg__finished p, .rg__waiting p, .rg__closed p { color: var(--mw-color-muted); }
    .rg__conflicts h2 { display: flex; align-items: center; gap: var(--mw-space-2); }
    .rg__conflicts h2 span { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 6px; border-radius: var(--mw-radius-pill); background: var(--mw-color-danger-tint); color: var(--mw-color-danger); font-size: var(--mw-font-size-sm); }
    .rg__conflict { display: grid; gap: var(--mw-space-2); padding: var(--mw-space-3) 0; border-top: 1px solid var(--mw-color-divider); }
    .rg__conflict p { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); overflow-wrap: anywhere; }
    .rg__conflict label { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rg__conflict-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
    .rg__uncertain, .rg__error { display: grid; gap: var(--mw-space-2); padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-warning-tint); color: var(--mw-color-ink-2); }
    .rg__uncertain h3, .rg__uncertain p, .rg__error p { margin: 0; }
    .rg__finished { display: grid; justify-items: start; gap: var(--mw-space-3); }
    .rg__finished > mat-icon { width: 40px; height: 40px; color: var(--mw-color-success); font-size: 40px; }
    .rg__closed { display: grid; justify-items: start; gap: var(--mw-space-3); }
    .rg__status { color: var(--mw-color-muted); }
    @media (max-width: 767.98px) { .rg { padding: var(--mw-space-4) var(--mw-space-4) calc(var(--mw-tabbar-height, 72px) + var(--mw-space-8)); } .rg__layout { grid-template-columns: minmax(0, 1fr); } .rg__summary { position: static; grid-row: 1; } .rg__actions { gap: var(--mw-space-2); } }
    @media (max-width: 359.98px) { .rg__actions { position: static; box-shadow: none; } .rg__actions > * { flex-basis: 100%; } .rg__route { grid-template-columns: minmax(0, 1fr); } .rg__route > mat-icon { transform: rotate(90deg); } .rg__retarget { padding-left: 0; } .rg__retarget select, .rg__conflict select { width: 100%; } }
  `],
})
export class ReorganizationGuideComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly boxesService = inject(BoxService);
  private readonly organizations = inject(ReorganizationService);
  private readonly warehouses = inject(WarehouseService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly groupHeading = viewChild<ElementRef<HTMLElement>>('groupHeading');

  readonly planId = this.route.snapshot.paramMap.get('planId') ?? '';
  readonly verifiedDestination = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('verifiedDestination'))), {
    initialValue: this.route.snapshot.queryParamMap.get('verifiedDestination'),
  });
  readonly plan = signal<ReorganizationPlan | null>(null);
  readonly boxes = signal<BoxTreeNode[]>([]);
  readonly selectedStepIds = signal<ReadonlySet<string>>(new Set());
  readonly destinations = signal<ReadonlyMap<string, string>>(new Map());
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly uncertain = signal(false);
  readonly safeToRetry = signal(false);
  readonly announcement = signal('');
  private lastConfirmation: ReorganizationConfirmationRequest | null = null;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const verified = params.get('verifiedDestination');
      if (verified) this.announcement.set('Se ha devuelto el resultado de la comprobación del destino.');
    });
    this.loadPlan();
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (warehouseId) this.boxesService.tree(warehouseId).subscribe({ next: (boxes) => this.boxes.set(boxes), error: () => this.boxes.set([]) });
  }

  loadPlan(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId || !this.planId) { this.loading.set(false); this.error.set('No se pudo identificar el plan o el almacén.'); return; }
    this.loading.set(true);
    this.error.set('');
    this.organizations.get(warehouseId, this.planId).subscribe({
      next: (plan) => { this.loading.set(false); this.setPlan(plan); },
      error: () => { this.loading.set(false); this.error.set('No se pudo cargar el plan. Comprueba el acceso y vuelve a intentarlo.'); },
    });
  }

  currentGroup(plan = this.plan()): ReorganizationGroup | null { return plan ? this.pendingGroups(plan)[0] ?? null : null; }
  pendingGroups(plan: ReorganizationPlan): ReorganizationGroup[] {
    return plan.groups.map((group) => ({ ...group, steps: group.steps.filter((step) => step.status === 'pending') })).filter((group) => group.steps.length > 0);
  }
  conflictSteps(plan = this.plan()): ReorganizationStep[] { return plan?.steps.filter((step) => step.status === 'conflict') ?? []; }
  isReadyToClose(plan: ReorganizationPlan): boolean { return plan.progress.remaining_steps === 0 && plan.summary.conflict_items === 0; }
  isVerified(group: ReorganizationGroup): boolean { return this.verifiedDestination() === group.destination_box.id; }
  pathOf(path: string[]): string { return path.join(' › '); }
  destinationFor(stepId: string): string { return this.destinations().get(stepId) ?? ''; }

  targetBoxes(step: ReorganizationStep): BoxTreeNode[] {
    const currentBoxId = step.current_box?.id ?? step.item?.box_id ?? step.source_box_id;
    return this.boxes().filter((node) => !node.box.deleted_at && node.box.kind === 'normal' && !node.box.is_inbound && node.box.id !== currentBoxId);
  }

  toggleStep(stepId: string): void {
    this.selectedStepIds.update((ids) => { const next = new Set(ids); if (next.has(stepId)) next.delete(stepId); else next.add(stepId); return next; });
  }

  setDestination(stepId: string, destinationId: string): void {
    this.destinations.update((current) => new Map(current).set(stepId, destinationId));
  }

  confirmGroup(group: ReorganizationGroup): void {
    if (this.busy() || this.uncertain()) return;
    const selected = group.steps.filter((step) => this.selectedStepIds().has(step.id)).map((step) => step.id);
    if (!selected.length) return;
    const payload = { confirmation_id: crypto.randomUUID(), selected_step_ids: selected };
    this.lastConfirmation = payload;
    this.sendConfirmation(payload);
  }

  retryConfirmation(): void {
    if (this.lastConfirmation && this.safeToRetry()) this.sendConfirmation(this.lastConfirmation);
  }

  checkConfirmation(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    const payload = this.lastConfirmation;
    if (!warehouseId || !payload || this.busy()) return;
    this.busy.set(true);
    this.organizations.confirmationStatus(warehouseId, this.planId, payload.confirmation_id).subscribe({
      next: (status) => {
        this.busy.set(false);
        this.uncertain.set(false);
        this.safeToRetry.set(false);
        this.lastConfirmation = null;
        this.announcement.set('La confirmación quedó registrada.');
        this.setPlan(status.result.plan);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.safeToRetry.set(true);
          this.error.set('');
        } else {
          this.error.set(isConnectivityFailure(error) ? 'No se pudo consultar el servidor. La confirmación sigue por comprobar.' : 'El servidor no pudo consultar el estado de la confirmación.');
        }
      },
    });
  }

  updateStep(step: ReorganizationStep, payload: ReorganizationStepUpdateRequest): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.organizations.updateStep(warehouseId, this.planId, step.id, payload).subscribe({
      next: (plan) => { this.busy.set(false); this.announcement.set('Paso actualizado.'); this.setPlan(plan); },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(error instanceof HttpErrorResponse && error.status === 409 ? 'El paso cambió mientras lo editabas. Recarga el plan para ver su estado.' : 'No se pudo actualizar el paso. Revisa el destino e inténtalo de nuevo.');
      },
    });
  }

  async undoLast(): Promise<void> {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    const plan = this.plan();
    if (!warehouseId || !plan || this.busy()) return;
    if (!(await this.confirmDialog.confirm({ title: '¿Deshacer el último grupo?', message: 'Solo volverán al origen los artículos que no hayan cambiado después del traslado.', confirmLabel: 'Deshacer grupo', destructive: false }))) return;
    this.busy.set(true);
    this.organizations.undo(warehouseId, plan.id, { undo_id: crypto.randomUUID() }).subscribe({
      next: (result) => { this.busy.set(false); this.announcement.set(`${result.restored_step_ids.length} artículos devueltos; ${result.conflict_step_ids.length} conflictos.`); this.setPlan(result.plan); },
      error: () => { this.busy.set(false); this.error.set('No se pudo deshacer el último grupo.'); },
    });
  }

  closePlan(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId || this.busy()) return;
    this.busy.set(true);
    this.organizations.close(warehouseId, this.planId).subscribe({
      next: (plan) => { this.busy.set(false); this.announcement.set('Organización cerrada.'); this.setPlan(plan); },
      error: (error: unknown) => { this.busy.set(false); this.error.set(error instanceof HttpErrorResponse && error.status === 409 ? 'Quedan pasos pendientes o conflictos por resolver.' : 'No se pudo cerrar el plan.'); },
    });
  }

  async cancelPlan(): Promise<void> {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    const plan = this.plan();
    if (!warehouseId || !plan || this.busy()) return;
    if (!(await this.confirmDialog.confirm({ title: '¿Cancelar la organización?', message: 'Los traslados ya confirmados se conservan. Los pasos pendientes dejarán de formar parte del plan.', itemName: plan.destination_box.name, confirmLabel: 'Cancelar organización' }))) return;
    this.busy.set(true);
    this.organizations.cancel(warehouseId, plan.id).subscribe({
      next: (updated) => { this.busy.set(false); this.setPlan(updated); this.announcement.set('Organización cancelada; los movimientos confirmados se conservan.'); },
      error: () => { this.busy.set(false); this.error.set('No se pudo cancelar la organización.'); },
    });
  }

  private sendConfirmation(payload: ReorganizationConfirmationRequest): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.organizations.confirm(warehouseId, this.planId, payload).subscribe({
      next: (result) => {
        this.busy.set(false);
        this.uncertain.set(false);
        this.safeToRetry.set(false);
        this.lastConfirmation = null;
        this.announcement.set(result.conflict_step_ids.length ? `Traslado registrado con ${result.conflict_step_ids.length} conflictos para revisar.` : `${result.applied_step_ids.length} artículos trasladados.`);
        this.setPlan(result.plan, true);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        if (isConnectivityFailure(error)) {
          this.uncertain.set(true);
          this.safeToRetry.set(false);
          this.checkConfirmation();
        } else {
          this.error.set(error instanceof HttpErrorResponse && error.status === 409 ? 'El plan cambió antes de confirmar. Recarga para revisar los pasos.' : 'El servidor rechazó la confirmación. Revisa el mensaje y el estado del grupo.');
        }
      },
    });
  }

  private setPlan(plan: ReorganizationPlan, moveFocus = false): void {
    const previousGroup = this.currentGroup()?.id;
    const nextGroup = this.pendingGroups(plan)[0];
    this.plan.set(plan);
    if (nextGroup && nextGroup.id !== previousGroup) {
      this.selectedStepIds.set(new Set(nextGroup.steps.map((step) => step.id)));
      if (moveFocus) setTimeout(() => this.groupHeading()?.nativeElement.focus({ preventScroll: false }));
    } else if (!nextGroup) {
      this.selectedStepIds.set(new Set());
    } else {
      const validIds = new Set(nextGroup.steps.map((step) => step.id));
      this.selectedStepIds.update((selected) => new Set([...selected].filter((id) => validIds.has(id))));
    }
    this.destinations.update((current) => {
      const next = new Map(current);
      for (const step of plan.steps) if (!next.has(step.id)) next.set(step.id, step.destination_box_id);
      return next;
    });
  }
}
