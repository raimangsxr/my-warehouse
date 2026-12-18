import { CommonModule } from '@angular/common';
import { Component, Injectable, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';

import { MedicationBox, MedicationContentLevel } from '../services/medication-box.service';
import { MwButtonDirective } from '../ui/button.directive';

const dialogStyles = `
  .mw-medication-dialog { max-width: 100%; font-family: var(--mw-font-family); }
  .mw-medication-dialog__content { display: grid; gap: var(--mw-space-2); color: var(--mw-color-ink-2); }
  .mw-medication-dialog__content p { margin: 0; }
  .mw-medication-dialog__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--mw-space-2); }
  @media (max-width: 480px) { .mw-medication-dialog__grid { grid-template-columns: minmax(0, 1fr); gap: 0; } }
`;

export interface AddMedicationBoxDialogData {
  itemName: string;
}

export interface AddMedicationBoxDialogResult {
  expiry_month: number;
  expiry_year: number;
  content_level: MedicationContentLevel;
}

export interface RemoveMedicationBoxDialogData {
  itemName: string;
  boxes: MedicationBox[];
}

@Component({
  selector: 'mw-add-medication-box-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MwButtonDirective],
  template: `
    <form class="mw-medication-dialog" [formGroup]="form" (ngSubmit)="confirm()">
      <h2 mat-dialog-title>Añadir caja física</h2>
      <mat-dialog-content class="mw-medication-dialog__content">
        <p>Indica la caducidad y el contenido de la nueva caja de {{ data.itemName }}.</p>
        <div class="mw-medication-dialog__grid">
          <mat-form-field>
            <mat-label>Mes de caducidad</mat-label>
            <input matInput type="number" min="1" max="12" step="1" formControlName="expiryMonth" />
            <mat-error *ngIf="form.controls.expiryMonth.hasError('required')">Indica el mes.</mat-error>
            <mat-error *ngIf="form.controls.expiryMonth.invalid && form.controls.expiryMonth.dirty && !form.controls.expiryMonth.hasError('required')">Usa un mes entre 1 y 12.</mat-error>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Año de caducidad</mat-label>
            <input matInput type="number" min="1" max="9999" step="1" formControlName="expiryYear" />
            <mat-error *ngIf="form.controls.expiryYear.hasError('required')">Indica el año.</mat-error>
            <mat-error *ngIf="form.controls.expiryYear.invalid && form.controls.expiryYear.dirty && !form.controls.expiryYear.hasError('required')">Indica un año válido.</mat-error>
          </mat-form-field>
        </div>
        <mat-form-field>
          <mat-label>Contenido</mat-label>
          <mat-select formControlName="contentLevel">
            <mat-option value="mucho">Mucho</mat-option>
            <mat-option value="poco">Poco</mat-option>
          </mat-select>
          <mat-error *ngIf="form.controls.contentLevel.hasError('required')">Elige el contenido.</mat-error>
        </mat-form-field>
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
    expiryMonth: [null as number | null, [Validators.required, Validators.min(1), Validators.max(12), Validators.pattern(/^\d+$/)]],
    expiryYear: [null as number | null, [Validators.required, Validators.min(1), Validators.max(9999), Validators.pattern(/^\d+$/)]],
    contentLevel: [null as MedicationContentLevel | null, [Validators.required]],
  });

  confirm(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const values = this.form.getRawValue();
    this.ref.close({
      expiry_month: Number(values.expiryMonth),
      expiry_year: Number(values.expiryYear),
      content_level: values.contentLevel!,
    });
  }

  cancel(): void {
    this.ref.close(undefined);
  }
}

@Component({
  selector: 'mw-remove-medication-box-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatSelectModule, MwButtonDirective],
  template: `
    <form class="mw-medication-dialog" [formGroup]="form" (ngSubmit)="confirm()">
      <h2 mat-dialog-title>Retirar caja física</h2>
      <mat-dialog-content class="mw-medication-dialog__content">
        <p>Selecciona la caja que vas a retirar de {{ data.itemName }} y confirma la operación.</p>
        <mat-form-field>
          <mat-label>Caja física</mat-label>
          <mat-select formControlName="boxId" aria-label="Selecciona la caja física que vas a retirar">
            <mat-option *ngFor="let box of data.boxes; let index = index" [value]="box.id">
              {{ boxLabel(box, index) }}
            </mat-option>
          </mat-select>
          <mat-error *ngIf="form.controls.boxId.hasError('required')">Elige una caja.</mat-error>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button type="button" mwButton="secondary" (click)="cancel()">Cancelar</button>
        <button type="submit" mwButton="danger" [disabled]="form.invalid">Confirmar retirada</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [dialogStyles],
})
export class RemoveMedicationBoxDialogComponent {
  readonly data = inject<RemoveMedicationBoxDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<RemoveMedicationBoxDialogComponent, string | undefined>>(MatDialogRef);
  private readonly fb = inject(FormBuilder);

  readonly form = this.fb.group({ boxId: [null as string | null, [Validators.required]] });

  boxLabel(box: MedicationBox, index: number): string {
    const month = String(box.expiry_month).padStart(2, '0');
    const content = box.content_level === 'mucho' ? 'mucho contenido' : 'poco contenido';
    return `Caja ${index + 1} · ${month}/${box.expiry_year} · ${content}`;
  }

  confirm(): void {
    if (this.form.invalid) return;
    this.ref.close(this.form.controls.boxId.value ?? undefined);
  }

  cancel(): void {
    this.ref.close(undefined);
  }
}

@Injectable({ providedIn: 'root' })
export class MedicationBoxDialogService {
  private readonly dialog = inject(MatDialog);

  add(itemName: string): Promise<AddMedicationBoxDialogResult | undefined> {
    const ref = this.dialog.open<
      AddMedicationBoxDialogComponent,
      AddMedicationBoxDialogData,
      AddMedicationBoxDialogResult | undefined
    >(AddMedicationBoxDialogComponent, {
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
      data: { itemName },
    });
    return firstValueFrom(ref.afterClosed());
  }

  remove(itemName: string, boxes: MedicationBox[]): Promise<string | undefined> {
    const sorted = [...boxes].sort((a, b) =>
      a.expiry_year - b.expiry_year ||
      a.expiry_month - b.expiry_month ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
    );
    const ref = this.dialog.open<
      RemoveMedicationBoxDialogComponent,
      RemoveMedicationBoxDialogData,
      string | undefined
    >(RemoveMedicationBoxDialogComponent, {
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
      data: { itemName, boxes: sorted },
    });
    return firstValueFrom(ref.afterClosed());
  }
}
