import { ChangeDetectionStrategy, Component, Injectable, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { Observable, firstValueFrom, map } from 'rxjs';

import { BoxService, type BoxKind } from '../services/box.service';
import { MwButtonDirective } from '../ui/button.directive';

/** A box as the move pickers list it: its level and its full path. */
export interface BoxOption {
  id: string;
  kind: BoxKind;
  level: number;
  path_label: string;
  /** Ids from the root box down to this box, for navigable breadcrumbs. */
  path_ids: string[];
}

export interface BoxPickerOptions {
  boxes: BoxOption[];
  /** Dialog heading, e.g. «Mover 2 artículos». */
  title: string;
  /** The box the items are in now, shown as such and not selectable. */
  currentBoxId?: string | null;
  /** Restricts destinations when moving items of one box kind. */
  boxKind?: BoxKind;
  confirmLabel?: string;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

@Component({
  selector: 'mw-box-picker-dialog',
  standalone: true,
  imports: [MatDialogModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="mw-picker" (submit)="$event.preventDefault(); confirm()">
      <h2 mat-dialog-title class="mw-picker__title">{{ data.title }}</h2>
      <mat-dialog-content class="mw-picker__body">
        <input
          class="mw-picker__search"
          type="search"
          aria-label="Buscar caja"
          placeholder="Buscar caja…"
          autocomplete="off"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
        <div class="mw-picker__list" role="radiogroup" aria-label="Caja de destino">
          @for (box of visible(); track box.id) {
            <label class="mw-picker__option" [class.mw-picker__option--on]="selected() === box.id">
              <input
                type="radio"
                name="mw-box-target"
                [value]="box.id"
                [checked]="selected() === box.id"
                [disabled]="box.id === data.currentBoxId"
                (change)="selected.set(box.id)"
              />
              <span class="mw-picker__level" aria-hidden="true">N{{ box.level }}</span>
              <span class="mw-picker__path">{{ box.path_label }}</span>
              @if (box.id === data.currentBoxId) {
                <span class="mw-picker__current">Caja actual</span>
              }
            </label>
          } @empty {
            <p class="mw-picker__empty">No hay cajas que coincidan.</p>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions class="mw-picker__actions">
        <button type="button" mwButton="secondary" (click)="cancel()">Cancelar</button>
        <button type="submit" mwButton="primary" [disabled]="!choice()">{{ data.confirmLabel ?? 'Mover aquí' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [
    `
      .mw-picker { font-family: var(--mw-font-family); }
      .mw-picker__title { color: var(--mw-color-ink); overflow-wrap: anywhere; }
      .mw-picker__body { display: grid; gap: var(--mw-space-3); }
      .mw-picker__search {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); font: inherit; color: var(--mw-color-ink);
      }
      .mw-picker__list { display: grid; gap: var(--mw-space-1); max-height: 50dvh; overflow-y: auto; }
      .mw-picker__option {
        display: flex; align-items: center; gap: var(--mw-space-2); min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); color: var(--mw-color-ink-2); cursor: pointer;
      }
      .mw-picker__option--on { border-color: var(--mw-color-accent); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }
      .mw-picker__option:has(input:disabled) { cursor: default; opacity: 0.6; }
      .mw-picker__option input { accent-color: var(--mw-color-accent); }
      .mw-picker__level {
        flex: none; padding: 2px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted);
        color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold);
      }
      .mw-picker__path { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .mw-picker__current { flex: none; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .mw-picker__empty { margin: 0; color: var(--mw-color-muted); }
      .mw-picker__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--mw-space-2); }
    `,
  ],
})
export class MwBoxPickerDialogComponent {
  readonly data = inject<BoxPickerOptions>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<MwBoxPickerDialogComponent, string | undefined>>(MatDialogRef);
  readonly query = signal('');
  readonly selected = signal<string | null>(null);
  readonly visible = computed(() => {
    const query = normalize(this.query().trim());
    const compatible = this.data.boxKind
      ? this.data.boxes.filter((box) => box.kind === this.data.boxKind)
      : this.data.boxes;
    return query ? compatible.filter((box) => normalize(box.path_label).includes(query)) : compatible;
  });

  /** The chosen box, only while it is still visible under the search. */
  readonly choice = computed(() => {
    const selected = this.selected();
    return selected && this.visible().some((box) => box.id === selected) ? selected : null;
  });

  confirm(): void {
    const selected = this.choice();
    if (selected) this.ref.close(selected);
  }

  cancel(): void {
    this.ref.close(undefined);
  }
}

/** Loads the move targets of a warehouse and asks for one. */
@Injectable({ providedIn: 'root' })
export class BoxPickerService {
  private readonly dialog = inject(MatDialog);
  private readonly boxService = inject(BoxService);

  /** Every active box of the warehouse with its «A > B» path, in tree order. */
  options(warehouseId: string): Observable<BoxOption[]> {
    return this.boxService.tree(warehouseId).pipe(
      map((nodes) => {
        const pathByLevel: string[] = [];
        const idsByLevel: string[] = [];
        return nodes.map((node) => {
          pathByLevel[node.level] = node.box.name;
          pathByLevel.length = node.level + 1;
          idsByLevel[node.level] = node.box.id;
          idsByLevel.length = node.level + 1;
          return {
            id: node.box.id,
            kind: node.box.kind,
            level: node.level,
            path_label: pathByLevel.join(' > '),
            path_ids: [...idsByLevel]
          };
        });
      }),
    );
  }

  /** Resolves to the chosen box id, or undefined when the person cancels. */
  async pick(options: BoxPickerOptions): Promise<string | undefined> {
    const ref = this.dialog.open<MwBoxPickerDialogComponent, BoxPickerOptions, string | undefined>(MwBoxPickerDialogComponent, {
      data: options,
      ariaModal: true,
      autoFocus: '.mw-picker__search',
      restoreFocus: true,
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
      panelClass: 'mw-box-picker-panel',
    });
    return firstValueFrom(ref.afterClosed());
  }
}
