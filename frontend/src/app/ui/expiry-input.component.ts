import { Component, computed, forwardRef, input, signal } from '@angular/core';
import { AbstractControl, ControlValueAccessor, NG_VALIDATORS, NG_VALUE_ACCESSOR, ValidationErrors, Validator } from '@angular/forms';
import { ExpiryMonthYear, formatExpiry, medicationExpiryStatus } from './medication-expiry';

let nextExpiryInputId = 0;

@Component({
  selector: 'mw-expiry-input',
  standalone: true,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MwExpiryInputComponent), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => MwExpiryInputComponent), multi: true },
  ],
  template: `
    <label class="mw-expiry">
      <span>Caducidad</span>
      <input type="text" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="MM/AAAA"
        aria-label="Caducidad MM/AAAA" [value]="text()" [disabled]="isDisabled()"
        [attr.aria-invalid]="touched() && !!error()" [attr.aria-describedby]="error() && touched() ? errorId : null"
        (input)="onInput($event)" (blur)="onBlur()" />
    </label>
    @if (touched() && error()) { <span [id]="errorId" class="mw-expiry__error" role="alert">{{ error() }}</span> }
    @if (!error() && expired()) { <span class="mw-expiry__hint">Esta caja ya ha caducado.</span> }
  `,
  styles: [`
    :host { display: grid; gap: 4px; min-width: 0; font: var(--mw-font-size-sm) var(--mw-font-family); }
    .mw-expiry { display: grid; gap: 4px; min-width: 0; color: var(--mw-color-ink-2); }
    .mw-expiry input { box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-2); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-ink); font: inherit; }
    .mw-expiry input:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    .mw-expiry__error { color: var(--mw-color-danger-strong); }
    .mw-expiry__hint { color: var(--mw-color-warning); }
  `],
})
export class MwExpiryInputComponent implements ControlValueAccessor, Validator {
  readonly errorId = `mw-expiry-error-${++nextExpiryInputId}`;
  readonly text = signal('');
  readonly touched = signal(false);
  readonly disabledInput = input(false, { alias: 'disabled' });
  readonly formDisabled = signal(false);
  readonly isDisabled = computed(() => this.disabledInput() || this.formDisabled());
  readonly error = signal('Fecha incompleta. Usa MM/AAAA.');
  readonly expired = signal(false);
  private onChange: (value: ExpiryMonthYear | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  writeValue(value: ExpiryMonthYear | null): void {
    this.text.set(value ? formatExpiry(value.month, value.year) : '');
    this.revalidate();
    if (value && this.error()) this.touched.set(true);
  }
  registerOnChange(fn: (value: ExpiryMonthYear | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  registerOnValidatorChange(fn: () => void): void { this.onValidatorChange = fn; }
  setDisabledState(disabled: boolean): void { this.formDisabled.set(disabled); }
  validate(_control: AbstractControl): ValidationErrors | null {
    return this.error() ? { expiry: this.error() } : null;
  }
  onBlur(): void { this.touched.set(true); this.onTouched(); }

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const raw = input.value;
    if ((event as InputEvent).inputType === 'deleteContentBackward' && this.text().endsWith('/') && /^\d{2}$/.test(raw)) {
      this.text.set(raw.slice(0, 1));
    } else {
      let digits = raw.replace(/\D/g, '');
      if (/^[2-9]/.test(digits)) digits = `0${digits}`;
      digits = digits.slice(0, 6);
      this.text.set(digits.length >= 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits);
    }
    input.value = this.text();
    input.setSelectionRange(input.value.length, input.value.length);
    this.touched.set(true);
    this.revalidate();
    this.onChange(this.error() ? null : this.parsed());
    this.onValidatorChange();
  }

  private parsed(): ExpiryMonthYear | null {
    const match = /^(\d{2})\/(\d{4})$/.exec(this.text());
    return match ? { month: Number(match[1]), year: Number(match[2]) } : null;
  }
  private revalidate(): void {
    const value = this.parsed();
    let error = '';
    if (this.text().length < 7 || !value) error = 'Fecha incompleta. Usa MM/AAAA.';
    else if (value.month < 1 || value.month > 12) error = 'Usa un mes entre 01 y 12.';
    else if (value.year < new Date().getFullYear() - 1 || value.year > new Date().getFullYear() + 10) error = 'Año fuera del rango permitido.';
    this.error.set(error);
    this.expired.set(!error && !!value && medicationExpiryStatus(value.month, value.year) === 'expired');
  }
}
