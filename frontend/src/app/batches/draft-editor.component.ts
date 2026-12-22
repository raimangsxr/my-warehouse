import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { IntakeDraft, IntakeDraftMedicationBoxInput } from '../services/intake.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwChipInputComponent } from '../ui/chip-input.component';
import { MwExpiryInputComponent } from '../ui/expiry-input.component';
import { MwContentLevelToggleComponent } from '../ui/content-level-toggle.component';
import { ExpiryMonthYear } from '../ui/medication-expiry';
import { MwDirectQuantityComponent } from '../ui/direct-quantity.component';
import { MwStatusBadgeComponent, MwTone } from '../ui/status-badge.component';
import { DraftUiStatus, UI_STATUS_LABEL, canAdjustQuantity, canMarkReady, draftTitle, uiStatusOf } from './batch-model';

export type DraftField = 'name' | 'description' | 'highlight_note' | 'tags' | 'aliases';

/** Local edits of a draft; fields marked dirty survive the 5 s refresh. */
export interface DraftEditorState {
  name: string;
  description: string;
  highlight_note: string;
  tags: string[];
  aliases: string[];
  medicationBoxes: IntakeDraftMedicationBoxInput[];
  dirtyMedicationBoxes: boolean;
  dirty: Record<DraftField, boolean>;
}

export const STATUS_TONE: Record<DraftUiStatus, MwTone> = {
  processing: 'neutral',
  ready: 'success',
  review: 'info',
  unidentified: 'danger',
  saved: 'success',
};

export function serverValue(draft: IntakeDraft, field: DraftField): string | string[] {
  if (field === 'name') return draft.name || '';
  if (field === 'description') return draft.description || '';
  if (field === 'highlight_note') return draft.highlight_note || '';
  return [...((field === 'tags' ? draft.tags : draft.aliases) || [])];
}

function same(a: string | string[], b: string | string[]): boolean {
  return Array.isArray(a) && Array.isArray(b) ? a.join('\u0000') === b.join('\u0000') : a === b;
}

export function editorStateFor(draft: IntakeDraft): DraftEditorState {
  return {
    name: draft.name || '',
    description: draft.description || '',
    highlight_note: draft.highlight_note || '',
    tags: [...(draft.tags || [])],
    aliases: [...(draft.aliases || [])],
    medicationBoxes: (draft.medication_boxes || []).map((box) => ({
      id: box.id,
      expiry_month: box.expiry_month,
      expiry_year: box.expiry_year,
      content_level: box.content_level,
    })),
    dirtyMedicationBoxes: false,
    dirty: { name: false, description: false, highlight_note: false, tags: false, aliases: false },
  };
}

function sameMedicationBox(a: IntakeDraftMedicationBoxInput, b: IntakeDraftMedicationBoxInput): boolean {
  return (
    (!a.id || a.id === b.id) &&
    a.expiry_month === b.expiry_month &&
    a.expiry_year === b.expiry_year &&
    a.content_level === b.content_level
  );
}

function sameMedicationBoxes(
  a: IntakeDraftMedicationBoxInput[],
  b: IntakeDraftMedicationBoxInput[]
): boolean {
  return a.length === b.length && a.every((box, index) => sameMedicationBox(box, b[index]));
}

/** Takes the server values, except for fields the person changed and has not saved. */
export function mergeEditorState(draft: IntakeDraft, existing?: DraftEditorState): DraftEditorState {
  const server = editorStateFor(draft);
  if (!existing) return server;
  const merged = editorStateFor(draft);
  for (const field of ['name', 'description', 'highlight_note', 'tags', 'aliases'] as DraftField[]) {
    const keep = existing.dirty[field] && !same(existing[field], server[field]);
    (merged as unknown as Record<DraftField, string | string[]>)[field] = keep ? existing[field] : server[field];
    merged.dirty[field] = keep;
  }
  const medicationBoxesMatch = sameMedicationBoxes(existing.medicationBoxes, server.medicationBoxes);
  merged.medicationBoxes = medicationBoxesMatch
    ? server.medicationBoxes
    : existing.medicationBoxes.map((box, index) => {
        const serverBox = server.medicationBoxes[index];
        return serverBox && sameMedicationBox(box, serverBox) ? { ...box, id: serverBox.id } : box;
      });
  merged.dirtyMedicationBoxes = existing.dirtyMedicationBoxes && !medicationBoxesMatch;
  return merged;
}

/** Applies one edit and recomputes whether that field differs from the server. */
export function editField(state: DraftEditorState, draft: IntakeDraft, field: DraftField, value: string | string[]): DraftEditorState {
  return { ...state, [field]: value, dirty: { ...state.dirty, [field]: !same(value, serverValue(draft, field)) } };
}

