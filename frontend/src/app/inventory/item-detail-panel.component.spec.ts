import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { ItemDetailPanelComponent } from './item-detail-panel.component';

describe('ItemDetailPanelComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ imports: [ItemDetailPanelComponent], providers: [provideRouter([]), ...provideCommonTestProviders()] });
    const fixture = TestBed.createComponent(ItemDetailPanelComponent);
    fixture.componentRef.setInput(
      'item',
      testItem({ id: 'it-1', name: 'Taladro', box_path: ['Garaje', 'Herramientas'], tags: ['bricolaje'], aliases: ['taladradora'], physical_location: 'Balda 2' }),
    );
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const events: string[] = [];
    const panel = fixture.componentInstance;
    for (const name of ['closed', 'favoriteToggle', 'move', 'trash', 'reprocess'] as const) panel[name].subscribe(() => events.push(name));
    panel.stockAdjust.subscribe((delta) => events.push(`stock:${delta}`));
    const button = (label: string) => Array.from(el.querySelectorAll('button')).find((node) => (node.getAttribute('aria-label') ?? node.textContent?.replace(node.querySelector('mat-icon')?.textContent ?? '', '').trim()) === label) as HTMLButtonElement | undefined;
    return { fixture, el, panel, events, button };
  }

  it('is a region named by the item, with its data and a navigable box path', () => {
    const { el } = render({ pathIds: ['box-garaje', 'box-herramientas'] });
    const section = el.querySelector('section') as HTMLElement;
    const heading = el.querySelector('h2') as HTMLElement;
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent?.trim()).toBe('Taladro');
    const links = Array.from(el.querySelectorAll('nav[aria-label="Ruta de la caja"] a')).map((link) => [link.textContent?.trim(), link.getAttribute('href')]);
    expect(links).toEqual([
      ['Garaje', '/app/boxes/box-garaje'],
      ['Herramientas', '/app/boxes/box-herramientas'],
    ]);
    const text = el.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('Balda 2');
    expect(text).toContain('#bricolaje');
    expect(text).toContain('taladradora');
    expect(el.querySelector('a[href="/app/items/it-1"]')?.textContent).toContain('Editar');
  });

  it('emits its actions and hides close and reprocess unless enabled', () => {
    const { events, button } = render();
    expect(button('Cerrar detalle')).toBeUndefined();
    expect(button('Reprocesar etiquetas')).toBeUndefined();
    button('Favorito Taladro')!.click();
    button('Sumar una unidad a Taladro')!.click();
    button('Mover')!.click();
    button('Papelera')!.click();
    expect(events).toEqual(['favoriteToggle', 'stock:1', 'move', 'trash']);
  });

  it('offers close and reprocess when asked, and focuses the heading', () => {
    const { el, panel, events, button } = render({ closable: true, canReprocess: true });
    document.body.appendChild(el);
    button('Cerrar detalle')!.click();
    button('Reprocesar etiquetas')!.click();
    expect(events).toEqual(['closed', 'reprocess']);
    panel.focusHeading();
    expect(document.activeElement).toBe(el.querySelector('h2'));
    el.remove();
  });
});
