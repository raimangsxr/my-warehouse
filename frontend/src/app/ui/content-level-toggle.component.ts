import { Component, computed, effect, forwardRef, input, output, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MedicationContentLevel } from '../services/medication-box.service';

@Component({
  selector: 'mw-content-level-toggle',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MwContentLevelToggleComponent), multi: true }],
  template: `
    <div class="mw-level" role="radiogroup" aria-label="Contenido" [attr.aria-busy]="busy()">
      <button type="button" role="radio" [attr.aria-checked]="value() === 'mucho'" [attr.tabindex]="value() === 'poco' ? -1 : 0"
        [disabled]="isDisabled() || busy()" (click)="select('mucho')" (keydown)="onKeydown($event, 'mucho')">
        <span aria-hidden="true">▰</span> Mucho
      </button>
      <button type="button" role="radio" [attr.aria-checked]="value() === 'poco'" [attr.tabindex]="value() === 'poco' ? 0 : -1"
        [disabled]="isDisabled() || busy()" (click)="select('poco')" (keydown)="onKeydown($event, 'poco')">
        <span aria-hidden="true">▱</span> Poco
      </button>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .mw-level { display: flex; flex-wrap: wrap; gap: 2px; width: fit-content; max-width: 100%; padding: 2px; border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); }
    .mw-level button { min-height: var(--mw-touch-target); min-width: var(--mw-touch-target); padding: 0 var(--mw-space-2); border: 0; border-radius: var(--mw-radius-sm); background: transparent; color: var(--mw-color-ink-2); font: var(--mw-font-size-sm) var(--mw-font-family); cursor: pointer; }
    .mw-level button[aria-checked="true"] { background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
    .mw-level button:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    .mw-level button:disabled { opacity: .6; cursor: default; }
  `],
})
export class MwContentLevelToggleComponent implements ControlValueAccessor {
  readonly busy = input(false);
  readonly selected = input<MedicationContentLevel | null>(null);
  readonly selectionChange = output<MedicationContentLevel>();
  readonly value = signal<MedicationContentLevel | null>(null);
  readonly disabledInput = input(false, { alias: 'disabled' });
  readonly formDisabled = signal(false);
  readonly isDisabled = computed(() => this.disabledInput() || this.formDisabled());
  constructor() { effect(() => { if (this.selected() !== null) this.value.set(this.selected()); }); }
  private onChange: (value: MedicationContentLevel) => void = () => {};
  private onTouched: () => void = () => {};
  writeValue(value: MedicationContentLevel | null): void { this.value.set(value); }
  registerOnChange(fn: (value: MedicationContentLevel) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(disabled: boolean): void { this.formDisabled.set(disabled); }
  select(value: MedicationContentLevel): void {
    if (this.isDisabled() || this.busy()) return;
    this.value.set(value);
    this.onChange(value);
    this.selectionChange.emit(value);
    this.onTouched();
  }
  onKeydown(event: KeyboardEvent, current: MedicationContentLevel): void {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const next = current === 'mucho' ? 'poco' : 'mucho';
    this.select(next);
    (event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>(`[aria-checked="true"]`)?.focus();
  }
}
