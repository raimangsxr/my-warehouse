import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { IntakeDraft } from '../services/intake.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwChipInputComponent } from '../ui/chip-input.component';
import { MwQuantityStepperComponent } from '../ui/quantity-stepper.component';
import { MwStatusBadgeComponent, MwTone } from '../ui/status-badge.component';
import { DraftUiStatus, UI_STATUS_LABEL, canAdjustQuantity, canMarkReady, draftTitle, uiStatusOf } from './batch-model';

export type DraftField = 'name' | 'description' | 'tags' | 'aliases';

/** Local edits of a draft; fields marked dirty survive the 5 s refresh. */
export interface DraftEditorState {
  name: string;
  description: string;
  tags: string[];
  aliases: string[];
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
  return [...((field === 'tags' ? draft.tags : draft.aliases) || [])];
}

function same(a: string | string[], b: string | string[]): boolean {
  return Array.isArray(a) && Array.isArray(b) ? a.join('\u0000') === b.join('\u0000') : a === b;
}

export function editorStateFor(draft: IntakeDraft): DraftEditorState {
  return {
    name: draft.name || '',
    description: draft.description || '',
    tags: [...(draft.tags || [])],
    aliases: [...(draft.aliases || [])],
    dirty: { name: false, description: false, tags: false, aliases: false },
  };
}

/** Takes the server values, except for fields the person changed and has not saved. */
export function mergeEditorState(draft: IntakeDraft, existing?: DraftEditorState): DraftEditorState {
  const server = editorStateFor(draft);
  if (!existing) return server;
  const merged = editorStateFor(draft);
  for (const field of ['name', 'description', 'tags', 'aliases'] as DraftField[]) {
    const keep = existing.dirty[field] && !same(existing[field], server[field]);
    (merged as unknown as Record<DraftField, string | string[]>)[field] = keep ? existing[field] : server[field];
    merged.dirty[field] = keep;
  }
  return merged;
}

/** Applies one edit and recomputes whether that field differs from the server. */
export function editField(state: DraftEditorState, draft: IntakeDraft, field: DraftField, value: string | string[]): DraftEditorState {
  return { ...state, [field]: value, dirty: { ...state.dirty, [field]: !same(value, serverValue(draft, field)) } };
}

/**
 * Editor of one batch draft: photo, status, confidence, quantity, name, description, tags and
 * aliases, warnings and error, and every draft action. Shown as an aside on desktop and inside a
 * bottom sheet on phones; the batch review owns the data and performs the actions.
 */
@Component({
  selector: 'app-draft-editor',
  standalone: true,
  imports: [FormsModule, MatIconModule, PrivateMediaDirective, MwButtonDirective, MwChipInputComponent, MwQuantityStepperComponent, MwStatusBadgeComponent],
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

      <div class="de__quantity">
        <span class="de__label">{{ draft().status === 'committed' ? 'Stock' : 'Unidades' }}</span>
        <mw-quantity-stepper
          [label]="draft().status === 'committed' ? 'Stock' : 'Unidades'"
          [itemName]="title()"
          [value]="draft().quantity"
          [min]="1"
          [max]="9999"
          [disabled]="committing() || !quantityEditable()"
          (changed)="quantity.emit($event)"
        />
        <span class="de__quantity-hint">{{ draft().status === 'committed' ? 'Edita el stock del artículo guardado.' : 'Cantidad que se guardará.' }}</span>
      </div>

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
      .de__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .de__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      @media (max-width: 599.98px) {
        .de__photo { width: 72px; height: 72px; }
        .de__actions { display: grid; grid-template-columns: minmax(0, 1fr); }
        .de__actions .mw-btn { justify-content: center; white-space: normal; }
      }
    `,
  ],
})
export class DraftEditorComponent {
  readonly draft = input.required<IntakeDraft>();
  readonly state = input.required<DraftEditorState>();
  /** While the batch is being saved nothing can change. */
  readonly committing = input(false, { transform: booleanAttribute });
  readonly closable = input(true, { transform: booleanAttribute });

  readonly changed = output<{ field: DraftField; value: string | string[] }>();
  readonly save = output<void>();
  readonly reprocess = output<'photo' | 'name'>();
  readonly markReady = output<void>();
  readonly remove = output<void>();
  readonly quantity = output<1 | -1>();
  readonly closed = output<void>();

  readonly title = computed(() => draftTitle(this.draft()));
  readonly uiStatus = computed(() => uiStatusOf(this.draft()));
  readonly statusLabel = computed(() => UI_STATUS_LABEL[this.uiStatus()]);
  readonly tone = computed(() => STATUS_TONE[this.uiStatus()]);
  /** Read-only while saving, while processing and once saved. */
  readonly readOnly = computed(() => this.committing() || this.draft().status === 'processing' || this.draft().status === 'committed');
  readonly markable = computed(() => canMarkReady(this.draft()));
  readonly quantityEditable = computed(() => canAdjustQuantity(this.draft()));
  readonly confidenceLabel = computed(() => {
    const draft = this.draft();
    if (draft.status === 'uploaded' || draft.status === 'processing') return 'Analizando la foto…';
    if (draft.status === 'error' || draft.status === 'rejected') return 'La IA no pudo identificarlo.';
    if (draft.confidence > 0) return `Confianza IA ${Math.round(draft.confidence * 100)} %`;
    return draft.llm_used ? 'Identificado por la IA' : 'Completado a mano';
  });
}
