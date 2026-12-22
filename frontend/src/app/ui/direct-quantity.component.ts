import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, booleanAttribute, inject, input, output, signal } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MwBottomSheetComponent } from './bottom-sheet.component';
import { MwButtonDirective } from './button.directive';

/** Accessible direct quantity editor with an inline desktop popover and a mobile bottom sheet. */
@Component({
  selector: 'mw-direct-quantity',
  standalone: true,
  imports: [CommonModule, MwBottomSheetComponent, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.mq--sheet-open]': 'editing() && mobile()' },
  template: `
    <button
      type="button"
      class="mq__trigger"
      [disabled]="disabled()"
      [attr.aria-label]="label() + ': ' + value() + ', editar'"
      aria-haspopup="dialog"
      (click)="beginEdit()"
    >
      <span class="mq__number">{{ value() }}</span>
      <span class="mq__edit">Editar</span>
    </button>

    @if (editing()) {
      @if (mobile()) {
        <mw-bottom-sheet class="mq__sheet" [open]="editing()" [label]="dialogLabel()" (closed)="cancel()">
          <ng-container [ngTemplateOutlet]="editor" />
        </mw-bottom-sheet>
      } @else {
        <div class="mq__popover" role="dialog" [attr.aria-label]="dialogLabel()" (keydown.escape)="cancel()">
          <ng-container [ngTemplateOutlet]="editor" />
        </div>
      }
    }

    <ng-template #editor>
      <form class="mq__form" novalidate (submit)="onSubmit($event)">
        <label class="mq__field" [attr.for]="controlId">
          <span>{{ label() }}</span>
          <input
            [id]="controlId"
            class="mq__input"
            type="number"
            inputmode="numeric"
            [min]="min()"
            [max]="max()"
            step="1"
            required
            [value]="draftValue()"
            [attr.aria-invalid]="error() ? 'true' : null"
            [attr.aria-describedby]="error() ? errorId : rangeId"
            (input)="onInput($event)"
          />
        </label>
        <p class="mq__range" [id]="rangeId">Introduce un número entero entre {{ min() }} y {{ max() }}.</p>
        @if (error()) {
          <p class="mq__error" [id]="errorId" role="alert">{{ error() }}</p>
        }
        <div class="mq__actions">
          <button type="button" mwButton="secondary" (click)="cancel()">Cancelar</button>
          <button type="submit" mwButton="primary">Confirmar</button>
        </div>
      </form>
    </ng-template>
  `,
  styles: [
    `
      :host { position: relative; display: inline-flex; min-width: 0; font-family: var(--mw-font-family); }
      :host(.mq--sheet-open) { position: fixed; inset: 0; z-index: 1302; display: block; pointer-events: none; }
      :host(.mq--sheet-open) > .mq__trigger { display: none; }
      :host(.mq--sheet-open) mw-bottom-sheet { pointer-events: auto; }
      .mq__trigger {
        display: inline-flex; align-items: center; justify-content: center; gap: var(--mw-space-2); min-width: var(--mw-touch-target); min-height: var(--mw-touch-target);
        padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-pill);
        background: var(--mw-color-surface); color: var(--mw-color-ink); cursor: pointer;
      }
      .mq__trigger:hover:not(:disabled) { background: var(--mw-color-surface-hover); }
      .mq__trigger:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .mq__trigger:disabled { opacity: .5; cursor: default; }
      .mq__number { font-weight: var(--mw-font-weight-bold); font-variant-numeric: tabular-nums; }
      .mq__edit { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .mq__sheet { display: block; }
      .mq__form { display: grid; gap: var(--mw-space-3); min-width: min(280px, calc(100vw - 48px)); padding: var(--mw-space-3); }
      .mq__field { display: grid; gap: var(--mw-space-1); color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .mq__input {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-border-strong);
        border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-ink); font: inherit; font-size: var(--mw-font-size-lg);
      }
      .mq__input:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 1px; }
      .mq__input[aria-invalid="true"] { border-color: var(--mw-color-danger); }
      .mq__range, .mq__error { margin: 0; font-size: var(--mw-font-size-sm); }
      .mq__range { color: var(--mw-color-muted); }
      .mq__error { color: var(--mw-color-danger); }
      .mq__actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: var(--mw-space-2); }
      .mq__popover {
        position: absolute; z-index: 50; top: calc(100% + var(--mw-space-2)); left: 0; min-width: 304px;
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); box-shadow: var(--mw-shadow-lg);
      }
      @media (max-width: 359.98px) {
        .mq__trigger { gap: var(--mw-space-1); padding-inline: var(--mw-space-2); }
        .mq__edit { font-size: 11px; }
        .mq__actions > * { flex: 1; }
      }
    `,
  ],
})
export class MwDirectQuantityComponent {
  private static nextId = 0;
  readonly value = input.required<number>();
  readonly itemName = input.required<string>();
  readonly label = input('Cantidad');
  readonly min = input(0);
  readonly max = input(9999);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly confirmed = output<number>();
  readonly confirmedWithExpected = output<{ target: number; expected: number }>();

  readonly editing = signal(false);
  readonly mobile = signal(false);
  readonly draftValue = signal('');
  readonly error = signal('');
  private expectedAtOpen = 0;
  readonly controlId = `mw-direct-quantity-${++MwDirectQuantityComponent.nextId}`;
  readonly rangeId = `${this.controlId}-range`;
  readonly errorId = `${this.controlId}-error`;

  constructor() {
    inject(BreakpointObserver).observe('(max-width: 1023.98px)')
      .pipe(takeUntilDestroyed())
      .subscribe((state) => this.mobile.set(state.matches));
  }

  dialogLabel(): string {
    return `Editar ${this.label().toLocaleLowerCase('es-ES')} de ${this.itemName()}`;
  }

  beginEdit(): void {
    if (this.disabled()) return;
    this.draftValue.set(String(this.value()));
    this.expectedAtOpen = this.value();
    this.error.set('');
    this.editing.set(true);
  }

  onInput(event: Event): void {
    this.draftValue.set((event.target as HTMLInputElement).value);
    if (this.error()) this.error.set('');
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    this.confirm();
  }

  confirm(): void {
    const raw = this.draftValue().trim();
    const parsed = Number(raw);
    if (!raw || !Number.isInteger(parsed) || parsed < this.min() || parsed > this.max()) {
      this.error.set(`Introduce un número entero entre ${this.min()} y ${this.max()}.`);
      return;
    }
    this.editing.set(false);
    this.error.set('');
    if (parsed !== this.expectedAtOpen) {
      this.confirmed.emit(parsed);
      this.confirmedWithExpected.emit({ target: parsed, expected: this.expectedAtOpen });
    }
  }

  cancel(): void {
    this.editing.set(false);
    this.error.set('');
  }
}
