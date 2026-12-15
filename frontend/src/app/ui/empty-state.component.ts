import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Friendly empty or "no results" block, with optional actions projected below the text. */
@Component({
  selector: 'mw-empty-state',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mw-empty" role="status" [attr.aria-label]="title()">
      @if (icon()) {
        <span class="mw-empty__icon material-icons" aria-hidden="true">{{ icon() }}</span>
      }
      <p class="mw-empty__title">{{ title() }}</p>
      @if (description()) {
        <p class="mw-empty__text">{{ description() }}</p>
      }
      <div class="mw-empty__actions"><ng-content /></div>
    </section>
  `,
  styles: [
    `
      .mw-empty {
        display: flex; flex-direction: column; align-items: center; gap: var(--mw-space-2); text-align: center;
        padding: var(--mw-space-8) var(--mw-space-4); border: 1px dashed var(--mw-color-border-strong);
        border-radius: var(--mw-radius-xl); background: var(--mw-color-surface); color: var(--mw-color-muted);
      }
      .mw-empty__icon { font-size: 32px; color: var(--mw-color-subtle); }
      .mw-empty__title { margin: 0; font: var(--mw-font-weight-semibold) var(--mw-font-size-lg) / 1.3 var(--mw-font-family); color: var(--mw-color-ink); }
      .mw-empty__text { margin: 0; max-width: 46ch; font-size: var(--mw-font-size-md); }
      .mw-empty__actions:empty { display: none; }
      .mw-empty__actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--mw-space-2); margin-top: var(--mw-space-2); }
    `,
  ],
})
export class MwEmptyStateComponent {
  readonly title = input.required<string>();
  readonly description = input('');
  readonly icon = input('');
}
