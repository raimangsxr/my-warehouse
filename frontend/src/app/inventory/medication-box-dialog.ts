import { CommonModule } from '@angular/common';
import { Component, Injectable, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatRadioModule } from '@angular/material/radio';
import { firstValueFrom } from 'rxjs';

import { MedicationBox, MedicationContentLevel } from '../services/medication-box.service';
import { isConnectivityFailure } from '../services/offline-error';
import { MwButtonDirective } from '../ui/button.directive';
import { MwContentLevelToggleComponent } from '../ui/content-level-toggle.component';
import { MwExpiryInputComponent } from '../ui/expiry-input.component';
import { compareMedicationBoxes, ExpiryMonthYear, formatExpiry } from '../ui/medication-expiry';
import { MwMedicationExpiryBadgeComponent } from '../ui/medication-expiry-badge.component';
import { MwSkeletonComponent } from '../ui/skeleton.component';

const dialogStyles = `
  .mw-medication-dialog { max-width: 100%; font-family: var(--mw-font-family); }
  .mw-medication-dialog__content { display: grid; gap: var(--mw-space-3); color: var(--mw-color-ink-2); }
  .mw-medication-dialog__content p { margin: 0; }
  .mw-medication-dialog__choice { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-1); min-height: var(--mw-touch-target); padding: var(--mw-space-2); border-bottom: 1px solid var(--mw-color-divider); }
  .mw-medication-dialog__choice span { white-space: normal; }
  .mw-medication-dialog__error { color: var(--mw-color-danger-strong); }
`;

export interface AddMedicationBoxDialogData { itemName: string }
export interface AddMedicationBoxDialogResult {
  expiry_month: number;
  expiry_year: number;
  content_level: MedicationContentLevel;
}
export interface RemoveMedicationBoxDialogData {
  itemName: string;
  loadBoxes: () => Promise<MedicationBox[]>;
}

