import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { SyncService } from './sync.service';
import { configureServiceTest, flushHttp } from '../../testing/test-helpers';

describe('SyncService', () => {
  let service: SyncService;
  let httpMock: ReturnType<typeof configureServiceTest<SyncService>>['httpMock'];

  beforeEach(async () => {
    ({ service, httpMock } = configureServiceTest(SyncService));
    await service.purgeWarehouse('wh-1');
    await service.purgeWarehouse('wh-force-sync');
  });

  afterEach(() => {
    flushHttp(httpMock);
  });

  it('reports online status from navigator', () => {
    expect(service.isOnline()).toBe(true);
  });

  it('returns zero progress when forcing sync offline', async () => {
    vi.spyOn(service, 'isOnline').mockReturnValue(false);

    const summary = await service.forceSync('wh-1');
    expect(summary.applied).toBe(0);
    expect(summary.queueCountBefore).toBe(0);
    expect(summary.queueCountAfter).toBe(0);
    httpMock.expectNone(`${environment.apiBaseUrl}/sync/push`);
  });

  it('enqueues and counts commands per warehouse', async () => {
    await service.enqueueCommand('wh-1', {
      command_id: 'cmd-1',
      type: 'item.update',
      entity_id: 'item-1',
      base_version: 1,
      payload: { name: 'Hammer' }
    });

    expect(await service.getQueueCount('wh-1')).toBe(1);
    expect(await service.getQueueCount('wh-2')).toBe(0);
  });

  it('keeps the reactive pending count in step with the queue', async () => {
    expect(service.pendingCounts()['wh-1']).toBe(0);
    await service.enqueueCommand('wh-1', { command_id: 'cmd-a', type: 'stock.adjust', entity_id: 'item-1', payload: { delta: 1 } });
    await service.enqueueCommand('wh-1', { command_id: 'cmd-b', type: 'item.favorite', entity_id: 'item-1', payload: {} });
    expect(service.pendingCounts()['wh-1']).toBe(2);

    const push = service.pushQueue('wh-1');
    await vi.waitFor(() => httpMock.expectOne(`${environment.apiBaseUrl}/sync/push`).flush({
      applied_command_ids: ['cmd-a'], skipped_command_ids: [], conflicts: []
    }));
    const summary = await push;
    expect(summary.queueCountAfter).toBe(1);
    expect(summary.rejected).toBe(0);
    expect(service.pendingCounts()['wh-1']).toBe(1);
    expect(service.lastSyncAt()['wh-1']).toBeTruthy();

    await service.purgeWarehouse('wh-1');
    expect(service.pendingCounts()['wh-1']).toBe(0);
  });

  it('exposes only the entity references needed to block a box transfer', async () => {
    await service.enqueueCommand('wh-1', {
      command_id: 'box-move',
      type: 'box.move',
      entity_id: 'box-1',
      payload: { new_parent_box_id: 'parent-1' },
    });
    await service.enqueueCommand('wh-1', {
      command_id: 'item-create',
      type: 'item.create',
      entity_id: null,
      payload: { id: 'item-2', box_id: 'box-1' },
    });

    expect(await service.pendingEntityIdGroups('wh-1')).toEqual([
      { entity_ids: ['box-1', 'parent-1'] },
      { entity_ids: ['item-2', 'box-1'] },
    ]);
  });

  it('syncNow sends only the queue for a contributor and announces completion', async () => {
    const synced: string[] = [];
    service.synced$.subscribe((id) => synced.push(id));
    const pull = vi.spyOn(service, 'pull');
    await service.syncNow('wh-1', false);
    expect(pull).not.toHaveBeenCalled();
    expect(synced).toEqual(['wh-1']);
  });

  it('syncNow also pulls for an administrator', async () => {
    const force = vi.spyOn(service, 'forceSync').mockResolvedValue({
      queueCountBefore: 0, queueCountAfter: 0, applied: 0, skipped: 0, rejected: 0, conflicts: 0, lastSeq: 3
    });
    await service.syncNow('wh-1', true);
    expect(force).toHaveBeenCalledWith('wh-1');
  });

  it('tracks the browser connection state', () => {
    window.dispatchEvent(new Event('offline'));
    expect(service.online()).toBe(false);
    expect(service.isOnline()).toBe(false);
    window.dispatchEvent(new Event('online'));
    expect(service.online()).toBe(true);
  });

  it('pulls sync changes for warehouse', async () => {
    await service.getQueueCount('wh-1');
    const pullPromise = service.pull('wh-1');
    const req = await vi.waitFor(() => httpMock.expectOne(
      (request) => request.url === `${environment.apiBaseUrl}/sync/pull`
    ));
    expect(req.request.params.get('warehouse_id')).toBe('wh-1');
    expect(req.request.params.get('since_seq')).toBe('0');
    req.flush({ changes: [], conflicts: [], last_seq: 42 });

    const response = await pullPromise;
    expect(response.last_seq).toBe(42);
  });

  it('drains pages in order and resumes from the confirmed cursor after failure', async () => {
    const first = service.pull('wh-1');
    await vi.waitFor(() => {
      const req = httpMock.expectOne((request) => request.url.endsWith('/sync/pull'));
      expect(req.request.params.get('since_seq')).toBe('0');
      req.flush({ changes: [{ seq: 500 }], conflicts: [], last_seq: 500, has_more: true });
    });
    await vi.waitFor(() => {
      const req = httpMock.expectOne((request) => request.url.endsWith('/sync/pull'));
      expect(req.request.params.get('since_seq')).toBe('500');
      req.flush({}, { status: 503, statusText: 'Unavailable' });
    });
    await expect(first).rejects.toBeTruthy();

    const resumed = service.pull('wh-1');
    await vi.waitFor(() => {
      const req = httpMock.expectOne((request) => request.url.endsWith('/sync/pull'));
      expect(req.request.params.get('since_seq')).toBe('500');
      req.flush({ changes: [{ seq: 501 }], conflicts: [], last_seq: 501, has_more: false });
    });
    expect((await resumed).changes).toEqual([{ seq: 501 }]);
  });

  it('drains multiple pages and accepts a response without has_more', async () => {
    const pending = service.pull('wh-1');
    for (const [cursor, next, hasMore] of [[0, 500, true], [500, 1000, true], [1000, 1001, false]] as const) {
      await vi.waitFor(() => {
        const req = httpMock.expectOne((request) => request.url.endsWith('/sync/pull'));
        expect(req.request.params.get('since_seq')).toBe(String(cursor));
        req.flush({ changes: [{ seq: next }], conflicts: [], last_seq: next, has_more: hasMore });
      });
    }
    expect((await pending).changes.map((change) => change['seq'])).toEqual([500, 1000, 1001]);

    const oldBackend = service.pull('wh-1');
    await vi.waitFor(() => {
      const req = httpMock.expectOne((request) => request.url.endsWith('/sync/pull'));
      expect(req.request.params.get('since_seq')).toBe('1001');
      req.flush({ changes: [], conflicts: [], last_seq: 1001 });
    });
    expect((await oldBackend).has_more).toBeUndefined();
    httpMock.expectNone((request) => request.url.endsWith('/sync/pull'));
  });

  it('limits one pull to ten pages and resumes on the next action', async () => {
    const pending = service.pull('wh-1');
    for (let page = 1; page <= 10; page++) {
      await vi.waitFor(() => {
        const req = httpMock.expectOne((request) => request.url.endsWith('/sync/pull'));
        expect(req.request.params.get('since_seq')).toBe(String(page - 1));
        req.flush({ changes: [{ seq: page }], conflicts: [], last_seq: page, has_more: true });
      });
    }
    const result = await pending;
    expect(result.has_more).toBe(true);
    expect(result.changes).toHaveLength(10);
    httpMock.expectNone((request) => request.url.endsWith('/sync/pull'));

    const continuation = service.pull('wh-1');
    await vi.waitFor(() => {
      const req = httpMock.expectOne((request) => request.url.endsWith('/sync/pull'));
      expect(req.request.params.get('since_seq')).toBe('10');
      req.flush({ changes: [], conflicts: [], last_seq: 10, has_more: false });
    });
    await continuation;
  });

  it('purgeWarehouse clears queued commands', async () => {
    await service.purgeWarehouse('wh-1');
    await service.enqueueCommand('wh-1', {
      command_id: 'cmd-purge',
      type: 'item.update',
      entity_id: 'item-1',
      base_version: 1,
      payload: { name: 'Hammer' }
    });
    expect(await service.getQueueCount('wh-1')).toBe(1);

    await service.purgeWarehouse('wh-1');
    expect(await service.getQueueCount('wh-1')).toBe(0);
  });

  it('resolveConflict posts resolution then pulls', async () => {
    const resolvePromise = service.resolveConflict('wh-1', 'conflict-1', 'keep_server');
    const resolveReq = await vi.waitFor(() => httpMock.expectOne(`${environment.apiBaseUrl}/sync/resolve`));
    expect(resolveReq.request.method).toBe('POST');
    expect(resolveReq.request.body).toEqual({
      warehouse_id: 'wh-1',
      conflict_id: 'conflict-1',
      resolution: 'keep_server',
      payload: {}
    });
    resolveReq.flush({});

    const pullReq = await vi.waitFor(() => httpMock.expectOne(
      (request) => request.url === `${environment.apiBaseUrl}/sync/pull`
    ));
    expect(pullReq.request.params.get('warehouse_id')).toBe('wh-1');
    pullReq.flush({ changes: [], conflicts: [], last_seq: 10 });

    await resolvePromise;
  });

  it('resolveConflict posts keep_client then pulls', async () => {
    const resolvePromise = service.resolveConflict('wh-1', 'conflict-2', 'keep_client');
    const resolveReq = await vi.waitFor(() => httpMock.expectOne(`${environment.apiBaseUrl}/sync/resolve`));
    expect(resolveReq.request.body).toEqual({
      warehouse_id: 'wh-1',
      conflict_id: 'conflict-2',
      resolution: 'keep_client',
      payload: {}
    });
    resolveReq.flush({});

    const pullReq = await vi.waitFor(() => httpMock.expectOne(
      (request) => request.url === `${environment.apiBaseUrl}/sync/pull`
    ));
    expect(pullReq.request.params.get('warehouse_id')).toBe('wh-1');
    pullReq.flush({ changes: [], conflicts: [], last_seq: 11 });

    await resolvePromise;
  });

  it('forceSync online pushes queued commands then pulls', async () => {
    const warehouseId = 'wh-force-sync';
    await service.enqueueCommand(warehouseId, {
      command_id: 'cmd-sync',
      type: 'item.update',
      entity_id: 'item-1',
      base_version: 1,
      payload: { name: 'Updated' }
    });

    const syncPromise = service.forceSync(warehouseId);

    await vi.waitFor(() => {
      const pushReq = httpMock.expectOne(`${environment.apiBaseUrl}/sync/push`);
      expect(pushReq.request.body).toMatchObject({
        warehouse_id: warehouseId,
        commands: [
          expect.objectContaining({
            command_id: 'cmd-sync',
            type: 'item.update',
            entity_id: 'item-1'
          })
        ]
      });
      pushReq.flush({
        applied_command_ids: ['cmd-sync'],
        skipped_command_ids: [],
        conflicts: []
      });
    });

    await vi.waitFor(() => {
      const pullReq = httpMock.expectOne(
        (request) => request.url === `${environment.apiBaseUrl}/sync/pull`
      );
      expect(pullReq.request.params.get('warehouse_id')).toBe(warehouseId);
      pullReq.flush({ changes: [], conflicts: [], last_seq: 99 });
    });

    const summary = await syncPromise;
    expect(summary.applied).toBe(1);
    expect(summary.queueCountBefore).toBe(1);
    expect(summary.queueCountAfter).toBe(0);
    expect(summary.lastSeq).toBe(99);
  });

  it('pushQueue sends two contributor commands without pull and removes confirmed commands', async () => {
    await service.enqueueCommand('wh-1', { command_id: 'stock-1', type: 'stock.adjust', entity_id: 'item-1', payload: { delta: 1 } });
    await service.enqueueCommand('wh-1', { command_id: 'favorite-1', type: 'item.favorite', entity_id: 'item-1', payload: {} });
    const pending = service.pushQueue('wh-1');
    await vi.waitFor(() => {
      const req = httpMock.expectOne(`${environment.apiBaseUrl}/sync/push`);
      expect(req.request.body.commands.map((command: { type: string }) => command.type).sort()).toEqual(['item.favorite', 'stock.adjust']);
      req.flush({ applied_command_ids: ['stock-1', 'favorite-1'], skipped_command_ids: [], conflicts: [], last_seq: 10 });
    });
    const result = await pending;
    expect(result.applied).toBe(2);
    expect(result.queueCountAfter).toBe(0);
    httpMock.expectNone((request) => request.url.includes('/sync/pull'));
  });

  it('removes permanently rejected commands and reports the count', async () => {
    await service.enqueueCommand('wh-1', { command_id: 'old-item-1', type: 'item.update', entity_id: 'item-purged', payload: {} });
    const pending = service.pushQueue('wh-1');
    await vi.waitFor(() => {
      httpMock.expectOne(`${environment.apiBaseUrl}/sync/push`).flush({
        applied_command_ids: [], skipped_command_ids: [], rejected_command_ids: ['old-item-1'], conflicts: [], last_seq: 10
      });
    });
    const summary = await pending;
    expect(summary.rejected).toBe(1);
    expect(summary.queueCountAfter).toBe(0);
  });

  it('purge changes remove matching queued item commands and cached conflicts without resetting the cursor', async () => {
    const warehouseId = 'wh-purge-pull';
    const pullingInitial = service.pull(warehouseId);
    const conflict = {
      id: 'conflict-purged', warehouse_id: warehouseId, command_id: 'conflict-command', entity_type: 'item', entity_id: 'item-purged',
      base_version: 1, server_version: 2, client_payload: {}, status: 'open', created_at: '2026-12-16T10:00:00Z', resolved_at: null
    };
    await vi.waitFor(() => {
      httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/sync/pull`).flush({
        changes: [], conflicts: [conflict], last_seq: 20, has_more: false
      });
    });
    await pullingInitial;
    await service.enqueueCommand(warehouseId, { command_id: 'stale-item', type: 'item.update', entity_id: 'item-purged', payload: {} });
    await service.enqueueCommand(warehouseId, { command_id: 'other-item', type: 'item.update', entity_id: 'item-live', payload: {} });
    expect(await service.listConflicts(warehouseId)).toEqual([conflict]);

    const pulling = service.pull(warehouseId);
    await vi.waitFor(() => {
      httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/sync/pull`).flush({
        changes: [{ entity_type: 'item', entity_id: 'item-purged', action: 'purge' }], conflicts: [], last_seq: 21, has_more: false
      });
    });
    const result = await pulling;
    expect(result.last_seq).toBe(21);
    expect(await service.getQueueCount(warehouseId)).toBe(1);
    expect((await service.listConflicts(warehouseId))).toEqual([]);

    const nextPull = service.pull(warehouseId);
    await vi.waitFor(() => {
      const request = httpMock.expectOne((candidate) => candidate.url === `${environment.apiBaseUrl}/sync/pull`);
      expect(request.request.params.get('since_seq')).toBe('21');
      request.flush({ changes: [], conflicts: [], last_seq: 21, has_more: false });
    });
    expect((await nextPull).last_seq).toBe(21);
  });

  it('pushQueue retains commands when the server rejects the batch', async () => {
    await service.enqueueCommand('wh-1', { command_id: 'stock-rejected', type: 'stock.adjust', entity_id: 'item-1', payload: { delta: 1 } });
    const pending = service.pushQueue('wh-1');
    await vi.waitFor(() => {
      httpMock.expectOne(`${environment.apiBaseUrl}/sync/push`).flush({}, { status: 403, statusText: 'Forbidden' });
    });
    await expect(pending).rejects.toBeTruthy();
    expect(await service.getQueueCount('wh-1')).toBe(1);
    httpMock.expectNone((request) => request.url.includes('/sync/pull'));
  });

});
