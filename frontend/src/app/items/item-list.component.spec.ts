import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { authInterceptor } from '../core/auth.interceptor';
import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ItemListComponent } from './item-list.component';

const WAREHOUSE_ID = '11111111-1111-4111-8111-111111111111';

describe('ItemListComponent', () => {
  afterEach(() => {
    localStorage.removeItem('mw_access_token');
    vi.unstubAllGlobals();
  });

  async function createList(item = testItem({ id: 'item-1', box_path: ['Root', 'Shelf'] }), authenticated = false) {
    await TestBed.configureTestingModule({
      imports: [ItemListComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders([], authenticated ? [authInterceptor] : []),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock() }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ItemListComponent);
    fixture.componentInstance.items = [item];
    fixture.componentInstance.boxPathIdsByItemId = { [item.id]: ['box-1', 'box-2'] };
    fixture.detectChanges();
    return fixture;
  }

  it('loads historical item photos through the authenticated private media API', async () => {
    localStorage.setItem('mw_access_token', 'media-test-token');
    vi.stubGlobal('IntersectionObserver', undefined);
    URL.createObjectURL = vi.fn(() => 'blob:list-photo');
    URL.revokeObjectURL = vi.fn();
    const fixture = await createList(testItem({ id: 'item-1', photo_url: `/media/${WAREHOUSE_ID}/list.png` }), true);

    const http = TestBed.inject(HttpTestingController);
    const image = fixture.nativeElement.querySelector('.table-avatar img') as HTMLImageElement;
    expect(image.getAttribute('src')).toBeNull();
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_ID}/list.png`);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer media-test-token');
    request.flush(new Blob(['list image'], { type: 'image/png' }));

    expect(image.src).toContain('blob:list-photo');
    expect(image.getAttribute('src')).not.toContain('/media/');
    http.expectNone((candidate) => /\/media\//.test(candidate.url));
    fixture.destroy();
    http.verify();
  });

  it('should create', async () => {
    const fixture = await createList();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('enables path links when ids match path segments', async () => {
    const fixture = await createList();
    const component = fixture.componentInstance;
    const item = testItem({ box_path: ['Root', 'Shelf'] });

    component.showPathLinks = true;
    component.boxPathIdsByItemId = { [item.id]: ['box-1', 'box-2'] };
    expect(component.canLinkPath(item)).toBe(true);
    expect(component.pathIdsFor(item)).toEqual(['box-1', 'box-2']);
  });
});
