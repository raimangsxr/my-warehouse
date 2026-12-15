import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { AuthService } from '../services/auth.service';
import { WarehouseService } from '../services/warehouse.service';
import { NavCountsService } from './nav-counts.service';
import { NavEntry, moreSectionsFor } from './navigation';
import { ShellSessionService } from './shell-session.service';
import { WarehouseSwitcherComponent } from './warehouse-switcher.component';

/** Mobile «Más» hub: warehouse, history, administration (by role) and account. Desktop goes to Home. */
@Component({
  selector: 'app-more',
  standalone: true,
  imports: [MatIconModule, RouterLink, WarehouseSwitcherComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mw-more" aria-labelledby="mw-more-title">
      <h1 id="mw-more-title" class="mw-more__title">Más</h1>

      <div class="mw-more__group" role="group" aria-labelledby="mw-more-warehouse">
        <h2 id="mw-more-warehouse" class="mw-more__heading">Almacén</h2>
        <mw-warehouse-switcher [useSheet]="true" />
      </div>

      @for (section of sections(); track section.id) {
        <div class="mw-more__group" role="group" [attr.aria-labelledby]="'mw-more-' + section.id">
          <h2 class="mw-more__heading" [id]="'mw-more-' + section.id">{{ section.label }}</h2>
          <ul class="mw-more__list" role="list">
            @for (entry of section.entries; track entry.id) {
              <li>
                <a class="mw-more__row" [routerLink]="entry.route">
                  <mat-icon aria-hidden="true">{{ entry.icon }}</mat-icon>
                  <span class="mw-more__label">{{ entry.label }}</span>
                  @if (badgeOf(entry); as badge) { <span class="mw-more__badge">{{ badge }}</span> }
                  <mat-icon class="mw-more__chevron" aria-hidden="true">chevron_right</mat-icon>
                </a>
              </li>
            }
          </ul>
        </div>
      }

      <div class="mw-more__group" role="group" aria-labelledby="mw-more-account">
        <h2 id="mw-more-account" class="mw-more__heading">Cuenta</h2>
        <ul class="mw-more__list" role="list">
          <li>
            <a class="mw-more__row" routerLink="/app/profile">
              <mat-icon aria-hidden="true">person</mat-icon>
              <span class="mw-more__label">Perfil<span class="mw-more__hint">{{ userLabel() }}</span></span>
              <mat-icon class="mw-more__chevron" aria-hidden="true">chevron_right</mat-icon>
            </a>
          </li>
          <li>
            <button type="button" class="mw-more__row mw-more__row--danger" (click)="logout()">
              <mat-icon aria-hidden="true">logout</mat-icon>
              <span class="mw-more__label">Cerrar sesión</span>
            </button>
          </li>
        </ul>
      </div>
    </section>
  `,
  styles: [
    `
      .mw-more { display: grid; gap: var(--mw-space-5); box-sizing: border-box; max-width: 640px; margin: 0 auto; padding: var(--mw-space-5) max(var(--mw-space-4), env(safe-area-inset-right)) var(--mw-space-6) max(var(--mw-space-4), env(safe-area-inset-left)); }
      .mw-more__title { margin: 0; font-size: var(--mw-font-size-2xl); font-weight: var(--mw-font-weight-bold); }
      .mw-more__group { display: grid; gap: var(--mw-space-2); }
      .mw-more__heading { margin: 0; font-size: 11px; font-weight: var(--mw-font-weight-semibold); letter-spacing: 0.06em; text-transform: uppercase; color: var(--mw-color-subtle); }
      .mw-more__list { list-style: none; margin: 0; padding: 0; overflow: hidden; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
      .mw-more__list li + li { border-top: 1px solid var(--mw-color-divider); }
      .mw-more__row {
        display: flex; align-items: center; gap: var(--mw-space-3); width: 100%; box-sizing: border-box;
        min-height: 52px; padding: var(--mw-space-2) var(--mw-space-4); border: 0; background: transparent;
        color: var(--mw-color-ink); font: 500 var(--mw-font-size-md) var(--mw-font-family); text-align: left; text-decoration: none; cursor: pointer;
      }
      .mw-more__row:hover { background: var(--mw-color-surface-hover); text-decoration: none; }
      .mw-more__row mat-icon { flex: none; color: var(--mw-color-muted); }
      .mw-more__row--danger, .mw-more__row--danger mat-icon { color: var(--mw-color-danger); }
      .mw-more__label { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
      .mw-more__hint { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: 400; }
      .mw-more__badge { flex: none; padding: 2px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); }
      .mw-more__chevron { flex: none; }
    `,
  ],
})
export class MoreComponent {
  private readonly warehouseService = inject(WarehouseService);
  private readonly authService = inject(AuthService);
  private readonly navCounts = inject(NavCountsService);
  private readonly session = inject(ShellSessionService);

  readonly sections = computed(() => (this.warehouseService.selectedWarehouseId() ? moreSectionsFor(this.warehouseService.isSelectedWarehouseAdministrator()) : []));

  constructor() {
    const router = inject(Router);
    inject(BreakpointObserver)
      .observe('(min-width: 600px)')
      .pipe(takeUntilDestroyed())
      .subscribe((state) => {
        if (state.matches) void router.navigateByUrl('/app/home', { replaceUrl: true });
      });
  }

  badgeOf(entry: NavEntry): number | null {
    return entry.badge ? this.navCounts.counts()[entry.badge] || null : null;
  }

  userLabel(): string {
    const user = this.authService.currentUser();
    return user?.display_name || user?.email || '';
  }

  logout(): void {
    this.session.logout();
  }
}
