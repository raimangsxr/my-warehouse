import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';
import { finalize, switchMap } from 'rxjs/operators';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { IntakeBatch, IntakeBatchUploadResponse, IntakeDraft, IntakeDraftMedicationBoxInput, IntakeService } from '../services/intake.service';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwBottomSheetComponent } from '../ui/bottom-sheet.component';
import { MwButtonDirective } from '../ui/button.directive';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { MwDirectQuantityComponent } from '../ui/direct-quantity.component';
import { relativeTime } from '../ui/relative-time.pipe';
import { MwStatusBadgeComponent } from '../ui/status-badge.component';
import { BatchCaptureComponent } from './batch-capture.component';
import {
  AUTO_OPEN_PRIORITY,
  DraftFilter,
  FILTERS,
  UI_STATUS_LABEL,
  aiIssueOf,
  aiNotice,
  canAdjustQuantity,
  countByStatus,
  draftTitle,
  plural,
  saveHint,
  saveLabel,
  saveSummary,
  uiStatusOf,
} from './batch-model';
import { DraftEditorComponent, DraftEditorState, DraftField, STATUS_TONE, editField, editMedicationBoxes, mergeEditorState } from './draft-editor.component';

export const AUTO_REFRESH_INTERVAL_MS = 5000;
/** Below this width the editor opens in a bottom sheet instead of an aside. */
const SHEET_QUERY = '(max-width: 1023.98px)';

type Step = 'capture' | 'review' | 'save';

/**
 * Batch review (`/app/batches/:batchId`): Capturar › Revisar › Guardar. One AI notice for the
 * photos the AI could not identify, status chips over a draft grid, an editor for the selected
 * draft and a save bar that says beforehand whether saving is complete, partial or not possible.
 * Refreshes every 5 s while the tab is visible.
 */
