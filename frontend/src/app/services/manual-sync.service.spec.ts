import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ManualSyncService } from './manual-sync.service';
import { NotificationService } from './notification.service';
import { SyncService } from './sync.service';
import { WarehouseService } from './warehouse.service';

const SUMMARY = { queueCountBefore: 2, queueCountAfter: 0, applied: 2, skipped: 0, rejected: 0, conflicts: 0, lastSeq: 0 };

describe('ManualSyncService', () => {
  let service: ManualSyncService;
  let sync: SyncService;
  let warehouses: WarehouseService;
  let notifications: NotificationService;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    TestBed.configureTestingModule({ providers: [...provideCommonTestProviders()] });
    service = TestBed.inject(ManualSyncService);
    sync = TestBed.inject(SyncService);
    warehouses = TestBed.inject(WarehouseService);
    notifications = TestBed.inject(NotificationService);
    warehouses.selectedWarehouseId.set('wh-test');
  });

  afterEach(() => vi.restoreAllMocks());

  it('lets a contributor push the queue without the administrator pull', async () => {
    warehouses.selectedWarehouseRole.set('contributor');
    vi.spyOn(sync, 'isOnline').mockReturnValue(true);
    const syncNow = vi.spyOn(sync, 'syncNow').mockResolvedValue(SUMMARY);
    const success = vi.spyOn(notifications, 'success');

    expect(await service.run()).toBe(true);
    expect(syncNow).toHaveBeenCalledWith('wh-test', false);
    expect(success).toHaveBeenCalledWith('Sincronización completada.');
    expect(service.syncing()).toBe(false);
  });

  it('pulls too for administrators and reports what is still pending', async () => {
    warehouses.selectedWarehouseRole.set('administrator');
    vi.spyOn(sync, 'isOnline').mockReturnValue(true);
    const syncNow = vi.spyOn(sync, 'syncNow').mockResolvedValue({ ...SUMMARY, queueCountAfter: 1 });
    const success = vi.spyOn(notifications, 'success');

    await service.run();
    expect(syncNow).toHaveBeenCalledWith('wh-test', true);
    expect(success).toHaveBeenCalledWith('Sincronización completada. Siguen pendientes: 1.');
  });

  it('keeps the queue after a rejected sync', async () => {
    vi.spyOn(sync, 'isOnline').mockReturnValue(true);
    vi.spyOn(sync, 'syncNow').mockRejectedValue(new Error('Forbidden'));
    const refresh = vi.spyOn(sync, 'refreshPendingCount').mockResolvedValue(2);
    const error = vi.spyOn(notifications, 'error');

    expect(await service.run()).toBe(false);
    expect(refresh).toHaveBeenCalledWith('wh-test');
    expect(error).toHaveBeenCalledWith('No se pudo sincronizar. Los cambios pendientes se conservan.');
  });

  it('reports stale commands discarded after permanent item deletion', async () => {
    vi.spyOn(sync, 'isOnline').mockReturnValue(true);
    vi.spyOn(sync, 'syncNow').mockResolvedValue({ ...SUMMARY, rejected: 2 });
    const success = vi.spyOn(notifications, 'success');

    expect(await service.run()).toBe(true);
    expect(success).toHaveBeenCalledWith(
      'Sincronización completada. Se descartaron 2 cambios porque sus artículos ya se habían eliminado definitivamente.',
    );
  });

  it('does not present an offline attempt as sent', async () => {
    vi.spyOn(sync, 'isOnline').mockReturnValue(false);
    const syncNow = vi.spyOn(sync, 'syncNow');
    const error = vi.spyOn(notifications, 'error');

    expect(await service.run()).toBe(false);
    expect(syncNow).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('Sin conexión: los cambios siguen pendientes.');
  });
});
