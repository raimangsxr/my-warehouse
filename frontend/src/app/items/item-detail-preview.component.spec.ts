import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ItemDetailPreviewComponent } from './item-detail-preview.component';

describe('ItemDetailPreviewComponent', () => {
  async function createPreview(item = testItem()) {
    await TestBed.configureTestingModule({
      imports: [ItemDetailPreviewComponent],
      providers: [...provideCommonTestProviders()]
    }).compileComponents();

    const fixture = TestBed.createComponent(ItemDetailPreviewComponent);
    fixture.componentInstance.item = item;
    fixture.detectChanges();
    return fixture;
  }

  it('shows the photo and useful item fields, including zero stock', async () => {
    const fixture = await createPreview(
      testItem({
        name: 'Taladro de banco',
        description: 'Taladro de velocidad variable',
        photo_url: 'https://example.com/taladro.jpg',
        physical_location: 'Taller norte',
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
    expect(root.querySelector('.item-detail-location')?.textContent).toContain('Ubicación física: Taller norte');
    expect(root.querySelector('.item-detail-stock')?.textContent).toContain('Stock: 0');
    expect(root.querySelector('.item-detail-path')?.textContent).toContain('Caja: Raíz > Herramientas');
    expect(root.querySelector('.item-detail-tags')?.textContent).toContain('eléctrico');
    expect(root.querySelector('.item-detail-tags')?.textContent).toContain('taller');
    expect(root.querySelector('.item-detail-aliases')?.textContent).toContain('taladro fijo');
    expect(root.querySelector('.item-detail-favorite')?.textContent).toContain('Favorito');
  });

  it('omits empty optional fields', async () => {
    const fixture = await createPreview(testItem({ box_path: [], tags: [], aliases: [] }));
    const root: HTMLElement = fixture.nativeElement;

    expect(root.querySelector('.item-detail-description')).toBeNull();
    expect(root.querySelector('.item-detail-location')).toBeNull();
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
