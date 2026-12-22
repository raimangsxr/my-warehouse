import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { authInterceptor } from '../core/auth.interceptor';
import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ItemDetailPreviewComponent } from './item-detail-preview.component';

const WAREHOUSE_ID = '11111111-1111-4111-8111-111111111111';

describe('ItemDetailPreviewComponent', () => {
  afterEach(() => localStorage.removeItem('mw_access_token'));

  async function createPreview(item = testItem(), authenticated = false) {
    await TestBed.configureTestingModule({
      imports: [ItemDetailPreviewComponent],
      providers: [...provideCommonTestProviders([], authenticated ? [authInterceptor] : [])]
    }).compileComponents();

    const fixture = TestBed.createComponent(ItemDetailPreviewComponent);
    fixture.componentInstance.item = item;
    fixture.detectChanges();
    return fixture;
  }

  it('loads historical item photos through the authenticated private media API', async () => {
    localStorage.setItem('mw_access_token', 'media-test-token');
    URL.createObjectURL = vi.fn(() => 'blob:detail-photo');
    URL.revokeObjectURL = vi.fn();
    const fixture = await createPreview(testItem({ photo_url: `/media/${WAREHOUSE_ID}/detail.png` }), true);

    const http = TestBed.inject(HttpTestingController);
    const image = fixture.nativeElement.querySelector('.item-detail-photo') as HTMLImageElement;
    expect(image.getAttribute('src')).toBeNull();
    const request = http.expectOne(`${environment.apiBaseUrl}/private-media/${WAREHOUSE_ID}/detail.png`);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer media-test-token');
    request.flush(new Blob(['detail image'], { type: 'image/png' }));

    expect(image.src).toContain('blob:detail-photo');
    expect(image.getAttribute('src')).not.toContain('/media/');
    http.expectNone((candidate) => /\/media\//.test(candidate.url));
    fixture.destroy();
    http.verify();
  });

  it('shows the photo and useful item fields, including zero stock', async () => {
    const fixture = await createPreview(
      testItem({
        name: 'Taladro de banco',
        description: 'Taladro de velocidad variable',
        photo_url: 'https://example.com/taladro.jpg',
        stock: 0,
        box_path: ['Raíz', 'Herramientas'],
        tags: ['eléctrico', 'taller'],
        aliases: ['taladro fijo'],
        is_favorite: true
      })
    );

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.item-detail-photo')?.getAttribute('alt')).toBe('Foto de Taladro de banco');
    expect(root.querySelector('.item-detail-name')?.textContent).toContain('Taladro de banco');
    expect(root.querySelector('.item-detail-description')?.textContent).toContain('Taladro de velocidad variable');
    expect(root.textContent).not.toContain('Ubicación física');
    expect(root.querySelector('.item-detail-stock')?.textContent).toContain('Stock: 0');
    expect(root.querySelector('.item-detail-path')?.textContent).toContain('Caja: Raíz > Herramientas');
    expect(root.querySelector('.item-detail-tags')?.textContent).toContain('eléctrico');
    expect(root.querySelector('.item-detail-tags')?.textContent).toContain('taller');
    expect(root.querySelector('.item-detail-aliases')?.textContent).toContain('taladro fijo');
    expect(root.querySelector('.item-detail-favorite')?.textContent).toContain('Favorito');
  });

  it('renders the full highlighted note accessibly over a photo', async () => {
    const note = 'Caja azul, balda superior';
    const fixture = await createPreview(testItem({ photo_url: 'https://example.com/item.png', highlight_note: note }));
    const visible = fixture.nativeElement.querySelector('.mw-highlight-note') as HTMLElement;
    expect(visible.textContent).toContain(note);
    expect(visible.getAttribute('title')).toBe(note);
    expect(visible.getAttribute('aria-label')).toBe(`Nota destacada: ${note}`);
    expect(visible.classList.contains('mw-highlight-note--overlay')).toBe(true);
  });

  it('omits empty optional fields', async () => {
    const fixture = await createPreview(testItem({ box_path: [], tags: [], aliases: [] }));
    const root: HTMLElement = fixture.nativeElement;

    expect(root.querySelector('.item-detail-description')).toBeNull();
    expect(root.querySelector('.item-detail-path')).toBeNull();
    expect(root.querySelector('.item-detail-tags')).toBeNull();
    expect(root.querySelector('.item-detail-aliases')).toBeNull();
  });

  it('keeps long tag and alias lists inside a scrollable details area', async () => {
    const tags = Array.from({ length: 18 }, (_, index) => `etiqueta larga ${index}`);
    const aliases = Array.from({ length: 16 }, (_, index) => `alias largo ${index}`);
    const fixture = await createPreview(testItem({ tags, aliases }));
    const root: HTMLElement = fixture.nativeElement;
    const content = root.querySelector('.item-detail-content');

    expect(content).toBeTruthy();
    expect(getComputedStyle(content!).overflowY).toBe('auto');
    expect(root.querySelectorAll('.item-detail-tags li')).toHaveLength(tags.length);
    expect(root.querySelectorAll('.item-detail-aliases li')).toHaveLength(aliases.length);
  });

  it('emits close when the modal close button is pressed', async () => {
    const fixture = await createPreview();
    fixture.componentInstance.isModal = true;
    fixture.detectChanges();
    const closeSpy = vi.fn();
    fixture.componentInstance.close.subscribe(closeSpy);

    expect(fixture.nativeElement.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true');
    fixture.nativeElement.querySelector('.item-detail-close').click();

    expect(closeSpy).toHaveBeenCalledOnce();
  });
});
