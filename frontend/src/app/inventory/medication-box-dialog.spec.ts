import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MedicationBox } from '../services/medication-box.service';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import {
  AddMedicationBoxDialogComponent,
  RemoveMedicationBoxDialogComponent,
} from './medication-box-dialog';

describe('Medication box dialogs', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('validates required expiry and content before returning new box details', async () => {
    const close = vi.fn();
    await TestBed.configureTestingModule({
      imports: [AddMedicationBoxDialogComponent],
      providers: [
        ...provideCommonTestProviders(),
        { provide: MAT_DIALOG_DATA, useValue: { itemName: 'Analgésico' } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AddMedicationBoxDialogComponent);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;

    dialog.confirm();
    expect(close).not.toHaveBeenCalled();
    dialog.form.setValue({ expiryMonth: 9, expiryYear: 2028, contentLevel: 'poco' });
    dialog.confirm();

    expect(close).toHaveBeenCalledWith({ expiry_month: 9, expiry_year: 2028, content_level: 'poco' });
  });

  it('requires a selected physical box before confirming its removal', async () => {
    const close = vi.fn();
    await TestBed.configureTestingModule({
      imports: [RemoveMedicationBoxDialogComponent],
      providers: [
        ...provideCommonTestProviders(),
        {
          provide: MAT_DIALOG_DATA,
          useValue: { itemName: 'Analgésico', boxes: [medicationBox('b-1', 3, 2028, 'poco')] },
        },
        { provide: MatDialogRef, useValue: { close } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RemoveMedicationBoxDialogComponent);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;

    expect(dialog.boxLabel(dialog.data.boxes[0], 0)).toBe('Caja 1 · 03/2028 · poco contenido');
    dialog.confirm();
    expect(close).not.toHaveBeenCalled();
    dialog.form.controls.boxId.setValue('b-1');
    dialog.confirm();
    expect(close).toHaveBeenCalledWith('b-1');
  });
});

function medicationBox(
  id: string,
  expiry_month: number,
  expiry_year: number,
  content_level: 'mucho' | 'poco',
): MedicationBox {
  return {
    id,
    warehouse_id: 'wh-test',
    item_id: 'item-med',
    expiry_month,
    expiry_year,
    content_level,
    version: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    removed_at: null,
  };
}
