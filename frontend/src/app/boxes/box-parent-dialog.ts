import { ChangeDetectionStrategy, Component, Injectable, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import type { BoxKind } from '../services/box.service';
import { MwButtonDirective } from '../ui/button.directive';
import { BoxForest, isSelfOrDescendant } from './box-tree';

export const ROOT_VALUE = '';
const NAME_MAX = 120;

export interface BoxParentDialogData {
  forest: BoxForest;
  /** `create` asks for a name and a parent; `move` only for the new parent of `boxId`. */
  mode: 'create' | 'move';
  /** The box being moved; it and its descendants cannot be chosen. */
  boxId?: string | null;
  /** Preselected parent; null for the root. */
  parentId: string | null;
  /** Box name, for the move heading. */
  boxName?: string;
}

export interface BoxParentDialogResult {
  name: string | null;
  parentId: string | null;
  kind?: BoxKind;
}

/** Dialog to create a box (optional name, parent) or to move one (new parent). */
@Component({
  selector: 'app-box-parent-dialog',
  standalone: true,
  imports: [MatDialogModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="bp" (submit)="$event.preventDefault(); confirm()">
      <h2 mat-dialog-title class="bp__title">{{ data.mode === 'create' ? 'Nueva caja' : 'Mover ' + (data.boxName || 'la caja') }}</h2>
      <mat-dialog-content class="bp__body">
        @if (data.mode === 'create') {
          <label class="bp__field">
            <span class="bp__label">Nombre de caja (opcional)</span>
            <input
              class="bp__control bp__name"
              [maxLength]="nameMax"
              autocomplete="off"
              placeholder="Si lo dejas vacío se genera uno"
              [value]="name()"
              (input)="name.set($any($event.target).value)"
            />
          </label>
          <label class="bp__field">
            <span class="bp__label">Tipo de caja</span>
            <select class="bp__control bp__kind" [value]="kind()" (change)="setKind($any($event.target).value)">
              <option value="normal" [disabled]="parentKind() === 'medication'">Caja normal</option>
              <option value="medication">Caja de medicamentos</option>
            </select>
            @if (parentKind() === 'medication') {
              <span class="bp__hint">Las subcajas de una caja de medicamentos también deben ser de medicamentos.</span>
            }
          </label>
        }
        <label class="bp__field">
          <span class="bp__label">{{ data.mode === 'create' ? 'Caja padre' : 'Nueva caja padre' }}</span>
          <select class="bp__control bp__select" [value]="parent()" (change)="setParent($any($event.target).value)">
            <option [value]="rootValue" [selected]="parent() === rootValue">Raíz (sin caja superior)</option>
            @for (option of options(); track option.id) {
              <option [value]="option.id" [disabled]="option.disabled" [selected]="parent() === option.id">{{ option.label }}</option>
            }
          </select>
        </label>
        @if (data.mode === 'move') {
          <p class="bp__hint">No puedes moverla dentro de sí misma ni de sus subcajas.</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions class="bp__actions">
        <button type="button" mwButton="ghost" (click)="cancel()">Cancelar</button>
        <button type="submit" mwButton="primary" [disabled]="unchanged()">{{ data.mode === 'create' ? 'Crear caja' : 'Mover aquí' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [
    `
      .bp { font-family: var(--mw-font-family); color: var(--mw-color-ink-2); }
      .bp__title { color: var(--mw-color-ink); }
      .bp__body { display: grid; gap: var(--mw-space-4); }
      .bp__field { display: grid; gap: var(--mw-space-1); }
      .bp__label { font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); color: var(--mw-color-ink-2); }
      .bp__control {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface);
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-md) / 1.2 var(--mw-font-family);
      }
      .bp__control:focus { outline: none; border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .bp__hint { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .bp__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--mw-space-2); }
    `,
  ],
})
export class BoxParentDialogComponent {
  readonly data = inject<BoxParentDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<BoxParentDialogComponent, BoxParentDialogResult | undefined>>(MatDialogRef);
  readonly rootValue = ROOT_VALUE;
  readonly nameMax = NAME_MAX;
  readonly name = signal('');
  readonly parent = signal<string>(this.data.parentId ?? ROOT_VALUE);
  readonly kind = signal<BoxKind>(this.initialKind());

  readonly parentKind = computed(() => {
    const parentId = this.parent();
    return parentId ? this.data.forest.byId.get(parentId)?.box.kind ?? null : null;
  });

  readonly options = computed(() =>
    this.data.forest.nodes.map((node) => ({
      id: node.box.id,
      label: `${'· '.repeat(node.level)}${node.path_label}`,
      disabled:
        (this.data.mode === 'move' && !!this.data.boxId && isSelfOrDescendant(this.data.forest, node.box.id, this.data.boxId)) ||
        (this.data.mode === 'move' && node.box.kind === 'medication' && this.movingKind() !== 'medication'),
    })),
  );

  /** A move to the parent the box already has changes nothing. */
  readonly unchanged = computed(() => this.data.mode === 'move' && this.parent() === (this.data.parentId ?? ROOT_VALUE));

  private initialKind(): BoxKind {
    if (this.data.mode === 'move' && this.data.boxId) {
      return this.data.forest.byId.get(this.data.boxId)?.box.kind ?? 'normal';
    }
    const parentId = this.data.parentId;
    return parentId && this.data.forest.byId.get(parentId)?.box.kind === 'medication' ? 'medication' : 'normal';
  }

  private movingKind(): BoxKind {
    return this.data.boxId ? this.data.forest.byId.get(this.data.boxId)?.box.kind ?? 'normal' : 'normal';
  }

  setParent(parentId: string): void {
    this.parent.set(parentId);
    if (this.data.mode === 'create' && this.parentKind() === 'medication') {
      this.kind.set('medication');
    }
  }

  setKind(kind: BoxKind): void {
    this.kind.set(this.parentKind() === 'medication' ? 'medication' : kind);
  }

  confirm(): void {
    if (this.unchanged()) return;
    const parentId = this.parent() || null;
    if (parentId && this.options().find((option) => option.id === parentId)?.disabled) return;
    if (this.data.mode === 'create' && this.parentKind() === 'medication' && this.kind() !== 'medication') return;
    this.ref.close({
      name: this.name().trim().slice(0, NAME_MAX) || null,
      parentId,
      ...(this.data.mode === 'create' ? { kind: this.kind() } : {}),
    });
  }

  cancel(): void {
    this.ref.close(undefined);
  }
}

@Injectable({ providedIn: 'root' })
export class BoxParentDialogService {
  private readonly dialog = inject(MatDialog);

  async open(data: BoxParentDialogData): Promise<BoxParentDialogResult | undefined> {
    const ref = this.dialog.open<BoxParentDialogComponent, BoxParentDialogData, BoxParentDialogResult | undefined>(BoxParentDialogComponent, {
      data,
      ariaModal: true,
      autoFocus: data.mode === 'create' ? '.bp__name' : '.bp__select',
      restoreFocus: true,
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
    });
    return firstValueFrom(ref.afterClosed());
  }
}