@Component({
  selector: 'app-batch-review',
  standalone: true,
  imports: [
    RouterLink,
    MatIconModule,
    PrivateMediaDirective,
    MwBottomSheetComponent,
    MwButtonDirective,
    MwEmptyStateComponent,
    MwDirectQuantityComponent,
    MwStatusBadgeComponent,
    BatchCaptureComponent,
    DraftEditorComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (batch(); as batch) {
      <div class="br">
        <header class="br__header">
          <a class="br__back" routerLink="/app/batches" aria-label="Volver a lotes"><mat-icon aria-hidden="true">arrow_back</mat-icon></a>
          <div class="br__heading">
            <h1 class="br__title">{{ title() }}</h1>
            <p class="br__subtitle">
              @if (batch.target_box_name) {
                <span>Destino: <a class="br__box" [routerLink]="['/app/boxes', batch.target_box_id]">{{ batch.target_box_name }}</a></span>
                <span aria-hidden="true"> · </span>
              }
              <span>creado {{ created() }}</span>
              <span aria-hidden="true"> · </span>
              <span>{{ draftsLabel() }}</span>
            </p>
          </div>
          <ol class="br__steps" aria-label="Pasos del lote">
            <li [class.br__step--done]="step() !== 'capture'" [attr.aria-current]="step() === 'capture' ? 'step' : null">
              @if (step() !== 'capture') {<span aria-hidden="true">✓ </span>}1 · Capturar
            </li>
            <li [class.br__step--done]="step() === 'save'" [attr.aria-current]="step() === 'review' ? 'step' : null">2 · Revisar</li>
            <li [attr.aria-current]="step() === 'save' ? 'step' : null">3 · Guardar</li>
          </ol>
          <div class="br__actions" role="group" aria-label="Acciones del lote">
            <button type="button" mwButton="secondary" [disabled]="isProcessing() || errorCount() === 0" (click)="reprocessErrors()">
              <mat-icon aria-hidden="true">auto_awesome</mat-icon>Reprocesar errores
            </button>
            <button type="button" mwButton="ghost" class="br__danger" [disabled]="isProcessing() || committing()" (click)="deleteBatch()">
              <mat-icon aria-hidden="true">delete</mat-icon>Eliminar lote
            </button>
          </div>
        </header>

        <div class="br__progress" [class.br__progress--on]="isProcessing() || uploading()" role="progressbar" aria-label="Procesando el lote" [attr.aria-hidden]="isProcessing() || uploading() ? null : 'true'"></div>

        <app-batch-capture [warehouseId]="warehouseId" [batchId]="batch.id" [disabled]="committing()" (uploaded)="onUploaded($event)" />

        @if (notice(); as notice) {
          <div class="br__notice" role="status">
            <mat-icon aria-hidden="true">{{ notice.unconfigured ? 'key_off' : 'report' }}</mat-icon>
            <p class="br__notice-copy">
              @if (notice.unconfigured) {
                <strong>La IA no está configurada.</strong>
                {{ photosLabel(notice.affected) }} no se {{ notice.affected === 1 ? 'pudo' : 'pudieron' }} identificar: {{ notice.affected === 1 ? 'complétala' : 'complétalas' }} a mano o configura la clave y reprocesa.
              } @else {
                <strong>La IA no pudo identificar {{ photosLabel(notice.affected) }}.</strong>
                {{ notice.affected === 1 ? 'Complétala' : 'Complétalas' }} a mano o vuelve a intentarlo.
              }
            </p>
            <div class="br__notice-actions">
              @if (isAdministrator()) {
                <a mwButton="ghost" size="sm" routerLink="/app/settings" fragment="ia">Configurar IA</a>
              }
              <button type="button" mwButton="secondary" size="sm" [disabled]="isProcessing()" (click)="reprocessErrors()">Reprocesar {{ photosLabel(notice.retryable) }}</button>
            </div>
          </div>
        }

        @if (errorMessage()) {
          <p class="br__error" role="alert">{{ errorMessage() }}</p>
        }

        <div class="br__layout" [class.br__layout--aside]="!sheetMode() && !!selectedDraft()">
          <section class="br__drafts" aria-label="Borradores">
            @if (drafts().length) {
              <div class="br__filters" role="group" aria-label="Filtrar por estado">
                @for (option of filters; track option.id) {
                  <button type="button" class="br__chip" [attr.aria-pressed]="filter() === option.id" (click)="filter.set(option.id)">
                    {{ option.label }} <span class="br__chip-count">{{ counts()[option.id] }}</span>
                  </button>
                }
              </div>
              @if (visibleDrafts().length) {
                <ul class="br__grid">
                  @for (draft of visibleDrafts(); track draft.id) {
                    <li class="br__card" [class.br__card--on]="draft.id === selectedId()">
                      <button type="button" class="br__card-open" [attr.aria-pressed]="draft.id === selectedId()" [attr.aria-label]="cardLabel(draft)" (click)="select(draft.id)">
                        <img class="br__card-photo" [privateMedia]="draft.photo_url" alt="" loading="lazy" />
                        <span class="br__card-copy">
                          <mw-status-badge [tone]="tone(draft)">{{ statusLabel(draft) }}</mw-status-badge>
                          <span class="br__card-title" [class.br__card-title--empty]="!draft.name">{{ draftTitle(draft) }}</span>
                          <span class="br__card-sub">{{ cardSub(draft) }}</span>
                          @if (reprocessingDraftIds().has(draft.id) && draft.status !== 'processing') {
                            <span class="br__card-progress" role="status">Reprocesando…</span>
                          }
                          @if (draft.status === 'error' && draft.error_message && !hasGroupedAiError(draft)) {
                            <span class="br__card-error">{{ draft.error_message }}</span>
                          }
                        </span>
                      </button>
                      @if (canAdjust(draft)) {
                        <div class="br__card-stepper">
                          <mw-direct-quantity
                            [label]="draft.status === 'committed' ? 'Stock' : 'Unidades'"
                            [itemName]="draftTitle(draft)"
                            [value]="draft.quantity"
                            [min]="1"
                            [max]="9999"
                            [disabled]="committing() || reprocessingDraftIds().has(draft.id) || !canAdjust(draft)"
                            (confirmed)="setDraftQuantity(draft, $event)"
                          />
                        </div>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="br__none">No hay borradores con este estado.</p>
              }
            } @else {
              <mw-empty-state icon="add_a_photo" title="Todavía no hay artículos en este lote." description="Haz fotos de los artículos o súbelas desde la galería; la IA los identificará." />
            }
          </section>

          @if (!sheetMode()) {
            @if (selectedDraft(); as draft) {
              <aside class="br__aside">
                <app-draft-editor
                  [draft]="draft"
                  [state]="editorOf(draft)"
                  [committing]="committing() || isMedicationSaving(draft.id)"
                  [reprocessing]="reprocessingDraftIds().has(draft.id)"
                  [medicationTarget]="batch.target_box_kind === 'medication'"
                  (changed)="onFieldChange(draft, $event.field, $event.value)"
                  (medicationBoxesChanged)="onMedicationBoxesChange(draft, $event)"
                  (save)="saveDraft(draft)"
                  (reprocess)="reprocessDraft(draft, $event)"
                  (markReady)="markReady(draft)"
                  (remove)="deleteDraft(draft)"
                  (quantity)="setDraftQuantity(draft, $event)"
                  (closed)="closeEditor()"
                />
              </aside>
            }
          }
        </div>

        @if (sheetMode()) {
          <mw-bottom-sheet label="Editar borrador" [open]="sheetOpen() && !!selectedDraft()" (closed)="closeEditor()">
            @if (selectedDraft(); as draft) {
              <app-draft-editor
                [closable]="false"
                [draft]="draft"
                [state]="editorOf(draft)"
                [committing]="committing() || isMedicationSaving(draft.id)"
                [reprocessing]="reprocessingDraftIds().has(draft.id)"
                [medicationTarget]="batch.target_box_kind === 'medication'"
                (changed)="onFieldChange(draft, $event.field, $event.value)"
                (medicationBoxesChanged)="onMedicationBoxesChange(draft, $event)"
                (save)="saveDraft(draft)"
                (reprocess)="reprocessDraft(draft, $event)"
                (markReady)="markReady(draft)"
                (remove)="deleteDraft(draft)"
                (quantity)="setDraftQuantity(draft, $event)"
                (closed)="closeEditor()"
              />
            }
          </mw-bottom-sheet>
        }

        @if (drafts().length) {
          <footer class="br__savebar" [attr.data-mode]="save().mode" aria-label="Guardar el lote">
            <div class="br__save-copy">
              <p class="br__save-count">{{ save().ready }} de {{ save().pending }} listos</p>
              <p class="br__save-hint">{{ hint() }}</p>
              <div class="br__meter" aria-hidden="true"><span [style.width.%]="readyPercent()"></span></div>
            </div>
            <button
              type="button"
              class="br__save"
              [class.br__save--complete]="save().mode === 'complete'"
              [class.br__save--partial]="save().mode === 'partial'"
              [disabled]="save().mode === 'none' || committing() || isProcessing() || medicationSyncPending()"
              [attr.aria-busy]="committing() ? 'true' : null"
              (click)="commit()"
            >
              <mat-icon aria-hidden="true">{{ save().mode === 'partial' ? 'rule' : 'inventory' }}</mat-icon>
              {{ committing() ? 'Guardando…' : label() }}
            </button>
          </footer>
        }
      </div>
    } @else if (loadFailed()) {
      <div class="br">
        <mw-empty-state icon="cloud_off" title="No se pudo cargar el lote" description="Comprueba la conexión y vuelve a intentarlo.">
          <button type="button" mwButton="primary" (click)="reload()">Reintentar</button>
          <a mwButton="ghost" routerLink="/app/batches">Volver a lotes</a>
        </mw-empty-state>
      </div>
    }
  `,
  styles: [
    `
      :host { display: block; }
      .br {
        box-sizing: border-box; display: grid; gap: var(--mw-space-4); max-width: 1440px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .br__header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--mw-space-3) var(--mw-space-4); }
      .br__back {
        display: grid; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target); border-radius: var(--mw-radius-pill);
        color: var(--mw-color-ink-2); text-decoration: none;
      }
      .br__back:hover { background: var(--mw-color-surface-hover); }
      .br__back:focus-visible { outline: 2px solid var(--mw-color-focus); }
      .br__heading { min-width: 0; }
      .br__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); overflow-wrap: anywhere; }
      .br__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .br__box { color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-medium); text-decoration: none; }
      .br__box:hover { text-decoration: underline; }
      .br__steps { display: flex; gap: var(--mw-space-1); margin: 0; padding: 0; list-style: none; }
      .br__steps li {
        padding: var(--mw-space-1) var(--mw-space-3); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted);
        color: var(--mw-color-subtle); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); white-space: nowrap;
      }
      .br__steps .br__step--done { background: var(--mw-color-success-tint); color: var(--mw-color-success); }
      .br__steps [aria-current='step'] { background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
      .br__actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .br__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .br__danger { color: var(--mw-color-danger); }
      .br__progress { height: 3px; border-radius: var(--mw-radius-pill); background: transparent; overflow: hidden; }
      .br__progress--on { background: linear-gradient(90deg, var(--mw-color-accent-tint), var(--mw-color-accent), var(--mw-color-accent-tint)); background-size: 200% 100%; animation: br-progress 1.2s linear infinite; }
      @keyframes br-progress { to { background-position: -200% 0; } }
      @media (prefers-reduced-motion: reduce) { .br__progress--on { animation: none; background: var(--mw-color-accent); } }

      .br__notice {
        display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2) var(--mw-space-3); padding: var(--mw-space-3) var(--mw-space-4);
        border: 1px solid var(--mw-color-warning-fill); border-radius: var(--mw-radius-lg); background: var(--mw-color-warning-tint); color: var(--mw-color-warning);
      }
      .br__notice-copy { flex: 1 1 280px; margin: 0; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); }
      .br__notice-copy strong { color: var(--mw-color-ink); }
      .br__notice-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .br__error { margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }

      .br__layout { display: grid; gap: var(--mw-space-4); align-items: start; min-width: 0; }
      .br__layout--aside { grid-template-columns: minmax(0, 1fr) minmax(320px, 400px); }
      .br__drafts { display: grid; gap: var(--mw-space-3); min-width: 0; }
      .br__filters { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .br__chip {
        display: inline-flex; align-items: center; gap: var(--mw-space-1); min-height: 36px; padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface);
        color: var(--mw-color-ink-2); font: var(--mw-font-weight-medium) var(--mw-font-size-sm) / 1 var(--mw-font-family); cursor: pointer;
      }
      .br__chip[aria-pressed='true'] { border-color: var(--mw-color-ink); background: var(--mw-color-ink); color: var(--mw-color-surface); }
      .br__chip:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .br__chip-count { font-variant-numeric: tabular-nums; opacity: 0.85; }
      .br__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--mw-space-3); margin: 0; padding: 0; list-style: none; }
      .br__card {
        display: grid; overflow: hidden; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
        box-shadow: var(--mw-shadow-sm);
      }
      .br__card:has(.mq--sheet-open) { position: relative; z-index: 1302; overflow: visible; }
      .br__card--on { border-color: var(--mw-color-accent); box-shadow: 0 0 0 2px var(--mw-color-accent-soft); }
      .br__card-open {
        display: grid; gap: 0; padding: 0; border: 0; background: transparent; color: inherit; text-align: left; font: inherit; cursor: pointer;
      }
      .br__card-open:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: -2px; }
      .br__card-photo { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: var(--mw-color-surface-muted); }
      .br__card-copy { display: grid; gap: var(--mw-space-1); justify-items: start; padding: var(--mw-space-2) var(--mw-space-3) var(--mw-space-3); min-width: 0; }
      .br__card-title { max-width: 100%; overflow: hidden; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); text-overflow: ellipsis; white-space: nowrap; }
      .br__card-title--empty { color: var(--mw-color-subtle); font-style: italic; }
      .br__card-sub { max-width: 100%; overflow: hidden; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); text-overflow: ellipsis; white-space: nowrap; }
      .br__card-progress { color: var(--mw-color-accent-strong); font-size: var(--mw-font-size-xs); }
      .br__card-error { max-width: 100%; color: var(--mw-color-danger); font-size: var(--mw-font-size-xs); overflow-wrap: anywhere; }
      .br__card-stepper { padding: 0 var(--mw-space-3) var(--mw-space-3); }
      .br__none { margin: 0; color: var(--mw-color-muted); }
      .br__aside {
        position: sticky; top: calc(var(--mw-topbar-height, 56px) + var(--mw-space-4)); padding: var(--mw-space-4);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
        max-height: calc(100dvh - var(--mw-topbar-height, 56px) - 140px); overflow-y: auto;
      }

      .br__savebar {
        position: sticky; bottom: var(--mw-space-3); z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-3);
        padding: var(--mw-space-3) var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg);
        background: var(--mw-color-surface); box-shadow: var(--mw-shadow-md);
      }
      .br__save-copy { display: grid; flex: 1 1 220px; gap: 2px; min-width: 0; }
      .br__save-count { margin: 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
      .br__save-hint { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .br__meter { height: 6px; margin-top: var(--mw-space-1); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); overflow: hidden; }
      .br__meter span { display: block; height: 100%; background: var(--mw-color-success-fill); }
      .br__save {
        display: inline-flex; align-items: center; justify-content: center; gap: var(--mw-space-2); min-height: var(--mw-touch-target);
        padding: 0 var(--mw-space-5); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md);
        background: var(--mw-color-surface-muted); color: var(--mw-color-muted);
        font: var(--mw-font-weight-semibold) var(--mw-font-size-md) / 1.2 var(--mw-font-family); cursor: pointer; text-align: center;
      }
      .br__save:disabled { cursor: not-allowed; }
      .br__save--complete { border-color: var(--mw-color-success-fill); background: var(--mw-color-success-fill); color: var(--mw-color-on-success-fill); }
      .br__save--partial { border-color: var(--mw-color-warning-fill); background: var(--mw-color-warning-fill); color: var(--mw-color-on-warning-fill); }
      .br__save--complete:disabled, .br__save--partial:disabled { opacity: 0.7; }
      .br__save:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .br__save .mat-icon { width: 20px; height: 20px; font-size: 20px; }

      @media (max-width: 1023.98px) {
        .br__header { grid-template-columns: auto minmax(0, 1fr); }
        .br__steps { grid-column: 1 / -1; }
      }
      @media (max-width: 599.98px) {
        .br { gap: var(--mw-space-3); padding: var(--mw-space-3) var(--mw-space-4) var(--mw-space-8); }
        .br__title { font-size: var(--mw-font-size-xl); }
        .br__steps { overflow: hidden; }
        .br__steps li { flex: 1; padding: var(--mw-space-1) var(--mw-space-2); font-size: var(--mw-font-size-xs); text-align: center; white-space: normal; }
        .br__actions { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
        .br__actions > :first-child { grid-column: 1 / -1; }
        .br__actions .mw-btn { justify-content: center; min-width: 0; white-space: normal; }
        .br__filters { flex-wrap: nowrap; overflow-x: auto; margin: 0 calc(var(--mw-space-4) * -1); padding: 0 var(--mw-space-4) var(--mw-space-1); scrollbar-width: none; }
        .br__chip { flex: none; }
        .br__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--mw-space-2); }
        .br__savebar { bottom: calc(var(--mw-tabbar-height, 64px) + var(--mw-space-2)); padding: var(--mw-space-3); }
        .br__save { flex: 1 1 100%; padding: 0 var(--mw-space-3); }
      }
    `,
  ],
})
export class BatchReviewComponent implements OnInit, OnDestroy {
  private readonly intakeService = inject(IntakeService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  readonly capture = viewChild(BatchCaptureComponent);
  readonly warehouseId = this.warehouseService.getSelectedWarehouseId() ?? '';
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;
  readonly filters = FILTERS;
  readonly draftTitle = draftTitle;

  readonly batch = signal<IntakeBatch | null>(null);
  readonly drafts = signal<IntakeDraft[]>([]);
  readonly editors = signal<ReadonlyMap<string, DraftEditorState>>(new Map());
  readonly selectedId = signal<string | null>(null);
  readonly filter = signal<DraftFilter>('all');
  readonly committing = signal(false);
  readonly reprocessingDraftIds = signal<ReadonlySet<string>>(new Set());
  private readonly acceptedReprocessingDraftIds = signal<ReadonlySet<string>>(new Set());
  readonly errorMessage = signal('');
  private readonly medicationSaveErrorIds = signal<ReadonlySet<string>>(new Set());
  readonly loadFailed = signal(false);
  readonly sheetMode = signal(false);
  readonly sheetOpen = signal(false);
  private closedManually = false;

  readonly counts = computed(() => countByStatus(this.drafts()));
  readonly save = computed(() => saveSummary(this.drafts()));
  readonly medicationSavingIds = signal<ReadonlySet<string>>(new Set());
  readonly medicationSyncError = computed(() => this.medicationSaveErrorIds().size > 0);
  readonly medicationSyncPending = computed(() => {
    if (this.batch()?.target_box_kind !== 'medication') return false;
    return this.medicationSavingIds().size > 0 || this.drafts().some((draft) => this.editors().get(draft.id)?.dirtyMedicationBoxes);
  });
  readonly label = computed(() => saveLabel(this.save(), this.batch()?.target_box_name ?? null));
  readonly hint = computed(() => {
    if (this.medicationSyncPending()) {
      return this.medicationSyncError()
        ? 'No se pudieron guardar las cajas. Pulsa «Guardar cambios» para reintentar.'
        : 'Guardando caducidades y contenido…';
    }
    return saveHint(this.save());
  });
  readonly readyPercent = computed(() => {
    const { ready, pending } = this.save();
    return pending ? Math.round((ready / pending) * 100) : 0;
  });
  readonly notice = computed(() => aiNotice(this.drafts()));
  /** Drafts «Reprocesar errores» would retry (rejected ones are not retried). */
  readonly errorCount = computed(() => this.drafts().filter((draft) => draft.status === 'error').length);
  readonly isProcessing = computed(() => this.reprocessingDraftIds().size > 0 || this.batch()?.status === 'processing' || this.drafts().some((draft) => draft.status === 'processing'));
  readonly uploading = computed(() => this.capture()?.busy() ?? false);
  readonly visibleDrafts = computed(() => {
    const filter = this.filter();
    return filter === 'all' ? this.drafts() : this.drafts().filter((draft) => uiStatusOf(draft) === filter);
  });
  readonly selectedDraft = computed(() => this.drafts().find((draft) => draft.id === this.selectedId()) ?? null);
  readonly title = computed(() => this.batch()?.name?.trim() || 'Lote sin nombre');
  readonly created = computed(() => relativeTime(this.batch()?.created_at));
  readonly draftsLabel = computed(() => plural(this.drafts().length, 'borrador', 'borradores'));
  readonly step = computed<Step>(() => {
    const drafts = this.drafts();
    if (drafts.length === 0) return 'capture';
    return this.save().pending === 0 ? 'save' : 'review';
  });

  hasGroupedAiError(draft: IntakeDraft): boolean {
    return aiIssueOf(draft) !== null;
  }

  /** Batch whose idle `uploaded` drafts were already sent to `start`, until new photos arrive. */
  private autoStarted: string | null = null;
  private autoStarting = false;
  private destroyed = false;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private activeLoad?: Subscription;
  private loadInFlight = false;
  private pendingLoad: { batchId: string; silent: boolean } | null = null;
  private refreshBatchId: string | null = null;
  private readonly medicationSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly medicationSaveRequests = new Map<string, Subscription>();
  private readonly onVisibility = () => {
    if (this.document.visibilityState === 'visible' && this.refreshBatchId) {
      this.stopTimer();
      this.load(this.refreshBatchId, true);
    }
  };

  constructor() {
    inject(BreakpointObserver)
      .observe(SHEET_QUERY)
      .pipe(takeUntilDestroyed())
      .subscribe((result) => this.sheetMode.set(result.matches));
  }

  ngOnInit(): void {
    if (!this.warehouseId) {
      void this.router.navigateByUrl('/app');
      return;
    }
    this.document.addEventListener('visibilitychange', this.onVisibility);
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const batchId = params.get('batchId');
      if (!batchId) {
        this.stopRefresh();
        void this.router.navigate(['/app/batches']);
        return;
      }
      if (this.batch()?.id !== batchId) {
        this.clearMedicationSaves();
        this.stopRefresh();
        this.cancelLoad();
        this.closedManually = false;
        this.autoStarted = null;
        this.selectedId.set(null);
        this.reprocessingDraftIds.set(new Set());
        this.acceptedReprocessingDraftIds.set(new Set());
        this.batch.set(null);
        this.drafts.set([]);
        this.editors.set(new Map());
        this.capture()?.closeCamera();
        this.load(batchId);
      }
      this.startRefresh(batchId);
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.clearMedicationSaves();
    this.document.removeEventListener('visibilitychange', this.onVisibility);
    this.stopRefresh();
    this.cancelLoad();
  }

  photosLabel(count: number): string {
    return plural(count, 'foto', 'fotos');
  }

  statusLabel(draft: IntakeDraft): string {
    return this.reprocessingDraftIds().has(draft.id) ? UI_STATUS_LABEL.processing : UI_STATUS_LABEL[uiStatusOf(draft)];
  }

  tone(draft: IntakeDraft) {
    return this.reprocessingDraftIds().has(draft.id) ? STATUS_TONE.processing : STATUS_TONE[uiStatusOf(draft)];
  }

  canAdjust(draft: IntakeDraft): boolean {
    return this.batch()?.target_box_kind !== 'medication' && canAdjustQuantity(draft);
  }

  cardSub(draft: IntakeDraft): string {
    const status = uiStatusOf(draft);
    if (status === 'processing') return 'Analizando la foto…';
    if (status === 'unidentified') return draft.status === 'rejected' ? draft.error_message || 'Descartado' : 'Complétalo a mano o reprocesa';
    if (this.batch()?.target_box_kind === 'medication') {
      const count = plural(draft.medication_boxes?.length ?? draft.quantity, 'caja física', 'cajas físicas');
      return status === 'review' && draft.status === 'ready' ? `${count} · Completa caducidad y contenido` : count;
    }
    return plural(draft.quantity, 'unidad', 'unidades');
  }

  isMedicationSaving(draftId: string): boolean {
    return this.medicationSavingIds().has(draftId);
  }

  cardLabel(draft: IntakeDraft): string {
    return `${draftTitle(draft)}, ${this.statusLabel(draft)}`;
  }

  editorOf(draft: IntakeDraft): DraftEditorState {
    return this.editors().get(draft.id) ?? mergeEditorState(draft);
  }

  select(draftId: string): void {
    this.closedManually = false;
    this.selectedId.set(draftId);
    this.sheetOpen.set(true);
  }

  closeEditor(): void {
    this.sheetOpen.set(false);
    if (!this.sheetMode()) {
      this.selectedId.set(null);
      this.closedManually = true;
    }
  }

  onFieldChange(draft: IntakeDraft, field: DraftField, value: string | string[]): void {
    this.editors.update((current) => new Map(current).set(draft.id, editField(this.editorOf(draft), draft, field, value)));
  }

  onMedicationBoxesChange(draft: IntakeDraft, medicationBoxes: IntakeDraftMedicationBoxInput[]): void {
    if (this.batch()?.target_box_kind !== 'medication' || this.isReadOnly(draft)) return;
    this.editors.update((current) => new Map(current).set(
      draft.id,
      editMedicationBoxes(this.editorOf(draft), draft, medicationBoxes),
    ));
    this.setMedicationSaveError(draft.id, false);
    this.scheduleMedicationSave(draft.id);
  }

  onUploaded(response: IntakeBatchUploadResponse): void {
    this.autoStarted = null;
    const byId = new Map(this.drafts().map((draft) => [draft.id, draft] as const));
    for (const draft of response.drafts) byId.set(draft.id, draft);
    this.applyPayload(response.batch, [...byId.values()].sort((a, b) => a.position - b.position));
    this.startRefresh(response.batch.id);
  }

  setDraftQuantity(draft: IntakeDraft, target: number): void {
    if (!Number.isInteger(target) || target < 1 || target > 9999 || target === draft.quantity || this.committing() || this.reprocessingDraftIds().has(draft.id) || this.batch()?.target_box_kind === 'medication' || !canAdjustQuantity(draft)) return;
    this.intakeService.updateDraft(this.warehouseId, draft.id, { quantity: target }).subscribe({
      next: (updated) => this.replaceDraft(updated),
      error: () => this.setError(`No se pudo actualizar ${draft.status === 'committed' ? 'el stock' : 'la cantidad'} del artículo.`),
    });
  }

  saveDraft(draft: IntakeDraft): void {
    if (this.isReadOnly(draft)) return;
    this.clearMedicationSaveTimer(draft.id);
    if (this.isMedicationSaving(draft.id)) return;
    const medicationTarget = this.batch()?.target_box_kind === 'medication';
    const request = this.intakeService.updateDraft(this.warehouseId, draft.id, this.fieldsOf(draft)).pipe(finalize(() => {
      if (!medicationTarget) return;
      this.medicationSaveRequests.delete(draft.id);
      this.medicationSavingIds.update((ids) => {
        const next = new Set(ids);
        next.delete(draft.id);
        return next;
      });
    })).subscribe({
      next: (updated) => {
        this.replaceDraft(updated, true);
        this.setMedicationSaveError(draft.id, false);
        this.notificationService.success('Artículo actualizado.');
      },
      error: () => {
        if (this.batch()?.target_box_kind === 'medication') this.setMedicationSaveError(draft.id, true);
        this.setError('No se pudieron guardar los cambios del artículo.');
      },
    });
    if (medicationTarget) {
      this.medicationSaveRequests.set(draft.id, request);
      this.medicationSavingIds.update((ids) => new Set(ids).add(draft.id));
    }
  }

  /** Completes a draft in Revisar or Sin identificar by hand; it needs a name. */
  markReady(draft: IntakeDraft): void {
    if (this.isReadOnly(draft) || (draft.status !== 'review' && draft.status !== 'error')) return;
    this.clearMedicationSaveTimer(draft.id);
    const fields = this.fieldsOf(draft);
    if (!fields.name) {
      this.setError('El nombre es obligatorio para marcar el artículo como listo.');
      return;
    }
    this.intakeService.updateDraft(this.warehouseId, draft.id, { ...fields, status: 'ready' }).subscribe({
      next: (updated) => {
        this.replaceDraft(updated, true);
        this.setMedicationSaveError(draft.id, false);
        this.notificationService.success('Artículo marcado como listo.');
      },
      error: () => {
        if (this.batch()?.target_box_kind === 'medication') this.setMedicationSaveError(draft.id, true);
        this.setError('No se pudo marcar el artículo como listo.');
      },
    });
  }

  reprocessDraft(draft: IntakeDraft, mode: 'photo' | 'name'): void {
    if (this.isReadOnly(draft) || this.reprocessingDraftIds().has(draft.id)) return;
    this.closedManually = false;
    this.selectedId.set(draft.id);
    this.clearMedicationSaveTimer(draft.id);
    const fields = this.fieldsOf(draft);
    if (mode === 'name' && !fields.name) {
      this.setError('El artículo necesita un título para reprocesar por nombre.');
      return;
    }
    this.reprocessingDraftIds.update((ids) => new Set(ids).add(draft.id));
    this.acceptedReprocessingDraftIds.update((ids) => {
      const next = new Set(ids);
      next.delete(draft.id);
      return next;
    });
    this.intakeService
      .updateDraft(this.warehouseId, draft.id, fields)
      .pipe(switchMap(() => this.intakeService.reprocessDraft(this.warehouseId, draft.id, mode)))
      .subscribe({
        next: (response) => {
          this.notificationService.info(response.message);
          if (this.batch()?.id !== response.batch.id) {
            this.finishDraftReprocessing(draft.id);
            return;
          }
          this.acceptedReprocessingDraftIds.update((ids) => new Set(ids).add(draft.id));
          // Keep the editor state until the next batch refresh. The draft held here still has
          // pre-reprocess values, and dropping its state would recreate the editor from that stale copy.
          this.startRefresh(response.batch.id);
        },
        error: () => {
          this.finishDraftReprocessing(draft.id);
          if (this.batch()?.target_box_kind === 'medication') this.setMedicationSaveError(draft.id, true);
          this.setError('No se pudo iniciar el reprocesado del artículo.');
        },
      });
  }

  async deleteDraft(draft: IntakeDraft): Promise<void> {
    if (this.isReadOnly(draft)) return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Eliminar el artículo del lote?',
      message: 'El borrador se quitará del lote.',
      itemName: draftTitle(draft),
      confirmLabel: 'Eliminar',
    });
    if (!confirmed) return;
    this.clearMedicationSaveTimer(draft.id);
    this.intakeService.deleteDraft(this.warehouseId, draft.id).subscribe({
      next: () => {
        this.notificationService.success('Artículo eliminado del lote.');
        const batch = this.batch();
        if (batch) this.load(batch.id, true);
      },
      error: () => this.setError('No se pudo eliminar el artículo del lote.'),
    });
  }

  /** Saves the ready drafts, as before: `commitBatch({})` commits only `ready` ones. */
  commit(): void {
    const batch = this.batch();
    if (!batch || this.committing() || this.medicationSyncPending() || this.save().mode === 'none') return;
    this.committing.set(true);
    this.intakeService
      .commitBatch(this.warehouseId, batch.id, {})
      .pipe(finalize(() => this.committing.set(false)))
      .subscribe({
        next: (response) => {
          if (this.batch()?.id === response.batch.id) {
            this.batch.set(response.batch);
            this.load(response.batch.id, true);
          }
          const parts = [`Se guardaron ${plural(response.created, 'artículo', 'artículos')}${batch.target_box_name ? ` en ${batch.target_box_name}` : ''}.`];
          if (response.skipped) parts.push(`${response.skipped} omitido${response.skipped === 1 ? '' : 's'}.`);
          if (response.errors) parts.push(`${response.errors} con error.`);
          if (response.errors) this.notificationService.error(parts.join(' '));
          else this.notificationService.success(parts.join(' '));
        },
        error: () => this.setError('No se pudieron guardar los artículos procesados.'),
      });
  }

  reprocessErrors(): void {
    const batch = this.batch();
    if (!batch || this.isProcessing()) return;
    this.intakeService.startBatch(this.warehouseId, batch.id, true).subscribe({
      next: (response) => {
        this.notificationService.info(response.message);
        if (this.batch()?.id !== response.batch.id) return;
        if (response.batch.status === 'processing') {
          this.drafts.update((drafts) => drafts.map((draft) =>
            draft.status === 'error'
              ? { ...draft, status: 'processing', error_message: null, can_save: false }
              : draft,
          ));
        }
        this.batch.set(response.batch);
        this.startRefresh(response.batch.id);
      },
      error: () => this.setError('No se pudo iniciar el procesamiento del lote.'),
    });
  }

  async deleteBatch(): Promise<void> {
    const batch = this.batch();
    if (!batch || this.isProcessing()) return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Eliminar el lote?',
      message: 'Esta acción no se puede deshacer.',
      itemName: this.title(),
      confirmLabel: 'Eliminar lote',
    });
    if (!confirmed) return;
    this.intakeService.deleteBatch(this.warehouseId, batch.id).subscribe({
      next: () => {
        this.notificationService.success('Lote eliminado.');
        this.stopRefresh();
        void this.router.navigate(['/app/batches']);
      },
      error: () => this.setError('No se pudo eliminar el lote.'),
    });
  }

  reload(): void {
    const batchId = this.route.snapshot.paramMap.get('batchId');
    if (batchId) {
      this.loadFailed.set(false);
      this.load(batchId);
      this.startRefresh(batchId);
    }
  }

  private isReadOnly(draft: IntakeDraft): boolean {
    return this.committing() || this.reprocessingDraftIds().has(draft.id) || draft.status === 'processing' || draft.status === 'committed';
  }

  private fieldsOf(draft: IntakeDraft) {
    const editor = this.editorOf(draft);
    return {
      name: editor.name.trim() || null,
      description: editor.description.trim() || null,
      highlight_note: editor.highlight_note.trim() || null,
      tags: editor.tags.map((tag) => tag.trim().toLowerCase()).filter((tag, index, all) => !!tag && all.indexOf(tag) === index),
      aliases: editor.aliases.map((alias) => alias.trim().toLowerCase()).filter((alias, index, all) => !!alias && all.indexOf(alias) === index),
      ...(this.batch()?.target_box_kind === 'medication'
        ? { medication_boxes: editor.medicationBoxes.map((box) => ({ ...box })) }
        : {}),
    };
  }

  private persistMedicationBoxes(draftId: string): void {
    this.medicationSaveTimers.delete(draftId);
    if (this.isMedicationSaving(draftId)) return;
    const draft = this.drafts().find((candidate) => candidate.id === draftId);
    if (!draft || this.isReadOnly(draft) || this.batch()?.target_box_kind !== 'medication') return;
    const state = this.editorOf(draft);
    if (!state.dirtyMedicationBoxes) return;
    const request = this.intakeService
      .updateDraft(this.warehouseId, draftId, {
        medication_boxes: state.medicationBoxes.map((box) => ({ ...box })),
      })
      .pipe(finalize(() => {
        this.medicationSaveRequests.delete(draftId);
        this.medicationSavingIds.update((ids) => {
          const next = new Set(ids);
          next.delete(draftId);
          return next;
        });
      }))
      .subscribe({
        next: (updated) => {
          this.replaceDraft(updated);
          this.setMedicationSaveError(draftId, false);
          if (this.editorOf(updated).dirtyMedicationBoxes) this.scheduleMedicationSave(draftId, 0);
        },
        error: () => {
          this.setMedicationSaveError(draftId, true);
          this.setError('No se pudieron guardar las caducidades y el contenido de las cajas.');
        },
      });
    this.medicationSaveRequests.set(draftId, request);
    this.medicationSavingIds.update((ids) => new Set(ids).add(draftId));
  }

  private scheduleMedicationSave(draftId: string, delayMs = 300): void {
    this.clearMedicationSaveTimer(draftId);
    this.medicationSaveTimers.set(draftId, setTimeout(() => this.persistMedicationBoxes(draftId), delayMs));
  }

  private clearMedicationSaveTimer(draftId: string): void {
    const timer = this.medicationSaveTimers.get(draftId);
    if (timer) clearTimeout(timer);
    this.medicationSaveTimers.delete(draftId);
  }

  private clearMedicationSaves(): void {
    for (const timer of this.medicationSaveTimers.values()) clearTimeout(timer);
    this.medicationSaveTimers.clear();
    for (const request of this.medicationSaveRequests.values()) request.unsubscribe();
    this.medicationSaveRequests.clear();
    this.medicationSavingIds.set(new Set());
    this.medicationSaveErrorIds.set(new Set());
  }

  private setMedicationSaveError(draftId: string, failed: boolean): void {
    this.medicationSaveErrorIds.update((ids) => {
      const next = new Set(ids);
      if (failed) next.add(draftId);
      else next.delete(draftId);
      return next;
    });
  }

  private load(batchId: string, silent = false): void {
    if (this.destroyed) return;
    if (this.loadInFlight) {
      this.pendingLoad = { batchId, silent: this.pendingLoad ? this.pendingLoad.silent && silent : silent };
      return;
    }
    this.loadInFlight = true;
    this.activeLoad = this.intakeService
      .getBatch(this.warehouseId, batchId)
      .pipe(finalize(() => this.finishLoad()))
      .subscribe({
        next: (response) => {
          this.loadFailed.set(false);
          this.applyPayload(response.batch, response.drafts);
        },
        error: () => {
          if (!silent) {
            this.setError('No se pudo cargar el lote.');
            if (!this.batch()) this.loadFailed.set(true);
          }
        },
      });
  }

  private finishLoad(): void {
    this.loadInFlight = false;
    this.activeLoad = undefined;
    const pending = this.pendingLoad;
    this.pendingLoad = null;
    if (pending) {
      this.load(pending.batchId, pending.silent);
      return;
    }
    this.scheduleRefresh();
  }

  private cancelLoad(): void {
    this.pendingLoad = null;
    this.loadInFlight = false;
    this.activeLoad?.unsubscribe();
    this.activeLoad = undefined;
  }

  private applyPayload(batch: IntakeBatch, drafts: IntakeDraft[]): void {
    this.batch.set(batch);
    this.drafts.set(drafts);
    const current = this.editors();
    const next = new Map<string, DraftEditorState>();
    for (const draft of drafts) next.set(draft.id, mergeEditorState(draft, current.get(draft.id)));
    this.editors.set(next);
    this.reprocessingDraftIds.update((ids) => new Set([...ids].filter((id) => {
      if (!this.acceptedReprocessingDraftIds().has(id)) return true;
      return drafts.some((draft) => draft.id === id && (draft.status === 'processing' || draft.status === 'uploaded'));
    })));
    this.acceptedReprocessingDraftIds.update((ids) => new Set([...ids].filter((id) => this.reprocessingDraftIds().has(id))));
    this.syncSelection();
    this.startIdleUploads();
  }

  private finishDraftReprocessing(draftId: string): void {
    this.reprocessingDraftIds.update((ids) => {
      const next = new Set(ids);
      next.delete(draftId);
      return next;
    });
    this.acceptedReprocessingDraftIds.update((ids) => {
      const next = new Set(ids);
      next.delete(draftId);
      return next;
    });
  }

  /**
   * Without an AI key the backend does not start processing on upload, so the photos would stay
   * `uploaded` for good. Starting the batch once turns them into the AI-unavailable error the
   * notice explains; with a key it is a no-op. Waits for the upload queue to finish.
   */
  private startIdleUploads(): void {
    const batch = this.batch();
    if (!batch || batch.status === 'processing' || batch.status === 'committed' || this.autoStarting || this.uploading()) return;
    if (this.autoStarted === batch.id || !this.drafts().some((draft) => draft.status === 'uploaded')) return;
    this.autoStarting = true;
    this.autoStarted = batch.id;
    this.intakeService
      .startBatch(this.warehouseId, batch.id, false)
      .pipe(finalize(() => (this.autoStarting = false)))
      .subscribe({
        next: (response) => {
          // The page may have been left, or another batch opened, before the answer arrived.
          if (this.destroyed || this.batch()?.id !== response.batch.id) return;
          this.batch.set(response.batch);
          this.startRefresh(response.batch.id);
        },
        error: () => undefined,
      });
  }

  /** Replaces one draft; `saved` drops its local edits, which the server now has. */
  private replaceDraft(updated: IntakeDraft, saved = false): void {
    this.drafts.update((drafts) => drafts.map((draft) => (draft.id === updated.id ? updated : draft)));
    this.editors.update((current) => new Map(current).set(updated.id, mergeEditorState(updated, saved ? undefined : current.get(updated.id))));
    this.syncSelection();
  }

  /** Keeps the selected draft, or picks the first one that needs attention (unless closed by hand). */
  private syncSelection(): void {
    const drafts = this.drafts();
    if (this.selectedId() && drafts.some((draft) => draft.id === this.selectedId())) return;
    if (this.closedManually) {
      this.selectedId.set(null);
      return;
    }
    for (const status of AUTO_OPEN_PRIORITY) {
      const candidate = drafts.find((draft) => uiStatusOf(draft) === status);
      if (candidate) {
        this.selectedId.set(candidate.id);
        return;
      }
    }
    this.selectedId.set(null);
  }

  private startRefresh(batchId: string): void {
    if (this.destroyed) return;
    this.refreshBatchId = batchId;
    this.stopTimer();
    this.scheduleRefresh();
  }

  private stopRefresh(): void {
    this.refreshBatchId = null;
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
  }

  /** Next refresh in 5 s; skipped while the tab is hidden (visibility resumes it). */
  private scheduleRefresh(): void {
    if (!this.refreshBatchId || this.refreshTimer || this.loadInFlight) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (!this.refreshBatchId) return;
      if (this.document.visibilityState === 'hidden') return;
      this.load(this.refreshBatchId, true);
    }, AUTO_REFRESH_INTERVAL_MS);
  }

  private setError(message: string): void {
    this.errorMessage.set(message);
    this.notificationService.error(message);
  }
}
