import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { TagCloudComponent, weighTags } from './tag-cloud.component';

describe('TagCloudComponent', () => {
  const tags = [
    { tag: 'cocina', count: 1 },
    { tag: 'bricolaje', count: 5 },
  ];

  it('weighs tags between the smallest and the largest size', () => {
    const weighted = weighTags(tags);
    expect(weighted.map((entry) => [entry.tag, entry.fontSize])).toEqual([
      ['cocina', '13.0px'],
      ['bricolaje', '17.0px'],
    ]);
    expect(weighTags([])).toEqual([]);
    expect(weighTags([{ tag: 'solo', count: 3 }])[0].fontSize).toBe('13.0px');
  });

  it('labels each tag with its count, marks the active one and toggles it', () => {
    const fixture = TestBed.createComponent(TagCloudComponent);
    fixture.componentRef.setInput('tags', tags);
    fixture.componentRef.setInput('active', 'bricolaje');
    fixture.detectChanges();
    const emitted: Array<string | null> = [];
    fixture.componentInstance.selected.subscribe((value) => emitted.push(value));
    const el = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll('.mw-cloud__tag')) as HTMLButtonElement[];
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Filtrar por etiqueta cocina (1 artículo)',
      'Filtrar por etiqueta bricolaje (5 artículos)',
    ]);
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    buttons[0].click();
    buttons[1].click();
    (el.querySelector('.mw-cloud__clear') as HTMLButtonElement).click();
    expect(emitted).toEqual(['cocina', null, null]);
  });

  it('hides «Quitar etiqueta» without an active tag', () => {
    const fixture = TestBed.createComponent(TagCloudComponent);
    fixture.componentRef.setInput('tags', tags);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.mw-cloud__clear')).toBeNull();
  });
});
