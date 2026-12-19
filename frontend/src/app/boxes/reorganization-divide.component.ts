import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin } from 'rxjs';
import { Box, BoxItem, BoxService } from '../services/box.service';
import { ReorganizationPlan, ReorganizationService } from '../services/reorganization.service';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';

@Component({
  selector: 'app-reorganization-divide',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="rd" aria-labelledby="rd-title">
      <a class="rd__back" [routerLink]="['/app/boxes', boxId]">‹ Volver a {{ box()?.name || 'la caja' }}</a>
      <header>
        <p class="rd__eyebrow">{{ box()?.name || 'Caja' }}</p>
        <h1 id="rd-title">Dividir caja</h1>
        <p>La caja nueva quedará junto a la original. Los artículos solo cambiarán de caja cuando confirmes cada traslado.</p>
      </header>

      @if (loading()) { <p role="status" class="rd__status">Cargando artículos directos…</p> }
      @if (error()) { <p role="alert" class="rd__error">{{ error() }}</p> }
      @if (activePlan(); as plan) {
        <section class="rd__active">
          <h2>Ya hay una organización en curso</h2>
          <p>Continúa ese plan o cancélalo antes de crear otro.</p>
          <a mwButton="primary" [routerLink]="['/app/reorganization', plan.id]">Continuar organización</a>
        </section>
      } @else if (box() && !loading()) {
        <form class="rd__layout" (submit)="$event.preventDefault(); createPlan()">
          <section class="rd__form-card" aria-labelledby="rd-destination-title">
            <h2 id="rd-destination-title">Caja nueva</h2>
            <label class="rd__field">
              <span>Nombre de la caja <span aria-hidden="true">*</span></span>
              <input aria-label="Nombre de la caja" maxlength="120" required [value]="name()" (input)="name.set($any($event.target).value)" />
            </label>
            <label class="rd__field">
              <span>Ubicación física <span class="rd__optional">(opcional)</span></span>
              <input aria-label="Ubicación física" maxlength="255" [value]="physicalLocation()" (input)="physicalLocation.set($any($event.target).value)" />
            </label>
            <div class="rd__selection-summary" aria-live="polite">
              <strong>{{ selectedIds().size }} seleccionados</strong>
              <span>Máximo 200 por organización.</span>
            </div>
            @if (selectedIds().size > 200) { <p class="rd__error">Reduce la selección a 200 artículos o menos.</p> }
            <div class="rd__form-actions">
              <a mwButton="secondary" [routerLink]="['/app/boxes', boxId]">Cancelar</a>
              <button type="submit" mwButton="primary" [disabled]="!name().trim() || selectedIds().size === 0 || selectedIds().size > 200 || busy()">
                {{ busy() ? 'Creando…' : 'Crear plan' }}
              </button>
            </div>
          </section>

          <section class="rd__items-card" aria-labelledby="rd-items-title">
            <div class="rd__items-heading">
              <div><h2 id="rd-items-title">Artículos directamente en {{ box()?.name }}</h2><p>Las subcajas no se incluyen.</p></div>
              @if (items().length) {
                <button type="button" class="rd__select-all" (click)="toggleAll()">{{ allSelected() ? 'Quitar todos' : 'Seleccionar todos' }}</button>
              }
            </div>
            @if (!items().length) {
              <p class="rd__empty">No hay artículos directos en esta caja.</p>
            } @else {
              <ul class="rd__item-list" aria-label="Artículos directos">
                @for (item of items(); track item.id) {
                  <li>
                    <label class="rd__item">
                      <input type="checkbox" [checked]="selectedIds().has(item.id)" [attr.aria-label]="'Incluir ' + item.name" (change)="toggleItem(item.id)" />
                      @if (item.photo_url) { <img [src]="item.photo_url" alt="" loading="lazy" /> }
                      @else { <span class="rd__photo-placeholder" aria-hidden="true"><mat-icon>inventory_2</mat-icon></span> }
                      <span class="rd__item-name">{{ item.name }}</span>
                    </label>
                  </li>
                }
              </ul>
            }
          </section>
        </form>
      }
    </main>
  `,
  styles: [`
    :host { display: block; }
    .rd { box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 1180px; min-width: 0; margin: 0 auto; padding: var(--mw-space-6); color: var(--mw-color-ink-2); font-family: var(--mw-font-family); }
    .rd__back { color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); text-decoration: none; }
    header h1 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); }
    header > p:last-child { max-width: 680px; margin: var(--mw-space-2) 0 0; color: var(--mw-color-muted); }
    .rd__eyebrow { margin: 0 0 var(--mw-space-1); color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rd__layout { display: grid; grid-template-columns: minmax(280px, 0.8fr) minmax(0, 1.2fr); align-items: start; gap: var(--mw-space-4); }
    .rd__form-card, .rd__items-card, .rd__active { min-width: 0; padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
    .rd__form-card h2, .rd__items-card h2, .rd__active h2 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
    .rd__field { display: grid; gap: var(--mw-space-1); margin-top: var(--mw-space-4); color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
    .rd__field input { box-sizing: border-box; width: 100%; min-height: 44px; padding: var(--mw-space-2) var(--mw-space-3); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); color: var(--mw-color-ink); font: inherit; }
    .rd__optional { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); font-weight: 400; }
    .rd__selection-summary { display: grid; gap: 2px; margin-top: var(--mw-space-4); color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rd__selection-summary strong { color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
    .rd__form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--mw-space-2); margin-top: var(--mw-space-5); }
    .rd__items-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--mw-space-3); }
    .rd__items-heading p, .rd__active p { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
    .rd__select-all { min-height: 40px; padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-accent-strong); font: inherit; font-weight: var(--mw-font-weight-semibold); cursor: pointer; }
    .rd__item-list { display: grid; gap: var(--mw-space-2); max-height: 560px; overflow: auto; margin: var(--mw-space-4) 0 0; padding: 0; list-style: none; }
    .rd__item { display: flex; align-items: center; gap: var(--mw-space-3); min-height: 64px; padding: var(--mw-space-2); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); cursor: pointer; }
    .rd__item input { width: 22px; height: 22px; flex: none; accent-color: var(--mw-color-accent); }
    .rd__item img, .rd__photo-placeholder { display: grid; place-items: center; width: 44px; height: 44px; flex: none; border-radius: var(--mw-radius-md); object-fit: cover; background: var(--mw-color-surface-muted); color: var(--mw-color-subtle); }
    .rd__item-name { min-width: 0; overflow-wrap: anywhere; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
    .rd__empty, .rd__status { color: var(--mw-color-muted); }
    .rd__error { margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }
    .rd__active { display: grid; justify-items: start; gap: var(--mw-space-2); }
    @media (max-width: 767.98px) { .rd { padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); } .rd__layout { grid-template-columns: minmax(0, 1fr); } .rd__item-list { max-height: none; } }
  `],
})
export class ReorganizationDivideComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly boxes = inject(BoxService);
  private readonly organizations = inject(ReorganizationService);
  private readonly warehouses = inject(WarehouseService);
  private readonly notifications = inject(NotificationService);

  readonly boxId = this.route.snapshot.paramMap.get('boxId') ?? '';
  readonly box = signal<Box | null>(null);
  readonly items = signal<BoxItem[]>([]);
  readonly selectedIds = signal<ReadonlySet<string>>(new Set());
  readonly activePlan = signal<ReorganizationPlan | null>(null);
  readonly name = signal('');
  readonly physicalLocation = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly allSelected = () => this.items().length > 0 && this.selectedIds().size === this.items().length;

  constructor() {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId || !this.boxId) {
      this.loading.set(false);
      this.error.set('No se pudo identificar el almacén o la caja.');
      return;
    }
    this.organizations.active(warehouseId).subscribe({
      next: (plan) => {
        if (plan) { this.activePlan.set(plan); this.loading.set(false); return; }
        forkJoin({ box: this.boxes.get(warehouseId, this.boxId), items: this.boxes.listRecursiveItems(warehouseId, this.boxId) }).subscribe({
          next: ({ box, items }) => {
            this.box.set(box);
            this.items.set(items.filter((item) => item.box_id === box.id && !item.deleted_at));
            this.loading.set(false);
            if (box.kind !== 'normal') this.error.set('Solo puedes dividir cajas normales.');
          },
          error: () => { this.loading.set(false); this.error.set('No se pudieron cargar la caja y sus artículos.'); },
        });
      },
      error: () => { this.loading.set(false); this.error.set('No se pudo consultar la organización en curso.'); },
    });
  }

  toggleItem(id: string): void {
    this.selectedIds.update((ids) => {
      const next = new Set(ids);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  toggleAll(): void {
    this.selectedIds.set(this.allSelected() ? new Set() : new Set(this.items().map((item) => item.id)));
  }

  createPlan(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    const box = this.box();
    const selected = [...this.selectedIds()];
    const name = this.name().trim();
    if (!warehouseId || !box || box.kind !== 'normal' || !name || !selected.length || selected.length > 200 || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.organizations.divide(warehouseId, {
      request_id: crypto.randomUUID(),
      source_box_id: box.id,
      name,
      physical_location: this.physicalLocation().trim() || null,
      item_ids: selected,
    }).subscribe({
      next: (plan) => {
        this.busy.set(false);
        this.notifications.success('Plan de organización creado.');
        void this.router.navigate(['/app/reorganization', plan.id]);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.error.set('Ya existe una organización en curso en este almacén. Vuelve a Cajas para continuarla o cancelarla.');
        } else if (error instanceof HttpErrorResponse && error.status === 422) {
          this.error.set('Revisa el nombre y la selección: se permiten hasta 200 artículos directos de la caja.');
        } else {
          this.error.set('No se pudo crear el plan. Comprueba la conexión e inténtalo de nuevo.');
        }
      },
    });
  }
}
