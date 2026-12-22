import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { NotificationService } from '../services/notification.service';
import { SyncConflict, SyncService } from '../services/sync.service';
import { ConflictsComponent } from './conflicts.component';

const conflict = (): SyncConflict => ({
  id: 'conflict-1',
  warehouse_id: 'wh-test',
  command_id: 'cmd-1',
  entity_type: 'item',
  entity_id: 'item-1',
  base_version: 1,
  server_version: 2,
  client_payload: { name: 'Hammer' },
  status: 'open',
  created_at: '2026-01-01T00:00:00.000Z',
  resolved_at: null
});

describe('ConflictsComponent', () => {
  let syncService: SyncService;
  let notificationService: NotificationService;

  beforeEach(async () => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');

    await TestBed.configureTestingModule({
      imports: [ConflictsComponent],
      providers: provideCommonTestProviders()
    }).compileComponents();

    syncService = TestBed.inject(SyncService);
    notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');
    vi.spyOn(notificationService, 'error');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads conflicts on init', async () => {
    vi.spyOn(syncService, 'pull').mockResolvedValue({ changes: [], conflicts: [conflict()], last_seq: 1 });
    vi.spyOn(syncService, 'listConflicts').mockResolvedValue([conflict()]);

    const fixture = TestBed.createComponent(ConflictsComponent);
    await fixture.componentInstance.reload();

    expect(fixture.componentInstance.conflicts).toHaveLength(1);
  });

  it('resolves conflict keeping server version', async () => {
    vi.spyOn(syncService, 'pull').mockResolvedValue({ changes: [], conflicts: [], last_seq: 2 });
    vi.spyOn(syncService, 'listConflicts')
      .mockResolvedValueOnce([conflict()])
      .mockResolvedValueOnce([]);
    vi.spyOn(syncService, 'resolveConflict').mockResolvedValue(undefined);

    const fixture = TestBed.createComponent(ConflictsComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    await component.resolve(conflict(), 'keep_server');

    expect(syncService.resolveConflict).toHaveBeenCalledWith('wh-test', 'conflict-1', 'keep_server');
    expect(notificationService.success).toHaveBeenCalled();
    expect(component.conflicts).toHaveLength(0);
  });

  it('only offers discard for an item transferred out', async () => {
    const fixture = TestBed.createComponent(ConflictsComponent);
    fixture.componentInstance.conflictList.set([{ ...conflict(), reason: 'transferred' }]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.cf__transfer-reason')?.textContent).toContain('se trasladó a otro almacén');
    expect(Array.from(element.querySelectorAll('.cf__actions button')).map((button) => button.textContent?.trim())).toEqual([
      'Descartar',
    ]);
  });
});

describe('ConflictsComponent names and changes', () => {
  it('names the item, compares the device change with the server and keeps the technical detail collapsed', async () => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
    await TestBed.configureTestingModule({ imports: [ConflictsComponent], providers: provideCommonTestProviders() }).compileComponents();
    const httpMock = TestBed.inject(HttpTestingController);
    const syncService = TestBed.inject(SyncService);
    vi.spyOn(syncService, 'pull').mockResolvedValue({ changes: [], conflicts: [], last_seq: 1 });
    vi.spyOn(syncService, 'listConflicts').mockResolvedValue([{ ...conflict(), client_payload: { name: 'Martillo grande', box_id: 'box-b' } }]);

    const fixture = TestBed.createComponent(ConflictsComponent);
    await fixture.componentInstance.reload();
    const box = (id: string, name: string) => ({ box: { id, name, parent_box_id: null, deleted_at: null }, level: 0, total_items_recursive: 0, total_boxes_recursive: 0 });
    httpMock.expectOne((request) => request.url.endsWith('/boxes/tree')).flush([box('box-a', 'Garaje'), box('box-b', 'Trastero')]);
    httpMock.expectOne((request) => request.url.endsWith('/items/item-1')).flush({ status: 404 }, { status: 404, statusText: 'Not Found' });
    await vi.waitFor(() => httpMock.expectOne((request) => request.url.endsWith('/items') && request.params.get('include_deleted') === 'true').flush([
      testItem({ id: 'item-1', name: 'Martillo', box_id: 'box-a', deleted_at: '2026-01-02T00:00:00Z' }),
    ]));
    await vi.waitFor(() => expect(fixture.componentInstance.views()[0].name).toBe('Martillo'));
    fixture.detectChanges();

    const view = fixture.componentInstance.views()[0];
    expect(view.deleted).toBe(true);
    expect(view.changes).toEqual([
      { label: 'Nombre', client: 'Martillo grande', server: 'Martillo' },
      { label: 'Caja', client: 'Trastero', server: 'Garaje' },
    ]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h2')?.textContent).toBe('Martillo');
    expect(el.querySelector('details')?.hasAttribute('open')).toBe(false);
    expect(el.querySelector('details')?.textContent).toContain('cmd-1');
    expect(Array.from(el.querySelectorAll('button')).map((button) => button.textContent?.trim())).toEqual(expect.arrayContaining(['Mantener servidor', 'Mantener cliente']));
    httpMock.verify();
  });
});
