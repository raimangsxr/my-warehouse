import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testIntakeBatch, testIntakeDraft } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { NotificationService } from '../services/notification.service';
import { ItemIntakeBatchComponent } from './item-intake-batch.component';
import { ConfirmDialogService } from '../ui/confirm-dialog';

describe('ItemIntakeBatchComponent', () => {
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    vi.spyOn(ConfirmDialogService.prototype, 'confirm').mockResolvedValue(true);
  });

  afterEach(() => {
    vi.mocked(ConfirmDialogService.prototype.confirm).mockRestore();
    httpMock?.verify();
  });

  async function createComponent(batchId = 'batch-test', batchName: string | null = 'Test lot') {
    await TestBed.configureTestingModule({
      imports: [ItemIntakeBatchComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock({ batchId }) }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ItemIntakeBatchComponent);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture.detectChanges();

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/intake/batches/${batchId}`);
    req.flush({
      batch: testIntakeBatch({ id: batchId, name: batchName }),
      drafts: [testIntakeDraft()]
    });

    return fixture;
  }

  it('should create', async () => {
    const fixture = await createComponent();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('builds the batch title from a nonblank name or neutral fallback', async () => {
    const fixture = await createComponent('abcdef12-3456');
    const component = fixture.componentInstance;

    expect(component.batchTitle()).toBe('Test lot');
    for (const name of [null, '', '   ']) {
      component.batch = testIntakeBatch({ id: 'abcdef12-3456', name });
      const title = component.batchTitle();
      expect(title).toBe('Lote sin nombre');
      expect(title).not.toContain('abcdef12');
    }
  });

  it('links back to the batch list', async () => {
    const fixture = await createComponent();
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('.batch-parent-link') as HTMLAnchorElement | null;
    expect(link?.textContent).toContain('Volver a lotes');
    expect(link?.getAttribute('href')).toBe('/app/batches');
  });

  it('maps draft backend status to UI status', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    expect(component.uiStatusOf(testIntakeDraft({ status: 'uploaded' }))).toBe('new');
    expect(component.uiStatusOf(testIntakeDraft({ status: 'ready' }))).toBe('processed');
    expect(component.uiStatusOf(testIntakeDraft({ status: 'committed' }))).toBe('saved');
    expect(component.uiStatusOf(testIntakeDraft({ status: 'error' }))).toBe('error');
  });

  it('returns UI status labels', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    expect(component.uiStatusLabel('new')).toBe('Nuevo');
    expect(component.uiStatusLabel('processed')).toBe('Procesado');
    expect(component.uiStatusLabel('error')).toBe('Error');
    expect(component.uiStatusLabel('saved')).toBe('Guardado');
  });

  it('builds draft title from name or status fallback', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    expect(component.draftTitle(testIntakeDraft({ name: 'Drill' }))).toBe('Drill');
    expect(component.draftTitle(testIntakeDraft({ name: null, status: 'ready' }))).toBe('Artículo procesado');
  });

  it('formats confidence as rounded percent', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    expect(component.confidencePercent(0.856)).toBe(86);
    expect(component.confidencePercent(0.4)).toBe(40);
  });

  it('deletes batch after confirmation', async () => {
    const fixture = await createComponent('batch-del', null);
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');

    await component.deleteBatch();

    expect(ConfirmDialogService.prototype.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: '¿Eliminar el lote?', itemName: 'Lote sin nombre' })
    );

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/intake/batches/batch-del`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'deleted' });

    expect(notificationService.success).toHaveBeenCalledWith('Lote eliminado.');
    expect(router.navigate).toHaveBeenCalledWith(['/app/batches']);
  });

  it('uploads every selected photo one after another', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance as unknown as { enqueueFiles(files: File[]): void };
    const photos = ['a.png', 'b.png', 'c.png'].map((name) => new File(['x'], name, { type: 'image/png' }));
    const uploadUrl = `${environment.apiBaseUrl}/warehouses/wh-test/intake/batches/batch-test/photos`;

    component.enqueueFiles(photos);

    for (const [index] of photos.entries()) {
      const req = httpMock.expectOne(uploadUrl);
      expect((req.request.body as FormData).get('files')).toEqual(photos[index]);
      httpMock.expectNone(uploadUrl);
      req.flush({
        batch: testIntakeBatch(),
        drafts: [testIntakeDraft({ id: `draft-${index}`, status: 'uploaded' })],
        uploaded_count: 1
      });
    }
    httpMock.expectNone(uploadUrl);
  });
});
