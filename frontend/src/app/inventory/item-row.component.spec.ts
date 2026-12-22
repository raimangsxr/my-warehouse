import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { Item } from '../services/item.service';
import { FAVORITE_THRESHOLD_PX, ItemRowComponent, REVEAL_THRESHOLD_PX, REVEAL_WIDTH_PX } from './item-row.component';

describe('ItemRowComponent', () => {
  function render(item: Item = testItem({ name: 'Martillo', box_path: ['Garaje', 'Taller'] }), inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ imports: [ItemRowComponent], providers: provideCommonTestProviders() });
    const fixture = TestBed.createComponent(ItemRowComponent);
    fixture.componentRef.setInput('item', item);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const events: string[] = [];
    const row = fixture.componentInstance;
    row.open.subscribe(() => events.push('open'));
    row.selectionToggle.subscribe(() => events.push('select'));
    row.favoriteToggle.subscribe(() => events.push('favorite'));
    row.move.subscribe(() => events.push('move'));
    row.trash.subscribe(() => events.push('trash'));
    row.revealChange.subscribe((value) => events.push(`reveal:${value}`));
    row.stockAdjust.subscribe((delta) => events.push(`stock:${delta}`));
    const button = (label: string) => el.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
    return { fixture, el, row, events, button };
  }

  it('shows expiry beside the name while keeping the stock stepper', () => {
    const { el } = render(testItem({ box_kind: 'medication', stock: 1, next_expiry: '03/2026' }));
    expect(el.querySelector('mw-medication-expiry-badge')?.textContent).toContain('Caducado · 03/2026');
    expect(el.querySelector('mw-quantity-stepper')).not.toBeNull();
  });

  it('shows the name, the box path and direct quantity editing, and opens the item', () => {
    const { fixture, el, events, button } = render();
    expect(el.querySelector('.mw-row__name-text')?.textContent?.trim()).toBe('Martillo');
    expect(el.querySelector('.mw-row__path')?.textContent?.trim()).toBe('Garaje › Taller');
    button('Abrir Martillo').click();
    expect(el.querySelector('mw-direct-quantity')).not.toBeNull();
    (el.querySelector('.mq__trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
    expect(events).toEqual(['open']);
  });

  it('keeps the actions out of reach until the row is revealed', () => {
    const { fixture, el, events, button } = render();
    const actions = el.querySelector('.mw-row__actions') as HTMLElement;
    expect(actions.hasAttribute('inert')).toBe(true);
    expect(actions.getAttribute('aria-hidden')).toBe('true');
    fixture.componentRef.setInput('revealed', true);
    fixture.detectChanges();
    expect(actions.hasAttribute('inert')).toBe(false);
    expect((el.querySelector('.mw-row__track') as HTMLElement).style.transform).toBe(`translateX(-${REVEAL_WIDTH_PX}px)`);
    button('Mover Martillo').click();
    button('Papelera Martillo').click();
    expect(events).toEqual(['reveal:false', 'move', 'reveal:false', 'trash']);
  });

  it('turns swipes into reveal and favourite, below the thresholds nothing happens', () => {
    const { row, events } = render();
    row.onSwipeEnd(-(REVEAL_THRESHOLD_PX - 1));
    row.onSwipeEnd(FAVORITE_THRESHOLD_PX - 1);
    expect(events).toEqual([]);
    row.onSwipeEnd(-REVEAL_THRESHOLD_PX);
    row.onSwipeEnd(FAVORITE_THRESHOLD_PX);
    expect(events).toEqual(['reveal:true', 'favorite']);
  });

  it('collapses a revealed row with a swipe back, a tap on it or a tap elsewhere', () => {
    const { fixture, row, events, button } = render(undefined, { revealed: true });
    row.onSwipeEnd(REVEAL_THRESHOLD_PX);
    button('Abrir Martillo').click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(events).toEqual(['reveal:false', 'reveal:false', 'reveal:false']);
    fixture.componentRef.setInput('revealed', false);
    fixture.detectChanges();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(events).toHaveLength(3);
  });

  it('in selection mode the row toggles its checkbox instead of opening', () => {
    const { el, events, button } = render(undefined, { selecting: true, isSelected: true });
    const checkbox = el.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox.getAttribute('aria-label')).toBe('Seleccionar Martillo');
    expect(checkbox.checked).toBe(true);
    button('Seleccionar Martillo').click();
    checkbox.click();
    expect(events).toEqual(['select', 'select']);
  });
});
