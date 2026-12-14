import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, numberAttribute, output } from '@angular/core';

/** −/+ stepper for stock and quantities. Emits the requested delta; the owner applies it. */
@Component({
  selector: 'mw-quantity-stepper',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-stepper" role="group" [attr.aria-label]="label() + ': ' + value()">
      <button
        type="button"
        class="mw-stepper__btn"
        [attr.aria-label]="'Restar una unidad de ' + itemName()"
        [disabled]="disabled() || !canDecrease()"
        (click)="changed.emit(-1)"
      >−</button>
      <output class="mw-stepper__value" [class.mw-stepper__value--zero]="value() === 0" aria-live="polite">{{ value() }}</output>
      <button
        type="button"
        class="mw-stepper__btn"
        [attr.aria-label]="'Sumar una unidad a ' + itemName()"
        [disabled]="disabled() || !canIncrease()"
        (click)="changed.emit(1)"
      >+</button>
    </div>
  `,
  styles: [
    `
      :host { display: inline-flex; }
      .mw-stepper {
        display: inline-flex; align-items: center; border: 1px solid var(--mw-color-border);
        border-radius: var(--mw-radius-pill); background: var(--mw-color-surface);
      }
      .mw-stepper__btn {
        width: var(--mw-touch-target); height: var(--mw-touch-target); border: 0; border-radius: var(--mw-radius-pill);
        background: transparent; color: var(--mw-color-muted); font: var(--mw-font-weight-semibold) var(--mw-font-size-lg) / 1 var(--mw-font-family);
        cursor: pointer;
      }
      .mw-stepper__btn:hover:not(:disabled) { background: var(--mw-color-surface-hover); color: var(--mw-color-ink); }
      .mw-stepper__btn:disabled { cursor: default; opacity: 0.4; }
      .mw-stepper__value { min-width: 28px; text-align: center; font: var(--mw-font-weight-bold) var(--mw-font-size-md) / 1 var(--mw-font-family); color: var(--mw-color-ink); }
      .mw-stepper__value--zero { color: var(--mw-color-danger); }
    `,
  ],
})
export class MwQuantityStepperComponent {
  readonly value = input.required<number>();
  readonly itemName = input.required<string>();
  readonly label = input('Cantidad');
  readonly min = input(0, { transform: numberAttribute });
  readonly max = input(9999, { transform: numberAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly changed = output<1 | -1>();
  readonly canDecrease = computed(() => this.value() > this.min());
  readonly canIncrease = computed(() => this.value() < this.max());
}
