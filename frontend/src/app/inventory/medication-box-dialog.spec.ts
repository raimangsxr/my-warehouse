import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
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
    dialog.form.setValue({ expiry: { month: 9, year: 2028 }, contentLevel: 'poco' });
    dialog.confirm();

    expect(close).toHaveBeenCalledWith({ expiry_month: 9, expiry_year: 2028, content_level: 'poco' });
  });

  it('opens loading, selects the earliest box, and retries a failed load', async () => {
    const close = vi.fn();
    const loadBoxes = vi.fn()
      .mockRejectedValueOnce(new Error('HTTP failure'))
      .mockResolvedValueOnce([medicationBox('b-2', 9, 2028, 'mucho'), medicationBox('b-1', 3, 2028, 'poco')]);
    await TestBed.configureTestingModule({
      imports: [RemoveMedicationBoxDialogComponent],
      providers: [
        ...provideCommonTestProviders(),
        { provide: MAT_DIALOG_DATA, useValue: { itemName: 'Analgésico', loadBoxes } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RemoveMedicationBoxDialogComponent);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    await vi.waitFor(() => expect(dialog.error()).toContain('No se pudieron consultar'));
    dialog.confirm();
    expect(close).not.toHaveBeenCalled();
    await dialog.load(); fixture.detectChanges();
    expect(dialog.boxes().map((box) => box.id)).toEqual(['b-1', 'b-2']);
    expect(dialog.form.controls.boxId.value).toBe('b-1');
    dialog.confirm();
    expect(close).toHaveBeenCalledWith('b-1');
  });
  it('distinguishes connectivity and HTTP errors without a selected box', async () => {
    const close = vi.fn();
    const loadBoxes = vi.fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0, statusText: 'Offline' }))
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500, statusText: 'Server error' }));
    await TestBed.configureTestingModule({
      imports: [RemoveMedicationBoxDialogComponent],
      providers: [...provideCommonTestProviders(),
        { provide: MAT_DIALOG_DATA, useValue: { itemName: 'Analgésico', loadBoxes } },
        { provide: MatDialogRef, useValue: { close } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(RemoveMedicationBoxDialogComponent);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    await vi.waitFor(() => expect(dialog.error()).toContain('Sin conexión'));
    expect(dialog.form.controls.boxId.value).toBeNull();
    dialog.confirm();
    expect(close).not.toHaveBeenCalled();
    await dialog.load();
    expect(dialog.error()).toBe('No se pudieron consultar las cajas físicas.');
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
