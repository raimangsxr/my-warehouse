import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testIntakeBatch, testIntakeDraft } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BatchCaptureComponent } from './batch-capture.component';

const UPLOAD = `${environment.apiBaseUrl}/warehouses/wh-test/intake/batches/batch-test/photos`;

describe('BatchCaptureComponent', () => {
  let httpMock: HttpTestingController;
  afterEach(() => httpMock?.verify());

  async function setup() {
    await TestBed.configureTestingModule({ imports: [BatchCaptureComponent], providers: provideCommonTestProviders() }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BatchCaptureComponent);
    fixture.componentRef.setInput('warehouseId', 'wh-test');
    fixture.componentRef.setInput('batchId', 'batch-test');
    fixture.detectChanges();
    return fixture;
  }

  function choose(fixture: Awaited<ReturnType<typeof setup>>, names: string[]) {
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const files = names.map((name) => new File(['x'], name, { type: 'image/jpeg' }));
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('uploads photos one by one and keeps going after a failed one', async () => {
    const fixture = await setup();
    const uploaded = vi.fn();
    fixture.componentInstance.uploaded.subscribe(uploaded);
    choose(fixture, ['a.jpg', 'b.jpg', 'c.jpg']);
    expect(fixture.componentInstance.busy()).toBe(true);

    httpMock.expectOne(UPLOAD).flush({ batch: testIntakeBatch(), drafts: [testIntakeDraft({ id: 'a' })], uploaded_count: 1 });
    httpMock.expectOne(UPLOAD).flush('boom', { status: 500, statusText: 'Server Error' });
    httpMock.expectOne(UPLOAD).flush({ batch: testIntakeBatch(), drafts: [testIntakeDraft({ id: 'c' })], uploaded_count: 1 });
    fixture.detectChanges();

    expect(uploaded).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.failedCount()).toBe(1);
    expect(fixture.componentInstance.busy()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Reintentar fallos');

    fixture.componentInstance.retryFailed();
    httpMock.expectOne(UPLOAD).flush({ batch: testIntakeBatch(), drafts: [testIntakeDraft({ id: 'b' })], uploaded_count: 1 });
    expect(uploaded).toHaveBeenCalledTimes(3);
    expect(fixture.componentInstance.queue()).toEqual([]);
  });

  it('stops the queue when the batch is left', async () => {
    const fixture = await setup();
    const uploaded = vi.fn();
    fixture.componentInstance.uploaded.subscribe(uploaded);
    choose(fixture, ['a.jpg', 'b.jpg']);
    const first = httpMock.expectOne(UPLOAD);
    fixture.destroy();
    expect(first.cancelled).toBe(true);
    httpMock.expectNone(UPLOAD);
    expect(uploaded).not.toHaveBeenCalled();
  });

  it('opens the file picker when the device has no camera', async () => {
    const fixture = await setup();
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    try {
      fixture.componentInstance.open();
    } finally {
      if (original) Object.defineProperty(navigator, 'mediaDevices', original);
      else delete (navigator as unknown as Record<string, unknown>)['mediaDevices'];
    }
    expect(click).toHaveBeenCalled();
    expect(fixture.componentInstance.overlayOpen()).toBe(false);
  });
});
