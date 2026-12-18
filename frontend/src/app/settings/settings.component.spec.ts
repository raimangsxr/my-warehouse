import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { createStandaloneComponent } from '../../testing/component-test-helpers';
import { NotificationService } from '../services/notification.service';
import { SyncService } from '../services/sync.service';
import { GeminiModelId } from '../services/settings.service';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { SettingsComponent } from './settings.component';

const smtpSettings = {
  warehouse_id: 'wh-test',
  host: null,
  port: null,
  username: null,
  encryption_mode: null,
  from_address: null,
  from_name: null,
  has_password: false,
  password_masked: null
};

const llmSettings = {
  warehouse_id: 'wh-test',
  provider: 'gemini',
  language: 'es' as const,
  model_priority: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'] as GeminiModelId[],
  intake_parallelism: 2,
  auto_tags_enabled: true,
  auto_alias_enabled: true,
  has_api_key: false,
  api_key_value: null
};

const medicationExpirySettings = {
  warehouse_id: 'wh-test',
  day_of_month: 1,
  hour_of_day: 2,
  max_attempts: 3,
  exhausted_deliveries: 0,
  exhausted_failure_categories: [] as string[],
  smtp_configured: false,
  updated_by: null
};

describe('SettingsComponent', () => {
  let httpMock: HttpTestingController;
  let syncService: SyncService;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    // The status refresh on init reads IndexedDB and then pulls; settle it inside each test
    // so no request outlives the test injector.
    vi.spyOn(SyncService.prototype, 'getQueueCount').mockResolvedValue(0);
    vi.spyOn(SyncService.prototype, 'pull').mockResolvedValue({ changes: [], conflicts: [], last_seq: 0, has_more: false });
  });

  afterEach(() => {
    httpMock?.verify();
    vi.restoreAllMocks();
  });

  async function createSettings() {
    const fixture = await createStandaloneComponent(SettingsComponent);
    httpMock = TestBed.inject(HttpTestingController);
    syncService = TestBed.inject(SyncService);
    httpMock.expectOne((request) => request.url.includes('/settings/smtp')).flush(smtpSettings);
    httpMock.expectOne((request) => request.url.includes('/settings/llm')).flush(llmSettings);
    httpMock.expectOne((request) => request.url.includes('/settings/medication-expiry')).flush(medicationExpirySettings);
    await vi.waitFor(() => expect(SyncService.prototype.pull).toHaveBeenCalled());
    await fixture.whenStable();
    return fixture;
  }

  it('should create', async () => {
    const fixture = await createSettings();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('returns gemini model labels', async () => {
    const fixture = await createSettings();
    const label = fixture.componentInstance.getGeminiModelLabel('gemini-2.5-flash');
    expect(label).toContain('2.5');
  });

  it('reorders model priority list', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    component.llmModelPriority = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
    component.moveModelPriority(0, 1);
    expect(component.llmModelPriority[0]).toBe('gemini-2.5-flash-lite');
  });

  it('shows the real SMTP test success returned by the backend', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');
    component.smtpTestEmail = 'target@example.com';

    component.testSmtp();

    expect(component.smtpLoading).toBe(true);
    const req = httpMock.expectOne((request) => request.url.endsWith('/settings/smtp/test'));
    expect(req.request.body).toEqual({ to_email: 'target@example.com' });
    req.flush({ message: 'Correo de prueba enviado a target@example.com.' });

    expect(component.smtpLoading).toBe(false);
    expect(component.smtpMessage).toBe('Correo de prueba enviado a target@example.com.');
    expect(notificationService.success).toHaveBeenCalledWith(component.smtpMessage);
  });

  it('shows the sanitized backend detail when the SMTP test fails', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'error');
    component.smtpTestEmail = 'target@example.com';

    component.testSmtp();

    const req = httpMock.expectOne((request) => request.url.endsWith('/settings/smtp/test'));
    req.flush(
      { detail: 'El servidor SMTP rechazó las credenciales.' },
      { status: 502, statusText: 'Bad Gateway' }
    );

    expect(component.smtpLoading).toBe(false);
    expect(component.smtpError).toBe('El servidor SMTP rechazó las credenciales.');
    expect(notificationService.error).toHaveBeenCalledWith(component.smtpError);
  });

  it('updates medication notification readiness after saving SMTP', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    component.smtpForm.setValue({
      host: 'smtp.example.test',
      port: 587,
      username: 'mailer',
      password: 'secret',
      encryptionMode: 'starttls',
      fromAddress: 'no-reply@example.test',
      fromName: ''
    });

    component.saveSmtp();

    const request = httpMock.expectOne((req) => req.url.endsWith('/settings/smtp'));
    expect(request.request.method).toBe('PUT');
    request.flush({
      ...smtpSettings,
      host: 'smtp.example.test',
      username: 'mailer',
      from_address: 'no-reply@example.test',
      has_password: true,
      password_masked: 'se***et'
    });

    expect(component.medicationExpirySmtpConfigured).toBe(true);
    expect(component.status('medicamentos')).toEqual({ tone: 'success', label: 'Día 1 · 02:00' });
  });

  it('exports warehouse snapshot', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');
    vi.spyOn(component as unknown as { downloadSnapshot: (snapshot: unknown) => void }, 'downloadSnapshot').mockImplementation(() => {});

    component.exportWarehouse();

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/export`);
    req.flush({ warehouse: { id: 'wh-test' }, boxes: [], items: [] });

    expect(component.transferMessage).toBe('Copia exportada.');
    expect(notificationService.success).toHaveBeenCalledWith('Copia exportada.');
  });

  it('force syncs warehouse via sync service', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');
    vi.spyOn(syncService, 'forceSync').mockResolvedValue({
      queueCountBefore: 1,
      queueCountAfter: 0,
      applied: 2,
      skipped: 0,
      rejected: 0,
      conflicts: 0,
      lastSeq: 42
    });

    await component.forceSync();

    expect(syncService.forceSync).toHaveBeenCalledWith('wh-test');
    expect(component.syncMessage).toContain('Sync completado');
    expect(notificationService.success).toHaveBeenCalled();
    expect(component.syncLoading).toBe(false);
  });

  it('shows how to continue when a manual sync reaches the page limit', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    vi.spyOn(syncService, 'forceSync').mockResolvedValue({
      queueCountBefore: 0,
      queueCountAfter: 0,
      applied: 0,
      skipped: 0,
      rejected: 0,
      conflicts: 0,
      lastSeq: 5000,
      hasMore: true
    });

    await component.forceSync();
    component.selectSection('sync');
    fixture.detectChanges();

    expect(component.syncMessage).toContain('Quedan cambios pendientes');
    expect(fixture.nativeElement.textContent).toContain('Forzar sync');
  });

  it('reports stale commands discarded after a permanent purge', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    vi.spyOn(syncService, 'forceSync').mockResolvedValue({
      queueCountBefore: 1,
      queueCountAfter: 0,
      applied: 0,
      skipped: 0,
      rejected: 1,
      conflicts: 0,
      lastSeq: 43
    });

    await component.forceSync();

    expect(component.syncMessage).toContain('Descartados por purga: 1.');
  });

  it('imports warehouse JSON successfully', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');
    const confirm = vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(true);

    const payload = { warehouse: { id: 'wh-test' }, boxes: [], items: [] };
    const file = new File([JSON.stringify(payload)], 'export.json', { type: 'application/json' });
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [file] });

    await component.importWarehouse({ target: input } as unknown as Event);

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ itemName: 'export.json', confirmLabel: 'Importar' }));
    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/import`);
    expect(req.request.method).toBe('POST');
    req.flush({
      message: 'Importado',
      boxes_upserted: 2,
      items_upserted: 5,
      stock_movements_upserted: 1,
      medication_boxes_upserted: 3
    });

    expect(component.transferMessage).toBe('Importado: 2 cajas, 5 artículos, 3 cajas físicas y 1 movimientos.');
    expect(notificationService.success).toHaveBeenCalledWith('Importación completada correctamente.');
  });

  it('shows error for invalid import JSON', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'error');

    const file = new File(['not-json'], 'bad.json', { type: 'application/json' });
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [file] });

    await component.importWarehouse({ target: input } as unknown as Event);

    expect(component.transferError).toBe('Archivo JSON inválido.');
    expect(notificationService.error).toHaveBeenCalledWith('Archivo JSON inválido.');
    httpMock.expectNone(`${environment.apiBaseUrl}/warehouses/wh-test/import`);
  });
  it('does not send the import when the confirmation is cancelled', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(false);
    const file = new File([JSON.stringify({ warehouse: { id: 'wh-test' } })], 'copia.json', { type: 'application/json' });
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [file] });

    await component.importWarehouse({ target: input } as unknown as Event);

    httpMock.expectNone(`${environment.apiBaseUrl}/warehouses/wh-test/import`);
    expect(component.transferMessage).toBe('');
  });

  it('shows the state of each section and «Falta la clave» without an AI key', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    const tabs = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]') as NodeListOf<HTMLElement>).map((tab) => tab.textContent?.replace(/\s+/g, ' ').trim());

    expect(tabs).toEqual([
      'Correo: Sin configurar',
      'IA: Falta la clave',
      'Avisos de medicamentos: SMTP pendiente',
      'Sincronización: Al día',
      'Copias: Exportar o importar'
    ]);
    component.syncConflictsCount = 2;
    expect(component.status('sync')).toEqual({ tone: 'danger', label: '2 conflictos' });
  });

  it('shows the default medication schedule and missing SMTP requirement', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    component.selectSection('medicamentos');
    fixture.detectChanges();

    expect(component.medicationExpiryForm.getRawValue()).toEqual({ dayOfMonth: 1, hourOfDay: 2, maxAttempts: 3 });
    expect(fixture.nativeElement.textContent).toContain('Los avisos requieren configurar SMTP');
    expect(fixture.nativeElement.textContent).toContain('Europe/Madrid');
  });

  it('saves the retry limit and schedule and displays server exhaustion state', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    component.selectSection('medicamentos');
    component.medicationExpiryForm.setValue({ dayOfMonth: 12, hourOfDay: 19, maxAttempts: 8 });
    component.saveMedicationExpiry();

    const request = httpMock.expectOne((req) => req.url.endsWith('/settings/medication-expiry'));
    expect(request.request.method).toBe('PUT');
    expect(request.request.params.get('warehouse_id')).toBe('wh-test');
    expect(request.request.body).toEqual({ day_of_month: 12, hour_of_day: 19, max_attempts: 8 });
    request.flush({
      ...medicationExpirySettings,
      day_of_month: 12,
      hour_of_day: 19,
      max_attempts: 6,
      exhausted_deliveries: 2,
      exhausted_failure_categories: ['timeout'],
      smtp_configured: true
    });
    fixture.detectChanges();

    expect(component.medicationExpiryMessage).toBe('Configuración de avisos guardada.');
    expect(component.medicationExpiryForm.controls.maxAttempts.value).toBe(6);
    expect(component.medicationExpiryExhaustedDeliveries).toBe(2);
    expect(component.medicationExpiryFailureCategoryLabels).toBe('tiempo de espera');
    expect(fixture.nativeElement.textContent).toContain('2 entregas agotaron el límite');
    expect(component.status('medicamentos')).toEqual({ tone: 'success', label: 'Día 12 · 19:00' });
  });

  it('prevents saving an invalid retry limit', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    component.medicationExpiryForm.setValue({ dayOfMonth: 1, hourOfDay: 2, maxAttempts: 1.5 });

    component.saveMedicationExpiry();

    expect(component.medicationExpiryForm.invalid).toBe(true);
    httpMock.expectNone((req) => req.url.endsWith('/settings/medication-expiry') && req.method === 'PUT');
  });

  it('shows an error when saving medication expiry settings fails', async () => {
    const fixture = await createSettings();
    const component = fixture.componentInstance;
    component.medicationExpiryForm.setValue({ dayOfMonth: 12, hourOfDay: 19, maxAttempts: 4 });

    component.saveMedicationExpiry();

    const request = httpMock.expectOne((req) => req.url.endsWith('/settings/medication-expiry'));
    request.flush({ detail: 'Validation failed' }, { status: 422, statusText: 'Unprocessable Entity' });

    expect(component.medicationExpiryLoading).toBe(false);
    expect(component.medicationExpiryError).toBe('No se pudo guardar la configuración de avisos.');
    expect(component.medicationExpiryForm.controls.maxAttempts.value).toBe(4);
  });

  it('points each tab at its panel and moves between tabs with the arrow keys', async () => {
    const fixture = await createSettings();
    // Earlier tests may leave another section in the URL hash.
    fixture.componentInstance.selectSection('correo');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tab = (id: string) => el.querySelector(`#cfg-tab-${id}`) as HTMLElement;
    expect(tab('ia').getAttribute('aria-controls')).toBe('ia');
    expect(tab('correo').getAttribute('aria-controls')).toBe('cfg-panel-correo');
    expect(el.querySelector('#' + tab('correo').getAttribute('aria-controls'))).not.toBeNull();
    expect(tab('correo').getAttribute('tabindex')).toBe('0');
    expect(tab('ia').getAttribute('tabindex')).toBe('-1');

    tab('correo').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(tab('ia').getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('#ia')).not.toBeNull();

    tab('ia').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(tab('copias').getAttribute('aria-selected')).toBe('true');
    tab('copias').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(tab('correo').getAttribute('aria-selected')).toBe('true');
  });

  it('never puts a saved AI key back in the form', async () => {
    const fixture = await createStandaloneComponent(SettingsComponent);
    httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne((request) => request.url.includes('/settings/smtp')).flush({ ...smtpSettings, host: 'smtp.example.test', from_address: 'no-reply@example.test', has_password: true, password_masked: 'ab***yz' });
    httpMock.expectOne((request) => request.url.includes('/settings/llm')).flush({ ...llmSettings, has_api_key: true, api_key_value: 'secret-key' });
    httpMock.expectOne((request) => request.url.includes('/settings/medication-expiry')).flush(medicationExpirySettings);
    await vi.waitFor(() => expect(SyncService.prototype.pull).toHaveBeenCalled());
    const component = fixture.componentInstance;
    component.selectSection('ia');
    fixture.detectChanges();

    expect(component.llmForm.getRawValue().apiKey).toBe('');
    expect(component.status('ia')).toEqual({ tone: 'success', label: 'Configurada' });
    expect(component.status('correo')).toEqual({ tone: 'success', label: 'Configurado' });
    expect(fixture.nativeElement.textContent).not.toContain('secret-key');
    expect(fixture.nativeElement.textContent).toContain('Hay una clave guardada');
  });
});
