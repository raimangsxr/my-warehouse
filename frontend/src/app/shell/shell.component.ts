import { A11yModule } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { filter, map } from 'rxjs';

import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { PwaService } from '../services/pwa.service';
import { WarehouseService } from '../services/warehouse.service';
import { NavCountsService } from './nav-counts.service';
import { ADD_ACTIONS, NAV_ENTRIES, NavBadgeSource, NavEntry, initialsOf, navSectionsFor } from './navigation';
import { ShellSessionService } from './shell-session.service';
import { SyncIndicatorComponent } from './sync-indicator.component';
import { WarehouseSwitcherComponent } from './warehouse-switcher.component';

export type ShellLayout = 'desktop' | 'tablet' | 'phone';

const DESKTOP_QUERY = '(min-width: 1024px)';
const PHONE_QUERY = '(max-width: 599.98px)';
const TAB_ORDER = ['home', 'boxes', 'scan', 'batches'];

/** True when the key event comes from a field where typing must not be hijacked. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select');
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    A11yModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    MatIconModule,
    MatMenuModule,
    SyncIndicatorComponent,
    WarehouseSwitcherComponent,
  ],
  // Default change detection on purpose: legacy screens in the router outlet rely on the
  // global zone tick, which an OnPush shell would stop from reaching them.
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <div class="mw-shell" [class]="'mw-shell mw-shell--' + layout()">
      <a class="mw-skip" href="#mw-main" (click)="focusMain($event)">Saltar al contenido</a>

      @if (layout() !== 'phone') {
        @if (layout() === 'tablet' && drawerOpen()) {
          <div class="mw-backdrop" aria-hidden="true" (click)="drawerOpen.set(false)"></div>
        }
        <aside
          class="mw-sidebar"
          [class.mw-sidebar--open]="layout() === 'desktop' || drawerOpen()"
          [attr.inert]="layout() === 'tablet' && !drawerOpen() ? '' : null"
          [cdkTrapFocus]="layout() === 'tablet' && drawerOpen()"
          [cdkTrapFocusAutoCapture]="layout() === 'tablet'"
          (keydown.escape)="drawerOpen.set(false)"
        >
          <div class="mw-brand">
            <img class="mw-brand__logo" src="/icons/icon-192x192.png" width="32" height="32" alt="" />
            <span class="mw-brand__copy">
              <span class="mw-brand__name">my-warehouse</span>
              <span class="mw-brand__version">Versión {{ pwaService.currentVersionLabel() }}</span>
            </span>
          </div>

          <mw-warehouse-switcher />

          <nav class="mw-nav" aria-label="Navegación principal">
            @if (selectedWarehouseId()) {
              @for (section of sections(); track section.id) {
                <div class="mw-nav__section" role="group" [attr.aria-labelledby]="'mw-nav-' + section.id">
                  <h2 class="mw-nav__heading" [id]="'mw-nav-' + section.id">{{ section.label }}</h2>
                  @for (entry of section.entries; track entry.id) {
                    <a
                      class="mw-nav__link"
                      [routerLink]="entry.route"
                      routerLinkActive="mw-nav__link--active"
                      ariaCurrentWhenActive="page"
                      (click)="closeDrawer()"
                    >
                      <mat-icon aria-hidden="true">{{ entry.icon }}</mat-icon>
                      <span class="mw-nav__label">{{ entry.label }}</span>
                      @if (badgeOf(entry); as badge) {
                        <span class="mw-nav__badge" [class.mw-nav__badge--warning]="entry.badge === 'batches'" aria-hidden="true">{{ badge }}</span>
                        <span class="mw-sr-only">, {{ badgeLabel(entry, badge) }}</span>
                      }
                    </a>
                  }
                </div>
              }
            } @else {
              <a class="mw-nav__link" routerLink="/app/warehouses" routerLinkActive="mw-nav__link--active" ariaCurrentWhenActive="page" (click)="closeDrawer()">
                <mat-icon aria-hidden="true">warehouse</mat-icon><span class="mw-nav__label">Almacenes</span>
              </a>
            }
          </nav>

          <button type="button" class="mw-user" [matMenuTriggerFor]="accountMenu" [attr.aria-label]="'Cuenta de ' + userLabel()">
            <span class="mw-user__avatar" aria-hidden="true">{{ userInitials() }}</span>
            <span class="mw-user__text">
              <span class="mw-user__name">{{ userLabel() }}</span>
              @if (currentUser()?.display_name) { <span class="mw-user__email">{{ currentUser()?.email }}</span> }
            </span>
            <mat-icon class="mw-user__chevron" aria-hidden="true">more_vert</mat-icon>
          </button>
        </aside>
      }

      <div class="mw-main">
        <header class="mw-topbar">
          @if (layout() === 'tablet') {
            <button type="button" class="mw-icon-btn" aria-label="Abrir menú" (click)="drawerOpen.set(true)"><mat-icon>menu</mat-icon></button>
          }
          @if (layout() === 'phone') {
            <mw-warehouse-switcher class="mw-topbar__warehouse" [useSheet]="true" [compact]="true" />
            <div class="mw-brand mw-brand--compact">
              <img class="mw-brand__logo" src="/icons/icon-192x192.png" width="28" height="28" alt="my-warehouse" />
              <span class="mw-brand__version">Versión {{ pwaService.currentVersionLabel() }}</span>
            </div>
          } @else if (selectedWarehouseId()) {
            <form class="mw-search" role="search" (submit)="$event.preventDefault(); search()">
              <mat-icon class="mw-search__icon" aria-hidden="true">search</mat-icon>
              <input
                #searchInput
                type="search"
                name="q"
                aria-label="Buscar en el inventario"
                placeholder="Buscar artículos, cajas, etiquetas o códigos…"
                autocomplete="off"
                [value]="searchTerm()"
                (input)="searchTerm.set($any($event.target).value)"
              />
              <kbd class="mw-search__kbd" aria-hidden="true">{{ shortcutHint }}</kbd>
            </form>
          }
          <span class="mw-topbar__grow"></span>
          @if (selectedWarehouseId()) {
            <mw-sync-indicator />
            @if (layout() !== 'phone') {
              <button type="button" class="mw-add" [matMenuTriggerFor]="addMenu"><mat-icon aria-hidden="true">add</mat-icon><span>Añadir</span></button>
              <mat-menu #addMenu="matMenu" xPosition="before">
                @for (action of addActions; track action.label) {
                  <a mat-menu-item [routerLink]="action.route" [queryParams]="action.queryParams ?? null"><mat-icon>{{ action.icon }}</mat-icon><span>{{ action.label }}</span></a>
                }
              </mat-menu>
            }
          } @else if (layout() === 'phone') {
            <button type="button" class="mw-icon-btn" [matMenuTriggerFor]="accountMenu" [attr.aria-label]="'Cuenta de ' + userLabel()"><mat-icon>account_circle</mat-icon></button>
          }
        </header>

        <main id="mw-main" class="shell-content" tabindex="-1"><router-outlet /></main>
      </div>

      @if (layout() === 'phone' && selectedWarehouseId()) {
        <nav class="mw-tabbar" aria-label="Navegación inferior">
          @for (entry of tabs; track entry.id) {
            <a
              class="mw-tab"
              [class.mw-tab--scan]="entry.id === 'scan'"
              [routerLink]="entry.route"
              routerLinkActive="mw-tab--active"
              ariaCurrentWhenActive="page"
            >
              <span class="mw-tab__icon"><mat-icon aria-hidden="true">{{ entry.icon }}</mat-icon>
                @if (badgeOf(entry); as badge) { <span class="mw-tab__badge" aria-hidden="true">{{ badge }}</span> }
              </span>
              <span class="mw-tab__label">{{ entry.label }}</span>
              @if (badgeOf(entry); as badge) { <span class="mw-sr-only">, {{ badgeLabel(entry, badge) }}</span> }
            </a>
          }
          <a class="mw-tab" routerLink="/app/more" [class.mw-tab--active]="moreActive()" [attr.aria-current]="moreActive() ? 'page' : null">
            <span class="mw-tab__icon"><mat-icon aria-hidden="true">menu</mat-icon></span>
            <span class="mw-tab__label">Más</span>
          </a>
        </nav>
      }

      <mat-menu #accountMenu="matMenu">
        <div class="mw-account" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()">
          <strong>{{ userLabel() }}</strong>
          @if (currentUser()?.display_name) { <span>{{ currentUser()?.email }}</span> }
        </div>
        <a mat-menu-item routerLink="/app/profile"><mat-icon>person</mat-icon><span>Perfil</span></a>
        <button mat-menu-item type="button" (click)="logout()"><mat-icon>logout</mat-icon><span>Cerrar sesión</span></button>
      </mat-menu>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .mw-shell { min-height: 100dvh; background: var(--mw-color-bg); color: var(--mw-color-ink); font-family: var(--mw-font-family); }
      .mw-shell--desktop { display: grid; grid-template-columns: var(--mw-sidebar-width) minmax(0, 1fr); }
      .mw-skip {
        position: fixed; top: var(--mw-space-2); left: var(--mw-space-2); z-index: 30;
        padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-md);
        background: var(--mw-color-ink); color: var(--mw-color-on-accent); transform: translateY(-200%);
      }
      .mw-skip:focus { transform: none; }

      .mw-sidebar {
        display: flex; flex-direction: column; gap: var(--mw-space-5);
        box-sizing: border-box; width: var(--mw-sidebar-width); height: 100dvh; overflow-y: auto;
        padding: var(--mw-space-5) var(--mw-space-3) var(--mw-space-3);
        background: var(--mw-color-surface); border-right: 1px solid var(--mw-color-border);
      }
      .mw-shell--desktop .mw-sidebar { position: sticky; top: 0; }
      .mw-shell--tablet .mw-sidebar {
        position: fixed; inset: 0 auto 0 0; z-index: 20; box-shadow: var(--mw-shadow-lg);
        transform: translateX(-100%); visibility: hidden; transition: transform 160ms ease, visibility 160ms;
      }
      .mw-shell--tablet .mw-sidebar--open { transform: none; visibility: visible; }
      .mw-backdrop { position: fixed; inset: 0; z-index: 19; background: var(--mw-color-scrim); }

      .mw-brand { display: flex; align-items: center; gap: var(--mw-space-3); padding: 0 var(--mw-space-2); }
      .mw-brand__logo { display: block; flex: none; width: 32px; height: 32px; border-radius: var(--mw-radius-md); object-fit: contain; }
      .mw-brand__copy { display: flex; flex-direction: column; min-width: 0; }
      .mw-brand__version { color: var(--mw-color-muted); font-size: 10px; line-height: 1.2; }
      .mw-brand--compact { flex: none; flex-direction: column; align-items: center; gap: 1px; padding: 0; }
      .mw-brand--compact .mw-brand__logo { width: 28px; height: 28px; }
      .mw-brand--compact .mw-brand__version { max-width: 40px; font-size: 9px; line-height: 1.1; text-align: center; }
      .mw-brand__name { font-size: var(--mw-font-size-lg); font-weight: var(--mw-font-weight-bold); }

      .mw-nav { display: flex; flex-direction: column; gap: var(--mw-space-4); }
      .mw-nav__section { display: flex; flex-direction: column; gap: 2px; }
      .mw-nav__heading {
        margin: 0; padding: 0 var(--mw-space-3) var(--mw-space-2);
        font-size: 11px; font-weight: var(--mw-font-weight-semibold); letter-spacing: 0.06em; text-transform: uppercase; color: var(--mw-color-subtle);
      }
      .mw-nav__link {
        display: flex; align-items: center; gap: var(--mw-space-3); min-height: 40px; padding: 0 var(--mw-space-3);
        border-radius: var(--mw-radius-md); color: var(--mw-color-ink-2); font-size: var(--mw-font-size-md); font-weight: 500; text-decoration: none;
      }
      @media (pointer: coarse) { .mw-nav__link { min-height: var(--mw-touch-target); } }
      .mw-nav__link:hover { text-decoration: none; }
      @media (hover: hover) { .mw-nav__link:hover { background: var(--mw-color-surface-hover); color: var(--mw-color-ink); } }
      .mw-nav__link--active, .mw-nav__link--active:hover { background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
      .mw-nav__link mat-icon { flex: none; width: 20px; height: 20px; font-size: 20px; }
      .mw-nav__label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mw-nav__badge { flex: none; padding: 2px var(--mw-space-2); border-radius: var(--mw-radius-pill); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); color: var(--mw-color-muted); background: var(--mw-color-surface-muted); }
      .mw-nav__badge--warning { background: var(--mw-color-warning-tint); color: var(--mw-color-warning); }

      .mw-user {
        display: flex; align-items: center; gap: var(--mw-space-3); margin-top: auto; width: 100%;
        min-height: var(--mw-touch-target); padding: var(--mw-space-2) var(--mw-space-3);
        border: 0; border-top: 1px solid var(--mw-color-divider); border-radius: 0; background: transparent;
        color: var(--mw-color-ink); font: inherit; text-align: left; cursor: pointer;
      }
      .mw-user:hover { background: var(--mw-color-surface-hover); }
      .mw-user__avatar { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--mw-radius-pill); background: var(--mw-color-accent-soft); color: var(--mw-color-accent-strong); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-semibold); }
      .mw-user__text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .mw-user__name, .mw-user__email { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mw-user__name { font-size: var(--mw-font-size-md); font-weight: var(--mw-font-weight-semibold); }
      .mw-user__email { font-size: var(--mw-font-size-xs); color: var(--mw-color-muted); }
      .mw-user__chevron { flex: none; color: var(--mw-color-subtle); }

      .mw-main { min-width: 0; display: flex; flex-direction: column; }
      .mw-topbar {
        position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: var(--mw-space-3);
        box-sizing: border-box; min-height: var(--mw-topbar-height); padding: var(--mw-space-3) var(--mw-space-6);
        padding-left: max(var(--mw-space-6), env(safe-area-inset-left)); padding-right: max(var(--mw-space-6), env(safe-area-inset-right));
        background: var(--mw-color-surface); border-bottom: 1px solid var(--mw-color-border);
      }
      .mw-shell--phone .mw-topbar { gap: var(--mw-space-2); padding: var(--mw-space-2) max(var(--mw-space-3), env(safe-area-inset-right)) var(--mw-space-2) max(var(--mw-space-3), env(safe-area-inset-left)); padding-top: max(var(--mw-space-2), env(safe-area-inset-top)); }
      .mw-topbar__grow { flex: 1 1 0; }
      .mw-topbar__warehouse { flex: 0 1 auto; min-width: 0; }
      .mw-icon-btn { flex: none; display: grid; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target); border: 0; border-radius: var(--mw-radius-md); background: transparent; color: var(--mw-color-muted); cursor: pointer; }
      .mw-icon-btn:hover { background: var(--mw-color-surface-hover); color: var(--mw-color-ink); }

      .mw-search {
        flex: 1 1 360px; max-width: 640px; min-width: 0; display: flex; align-items: center; gap: var(--mw-space-2);
        height: var(--mw-touch-target); padding: 0 var(--mw-space-3); box-sizing: border-box;
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface-muted);
      }
      .mw-search:focus-within { border-color: var(--mw-color-accent); background: var(--mw-color-surface); }
      .mw-search__icon { flex: none; color: var(--mw-color-subtle); }
      .mw-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--mw-color-ink); font: 400 15px var(--mw-font-family); }
      .mw-search input::-webkit-search-cancel-button { cursor: pointer; }
      .mw-search__kbd { flex: none; padding: 2px 6px; border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-sm); color: var(--mw-color-muted); font: 500 var(--mw-font-size-xs) var(--mw-font-family); }

      .mw-add {
        flex: none; display: inline-flex; align-items: center; gap: var(--mw-space-2); height: 40px; padding: 0 var(--mw-space-4);
        border: 0; border-radius: var(--mw-radius-md); background: var(--mw-color-accent); color: var(--mw-color-on-accent);
        font: var(--mw-font-weight-semibold) var(--mw-font-size-md) var(--mw-font-family); cursor: pointer;
      }
      .mw-add:hover { background: var(--mw-color-accent-strong); }

      .mw-account { display: grid; gap: 2px; max-width: 280px; padding: var(--mw-space-3) var(--mw-space-4); overflow-wrap: anywhere; border-bottom: 1px solid var(--mw-color-divider); }
      .mw-account span { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }

      main.shell-content { flex: 1; min-width: 0; outline: none; }
      .mw-shell--phone main.shell-content { padding-bottom: calc(var(--mw-tabbar-height) + env(safe-area-inset-bottom)); }

      .mw-tabbar {
        position: fixed; inset: auto 0 0 0; z-index: 10; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
        min-height: var(--mw-tabbar-height); padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
        background: var(--mw-color-surface); border-top: 1px solid var(--mw-color-border);
      }
      .mw-tab {
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; min-height: var(--mw-tabbar-height);
        color: var(--mw-color-muted); font-size: 11px; font-weight: var(--mw-font-weight-semibold); text-decoration: none;
      }
      .mw-tab:hover { text-decoration: none; }
      @media (hover: hover) { .mw-tab:hover { color: var(--mw-color-ink); } }
      .mw-tab--active { color: var(--mw-color-accent); }
      .mw-tab__icon { position: relative; display: grid; place-items: center; }
      .mw-tab__label { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mw-tab__badge { position: absolute; top: -4px; left: 14px; min-width: 16px; padding: 0 4px; border-radius: var(--mw-radius-pill); background: var(--mw-color-warning-tint); color: var(--mw-color-warning); font-size: 10px; line-height: 16px; text-align: center; }
      .mw-tab--scan .mw-tab__icon { width: 48px; height: 48px; margin-top: -20px; border-radius: var(--mw-radius-pill); background: var(--mw-color-accent); color: var(--mw-color-on-accent); box-shadow: var(--mw-shadow-md); }
      .mw-tab--scan.mw-tab--active .mw-tab__icon { background: var(--mw-color-accent-strong); }
    `,
  ],
})
export class ShellComponent {
  private readonly warehouseService = inject(WarehouseService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly navCounts = inject(NavCountsService);
  private readonly session = inject(ShellSessionService);
  readonly pwaService = inject(PwaService);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly layout = signal<ShellLayout>('desktop');
  readonly drawerOpen = signal(false);
  readonly searchTerm = signal('');
  readonly selectedWarehouseId = this.warehouseService.selectedWarehouseId;
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;
  readonly currentUser = this.authService.currentUser;
  readonly sections = computed(() => navSectionsFor(this.isAdministrator()));
  readonly tabs: NavEntry[] = TAB_ORDER.map((id) => NAV_ENTRIES.find((entry) => entry.id === id)!);
  readonly addActions = ADD_ACTIONS;
  readonly shortcutHint = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K';

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly moreActive = computed(() => {
    const path = this.currentUrl().split(/[?#]/)[0];
    return path === '/app/more' || !this.tabs.some((tab) => path === tab.route || path.startsWith(`${tab.route}/`));
  });

  constructor() {
    const notificationService = inject(NotificationService);
    const updatedVersion = this.pwaService.consumePendingReloadSuccess();
    if (updatedVersion) {
      notificationService.success(`App actualizada correctamente a la versión ${updatedVersion}.`);
    }
    if (this.authService.isLoggedIn() && !this.currentUser()) {
      this.authService.me().subscribe({ error: () => undefined });
    }

    const breakpoints = inject(BreakpointObserver);
    breakpoints
      .observe([DESKTOP_QUERY, PHONE_QUERY])
      .pipe(takeUntilDestroyed())
      .subscribe((state) => {
        this.layout.set(state.breakpoints[DESKTOP_QUERY] ? 'desktop' : state.breakpoints[PHONE_QUERY] ? 'phone' : 'tablet');
        this.drawerOpen.set(false);
      });

    // Name and role come from overview() on every authenticated route, and again on each warehouse change.
    effect(() => {
      this.selectedWarehouseId();
      untracked(() => this.navCounts.requestRefresh());
    });
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => {
        this.navCounts.refreshIfStale();
        const q = this.router.parseUrl(this.router.url).queryParamMap.get('q');
        if (this.router.url.startsWith('/app/home') && q !== null) this.searchTerm.set(q);
      });
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    if (isEditableTarget(event.target)) return;
    const input = this.searchInput()?.nativeElement;
    if (!input) return;
    event.preventDefault();
    input.focus();
    input.select();
  }

  badgeOf(entry: NavEntry): number | null {
    if (!entry.badge) return null;
    const value = this.navCounts.counts()[entry.badge as NavBadgeSource];
    return value ? value : null;
  }

  badgeLabel(entry: NavEntry, count: number): string {
    if (entry.badge === 'batches') return count === 1 ? '1 lote abierto' : `${count} lotes abiertos`;
    return count === 1 ? '1 elemento' : `${count} elementos`;
  }

  userLabel(): string {
    const user = this.currentUser();
    return user?.display_name || user?.email || 'Mi perfil';
  }

  userInitials(): string {
    return initialsOf(this.userLabel());
  }

  search(): void {
    const q = this.searchTerm().trim();
    void this.router.navigate(['/app/home'], { queryParams: q ? { q } : {} });
  }

  closeDrawer(): void {
    if (this.layout() === 'tablet') this.drawerOpen.set(false);
  }

  focusMain(event: Event): void {
    event.preventDefault();
    (this.host.nativeElement.querySelector('#mw-main') as HTMLElement | null)?.focus();
  }

  logout(): void {
    this.session.logout();
  }
}