export function editMedicationBoxes(
  state: DraftEditorState,
  draft: IntakeDraft,
  medicationBoxes: IntakeDraftMedicationBoxInput[]
): DraftEditorState {
  const server = editorStateFor(draft).medicationBoxes;
  return {
    ...state,
    medicationBoxes,
    dirtyMedicationBoxes: !sameMedicationBoxes(medicationBoxes, server),
  };
}

/**
 * Editor of one batch draft: photo, status, confidence, quantity, name, description, tags and
 * aliases, warnings and error, and every draft action. Shown as an aside on desktop and inside a
 * bottom sheet on phones; the batch review owns the data and performs the actions.
 */
@Component({
  selector: 'app-draft-editor',
  standalone: true,
  imports: [FormsModule, RouterLink, MatIconModule, PrivateMediaDirective, MwButtonDirective, MwChipInputComponent, MwDirectQuantityComponent, MwStatusBadgeComponent, MwExpiryInputComponent, MwContentLevelToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="de" aria-label="Editar borrador">
      <div class="de__head">
        <img class="de__photo" [privateMedia]="draft().photo_url" [alt]="'Foto de ' + title()" />
        <div class="de__head-copy">
          <mw-status-badge [tone]="tone()">{{ statusLabel() }}</mw-status-badge>
          <p class="de__confidence">{{ confidenceLabel() }}</p>
        </div>
        @if (closable()) {
          <button type="button" class="de__close" aria-label="Cerrar detalle" (click)="closed.emit()"><mat-icon aria-hidden="true">close</mat-icon></button>
        }
      </div>

      @if (draft().error_message) {
        <p class="de__error" role="alert">{{ draft().error_message }}</p>
      }
      @if (reprocessing()) {
        <p class="de__processing" role="status" aria-live="polite">Reprocesando…</p>
      }
      @if (draft().warnings.length) {
        <p class="de__warnings">{{ draft().warnings.join(' · ') }}</p>
      }

      <label class="de__field">
        <span class="de__label">Nombre</span>
        <input
          class="de__control"
          maxlength="160"
          placeholder="¿Qué es? p. ej. Sierra de costilla"
          [disabled]="readOnly()"
          [ngModel]="state().name"
          (ngModelChange)="changed.emit({ field: 'name', value: $event })"
        />
      </label>
      <label class="de__field">
        <span class="de__label">Descripción</span>
        <textarea
          class="de__control de__textarea"
          rows="3"
          maxlength="1000"
          [disabled]="readOnly()"
          [ngModel]="state().description"
          (ngModelChange)="changed.emit({ field: 'description', value: $event })"
        ></textarea>
      </label>
      <label class="de__field">
        <span class="de__label">Nota destacada</span>
        <input
          class="de__control"
          maxlength="40"
          placeholder="Una nota breve para destacar"
          [disabled]="readOnly()"
          [ngModel]="state().highlight_note"
          (ngModelChange)="changed.emit({ field: 'highlight_note', value: $event })"
        />
        <span class="de__quantity-hint">Una línea, máximo 40 caracteres.</span>
      </label>
      <mw-chip-input
        label="Etiquetas"
        prefix="#"
        placeholder="Escribe y pulsa Intro"
        [disabled]="readOnly()"
        [ngModel]="state().tags"
        (ngModelChange)="changed.emit({ field: 'tags', value: $event })"
      />
      <mw-chip-input
        label="Alias"
        placeholder="Otros nombres para encontrarlo"
        [disabled]="readOnly()"
        [ngModel]="state().aliases"
        (ngModelChange)="changed.emit({ field: 'aliases', value: $event })"
      />

      @if (medicationTarget()) {
        <section class="de__medication-boxes" aria-label="Cajas físicas">
          <div class="de__boxes-heading">
            <span class="de__label">Cajas físicas ({{ state().medicationBoxes.length }})</span>
            <button type="button" mwButton="secondary" size="sm" [disabled]="readOnly()" (click)="addMedicationBox()">
              <mat-icon aria-hidden="true">add</mat-icon>Añadir caja
            </button>
          </div>
          @for (box of state().medicationBoxes; track box.id || $index; let index = $index) {
            <fieldset class="de__box-row" [attr.aria-label]="'Caja física ' + (index + 1)">
              <legend>Caja {{ index + 1 }}</legend>
              <mw-expiry-input [ngModel]="expiryValue(box)" [ngModelOptions]="{standalone: true}"
                [disabled]="readOnly()" (ngModelChange)="setMedicationBoxExpiry(index, $event)" />
              <div class="de__field">
                <span class="de__label">Contenido</span>
                <mw-content-level-toggle [ngModel]="box.content_level" [ngModelOptions]="{standalone: true}"
                  [disabled]="readOnly()" (ngModelChange)="setMedicationBoxContent(index, $event)" />
              </div>
              <button
                type="button"
                mwButton="ghost"
                size="sm"
                class="de__remove-box"
                [disabled]="readOnly()"
                [attr.aria-label]="'Quitar caja ' + (index + 1)"
                (click)="removeMedicationBox(index)"
              >
                <mat-icon aria-hidden="true">delete</mat-icon>Quitar
              </button>
            </fieldset>
          } @empty {
            <p class="de__quantity-hint">Añade al menos una caja física para continuar.</p>
          }
          @if (!draft().is_complete) {
            <p class="de__quantity-hint">Completa mes, año y contenido de cada caja.</p>
          }
          @if (draft().status === 'committed' && draft().created_item_id) {
            <a class="de__item-link" [routerLink]="['/app/items', draft().created_item_id, 'view']">Ver artículo guardado</a>
          }
        </section>
      } @else {
        <div class="de__quantity">
          <span class="de__label">{{ draft().status === 'committed' ? 'Stock' : 'Unidades' }}</span>
          <mw-direct-quantity
            [label]="draft().status === 'committed' ? 'Stock' : 'Unidades'"
            [itemName]="title()"
            [value]="draft().quantity"
            [min]="1"
            [max]="9999"
            [disabled]="committing() || reprocessing() || !quantityEditable()"
            (confirmed)="quantity.emit($event)"
          />
          <span class="de__quantity-hint">{{ draft().status === 'committed' ? 'Edita el stock del artículo guardado.' : 'Cantidad que se guardará.' }}</span>
        </div>
      }

      <div class="de__actions">
        @if (markable()) {
          <button type="button" mwButton="primary" [disabled]="readOnly()" (click)="markReady.emit()">
            <mat-icon aria-hidden="true">check_circle</mat-icon>Marcar como listo
          </button>
        }
        <button type="button" mwButton="secondary" [disabled]="readOnly()" (click)="save.emit()">
          <mat-icon aria-hidden="true">save</mat-icon>Guardar cambios
        </button>
        <button type="button" mwButton="secondary" [disabled]="readOnly()" (click)="reprocess.emit('photo')">
          <mat-icon aria-hidden="true">photo_camera</mat-icon>Reprocesar IA por foto
        </button>
        <button type="button" mwButton="secondary" [disabled]="readOnly()" (click)="reprocess.emit('name')">
          <mat-icon aria-hidden="true">title</mat-icon>Reprocesar IA por título
        </button>
        <button type="button" mwButton="danger" [disabled]="readOnly()" (click)="remove.emit()">
          <mat-icon aria-hidden="true">delete</mat-icon>Eliminar del lote
        </button>
      </div>
    </section>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .de { display: grid; gap: var(--mw-space-3); min-width: 0; color: var(--mw-color-ink-2); font-family: var(--mw-font-family); }
      .de__head { display: flex; align-items: flex-start; gap: var(--mw-space-3); }
      .de__photo {
        flex: none; width: 96px; height: 96px; border-radius: var(--mw-radius-md); object-fit: cover; background: var(--mw-color-surface-muted);
      }
      .de__head-copy { display: grid; flex: 1; gap: var(--mw-space-1); justify-items: start; min-width: 0; }
      .de__confidence { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .de__close {
        display: grid; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target); border: 0; border-radius: var(--mw-radius-pill);
        background: transparent; color: var(--mw-color-muted); cursor: pointer;
      }
      .de__close:focus-visible { outline: 2px solid var(--mw-color-focus); }
      .de__error {
        margin: 0; padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint);
        color: var(--mw-color-danger); font-size: var(--mw-font-size-sm); overflow-wrap: anywhere;
      }
      .de__processing { margin: 0; padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); font-size: var(--mw-font-size-sm); }
      .de__warnings { margin: 0; color: var(--mw-color-warning); font-size: var(--mw-font-size-sm); }
      .de__field { display: grid; gap: var(--mw-space-1); }
      .de__label { color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .de__control {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: var(--mw-space-2) var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface);
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-md) / 1.4 var(--mw-font-family);
      }
      .de__control:focus { outline: none; border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .de__control:disabled { background: var(--mw-color-surface-muted); color: var(--mw-color-muted); }
      .de__textarea { resize: vertical; }
      .de__quantity { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2) var(--mw-space-3); }
      .de__quantity-hint { color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); }
      .de__item-link { width: fit-content; color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-medium); }
      .de__medication-boxes { display: grid; gap: var(--mw-space-2); }
      .de__boxes-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--mw-space-2); }
      .de__box-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto; align-items: end; gap: var(--mw-space-2); min-width: 0; margin: 0; padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); }
      .de__box-row legend { padding: 0 var(--mw-space-1); color: var(--mw-color-ink); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-semibold); }
      .de__remove-box { white-space: nowrap; }
      .de__remove-box .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .de__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .de__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      @media (max-width: 599.98px) {
        .de__photo { width: 72px; height: 72px; }
        .de__actions { display: grid; grid-template-columns: minmax(0, 1fr); }
        .de__actions .mw-btn { justify-content: center; white-space: normal; }
        .de__box-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .de__remove-box { justify-self: start; }
      }
    `,
  ],
})
export class DraftEditorComponent {
  private readonly expiryValues = new Map<string, ExpiryMonthYear>();
  readonly draft = input.required<IntakeDraft>();
  readonly state = input.required<DraftEditorState>();
  /** While the batch is being saved nothing can change. */
  readonly committing = input(false, { transform: booleanAttribute });
  /** Locks this draft from the start of the save/request until a refresh reports its outcome. */
  readonly reprocessing = input(false, { transform: booleanAttribute });
  readonly closable = input(true, { transform: booleanAttribute });
  readonly medicationTarget = input(false, { transform: booleanAttribute });
  readonly changed = output<{ field: DraftField; value: string | string[] }>();
  readonly save = output<void>();
  readonly reprocess = output<'photo' | 'name'>();
  readonly markReady = output<void>();
  readonly remove = output<void>();
  readonly quantity = output<1 | -1>();
  readonly medicationBoxesChanged = output<IntakeDraftMedicationBoxInput[]>();
  readonly closed = output<void>();

  readonly title = computed(() => draftTitle(this.draft()));
  readonly uiStatus = computed(() => uiStatusOf(this.draft()));
  readonly statusLabel = computed(() => UI_STATUS_LABEL[this.uiStatus()]);
  readonly tone = computed(() => STATUS_TONE[this.uiStatus()]);
  /** Read-only while saving, while processing and once saved. */
  readonly readOnly = computed(() => this.committing() || this.reprocessing() || this.draft().status === 'processing' || this.draft().status === 'committed');
  readonly markable = computed(() => canMarkReady(this.draft()));
  readonly quantityEditable = computed(() => canAdjustQuantity(this.draft()));
  readonly confidenceLabel = computed(() => {
    const draft = this.draft();
    if (draft.status === 'uploaded' || draft.status === 'processing') return 'Analizando la foto…';
    if (draft.status === 'error' || draft.status === 'rejected') return 'La IA no pudo identificarlo.';
    if (draft.confidence > 0) return `Confianza IA ${Math.round(draft.confidence * 100)} %`;
    return draft.llm_used ? 'Identificado por la IA' : 'Completado a mano';
  });

  addMedicationBox(): void {
    if (this.readOnly()) return;
    this.medicationBoxesChanged.emit([
      ...this.state().medicationBoxes,
      { expiry_month: null, expiry_year: null, content_level: null },
    ]);
  }

  removeMedicationBox(index: number): void {
    if (this.readOnly()) return;
    this.medicationBoxesChanged.emit(this.state().medicationBoxes.filter((_, position) => position !== index));
  }

  expiryValue(box: IntakeDraftMedicationBoxInput): ExpiryMonthYear | null {
    if (!box.expiry_month || !box.expiry_year) return null;
    const key = `${box.id}:${box.expiry_month}:${box.expiry_year}`;
    if (!this.expiryValues.has(key)) this.expiryValues.set(key, { month: box.expiry_month, year: box.expiry_year });
    return this.expiryValues.get(key)!;
  }

  setMedicationBoxExpiry(index: number, value: ExpiryMonthYear | null): void {
    this.updateMedicationBox(index, { expiry_month: value?.month ?? null, expiry_year: value?.year ?? null });
  }

  setMedicationBoxContent(index: number, rawValue: string): void {
    const value = rawValue === 'mucho' || rawValue === 'poco' ? rawValue : null;
    this.updateMedicationBox(index, { content_level: value });
  }

  private updateMedicationBox(
    index: number,
    patch: Partial<IntakeDraftMedicationBoxInput>
  ): void {
    if (this.readOnly()) return;
    this.medicationBoxesChanged.emit(
      this.state().medicationBoxes.map((box, position) =>
        position === index ? { ...box, ...patch } : box
      )
    );
  }
}
