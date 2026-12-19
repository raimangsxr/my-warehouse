import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { BoxService, BoxTreeNode } from '../services/box.service';
import {
  ReorganizationPlan,
  ReorganizationService,
  ReorganizationSuggestion,
  ReorganizationSuggestionsResponse,
} from '../services/reorganization.service';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { ConfirmDialogService } from '../ui/confirm-dialog';

interface DestinationOption {
  id: string;
  name: string;
  short_code: string;
  is_inbound: boolean;
}

@Component({
  selector: 'app-reorganization-landing',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="rl" aria-labelledby="rl-title">
      <a class="rl__back" routerLink="/app/boxes">‹ Volver a Cajas</a>
      <header class="rl__header">
        <h1 id="rl-title">Organizar cajas</h1>
        <p>Revisa sugerencias basadas en los datos de los artículos. Tú decides qué incluir y dónde guardarlo.</p>
      </header>

      @if (error()) {
        <p role="alert" class="rl__error">{{ error() }}</p>
      }

      @if (initialLoading()) {
        <p class="rl__loading" role="status">Comprobando la organización en curso…</p>
      } @else if (activeLookupError()) {
        <section class="rl__state" aria-labelledby="rl-plan-error-title">
          <h2 id="rl-plan-error-title">No se pudo comprobar el plan activo</h2>
          <p>Reintenta antes de aceptar una sugerencia.</p>
          <button type="button" mwButton="primary" (click)="loadInitial()">Reintentar</button>
        </section>
      } @else if (activePlan(); as plan) {
        <section class="rl__active" aria-labelledby="rl-active-title">
          <div>
            <h2 id="rl-active-title">Organización en curso</h2>
            <p>{{ plan.progress.completed_steps }} de {{ plan.progress.total_steps }} artículos confirmados.</p>
            <p>Continúa el plan o cancélalo antes de aceptar otra sugerencia.</p>
          </div>
          <div class="rl__active-actions">
            <a mwButton="primary" [routerLink]="['/app/reorganization', plan.id]">Continuar</a>
            <button type="button" mwButton="secondary" [disabled]="cancelling()" (click)="cancelOrganization(plan)">
              {{ cancelling() ? 'Cancelando…' : 'Cancelar organización' }}
            </button>
          </div>
        </section>
      } @else {
        <section class="rl__suggestions" aria-labelledby="rl-suggestions-title">
          <div class="rl__section-heading">
            <div>
              <h2 id="rl-suggestions-title">Sugerencias para agrupar</h2>
              <p>Se comparan nombres, alias, descripciones y etiquetas; la ubicación solo aporta una señal débil.</p>
            </div>
            @if (!suggestionsLoading() && !suggestionsError()) {
              <button type="button" mwButton="secondary" (click)="loadSuggestions()">Actualizar sugerencias</button>
            }
          </div>

          @if (suggestionsLoading()) {
            <p class="rl__loading" role="status">Calculando sugerencias…</p>
          } @else if (suggestionsError()) {
            <div class="rl__state" role="alert">
              <p>{{ suggestionsError() }}</p>
              <button type="button" mwButton="primary" (click)="loadSuggestions()">Reintentar</button>
            </div>
          } @else if (suggestions().length) {
            <div class="rl__layout">
              <section class="rl__list" aria-label="Lista de sugerencias">
                <ul>
                  @for (suggestion of suggestions(); track suggestion.id) {
                    <li>
                      <button
                        type="button"
                        class="rl__suggestion"
                        [class.rl__suggestion--selected]="selectedSuggestion()?.id === suggestion.id"
                        [attr.aria-pressed]="selectedSuggestion()?.id === suggestion.id"
                        (click)="selectSuggestion(suggestion)"
                      >
                        <span class="rl__suggestion-title">{{ itemSummary(suggestion) }}</span>
                        <span class="rl__suggestion-meta">
                          {{ suggestion.items.length }} artículos · {{ suggestion.transfers }} traslados
                        </span>
                        <span class="rl__badges">
                          <span class="rl__confidence">Confianza {{ suggestion.confidence.toLowerCase() }}</span>
                          <span>{{ suggestion.boxes_to_open }} cajas de origen</span>
                        </span>
                      </button>
                    </li>
                  }
                </ul>
              </section>

              @if (selectedSuggestion(); as selected) {
                <article id="rl-detail" class="rl__detail" aria-labelledby="rl-detail-title">
                  <h3 id="rl-detail-title" tabindex="-1">{{ itemSummary(selected) }}</h3>
                  <p class="rl__detail-meta">
                    Confianza {{ selected.confidence.toLowerCase() }} ·
                    {{ currentTransfers() }} traslados · {{ currentBoxesToOpen() }} cajas de origen
                  </p>

                  <section aria-labelledby="rl-reasons-title">
                    <h4 id="rl-reasons-title">Por qué aparecen juntos</h4>
                    <ul class="rl__reasons">
                      @for (reason of selected.reasons; track reason) {
                        <li>{{ reason }}</li>
                      }
                    </ul>
                  </section>

                  <section aria-labelledby="rl-items-title">
                    <h4 id="rl-items-title">Artículos y caja actual</h4>
                    <ul class="rl__items">
                      @for (item of selected.items; track item.id) {
                        <li>
                          <label class="rl__item">
                            <input
                              type="checkbox"
                              [checked]="isIncluded(item.id)"
                              [attr.aria-label]="'Incluir ' + item.name"
                              (change)="toggleItem(item.id)"
                            />
                            <span class="rl__item-copy">
                              <strong>{{ item.name }}</strong>
                              <small>{{ item.box.name }} · {{ item.box.short_code }}</small>
                            </span>
                          </label>
                        </li>
                      }
                    </ul>
                  </section>

                  <div class="rl__destination">
                    <label for="rl-destination">Caja de destino</label>
                    @if (boxesError()) {
                      <p class="rl__inline-error">{{ boxesError() }} Puedes aceptar en la caja propuesta o reintentar.</p>
                    }
                    <select id="rl-destination" [value]="destinationBoxId()" (change)="changeDestination($event)">
                      @for (box of destinationOptions(); track box.id) {
                        <option [value]="box.id">{{ box.name }} · {{ box.short_code }}</option>
                      }
                    </select>
                  </div>

                  <div class="rl__actions">
                    <button
                      type="button"
                      mwButton="primary"
                      [disabled]="!canAccept()"
                      (click)="acceptSuggestion()"
                    >
                      {{ accepting() ? 'Creando guía…' : 'Aceptar y abrir guía' }}
                    </button>
                    @if (!boxesError()) {
                      <span class="rl__no-move">Aceptar crea una guía; los artículos solo se mueven al confirmar sus traslados.</span>
                    }
                  </div>
                </article>
              }
            </div>
          } @else {
            <div class="rl__state rl__empty" role="status">
              <mat-icon aria-hidden="true">search</mat-icon>
              <div>
                <h3>No hay relaciones claras todavía</h3>
                <p>Faltan nombres, alias, etiquetas o descripciones comunes para sugerir agrupaciones.</p>
                <a class="rl__inline-link" [routerLink]="[]" fragment="rl-divide-title">Ver cajas para dividir</a>
              </div>
            </div>
          }
        </section>

        <section id="rl-divide" class="rl__divide" aria-labelledby="rl-divide-title">
          <div class="rl__section-heading">
            <div>
              <h2 id="rl-divide-title">Dividir caja</h2>
              <p>También puedes elegir una caja y crear una nueva para algunos de sus artículos.</p>
            </div>
            @if (boxesError()) {
              <button type="button" mwButton="secondary" (click)="loadBoxes()">Reintentar cajas</button>
            }
          </div>
          @if (boxesLoading()) {
            <p class="rl__loading" role="status">Cargando cajas…</p>
          } @else if (boxesError()) {
            <p class="rl__inline-error" role="alert">{{ boxesError() }}</p>
          } @else {
            <ul class="rl__boxes" aria-label="Cajas que puedes dividir">
              @for (node of eligibleBoxes(); track node.box.id) {
                <li>
                  <a class="rl__box" [routerLink]="['/app/reorganization/divide', node.box.id]">
                    <span class="rl__box-icon"><mat-icon aria-hidden="true">inventory_2</mat-icon></span>
                    <span class="rl__box-copy">
                      <strong>{{ node.box.name }}</strong>
                      <small>{{ node.total_items_recursive }} artículos · código {{ node.box.short_code }}</small>
                    </span>
                    <span class="rl__cta">Dividir caja</span>
                  </a>
                </li>
              } @empty {
                <li class="rl__empty-boxes">No hay cajas normales disponibles para dividir.</li>
              }
            </ul>
          }
        </section>
      }
    </main>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .rl { box-sizing: border-box; display: grid; gap: var(--mw-space-5); width: min(100%, 1120px); min-width: 0; margin: 0 auto; padding: var(--mw-space-6); color: var(--mw-color-ink-2); font-family: var(--mw-font-family); }
    .rl__back, .rl__inline-link { color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); text-decoration: none; }
    .rl__back { width: fit-content; min-height: 44px; display: inline-flex; align-items: center; }
    .rl__header h1 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); }
    .rl__header p, .rl__section-heading p { max-width: 68ch; margin: var(--mw-space-2) 0 0; color: var(--mw-color-muted); line-height: 1.5; }
    .rl__section-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--mw-space-3); }
    .rl__section-heading h2, .rl__active h2 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
    .rl__layout { display: grid; grid-template-columns: minmax(0, .86fr) minmax(0, 1.14fr); align-items: start; gap: var(--mw-space-4); margin-top: var(--mw-space-4); }
    .rl__list, .rl__detail { min-width: 0; }
    .rl__list ul, .rl__items, .rl__reasons { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
    .rl__suggestion { box-sizing: border-box; display: grid; width: 100%; min-width: 0; min-height: 92px; gap: var(--mw-space-2); padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); color: inherit; text-align: left; cursor: pointer; }
    .rl__suggestion:hover, .rl__suggestion:focus-visible { border-color: var(--mw-color-accent); outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    .rl__suggestion--selected { border-color: var(--mw-color-accent); background: var(--mw-color-accent-tint); }
    .rl__suggestion-title { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); overflow-wrap: anywhere; }
    .rl__suggestion-meta, .rl__detail-meta { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .rl__badges { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); font-size: var(--mw-font-size-xs); }
    .rl__confidence { color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
    .rl__detail { display: grid; gap: var(--mw-space-4); padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); scroll-margin-top: var(--mw-space-4); }
    .rl__detail h3 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-xl); overflow-wrap: anywhere; }
    .rl__detail h4 { margin: 0 0 var(--mw-space-2); color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
    .rl__detail-meta { margin: calc(-1 * var(--mw-space-3)) 0 0; }
    .rl__reasons { padding-left: var(--mw-space-4); list-style: disc; }
    .rl__reasons li { overflow-wrap: anywhere; }
    .rl__item { display: grid; grid-template-columns: 28px minmax(0, 1fr); align-items: center; gap: var(--mw-space-3); min-height: 52px; padding: var(--mw-space-2); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); cursor: pointer; }
    .rl__item input { width: 24px; height: 24px; margin: 0; accent-color: var(--mw-color-accent-strong); }
    .rl__item:focus-within { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    .rl__item-copy { display: grid; min-width: 0; gap: 3px; }
    .rl__item-copy strong, .rl__item-copy small { overflow-wrap: anywhere; }
    .rl__item-copy strong { color: var(--mw-color-ink); }
    .rl__item-copy small { color: var(--mw-color-muted); }
    .rl__destination { display: grid; gap: var(--mw-space-2); }
    .rl__destination label { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
    .rl__destination select { box-sizing: border-box; width: 100%; min-width: 0; min-height: 48px; padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-ink); font: inherit; }
    .rl__destination select:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    .rl__actions { position: sticky; bottom: calc(var(--mw-tabbar-height, 72px) + env(safe-area-inset-bottom) + var(--mw-space-2)); z-index: 3; display: grid; gap: var(--mw-space-2); margin: 0 calc(-1 * var(--mw-space-2)); padding: var(--mw-space-2); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: color-mix(in srgb, var(--mw-color-surface) 96%, transparent); box-shadow: var(--mw-shadow-md); }
    .rl__actions > * { min-height: 44px; }
    .rl__no-move { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); line-height: 1.45; }
    .rl__state { display: flex; align-items: flex-start; gap: var(--mw-space-3); padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
    .rl__state h2, .rl__state h3 { margin: 0; color: var(--mw-color-ink); }
    .rl__state p { margin: var(--mw-space-2) 0; }
    .rl__state button { min-height: 44px; }
    .rl__empty { align-items: flex-start; background: var(--mw-color-subtle); }
    .rl__empty mat-icon { flex: none; color: var(--mw-color-accent-strong); }
    .rl__empty-boxes, .rl__loading { color: var(--mw-color-muted); }
    .rl__loading { margin: 0; padding: var(--mw-space-3) 0; }
    .rl__error, .rl__inline-error { color: var(--mw-color-danger); }
    .rl__error { margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint); }
    .rl__inline-error { margin: 0; font-size: var(--mw-font-size-sm); }
    .rl__active { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--mw-space-3); padding: var(--mw-space-4); border: 1px solid var(--mw-color-accent); border-radius: var(--mw-radius-lg); background: var(--mw-color-accent-tint); }
    .rl__active p { margin: var(--mw-space-1) 0 0; }
    .rl__active-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
    .rl__active-actions > * { min-height: 44px; }
    .rl__divide { display: grid; gap: var(--mw-space-3); padding-top: var(--mw-space-2); }
    .rl__boxes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); gap: var(--mw-space-3); margin: 0; padding: 0; list-style: none; }
    .rl__box { display: flex; align-items: center; gap: var(--mw-space-3); min-height: 76px; min-width: 0; padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); color: inherit; text-decoration: none; }
    .rl__box:hover, .rl__box:focus-visible { border-color: var(--mw-color-accent); outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    .rl__box-icon { display: grid; place-items: center; width: 40px; height: 40px; flex: none; border-radius: var(--mw-radius-md); background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }
    .rl__box-copy { display: grid; flex: 1; min-width: 0; gap: 4px; }
    .rl__box-copy strong, .rl__box-copy small { overflow-wrap: anywhere; }
    .rl__box-copy strong { color: var(--mw-color-ink); }
    .rl__cta { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 var(--mw-space-2); border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); white-space: nowrap; }
    .rl__box:focus-visible .rl__cta { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
    @media (max-width: 767.98px) {
      .rl { padding: var(--mw-space-4) var(--mw-space-4) calc(var(--mw-tabbar-height, 72px) + var(--mw-space-8)); }
      .rl__layout { grid-template-columns: minmax(0, 1fr); }
      .rl__section-heading { flex-wrap: wrap; }
      .rl__section-heading > button { width: 100%; min-height: 44px; }
      .rl__detail { grid-row: 2; }
      .rl__box { align-items: flex-start; flex-wrap: wrap; }
      .rl__cta { margin-left: 52px; }
      .rl__active-actions { width: 100%; }
      .rl__active-actions > * { flex: 1 1 180px; }
    }
    @media (max-width: 359.98px) {
      .rl { padding-right: var(--mw-space-3); padding-left: var(--mw-space-3); }
      .rl__actions { position: static; margin: 0; box-shadow: none; }
      .rl__active-actions > *, .rl__box > * { min-width: 0; }
      .rl__box { display: grid; grid-template-columns: 40px minmax(0, 1fr); }
      .rl__box-copy { grid-column: 2; }
      .rl__cta { grid-column: 2; width: fit-content; margin-left: 0; white-space: normal; }
    }
  `],
})
export class ReorganizationLandingComponent {
  private readonly boxes = inject(BoxService);
  private readonly organizations = inject(ReorganizationService);
  private readonly warehouses = inject(WarehouseService);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly notification = inject(NotificationService);

  readonly activePlan = signal<ReorganizationPlan | null>(null);
  readonly nodes = signal<BoxTreeNode[]>([]);
  readonly suggestions = signal<ReorganizationSuggestion[]>([]);
  readonly selectedSuggestion = signal<ReorganizationSuggestion | null>(null);
  readonly includedItemIds = signal<Set<string>>(new Set());
  readonly destinationBoxId = signal('');
  readonly initialLoading = signal(true);
  readonly activeLookupError = signal(false);
  readonly boxesLoading = signal(false);
  readonly boxesError = signal('');
  readonly suggestionsLoading = signal(false);
  readonly suggestionsError = signal('');
  readonly accepting = signal(false);
  readonly cancelling = signal(false);
  readonly error = signal('');

  readonly eligibleBoxes = () => this.nodes().filter((node) => !node.box.deleted_at && node.box.kind === 'normal');
  readonly destinationOptions = computed<DestinationOption[]>(() => {
    const options = this.nodes()
      .filter((node) => !node.box.deleted_at && node.box.kind === 'normal' && !node.box.is_inbound)
      .map((node) => ({
        id: node.box.id,
        name: node.box.name,
        short_code: node.box.short_code,
        is_inbound: node.box.is_inbound,
      }));
    const recommended = this.selectedSuggestion()?.destination_box;
    if (recommended && !options.some((box) => box.id === recommended.id)) {
      options.unshift(recommended);
    }
    return options;
  });
  readonly currentTransfers = computed(() => {
    const destinationId = this.destinationBoxId();
    return (this.selectedSuggestion()?.items ?? []).filter(
      (item) => this.includedItemIds().has(item.id) && item.box.id !== destinationId,
    ).length;
  });
  readonly currentBoxesToOpen = computed(() => {
    const destinationId = this.destinationBoxId();
    return new Set(
      (this.selectedSuggestion()?.items ?? [])
        .filter((item) => this.includedItemIds().has(item.id) && item.box.id !== destinationId)
        .map((item) => item.box.id),
    ).size;
  });
  readonly canAccept = computed(() => Boolean(
    this.selectedSuggestion()
      && this.destinationBoxId()
      && this.currentTransfers() > 0
      && !this.accepting(),
  ));

  constructor() {
    this.loadInitial();
  }

  loadInitial(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId) {
      this.initialLoading.set(false);
      this.activeLookupError.set(true);
      this.error.set('Selecciona un almacén para organizar sus cajas.');
      return;
    }
    this.initialLoading.set(true);
    this.activeLookupError.set(false);
    this.error.set('');
    this.organizations.active(warehouseId).subscribe({
      next: (plan) => {
        this.activePlan.set(plan);
        this.initialLoading.set(false);
        if (plan) return;
        this.loadBoxes();
        this.loadSuggestions();
      },
      error: () => {
        this.activeLookupError.set(true);
        this.initialLoading.set(false);
        this.error.set('No se pudo consultar la organización en curso.');
      },
    });
  }

  loadBoxes(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId) return;
    this.boxesLoading.set(true);
    this.boxesError.set('');
    this.boxes.tree(warehouseId).subscribe({
      next: (nodes) => {
        this.nodes.set(nodes);
        this.boxesLoading.set(false);
      },
      error: () => {
        this.boxesError.set('No se pudieron cargar las cajas.');
        this.boxesLoading.set(false);
      },
    });
  }

  loadSuggestions(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId) return;
    this.suggestionsLoading.set(true);
    this.suggestionsError.set('');
    this.organizations.suggestions(warehouseId).subscribe({
      next: (response) => {
        this.applySuggestionResponse(response);
        this.suggestionsLoading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.suggestionsError.set(
          error.status === 0
            ? 'No hay conexión para cargar las sugerencias.'
            : 'No se pudieron cargar las sugerencias.',
        );
        this.suggestionsLoading.set(false);
      },
    });
  }

  selectSuggestion(suggestion: ReorganizationSuggestion, scrollToDetail = true): void {
    this.selectedSuggestion.set(suggestion);
    this.includedItemIds.set(new Set(suggestion.items.map((item) => item.id)));
    this.destinationBoxId.set(suggestion.destination_box.id);
    this.error.set('');
    if (scrollToDetail && typeof window !== 'undefined' && window.innerWidth < 768) {
      setTimeout(() => {
        const heading = document.getElementById('rl-detail-title');
        heading?.focus({ preventScroll: true });
        document.getElementById('rl-detail')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  isIncluded(itemId: string): boolean {
    return this.includedItemIds().has(itemId);
  }

  toggleItem(itemId: string): void {
    this.includedItemIds.update((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  changeDestination(event: Event): void {
    const select = event.currentTarget as HTMLSelectElement | null;
    if (select) this.destinationBoxId.set(select.value);
  }

  itemSummary(suggestion: ReorganizationSuggestion): string {
    const names = suggestion.items.slice(0, 3).map((item) => item.name);
    return suggestion.items.length > names.length
      ? `${names.join(' · ')} y ${suggestion.items.length - names.length} más`
      : names.join(' · ');
  }

  async cancelOrganization(plan: ReorganizationPlan): Promise<void> {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    if (!warehouseId || this.cancelling()) return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Cancelar la organización?',
      message: 'Los traslados ya confirmados se conservan. Los pasos pendientes dejarán de formar parte del plan.',
      itemName: plan.destination_box.name,
      confirmLabel: 'Cancelar organización',
    });
    if (!confirmed) return;
    this.cancelling.set(true);
    this.organizations.cancel(warehouseId, plan.id).subscribe({
      next: () => {
        this.activePlan.set(null);
        this.cancelling.set(false);
        this.notification.success('Organización cancelada.');
        this.loadBoxes();
        this.loadSuggestions();
      },
      error: () => {
        this.cancelling.set(false);
        this.error.set('No se pudo cancelar la organización.');
      },
    });
  }

  acceptSuggestion(): void {
    const warehouseId = this.warehouses.getSelectedWarehouseId();
    const suggestion = this.selectedSuggestion();
    if (!warehouseId || !suggestion || !this.canAccept()) return;
    this.accepting.set(true);
    this.error.set('');
    this.organizations.acceptSuggestion(warehouseId, {
      request_id: this.createRequestId(),
      source: 'suggestion',
      suggestion_id: suggestion.id,
      destination_box_id: this.destinationBoxId(),
      items: suggestion.items
        .filter((item) => this.includedItemIds().has(item.id))
        .map((item) => ({ item_id: item.id, box_id: item.box.id, version: item.version })),
    }).subscribe({
      next: (plan) => {
        this.accepting.set(false);
        void this.router.navigate(['/app/reorganization', plan.id]);
      },
      error: (error: HttpErrorResponse) => {
        this.accepting.set(false);
        const detail = error.error?.detail as {
          code?: string;
          message?: string;
          suggestions?: ReorganizationSuggestionsResponse;
        } | undefined;
        if (error.status === 409 && detail?.code === 'suggestion_changed' && detail.suggestions) {
          this.applySuggestionResponse(detail.suggestions);
          this.error.set(detail.message ?? 'El inventario cambió. Revisa las sugerencias actualizadas.');
          return;
        }
        if (error.status === 409 && detail?.code === 'active_plan_exists') {
          this.organizations.active(warehouseId).subscribe({
            next: (plan) => {
              if (plan) this.activePlan.set(plan);
              else this.error.set(detail.message ?? 'Ya hay una organización en curso.');
            },
            error: () => this.error.set('Hay un plan activo, pero no se pudo cargar. Reintenta.'),
          });
          return;
        }
        this.error.set(
          error.status === 0
            ? 'No hay conexión. La sugerencia sigue disponible; reintenta cuando vuelva la red.'
            : detail?.message ?? 'No se pudo crear la guía de traslados.',
        );
      },
    });
  }

  private applySuggestionResponse(response: ReorganizationSuggestionsResponse): void {
    this.suggestions.set(response.suggestions);
    const currentId = this.selectedSuggestion()?.id;
    const selected = response.suggestions.find((suggestion) => suggestion.id === currentId)
      ?? response.suggestions[0]
      ?? null;
    if (selected) this.selectSuggestion(selected, false);
    else {
      this.selectedSuggestion.set(null);
      this.includedItemIds.set(new Set());
      this.destinationBoxId.set('');
    }
  }

  private createRequestId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return `suggestion-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
