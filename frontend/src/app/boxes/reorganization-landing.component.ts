import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { BoxService, BoxTreeNode } from '../services/box.service';
import { ReorganizationPlan, ReorganizationService } from '../services/reorganization.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';

@Component({
  selector: 'app-reorganization-landing',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="rl" aria-labelledby="rl-title">
      <a class="rl__back" routerLink="/app/boxes">‹ Volver a Cajas</a>
      <header>
        <h1 id="rl-title">Organizar cajas</h1>
        <p>Elige una caja normal. Sus artículos directos se podrán mover a una caja hermana.</p>
      </header>
      @if (error()) { <p role="alert" class="rl__error">{{ error() }}</p> }
      @if (activePlan(); as plan) {
        <section class="rl__active" aria-labelledby="rl-active-title">
          <div>
            <h2 id="rl-active-title">Organización en curso</h2>
            <p>{{ plan.progress.completed_steps }} de {{ plan.progress.total_steps }} artículos confirmados.</p>
          </div>
          <a mwButton="primary" [routerLink]="['/app/reorganization', plan.id]">Continuar</a>
        </section>
      } @else if (loaded()) {
        <ul class="rl__boxes" aria-label="Cajas que puedes dividir">
          @for (node of eligibleBoxes(); track node.box.id) {
            <li>
              <a class="rl__box" [routerLink]="['/app/reorganization/divide', node.box.id]">
                <span class="rl__box-icon"><mat-icon aria-hidden="true">inventory_2</mat-icon></span>
                <span class="rl__box-copy">
                  <strong>{{ node.box.name }}</strong>
                  <small>{{ node.total_items_recursive }} artículos · código {{ node.box.short_code }}</small>
                </span>
                <span class="rl__cta">Dividir caja</span>
              </a>
            </li>
          } @empty {
            <li class="rl__empty">No hay cajas normales disponibles para dividir.</li>
          }
        </ul>
      } @else {
        <p class="rl__loading" role="status">Cargando cajas…</p>
      }
    </main>
  `,
  styles: [`
    :host { display: block; }
    .rl { box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 1000px; min-width: 0; margin: 0 auto; padding: var(--mw-space-6); color: var(--mw-color-ink-2); font-family: var(--mw-font-family); }
    .rl__back { color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); text-decoration: none; }
    header h1 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); }
    header p { margin: var(--mw-space-2) 0 0; color: var(--mw-color-muted); }
    .rl__boxes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); gap: var(--mw-space-3); margin: 0; padding: 0; list-style: none; }
    .rl__box { display: flex; align-items: center; gap: var(--mw-space-3); min-height: 76px; padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); color: inherit; text-decoration: none; }
    .rl__box:hover, .rl__box:focus-visible { border-color: var(--mw-color-accent); outline-color: var(--mw-color-focus); }
    .rl__box-icon { display: grid; place-items: center; width: 40px; height: 40px; flex: none; border-radius: var(--mw-radius-md); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }
    .rl__box-copy { display: grid; flex: 1; min-width: 0; gap: 4px; }
    .rl__box-copy strong, .rl__box-copy small { overflow-wrap: anywhere; }
    .rl__box-copy strong { color: var(--mw-color-ink); }
    .rl__cta { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); white-space: nowrap; }
    .rl__box:focus-visible .rl__cta { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    .rl__box-copy small, .rl__empty, .rl__loading { color: var(--mw-color-muted); }
    .rl__active { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--mw-space-3); padding: var(--mw-space-4); border: 1px solid var(--mw-color-accent); border-radius: var(--mw-radius-lg); background: var(--mw-color-accent-tint); }
    .rl__active h2 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
    .rl__active p { margin: var(--mw-space-1) 0 0; }
    .rl__error { margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }
    @media (max-width: 599.98px) { .rl { padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); } .rl__box { align-items: flex-start; flex-wrap: wrap; } .rl__cta { margin-left: 52px; } }
  `],
})
export class ReorganizationLandingComponent {
  private readonly boxes = inject(BoxService);
  private readonly organizations = inject(ReorganizationService);
  private readonly warehouses = inject(WarehouseService);

  readonly activePlan = signal<ReorganizationPlan | null>(null);
  readonly nodes = signal<BoxTreeNode[]>([]);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly eligibleBoxes = () => this.nodes().filter((node) => !node.box.deleted_at && node.box.kind === 'normal');

  constructor() {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId) {
      this.error.set('Selecciona un almacén para organizar sus cajas.');
      return;
    }
    this.organizations.active(warehouseId).subscribe({
      next: (plan) => {
        this.activePlan.set(plan);
        if (plan) { this.loaded.set(true); return; }
        this.boxes.tree(warehouseId).subscribe({
          next: (nodes) => { this.nodes.set(nodes); this.loaded.set(true); },
          error: () => { this.error.set('No se pudieron cargar las cajas.'); this.loaded.set(true); },
        });
      },
      error: () => { this.error.set('No se pudo consultar la organización en curso.'); this.loaded.set(true); },
    });
  }
}
