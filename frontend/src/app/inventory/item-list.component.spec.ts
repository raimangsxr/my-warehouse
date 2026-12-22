import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { authInterceptor } from '../core/auth.interceptor';
import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { Item } from '../services/item.service';
import { ItemListComponent } from './item-list.component';

const WAREHOUSE_ID = '11111111-1111-4111-8111-111111111111';

describe('ItemListComponent', () => {
  afterEach(() => {
    localStorage.removeItem('mw_access_token');
    vi.unstubAllGlobals();
  });

  async function createList(item: Item = testItem({ id: 'item-1', name: 'Martillo', box_path: ['Root', 'Shelf'] }), inputs: Record<string, unknown> = {}, authenticated = false) {
    await TestBed.configureTestingModule({
      imports: [ItemListComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders([], authenticated ? [authInterceptor] : []),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock() }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ItemListComponent);
    fixture.componentRef.setInput('items', [item]);
    fixture.componentRef.setInput('boxPathIdsByItemId', { [item.id]: ['box-1', 'box-2'] });
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture;
  }

  it('shows medication expiry in list view beside the name', async () => {
    const fixture = await createList(testItem({ box_kind: 'medication', stock: 1, next_expiry: '03/2026' }));
    expect(fixture.nativeElement.querySelector('mw-medication-expiry-badge')?.textContent).toContain('Caducado · 03/2026');
    expect(fixture.nativeElement.querySelector('mw-quantity-stepper')).not.toBeNull();
  });

  it('loads historical item photos through the authenticated private media API', async () => {
    localStorage.setItem('mw_access_token', 'media-test-token');
    vi.stubGlobal('IntersectionObserver', undefined);
    URL.createObjectURL = vi.fn(() => 'blob:list-photo');
    URL.revokeObjectURL = vi.fn();
    const fixture = await createList(testItem({ id: 'item-1', photo_url: `/media/${WAREHOUSE_ID}/list.png` }), {}, true);

    const http = TestBed.inject(HttpTestingController);
    const image = fixture.nativeElement.querySelector('.mw-table__photo img') as HTMLImageElement;
    expect(image.getAttribute('src')).toBeNull();
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_ID}/list.png`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer media-test-token');
    request.flush(new Blob(['list image'], { type: 'image/png' }));

    expect(image.src).toContain('blob:list-photo');
    http.expectNone((candidate) => /\/media\//.test(candidate.url));
    fixture.destroy();
    http.verify();
  });

  it('enables path links when ids match path segments', async () => {
    const fixture = await createList(undefined, { showPathLinks: true });
    const item = fixture.componentInstance.items()[0];
    expect(fixture.componentInstance.canLinkPath(item)).toBe(true);
    expect(fixture.componentInstance.pathIdsFor(item)).toEqual(['box-1', 'box-2']);
  });

  it('gives normal items direct stock editing in the list view', async () => {
    const fixture = await createList(testItem({ id: 'item-1', name: 'Martillo', box_path: ['Root', 'Shelf'], stock: 1 }), { canReprocess: false });
    const spy = vi.fn();
    fixture.componentInstance.stockSet.subscribe(spy);
    const trigger = fixture.nativeElement.querySelector('[aria-label="Stock: 1, editar"]') as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    trigger.click();
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('.mq__input') as HTMLInputElement;
    input.value = '5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalledWith({ item: fixture.componentInstance.items()[0], target: 5, expected: 1 });
  });

  it('opens the item from its name when openable', async () => {
    const fixture = await createList(undefined, { openable: true });
    const spy = vi.fn();
    fixture.componentInstance.open.subscribe(spy);
    (fixture.nativeElement.querySelector('[aria-label="Abrir Martillo"]') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
