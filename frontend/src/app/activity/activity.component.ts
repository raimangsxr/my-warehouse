import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';

import { ActivityEvent, ActivityEventGroup, WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwChipComponent } from '../ui/chip.component';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { ACTIVITY_GROUPS, ActivityDescription, describeActivity, groupByDay, timeOf } from './activity-model';

export const ACTIVITY_PAGE_SIZE = 50;

interface ActivityRow {
  event: ActivityEvent;
  view: ActivityDescription;
  time: string;
}

interface PersonOption {
  id: string;
  label: string;
}

/**
 * Actividad: the warehouse history as Spanish sentences grouped by day, filtered on the server by
 * type, person and element, with a search over the loaded sentences and «Cargar actividad anterior».
 */
@Component({
  selector: 'app-activity',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective, MwChipComponent, MwEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="act">
      <header class="act__header">
        <h1 class="act__title">Actividad</h1>
        <p class="act__subtitle">Quién cambió qué en el almacén, y cuándo.</p>
      </header>

      <section class="act__filters" aria-label="Filtros de actividad">
        <div class="act__chips" role="group" aria-label="Tipo de actividad">
          <mw-chip [pressed]="group() === null" (toggled)="setGroup(null)">Todo</mw-chip>
          @for (option of groups; track option.id) {
            <mw-chip [pressed]="group() === option.id" (toggled)="setGroup(group() === option.id ? null : option.id)">{{ option.label }}</mw-chip>
          }
        </div>
        <div class="act__row">
          <label class="act__field">
            <span class="act__label">Persona</span>
            <select class="act__control" [value]="actor() ?? ''" (change)="setActor($any($event.target).value || null)">
              <option value="">Todas</option>
              @for (person of people(); track person.id) {
                <option [value]="person.id" [selected]="person.id === actor()">{{ person.label }}</option>
              }
            </select>
          </label>
          <label class="act__field act__field--grow">
            <span class="act__label">Buscar en la actividad</span>
            <input class="act__control" type="search" autocomplete="off" placeholder="Artículo, caja o persona" [value]="query()" (input)="query.set($any($event.target).value)" />
          </label>
        </div>
        @if (entity()) {
          <p class="act__entity">
            <mat-icon aria-hidden="true">filter_alt</mat-icon>
            Solo la actividad de <strong>{{ entityLabel() }}</strong>
            <button type="button" mwButton="ghost" size="sm" (click)="clearEntity()">Ver toda la actividad</button>
          </p>
        }
      </section>

      @if (errorMessage()) {
        <p class="act__error" role="alert">{{ errorMessage() }}</p>
      }

      @if (days().length) {
        @for (day of days(); track day.label) {
          <section class="act__day" [attr.aria-label]="day.label">
            <h2 class="act__day-title">{{ day.label }}</h2>
            <ol class="act__list">
              @for (row of day.events; track row.event.id) {
                <li class="act__event">
                  <span class="act__icon" [attr.data-group]="row.view.group" aria-hidden="true"><mat-icon>{{ row.view.icon }}</mat-icon></span>
                  <p class="act__sentence">
                    @if (row.view.link) {
                      <a class="act__link" [routerLink]="row.view.link">{{ row.view.sentence }}</a>
                    } @else {
                      {{ row.view.sentence }}
                    }
                  </p>
                  <time class="act__time" [attr.datetime]="row.event.created_at">{{ row.time }}</time>
                </li>
              }
            </ol>
          </section>
        }
      } @else if (loaded() && !errorMessage()) {
        <mw-empty-state
          icon="history"
          [title]="filtered() ? 'No hay actividad con estos filtros' : 'Todavía no hay actividad'"
          [description]="filtered() ? 'Prueba con otro tipo, otra persona o quita la búsqueda.' : 'Los cambios del almacén aparecerán aquí.'"
        />
      }

      @if (hasMore()) {
        <div class="act__more">
          <button type="button" mwButton="secondary" [loading]="loading()" (click)="loadMore()">Cargar actividad anterior</button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .act {
        box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 880px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .act__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .act__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-md); }
      .act__filters { display: grid; gap: var(--mw-space-3); }
      .act__chips { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .act__row { display: flex; flex-wrap: wrap; gap: var(--mw-space-3); }
      .act__field { display: grid; flex: 1 1 200px; gap: var(--mw-space-1); min-width: 0; }
      .act__field--grow { flex: 2 1 240px; }
      .act__label { font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .act__control {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface);
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-md) / 1.2 var(--mw-font-family);
      }
      .act__control:focus { outline: none; border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .act__entity { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); margin: 0; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); }
      .act__entity .mat-icon { width: 18px; height: 18px; font-size: 18px; color: var(--mw-color-accent); }
      .act__error { margin: 0; color: var(--mw-color-danger); }
      .act__day { display: grid; gap: var(--mw-space-2); }
      .act__day-title { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-semibold); text-transform: uppercase; letter-spacing: 0.04em; }
      .act__list { display: grid; margin: 0; padding: 0; list-style: none; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
      .act__event { display: flex; align-items: flex-start; gap: var(--mw-space-3); min-width: 0; padding: var(--mw-space-3) var(--mw-space-4); }
      .act__event + .act__event { border-top: 1px solid var(--mw-color-border); }
      .act__icon {
        display: inline-flex; flex: none; align-items: center; justify-content: center; width: 32px; height: 32px;
        border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); color: var(--mw-color-ink-2);
      }
      .act__icon .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .act__icon[data-group='stock'], .act__icon[data-group='create'] { background: var(--mw-color-success-tint); color: var(--mw-color-success); }
      .act__icon[data-group='move'], .act__icon[data-group='edit'], .act__icon[data-group='batch'] { background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); }
      .act__icon[data-group='trash'] { background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }
      .act__sentence { flex: 1; min-width: 0; margin: 0; padding-top: 6px; color: var(--mw-color-ink); line-height: 1.4; overflow-wrap: anywhere; }
      .act__link { color: inherit; text-decoration: none; }
      .act__link:hover { color: var(--mw-color-accent-strong); text-decoration: underline; }
      .act__link:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; border-radius: var(--mw-radius-sm); }
      .act__time { flex: none; padding-top: 6px; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); font-variant-numeric: tabular-nums; }
      .act__more { display: flex; justify-content: center; }
      @media (max-width: 599.98px) {
        .act { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
        .act__event { padding: var(--mw-space-3); }
      }
    `,
  ],
})
export class ActivityComponent implements OnInit {
  private readonly warehouseService = inject(WarehouseService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly warehouseId = this.warehouseService.getSelectedWarehouseId();
  readonly groups = ACTIVITY_GROUPS;
  readonly events = signal<ActivityEvent[]>([]);
  readonly people = signal<PersonOption[]>([]);
  readonly group = signal<ActivityEventGroup | null>(null);
  readonly actor = signal<string | null>(null);
  readonly entity = signal<string | null>(null);
  readonly query = signal('');
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly hasMore = signal(false);
  readonly errorMessage = signal('');

  readonly rows = computed<ActivityRow[]>(() =>
    this.events().map((event) => ({ event, view: describeActivity(event), time: timeOf(event.created_at) })),
  );
  readonly visibleRows = computed(() => {
    const needle = normalize(this.query());
    return needle ? this.rows().filter((row) => normalize(row.view.sentence).includes(needle)) : this.rows();
  });
  readonly days = computed(() => groupByDay(this.visibleRows().map((row) => ({ ...row, created_at: row.event.created_at }))));
  readonly entityLabel = computed(() => this.events().find((event) => event.entity_id === this.entity())?.entity_label || 'este elemento');
  readonly filtered = computed(() => !!(this.group() || this.actor() || this.entity() || this.query().trim()));

  private request?: Subscription;

  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    if (!this.warehouseId) {
      this.errorMessage.set('Selecciona un almacén.');
      return;
    }
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const entity = params.get('entity');
      if (entity !== this.entity() || !this.loaded()) {
        this.entity.set(entity);
        this.reload();
      }
    });
    this.warehouseService.overview().subscribe({
      next: (overviews) => {
        const members = overviews.find((overview) => overview.id === this.warehouseId)?.members ?? [];
        this.people.set(
          members
            .map((member) => ({ id: member.user_id, label: member.display_name?.trim() || member.email || 'Miembro' }))
            .sort((a, b) => a.label.localeCompare(b.label, 'es')),
        );
      },
      error: () => this.people.set([]),
    });
  }

  setGroup(group: ActivityEventGroup | null): void {
    this.group.set(group);
    this.reload();
  }

  setActor(actor: string | null): void {
    this.actor.set(actor);
    this.reload();
  }

  clearEntity(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { entity: null }, queryParamsHandling: 'merge' });
  }

  loadMore(): void {
    const last = this.events()[this.events().length - 1];
    if (last && !this.loading()) this.fetch(last.id);
  }

  private reload(): void {
    this.events.set([]);
    this.hasMore.set(false);
    this.fetch(null);
  }

  /** Loads a page with the current filters; `before` continues after the last event shown. */
  private fetch(before: string | null): void {
    if (!this.warehouseId) return;
    this.request?.unsubscribe();
    this.loading.set(true);
    this.errorMessage.set('');
    this.request = this.warehouseService
      .activity(this.warehouseId, {
        limit: ACTIVITY_PAGE_SIZE,
        event_group: this.group(),
        actor_user_id: this.actor(),
        entity_id: this.entity(),
        before,
      })
      .subscribe({
        next: (page) => {
          this.events.update((current) => (before ? [...current, ...page.filter((event) => !current.some((seen) => seen.id === event.id))] : page));
          this.hasMore.set(page.length === ACTIVITY_PAGE_SIZE);
          this.loading.set(false);
          this.loaded.set(true);
        },
        error: () => {
          this.loading.set(false);
          this.loaded.set(true);
          this.errorMessage.set('No se pudo cargar la actividad.');
        },
      });
  }
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}
