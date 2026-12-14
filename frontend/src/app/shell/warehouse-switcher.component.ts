import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';

import { WarehouseService } from '../services/warehouse.service';
import { MwBottomSheetComponent } from '../ui/bottom-sheet.component';
import { MwSkeletonComponent } from '../ui/skeleton.component';
import { NavCountsService } from './nav-counts.service';
import { ROLE_LABELS, initialsOf } from './navigation';
import { ShellSessionService } from './shell-session.service';

/** Active warehouse with the person's real role, and the switcher to the other warehouses. */
@Component({
  selector: 'mw-warehouse-switcher',
  standalone: true,
  imports: [NgTemplateOutlet, MatIconModule, MatMenuModule, RouterLink, MwBottomSheetComponent, MwSkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!selectedId() || (contextLoaded() && !name())) {
      <a class="mw-wh mw-wh--empty" routerLink="/app/warehouses">
        <span class="mw-wh__avatar" aria-hidden="true"><mat-icon>add</mat-icon></span>
        <span class="mw-wh__text"><span class="mw-wh__name">Elegir o crear almacén</span></span>
      </a>
    } @else if (!name()) {
      <div class="mw-wh mw-wh--loading"><mw-skeleton [lines]="2" label="Cargando almacén" /></div>
    } @else {
      @if (useSheet()) {
        <button type="button" class="mw-wh" [class.mw-wh--compact]="compact()" [attr.aria-label]="triggerLabel()" (click)="sheetOpen.set(true)">
          <ng-container *ngTemplateOutlet="block" />
        </button>
        <mw-bottom-sheet [open]="sheetOpen()" label="Cambiar de almacén" (closed)="sheetOpen.set(false)">
          <h2 class="mw-wh-list__title">Cambiar de almacén</h2>
          <ul class="mw-wh-list" role="list">
            @for (warehouse of warehouses(); track warehouse.id) {
              <li>
                <button type="button" class="mw-wh-list__option" [attr.aria-current]="warehouse.id === selectedId() ? 'true' : null" (click)="choose(warehouse.id)">
                  <span class="mw-wh__avatar" aria-hidden="true">{{ initials(warehouse.name) }}</span>
                  <span class="mw-wh__text"><span class="mw-wh__name">{{ warehouse.name }}</span><span class="mw-wh__role">{{ roleLabel(warehouse.role) }}</span></span>
                  @if (warehouse.id === selectedId()) { <mat-icon aria-hidden="true">check</mat-icon> }
                </button>
              </li>
            }
          </ul>
          <a class="mw-wh-list__manage" routerLink="/app/warehouses" (click)="sheetOpen.set(false)">Gestionar almacenes</a>
        </mw-bottom-sheet>
      } @else {
        <button type="button" class="mw-wh" [class.mw-wh--compact]="compact()" [attr.aria-label]="triggerLabel()" [matMenuTriggerFor]="menu">
          <ng-container *ngTemplateOutlet="block" />
        </button>
        <mat-menu #menu="matMenu" class="mw-wh-menu">
          @for (warehouse of warehouses(); track warehouse.id) {
            <button mat-menu-item type="button" [attr.aria-current]="warehouse.id === selectedId() ? 'true' : null" (click)="choose(warehouse.id)">
              <mat-icon>{{ warehouse.id === selectedId() ? 'check' : 'warehouse' }}</mat-icon>
              <span>{{ warehouse.name }} · {{ roleLabel(warehouse.role) }}</span>
            </button>
          }
          <a mat-menu-item routerLink="/app/warehouses"><mat-icon>tune</mat-icon><span>Gestionar almacenes</span></a>
        </mat-menu>
      }
    }

    <ng-template #block>
      <span class="mw-wh__avatar" aria-hidden="true">{{ initials(name()) }}</span>
      <span class="mw-wh__text">
        <span class="mw-wh__name">{{ name() }}</span>
        <span class="mw-wh__role">{{ role() }}</span>
      </span>
      <mat-icon class="mw-wh__chevron" aria-hidden="true">unfold_more</mat-icon>
    </ng-template>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-wh {
        display: flex;
        align-items: center;
        gap: var(--mw-space-3);
        width: 100%;
        min-height: var(--mw-touch-target);
        padding: var(--mw-space-2) var(--mw-space-3);
        border: 1px solid var(--mw-color-border);
        border-radius: var(--mw-radius-lg);
        background: var(--mw-color-surface-muted);
        color: var(--mw-color-ink);
        font: inherit;
        text-align: left;
        text-decoration: none;
        cursor: pointer;
        box-sizing: border-box;
      }
      .mw-wh:hover { background: var(--mw-color-surface-hover); text-decoration: none; }
      .mw-wh--loading { cursor: default; }
      .mw-wh--compact { border: 0; background: transparent; padding: var(--mw-space-1) var(--mw-space-2); }
      .mw-wh__avatar {
        flex: none;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        border-radius: var(--mw-radius-sm);
        background: var(--mw-color-accent-tint);
        color: var(--mw-color-accent);
        font-size: var(--mw-font-size-sm);
        font-weight: var(--mw-font-weight-bold);
      }
      .mw-wh__avatar mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .mw-wh__text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .mw-wh__name, .mw-wh__role { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mw-wh__name { font-size: var(--mw-font-size-md); font-weight: var(--mw-font-weight-semibold); }
      .mw-wh__role { font-size: var(--mw-font-size-xs); color: var(--mw-color-muted); }
      .mw-wh__chevron { flex: none; color: var(--mw-color-subtle); width: 18px; height: 18px; font-size: 18px; }
      .mw-wh-list__title { margin: 0 0 var(--mw-space-3); font-size: var(--mw-font-size-lg); }
      .mw-wh-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--mw-space-1); }
      .mw-wh-list__option {
        display: flex; align-items: center; gap: var(--mw-space-3); width: 100%;
        min-height: var(--mw-touch-target); padding: var(--mw-space-2) var(--mw-space-3);
        border: 0; border-radius: var(--mw-radius-md); background: transparent; color: var(--mw-color-ink);
        font: inherit; text-align: left; cursor: pointer;
      }
      .mw-wh-list__option[aria-current='true'] { background: var(--mw-color-accent-tint); }
      .mw-wh-list__manage { display: inline-flex; align-items: center; min-height: var(--mw-touch-target); margin-top: var(--mw-space-2); padding: 0 var(--mw-space-3); font-weight: var(--mw-font-weight-semibold); }
    `,
  ],
})
export class WarehouseSwitcherComponent {
  private readonly warehouseService = inject(WarehouseService);
  private readonly session = inject(ShellSessionService);
  private readonly navCounts = inject(NavCountsService);

  /** Uses a bottom sheet instead of a menu (mobile). */
  readonly useSheet = input(false);
  /** Borderless variant for the mobile top bar. */
  readonly compact = input(false);

  readonly sheetOpen = signal(false);
  readonly selectedId = this.warehouseService.selectedWarehouseId;
  readonly warehouses = this.warehouseService.warehouses;
  readonly name = this.warehouseService.selectedWarehouseName;
  readonly role = computed(() => {
    const role = this.warehouseService.selectedWarehouseRole();
    return role ? ROLE_LABELS[role] : '';
  });
  readonly triggerLabel = computed(() => `Almacén ${this.name()}, ${this.role()}. Cambiar de almacén`);
  readonly contextLoaded = this.navCounts.contextLoaded;

  initials(text: string | null): string {
    return initialsOf(text);
  }

  roleLabel(role: keyof typeof ROLE_LABELS): string {
    return ROLE_LABELS[role];
  }

  choose(warehouseId: string): void {
    this.sheetOpen.set(false);
    if (warehouseId !== this.selectedId()) this.session.switchWarehouse(warehouseId);
  }
}
