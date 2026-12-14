import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import { MwButtonDirective } from './button.directive';

export interface MwConfirmOptions {
  /** Question shown as the dialog heading, e.g. «¿Enviar a la papelera?». */
  title: string;
  /** Explanation of the consequence. It should name the affected element. */
  message: string;
  /** Visible name of the affected element, highlighted under the message. */
  itemName?: string;
  /** Label of the confirming button, e.g. «Enviar a la papelera». */
  confirmLabel: string;
  cancelLabel?: string;
  /** Styles the confirming button as destructive. Defaults to true. */
  destructive?: boolean;
  /** When set, the person must type this exact text before confirming. */
  typedConfirmation?: string;
}

@Component({
  selector: 'mw-confirm-dialog',
  standalone: true,
  imports: [MatDialogModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="mw-confirm" (submit)="$event.preventDefault(); confirm()">
      <h2 mat-dialog-title class="mw-confirm__title">{{ data.title }}</h2>
      <mat-dialog-content class="mw-confirm__body">
        <p class="mw-confirm__message">{{ data.message }}</p>
        @if (data.itemName) {
          <p class="mw-confirm__item">{{ data.itemName }}</p>
        }
        @if (data.typedConfirmation) {
          <label class="mw-confirm__typed">
            <span>Escribe <strong>{{ data.typedConfirmation }}</strong> para confirmar</span>
            <input
              type="text"
              autocomplete="off"
              spellcheck="false"
              [value]="typed()"
              (input)="typed.set($any($event.target).value)"
            />
          </label>
        }
      </mat-dialog-content>
      <mat-dialog-actions class="mw-confirm__actions">
        <button type="button" class="mw-confirm__cancel" mwButton="secondary" (click)="cancel()">
          {{ data.cancelLabel ?? 'Cancelar' }}
        </button>
        <button type="submit" [mwButton]="data.destructive === false ? 'primary' : 'danger'" [disabled]="!canConfirm()">
          {{ data.confirmLabel }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [
    `
      .mw-confirm {
        max-width: 100%;
        font-family: var(--mw-font-family);
      }
      .mw-confirm__title {
        color: var(--mw-color-ink);
        overflow-wrap: anywhere;
      }
      .mw-confirm__body {
        display: grid;
        gap: var(--mw-space-3);
        color: var(--mw-color-muted);
        overflow-wrap: anywhere;
      }
      .mw-confirm__message,
      .mw-confirm__item {
        margin: 0;
      }
      .mw-confirm__item {
        padding: var(--mw-space-2) var(--mw-space-3);
        border-radius: var(--mw-radius-md);
        background: var(--mw-color-surface-muted);
        color: var(--mw-color-ink);
        font-weight: var(--mw-font-weight-semibold);
      }
      .mw-confirm__typed {
        display: grid;
        gap: var(--mw-space-2);
        color: var(--mw-color-ink);
      }
      .mw-confirm__typed input {
        min-height: var(--mw-touch-target);
        padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong);
        border-radius: var(--mw-radius-md);
        font: inherit;
      }
      .mw-confirm__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--mw-space-2);
      }
    `,
  ],
})
export class MwConfirmDialogComponent {
  readonly data = inject<MwConfirmOptions>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<MwConfirmDialogComponent, boolean>>(MatDialogRef);
  readonly typed = signal('');

  canConfirm(): boolean {
    return !this.data.typedConfirmation || this.typed().trim() === this.data.typedConfirmation;
  }

  confirm(): void {
    if (this.canConfirm()) this.ref.close(true);
  }

  cancel(): void {
    this.ref.close(false);
  }
}

/** Accessible replacement for `window.confirm`: resolves true only when the person confirms. */
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  private readonly dialog = inject(MatDialog);

  async confirm(options: MwConfirmOptions): Promise<boolean> {
    const ref = this.dialog.open<MwConfirmDialogComponent, MwConfirmOptions, boolean>(MwConfirmDialogComponent, {
      data: options,
      role: 'alertdialog',
      ariaModal: true,
      autoFocus: '.mw-confirm__cancel',
      restoreFocus: true,
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      panelClass: 'mw-confirm-panel',
    });
    return (await firstValueFrom(ref.afterClosed())) === true;
  }
}
