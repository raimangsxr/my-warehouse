import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testIntakeBatch, testIntakeDraft } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { IntakeBatch, IntakeDraft } from '../services/intake.service';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { BatchReviewComponent } from './batch-review.component';

const API = `${environment.apiBaseUrl}/warehouses/wh-test/intake`;
const BATCH = `${API}/batches/batch-test`;

describe('BatchReviewComponent', () => {
  let httpMock: HttpTestingController;
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (document as unknown as Record<string, unknown>)['visibilityState'];
    httpMock?.verify();
  });

  async function setup(drafts: IntakeDraft[], options: { narrow?: boolean; admin?: boolean; status?: IntakeBatch['status']; medication?: boolean } = {}) {
    await TestBed.configureTestingModule({
      imports: [BatchReviewComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock({ batchId: 'batch-test' }) },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: !!options.narrow, breakpoints: {} } satisfies BreakpointState) } },
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    if (options.admin) TestBed.inject(WarehouseService).selectedWarehouseRole.set('administrator');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(BatchReviewComponent);
    fixture.detectChanges();
    httpMock.expectOne(BATCH).flush({ batch: testIntakeBatch({
      name: options.medication ? 'Botiquín' : 'Ferretería',
      target_box_name: options.medication ? 'Medicamentos' : 'Garaje',
      target_box_kind: options.medication ? 'medication' : 'normal',
      status: options.status ?? 'drafting',
    }), drafts });
    fixture.detectChanges();
    return fixture;
  }

  const saveButton = (el: HTMLElement) => el.querySelector('.br__save') as HTMLButtonElement;

  it('saves every ready draft into the box in one go', async () => {
    const fixture = await setup([testIntakeDraft({ id: 'a', status: 'ready' }), testIntakeDraft({ id: 'b', status: 'ready' })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.br__card-stepper mw-direct-quantity')).not.toBeNull();
    expect(el.querySelector('footer')?.getAttribute('data-mode')).toBe('complete');
    expect(saveButton(el).textContent).toContain('Guardar los 2 artículos en Garaje');
    const success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    saveButton(el).click();
    const commit = httpMock.expectOne(`${BATCH}/commit`);
    expect(commit.request.body).toEqual({});
    commit.flush({ batch: testIntakeBatch({ status: 'committed' }), created: 2, skipped: 0, errors: 0 });
    httpMock.expectOne(BATCH).flush({ batch: testIntakeBatch({ status: 'committed' }), drafts: [testIntakeDraft({ id: 'a', status: 'committed' }), testIntakeDraft({ id: 'b', status: 'committed' })] });
    expect(success).toHaveBeenCalledWith('Se guardaron 2 artículos en Garaje.');
  });

  it('offers a partial save when some drafts still need attention', async () => {
    const fixture = await setup([testIntakeDraft({ id: 'a', status: 'ready' }), testIntakeDraft({ id: 'b', status: 'review' })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('footer')?.getAttribute('data-mode')).toBe('partial');
    expect(saveButton(el).textContent).toContain('Guardar 1 de 2 (parcial)');
    expect(el.textContent).toContain('1 borrador requiere atención y se quedará en el lote.');
    expect(saveButton(el).disabled).toBe(false);
  });

  it('autosaves medication box metadata, preserves it on refresh, and only enables save when complete', async () => {
    const blankBox = { id: 'proposal-1', position: 0, expiry_month: null, expiry_year: null, content_level: null };
    const initial = testIntakeDraft({
      id: 'med-1',
      status: 'ready',
      medication_boxes: [blankBox],
      is_complete: false,
      can_save: false,
    });
    const fixture = await setup([initial], { medication: true });
    const component = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;

    expect(component.counts().review).toBe(1);
    expect(component.cardSub(initial)).toContain('Completa caducidad y contenido');
    expect(el.querySelector('.br__card-stepper')).toBeNull();
    expect(saveButton(el).disabled).toBe(true);

    vi.useFakeTimers();
    component.onMedicationBoxesChange(initial, [{
      id: 'proposal-1', expiry_month: 9, expiry_year: 2027, content_level: 'poco',
    }]);
    fixture.detectChanges();
    expect(component.medicationSyncPending()).toBe(true);
    expect(saveButton(el).disabled).toBe(true);
    vi.advanceTimersByTime(300);
    const patch = httpMock.expectOne(`${API}/drafts/med-1`);
    expect(patch.request.body).toEqual({ medication_boxes: [{
      id: 'proposal-1', expiry_month: 9, expiry_year: 2027, content_level: 'poco',
    }] });

    component.reload();
    httpMock.expectOne(BATCH).flush({
      batch: testIntakeBatch({ target_box_kind: 'medication', target_box_name: 'Medicamentos' }),
      drafts: [initial],
    });
    expect(component.editorOf(component.drafts()[0]).medicationBoxes).toEqual([{
      id: 'proposal-1', expiry_month: 9, expiry_year: 2027, content_level: 'poco',
    }]);

    const saved = testIntakeDraft({
      id: 'med-1',
      status: 'ready',
      medication_boxes: [{ id: 'proposal-1', position: 0, expiry_month: 9, expiry_year: 2027, content_level: 'poco' }],
      is_complete: true,
      can_save: true,
    });
    patch.flush(saved);
    fixture.detectChanges();
    expect(component.medicationSyncPending()).toBe(false);
    expect(component.save()).toMatchObject({ ready: 1, mode: 'complete' });
    expect(saveButton(el).disabled).toBe(false);
    expect(component.cardSub(saved)).toBe('1 caja física');
  });

  it('disables saving when nothing is ready', async () => {
    const fixture = await setup([testIntakeDraft({ id: 'b', status: 'review' })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('footer')?.getAttribute('data-mode')).toBe('none');
    expect(saveButton(el).disabled).toBe(true);
    expect(saveButton(el).textContent).toContain('Nada listo para guardar');
  });

  it('marks a draft to review or unidentified as ready, and needs a name', async () => {
    const unidentified = testIntakeDraft({ id: 'e', status: 'error', name: null, error_message: 'Archivo dañado' });
    const fixture = await setup([testIntakeDraft({ id: 'r', status: 'review', name: 'Llave' }), unidentified]);
    const component = fixture.componentInstance;
    const error = vi.spyOn(TestBed.inject(NotificationService), 'error');
    component.markReady(unidentified);
    expect(error).toHaveBeenCalledWith('El nombre es obligatorio para marcar el artículo como listo.');
    httpMock.expectNone(`${API}/drafts/e`);

    component.onFieldChange(unidentified, 'name', 'Martillo');
    component.markReady(component.drafts()[1]);
    const patch = httpMock.expectOne(`${API}/drafts/e`);
    expect(patch.request.body).toMatchObject({ name: 'Martillo', status: 'ready' });
    patch.flush(testIntakeDraft({ id: 'e', status: 'ready', name: 'Martillo' }));

    component.markReady(component.drafts()[0]);
    httpMock.expectOne(`${API}/drafts/r`).flush(testIntakeDraft({ id: 'r', status: 'ready', name: 'Llave' }));
    fixture.detectChanges();
    expect(component.save().mode).toBe('complete');
  });

  it('opens the draft that needs attention first, without opening the sheet on phones', async () => {
    const fixture = await setup([testIntakeDraft({ id: 'a', status: 'ready' }), testIntakeDraft({ id: 'b', status: 'review' })], { narrow: true });
    expect(fixture.componentInstance.selectedId()).toBe('b');
    expect(fixture.componentInstance.sheetOpen()).toBe(false);
    (fixture.nativeElement.querySelector('.br__card-open') as HTMLButtonElement).click();
    expect(fixture.componentInstance.sheetOpen()).toBe(true);
    expect(fixture.componentInstance.selectedId()).toBe('a');
    fixture.detectChanges();
    const sheet = document.querySelector('[role="dialog"][aria-label="Editar borrador"]') ?? fixture.nativeElement;
    expect(sheet.querySelector('[aria-label="Cerrar detalle"]')).toBeNull();
  });

  it('gathers AI failures in one notice with a link to settings for administrators', async () => {
    const message = 'No hay API key de IA configurada para procesar el lote.';
    const fixture = await setup(
      [testIntakeDraft({ id: 'a', status: 'error', error_message: message }), testIntakeDraft({ id: 'b', status: 'error', error_message: message })],
      { admin: true },
    );
    const notice = fixture.nativeElement.querySelector('.br__notice') as HTMLElement;
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain('La IA no está configurada');
    expect(notice.querySelector('a')?.getAttribute('href')).toBe('/app/settings#ia');
    expect(notice.textContent).toContain('Reprocesar 2 fotos');
  });

  it('clears retryable errors and locks their editors as soon as batch reprocessing starts', async () => {
    const message = 'No hay API key de IA configurada para procesar el lote.';
    const fixture = await setup([testIntakeDraft({ id: 'a', status: 'error', error_message: message })]);
    (fixture.nativeElement.querySelector('.br__notice button') as HTMLButtonElement).click();
    const start = httpMock.expectOne(`${BATCH}/start`);
    expect(start.request.body).toEqual({ retry_errors: true });
    start.flush({ message: 'Reprocesado secuencial de errores iniciado.', batch: testIntakeBatch({ status: 'processing' }) });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.br__notice')).toBeNull();
    expect(fixture.nativeElement.querySelector('.br__card-error')).toBeNull();
    expect(fixture.componentInstance.drafts()[0].status).toBe('processing');
  });

  it('filters drafts by status', async () => {
    const fixture = await setup([testIntakeDraft({ id: 'a', status: 'ready' }), testIntakeDraft({ id: 'b', status: 'review' })]);
    const el = fixture.nativeElement as HTMLElement;
    const chip = Array.from(el.querySelectorAll('.br__chip')).find((button) => button.textContent?.includes('Revisar')) as HTMLButtonElement;
    chip.click();
    fixture.detectChanges();
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelectorAll('.br__card').length).toBe(1);
  });

  it('starts processing photos left uploaded, once, so a missing AI key turns into its notice', async () => {
    const fixture = await setup([testIntakeDraft({ id: 'u1', status: 'uploaded', name: null }), testIntakeDraft({ id: 'u2', status: 'uploaded', name: null })]);
    const start = httpMock.expectOne(`${BATCH}/start`);
    expect(start.request.body).toEqual({ retry_errors: false });
    start.flush({ message: 'Procesamiento iniciado.', batch: testIntakeBatch({ status: 'processing' }) });
    fixture.componentInstance.reload();
    const message = 'No hay API key de IA configurada para procesar el lote.';
    httpMock.expectOne(BATCH).flush({
      batch: testIntakeBatch({ status: 'review' }),
      drafts: [testIntakeDraft({ id: 'u1', status: 'error', name: null, error_message: message }), testIntakeDraft({ id: 'u2', status: 'error', name: null, error_message: message })],
    });
    fixture.detectChanges();
    httpMock.expectNone(`${BATCH}/start`);
    expect(fixture.nativeElement.querySelector('.br__notice')?.textContent).toContain('La IA no está configurada');
  });

  it('does not start a batch that is already processing', async () => {
    await setup([testIntakeDraft({ id: 'u1', status: 'uploaded' })], { status: 'processing' });
    httpMock.expectNone(`${BATCH}/start`);
  });

  it('refreshes every 5 s only while the page is visible', async () => {
    vi.useFakeTimers();
    const fixture = await setup([testIntakeDraft({ id: 'a', status: 'processing' })]);
    vi.advanceTimersByTime(5000);
    httpMock.expectOne(BATCH).flush({ batch: testIntakeBatch(), drafts: [testIntakeDraft({ id: 'a', status: 'processing' })] });

    visibility = 'hidden';
    vi.advanceTimersByTime(15000);
    httpMock.expectNone(BATCH);

    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.expectOne(BATCH).flush({ batch: testIntakeBatch(), drafts: [testIntakeDraft({ id: 'a', status: 'ready' })] });
    fixture.destroy();
  });
});
