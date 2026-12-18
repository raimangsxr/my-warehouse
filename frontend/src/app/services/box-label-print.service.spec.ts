import { TestBed } from '@angular/core/testing';
import qrcode from 'qrcode-generator';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideCommonTestProviders } from '../../testing/test-helpers';
import { APPLICATION_ORIGIN } from '../core/application-origin';
import { NotificationService } from './notification.service';
import { BoxLabelPrintService, labelQrUrl, qrSvg } from './box-label-print.service';

function fakePrintWindow() {
  const write = vi.fn();
  const printWindow = {
    document: { open: vi.fn(), write, close: vi.fn(), querySelector: vi.fn(() => null) },
    focus: vi.fn(),
    print: vi.fn(),
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    },
    onafterprint: null as (() => void) | null
  };
  vi.spyOn(window, 'open').mockReturnValue(printWindow as unknown as Window);
  return { write };
}

/** Dark modules of an SVG made by `qrSvg`, as «col,row» keys. */
function darkModules(svg: string): Set<string> {
  const d = /<path d="([^"]*)"/.exec(svg)![1];
  return new Set(Array.from(d.matchAll(/M(\d+) (\d+)h1v1h-1z/g), (m) => `${m[1]},${m[2]}`));
}

describe('BoxLabelPrintService', () => {
  let service: BoxLabelPrintService;
  let notification: { error: ReturnType<typeof vi.fn> };

  function configureService(origin = 'https://warehouse.example'): void {
    notification = { error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        ...provideCommonTestProviders(),
        BoxLabelPrintService,
        { provide: APPLICATION_ORIGIN, useValue: origin },
        { provide: NotificationService, useValue: notification },
      ],
    });
    service = TestBed.inject(BoxLabelPrintService);
  }

  beforeEach(() => {
    configureService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('escapes html in generated label document', () => {
    const write = vi.fn();
    const close = vi.fn();
    const document = {
      open: vi.fn(),
      write,
      close,
      querySelector: vi.fn(() => null)
    };

    const printWindow = {
      document,
      focus: vi.fn(),
      print: vi.fn(),
      requestAnimationFrame: (cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      },
      onafterprint: null as (() => void) | null
    };

    vi.spyOn(window, 'open').mockReturnValue(printWindow as unknown as Window);

    service.printLabel({
      name: '<script>alert(1)</script>',
      short_code: 'A&B',
      qr_token: 'token"quote'
    });

    expect(write).toHaveBeenCalled();
    const html = String(write.mock.calls[0][0]);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('A&amp;B');
    expect(html).toContain('token&quot;quote');
  });

  it('prints an absolute HTTPS QR link inline and keeps the box name and short code', () => {
    const { write } = fakePrintWindow();
    service.printLabel({ name: 'Cocina', short_code: 'COC3', qr_token: 'qr-box-cocina' });
    const html = String(write.mock.calls[0][0]);
    expect(html).toContain('<svg');
    expect(html).toContain('aria-label="QR caja Cocina"');
    expect(html).toContain('<h1 class="name"><span class="name-text">Cocina</span></h1>');
    expect(html).toContain('Código: COC3');
    expect(html).not.toMatch(/<(?:img|script|link)\b/i);
    expect(html).not.toContain('href=');
    expect(html).toContain('Token QR: qr-box-cocina');
    const svg = /(<svg class="qr"[\s\S]*?<\/svg>)/.exec(html)?.[1];
    expect(svg).toBe(qrSvg('https://warehouse.example/app/scan/qr-box-cocina', 'QR caja Cocina'));
  });

  it('blocks labels from HTTP and explains that HTTPS is required for external camera use', () => {
    TestBed.resetTestingModule();
    configureService('http://127.0.0.1:4300');
    const open = vi.spyOn(window, 'open');

    service.printLabel({ name: 'Cocina', short_code: 'COC3', qr_token: 'qr-box-cocina' });

    expect(open).not.toHaveBeenCalled();
    expect(notification.error).toHaveBeenCalledWith(
      'Para imprimir una etiqueta que funcione con la cámara del teléfono, abre la aplicación mediante HTTPS.',
    );
  });

  it('does nothing when popup is blocked', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    expect(() =>
      service.printLabel({ name: 'Box', short_code: 'A1', qr_token: 'token' })
    ).not.toThrow();
  });
});

describe('qrSvg', () => {
  it('encodes the absolute HTTPS box link as its exact QR content', () => {
    const content = labelQrUrl('qr-box-cocina', 'https://warehouse.example');
    expect(content).toBe('https://warehouse.example/app/scan/qr-box-cocina');
    const svg = qrSvg(content!, 'QR');
    const reference = qrcode(0, 'M');
    reference.addData(content!);
    reference.make();
    const count = reference.getModuleCount();
    const expected = new Set<string>();
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (reference.isDark(row, col)) expected.add(`${col + 4},${row + 4}`);
      }
    }
    expect(darkModules(svg)).toEqual(expected);
    expect(svg).toContain(`viewBox="0 0 ${count + 8} ${count + 8}"`);
  });

  it('URL-encodes the QR token as one path segment', () => {
    expect(labelQrUrl('token/with ?#', 'https://warehouse.example')).toBe(
      'https://warehouse.example/app/scan/token%2Fwith%20%3F%23',
    );
  });

  it('draws the three finder patterns inside a quiet zone', () => {
    const svg = qrSvg('qr-box-garaje', 'QR');
    const dark = darkModules(svg);
    const size = Number(/viewBox="0 0 (\d+)/.exec(svg)![1]);
    const count = size - 8;
    for (const [x, y] of [[4, 4], [4 + count - 7, 4], [4, 4 + count - 7]]) {
      expect(dark.has(`${x},${y}`)).toBe(true);
      expect(dark.has(`${x + 6},${y + 6}`)).toBe(true);
      expect(dark.has(`${x + 1},${y + 1}`)).toBe(false);
      expect(dark.has(`${x + 3},${y + 3}`)).toBe(true);
    }
    expect(Array.from(dark).some((key) => key.split(',').some((v) => Number(v) < 4))).toBe(false);
  });

  it('changes with the content', () => {
    expect(qrSvg('qr-a', 'QR')).not.toBe(qrSvg('qr-b', 'QR'));
  });
});
