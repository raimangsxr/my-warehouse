import { ChangeDetectionStrategy, Component, ElementRef, forwardRef, input, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

let nextId = 0;

/**
 * Text input that turns entries into removable chips. Its form value is a `string[]`.
 * Enter, a comma or leaving the field adds the typed text; Backspace on an empty field removes the
 * last chip; pasted «a, b» adds both. Duplicates (ignoring case) are skipped.
 */
@Component({
  selector: 'mw-chip-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MwChipInputComponent), multi: true }],
  template: `
    <div class="mw-chips" [class.mw-chips--disabled]="disabled()" (click)="focusInput()">
      <label class="mw-chips__label" [attr.for]="inputId">{{ label() }}</label>
      <ul class="mw-chips__list" [attr.aria-label]="label()">
        @for (value of values(); track value) {
          <li class="mw-chips__chip">
            <span>{{ prefix() }}{{ value }}</span>
            <button type="button" class="mw-chips__remove" [disabled]="disabled()" [attr.aria-label]="'Quitar ' + value" (click)="remove(value); $event.stopPropagation()">✕</button>
          </li>
        }
        <li class="mw-chips__entry">
          <input
            #entry
            [id]="inputId"
            type="text"
            autocomplete="off"
            [placeholder]="values().length ? '' : placeholder()"
            [disabled]="disabled()"
            [value]="draft()"
            (input)="onInput($any($event.target).value)"
            (keydown.enter)="$event.preventDefault(); commit()"
            (keydown.backspace)="onBackspace()"
            (blur)="commit(); touched()"
          />
        </li>
      </ul>
      @if (hint()) {
        <p class="mw-chips__hint">{{ hint() }}</p>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-chips {
        display: grid; gap: var(--mw-space-1); padding: var(--mw-space-2) var(--mw-space-3); min-width: 0;
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); cursor: text;
      }
      .mw-chips:focus-within { border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .mw-chips--disabled { opacity: 0.6; cursor: default; }
      .mw-chips__label { color: var(--mw-color-muted); font: var(--mw-font-weight-medium) var(--mw-font-size-xs) / 1.2 var(--mw-font-family); }
      .mw-chips__list { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); min-width: 0; margin: 0; padding: 0; list-style: none; }
      .mw-chips__chip {
        display: inline-flex; align-items: center; gap: 2px; max-width: 100%; padding: 2px 2px 2px var(--mw-space-2);
        border-radius: var(--mw-radius-pill); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong);
        font: var(--mw-font-weight-medium) var(--mw-font-size-sm) / 1.4 var(--mw-font-family); overflow-wrap: anywhere;
      }
      .mw-chips__remove {
        display: grid; place-items: center; width: 24px; height: 24px; border: 0; border-radius: var(--mw-radius-pill);
        background: transparent; color: inherit; font-size: var(--mw-font-size-xs); cursor: pointer;
      }
      .mw-chips__remove:hover { background: var(--mw-color-accent-soft); }
      .mw-chips__remove:focus-visible { outline: 2px solid var(--mw-color-focus); }
      .mw-chips__entry { flex: 1 1 120px; min-width: 0; }
      .mw-chips__entry input {
        box-sizing: border-box; width: 100%; min-height: 32px; border: 0; outline: none; background: transparent;
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-md) / 1.2 var(--mw-font-family);
      }
      .mw-chips__hint { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
    `,
  ],
})
export class MwChipInputComponent implements ControlValueAccessor {
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly hint = input('');
  /** Shown before each chip, e.g. «#» for tags. */
  readonly prefix = input('');

  readonly inputId = `mw-chip-input-${nextId++}`;
  readonly values = signal<string[]>([]);
  readonly draft = signal('');
  readonly disabled = signal(false);
  private readonly entry = viewChild<ElementRef<HTMLInputElement>>('entry');
  private onChange: (value: string[]) => void = () => undefined;
  touched: () => void = () => undefined;

  writeValue(value: string[] | null): void {
    this.values.set(Array.isArray(value) ? [...value] : []);
    this.draft.set('');
  }

  registerOnChange(fn: (value: string[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.touched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  focusInput(): void {
    this.entry()?.nativeElement.focus();
  }

  onInput(text: string): void {
    if (!text.includes(',')) {
      this.draft.set(text);
      return;
    }
    const parts = text.split(',');
    const rest = parts.pop() ?? '';
    this.add(parts);
    this.draft.set(rest);
    const entry = this.entry()?.nativeElement;
    if (entry) entry.value = rest;
  }

  commit(): void {
    if (!this.draft().trim()) return;
    this.add([this.draft()]);
    this.draft.set('');
    const entry = this.entry()?.nativeElement;
    if (entry) entry.value = '';
  }

  onBackspace(): void {
    if (this.draft() || this.values().length === 0) return;
    this.remove(this.values()[this.values().length - 1]);
  }

  remove(value: string): void {
    this.values.update((values) => values.filter((entry) => entry !== value));
    this.onChange(this.values());
  }

  private add(entries: string[]): void {
    const next = [...this.values()];
    for (const raw of entries) {
      const value = raw.trim();
      if (value && !next.some((entry) => entry.toLowerCase() === value.toLowerCase())) next.push(value);
    }
    if (next.length !== this.values().length) {
      this.values.set(next);
      this.onChange(next);
    }
  }
}
