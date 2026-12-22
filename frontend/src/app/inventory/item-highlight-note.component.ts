import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A one-line, fully accessible highlighted storage hint. */
@Component({
  selector: 'mw-item-highlight-note',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="mw-highlight-note"
      [class.mw-highlight-note--overlay]="variant() === 'overlay'"
      [attr.title]="note()"
      [attr.aria-label]="'Nota destacada: ' + note()"
    >{{ note() }}</span>
  `,
  styles: [`
    :host { display: block; min-width: 0; max-width: 100%; }
    .mw-highlight-note {
      display: block; box-sizing: border-box; max-width: min(100%, 34rem); width: fit-content; padding: 3px 9px;
      overflow: hidden; border: 1px solid var(--mw-color-warning-border); border-radius: var(--mw-radius-pill);
      background: var(--mw-color-warning-tint); color: var(--mw-color-warning-strong); font-family: var(--mw-font-family);
      font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); line-height: 1.35;
      text-overflow: ellipsis; white-space: nowrap;
    }
    .mw-highlight-note--overlay {
      position: absolute; z-index: 4; left: 50%; bottom: var(--mw-space-2); width: max-content;
      max-width: calc(100% - var(--mw-space-4)); transform: translateX(-50%); pointer-events: none;
      box-shadow: var(--mw-shadow-sm);
    }
  `],
})
export class ItemHighlightNoteComponent {
  readonly note = input.required<string>();
  readonly variant = input<'inline' | 'overlay'>('inline');
}
