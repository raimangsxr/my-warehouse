import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** Dark contextual bar of the selection mode: count plus Mover, Favorito, Quitar favorito, Papelera and Cancelar. */
@Component({
  selector: 'app-selection-bar',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-selbar" role="toolbar" aria-label="Acciones de la selección">
      <p class="mw-selbar__count" aria-live="polite">{{ count() === 1 ? '1 seleccionado' : count() + ' seleccionados' }}</p>
      <div class="mw-selbar__actions">
        <button type="button" class="mw-selbar__btn" [disabled]="count() === 0 || busy()" (click)="move.emit()">
          <mat-icon aria-hidden="true">drive_file_move</mat-icon><span>Mover</span>
        </button>
        <button type="button" class="mw-selbar__btn" [disabled]="count() === 0 || busy()" (click)="favorite.emit(true)">
          <mat-icon aria-hidden="true">star</mat-icon><span>Favorito</span>
        </button>
        <button type="button" class="mw-selbar__btn" [disabled]="count() === 0 || busy()" (click)="favorite.emit(false)">
          <mat-icon aria-hidden="true">star_border</mat-icon><span>Quitar favorito</span>
        </button>
        <button type="button" class="mw-selbar__btn mw-selbar__btn--danger" [disabled]="count() === 0 || busy()" (click)="trash.emit()">
          <mat-icon aria-hidden="true">delete</mat-icon><span>Papelera</span>
        </button>
      </div>
      <button type="button" class="mw-selbar__btn mw-selbar__cancel" (click)="cancel.emit()">Cancelar</button>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .mw-selbar {
        display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2) var(--mw-space-3);
        padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-lg);
        background: var(--mw-color-ink); color: var(--mw-color-on-accent); box-shadow: var(--mw-shadow-lg); font-family: var(--mw-font-family);
      }
      .mw-selbar__count { margin: 0; font-weight: var(--mw-font-weight-semibold); white-space: nowrap; }
      .mw-selbar__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); flex: 1; min-width: 0; }
      .mw-selbar__btn {
        display: inline-flex; align-items: center; gap: var(--mw-space-1); min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 0; border-radius: var(--mw-radius-md); background: transparent; color: inherit;
        font: var(--mw-font-weight-medium) var(--mw-font-size-sm) / 1 var(--mw-font-family); cursor: pointer;
      }
      .mw-selbar__btn .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .mw-selbar__btn:hover:not(:disabled) { background: var(--mw-color-ink-2); }
      .mw-selbar__btn:disabled { opacity: 0.45; cursor: default; }
      .mw-selbar__btn--danger:not(:disabled) .mat-icon { color: var(--mw-color-danger-tint); }
      .mw-selbar__btn:focus-visible { outline: 2px solid var(--mw-color-on-accent); outline-offset: 1px; }
      .mw-selbar__cancel { margin-left: auto; }
      @media (max-width: 599px) {
        .mw-selbar { gap: var(--mw-space-1); padding: var(--mw-space-2); }
        .mw-selbar__actions { order: 3; flex-basis: 100%; justify-content: space-between; }
        .mw-selbar__btn { flex-direction: column; gap: 2px; padding: var(--mw-space-1); font-size: var(--mw-font-size-xs); }
        .mw-selbar__cancel { flex-direction: row; }
      }
    `,
  ],
})
export class SelectionBarComponent {
  readonly count = input.required<number>();
  readonly busy = input(false, { transform: booleanAttribute });
  readonly move = output<void>();
  readonly favorite = output<boolean>();
  readonly trash = output<void>();
  readonly cancel = output<void>();
}
