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

@Component({
  standalone: true,
  imports: [PrivateMediaDirective],
  template: '<img [privateMedia]="photo" alt="Foto" loading="lazy" />'
})
class LazyHostComponent {
  photo = `${environment.apiBaseUrl.replace(/\/api$/, '')}/media/warehouse-a/photo.png`;
}

class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];

  readonly observe = vi.fn((target: Element) => {
    this.target = target;
  });
  readonly disconnect = vi.fn();
  readonly unobserve = vi.fn();
  readonly takeRecords = vi.fn(() => []);
  readonly root = null;
  readonly rootMargin = '0px';
  readonly thresholds: number[] = [];
  private target?: Element;

  constructor(private readonly callback: IntersectionObserverCallback) {
    MockIntersectionObserver.instances.push(this);
  }

  enter(): void {
    this.callback(
      [{ isIntersecting: true, target: this.target } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver
    );
  }
}

describe('PrivateMediaDirective', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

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
    const firstRequest = http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-a/photo.png`);
    firstRequest.flush(new Blob(['image'], { type: 'image/png' }));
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

  it('translates absolute historical URLs from the app origin to the private API', () => {
    URL.createObjectURL = vi.fn(() => 'blob:private-photo');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.photo = `${window.location.origin}/media/warehouse-a/legacy.png`;
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-a/legacy.png`);
    request.flush(new Blob(['legacy image'], { type: 'image/png' }));

    expect(image.src).toContain('blob:private-photo');
    http.expectNone((candidate) => /\/media\//.test(candidate.url));
    fixture.destroy();
    http.verify();
  });

  it('waits for lazy private images to intersect and cancels observers and requests on change', () => {
    MockIntersectionObserver.instances = [];
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(LazyHostComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    const firstObserver = MockIntersectionObserver.instances[0];
    expect(firstObserver.observe).toHaveBeenCalledWith(image);
    http.expectNone(() => true);

    firstObserver.enter();
    const firstRequest = http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-a/photo.png`);

    fixture.componentInstance.photo = '/media/warehouse-b/next.png';
    fixture.detectChanges();
    expect(firstRequest.cancelled).toBe(true);
    expect(firstObserver.disconnect).toHaveBeenCalled();
    http.expectNone(() => true);

    const secondObserver = MockIntersectionObserver.instances[1];
    secondObserver.enter();
    const secondRequest = http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-b/next.png`);
    expect(secondRequest.cancelled).toBe(false);

    fixture.componentInstance.photo = '/media/warehouse-c/final.png';
    fixture.detectChanges();
    expect(secondRequest.cancelled).toBe(true);

    const finalObserver = MockIntersectionObserver.instances[2];
    fixture.destroy();
    expect(finalObserver.disconnect).toHaveBeenCalled();
    http.verify();
  });

  it('does not load cached media while offline and clears loaded bytes when connectivity drops', () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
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
    expect(image.getAttribute('data-media-error')).toBe('unavailable');
    http.expectNone(() => true);

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/warehouse-a/photo.png`);
    request.flush(new Blob(['image'], { type: 'image/png' }));
    expect(image.src).toContain('blob:private-photo');

    window.dispatchEvent(new Event('offline'));
    expect(image.getAttribute('src')).toBeNull();
    expect(revoke).toHaveBeenCalledWith('blob:private-photo');
    fixture.destroy();
    http.verify();
    if (descriptor) Object.defineProperty(navigator, 'onLine', descriptor);
    else Reflect.deleteProperty(navigator, 'onLine');
  });
});
