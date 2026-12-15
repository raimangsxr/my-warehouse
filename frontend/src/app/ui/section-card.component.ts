import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextId = 0;

/** Titled surface that groups related content. Header actions go in `[mwSectionActions]`. */
@Component({
  selector: 'mw-section-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mw-card" [attr.aria-labelledby]="headingId">
      <header class="mw-card__header">
        <div class="mw-card__titles">
          <h2 class="mw-card__title" [id]="headingId">{{ title() }}</h2>
          @if (subtitle()) {
            <p class="mw-card__subtitle">{{ subtitle() }}</p>
          }
        </div>
        <div class="mw-card__actions"><ng-content select="[mwSectionActions]" /></div>
      </header>
      <div class="mw-card__body"><ng-content /></div>
    </section>
  `,
  styles: [
    `
      .mw-card {
        display: flex; flex-direction: column; gap: var(--mw-space-4); min-width: 0;
        padding: var(--mw-space-4) var(--mw-space-5); background: var(--mw-color-surface);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-xl);
      }
      .mw-card__header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--mw-space-3); }
      .mw-card__titles { min-width: 0; }
      .mw-card__title { margin: 0; font: var(--mw-font-weight-semibold) var(--mw-font-size-lg) / 1.3 var(--mw-font-family); color: var(--mw-color-ink); }
      .mw-card__subtitle { margin: var(--mw-space-1) 0 0; font-size: var(--mw-font-size-sm); color: var(--mw-color-muted); }
      .mw-card__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .mw-card__actions:empty { display: none; }
      .mw-card__body { min-width: 0; }
    `,
  ],
})
export class MwSectionCardComponent {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly headingId = `mw-section-${++nextId}`;
}
