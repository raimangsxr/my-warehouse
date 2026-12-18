import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { provideCommonTestProviders } from '../../testing/test-helpers';
import { MedicationBoxDialogService } from '../inventory/medication-box-dialog';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { NotificationService } from './notification.service';
import { MedicationBoxActionsService } from './medication-box-actions.service';
import { environment } from '../core/environment';

const BOXES_URL = `${environment.apiBaseUrl}/warehouses/wh-test/items/item-med/medication-boxes`;
const medicationItem = { id: 'item-med', name: 'Analgésico', box_kind: 'medication' as const };

describe('MedicationBoxActionsService', () => {
  let action: MedicationBoxActionsService;
  let http: HttpTestingController;
  const dialogs = { add: vi.fn(), remove: vi.fn() };
  const confirmation = { confirm: vi.fn() };

  afterEach(() => {
    http?.verify();
    TestBed.resetTestingModule();
  });

  function configure(): void {
    dialogs.add.mockReset();
    dialogs.remove.mockReset();
    confirmation.confirm.mockReset();
    TestBed.configureTestingModule({
      providers: [
        MedicationBoxActionsService,
        ...provideCommonTestProviders([
          { provide: MedicationBoxDialogService, useValue: dialogs },
          { provide: ConfirmDialogService, useValue: confirmation },
        ]),
      ],
    });
    action = TestBed.inject(MedicationBoxActionsService);
    http = TestBed.inject(HttpTestingController);
  }

  it('adds a physical box through the medication endpoint', async () => {
    configure();
    dialogs.add.mockResolvedValue({ expiry_month: 8, expiry_year: 2028, content_level: 'poco' });
    const notifications = TestBed.inject(NotificationService);
    const success = vi.spyOn(notifications, 'success');

    const changed = action.adjustStock('wh-test', medicationItem, 1);
    await Promise.resolve();
    const request = http.expectOne(BOXES_URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toMatchObject({ expiry_month: 8, expiry_year: 2028, content_level: 'poco' });
    expect(request.request.body.command_id).toMatch(/^[0-9a-f-]{36}$/i);
    request.flush({ medication_box: {}, stock: 2 });

    await expect(changed).resolves.toBe(true);
    expect(success).toHaveBeenCalledWith('Caja física añadida correctamente.');
    http.verify();
  });

  it('loads physical boxes, asks which one to remove, and confirms only that id', async () => {
    configure();
    dialogs.remove.mockImplementation(async (_name: string, loadBoxes: () => Promise<{ id: string }[]>) => (await loadBoxes())[0].id);
    const notifications = TestBed.inject(NotificationService);
    const success = vi.spyOn(notifications, 'success');

    const changed = action.adjustStock('wh-test', medicationItem, -1);
    const list = http.expectOne(BOXES_URL);
    expect(list.request.method).toBe('GET');
    list.flush([
      medicationBox('box-selected', 3, 2028),
      medicationBox('box-retired', 1, 2027, '2026-03-01T00:00:00Z'),
    ]);
    await vi.waitFor(() => expect(dialogs.remove).toHaveBeenCalled());
    await Promise.resolve();
    await Promise.resolve();
    expect(dialogs.remove).toHaveBeenCalledWith('Analgésico', expect.any(Function));
    const remove = http.expectOne(`${BOXES_URL}/box-selected/remove`);
    expect(remove.request.method).toBe('POST');
    expect(remove.request.body.command_id).toMatch(/^[0-9a-f-]{36}$/i);
    remove.flush({ medication_box: {}, stock: 1 });

    await expect(changed).resolves.toBe(true);
    expect(success).toHaveBeenCalledWith('Caja física retirada correctamente.');
    http.verify();
  });

  it('does not queue or optimistically apply a medication action after a network failure', async () => {
    configure();
    dialogs.add.mockResolvedValue({ expiry_month: 8, expiry_year: 2028, content_level: 'mucho' });
    const notifications = TestBed.inject(NotificationService);
    const error = vi.spyOn(notifications, 'error');

    const changed = action.adjustStock('wh-test', medicationItem, 1);
    await Promise.resolve();
    http.expectOne(BOXES_URL).error(new ProgressEvent('error'), { status: 0, statusText: 'Offline' });

    await expect(changed).resolves.toBe(false);
    expect(error).toHaveBeenCalledWith(
      'Sin conexión: no se pudo confirmar la operación. Actualiza el artículo antes de volver a intentarlo.',
    );
    http.expectNone(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-med/stock/adjust`);
    http.verify();
  });

  it('uses the same physical removal endpoint from the detail after explicit confirmation', async () => {
    configure();
    const box = medicationBox('physical-2', 4, 2029);
    confirmation.confirm.mockResolvedValue(true);

    const changed = action.removeFromDetail('wh-test', medicationItem, box, 2);
    await Promise.resolve();
    expect(confirmation.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: '¿Retirar esta caja física?', itemName: 'Analgésico · Caja 2 · 04/2029' }),
    );
    const request = http.expectOne(`${BOXES_URL}/physical-2/remove`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.command_id).toMatch(/^[0-9a-f-]{36}$/i);
    request.flush({ medication_box: {}, stock: 1 });
    await expect(changed).resolves.toBe(true);
    http.verify();
  });
});

function medicationBox(
  id: string,
  expiry_month: number,
  expiry_year: number,
  removed_at: string | null = null,
): { id: string; warehouse_id: string; item_id: string; expiry_month: number; expiry_year: number; content_level: 'mucho'; version: number; created_at: string; updated_at: string; removed_at: string | null } {
  return {
    id,
    warehouse_id: 'wh-test',
    item_id: 'item-med',
    expiry_month,
    expiry_year,
    content_level: 'mucho',
    version: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    removed_at,
  };
}
