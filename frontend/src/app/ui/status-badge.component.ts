import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type MwTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** Compact status label. The tone is also announced, so colour is never the only signal. */
@Component({
  selector: 'mw-status-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-tone]': 'tone()' },
  template: `
    <span class="mw-badge" [class]="'mw-badge mw-badge--' + tone()">
      <span class="mw-badge__dot" aria-hidden="true"></span>
      <ng-content />
      @if (srTone()) {
        <span class="mw-sr-only">({{ srTone() }})</span>
      }
    </span>
  `,
  styles: [
    `
      :host { display: inline-flex; }
      .mw-badge {
        display: inline-flex; align-items: center; gap: 6px; padding: 2px var(--mw-space-2);
        border-radius: var(--mw-radius-pill); font: var(--mw-font-weight-semibold) var(--mw-font-size-xs) / 1.5 var(--mw-font-family);
        white-space: nowrap;
      }
      .mw-badge__dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
      .mw-badge--neutral { background: var(--mw-color-surface-hover); color: var(--mw-color-ink-2); }
      .mw-badge--info { background: var(--mw-color-info-tint); color: var(--mw-color-info); }
      .mw-badge--success { background: var(--mw-color-success-tint); color: var(--mw-color-success); }
      .mw-badge--warning { background: var(--mw-color-warning-tint); color: var(--mw-color-warning); }
      .mw-badge--danger { background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }
    `,
  ],
})
export class MwStatusBadgeComponent {
  readonly tone = input<MwTone>('neutral');
  /** Optional spoken qualifier, e.g. "error", for screen readers. */
  readonly srTone = input<string>('');
}
