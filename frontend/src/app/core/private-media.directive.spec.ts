import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from './environment';
import { PrivateMediaDirective } from './private-media.directive';

@Component({
  standalone: true,
  imports: [PrivateMediaDirective],
  template: '<img [privateMedia]="photo" alt="Foto" />'
})
class HostComponent {
  photo = `${environment.apiBaseUrl.replace(/\/api$/, '')}/media/warehouse-a/photo.png`;
}

describe('PrivateMediaDirective', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads historical media through the authenticated API and revokes blob URLs', () => {
    const create = vi.fn(() => 'blob:private-photo');
    const revoke = vi.fn();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(HostComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(image.getAttribute('src')).toBeNull();
    expect(image.getAttribute('aria-busy')).toBe('true');
    http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-a/photo.png`)
      .flush(new Blob(['image'], { type: 'image/png' }));
    expect(image.src).toContain('blob:private-photo');
    expect(image.hasAttribute('aria-busy')).toBe(false);

    fixture.componentInstance.photo = '/media/warehouse-b/next.png';
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:private-photo');
    expect(image.getAttribute('src')).toBeNull();
    http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-b/next.png`)
      .flush(new Blob(['next'], { type: 'image/png' }));

    fixture.componentInstance.photo = 'https://example.com/public.png';
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(image.src).toBe('https://example.com/public.png');
    fixture.destroy();
    http.verify();
  });

  it('clears loading state and reports forbidden media', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(HostComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-a/photo.png`)
      .flush(new Blob([]), { status: 403, statusText: 'Forbidden' });
    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(image.getAttribute('data-media-error')).toBe('forbidden');
    expect(image.hasAttribute('aria-busy')).toBe(false);
    fixture.destroy();
    http.verify();
  });

  it('keeps external catalog images on their original host', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.photo = 'https://catalog.example/media/products/photo.png';
    fixture.detectChanges();
    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(image.src).toBe('https://catalog.example/media/products/photo.png');
    TestBed.inject(HttpTestingController).expectNone(() => true);
    fixture.destroy();
  });
});
