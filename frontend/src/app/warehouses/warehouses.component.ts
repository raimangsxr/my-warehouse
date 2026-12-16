import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { APP_VERSION } from '../core/app-version';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { SyncService } from '../services/sync.service';
import { WarehouseOverview, WarehouseService } from '../services/warehouse.service';
import { ROLE_LABELS } from '../shell/navigation';
import { MwButtonDirective } from '../ui/button.directive';
import { MwStatusBadgeComponent } from '../ui/status-badge.component';
import { WarehouseDeleteDialogComponent, WarehouseDeleteDialogData } from './warehouse-delete-dialog.component';

@Component({
  selector: 'app-warehouses',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MwButtonDirective,
    MwStatusBadgeComponent,
  ],
  template: `
    <div class="wh">
      <header class="wh__header">
        <h1 class="wh__title">Almacenes</h1>
        <p class="wh__subtitle">Cambia de almacén o elige en cuál entras por defecto.</p>
      </header>

      @if (loadingOverview) {
        <mat-progress-bar mode="indeterminate" />
      }
      @if (errorMessage) {
        <p class="wh__error" role="alert">{{ errorMessage }}</p>
      }

      @if (warehouses.length) {
        <div class="wh__grid">
          @for (warehouse of warehouses; track warehouse.id) {
            <article class="wh__card" [class.wh__card--active]="isActive(warehouse)" [attr.aria-labelledby]="'wh-name-' + warehouse.id">
              <div class="wh__heading">
                <span class="wh__icon" aria-hidden="true"><mat-icon>warehouse</mat-icon></span>
                <div class="wh__heading-text">
                  <h2 class="wh__name" [id]="'wh-name-' + warehouse.id">{{ warehouse.name }}</h2>
                  <div class="wh__badges">
                    <mw-status-badge>{{ roleLabel(warehouse.role) }}</mw-status-badge>
                    @if (isActive(warehouse)) {
                      <mw-status-badge tone="info">Activo</mw-status-badge>
                    }
                    @if (isDefault(warehouse)) {
                      <mw-status-badge tone="warning">Predeterminado</mw-status-badge>
                    }
                  </div>
                </div>
              </div>

              <dl class="wh__metrics" aria-label="Resumen del almacén">
                <div><dt>Artículos</dt><dd>{{ warehouse.active_item_count ?? 0 }}</dd></div>
                <div><dt>Unidades</dt><dd>{{ warehouse.stock_unit_count ?? 0 }}</dd></div>
                <div><dt>Cajas</dt><dd>{{ warehouse.active_box_count ?? 0 }}</dd></div>
                <div><dt>Lotes abiertos</dt><dd>{{ warehouse.open_batch_count ?? 0 }}</dd></div>
              </dl>

              <section class="wh__members" [attr.aria-label]="'Acceso a ' + warehouse.name">
                <p class="wh__members-title"><span>Acceso</span><span>{{ warehouse.member_count ?? 0 }} miembros</span></p>
                <ul class="wh__member-list">
                  @for (member of warehouse.members || []; track member.user_id) {
                    <li class="wh__member">
                      <span class="wh__member-name">
                        {{ member.display_name || member.email || 'Usuario' }}
                        @if (member.email && member.display_name) {
                          <small>{{ member.email }}</small>
                        }
                      </span>
                      <span class="wh__member-role">{{ roleLabel(member.role) }}</span>
                    </li>
                  }
                </ul>
              </section>

              <div class="wh__actions">
                <button type="button" mwButton="primary" size="sm" (click)="openWarehouse(warehouse.id)" [disabled]="isActive(warehouse)">
                  {{ isActive(warehouse) ? 'Abierto' : 'Abrir' }}
                </button>
                <button type="button" mwButton="secondary" size="sm" (click)="markDefault(warehouse)" [loading]="settingDefaultId === warehouse.id" [disabled]="isDefault(warehouse) || settingDefaultId === warehouse.id">
                  <mat-icon aria-hidden="true">star</mat-icon>{{ isDefault(warehouse) ? 'Predeterminado' : 'Marcar por defecto' }}
                </button>
                @if (warehouse.role === 'administrator') {
                  <button type="button" mwButton="ghost" size="sm" (click)="inviteTo(warehouse)" [attr.aria-label]="'Invitar a ' + warehouse.name">
                    <mat-icon aria-hidden="true">person_add</mat-icon>Invitar
                  </button>
                  <button type="button" mwButton="danger" size="sm" [disabled]="!isOnline || deletingWarehouseId === warehouse.id" [loading]="deletingWarehouseId === warehouse.id" (click)="confirmDeleteWarehouse(warehouse)">
                    Eliminar
                  </button>
                }
              </div>
            </article>
          }
        </div>
      } @else if (!loadingOverview) {
        <p class="wh__empty">No tienes almacenes todavía. Crea el primero para empezar.</p>
      }

      @if (administratorWarehouses.length) {
        <p class="wh__hint">
          <mat-icon aria-hidden="true">info</mat-icon>
          <span>Invita desde <strong>Miembros</strong>: abre el almacén y genera allí la invitación con su enlace.</span>
        </p>
      }

      @if (canCreateWarehouse()) {
        <section class="wh__create" aria-labelledby="wh-create-title">
          <div>
            <h2 class="wh__create-title" id="wh-create-title">Crear almacén</h2>
            <p class="wh__create-text">Serás Administrador del nuevo almacén.</p>
          </div>
          <form [formGroup]="form" (ngSubmit)="createWarehouse()" class="wh__create-form">
            <mat-form-field class="wh__create-field">
              <mat-label>Nombre</mat-label>
              <mat-icon matPrefix>inventory_2</mat-icon>
              <input matInput formControlName="name" maxlength="120" />
            </mat-form-field>
            <button type="submit" mwButton="primary" class="wh__create-submit" [loading]="loading" [disabled]="loading || form.invalid">Crear almacén</button>
          </form>
        </section>
      }

      <footer class="wh__version">Versión {{ appVersion }}</footer>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .wh {
      box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 1120px; min-width: 0; margin: 0 auto;
      padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
    }
    .wh__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
    .wh__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
    .wh__error { margin: 0; color: var(--mw-color-danger); }
    .wh__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: var(--mw-space-4); }
    .wh__card { display: grid; align-content: start; gap: var(--mw-space-4); min-width: 0; padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
    .wh__card--active { border-color: var(--mw-color-accent); box-shadow: inset 0 0 0 1px var(--mw-color-accent); }
    .wh__heading { display: flex; align-items: flex-start; gap: var(--mw-space-3); }
    .wh__icon { display: inline-grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: var(--mw-radius-md); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }
    .wh__heading-text { min-width: 0; }
    .wh__name { margin: 0 0 var(--mw-space-1); color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); overflow-wrap: anywhere; }
    .wh__badges { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); }
    .wh__metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--mw-space-2); margin: 0; }
    .wh__metrics div { display: grid; gap: 2px; padding: var(--mw-space-2) var(--mw-space-1); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); text-align: center; }
    .wh__metrics dt { order: 2; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
    .wh__metrics dd { order: 1; margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); font-weight: var(--mw-font-weight-semibold); font-variant-numeric: tabular-nums; }
    .wh__members { display: grid; gap: var(--mw-space-2); }
    .wh__members-title { display: flex; justify-content: space-between; margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .wh__members-title span:first-child { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
    .wh__member-list { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
    .wh__member { display: flex; align-items: baseline; justify-content: space-between; gap: var(--mw-space-2); min-width: 0; font-size: var(--mw-font-size-sm); }
    .wh__member-name { min-width: 0; overflow-wrap: anywhere; }
    .wh__member-name small { display: block; color: var(--mw-color-muted); }
    .wh__member-role { flex: none; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
    .wh__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
    .wh__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
    .wh__empty { margin: 0; color: var(--mw-color-muted); }
    .wh__hint { display: flex; align-items: flex-start; gap: var(--mw-space-2); margin: 0; padding: var(--mw-space-3) var(--mw-space-4); border-radius: var(--mw-radius-md); background: var(--mw-color-accent-tint); color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); }
    .wh__hint .mat-icon { flex: none; width: 18px; height: 18px; font-size: 18px; color: var(--mw-color-accent-strong); }
    .wh__create { display: grid; gap: var(--mw-space-3); padding: var(--mw-space-5); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
    .wh__create-title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
    .wh__create-text { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .wh__create-form { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0 var(--mw-space-3); }
    .wh__create-field { flex: 1 1 260px; min-width: 0; }
    .wh__create-submit { margin-top: 8px; }
    .wh__version { color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); text-align: center; }
    @media (max-width: 599.98px) {
      .wh { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
      .wh__metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .wh__actions > button, .wh__create-submit { flex: 1 1 100%; }
      .wh__create { padding: var(--mw-space-4); }
    }
  `]
})
export class WarehousesComponent implements OnInit {
  loading = false;
  loadingOverview = false;
  deletingWarehouseId: string | null = null;
  settingDefaultId: string | null = null;
  errorMessage = '';
  warehouses: WarehouseOverview[] = [];
  readonly appVersion = APP_VERSION;
  readonly canCreateWarehouse = this.warehouseService.canCreateWarehouse;

