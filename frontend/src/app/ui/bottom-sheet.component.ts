import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, booleanAttribute, effect, input, output, signal } from '@angular/core';

import { MwDragDownDirective, prefersReducedMotion } from './swipe.directive';

/** Dragging the grip down further than this closes the sheet. */
export const SHEET_CLOSE_PX = 80;

/**
 * Modal sheet anchored to the bottom of the screen (mobile) or centred (desktop).
 * Traps focus while open and closes on Escape, on the backdrop or when its grip is dragged down
 * past 80 px (the sheet follows the finger unless reduced motion is requested).
 */
@Component({
  selector: 'mw-bottom-sheet',
  standalone: true,
  imports: [A11yModule, MwDragDownDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div class="mw-sheet__backdrop" (click)="closed.emit()" aria-hidden="true"></div>
      <div
        class="mw-sheet"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="label()"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        [style.--mw-sheet-drag.px]="dragOffset()"
        (keydown.escape)="onEscape($event)"
      >
        <div class="mw-sheet__handle">
          <div class="mw-sheet__grip-hit-area" mwDragDown (dragMove)="onDragMove($event.dy)" (dragEnd)="onDragEnd($event.dy)">
            <span class="mw-sheet__grip" aria-hidden="true"></span>
          </div>
          <div class="mw-sheet__header">
            <p class="mw-sheet__title">{{ label() }}</p>
            <button type="button" class="mw-sheet__close" aria-label="Cerrar" (click)="closed.emit()">✕</button>
          </div>
        </div>
        <div class="mw-sheet__body"><ng-content /></div>
      </div>
    }
  `,
  styles: [
    `
      .mw-sheet__backdrop { position: fixed; inset: 0; z-index: 40; background: var(--mw-color-scrim); }
      .mw-sheet {
        position: fixed; z-index: 41; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; max-height: 85dvh; overflow: hidden;
        padding: var(--mw-space-2) var(--mw-space-4) calc(var(--mw-space-4) + env(safe-area-inset-bottom));
        background: var(--mw-color-surface); border-radius: var(--mw-radius-xl) var(--mw-radius-xl) 0 0;
        box-shadow: var(--mw-shadow-lg); transform: translateY(var(--mw-sheet-drag, 0px));
      }
      @media (min-width: 600px) {
        .mw-sheet { left: 50%; right: auto; bottom: auto; top: 50%; width: min(480px, calc(100vw - 32px)); transform: translate(-50%, calc(-50% + var(--mw-sheet-drag, 0px))); border-radius: var(--mw-radius-xl); }
        .mw-sheet__grip { display: none; }
      }
      .mw-sheet__handle { flex: none; margin: calc(-1 * var(--mw-space-2)) calc(-1 * var(--mw-space-4)) 0; padding: var(--mw-space-2) var(--mw-space-4) 0; }
      .mw-sheet__grip-hit-area { display: grid; place-items: center; height: 20px; touch-action: none; }
      .mw-sheet__grip { display: block; width: 36px; height: 4px; border-radius: var(--mw-radius-pill); background: var(--mw-color-border-strong); }
      .mw-sheet__header { display: flex; align-items: center; justify-content: space-between; gap: var(--mw-space-2); }
      .mw-sheet__title { margin: 0; font: var(--mw-font-weight-semibold) var(--mw-font-size-lg) / 1.3 var(--mw-font-family); color: var(--mw-color-ink); }
      .mw-sheet__close { width: var(--mw-touch-target); height: var(--mw-touch-target); border: 0; border-radius: var(--mw-radius-md); background: transparent; color: var(--mw-color-muted); cursor: pointer; }
      .mw-sheet__close:hover { background: var(--mw-color-surface-hover); }
      .mw-sheet__body { min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
    `,
  ],
})
export class MwBottomSheetComponent {
  readonly open = input(false, { transform: booleanAttribute });
  readonly label = input.required<string>();
  readonly closed = output<void>();
  readonly dragOffset = signal(0);

  constructor() {
    effect(() => {
      if (!this.open()) this.dragOffset.set(0);
    });
  }

  onDragMove(dy: number): void {
    if (!prefersReducedMotion()) this.dragOffset.set(dy);
  }

  onDragEnd(dy: number): void {
    this.dragOffset.set(0);
    if (dy > SHEET_CLOSE_PX) this.closed.emit();
  }

  onEscape(event: KeyboardEvent): void {
    event.stopPropagation();
    this.closed.emit();
  }
}
