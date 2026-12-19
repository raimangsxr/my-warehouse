import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testBox, testItem } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxItem, BoxTreeNode } from '../services/box.service';
import {
  ReorganizationGroup,
  ReorganizationPlan,
  ReorganizationStep,
  ReorganizationSuggestion,
  ReorganizationSuggestionsResponse,
} from '../services/reorganization.service';
import { WarehouseService } from '../services/warehouse.service';
import { ReorganizationDivideComponent } from './reorganization-divide.component';
import { ReorganizationGuideComponent } from './reorganization-guide.component';
import { ReorganizationLandingComponent } from './reorganization-landing.component';

const API = `${environment.apiBaseUrl}/warehouses/wh-test`;
const boxSummary = (id: string, name: string, shortCode: string) => ({
  id, name, short_code: shortCode, kind: 'normal' as const, is_inbound: false, deleted_at: null, path: [name], path_ids: [id],
});

function item(id: string, name: string, boxId: string): BoxItem {
  return { ...testItem({ id, name, box_id: boxId }), box_path: [boxId], box_path_ids: [boxId] } as BoxItem;
}

function step(id: string, itemId: string, name: string, status: ReorganizationStep['status'] = 'pending'): ReorganizationStep {
  return {
    id, item_id: itemId, source_box_id: 'source', destination_box_id: 'destination', item_version: 1, status,
    confirmation_id: null, group_seq: null, undo_id: null, conflict_reason: null,
    item: { id: itemId, name, photo_url: null, version: 1, box_id: 'source', deleted_at: null },
    source_box: boxSummary('source', 'Origen', 'ORI1'), destination_box: boxSummary('destination', 'Destino', 'DES1'),
    current_box: boxSummary('source', 'Origen', 'ORI1'), current_version: 1,
  };
}

function plan(steps: ReorganizationStep[], overrides: Partial<ReorganizationPlan> = {}): ReorganizationPlan {
  const pending = steps.filter((entry) => entry.status === 'pending');
  const conflicts = steps.filter((entry) => entry.status === 'conflict').length;
  const group: ReorganizationGroup = {
    id: 'source:destination', sequence: 1, source_box: boxSummary('source', 'Origen', 'ORI1'),
    destination_box: boxSummary('destination', 'Destino', 'DES1'), steps: steps.filter((entry) => ['pending', 'conflict'].includes(entry.status)), requires_staging: false,
  };
  const completed = steps.filter((entry) => ['done', 'skipped', 'excluded', 'resolved'].includes(entry.status)).length;
  return {
    id: 'plan-1', warehouse_id: 'wh-test', request_id: 'request-12345678', status: 'active',
    source_box: boxSummary('source', 'Origen', 'ORI1'), destination_box: boxSummary('destination', 'Destino', 'DES1'),
    version: 1, created_by: 'admin', closed_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    groups: group.steps.length ? [group] : [], steps,
    progress: { total_steps: steps.length, completed_steps: completed, remaining_steps: pending.length + conflicts, percent: steps.length ? Math.round((completed / steps.length) * 100) : 100 },
    summary: {
      total_steps: steps.length, moved_items: steps.filter((entry) => entry.status === 'done').length,
      omitted_items: steps.filter((entry) => ['skipped', 'resolved'].includes(entry.status)).length,
      excluded_items: steps.filter((entry) => entry.status === 'excluded').length,
      pending_items: pending.length + conflicts, conflict_items: conflicts,
    },
    can_undo: steps.some((entry) => entry.status === 'done'),
    ...overrides,
  };
}

