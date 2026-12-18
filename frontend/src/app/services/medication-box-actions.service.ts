import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { generateUuid } from '../core/uuid';
import { MedicationBoxDialogService } from '../inventory/medication-box-dialog';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import {
  MedicationBox,
  MedicationBoxService,
  MedicationContentLevel,
} from './medication-box.service';
import { isConnectivityFailure } from './offline-error';
import { NotificationService } from './notification.service';

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

function settle<T>(source: Observable<T>): Promise<Settled<T>> {
  return firstValueFrom(
    source.pipe(
      map((value): Settled<T> => ({ ok: true, value })),
      catchError((error: unknown) => of<Settled<T>>({ ok: false, error })),
    ),
  );
}

@Injectable({ providedIn: 'root' })
export class MedicationBoxActionsService {
  private readonly api = inject(MedicationBoxService);
  private readonly dialogs = inject(MedicationBoxDialogService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly notifications = inject(NotificationService);

  /** Prompts for physical-box details, then sends one confirmed operation without offline queuing. */
  async adjustStock(
    warehouseId: string,
    item: { id: string; name: string; box_kind: 'normal' | 'medication' },
    delta: 1 | -1,
  ): Promise<boolean> {
    if (item.box_kind !== 'medication') return false;
    if (delta === 1) {
      const details = await this.dialogs.add(item.name);
      if (!details) return false;
      return this.add(warehouseId, item, details);
    }

    const listed = await settle(this.api.list(warehouseId, item.id));
    if (!listed.ok) {
      this.reportFailure(listed.error, 'No se pudieron consultar las cajas físicas.');
      return false;
    }
    const boxes = listed.value.filter((box) => box.removed_at === null);
    if (boxes.length === 0) {
      this.notifications.info('Este medicamento no tiene cajas físicas disponibles.');
      return false;
    }
    const selectedId = await this.dialogs.remove(item.name, boxes);
    if (!selectedId) return false;
    return this.remove(warehouseId, item, selectedId);
  }

  async removeFromDetail(
    warehouseId: string,
    item: { id: string; name: string; box_kind: 'normal' | 'medication' },
    box: MedicationBox,
    ordinal: number,
  ): Promise<boolean> {
    const label = this.boxLabel(box, ordinal);
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Retirar esta caja física?',
      message: 'La caja dejará de contar como stock y no generará avisos de caducidad.',
      itemName: `${item.name} · ${label}`,
      confirmLabel: 'Retirar caja',
    });
    if (!confirmed) return false;
    return this.remove(warehouseId, item, box.id);
  }

  async updateContent(
    warehouseId: string,
    item: { id: string; name: string },
    box: MedicationBox,
    contentLevel: MedicationContentLevel,
  ): Promise<boolean> {
    if (box.content_level === contentLevel) return false;
    const result = await settle(this.api.updateContent(warehouseId, item.id, box.id, contentLevel));
    if (!result.ok) {
      this.reportFailure(result.error, 'No se pudo actualizar el contenido de la caja física.');
      return false;
    }
    this.notifications.success('Contenido de la caja física actualizado.');
    return true;
  }

  private async add(
    warehouseId: string,
    item: { id: string; name: string },
    details: { expiry_month: number; expiry_year: number; content_level: MedicationContentLevel },
  ): Promise<boolean> {
    const result = await settle(
      this.api.add(warehouseId, item.id, { ...details, command_id: generateUuid() }),
    );
    if (!result.ok) {
      this.reportFailure(result.error, 'No se pudo añadir la caja física.');
      return false;
    }
    this.notifications.success('Caja física añadida correctamente.');
    return true;
  }

  private async remove(
    warehouseId: string,
    item: { id: string; name: string },
    medicationBoxId: string,
  ): Promise<boolean> {
    const result = await settle(
      this.api.remove(warehouseId, item.id, medicationBoxId, generateUuid()),
    );
    if (!result.ok) {
      this.reportFailure(result.error, 'No se pudo retirar la caja física.');
      return false;
    }
    this.notifications.success('Caja física retirada correctamente.');
    return true;
  }

  private reportFailure(error: unknown, message: string): void {
    this.notifications.error(
      isConnectivityFailure(error)
        ? 'Sin conexión: no se pudo confirmar la operación. Actualiza el artículo antes de volver a intentarlo.'
        : message,
    );
  }

  private boxLabel(box: MedicationBox, ordinal: number): string {
    return `Caja ${ordinal} · ${String(box.expiry_month).padStart(2, '0')}/${box.expiry_year}`;
  }
}
