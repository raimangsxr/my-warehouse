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
import { ItemCardComponent } from './item-card.component';

const WAREHOUSE_ID = '11111111-1111-4111-8111-111111111111';

describe('ItemCardComponent', () => {
  afterEach(() => localStorage.removeItem('mw_access_token'));

  async function createCard(item: Item = testItem({ name: 'Martillo' }), inputs: Record<string, unknown> = {}, authenticated = false) {
    await TestBed.configureTestingModule({
      imports: [ItemCardComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders([], authenticated ? [authInterceptor] : []),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock() }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ItemCardComponent);
    fixture.componentRef.setInput('item', item);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture;
  }

  const query = (fixture: { nativeElement: HTMLElement }, selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;

  it('shows medication expiry with stock but not for empty or normal items', async () => {
    const fixture = await createCard(testItem({ box_kind: 'medication', stock: 1, next_expiry: '03/2026' }));
    const badge = () => fixture.nativeElement.querySelector('mw-medication-expiry-badge');
    expect(badge()?.textContent).toContain('Caducado · 03/2026');
    expect(fixture.nativeElement.querySelector('mw-quantity-stepper')).not.toBeNull();
    fixture.componentRef.setInput('item', testItem({ box_kind: 'medication', stock: 0, next_expiry: '03/2026' }));
    fixture.detectChanges();
    expect(badge()).toBeNull();
    fixture.componentRef.setInput('item', testItem({ box_kind: 'normal', stock: 1, next_expiry: '03/2026' }));
    fixture.detectChanges();
    expect(badge()).toBeNull();
  });

  it('loads historical item photos through the authenticated private media API', async () => {
    localStorage.setItem('mw_access_token', 'media-test-token');
    URL.createObjectURL = vi.fn(() => 'blob:card-photo');
    URL.revokeObjectURL = vi.fn();
    const fixture = await createCard(testItem({ photo_url: `/media/${WAREHOUSE_ID}/card.png` }), {}, true);

    const http = TestBed.inject(HttpTestingController);
    const image = query(fixture, '.mw-card__photo img') as HTMLImageElement;
    expect(image.getAttribute('src')).toBeNull();
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_ID}/card.png`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer media-test-token');
    request.flush(new Blob(['card image'], { type: 'image/png' }));

    expect(image.src).toContain('blob:card-photo');
    http.expectNone((candidate) => /\/media\//.test(candidate.url));
    fixture.destroy();
    http.verify();
  });

  it('links the box path only with matching path ids', async () => {
    const fixture = await createCard(testItem({ box_path: ['Root', 'Shelf'] }), { showPathLinks: true, boxPathIds: ['box-1'] });
    expect(fixture.componentInstance.canLinkPath()).toBe(false);
    fixture.componentRef.setInput('boxPathIds', ['box-1', 'box-2']);
    fixture.detectChanges();
    expect(fixture.componentInstance.canLinkPath()).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('.mw-card__path-link')).toHaveLength(2);
  });

  it('uses direct stock editing for normal items and keeps the physical stepper for medication', async () => {
    const fixture = await createCard(testItem({ name: 'Martillo', stock: 0 }), { canReprocess: false });
    expect(fixture.nativeElement.querySelector('mw-direct-quantity')).not.toBeNull();
    expect(query(fixture, '[aria-label="Stock: 0, editar"]')).not.toBeNull();
    fixture.componentRef.setInput('item', testItem({ name: 'Analgésico', box_kind: 'medication', stock: 1 }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mw-direct-quantity')).toBeNull();
    expect(fixture.nativeElement.querySelector('mw-quantity-stepper')).not.toBeNull();
  });

  it('shows a truncated accessible note over the photo and inline when there is no photo', async () => {
    const note = 'Objeto frágil en el estante superior junto a la ventana';
    const fixture = await createCard(testItem({ photo_url: '/media/item.png', highlight_note: note }));
    const visibleNote = fixture.nativeElement.querySelector('mw-item-highlight-note') as HTMLElement;
    expect(visibleNote.querySelector('[title]')?.getAttribute('title')).toBe(note);
    expect(visibleNote.querySelector('.mw-highlight-note')?.classList.contains('mw-highlight-note--overlay')).toBe(true);
    fixture.componentRef.setInput('item', testItem({ highlight_note: note }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.mw-highlight-note--overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('mw-item-highlight-note')).not.toBeNull();
  });

  it('emits favourite toggles and exposes the state', async () => {
    const fixture = await createCard(testItem({ name: 'Martillo', is_favorite: true }));
    const spy = vi.fn();
    fixture.componentInstance.favoriteToggle.subscribe(spy);
    const star = query(fixture, '[aria-label="Favorito Martillo"]') as HTMLButtonElement;
    expect(star.getAttribute('aria-pressed')).toBe('true');
    star.click();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('opens when openable, and toggles the selection instead while selecting', async () => {
    const fixture = await createCard(testItem({ name: 'Martillo' }), { openable: true });
    const open = vi.fn();
    const select = vi.fn();
    fixture.componentInstance.open.subscribe(open);
    fixture.componentInstance.selectionToggle.subscribe(select);

    (query(fixture, '[aria-label="Abrir Martillo"]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('showSelection', true);
    fixture.detectChanges();
    (query(fixture, 'button[aria-label="Seleccionar Martillo"]') as HTMLButtonElement).click();
    expect(select).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
    expect(query(fixture, 'input[type="checkbox"][aria-label="Seleccionar Martillo"]')).toBeTruthy();
  });

  it('offers Editar and Papelera in «Más acciones», and Reprocesar only to administrators', async () => {
    const fixture = await createCard(testItem({ name: 'Martillo' }), { canReprocess: false });
    (query(fixture, '[aria-label="Más acciones para Martillo"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const menu = () => document.querySelector('.mat-mdc-menu-panel')?.textContent ?? '';
    expect(menu()).toContain('Editar');
    expect(menu()).toContain('Papelera');
    expect(menu()).not.toContain('Reprocesar');
  });

  it('only emits photo events when the preview is enabled', async () => {
    const fixture = await createCard(testItem({ name: 'Martillo', photo_url: '/media/item.jpg' }));
    expect(query(fixture, '[aria-label="Foto de Martillo"]')?.tagName).not.toBe('BUTTON');

    fixture.componentRef.setInput('enablePhotoPreview', true);
    fixture.detectChanges();
    const spy = vi.fn();
    fixture.componentInstance.avatarClick.subscribe(spy);
    (query(fixture, 'button[aria-label="Foto de Martillo"]') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