  readonly form = this.fb.nonNullable.group({ name: ['', [Validators.required, Validators.maxLength(120)]] });

  constructor(
    private readonly fb: FormBuilder,
    private readonly warehouseService: WarehouseService,
    private readonly authService: AuthService,
    private readonly syncService: SyncService,
    private readonly dialog: MatDialog,
    private readonly router: Router,
    private readonly notificationService: NotificationService,
  ) {}

  ngOnInit(): void {
    if (!this.authService.currentUser()) this.authService.me().subscribe({ error: () => undefined });
    this.loadWarehouses();
  }

  get administratorWarehouses(): WarehouseOverview[] { return this.warehouses.filter((warehouse) => warehouse.role === 'administrator'); }
  get isOnline(): boolean { return this.syncService.isOnline(); }
  roleLabel(role: WarehouseOverview['role']): string { return ROLE_LABELS[role]; }
  canDeleteWarehouse(warehouse: WarehouseOverview): boolean { return warehouse.role === 'administrator'; }
  isActive(warehouse: WarehouseOverview): boolean { return warehouse.id === this.warehouseService.selectedWarehouseId(); }
  isDefault(warehouse: WarehouseOverview): boolean { return warehouse.id === this.authService.currentUser()?.default_warehouse_id; }

  createWarehouse(): void {
    if (this.form.invalid || this.loading) return;
    this.loading = true;
    this.errorMessage = '';
    this.warehouseService.create(this.form.controls.name.value).subscribe({
      next: (warehouse) => {
        this.loading = false;
        this.form.reset();
        this.warehouseService.setSelectedWarehouseId(warehouse.id);
        this.authService.me().subscribe({ error: () => undefined });
        this.notificationService.success('Almacén creado.');
        this.router.navigateByUrl('/app/home');
      },
      error: (error: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = error.status === 403 ? 'Solo un Administrador puede crear más almacenes.' : 'No se pudo crear el almacén.';
        this.notificationService.error(this.errorMessage);
      },
    });
  }

