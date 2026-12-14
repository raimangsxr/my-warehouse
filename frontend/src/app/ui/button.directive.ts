import { Directive, booleanAttribute, computed, input } from '@angular/core';

export type MwButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type MwButtonSize = 'md' | 'sm';

/**
 * Applies the design-system button styles to a native `<button>` or `<a>`.
 * While `loading`, the control is busy and disabled so it cannot be submitted twice.
 */
@Directive({
  selector: 'button[mwButton], a[mwButton]',
  standalone: true,
  host: {
    class: 'mw-btn',
    '[class.mw-btn--primary]': "variant() === 'primary'",
    '[class.mw-btn--secondary]': "variant() === 'secondary'",
    '[class.mw-btn--ghost]': "variant() === 'ghost'",
    '[class.mw-btn--danger]': "variant() === 'danger'",
    '[class.mw-btn--sm]': "size() === 'sm'",
    '[class.mw-btn--loading]': 'loading()',
    '[attr.aria-busy]': "loading() ? 'true' : null",
    '[attr.disabled]': "isDisabled() ? '' : null",
    '[attr.aria-disabled]': "isDisabled() ? 'true' : null",
  },
})
export class MwButtonDirective {
  readonly variant = input<MwButtonVariant>('secondary', { alias: 'mwButton' });
  readonly size = input<MwButtonSize>('md');
  readonly loading = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly isDisabled = computed(() => this.disabled() || this.loading());
}
