import { ChangeDetectionStrategy, Component, DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { fromEvent, firstValueFrom } from 'rxjs';

import {
  BoxTransferAccepted,
  BoxTransferReview,
  BoxTransferService,
} from '../services/box-transfer.service';
import { SyncService } from '../services/sync.service';
import { Warehouse } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';

export interface BoxTransferDialogData {
  warehouseId: string;
  boxId: string;
  boxName: string;
  destinations: Warehouse[];
  destinationWarehouseId?: string | null;
}

@Component({
  selector: 'app-box-transfer-dialog',
  standalone: true,
  imports: [MatDialogModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="bt" (submit)="$event.preventDefault(); review()">
      <h2 mat-dialog-title class="bt__title">Mover «{{ data.boxName }}» a otro almacén</h2>
      <mat-dialog-content class="bt__body">
        <p class="bt__intro">La caja y todas sus subcajas y artículos pasarán al almacén de destino. La caja llegará al nivel superior.</p>
        @if (!online()) {
          <p class="bt__offline" role="alert">El traslado requiere conexión. Conéctate y vuelve a revisar.</p>
        }
        @if (!reviewResult()) {
          <label class="bt__field">
            <span>Almacén de destino</span>
            <select class="bt__control" [value]="destinationId()" (change)="destinationId.set($any($event.target).value)">
              <option value="">Elige un almacén</option>
              @for (warehouse of data.destinations; track warehouse.id) {
                <option [value]="warehouse.id">{{ warehouse.name }}</option>
              }
            </select>
          </label>
        }

        @if (busy()) {
          <p class="bt__busy" role="status">{{ busyLabel() }}</p>
        }
        @if (reviewResult(); as review) {
          <section class="bt__review" aria-labelledby="bt-review-title">
            <h3 id="bt-review-title">Revisión del traslado</h3>
            <p>Destino: <strong>{{ review.destination_warehouse_name }}</strong></p>
            <dl class="bt__counts">
              <div><dt>Cajas</dt><dd>{{ review.box_count }}</dd></div>
              <div><dt>Artículos</dt><dd>{{ review.item_count }}</dd></div>
              <div><dt>En papelera</dt><dd>{{ review.deleted_item_count }}</dd></div>
              <div><dt>Fotos</dt><dd>{{ review.photo_count }}</dd></div>
              <div><dt>Lotes que se eliminarán</dt><dd>{{ review.intake_batch_count }}</dd></div>
              <div><dt>Borradores sin guardar</dt><dd>{{ review.unsaved_draft_count }}</dd></div>
            </dl>
            @if (review.duplicate_top_level_names.length) {
              <p class="bt__notice" role="status">Ya existe {{ review.duplicate_top_level_names.join(', ') }} en el nivel superior del destino. Los nombres se conservarán.</p>
            }
            @if (review.pending_offline_command_count) {
              <p class="bt__notice" role="alert">Hay {{ review.pending_offline_command_count }} comandos pendientes en este dispositivo. Sincronízalos antes de trasladar.</p>
            }
            @for (blocker of review.blockers; track blocker.code) {
              <p class="bt__blocker" role="alert">{{ blocker.message }}</p>
            }
          </section>
        }
        @if (errorMessage()) {
          <p class="bt__error" role="alert">{{ errorMessage() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions class="bt__actions">
        <button type="button" mwButton="ghost" [disabled]="busy()" (click)="cancel()">Cancelar</button>
        @if (!reviewResult()) {
          <button type="submit" mwButton="primary" [loading]="busy()" [disabled]="busy() || !online() || !destinationId()">Revisar traslado</button>
        } @else {
          @if (reviewResult()?.blocked) {
            @if (reviewResult()?.pending_offline_command_count) {
              <button type="button" mwButton="secondary" [loading]="busy()" [disabled]="busy() || !online()" (click)="syncAndReview()">Sincronizar y revisar</button>
            }
            <button type="button" mwButton="secondary" [disabled]="busy() || !online()" (click)="reviewResult.set(null); errorMessage.set('')">Revisar de nuevo</button>
          } @else {
            <button type="button" mwButton="secondary" [disabled]="busy() || !online()" (click)="reviewResult.set(null); errorMessage.set('')">Volver</button>
            <button type="button" mwButton="primary" [loading]="busy()" [disabled]="busy() || !online()" (click)="confirm()">Confirmar traslado</button>
          }
        }
      </mat-dialog-actions>
    </form>
  `,
  styles: [
    `
      .bt { box-sizing: border-box; display: flex; flex-direction: column; min-height: 0; max-height: calc(100dvh - 32px); color: var(--mw-color-ink-2); font-family: var(--mw-font-family); }
      .bt__title { color: var(--mw-color-ink); overflow-wrap: anywhere; }
      .bt__body { display: grid; flex: 1 1 auto; min-height: 0; gap: var(--mw-space-4); max-height: min(68dvh, 640px); overflow-y: auto; }
      .bt__intro, .bt__review p { margin: 0; color: var(--mw-color-muted); line-height: 1.5; }
      .bt__field { display: grid; gap: var(--mw-space-1); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .bt__control { box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-ink); font: inherit; }
      .bt__control:focus { outline: none; border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .bt__busy { margin: 0; color: var(--mw-color-accent-strong); }
      .bt__review { display: grid; gap: var(--mw-space-3); }
      .bt__review h3 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
      .bt__review strong { color: var(--mw-color-ink); }
      .bt__counts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--mw-space-2); margin: 0; }
      .bt__counts div { padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); }
      .bt__counts dt { color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); }
      .bt__counts dd { margin: var(--mw-space-1) 0 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
      .bt__notice, .bt__blocker, .bt__error, .bt__offline { margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-warning-tint); color: var(--mw-color-ink); overflow-wrap: anywhere; }
      .bt__blocker, .bt__error, .bt__offline { background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }
      .bt__actions { display: flex; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; gap: var(--mw-space-2); }
      @media (max-width: 599.98px) {
        .bt { max-height: calc(100dvh - 24px); }
        .bt__body { max-height: none; }
        .bt__counts { grid-template-columns: minmax(0, 1fr); }
        .bt__actions { display: grid; grid-template-columns: minmax(0, 1fr); }
        .bt__actions .mw-btn { width: 100%; justify-content: center; }
      }
    `,
  ],
})
export class BoxTransferDialogComponent {
  readonly data = inject<BoxTransferDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<BoxTransferDialogComponent, BoxTransferAccepted | undefined>>(MatDialogRef);
  private readonly transferService = inject(BoxTransferService);
  private readonly syncService = inject(SyncService);
  private readonly destroyRef = inject(DestroyRef);

  readonly destinationId = signal(this.data.destinationWarehouseId ?? '');
  readonly reviewResult = signal<BoxTransferReview | null>(null);
  readonly busy = signal(false);
  readonly busyLabel = signal('');
  readonly errorMessage = signal('');
  readonly online = signal(navigator.onLine);

  constructor() {
    fromEvent(window, 'online').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.online.set(true));
    fromEvent(window, 'offline').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.online.set(false));
  }

  async review(): Promise<void> {
    const destinationId = this.destinationId();
    if (!destinationId || this.busy()) return;
    if (!this.online()) {
      this.errorMessage.set('El traslado requiere conexión. Conéctate y vuelve a revisar.');
      return;
    }
    this.busy.set(true);
    this.busyLabel.set('Revisando caja y destino…');
    this.errorMessage.set('');
    try {
      const pending = await this.syncService.pendingEntityIdGroups(this.data.warehouseId);
      const review = await firstValueFrom(
        this.transferService.review(this.data.warehouseId, this.data.boxId, destinationId, pending),
      );
      this.reviewResult.set(review);
    } catch (error) {
      this.errorMessage.set(this.describeError(error, 'No se pudo revisar el traslado.'));
    } finally {
      this.busy.set(false);
      this.busyLabel.set('');
    }
  }

  async syncAndReview(): Promise<void> {
    if (this.busy() || !this.online()) return;
    this.busy.set(true);
    this.busyLabel.set('Sincronizando cambios pendientes…');
    this.errorMessage.set('');
    try {
      await this.syncService.forceSync(this.data.warehouseId);
      this.reviewResult.set(null);
      this.busy.set(false);
      this.busyLabel.set('');
      await this.review();
    } catch (error) {
      this.errorMessage.set(this.describeError(error, 'No se pudieron sincronizar los cambios.'));
    } finally {
      this.busy.set(false);
      this.busyLabel.set('');
    }
  }

  async confirm(): Promise<void> {
    const review = this.reviewResult();
    if (!review || review.blocked || this.busy() || !this.online()) return;
    this.busy.set(true);
    this.busyLabel.set('Confirmando traslado…');
    this.errorMessage.set('');
    try {
      const pending = await this.syncService.pendingEntityIdGroups(this.data.warehouseId);
      const accepted = await firstValueFrom(
        this.transferService.confirm(
          this.data.warehouseId,
          this.data.boxId,
          review.destination_warehouse_id,
          review.fingerprint,
          pending,
        ),
      );
      this.ref.close(accepted);
    } catch (error) {
      this.errorMessage.set(this.describeError(error, 'No se pudo confirmar el traslado. Revisa de nuevo la caja.'));
    } finally {
      this.busy.set(false);
      this.busyLabel.set('');
    }
  }

  cancel(): void {
    this.ref.close(undefined);
  }

  private describeError(error: unknown, fallback: string): string {
    const response = error as { status?: number; error?: { detail?: unknown } } | null;
    if (response?.status === 0) return 'Sin conexión. El traslado requiere conexión y no se ha encolado.';
    const detail = response?.error?.detail;
    if (response?.status === 409 && detail && typeof detail === 'object' && 'message' in detail) {
      const message = (detail as { message?: unknown }).message;
      return typeof message === 'string' ? message : 'La caja cambió desde la revisión. Revisa de nuevo el traslado.';
    }
    if (typeof detail === 'string') return detail;
    return fallback;
  }
}

@Injectable({ providedIn: 'root' })
export class BoxTransferDialogService {
  private readonly dialog = inject(MatDialog);

  async open(data: BoxTransferDialogData): Promise<BoxTransferAccepted | undefined> {
    const ref = this.dialog.open<
      BoxTransferDialogComponent,
      BoxTransferDialogData,
      BoxTransferAccepted | undefined
    >(BoxTransferDialogComponent, {
      data,
      ariaModal: true,
      autoFocus: '.bt__control',
      restoreFocus: true,
      width: '560px',
      maxWidth: 'calc(100vw - 24px)',
    });
    return firstValueFrom(ref.afterClosed());
  }
}
