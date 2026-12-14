import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { MwChipComponent } from '../ui/chip.component';

export interface HomeQuickFilters {
  favoritesOnly: boolean;
  stockZero: boolean;
  withPhoto: boolean;
}

export type HomeQuickFilterKey = keyof HomeQuickFilters;

export const NO_QUICK_FILTERS: HomeQuickFilters = { favoritesOnly: false, stockZero: false, withPhoto: false };

const FILTERS: ReadonlyArray<{ key: HomeQuickFilterKey; label: string }> = [
  { key: 'favoritesOnly', label: 'Favoritos' },
  { key: 'stockZero', label: 'Sin stock' },
  { key: 'withPhoto', label: 'Con foto' },
];

/**
 * Quick filters of Home: «Todos» clears them; Favoritos, Sin stock and Con foto combine.
 * Projected content (for example the mobile «Etiquetas» chip) is appended to the row.
 */
@Component({
  selector: 'app-home-filters',
  standalone: true,
  imports: [MwChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-filters" role="group" aria-label="Filtros rápidos">
      <mw-chip [pressed]="none()" (toggled)="changed.emit(noFilters)">Todos</mw-chip>
      @for (filter of filters; track filter.key) {
        <mw-chip [pressed]="value()[filter.key]" (toggled)="toggle(filter.key)">{{ filter.label }}</mw-chip>
      }
      <ng-content />
    </div>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-filters { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); min-width: 0; }
    `,
  ],
})
export class HomeFiltersComponent {
  readonly value = input.required<HomeQuickFilters>();
  readonly changed = output<HomeQuickFilters>();
  readonly filters = FILTERS;
  readonly noFilters = NO_QUICK_FILTERS;
  readonly none = computed(() => !this.value().favoritesOnly && !this.value().stockZero && !this.value().withPhoto);

  toggle(key: HomeQuickFilterKey): void {
    this.changed.emit({ ...this.value(), [key]: !this.value()[key] });
  }
}
