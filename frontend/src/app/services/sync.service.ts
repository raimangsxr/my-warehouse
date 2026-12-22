import { HttpClient } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { BehaviorSubject, Subject, firstValueFrom } from 'rxjs';

import { environment } from '../core/environment';
import { generateUuid } from '../core/uuid';

export interface SyncCommand {
  command_id: string;
  type: string;
  entity_id?: string | null;
  base_version?: number | null;
  payload: Record<string, unknown>;
}

interface QueuedCommandRecord extends SyncCommand {
  warehouse_id: string;
  created_at: string;
}

interface MetaRecord {
  key: string;
  value: string;
}

export interface SyncConflict {
  id: string;
  warehouse_id: string;
  command_id: string;
  entity_type: string;
  entity_id: string;
  base_version: number | null;
  server_version: number | null;
  client_payload: Record<string, unknown>;
  reason?: string | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
}

interface SyncPushResponse {
  applied_command_ids: string[];
  skipped_command_ids: string[];
  rejected_command_ids?: string[];
  conflicts: SyncConflict[];
  last_seq: number;
}

interface SyncPullResponse {
  changes: Array<Record<string, unknown>>;
  conflicts: SyncConflict[];
  last_seq: number;
  has_more?: boolean;
}

export interface SyncSummary {
  queueCountBefore: number;
  queueCountAfter: number;
  applied: number;
  skipped: number;
  rejected: number;
  conflicts: number;
  lastSeq: number;
  hasMore?: boolean;
}

const DB_NAME = 'my-warehouse-offline';
const DB_VERSION = 1;
const COMMANDS_STORE = 'commands';
const META_STORE = 'meta';
const CONFLICTS_STORE = 'conflicts';
const MAX_PULL_PAGES = 10;

