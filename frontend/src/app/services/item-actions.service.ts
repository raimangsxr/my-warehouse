import { Injectable, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subject, firstValueFrom, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { generateUuid } from '../core/uuid';
import { Item, ItemService } from './item.service';
import { NotificationService } from './notification.service';
import { isConnectivityFailure } from './offline-error';
import { SyncService } from './sync.service';

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

/**
 * Resolves (never rejects) with the first value or the error. A rejected promise awaited inside a
 * component zone is reported by zone.js as unhandled even when a try/catch handles it.
 */
function settle<T>(source: Observable<T>): Promise<Settled<T>> {
  return firstValueFrom(
    source.pipe(
      map((value): Settled<T> => ({ ok: true, value })),
      catchError((error: unknown) => of<Settled<T>>({ ok: false, error })),
    ),
  );
}

/** The fields an item action reads; screens pass richer rows (for example box items) and get them back. */
export interface ActionableItem {
  id: string;
  name: string;
  stock: number;
  is_favorite: boolean;
  box_kind: 'normal' | 'medication';
}

/**
 * Item mutations shared by Home, the item detail, the mobile rows and Box detail.
 *
 * Offline rule: only a connectivity failure (status 0) queues a favourite or a normal-item stock
 * command and returns the optimistic item. Medication stock requires a confirmed physical-box
 * operation, so a failed simple adjustment never creates an offline command.
 */
@Injectable({ providedIn: 'root' })
export class ItemActionsService {
  private readonly itemService = inject(ItemService);
  private readonly syncService = inject(SyncService);
  private readonly notificationService = inject(NotificationService);
  private readonly restoredSubject = new Subject<string[]>();

  /** Emits the ids restored from the trash (for example by «Deshacer»), so open lists can reload. */
  readonly restored$ = this.restoredSubject.asObservable();

  /** Toggles the favourite. Resolves to the item to show, or null when nothing changed. */
  async toggleFavorite<T extends ActionableItem>(warehouseId: string, item: T, options: { announce?: boolean } = {}): Promise<T | null> {
    const nextFavorite = !item.is_favorite;
    const commandId = generateUuid();
    const result = await settle(this.itemService.setFavorite(warehouseId, item.id, nextFavorite));
    if (result.ok) {
      if (options.announce) {
        this.notificationService.success(nextFavorite ? `${item.name} marcado como favorito.` : `${item.name} quitado de favoritos.`);
      }
      return { ...item, ...result.value };
    }
    if (!isConnectivityFailure(result.error)) {
      this.notificationService.error('No se pudo actualizar el favorito.');
      return null;
    }
    await this.syncService.enqueueCommand(warehouseId, {
      command_id: commandId,
      type: nextFavorite ? 'item.favorite' : 'item.unfavorite',
      entity_id: item.id,
      payload: {},
    });
    this.notificationService.info('Sin conexión: favorito en cola para sincronizar.');
    return { ...item, is_favorite: nextFavorite };
  }

  /** Adds or removes one unit. Resolves to the item to show, or null when nothing changed. */
  async adjustStock<T extends ActionableItem>(warehouseId: string, item: T, delta: 1 | -1): Promise<T | null> {
    const commandId = generateUuid();
    const result = await settle(this.itemService.adjustStock(warehouseId, item.id, delta, commandId));
    if (result.ok) {
      return { ...item, ...result.value };
    }
    if (!isConnectivityFailure(result.error)) {
      this.notificationService.error('No se pudo ajustar el stock.');
      return null;
    }
    if (item.box_kind !== 'normal') {
      this.notificationService.error('Sin conexión: el ajuste requiere confirmar una caja física.');
      return null;
    }
    await this.syncService.enqueueCommand(warehouseId, {
      command_id: commandId,
      type: 'stock.adjust',
      entity_id: item.id,
      payload: { delta },
    });
    this.notificationService.info('Sin conexión: ajuste de stock en cola para sincronizar.');
    return { ...item, stock: item.stock + delta };
  }

  /** Sets an absolute stock with compare-and-set semantics and an idempotent offline retry. */
  async setStock<T extends ActionableItem>(
    warehouseId: string,
    item: T,
    targetStock: number,
    expectedStock: number,
  ): Promise<{ item: T; conflict: boolean } | null> {
    const commandId = generateUuid();
    const result = await settle(this.itemService.setStock(warehouseId, item.id, targetStock, expectedStock, commandId));
    if (result.ok) return { item: { ...item, ...result.value }, conflict: false };

    if (result.error instanceof HttpErrorResponse && result.error.status === 409) {
      const currentStock = result.error.error?.detail?.current_stock;
      if (typeof currentStock === 'number' && Number.isInteger(currentStock) && currentStock >= 0 && currentStock <= 9999) {
        this.notificationService.info('El stock cambió. Comprueba el valor y confirma otra vez.');
        return { item: { ...item, stock: currentStock }, conflict: true };
      }
    }
    if (!isConnectivityFailure(result.error)) {
      this.notificationService.error('No se pudo actualizar el stock.');
      return null;
    }
    if (item.box_kind !== 'normal') {
      this.notificationService.error('Sin conexión: el ajuste requiere confirmar una caja física.');
      return null;
    }
    await this.syncService.enqueueCommand(warehouseId, {
      command_id: commandId,
      type: 'stock.set',
      entity_id: item.id,
      payload: { target_stock: targetStock, expected_stock: expectedStock },
    });
    this.notificationService.info('Sin conexión: cambio de stock en cola para sincronizar.');
    return { item: { ...item, stock: targetStock }, conflict: false };
  }

  /** Moves items to a box. Resolves to true on success. */
  async move(warehouseId: string, itemIds: string[], targetBoxId: string): Promise<boolean> {
    if (itemIds.length === 0) return false;
    const result = await settle(this.itemService.batch(warehouseId, { item_ids: itemIds, action: 'move', target_box_id: targetBoxId }));
    if (!result.ok) {
      this.notificationService.error(itemIds.length === 1 ? 'No se pudo mover el artículo.' : 'No se pudo mover el lote.');
      return false;
    }
    this.notificationService.success(itemIds.length === 1 ? 'Artículo movido correctamente.' : 'Lote movido correctamente.');
    return true;
  }

  /** Marks or unmarks several items as favourite. Resolves to true on success. */
  async setFavorites(warehouseId: string, itemIds: string[], value: boolean): Promise<boolean> {
    if (itemIds.length === 0) return false;
    const result = await settle(this.itemService.batch(warehouseId, { item_ids: itemIds, action: value ? 'favorite' : 'unfavorite' }));
    if (!result.ok) {
      this.notificationService.error('No se pudo actualizar favoritos en lote.');
      return false;
    }
    this.notificationService.success('Favoritos del lote actualizados.');
    return true;
  }

  /**
   * Sends items to the trash and offers «Deshacer», which restores each one to its box.
   * `onRestored` runs after a successful undo so the screen can reload. Resolves to true on success.
   */
  async trash(warehouseId: string, items: ActionableItem[], onRestored?: () => void): Promise<boolean> {
    if (items.length === 0) return false;
    const ids = items.map((item) => item.id);
    const single = items.length === 1;
    const result = await settle<unknown>(
      single ? this.itemService.delete(warehouseId, ids[0]) : this.itemService.batch(warehouseId, { item_ids: ids, action: 'delete' }),
    );
    if (!result.ok) {
      this.notificationService.error(single ? 'No se pudo borrar el artículo.' : 'No se pudo borrar el lote.');
      return false;
    }
    this.notificationService.undo(
      single ? `${items[0].name} enviado a la papelera.` : `${items.length} artículos enviados a la papelera.`,
      () => void this.restore(warehouseId, ids).then((restored) => restored && onRestored?.()),
      'Deshacer',
      6000,
    );
    return true;
  }

  /** Restores items from the trash. Resolves to true on success. */
  async restore(warehouseId: string, itemIds: string[]): Promise<boolean> {
    const result = await settle<Item[]>(forkJoin(itemIds.map((id) => this.itemService.restore(warehouseId, id))));
    if (!result.ok) {
      this.notificationService.error('No se pudo restaurar desde la papelera.');
      // Some of the items may have been restored: let open lists reload.
      if (itemIds.length > 1) this.restoredSubject.next(itemIds);
      return false;
    }
    this.notificationService.success(result.value.length === 1 ? 'Artículo restaurado.' : `${result.value.length} artículos restaurados.`);
    this.restoredSubject.next(itemIds);
    return true;
  }
}