@Component({
  selector: 'mw-add-medication-box-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatDialogModule, MwButtonDirective, MwExpiryInputComponent, MwContentLevelToggleComponent],
  template: `
    <form class="mw-medication-dialog" [formGroup]="form" (ngSubmit)="confirm()">
      <h2 mat-dialog-title>Añadir caja física</h2>
      <mat-dialog-content class="mw-medication-dialog__content">
        <p>Indica la caducidad y el contenido de la nueva caja de {{ data.itemName }}.</p>
        <mw-expiry-input formControlName="expiry" />
        <div><span>Contenido</span><mw-content-level-toggle formControlName="contentLevel" /></div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button type="button" mwButton="secondary" (click)="cancel()">Cancelar</button>
        <button type="submit" mwButton="primary" [disabled]="form.invalid">Añadir caja</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [dialogStyles],
})
export class AddMedicationBoxDialogComponent {
  readonly data = inject<AddMedicationBoxDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AddMedicationBoxDialogComponent, AddMedicationBoxDialogResult | undefined>>(MatDialogRef);
  private readonly fb = inject(FormBuilder);
  readonly form = this.fb.group({
    expiry: [null as ExpiryMonthYear | null, Validators.required],
    contentLevel: [null as MedicationContentLevel | null, Validators.required],
  });
  confirm(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const values = this.form.getRawValue();
    this.ref.close({ expiry_month: values.expiry!.month, expiry_year: values.expiry!.year, content_level: values.contentLevel! });
  }
  cancel(): void { this.ref.close(undefined); }
}

@Component({
  selector: 'mw-remove-medication-box-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatDialogModule, MatRadioModule, MwButtonDirective, MwMedicationExpiryBadgeComponent, MwSkeletonComponent],
  template: `
    <form class="mw-medication-dialog" [formGroup]="form" (ngSubmit)="confirm()">
      <h2 mat-dialog-title>Retirar caja física</h2>
      <mat-dialog-content class="mw-medication-dialog__content">
        <p>Selecciona la caja que vas a retirar de {{ data.itemName }} y confirma la operación.</p>
        @if (loading()) {
          <mw-skeleton [lines]="3" label="Cargando cajas físicas…" />
        } @else if (error()) {
          <p role="alert" class="mw-medication-dialog__error">{{ error() }}</p>
          <button type="button" mwButton="secondary" (click)="load()">Reintentar</button>
        } @else if (!boxes().length) {
          <p>No hay cajas físicas disponibles.</p>
        } @else {
          <mat-radio-group formControlName="boxId" aria-label="Caja física que vas a retirar">
            @for (box of boxes(); track box.id; let index = $index) {
              <mat-radio-button class="mw-medication-dialog__choice" [value]="box.id">
                <span>Caja {{ index + 1 }} · {{ formatExpiry(box.expiry_month, box.expiry_year) }} · {{ box.content_level === 'mucho' ? 'Mucho' : 'Poco' }}</span>
                <mw-medication-expiry-badge [nextExpiry]="formatExpiry(box.expiry_month, box.expiry_year)" />
              </mat-radio-button>
            }
          </mat-radio-group>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button type="button" mwButton="secondary" (click)="cancel()">Cancelar</button>
        <button type="submit" mwButton="danger" [disabled]="loading() || !!error() || form.invalid">Confirmar retirada</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [dialogStyles],
})
export class RemoveMedicationBoxDialogComponent implements OnInit {
  readonly data = inject<RemoveMedicationBoxDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<RemoveMedicationBoxDialogComponent, string | undefined>>(MatDialogRef);
  private readonly fb = inject(FormBuilder);
  readonly formatExpiry = formatExpiry;
  readonly form = this.fb.group({ boxId: [null as string | null, Validators.required] });
  readonly loading = signal(true);
  readonly error = signal('');
  readonly boxes = signal<MedicationBox[]>([]);
  private request = 0;
  ngOnInit(): void { void this.load(); }
  async load(): Promise<void> {
    const request = ++this.request;
    this.loading.set(true); this.error.set(''); this.form.controls.boxId.setValue(null);
    try {
      const boxes = await this.data.loadBoxes();
      if (request !== this.request) return;
      const available = boxes.filter((box) => box.removed_at === null).sort(compareMedicationBoxes);
      this.boxes.set(available);
      this.form.controls.boxId.setValue(available[0]?.id ?? null);
    } catch (error) {
      if (request !== this.request) return;
      this.boxes.set([]);
      this.error.set(isConnectivityFailure(error)
        ? 'Sin conexión: no se pudieron consultar las cajas físicas.'
        : 'No se pudieron consultar las cajas físicas.');
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  confirm(): void {
    if (this.loading() || this.error() || this.form.invalid) return;
    this.ref.close(this.form.controls.boxId.value ?? undefined);
  }
  cancel(): void { this.ref.close(undefined); }
}

@Injectable({ providedIn: 'root' })
export class MedicationBoxDialogService {
  private readonly dialog = inject(MatDialog);
  add(itemName: string): Promise<AddMedicationBoxDialogResult | undefined> {
    const ref = this.dialog.open<AddMedicationBoxDialogComponent, AddMedicationBoxDialogData, AddMedicationBoxDialogResult | undefined>(AddMedicationBoxDialogComponent, {
      width: '480px', maxWidth: 'calc(100vw - 32px)', data: { itemName },
    });
    return firstValueFrom(ref.afterClosed());
  }
  remove(itemName: string, loadBoxes: () => Promise<MedicationBox[]>): Promise<string | undefined> {
    const ref = this.dialog.open<RemoveMedicationBoxDialogComponent, RemoveMedicationBoxDialogData, string | undefined>(RemoveMedicationBoxDialogComponent, {
      width: '480px', maxWidth: 'calc(100vw - 32px)', data: { itemName, loadBoxes },
    });
    return firstValueFrom(ref.afterClosed());
  }
}
