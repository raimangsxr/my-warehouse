import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APPLICATION_ORIGIN } from '../core/application-origin';
import { environment } from '../core/environment';
import { BoxPickerService } from '../inventory/box-picker';
import { InventoryReport } from '../services/report.service';
import { exampleInventoryReport, reportItem } from '../../testing/inventory-report-fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import {
  InventoryReportComponent,
  REPORT_BODY_CLASS,
  REPORT_PHOTO_CONCURRENCY,
} from './inventory-report.component';

const WAREHOUSE = 'wh-test';
const REPORT_URL = `${environment.apiBaseUrl}/warehouses/${WAREHOUSE}/report`;
const MEDIA_WAREHOUSE = '11111111-1111-4111-8111-111111111111';
const PRIVATE_MEDIA = `${environment.apiBaseUrl}/private-media/${MEDIA_WAREHOUSE}`;

const boxScope: InventoryReport['scope'] = {
  kind: 'box',
  include_subboxes: true,
  box: { id: 'box-taller', name: 'Taller', path: ['Garaje', 'Taller'], short_code: 'TAL1', qr_token: 'qr-secret-token', kind: 'normal' },
};

describe('InventoryReportComponent', () => {
  let harness: RouterTestingHarness;
  let httpMock: HttpTestingController;
  let origin: string;
  const picker = { options: vi.fn(), pick: vi.fn() };
  const print = vi.fn();

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', WAREHOUSE);
    origin = 'https://inventario.example';
    picker.options.mockReset();
    picker.pick.mockReset();
    print.mockReset();
    vi.spyOn(window, 'print').mockImplementation(print);
    URL.createObjectURL = vi.fn(() => 'blob:report-photo');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    try {
      // Photo downloads are covered by their own test; settle any left by the others.
      httpMock?.match((req) => req.url.startsWith(PRIVATE_MEDIA)).forEach((photo) => photo.flush(new Blob(['x'])));
      httpMock?.verify();
    } finally {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  async function open(url = '/app/reports') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'app/reports', component: InventoryReportComponent },
          { path: 'app/boxes/:id', children: [] },
        ]),
        ...provideCommonTestProviders([
          { provide: BoxPickerService, useValue: picker },
          { provide: APPLICATION_ORIGIN, useFactory: () => origin },
        ]),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
  }

  const host = () => harness.routeNativeElement as HTMLElement;
  const text = () => (host().textContent ?? '').replace(/\s+/g, ' ');
  const printButton = () => host().querySelector('.rep__print') as HTMLButtonElement;
  const reportRequest = () => httpMock.expectOne((req) => req.url === REPORT_URL);
  const photoRequests = () => httpMock.match((req) => req.url.startsWith(PRIVATE_MEDIA));

  /** Summary figures as «value label». */
  const stats = () =>
    Array.from(host().querySelectorAll('.rep__stat')).map((stat) =>
      Array.from(stat.children).map((part) => part.textContent?.trim()).join(' '),
    );

  /** Lets async handlers, navigation and effects finish. */
  async function settle() {
    for (let round = 0; round < 3; round += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  function flushReport(request: TestRequest, report: InventoryReport) {
    request.flush(report);
    harness.detectChanges();
  }

  it('shows the formal header, summary and every card field, without aliases or internal ids', async () => {
    await open();
    const request = reportRequest();
    expect(request.request.params.keys()).toEqual([]);
    flushReport(request, exampleInventoryReport());

    expect(host().querySelector('.rep__brand')?.textContent).toContain('my-warehouse');
    expect(host().querySelector('.rep__brand img')?.getAttribute('src')).toBe('/icons/icon-192x192.png');
    const meta = host().querySelector('.rep__meta')?.textContent ?? '';
    expect(meta).toContain('Informe de inventario');
    expect(meta).toContain('Almacén central');
    expect(meta).toContain('Almacén completo');
    expect(meta).toContain('22 de diciembre de 2026');
    expect(meta).toContain('Ana Admin');

    expect(stats()).toEqual(['3 cajas', '3 artículos', '5 unidades']);

    const groups = Array.from(host().querySelectorAll('.rep__group-title')).map((node) => node.textContent?.trim());
    expect(groups).toEqual(['inventory_2Taller', 'medicationTaller › Botiquín', 'inventory_2Taller › Vacía']);
    const [alicates, llave, ibuprofeno] = Array.from(host().querySelectorAll('.rep__card')) as HTMLElement[];
    expect(alicates.textContent).toContain('Préstamo');
    expect(alicates.textContent).toContain('De corte');
    expect(alicates.textContent).toContain('2 unidades');
    expect(alicates.textContent).toContain('4 mar 2026');
    expect(alicates.textContent).toContain('6 may 2026');
    expect(Array.from(alicates.querySelectorAll('.rep__tag')).map((tag) => tag.textContent)).toEqual(['herramienta', 'metal']);
    expect(llave.textContent).toContain('Sin descripción');
    expect(llave.textContent).toContain('Sin foto');
    const rows = Array.from(ibuprofeno.querySelectorAll('.rep__med tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()).join(' '),
    );
    expect(rows).toEqual(['01/2020 Poco Caducada', '05/2031 Mucho Vigente']);
    expect(host().querySelector('.rep__group:last-of-type .rep__group-empty')?.textContent).toBe('Sin artículos');

    for (const internal of ['warehouse-1', 'box-taller', 'item-alicates', 'mb-1']) expect(text()).not.toContain(internal);
    expect(text()).not.toContain('alias');
    photoRequests().forEach((photo) => photo.flush(new Blob(['x'])));
  });

  it('identifies a box scope with its code and a local QR, or explains that the QR needs HTTPS', async () => {
    await open('/app/reports?boxId=box-taller');
    const request = reportRequest();
    expect(request.request.params.get('box_id')).toBe('box-taller');
    expect(request.request.params.get('include_subboxes')).toBe('true');
    flushReport(request, exampleInventoryReport({ scope: boxScope }));

    expect(host().querySelector('.rep__meta')?.textContent).toContain('Caja Garaje › Taller con sus subcajas');
    const identification = host().querySelector('.rep__box-id') as HTMLElement;
    expect(identification.textContent).toContain('Garaje › Taller');
    expect(identification.textContent).toContain('Código: TAL1');
    const qr = identification.querySelector('.rep__qr svg');
    expect(qr?.getAttribute('aria-label')).toBe('QR de la caja Taller');
    expect(text()).not.toContain('qr-secret-token');
    photoRequests().forEach((photo) => photo.flush(new Blob(['x'])));

    TestBed.resetTestingModule();
    origin = 'http://inventario.local';
    await open('/app/reports?boxId=box-taller');
    flushReport(reportRequest(), exampleInventoryReport({ scope: boxScope, boxes: [] }));
    expect(host().querySelector('.rep__qr')).toBeNull();
    expect(text()).toContain('El QR de la caja requiere abrir la aplicación mediante HTTPS.');
  });

  it('switches scope through the box picker and the sub-box switch, keeping the state in the URL', async () => {
    await open();
    flushReport(reportRequest(), exampleInventoryReport({ boxes: [], summary: { box_count: 0, item_count: 0, total_units: 0 } }));
    picker.options.mockReturnValue(of([{ id: 'box-taller', kind: 'normal', level: 0, path_label: 'Taller', path_ids: ['box-taller'] }]));
    picker.pick.mockResolvedValue('box-taller');

    const [, boxOption] = Array.from(host().querySelectorAll('.rep__scope-option')) as HTMLButtonElement[];
    boxOption.click();
    await settle();
    expect(picker.pick).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: 'Generar informe' }));
    const boxRequest = reportRequest();
    expect(boxRequest.request.params.get('box_id')).toBe('box-taller');
    flushReport(boxRequest, exampleInventoryReport({ scope: boxScope, boxes: [] }));
    expect(boxOption.getAttribute('aria-checked')).toBe('true');

    const toggle = host().querySelector('.rep__switch input') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    await settle();
    const direct = reportRequest();
    expect(direct.request.params.get('include_subboxes')).toBe('false');
    flushReport(direct, exampleInventoryReport({ scope: { ...boxScope, include_subboxes: false }, boxes: [] }));
    expect(host().querySelector('.rep__meta')?.textContent).toContain('solo contenido directo');

    (host().querySelector('.rep__scope-option') as HTMLButtonElement).click();
    await settle();
    expect(reportRequest().request.params.keys()).toEqual([]);
  });

  it('keeps the scope when the box picker is cancelled', async () => {
    await open();
    flushReport(reportRequest(), exampleInventoryReport({ boxes: [] }));
    picker.options.mockReturnValue(of([]));
    picker.pick.mockResolvedValue(undefined);
    (host().querySelectorAll('.rep__scope-option')[1] as HTMLButtonElement).click();
    await settle();
    httpMock.expectNone((req) => req.url === REPORT_URL);
  });

  it('keeps the report when the box list cannot be loaded', async () => {
    await open();
    flushReport(reportRequest(), exampleInventoryReport({ boxes: [] }));
    const { NotificationService } = await import('../services/notification.service');
    const error = vi.spyOn(TestBed.inject(NotificationService), 'error');
    picker.options.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    (host().querySelectorAll('.rep__scope-option')[1] as HTMLButtonElement).click();
    await settle();
    expect(error).toHaveBeenCalledWith('Sin conexión: no se pudieron cargar las cajas.');
    expect(picker.pick).not.toHaveBeenCalled();
    expect(host().querySelector('.rep__doc')).not.toBeNull();
    expect(text()).not.toContain('El informe requiere conexión');
  });

  it('enables printing only once every photo has loaded or failed, downloading four at a time', async () => {
    const photoItems = Array.from({ length: 6 }, (_, index) =>
      reportItem({ id: `photo-${index}`, name: `Foto ${index}`, photo_url: `/media/${MEDIA_WAREHOUSE}/items/p${index}.jpg` }),
    );
    await open();
    flushReport(reportRequest(), exampleInventoryReport({
      boxes: [{ id: 'b', name: 'Fotos', path: ['Fotos'], depth: 0, kind: 'normal', is_inbound: false, items: photoItems }],
      summary: { box_count: 1, item_count: 6, total_units: 6 },
    }));

    expect(printButton().disabled).toBe(true);
    expect(text()).toContain('Cargando fotos 0 de 6');
    let inFlight = photoRequests();
    expect(inFlight).toHaveLength(REPORT_PHOTO_CONCURRENCY);

    inFlight[0].flush(new Blob([]), { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    expect(host().querySelectorAll('.rep__card')[0].textContent).toContain('Foto no disponible');
    expect(text()).toContain('Cargando fotos 1 de 6');
    const fifth = photoRequests();
    expect(fifth.map((request) => request.request.url)).toEqual([`${PRIVATE_MEDIA}/items/p4.jpg`]);

    const images = () => Array.from(host().querySelectorAll('.rep__photo-img')) as HTMLImageElement[];
    for (const request of [...inFlight.slice(1), ...fifth]) request.flush(new Blob(['x'], { type: 'image/jpeg' }));
    harness.detectChanges();
    images().slice(1, 5).forEach((image) => image.dispatchEvent(new Event('load')));
    harness.detectChanges();
    inFlight = photoRequests();
    expect(inFlight).toHaveLength(1);
    expect(printButton().disabled).toBe(true);
    inFlight[0].flush(new Blob(['x'], { type: 'image/jpeg' }));
    images()[5].dispatchEvent(new Event('load'));
    harness.detectChanges();

    expect(text()).not.toContain('Cargando fotos');
    expect(printButton().disabled).toBe(false);
    printButton().click();
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('shows an empty scope that can still be printed', async () => {
    await open();
    flushReport(reportRequest(), exampleInventoryReport({ boxes: [], summary: { box_count: 0, item_count: 0, total_units: 0 } }));
    expect(text()).toContain('No hay artículos en este alcance');
    expect(stats()).toEqual(['0 cajas', '0 artículos', '0 unidades']);
    expect(printButton().disabled).toBe(false);
  });

  it('tells a missing connection apart from server errors and retries', async () => {
    await open();
    reportRequest().error(new ProgressEvent('error'), { status: 0 });
    harness.detectChanges();
    expect(text()).toContain('El informe requiere conexión');
    expect(printButton().disabled).toBe(true);

    (Array.from(host().querySelectorAll('.rep__state button')).find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement).click();
    harness.detectChanges();
    reportRequest().flush({ detail: 'boom' }, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(text()).toContain('No se pudo generar el informe');
    expect(text()).not.toContain('requiere conexión');
  });

  it('reports a box that is no longer available and offers to go back to it', async () => {
    await open('/app/reports?boxId=box-gone&returnTo=%2Fapp%2Fboxes%2Fbox-gone');
    reportRequest().flush({ detail: 'Box not found' }, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    expect(text()).toContain('La caja no está disponible');
    const back = Array.from(host().querySelectorAll('a')).filter((a) => a.textContent?.includes('Volver'));
    expect(back.map((a) => a.getAttribute('href'))).toEqual(['/app/boxes/box-gone', '/app/boxes/box-gone']);
  });

  it('ignores unsafe return links', async () => {
    await open('/app/reports?returnTo=https%3A%2F%2Fevil.example');
    flushReport(reportRequest(), exampleInventoryReport({ boxes: [] }));
    expect(host().querySelector('.rep__back')).toBeNull();
  });

  it('scopes the print styles to the report while it is open', async () => {
    await open();
    flushReport(reportRequest(), exampleInventoryReport({ boxes: [] }));
    expect(document.body.classList.contains(REPORT_BODY_CLASS)).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--mw-report-footer')).toContain('Almacén central');
    expect(host().querySelector('.rep__print-footer')?.textContent).toContain('Generado el 22 de diciembre de 2026');

    await harness.navigateByUrl('/app/boxes/box-taller');
    expect(document.body.classList.contains(REPORT_BODY_CLASS)).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--mw-report-footer')).toBe('');
  });
});