describe('ReorganizationLandingComponent', () => {
  let http: HttpTestingController;
  beforeEach(() => localStorage.setItem('mw_selected_warehouse_id', 'wh-test'));
  afterEach(() => http?.verify());

  const suggestionResponse = (suggestions: ReorganizationSuggestion[] = []): ReorganizationSuggestionsResponse => ({
    vocabulary_version: '1',
    suggestions,
  });

  const relatedSuggestion: ReorganizationSuggestion = {
    id: 'suggestion-1',
    items: [
      { id: 'paint', name: 'Pintura', version: 2, box: boxSummary('source', 'Origen', 'ORI1'), evidence_terms: ['pintura', 'tarea:pintura'] },
      { id: 'brush', name: 'Brocha', version: 3, box: boxSummary('second', 'Segunda', 'SEC1'), evidence_terms: ['pintura'] },
      { id: 'tape', name: 'Cinta', version: 1, box: boxSummary('second', 'Segunda', 'SEC1'), evidence_terms: ['tarea:pintura'] },
    ],
    destination_box: boxSummary('source', 'Origen', 'ORI1'),
    reasons: ['Tarea relacionada: pintura', 'Término compartido: pintura'],
    confidence: 'Alta',
    transfers: 2,
    boxes_to_open: 1,
  };

  async function configureLanding() {
    await TestBed.configureTestingModule({
      imports: [ReorganizationLandingComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReorganizationLandingComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/reorganization/active`).flush(null);
    return fixture;
  }

  function flushBoxes(nodes: BoxTreeNode[] = []): void {
    http.expectOne(`${API}/boxes/tree?include_deleted=false`).flush(nodes);
  }

  it('lists normal boxes for choosing a source after confirming there is no active plan', async () => {
    const fixture = await configureLanding();
    const nodes: BoxTreeNode[] = [
      { box: testBox({ id: 'source', name: 'Garaje' }), level: 0, total_items_recursive: 3, total_boxes_recursive: 1 },
      { box: testBox({ id: 'medicine', name: 'Botiquín', kind: 'medication' }), level: 0, total_items_recursive: 2, total_boxes_recursive: 0 },
    ];
    flushBoxes(nodes);
    http.expectOne(`${API}/reorganization/suggestions`).flush(suggestionResponse());
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Garaje');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Botiquín');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No hay relaciones claras todavía');
    expect((fixture.nativeElement as HTMLElement).querySelector('a[href="/app/reorganization/divide/source"]')).toBeTruthy();
  });

  it('shows loading, empty, and retryable suggestion error states', async () => {
    const fixture = await configureLanding();
    flushBoxes();
    const element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    expect(element.textContent).toContain('Calculando sugerencias…');

    http.expectOne(`${API}/reorganization/suggestions`).flush(
      { detail: 'Unavailable' },
      { status: 503, statusText: 'Unavailable' },
    );
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('No se pudieron cargar las sugerencias');
    element.querySelector<HTMLButtonElement>('button')?.click();
    const retry = http.expectOne(`${API}/reorganization/suggestions`);
    retry.flush(suggestionResponse());
    fixture.detectChanges();
    expect(element.textContent).toContain('No hay relaciones claras todavía');
  });

  it('shows suggestion reasons, lets the administrator exclude and retarget, then opens the guide', async () => {
    const fixture = await configureLanding();
    flushBoxes([
      { box: testBox({ id: 'source', name: 'Origen', short_code: 'ORI1' }), level: 0, total_items_recursive: 2, total_boxes_recursive: 0 },
      { box: testBox({ id: 'second', name: 'Segunda', short_code: 'SEC1' }), level: 0, total_items_recursive: 2, total_boxes_recursive: 0 },
      { box: testBox({ id: 'third', name: 'Tercera', short_code: 'TER1' }), level: 0, total_items_recursive: 0, total_boxes_recursive: 0 },
    ]);
    http.expectOne(`${API}/reorganization/suggestions`).flush(suggestionResponse([relatedSuggestion]));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Confianza alta');
    expect(element.textContent).toContain('Tarea relacionada: pintura');
    expect(element.textContent).toContain('2 traslados');

    const tape = element.querySelector<HTMLInputElement>('input[aria-label="Incluir Cinta"]')!;
    tape.checked = false;
    tape.dispatchEvent(new Event('change'));
    const destination = element.querySelector<HTMLSelectElement>('#rl-destination')!;
    destination.value = 'third';
    destination.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect((element.querySelector<HTMLButtonElement>('.rl__actions button')!).disabled).toBe(false);

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    element.querySelector<HTMLButtonElement>('.rl__actions button')!.click();
    const request = http.expectOne(`${API}/reorganization/plans`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toMatchObject({
      source: 'suggestion',
      suggestion_id: 'suggestion-1',
      destination_box_id: 'third',
      items: [
        { item_id: 'paint', box_id: 'source', version: 2 },
        { item_id: 'brush', box_id: 'second', version: 3 },
      ],
    });
    request.flush(plan([step('step-1', 'paint', 'Pintura')]));
    expect(navigate).toHaveBeenCalledWith(['/app/reorganization', 'plan-1']);
  });

  it('labels keyboard-operable controls and provides touch-sized actions', async () => {
    const fixture = await configureLanding();
    flushBoxes([
      { box: testBox({ id: 'source', name: 'Origen', short_code: 'ORI1' }), level: 0, total_items_recursive: 2, total_boxes_recursive: 0 },
      { box: testBox({ id: 'second', name: 'Segunda', short_code: 'SEC1' }), level: 0, total_items_recursive: 2, total_boxes_recursive: 0 },
    ]);
    http.expectOne(`${API}/reorganization/suggestions`).flush(suggestionResponse([relatedSuggestion]));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const suggestionButton = element.querySelector<HTMLButtonElement>('.rl__suggestion')!;
    const checkbox = element.querySelector<HTMLInputElement>('#rl-detail input[type="checkbox"]')!;
    const destination = element.querySelector<HTMLSelectElement>('#rl-destination')!;
    const accept = element.querySelector<HTMLButtonElement>('.rl__actions button')!;

    suggestionButton.focus();
    expect(document.activeElement).toBe(suggestionButton);
    expect(suggestionButton.getAttribute('aria-pressed')).toBe('true');
    expect(checkbox.getAttribute('aria-label')).toBe('Incluir Pintura');
    expect(destination.labels?.[0]?.textContent).toContain('Caja de destino');
    expect(getComputedStyle(suggestionButton).minHeight).toBe('92px');
    expect(getComputedStyle(checkbox).width).toBe('24px');
    expect(getComputedStyle(accept).minHeight).toBe('44px');
  });

  it('does not create a plan when leaving the suggestion screen', async () => {
    const fixture = await configureLanding();
    flushBoxes();
    http.expectOne(`${API}/reorganization/suggestions`).flush(suggestionResponse([relatedSuggestion]));
    fixture.detectChanges();

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.rl__back')!.click();

    expect(navigate).toHaveBeenCalled();
    expect(http.match((request) => request.url.endsWith('/reorganization/plans'))).toHaveLength(0);
  });

  it('shows the active plan continuation state without requesting suggestions', async () => {
    await TestBed.configureTestingModule({
      imports: [ReorganizationLandingComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReorganizationLandingComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/reorganization/active`).flush(plan([]));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Continuar');
    expect(element.textContent).toContain('Cancelar organización');
    expect(http.match((request) => request.url.endsWith('/reorganization/suggestions'))).toHaveLength(0);
  });
});

describe('ReorganizationDivideComponent', () => {
  let http: HttpTestingController;
  beforeEach(() => localStorage.setItem('mw_selected_warehouse_id', 'wh-test'));
  afterEach(() => http?.verify());

  async function setup() {
    await TestBed.configureTestingModule({
      imports: [ReorganizationDivideComponent],
      providers: [
        provideRouter([]), ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (key: string) => key === 'boxId' ? 'source' : null } } } },
      ],
    }).compileComponents();
    TestBed.inject(WarehouseService).selectedWarehouseRole.set('administrator');
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReorganizationDivideComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/reorganization/active`).flush(null);
    http.expectOne(`${API}/boxes/source`).flush(testBox({ id: 'source', name: 'Origen' }));
    http.expectOne(`${API}/boxes/source/items`).flush([item('direct', 'Taladro', 'source'), item('nested', 'Martillo', 'child')]);
    fixture.detectChanges();
    return fixture;
  }

  it('shows only direct items and cancelling does not call the division API', async () => {
    const fixture = await setup();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Taladro');
    expect(element.textContent).not.toContain('Martillo');
    expect(element.querySelectorAll('.rd__item')).toHaveLength(1);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    element.querySelector<HTMLAnchorElement>('a[href="/app/boxes/source"]')!.click();
    expect(navigate).toHaveBeenCalled();
    expect(http.match((request) => request.url.endsWith('/reorganization/divisions'))).toHaveLength(0);
  });

  it('submits the selected direct items with the new sibling box details', async () => {
    const fixture = await setup();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const component = fixture.componentInstance;
    component.name.set('Caja nueva');
    component.physicalLocation.set('Estante 4');
    component.toggleItem('direct');
    component.createPlan();
    const request = http.expectOne(`${API}/reorganization/divisions`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toMatchObject({ source_box_id: 'source', name: 'Caja nueva', physical_location: 'Estante 4', item_ids: ['direct'] });
    request.flush(plan([step('step-1', 'direct', 'Taladro')]));
  });

  it('prevents an over-limit selection before any request is sent', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    component.name.set('Caja nueva');
    component.items.set(Array.from({ length: 201 }, (_, index) => item(`item-${index}`, `Artículo ${index}`, 'source')));
    component.selectedIds.set(new Set(component.items().map((entry) => entry.id)));
    fixture.detectChanges();
    component.createPlan();
    expect(http.match((request) => request.url.endsWith('/reorganization/divisions'))).toHaveLength(0);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Reduce la selección a 200 artículos o menos.');
  });
});

describe('ReorganizationGuideComponent', () => {
  let http: HttpTestingController;
  beforeEach(() => localStorage.setItem('mw_selected_warehouse_id', 'wh-test'));
  afterEach(() => http?.verify());

  async function setup(initial: ReorganizationPlan) {
    const params = { get: (key: string) => key === 'planId' ? 'plan-1' : null };
    const query = { get: (_key: string) => null };
    await TestBed.configureTestingModule({
      imports: [ReorganizationGuideComponent],
      providers: [
        provideRouter([]), ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: params, queryParamMap: query }, paramMap: of(params), queryParamMap: of(query) } },
      ],
    }).compileComponents();
    TestBed.inject(WarehouseService).selectedWarehouseRole.set('administrator');
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReorganizationGuideComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/reorganization/plans/plan-1`).flush(initial);
    http.expectOne(`${API}/boxes/tree?include_deleted=false`).flush([]);
    fixture.detectChanges();
    return fixture;
  }

  it('checks group items by default, sends only checked steps, and announces the result', async () => {
    const initial = plan([step('step-1', 'item-1', 'Taladro'), step('step-2', 'item-2', 'Martillo')]);
    const fixture = await setup(initial);
    const component = fixture.componentInstance;
    expect(component.selectedStepIds().size).toBe(2);
    component.toggleStep('step-2');
    component.confirmGroup(initial.groups[0]);
    const request = http.expectOne(`${API}/reorganization/plans/plan-1/confirmations`);
    expect(request.request.body.selected_step_ids).toEqual(['step-1']);
    const updated = plan([
      { ...step('step-1', 'item-1', 'Taladro', 'done'), item_version: 2, group_seq: 1 },
      step('step-2', 'item-2', 'Martillo'),
    ]);
    request.flush({ confirmation_id: request.request.body.confirmation_id, applied_step_ids: ['step-1'], conflict_step_ids: [], pending_step_ids: ['step-2'], idempotent_replay: false, plan: updated });
    fixture.detectChanges();
    expect(component.plan()?.summary.moved_items).toBe(1);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('1 artículos trasladados.');
    expect(component.selectedStepIds().has('step-2')).toBe(false);
  });

  it('checks the server after a network failure and retries only after a 404 with the same id', async () => {
    const initial = plan([step('step-1', 'item-1', 'Taladro')]);
    const fixture = await setup(initial);
    fixture.componentInstance.confirmGroup(initial.groups[0]);
    const first = http.expectOne(`${API}/reorganization/plans/plan-1/confirmations`);
    const confirmationId = first.request.body.confirmation_id;
    first.error(new ProgressEvent('network error'));
    http.expectOne(`${API}/reorganization/plans/plan-1/confirmations/${confirmationId}`).flush({ detail: 'Not found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Por comprobar');
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
      .find((button) => button.textContent?.includes('Reintentar confirmación'))?.click();
    const retry = http.expectOne(`${API}/reorganization/plans/plan-1/confirmations`);
    expect(retry.request.body.confirmation_id).toBe(confirmationId);
    retry.flush({ confirmation_id: confirmationId, applied_step_ids: [], conflict_step_ids: ['step-1'], pending_step_ids: [], idempotent_replay: false, plan: plan([{ ...step('step-1', 'item-1', 'Taladro', 'conflict'), conflict_reason: 'Versión cambiada' }]) });
  });

  it('shows an HTTP rejection directly and does not treat it as an uncertain network result', async () => {
    const initial = plan([step('step-1', 'item-1', 'Taladro')]);
    const fixture = await setup(initial);
    fixture.componentInstance.confirmGroup(initial.groups[0]);
    http.expectOne(`${API}/reorganization/plans/plan-1/confirmations`).flush({ detail: 'Plan changed' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('El plan cambió antes de confirmar');
    http.expectNone((request) => request.url.includes('/confirmations/'));
  });

  it('shows conflicts separately from pending items and offers a resolution action', async () => {
    const conflicted = { ...step('step-1', 'item-1', 'Taladro', 'conflict'), conflict_reason: 'El artículo cambió.' };
    const fixture = await setup(plan([conflicted]));
    const component = fixture.componentInstance;
    expect(component.selectedStepIds().size).toBe(0);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Pasos en conflicto');
    component.updateStep(conflicted, { action: 'accept_location' });
    const request = http.expectOne(`${API}/reorganization/plans/plan-1/steps/step-1`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ action: 'accept_location' });
    request.flush(plan([{ ...conflicted, status: 'resolved' }]));
  });

  it('keeps the selected destination visible and submits it for a pending step', async () => {
    const initial = plan([step('step-1', 'item-1', 'Taladro')]);
    const fixture = await setup(initial);
    const component = fixture.componentInstance;
    const destination = testBox({ id: 'destination', name: 'Destino', short_code: 'DES1' });
    const alternate = testBox({ id: 'alternate', name: 'Trastero', short_code: 'TRA1' });
    component.boxes.set([
      { box: destination, level: 0, total_items_recursive: 0, total_boxes_recursive: 0 },
      { box: alternate, level: 0, total_items_recursive: 0, total_boxes_recursive: 0 },
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const select = element.querySelector<HTMLSelectElement>('#target-step-1')!;
    expect(select.value).toBe('destination');
    select.value = 'alternate';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(select.value).toBe('alternate');

    element.querySelector<HTMLButtonElement>('.rg__retarget button')!.click();
    const request = http.expectOne(`${API}/reorganization/plans/plan-1/steps/step-1`);
    expect(request.request.body).toEqual({ action: 'retarget', destination_box_id: 'alternate' });
    request.flush(plan([{ ...initial.steps[0], destination_box_id: 'alternate', destination_box: boxSummary('alternate', 'Trastero', 'TRA1') }]));
  });

  it('shows the saved summary for a completed plan', async () => {
    const fixture = await setup(plan([], { status: 'completed' }));
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('#rg-closed-title')?.textContent).toContain('Organización cerrada');
    expect(element.textContent).toContain('0 artículos trasladados · 0 omitidos · 0 excluidos.');
    expect(element.querySelector('button')).toBeNull();
  });
});
