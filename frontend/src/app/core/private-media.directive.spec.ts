import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from './environment';
import { PrivateMediaDirective } from './private-media.directive';

const WAREHOUSE_A = '11111111-1111-4111-8111-111111111111';
const WAREHOUSE_B = '22222222-2222-4222-8222-222222222222';
const WAREHOUSE_C = '33333333-3333-4333-8333-333333333333';
const BATCH_ID = '44444444-4444-4444-8444-444444444444';

const PRIVATE_MEDIA_URL_CASES = [
  {
    description: 'historical URLs from a different host and protocol',
    photoUrl: `https://legacy.example/media/${WAREHOUSE_A}/items/legacy.png`,
    apiPath: `${WAREHOUSE_A}/items/legacy.png`
  },
  {
    description: 'absolute URLs returned by new uploads',
    photoUrl: `${environment.apiBaseUrl.replace(/\/api$/, '')}/media/${WAREHOUSE_B}/fresh.png`,
    apiPath: `${WAREHOUSE_B}/fresh.png`
  },
  {
    description: 'relative warehouse media paths',
    photoUrl: `/media/${WAREHOUSE_C}/intake/${BATCH_ID}/photo.webp`,
    apiPath: `${WAREHOUSE_C}/intake/${BATCH_ID}/photo.webp`
  }
];

@Component({
  standalone: true,
  imports: [PrivateMediaDirective],
  template: '<img [privateMedia]="photo" alt="Foto" />'
})
class HostComponent {
  photo = `${environment.apiBaseUrl.replace(/\/api$/, '')}/media/${WAREHOUSE_A}/photo.png`;
}

@Component({
  standalone: true,
  imports: [PrivateMediaDirective],
  template: '<img [privateMedia]="photo" alt="Foto" loading="lazy" />'
})
class LazyHostComponent {
  photo = `${environment.apiBaseUrl.replace(/\/api$/, '')}/media/${WAREHOUSE_A}/photo.png`;
}

@Component({
  standalone: true,
  imports: [PrivateMediaDirective],
  template: '<img [privateMedia]="photo" alt="Foto" (mediaSettled)="settled.push($event)" />'
})
class SettledHostComponent {
  photo: string | null = `${environment.apiBaseUrl.replace(/\/api$/, '')}/media/${WAREHOUSE_A}/photo.png`;
  settled: string[] = [];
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
    const firstRequest = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_A}/photo.png`);
    firstRequest.flush(new Blob(['image'], { type: 'image/png' }));
    expect(image.src).toContain('blob:private-photo');
    expect(image.hasAttribute('aria-busy')).toBe(false);

    fixture.componentInstance.photo = `/media/${WAREHOUSE_B}/next.png`;
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:private-photo');
    expect(image.getAttribute('src')).toBeNull();
    http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_B}/next.png`)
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
    http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_A}/photo.png`)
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
    fixture.componentInstance.photo = `${window.location.origin}/media/${WAREHOUSE_A}/legacy.png`;
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_A}/legacy.png`);
    request.flush(new Blob(['legacy image'], { type: 'image/png' }));

    expect(image.src).toContain('blob:private-photo');
    http.expectNone((candidate) => /\/media\//.test(candidate.url));
    fixture.destroy();
    http.verify();
  });

  it.each(PRIVATE_MEDIA_URL_CASES)('routes $description through the private API', ({ photoUrl, apiPath }) => {
    URL.createObjectURL = vi.fn(() => 'blob:private-photo');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.photo = photoUrl;
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(image.getAttribute('src')).toBeNull();
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/${apiPath}`);
    expect(request.request.method).toBe('GET');
    request.flush(new Blob(['private image'], { type: 'image/png' }));

    expect(image.getAttribute('src')).toContain('blob:private-photo');
    expect(image.getAttribute('src')).not.toContain('/media/');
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
    const firstRequest = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_A}/photo.png`);

    fixture.componentInstance.photo = `/media/${WAREHOUSE_B}/next.png`;
    fixture.detectChanges();
    expect(firstRequest.cancelled).toBe(true);
    expect(firstObserver.disconnect).toHaveBeenCalled();
    http.expectNone(() => true);

    const secondObserver = MockIntersectionObserver.instances[1];
    secondObserver.enter();
    const secondRequest = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_B}/next.png`);
    expect(secondRequest.cancelled).toBe(false);

    fixture.componentInstance.photo = `/media/${WAREHOUSE_C}/final.png`;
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
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_A}/photo.png`);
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

  describe('settlement', () => {
    function settledFixture(photo?: string | null) {
      URL.createObjectURL = vi.fn(() => 'blob:private-photo');
      URL.revokeObjectURL = vi.fn();
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      const fixture = TestBed.createComponent(SettledHostComponent);
      if (photo !== undefined) fixture.componentInstance.photo = photo;
      fixture.detectChanges();
      return {
        fixture,
        http: TestBed.inject(HttpTestingController),
        image: fixture.nativeElement.querySelector('img') as HTMLImageElement,
      };
    }

    it('loads without waiting for an observer and reports once the image is displayed', () => {
      const observer = vi.fn();
      vi.stubGlobal('IntersectionObserver', observer);
      const { fixture, http, image } = settledFixture();
      http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_A}/photo.png`)
        .flush(new Blob(['image'], { type: 'image/png' }));
      expect(observer).not.toHaveBeenCalled();
      expect(fixture.componentInstance.settled).toEqual([]);

      image.dispatchEvent(new Event('load'));
      image.dispatchEvent(new Event('load'));
      expect(fixture.componentInstance.settled).toEqual(['loaded']);
      fixture.destroy();
      http.verify();
    });

    it('reports failed downloads and undecodable images as errors', () => {
      const { fixture, http, image } = settledFixture();
      http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_A}/photo.png`)
        .flush(new Blob([]), { status: 404, statusText: 'Not Found' });
      expect(fixture.componentInstance.settled).toEqual(['error']);

      fixture.componentInstance.photo = 'https://example.com/broken.png';
      fixture.detectChanges();
      image.dispatchEvent(new Event('error'));
      expect(fixture.componentInstance.settled).toEqual(['error', 'error']);
      fixture.destroy();
      http.verify();
    });

    it('reports offline photos as errors and never settles an empty photo', () => {
      const descriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      const offline = settledFixture();
      expect(offline.fixture.componentInstance.settled).toEqual(['error']);
      offline.http.expectNone(() => true);
      offline.fixture.destroy();
      if (descriptor) Object.defineProperty(navigator, 'onLine', descriptor);
      else Reflect.deleteProperty(navigator, 'onLine');

      TestBed.resetTestingModule();
      const empty = settledFixture(null);
      empty.image.dispatchEvent(new Event('error'));
      expect(empty.fixture.componentInstance.settled).toEqual([]);
      empty.fixture.destroy();
    });
  });
});