  openWarehouse(warehouseId: string): void {
    this.warehouseService.setSelectedWarehouseId(warehouseId);
    this.router.navigateByUrl('/app/home');
  }

  markDefault(warehouse: WarehouseOverview): void {
    if (this.isDefault(warehouse)) return;
    this.settingDefaultId = warehouse.id;
    this.authService.setDefaultWarehouse(warehouse.id).subscribe({
      next: () => { this.settingDefaultId = null; this.notificationService.success(`${warehouse.name} es ahora tu almacén predeterminado.`); },
      error: () => { this.settingDefaultId = null; this.notificationService.error('No se pudo cambiar el almacén predeterminado.'); },
    });
  }

  confirmDeleteWarehouse(warehouse: WarehouseOverview): void {
    if (!this.isOnline) { this.notificationService.error('Necesitas conexión a internet para eliminar un almacén.'); return; }
    this.dialog.open<WarehouseDeleteDialogComponent, WarehouseDeleteDialogData, boolean>(WarehouseDeleteDialogComponent, { width: '520px', data: { warehouseName: warehouse.name } }).afterClosed().subscribe((confirmed) => {
      if (confirmed) this.deleteWarehouse(warehouse);
    });
  }

  /** Invitations live in Miembros: open this warehouse there. */
  inviteTo(warehouse: WarehouseOverview): void {
    this.warehouseService.setSelectedWarehouseId(warehouse.id);
    this.router.navigateByUrl('/app/members');
  }

  private deleteWarehouse(warehouse: WarehouseOverview): void {
    this.deletingWarehouseId = warehouse.id;
    this.warehouseService.delete(warehouse.id, warehouse.name).subscribe({
      next: async () => {
        this.deletingWarehouseId = null;
        if (this.isActive(warehouse)) this.warehouseService.clearSelectedWarehouseId();
        await this.syncService.purgeWarehouse(warehouse.id);
        this.authService.me().subscribe({ error: () => undefined });
        this.notificationService.success('Almacén eliminado correctamente.');
        this.loadWarehouses();
      },
      error: (error: HttpErrorResponse) => { this.deletingWarehouseId = null; this.errorMessage = this.mapDeleteError(error); this.notificationService.error(this.errorMessage); },
    });
  }

  private loadWarehouses(): void {
    this.loadingOverview = true;
    this.warehouseService.overview().subscribe({
      next: (warehouses) => {
        this.loadingOverview = false;
        this.warehouses = warehouses;
      },
      error: () => { this.loadingOverview = false; this.errorMessage = 'No se pudieron cargar los almacenes.'; this.notificationService.error(this.errorMessage); },
    });
  }

  private mapDeleteError(error: HttpErrorResponse): string {
    const detail = typeof error.error?.detail === 'string' ? error.error.detail : '';
    if (detail === 'Confirmation name does not match warehouse name') return 'El nombre de confirmación no coincide.';
    if (detail === 'Cannot delete warehouse while intake batches are processing') return 'No se puede eliminar mientras hay lotes en procesamiento.';
    if (detail === 'Administrator role required') return 'Necesitas el rol Administrador para eliminar el almacén.';
    return 'No se pudo eliminar el almacén.';
  }
}
