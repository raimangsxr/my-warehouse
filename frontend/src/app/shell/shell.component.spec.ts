import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStandaloneComponent } from '../../testing/component-test-helpers';
import { environment } from '../core/environment';
import { AuthService } from '../services/auth.service';
import { WarehouseOverview, WarehouseService } from '../services/warehouse.service';
import { NavCountsService } from './nav-counts.service';
import { ShellComponent, isEditableTarget } from './shell.component';

const OVERVIEW: WarehouseOverview[] = [
  { id: 'wh-test', name: 'Casa', created_by: 'u1', created_at: '2026-01-01T00:00:00Z', role: 'administrator', open_batch_count: 2 },
  { id: 'wh-other', name: 'Trastero', created_by: 'u2', created_at: '2026-01-01T00:00:00Z', role: 'contributor', open_batch_count: 0 },
];

describe('ShellComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    vi.spyOn(NavCountsService.prototype, 'requestRefresh').mockImplementation(() => undefined);
  });

  afterEach(() => {
    httpMock?.verify();
    vi.restoreAllMocks();
  });

  async function createShell(role: 'administrator' | 'contributor' = 'administrator') {
    const fixture = await createStandaloneComponent(ShellComponent);
    httpMock = TestBed.inject(HttpTestingController);
    const warehouses = TestBed.inject(WarehouseService);
    warehouses.overview().subscribe();
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/overview`).flush(
      OVERVIEW.map((warehouse) => (warehouse.id === 'wh-test' ? { ...warehouse, role } : warehouse)),
    );
    fixture.componentInstance.layout.set('desktop');
    fixture.detectChanges();
    return fixture;
  }

  function text(fixture: { nativeElement: HTMLElement }): string {
    return fixture.nativeElement.textContent ?? '';
  }

  it('groups the sidebar into Inventario, Historial and Administración for an administrator', async () => {
    const fixture = await createShell();
    const headings = Array.from(fixture.nativeElement.querySelectorAll('.mw-nav__heading')).map((node) => (node as HTMLElement).textContent);
    expect(headings).toEqual(['Inventario', 'Historial', 'Administración']);
    const links = Array.from(fixture.nativeElement.querySelectorAll('.mw-nav__link')).map((node) => (node as HTMLElement).getAttribute('href'));
    expect(links).toEqual([
      '/app/home', '/app/boxes', '/app/batches', '/app/scan',
      '/app/activity', '/app/trash',
      '/app/members', '/app/conflicts', '/app/settings',
    ]);
  });

  it('hides Administración for a contributor', async () => {
    const fixture = await createShell('contributor');
    expect(text(fixture)).not.toContain('Administración');
    expect(text(fixture)).not.toContain('Miembros');
    expect(text(fixture)).toContain('Papelera');
  });

  it('shows the warehouse name and real role, never its id', async () => {
    const fixture = await createShell();
    const block = fixture.nativeElement.querySelector('mw-warehouse-switcher') as HTMLElement;
    expect(block.textContent).toContain('Casa');
    expect(block.textContent).toContain('Administrador');
    expect(block.textContent).not.toContain('wh-test');
  });

  it('offers only warehouse selection without an active warehouse', async () => {
    const fixture = await createShell();
    TestBed.inject(WarehouseService).clearSelectedWarehouseId();
    fixture.detectChanges();
    const links = Array.from(fixture.nativeElement.querySelectorAll('.mw-nav__link')).map((node) => (node as HTMLElement).textContent?.trim());
    expect(links).toEqual(['warehouseAlmacenes']);
    expect(text(fixture)).toContain('Elegir o crear almacén');
    expect(fixture.nativeElement.querySelector('mw-sync-indicator')).toBeNull();
  });

  it('shows badge counts with an accessible description', async () => {
    const fixture = await createShell();
    TestBed.inject(NavCountsService).counts.set({ batches: 2, trash: 3 });
    fixture.detectChanges();
    const batches = fixture.nativeElement.querySelector('a[href="/app/batches"]') as HTMLElement;
    const trash = fixture.nativeElement.querySelector('a[href="/app/trash"]') as HTMLElement;
    expect(batches.textContent).toContain('2');
    expect(batches.textContent).toContain('2 lotes abiertos');
    expect(trash.textContent).toContain('3 elementos');
  });

  it('sends the global search to Home', async () => {
    const fixture = await createShell();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture.componentInstance.searchTerm.set('  taladro ');
    fixture.componentInstance.search();
    expect(navigate).toHaveBeenCalledWith(['/app/home'], { queryParams: { q: 'taladro' } });
  });

  it('focuses the search with Ctrl+K or ⌘K but not from another field', async () => {
    const fixture = await createShell();
    const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(document.activeElement).toBe(search);
    search.blur();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
    expect(document.activeElement).toBe(search);
    search.blur();

    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    other.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(document.activeElement).toBe(other);
    other.remove();
  });

  it('recognises editable targets', () => {
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    expect(isEditableTarget(Object.assign(document.createElement('input'), { type: 'text' }))).toBe(true);
    expect(isEditableTarget(Object.assign(document.createElement('input'), { type: 'checkbox' }))).toBe(false);
    expect(isEditableTarget(document.createElement('button'))).toBe(false);
  });

  it('renders the mobile bottom tabs with Escanear and Más', async () => {
    const fixture = await createShell();
    fixture.componentInstance.layout.set('phone');
    fixture.detectChanges();
    const tabs = Array.from(fixture.nativeElement.querySelectorAll('.mw-tab')).map((node) => (node as HTMLElement).querySelector('.mw-tab__label')?.textContent);
    expect(tabs).toEqual(['Inicio', 'Cajas', 'Escanear', 'Lotes', 'Más']);
    expect(fixture.nativeElement.querySelector('.mw-sidebar')).toBeNull();
  });

  it('opens Perfil and logs out from the account menu', async () => {
    const fixture = await createShell();
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(AuthService).currentUser.set({ id: 'u1', email: 'ana@example.com', display_name: 'Ana García', default_warehouse_id: 'wh-test' });
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.mw-user') as HTMLElement).getAttribute('aria-label')).toBe('Cuenta de Ana García');

    fixture.componentInstance.logout();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
    expect(TestBed.inject(WarehouseService).getSelectedWarehouseId()).toBeNull();
  });
});
