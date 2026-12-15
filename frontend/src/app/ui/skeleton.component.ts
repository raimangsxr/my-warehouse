import { ChangeDetectionStrategy, Component, input, numberAttribute } from '@angular/core';

/** Loading placeholder. Announced once as "Cargando…" instead of reading each bar. */
@Component({
  selector: 'mw-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="mw-skeleton" role="status" [attr.aria-label]="label()">
      @for (line of linesArray(); track $index) {
        <span class="mw-skeleton__bar" aria-hidden="true" [style.width]="$last && lines() > 1 ? '60%' : width()" [style.height]="height()"></span>
      }
    </span>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-skeleton { display: flex; flex-direction: column; gap: var(--mw-space-2); }
      .mw-skeleton__bar {
        display: block; max-width: 100%; border-radius: var(--mw-radius-sm);
        background: linear-gradient(90deg, var(--mw-color-surface-hover), var(--mw-color-divider), var(--mw-color-surface-hover));
        background-size: 200% 100%; animation: mw-skeleton-shimmer 1.4s ease-in-out infinite;
      }
      @keyframes mw-skeleton-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
      @media (prefers-reduced-motion: reduce) { .mw-skeleton__bar { animation: none; } }
    `,
  ],
})
export class MwSkeletonComponent {
  readonly lines = input(1, { transform: numberAttribute });
  readonly width = input('100%');
  readonly height = input('14px');
  readonly label = input('Cargando…');
  linesArray(): number[] {
    return Array.from({ length: Math.max(1, this.lines()) }, (_, index) => index);
  }
}
