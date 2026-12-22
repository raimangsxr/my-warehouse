import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { APPLICATION_ORIGIN } from '../core/application-origin';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxTreeNode } from '../services/box.service';
import { readRecentScans } from '../services/recent-scans';
import { ScanComponent, describeBox, normalizeQrIdentifier } from './scan.component';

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
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders([{ provide: APPLICATION_ORIGIN, useValue: 'https://warehouse.example' }]),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock(params, query) },
      ],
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

  it('verifies a destination by manual code, reports a wrong box and returns to the guide', async () => {
    const fixture = await setup({}, {
      verifyDestination: 'destination', expectedName: 'Caja destino', expectedCode: 'DST1', planId: 'plan-1',
    });
    expect(fixture.nativeElement.querySelector('.scan__title')?.textContent).toContain('Verificar destino');
    expect(fixture.nativeElement.querySelector('.scan__subtitle')?.textContent).toContain('Caja destino');

    submit(fixture, 'EST1');
    httpMock.expectOne(`${API}/boxes/resolve/EST1`).flush({ box_id: 'other-warehouse-box', warehouse_id: 'wh-2', short_code: 'EST1', name: 'Estantería' });
    httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-2/boxes/tree`).flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.scan__verify-wrong')?.textContent).toContain('Esperada: Caja destino · código DST1');
    expect(localStorage.getItem('mw_selected_warehouse_id')).toBe('wh-1');

    submit(fixture, 'DST1');
    httpMock.expectOne(`${API}/boxes/resolve/DST1`).flush({ box_id: 'destination', warehouse_id: 'wh-1', short_code: 'DST1', name: 'Caja destino' });
    httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-1/boxes/tree`).flush(TREE);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.scan__verify-ok')?.textContent).toContain('Destino verificado');
    expect(fixture.nativeElement.querySelector('.scan__result-actions a')?.getAttribute('href')).toBe('/app/reorganization/plan-1?verifiedDestination=destination');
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
    expect(fixture.componentInstance.errorMessage()).toContain('No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes');
  });

  it('resolves a legacy token and a same-origin HTTPS label URL through the manual form', async () => {
    const fixture = await setup();
    submit(fixture, 'qr-box-garaje');
    httpMock.expectOne(`${API}/boxes/resolve/qr-box-garaje`).flush({ box_id: 'garaje', warehouse_id: 'wh-1', short_code: 'GAR', name: 'Garaje' });
    httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-1/boxes/tree`).flush(TREE);

    submit(fixture, 'https://warehouse.example/app/scan/qr-box-cocina');
    httpMock.expectOne(`${API}/boxes/resolve/qr-box-cocina`).flush({ box_id: 'cocina', warehouse_id: 'wh-1', short_code: 'COC3', name: 'Cocina' });
    httpMock.expectOne((req) => req.url === `${API}/warehouses/wh-1/boxes/tree`).flush(TREE);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.scan__result')?.textContent).toContain('Caja encontrada · COC3');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('rejects a foreign QR URL without sending it to the API or following it', async () => {
    const fixture = await setup();
    submit(fixture, 'https://attacker.example/app/scan/qr-box-cocina');
    fixture.detectChanges();

    httpMock.expectNone(() => true);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('El QR no es válido');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('opens the box directly from a QR link', async () => {
    await setup({ qrToken: 'qr-herr' });
    httpMock.expectOne(`${API}/boxes/resolve/qr-herr`).flush({ box_id: 'herr', warehouse_id: 'wh-1', short_code: 'HERR', name: 'Herramientas' });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/boxes/herr');
  });

  it('resolves a deep link without a selected warehouse and selects the authorized box warehouse', async () => {
    localStorage.removeItem('mw_selected_warehouse_id');
    await setup({ qrToken: 'qr-estanteria' });
    httpMock.expectOne(`${API}/boxes/resolve/qr-estanteria`).flush({
      box_id: 'estanteria', warehouse_id: 'wh-2', short_code: 'EST1', name: 'Estantería',
    });

    expect(localStorage.getItem('mw_selected_warehouse_id')).toBe('wh-2');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/boxes/estanteria');
  });

  it.each([
    [403, 'No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes.'],
    [404, 'Código o QR no válido, o caja no encontrada.'],
  ])('shows a safe error for a deep link rejected with HTTP %s', async (status, message) => {
    const fixture = await setup({ qrToken: 'qr-private-box' });
    httpMock.expectOne(`${API}/boxes/resolve/qr-private-box`).flush('', { status, statusText: 'Lookup failed' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(fixture.nativeElement.querySelector('.scan__result')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Caja privada');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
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

describe('normalizeQrIdentifier', () => {
  const origin = 'https://warehouse.example';

  it('keeps old tokens and extracts a once-decoded token from a new same-origin URL', () => {
    expect(normalizeQrIdentifier('  qr-old-token  ', origin)).toBe('qr-old-token');
    expect(normalizeQrIdentifier('https://warehouse.example/app/scan/qr-new-token', origin)).toBe('qr-new-token');
    expect(normalizeQrIdentifier('https://warehouse.example/app/scan/qr%252Ftoken', origin)).toBe('qr%2Ftoken');
  });

  it.each([
    'http://warehouse.example/app/scan/token',
    'https://attacker.example/app/scan/token',
    'https://warehouse.example/app/boxes/token',
    'https://warehouse.example/app/scan/token?next=/app/boxes',
    'https://warehouse.example/app/scan/token#fragment',
    '/app/scan/token',
    'https://warehouse.example/app/scan/%E0%A4%A',
  ])('rejects unsupported URL %s', (value) => {
    expect(normalizeQrIdentifier(value, origin)).toBeNull();
  });

  it('rejects HTTPS label URLs when the current app origin is HTTP', () => {
    expect(normalizeQrIdentifier('https://warehouse.example/app/scan/token', 'http://127.0.0.1:4300')).toBeNull();
  });
});

describe('describeBox', () => {
  it('gives the path above the box and its recursive item count', () => {
    expect(describeBox(TREE, 'herr')).toEqual({ path: 'Garaje', items: 2 });
    expect(describeBox(TREE, 'garaje')).toEqual({ path: 'Sin caja superior', items: 3 });
    expect(describeBox(TREE, 'missing')).toBeNull();
  });
});
