import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';

/** Toggle chip used for filters and tags. Exposes its state with aria-pressed. */
@Component({
  selector: 'mw-chip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="mw-chip"
      [class.mw-chip--on]="pressed()"
      [attr.aria-pressed]="pressed()"
      [attr.aria-label]="ariaLabel() || null"
      [disabled]="disabled()"
      (click)="toggled.emit(!pressed())"
    >
      <span class="mw-chip__label"><ng-content /></span>
      @if (count() !== null) {
        <span class="mw-chip__count">{{ count() }}</span>
      }
    </button>
  `,
  styles: [
    `
      :host { display: inline-flex; max-width: 100%; }
      .mw-chip {
        display: inline-flex; align-items: center; gap: var(--mw-space-2); max-width: 100%;
        min-height: 32px; padding: 0 var(--mw-space-3); border-radius: var(--mw-radius-pill);
        border: 1px solid var(--mw-color-border-strong); background: var(--mw-color-surface);
        color: var(--mw-color-ink-2); font: var(--mw-font-weight-medium) var(--mw-font-size-sm) / 1 var(--mw-font-family);
        cursor: pointer;
      }
      .mw-chip:hover:not(:disabled) { background: var(--mw-color-surface-hover); }
      .mw-chip--on { border-color: var(--mw-color-accent); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }
      .mw-chip:disabled { cursor: default; opacity: 0.55; }
      .mw-chip__label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mw-chip__count { font-size: var(--mw-font-size-xs); opacity: 0.8; }
      @media (pointer: coarse) { .mw-chip { min-height: var(--mw-touch-target); } }
    `,
  ],
})
export class MwChipComponent {
  readonly pressed = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly count = input<number | null>(null);
  readonly ariaLabel = input<string>('');
  readonly toggled = output<boolean>();
}
