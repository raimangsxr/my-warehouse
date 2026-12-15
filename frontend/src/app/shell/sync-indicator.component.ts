import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';

import { NotificationService } from '../services/notification.service';
import { SyncService } from '../services/sync.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { relativeTime } from '../ui/relative-time.pipe';

type SyncState = 'synced' | 'pending' | 'offline';

/** Always-visible sync status: «Al día», «N pendientes» or «Sin conexión», with «Sincronizar ahora». */
@Component({
  selector: 'mw-sync-indicator',
  standalone: true,
  imports: [MatIconModule, MatMenuModule, RouterLink, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      [class]="'mw-sync mw-sync--' + state()"
      [matMenuTriggerFor]="syncMenu"
      [attr.aria-label]="'Estado de sincronización: ' + label()"
    >
      <span class="mw-sync__dot" aria-hidden="true"></span>
      <span class="mw-sync__label">{{ label() }}</span>
    </button>
    <mat-menu #syncMenu="matMenu" xPosition="before" class="mw-sync-menu">
      <div class="mw-sync__panel" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()">
        <div class="mw-sync__head">
          <strong>Sincronización</strong>
          <span>{{ lastSyncLabel() }}</span>
        </div>
        <p class="mw-sync__status" role="status">{{ detail() }}</p>
        <div class="mw-sync__actions">
          <button type="button" mwButton="primary" [loading]="syncing()" [disabled]="!online()" (click)="syncNow()">
            Sincronizar ahora
          </button>
          @if (isAdministrator()) {
            <a mwButton="secondary" routerLink="/app/conflicts" (click)="closeMenu()">Conflictos</a>
          }
        </div>
      </div>
    </mat-menu>
  `,
  styles: [
    `
      :host { display: inline-flex; min-width: 0; }
      .mw-sync {
        display: inline-flex;
        align-items: center;
        gap: var(--mw-space-2);
        min-height: 36px;
        max-width: 100%;
        padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border);
        border-radius: var(--mw-radius-pill);
        background: var(--mw-color-surface);
        color: var(--mw-color-ink-2);
        font: var(--mw-font-weight-semibold) var(--mw-font-size-sm) / 1 var(--mw-font-family);
        cursor: pointer;
        white-space: nowrap;
      }
      @media (pointer: coarse) { .mw-sync { min-height: var(--mw-touch-target); } }
      .mw-sync__label { overflow: hidden; text-overflow: ellipsis; }
      .mw-sync__dot { flex: none; width: 8px; height: 8px; border-radius: var(--mw-radius-pill); background: var(--mw-color-success); }
      .mw-sync--pending { background: var(--mw-color-warning-tint); border-color: var(--mw-color-warning-tint); color: var(--mw-color-warning); }
      .mw-sync--pending .mw-sync__dot { background: var(--mw-color-warning); }
      .mw-sync--offline { background: var(--mw-color-surface-muted); color: var(--mw-color-muted); }
      .mw-sync--offline .mw-sync__dot { background: var(--mw-color-subtle); }
      .mw-sync__panel { display: grid; gap: var(--mw-space-3); width: min(320px, calc(100vw - 56px)); box-sizing: border-box; padding: var(--mw-space-2) var(--mw-space-4); font-family: var(--mw-font-family); }
      .mw-sync__head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--mw-space-2); color: var(--mw-color-ink); }
      .mw-sync__head span { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .mw-sync__status { margin: 0; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); }
      .mw-sync__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .mw-sync__actions [mwButton="primary"] { flex: 1; }
    `,
  ],
})
export class SyncIndicatorComponent {
  private readonly syncService = inject(SyncService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);

  readonly online = this.syncService.online;
  readonly syncing = signal(false);
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;
  private readonly warehouseId = this.warehouseService.selectedWarehouseId;

  readonly pending = computed(() => {
    const id = this.warehouseId();
    return id ? (this.syncService.pendingCounts()[id] ?? 0) : 0;
  });

  readonly state = computed<SyncState>(() => (!this.online() ? 'offline' : this.pending() > 0 ? 'pending' : 'synced'));

  readonly label = computed(() => {
    switch (this.state()) {
      case 'offline':
        return 'Sin conexión';
      case 'pending':
        return this.pending() === 1 ? '1 pendiente' : `${this.pending()} pendientes`;
      default:
        return 'Al día';
    }
  });

  readonly detail = computed(() => {
    const pending = this.pending();
    const changes = pending === 1 ? '1 cambio pendiente' : `${pending} cambios pendientes`;
    if (!this.online()) {
      return pending > 0 ? `Sin conexión: ${changes} se enviarán cuando sincronices.` : 'Sin conexión. Puedes seguir navegando.';
    }
    return pending > 0 ? `Tienes ${changes} de enviar.` : 'No hay cambios pendientes.';
  });

  readonly lastSyncLabel = computed(() => {
    const id = this.warehouseId();
    const last = id ? this.syncService.lastSyncAt()[id] : undefined;
    return last ? `Última: ${relativeTime(last)}` : '';
  });

  private readonly trigger = viewChild(MatMenuTrigger);

  constructor() {
    effect(() => {
      const id = this.warehouseId();
      if (id) void this.syncService.refreshPendingCount(id);
    });
  }

  closeMenu(): void {
    this.trigger()?.closeMenu();
  }

  async syncNow(): Promise<void> {
    const warehouseId = this.warehouseId();
    if (!warehouseId || this.syncing()) return;
    if (!this.syncService.isOnline()) {
      this.notificationService.error('Sin conexión: los cambios siguen pendientes.');
      return;
    }
    this.syncing.set(true);
    try {
      const summary = await this.syncService.syncNow(warehouseId, this.isAdministrator());
      this.notificationService.success(
        summary.queueCountAfter === 0
          ? 'Sincronización completada.'
          : `Sincronización completada. Siguen pendientes: ${summary.queueCountAfter}.`,
      );
    } catch {
      await this.syncService.refreshPendingCount(warehouseId);
      this.notificationService.error('No se pudo sincronizar. Los cambios pendientes se conservan.');
    } finally {
      this.syncing.set(false);
    }
  }
}
