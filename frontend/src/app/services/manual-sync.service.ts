import { Injectable, inject, signal } from '@angular/core';

import { NotificationService } from './notification.service';
import { SyncService } from './sync.service';
import { WarehouseService } from './warehouse.service';

/**
 * Manual sync shared by the sync indicator and Home's pull-to-sync: sends the queue (and pulls for
 * administrators, the only role the pull endpoint accepts), then reports the result in a toast.
 */
@Injectable({ providedIn: 'root' })
export class ManualSyncService {
  private readonly syncService = inject(SyncService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);

  readonly syncing = signal(false);

  /** Returns true when the sync ran to completion. */
  async run(): Promise<boolean> {
    const warehouseId = this.warehouseService.selectedWarehouseId();
    if (!warehouseId || this.syncing()) return false;
    if (!this.syncService.isOnline()) {
      this.notificationService.error('Sin conexión: los cambios siguen pendientes.');
      return false;
    }
    this.syncing.set(true);
    try {
      const summary = await this.syncService.syncNow(warehouseId, this.warehouseService.isSelectedWarehouseAdministrator());
      const messages = ['Sincronización completada.'];
      if (summary.rejected > 0) {
        messages.push(
          summary.rejected === 1
            ? 'Se descartó 1 cambio porque el artículo ya se había eliminado definitivamente.'
            : `Se descartaron ${summary.rejected} cambios porque sus artículos ya se habían eliminado definitivamente.`,
        );
      }
      if (summary.queueCountAfter > 0) messages.push(`Siguen pendientes: ${summary.queueCountAfter}.`);
      this.notificationService.success(messages.join(' '));
      return true;
    } catch {
      await this.syncService.refreshPendingCount(warehouseId);
      this.notificationService.error('No se pudo sincronizar. Los cambios pendientes se conservan.');
      return false;
    } finally {
      this.syncing.set(false);
    }
  }
}
