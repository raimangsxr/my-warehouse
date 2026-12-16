import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { TagCloudComponent, visibleTagNamesForTwoRows, weighTags } from './tag-cloud.component';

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
    const buttons = Array.from(el.querySelectorAll('.mw-cloud__list .mw-cloud__tag')) as HTMLButtonElement[];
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

  it('keeps the largest set that fits two rows and reports the exact overflow count', () => {
    const names = ['uno', 'dos', 'tres', 'cuatro', 'cinco'];
    const widths = new Map(names.map((name) => [name, 45]));
    const moreWidth = (count: number) => 20 + String(count).length * 8;

    expect(visibleTagNamesForTwoRows(names, widths, 100, 4, null, moreWidth)).toEqual(['uno', 'dos', 'tres']);
    expect(names.length - visibleTagNamesForTwoRows(names, widths, 100, 4, null, moreWidth).length).toBe(2);
    expect(visibleTagNamesForTwoRows(names, widths, 160, 4, null, moreWidth)).toEqual(names);
  });

  it('pins the active tag and keeps long tags in the measured layout', () => {
    const names = ['muy-larga-etiqueta', 'dos', 'tres', 'cuatro', 'cinco'];
    const widths = new Map<string, number>([
      ['muy-larga-etiqueta', 180],
      ['dos', 45],
      ['tres', 45],
      ['cuatro', 45],
      ['cinco', 45],
    ]);

    const visible = visibleTagNamesForTwoRows(names, widths, 100, 4, 'muy-larga-etiqueta', () => 28);
    expect(visible).toEqual(['muy-larga-etiqueta', 'dos']);
  });

  it('recalculates the visible set when the available width changes', () => {
    const fixture = TestBed.createComponent(TagCloudComponent);
    const manyTags = Array.from({ length: 5 }, (_, index) => ({ tag: `tag-${index}`, count: index + 1 }));
    fixture.componentRef.setInput('tags', manyTags);
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const list = root.querySelector('.mw-cloud__list') as HTMLElement;
    let availableWidth = 100;
    list.getBoundingClientRect = () => ({ width: availableWidth }) as DOMRect;
    for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('.mw-cloud__measure .mw-cloud__tag[data-tag]'))) {
      button.getBoundingClientRect = () => ({ width: 45 }) as DOMRect;
    }
    const more = root.querySelector('.mw-cloud__measure .mw-cloud__more') as HTMLButtonElement;
    more.getBoundingClientRect = () => ({ width: 28 }) as DOMRect;

    fixture.componentInstance.recalculateLayout();
    fixture.detectChanges();
    expect(root.querySelectorAll('.mw-cloud__list > li').length).toBe(4);
    expect(root.querySelector('.mw-cloud__list .mw-cloud__more')?.textContent?.trim()).toBe('+2');

    availableWidth = 160;
    fixture.componentInstance.recalculateLayout();
    fixture.detectChanges();
    expect(root.querySelectorAll('.mw-cloud__list > li').length).toBe(5);
    expect(root.querySelector('.mw-cloud__list .mw-cloud__more')).toBeNull();
  });

  it('opens the hidden tags for keyboard use, closes with Escape, and returns focus', async () => {
    const fixture = TestBed.createComponent(TagCloudComponent);
    const manyTags = Array.from({ length: 5 }, (_, index) => ({ tag: `tag-${index}`, count: index + 1 }));
    fixture.componentRef.setInput('tags', manyTags);
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const list = root.querySelector('.mw-cloud__list') as HTMLElement;
    list.getBoundingClientRect = () => ({ width: 100 }) as DOMRect;
    for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('.mw-cloud__measure .mw-cloud__tag[data-tag]'))) {
      button.getBoundingClientRect = () => ({ width: 45 }) as DOMRect;
    }
    const measureMore = root.querySelector('.mw-cloud__measure .mw-cloud__more') as HTMLButtonElement;
    measureMore.getBoundingClientRect = () => ({ width: 28 }) as DOMRect;
    fixture.componentInstance.recalculateLayout();
    fixture.detectChanges();

    const trigger = root.querySelector('.mw-cloud__more') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = root.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-label')).toBe('Etiquetas restantes');
    expect(Array.from(dialog.querySelectorAll('.mw-cloud__popup-tag')).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Filtrar por etiqueta tag-3 (4 artículos)',
      'Filtrar por etiqueta tag-4 (5 artículos)',
    ]);
    expect(document.activeElement).toBe(dialog.querySelector('.mw-cloud__popup-tag'));

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('selects a hidden tag and closes the popup', async () => {
    const fixture = TestBed.createComponent(TagCloudComponent);
    fixture.componentRef.setInput('tags', Array.from({ length: 5 }, (_, index) => ({ tag: `tag-${index}`, count: index + 1 })));
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const list = root.querySelector('.mw-cloud__list') as HTMLElement;
    list.getBoundingClientRect = () => ({ width: 100 }) as DOMRect;
    for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('.mw-cloud__measure .mw-cloud__tag[data-tag]'))) {
      button.getBoundingClientRect = () => ({ width: 45 }) as DOMRect;
    }
    const measureMore = root.querySelector('.mw-cloud__measure .mw-cloud__more') as HTMLButtonElement;
    measureMore.getBoundingClientRect = () => ({ width: 28 }) as DOMRect;
    fixture.componentInstance.recalculateLayout();
    fixture.detectChanges();

    const selected: Array<string | null> = [];
    fixture.componentInstance.selected.subscribe((tag) => selected.push(tag));
    const trigger = root.querySelector('.mw-cloud__more') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    await fixture.whenStable();
    (root.querySelectorAll('.mw-cloud__popup-tag')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(selected).toEqual(['tag-4']);
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
