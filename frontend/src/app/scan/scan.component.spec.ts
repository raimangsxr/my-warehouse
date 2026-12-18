import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxTreeNode } from '../services/box.service';
import { readRecentScans } from '../services/recent-scans';
import { ScanComponent, describeBox } from './scan.component';

const API = environment.apiBaseUrl;

function node(id: string, name: string, parent: string | null, level: number, items: number): BoxTreeNode {
  return {
    box: {
      id,
      warehouse_id: 'wh-1',
      parent_box_id: parent,
      name,
      description: null,
      physical_location: null,
      short_code: id.toUpperCase(),
      qr_token: `qr-${id}`,
      is_inbound: false,
      kind: 'normal',
      version: 1,
      created_at: '',
      updated_at: '',
      deleted_at: null,
    },
    level,
    total_items_recursive: items,
    total_boxes_recursive: 0,
  };
}

const TREE = [node('garaje', 'Garaje', null, 0, 3), node('herr', 'Herramientas', 'garaje', 1, 2)];

describe('ScanComponent', () => {
  let httpMock: HttpTestingController;
  let router: Router;

  async function setup(params: Record<string, string> = {}, query: Record<string, string> = {}) {
    await TestBed.configureTestingModule({
      imports: [ScanComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders(), { provide: ActivatedRoute, useValue: createActivatedRouteMock(params, query) }],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ScanComponent);
    fixture.detectChanges();
    return fixture;
  }

  function submit(fixture: Awaited<ReturnType<typeof setup>>, code: string) {
    const input = fixture.nativeElement.querySelector('.scan__input') as HTMLInputElement;
    input.value = code;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('form.scan__manual') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('mw_selected_warehouse_id', 'wh-1');
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('shows the box found with its path, items and direct actions, without leaving the page', async () => {
    const fixture = await setup();
    submit(fixture, 'herr');
    httpMock.expectOne(`${API}/boxes/resolve/herr`).flush({ box_id: 'herr', warehouse_id: 'wh-1', short_code: 'HERR', name: 'Herramientas' });
    httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-1/boxes/tree`).flush(TREE);
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.scan__result') as HTMLElement;
    expect(card.textContent).toContain('Caja encontrada · HERR');
    expect(card.textContent).toContain('Herramientas');
    expect(card.textContent).toContain('Garaje');
    expect(card.textContent).toContain('2 artículos');
    const links = Array.from(card.querySelectorAll('a')) as HTMLAnchorElement[];
    expect(links.map((link) => link.textContent?.trim())).toEqual(['Abrir caja', 'Nuevo lote aquí']);
    expect(links[0].getAttribute('href')).toBe('/app/boxes/herr');
    expect(links[1].getAttribute('href')).toBe('/app/batches?boxId=herr&lockBox=1');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('switches to the warehouse of a box from another one and says so', async () => {
    const fixture = await setup();
    submit(fixture, 'EST1');
    httpMock.expectOne(`${API}/boxes/resolve/EST1`).flush({ box_id: 'est', warehouse_id: 'wh-2', short_code: 'EST1', name: 'Estantería' });
    httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-2/boxes/tree`).flush([]);
    fixture.detectChanges();

    expect(localStorage.getItem('mw_selected_warehouse_id')).toBe('wh-2');
    expect(fixture.nativeElement.querySelector('.scan__result-switch')?.textContent).toContain('Has cambiado al almacén');
  });

  it('explains a code that matches no box and stays on the page', async () => {
    const fixture = await setup();
    submit(fixture, 'NOPE');
    httpMock.expectOne(`${API}/boxes/resolve/NOPE`).flush('Not Found', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('no válido');
    expect(fixture.nativeElement.querySelector('.scan__result')).toBeNull();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('maps 403 and 409 to their messages', async () => {
    const fixture = await setup();
    submit(fixture, 'X');
    httpMock.expectOne(`${API}/boxes/resolve/X`).flush('', { status: 409, statusText: 'Conflict' });
    expect(fixture.componentInstance.errorMessage()).toContain('varias cajas');
    fixture.componentInstance.resolveManualIdentifier();
    httpMock.expectOne(`${API}/boxes/resolve/X`).flush('', { status: 403, statusText: 'Forbidden' });
    expect(fixture.componentInstance.errorMessage()).toContain('No tienes acceso');
  });

  it('opens the box directly from a QR link', async () => {
    await setup({ qrToken: 'qr-herr' });
    httpMock.expectOne(`${API}/boxes/resolve/qr-herr`).flush({ box_id: 'herr', warehouse_id: 'wh-1', short_code: 'HERR', name: 'Herramientas' });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/boxes/herr');
  });

  it('opens the box directly from a ?token= link', async () => {
    await setup({}, { token: 'qr-garaje' });
    httpMock.expectOne(`${API}/boxes/resolve/qr-garaje`).flush({ box_id: 'garaje', warehouse_id: 'wh-1', short_code: 'GAR', name: 'Garaje' });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/boxes/garaje');
  });

  it('lists the boxes found before, newest first, with a link to each', async () => {
    const fixture = await setup();
    for (const [code, id] of [['GAR', 'garaje'], ['HERR', 'herr']]) {
      submit(fixture, code);
      httpMock.expectOne(`${API}/boxes/resolve/${code}`).flush({ box_id: id, warehouse_id: 'wh-1', short_code: code, name: code });
      httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-1/boxes/tree`).flush(TREE);
    }
    fixture.detectChanges();

    const links = Array.from(fixture.nativeElement.querySelectorAll('.scan__recent-link')) as HTMLAnchorElement[];
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/app/boxes/herr', '/app/boxes/garaje']);
    expect(links[0].textContent).toContain('HERR · ahora mismo');
    expect(readRecentScans('wh-1').map((entry) => entry.box_id)).toEqual(['herr', 'garaje']);
  });

  it('says to type the code when the browser cannot read QR codes', async () => {
    const fixture = await setup();
    const original = (window as { BarcodeDetector?: unknown }).BarcodeDetector;
    delete (window as { BarcodeDetector?: unknown }).BarcodeDetector;
    await fixture.componentInstance.startCameraScan();
    expect(fixture.componentInstance.errorMessage()).toContain('BarcodeDetector');
    if (original) (window as { BarcodeDetector?: unknown }).BarcodeDetector = original;
  });
});

describe('describeBox', () => {
  it('gives the path above the box and its recursive item count', () => {
    expect(describeBox(TREE, 'herr')).toEqual({ path: 'Garaje', items: 2 });
    expect(describeBox(TREE, 'garaje')).toEqual({ path: 'Sin caja superior', items: 3 });
    expect(describeBox(TREE, 'missing')).toBeNull();
  });
});