@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly dbPromise: Promise<IDBDatabase>;
  private readonly onlineSubject = new BehaviorSubject<boolean>(navigator.onLine);
  private readonly deviceId = this.ensureDeviceId();
  private readonly pendingCountsState = signal<Readonly<Record<string, number>>>({});
  private readonly lastSyncAtState = signal<Readonly<Record<string, string>>>({});
  private readonly syncedSubject = new Subject<string>();

  /** Connection state as reported by the browser. */
  readonly online = signal(navigator.onLine);
  /** Queued offline commands per warehouse id, kept current by every queue change in this service. */
  readonly pendingCounts = this.pendingCountsState.asReadonly();
  /** ISO time of the last successful send per warehouse id, during this session. */
  readonly lastSyncAt = this.lastSyncAtState.asReadonly();
  /** Emits the warehouse id after a sync started from `syncNow` finished. */
  readonly synced$ = this.syncedSubject.asObservable();

  constructor(private readonly http: HttpClient) {
    this.dbPromise = this.openDb();
    window.addEventListener('online', () => this.setOnline(true));
    window.addEventListener('offline', () => this.setOnline(false));
  }

  /** Re-reads the queue length of a warehouse into `pendingCounts`. */
  async refreshPendingCount(warehouseId: string): Promise<number> {
    const count = (await this.listQueuedCommands(warehouseId)).length;
    this.pendingCountsState.update((counts) => ({ ...counts, [warehouseId]: count }));
    return count;
  }

  private setOnline(online: boolean): void {
    this.online.set(online);
    this.onlineSubject.next(online);
  }

  get online$() {
    return this.onlineSubject.asObservable();
  }

  isOnline(): boolean {
    return this.onlineSubject.value;
  }

  async purgeWarehouse(warehouseId: string): Promise<void> {
    const db = await this.dbPromise;
    await this.idbDeleteByIndex(db, COMMANDS_STORE, 'warehouse_id', warehouseId);
    await this.idbDeleteByIndex(db, CONFLICTS_STORE, 'warehouse_id', warehouseId);
    await this.idbDelete(db, META_STORE, `since_seq:${warehouseId}`);
    await this.refreshPendingCount(warehouseId);
  }

  async enqueueCommand(warehouseId: string, command: SyncCommand): Promise<void> {
    const db = await this.dbPromise;
    await this.idbPut<QueuedCommandRecord>(db, COMMANDS_STORE, {
      ...command,
      warehouse_id: warehouseId,
      created_at: new Date().toISOString(),
    });
    await this.refreshPendingCount(warehouseId);
  }

  async getQueueCount(warehouseId: string): Promise<number> {
    return this.refreshPendingCount(warehouseId);
  }

  async listConflicts(warehouseId: string): Promise<SyncConflict[]> {
    const db = await this.dbPromise;
    return this.idbGetAllByIndex<SyncConflict>(db, CONFLICTS_STORE, 'warehouse_id', warehouseId);
  }

  /** Entity references held by this device, grouped by queued command for transfer review. */
  async pendingEntityIdGroups(warehouseId: string): Promise<Array<{ entity_ids: string[] }>> {
    const commands = await this.listQueuedCommands(warehouseId);
    return commands.map((command) => {
      const candidates = [
        command.entity_id,
        command.payload['id'],
        command.payload['box_id'],
        command.payload['parent_box_id'],
        command.payload['new_parent_box_id'],
      ];
      return {
        entity_ids: [...new Set(candidates.filter((value): value is string => typeof value === 'string'))].slice(0, 10),
      };
    });
  }

  async pull(warehouseId: string): Promise<SyncPullResponse> {
    let sinceSeq = await this.getSinceSeq(warehouseId);
    const changes: SyncPullResponse['changes'] = [];
    let response: SyncPullResponse;
    for (let page = 0; page < MAX_PULL_PAGES; page++) {
      response = await firstValueFrom(
        this.http.get<SyncPullResponse>(`${environment.apiBaseUrl}/sync/pull`, {
          params: {
            warehouse_id: warehouseId,
            since_seq: String(sinceSeq),
          },
        })
      );
      changes.push(...response.changes);
      await this.removePurgedItemState(warehouseId, response.changes);
      await this.replaceConflicts(warehouseId, response.conflicts);
      await this.setSinceSeq(warehouseId, response.last_seq);
      sinceSeq = response.last_seq;
      if (!response.has_more) {
        return { ...response, changes };
      }
    }
    return { ...response!, changes };
  }

  /**
   * Manual sync from the navigation indicator: sends the queue and, for administrators, pulls
   * changes too (pull is an administrator endpoint). Screens listening to `synced$` refresh.
   */
  async syncNow(warehouseId: string, includePull: boolean): Promise<SyncSummary> {
    const summary = includePull ? await this.forceSync(warehouseId) : await this.pushQueue(warehouseId);
    this.syncedSubject.next(warehouseId);
    return summary;
  }

  async forceSync(warehouseId: string): Promise<SyncSummary> {
    const pushed = await this.pushQueue(warehouseId);
    if (!this.isOnline()) {
      return pushed;
    }
    const pulled = await this.pull(warehouseId);
    return { ...pushed, conflicts: pulled.conflicts.length, lastSeq: pulled.last_seq, hasMore: pulled.has_more };
  }

  async pushQueue(warehouseId: string): Promise<SyncSummary> {
    const queueBefore = await this.getQueueCount(warehouseId);

    if (!this.isOnline()) {
      return {
        queueCountBefore: queueBefore,
        queueCountAfter: queueBefore,
        applied: 0,
        skipped: 0,
        rejected: 0,
        conflicts: 0,
        lastSeq: await this.getSinceSeq(warehouseId),
      };
    }

    const commands = await this.listQueuedCommands(warehouseId);

    let applied = 0;
    let skipped = 0;
    let rejected = 0;
    let conflicts = 0;

    if (commands.length > 0) {
      const pushResponse = await firstValueFrom(
        this.http.post<SyncPushResponse>(`${environment.apiBaseUrl}/sync/push`, {
          warehouse_id: warehouseId,
          device_id: this.deviceId,
          commands: commands.map((command) => ({
            command_id: command.command_id,
            type: command.type,
            entity_id: command.entity_id,
            base_version: command.base_version,
            payload: command.payload,
          })),
        })
      );

      applied = pushResponse.applied_command_ids.length;
      skipped = pushResponse.skipped_command_ids.length;
      const rejectedCommandIds = pushResponse.rejected_command_ids ?? [];
      rejected = rejectedCommandIds.length;
      conflicts = pushResponse.conflicts.length;

      const removeIds = new Set<string>([
        ...pushResponse.applied_command_ids,
        ...pushResponse.skipped_command_ids,
        ...rejectedCommandIds,
        ...pushResponse.conflicts.map((c) => c.command_id),
      ]);
      await this.removeQueuedCommands([...removeIds]);
      await this.replaceConflicts(warehouseId, pushResponse.conflicts);
    }

    const queueAfter = await this.getQueueCount(warehouseId);
    this.lastSyncAtState.update((times) => ({ ...times, [warehouseId]: new Date().toISOString() }));

    return {
      queueCountBefore: queueBefore,
      queueCountAfter: queueAfter,
      applied,
      skipped,
      rejected,
      conflicts,
      lastSeq: await this.getSinceSeq(warehouseId),
    };
  }

  async resolveConflict(
    warehouseId: string,
    conflictId: string,
    resolution: 'keep_server' | 'keep_client',
    payload: Record<string, unknown> = {}
  ): Promise<void> {
    await firstValueFrom(
      this.http.post(`${environment.apiBaseUrl}/sync/resolve`, {
        warehouse_id: warehouseId,
        conflict_id: conflictId,
        resolution,
        payload,
      })
    );

    await this.pull(warehouseId);
  }

  private async listQueuedCommands(warehouseId: string): Promise<QueuedCommandRecord[]> {
    const db = await this.dbPromise;
    const commands = await this.idbGetAllByIndex<QueuedCommandRecord>(db, COMMANDS_STORE, 'warehouse_id', warehouseId);
    return commands.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  private async removeQueuedCommands(commandIds: string[]): Promise<void> {
    if (commandIds.length === 0) {
      return;
    }
    const db = await this.dbPromise;
    await this.idbDeleteMany(db, COMMANDS_STORE, commandIds);
  }

  private async getSinceSeq(warehouseId: string): Promise<number> {
    const db = await this.dbPromise;
    const record = await this.idbGet<MetaRecord>(db, META_STORE, `since_seq:${warehouseId}`);
    if (!record) {
      return 0;
    }
    const value = Number(record.value);
    return Number.isFinite(value) ? value : 0;
  }

  private async setSinceSeq(warehouseId: string, seq: number): Promise<void> {
    const db = await this.dbPromise;
    await this.idbPut<MetaRecord>(db, META_STORE, {
      key: `since_seq:${warehouseId}`,
      value: String(seq),
    });
  }

  private async replaceConflicts(warehouseId: string, conflicts: SyncConflict[]): Promise<void> {
    const db = await this.dbPromise;
    await this.idbDeleteByIndex(db, CONFLICTS_STORE, 'warehouse_id', warehouseId);
    for (const conflict of conflicts) {
      await this.idbPut<SyncConflict>(db, CONFLICTS_STORE, conflict);
    }
  }

  private async removePurgedItemState(warehouseId: string, changes: Array<Record<string, unknown>>): Promise<void> {
    const purgedItemIds = new Set(
      changes
        .filter((change) => change['entity_type'] === 'item' && change['action'] === 'purge' && typeof change['entity_id'] === 'string')
        .map((change) => change['entity_id'] as string)
    );
    if (purgedItemIds.size === 0) return;

    const db = await this.dbPromise;
    const queued = await this.idbGetAllByIndex<QueuedCommandRecord>(db, COMMANDS_STORE, 'warehouse_id', warehouseId);
    const commandsToRemove = queued
      .filter((command) => {
        const type = command.type.trim().toLowerCase();
        if (!type.startsWith('item.') && type !== 'stock.adjust' && type !== 'stock.set') return false;
        const payloadId = command.payload['id'];
        const itemId = command.entity_id ?? (typeof payloadId === 'string' ? payloadId : null);
        return itemId !== null && purgedItemIds.has(itemId);
      })
      .map((command) => command.command_id);
    await this.idbDeleteMany(db, COMMANDS_STORE, commandsToRemove);

    const conflicts = await this.idbGetAllByIndex<SyncConflict>(db, CONFLICTS_STORE, 'warehouse_id', warehouseId);
    const conflictsToRemove = conflicts
      .filter((conflict) => conflict.entity_type === 'item' && purgedItemIds.has(conflict.entity_id))
      .map((conflict) => conflict.id);
    await this.idbDeleteMany(db, CONFLICTS_STORE, conflictsToRemove);
    await this.refreshPendingCount(warehouseId);
  }

  private ensureDeviceId(): string {
    const key = 'mw_device_id';
    const existing = localStorage.getItem(key);
    if (existing) {
      return existing;
    }
    const created = generateUuid();
    localStorage.setItem(key, created);
    return created;
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(COMMANDS_STORE)) {
          const store = db.createObjectStore(COMMANDS_STORE, { keyPath: 'command_id' });
          store.createIndex('warehouse_id', 'warehouse_id', { unique: false });
          store.createIndex('created_at', 'created_at', { unique: false });
        }

        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains(CONFLICTS_STORE)) {
          const store = db.createObjectStore(CONFLICTS_STORE, { keyPath: 'id' });
          store.createIndex('warehouse_id', 'warehouse_id', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  private idbDelete(db: IDBDatabase, storeName: string, key: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private idbPut<T>(db: IDBDatabase, storeName: string, value: T): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private idbGet<T>(db: IDBDatabase, storeName: string, key: string): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  private idbGetAllByIndex<T>(
    db: IDBDatabase,
    storeName: string,
    indexName: string,
    key: string
  ): Promise<T[]> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const index = tx.objectStore(storeName).index(indexName);
      const req = index.getAll(IDBKeyRange.only(key));
      req.onsuccess = () => resolve((req.result ?? []) as T[]);
      req.onerror = () => reject(req.error);
    });
  }

  private idbDeleteMany(db: IDBDatabase, storeName: string, keys: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const key of keys) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private idbDeleteByIndex(db: IDBDatabase, storeName: string, indexName: string, key: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const index = store.index(indexName);
      const req = index.openCursor(IDBKeyRange.only(key));

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          return;
        }
        store.delete(cursor.primaryKey);
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
