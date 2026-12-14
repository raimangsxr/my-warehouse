import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { HomeFiltersComponent, HomeQuickFilters, NO_QUICK_FILTERS } from './home-filters.component';

describe('HomeFiltersComponent', () => {
  function render(value: HomeQuickFilters) {
    const fixture = TestBed.createComponent(HomeFiltersComponent);
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
    const emitted: HomeQuickFilters[] = [];
    fixture.componentInstance.changed.subscribe((next) => emitted.push(next));
    const el = fixture.nativeElement as HTMLElement;
    const chip = (label: string) => Array.from(el.querySelectorAll('button')).find((button) => button.textContent?.trim() === label) as HTMLButtonElement;
    return { el, chip, emitted };
  }

  it('presses «Todos» only when no filter is active', () => {
    const { el, chip } = render(NO_QUICK_FILTERS);
    expect(el.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Filtros rápidos');
    expect(chip('Todos').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Favoritos').getAttribute('aria-pressed')).toBe('false');
  });

  it('combines filters and clears them all with «Todos»', () => {
    const { chip, emitted } = render({ favoritesOnly: true, stockZero: false, withPhoto: false });
    expect(chip('Todos').getAttribute('aria-pressed')).toBe('false');
    chip('Con foto').click();
    chip('Favoritos').click();
    chip('Todos').click();
    expect(emitted).toEqual([
      { favoritesOnly: true, stockZero: false, withPhoto: true },
      { favoritesOnly: false, stockZero: false, withPhoto: false },
      NO_QUICK_FILTERS,
    ]);
  });
});
