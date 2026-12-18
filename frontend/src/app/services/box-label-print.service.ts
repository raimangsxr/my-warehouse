import { inject, Injectable } from '@angular/core';
import qrcode from 'qrcode-generator';

import { APPLICATION_ORIGIN } from '../core/application-origin';
import { Box } from './box.service';
import { NotificationService } from './notification.service';

type PrintableBox = Pick<Box, 'name' | 'short_code' | 'qr_token'>;

const HTTPS_REQUIRED_MESSAGE = 'Para imprimir una etiqueta que funcione con la cámara del teléfono, abre la aplicación mediante HTTPS.';

/** Returns the absolute same-origin URL encoded by new labels, or null when the app is on HTTP. */
export function labelQrUrl(qrToken: string, applicationOrigin: string): string | null {
  const origin = new URL(applicationOrigin);
  if (origin.protocol !== 'https:') return null;
  return new URL(`/app/scan/${encodeURIComponent(qrToken)}`, origin).toString();
}

/** Quiet zone around the code, in modules, as the QR standard asks. */
const QR_MARGIN_MODULES = 4;

/**
 * Encodes `content` as a QR code and returns it as a standalone, scalable SVG (dark modules as one
 * path). Generated in the browser: the content never leaves the device.
 */
export function qrSvg(content: string, label: string): string {
  const code = qrcode(0, 'M');
  code.addData(content);
  code.make();
  const count = code.getModuleCount();
  const size = count + QR_MARGIN_MODULES * 2;
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (code.isDark(row, col)) path += `M${col + QR_MARGIN_MODULES} ${row + QR_MARGIN_MODULES}h1v1h-1z`;
    }
  }
  return (
    `<svg class="qr" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
  );
}

@Injectable({ providedIn: 'root' })
export class BoxLabelPrintService {
  private readonly applicationOrigin = inject(APPLICATION_ORIGIN);
  private readonly notificationService = inject(NotificationService);

  private readonly alignedContentWidthPx = 260;
  private readonly baseNameFontSizePx = 22;
  private readonly minNameFontSizePx = 18;
  private readonly maxNameFontSizePx = 96;

  printLabel(box: PrintableBox): void {
    const qrUrl = labelQrUrl(box.qr_token, this.applicationOrigin);
    if (!qrUrl) {
      this.notificationService.error(HTTPS_REQUIRED_MESSAGE);
      return;
    }

    const printWindow = window.open('', '_blank', 'width=420,height=640');
    if (!printWindow) {
      return;
    }

    const title = this.escapeHtml(box.name);
    const shortCode = this.escapeHtml(box.short_code);
    const qrToken = this.escapeHtml(box.qr_token);
    const qr = qrSvg(qrUrl, `QR caja ${title}`);
    const alignedContentWidth = `${this.alignedContentWidthPx}px`;

    printWindow.document.open();
    printWindow.document.write(`
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>Etiqueta ${shortCode}</title>
          <style>
            :root {
              color-scheme: light;
              font-family: "Roboto", "Helvetica Neue", Arial, sans-serif;
            }
            body {
              margin: 0;
              background: #f4f6fb;
              padding: 16px;
            }
            .label {
              width: 340px;
              margin: 0 auto;
              background: #fff;
              border: 1px solid #d7deea;
              border-radius: 14px;
              padding: 18px;
              box-sizing: border-box;
              text-align: center;
            }
            .label-main {
              width: min(100%, ${alignedContentWidth});
              margin: 0 auto;
            }
            .name {
              margin: 0 0 6px 0;
              width: 100%;
              font-size: ${this.baseNameFontSizePx}px;
              line-height: 1.05;
              color: #192338;
              white-space: nowrap;
            }
            .name-text {
              display: inline-block;
            }
            .code {
              margin: 0 0 14px 0;
              width: 100%;
              font-size: 15px;
              letter-spacing: 0.8px;
              color: #42536e;
            }
            .qr {
              width: 100%;
              aspect-ratio: 1;
              height: auto;
              margin: 0;
              display: block;
            }
            .token {
              width: min(100%, ${alignedContentWidth});
              margin: 12px auto 0;
              color: #5a6b86;
              font-size: 12px;
              word-break: break-all;
            }
            @media print {
              body {
                margin: 0;
                background: #fff;
                padding: 0;
              }
              .label {
                width: 100%;
                border: 0;
                border-radius: 0;
                padding: 10mm;
              }
            }
          </style>
        </head>
        <body>
          <article class="label">
            <div class="label-main">
              <h1 class="name"><span class="name-text">${title}</span></h1>
              <p class="code">Código: ${shortCode}</p>
              ${qr}
            </div>
            <p class="token">Token QR: ${qrToken}</p>
          </article>
        </body>
      </html>
    `);
    printWindow.document.close();
    const fitName = () => this.fitNameToQrWidth(printWindow.document);
    printWindow.requestAnimationFrame(fitName);

    const triggerPrint = () => {
      fitName();
      printWindow.focus();
      printWindow.print();
      printWindow.onafterprint = () => {
        printWindow.close();
      };
    };

    // The QR is inline SVG, so there is no image to wait for.
    setTimeout(triggerPrint, 150);
  }

  private fitNameToQrWidth(doc: Document): void {
    const nameElement = doc.querySelector<HTMLElement>('.name');
    const textElement = doc.querySelector<HTMLElement>('.name-text');
    const contentElement = doc.querySelector<HTMLElement>('.label-main');
    if (!nameElement || !textElement || !contentElement) {
      return;
    }

    const availableWidth = contentElement.clientWidth;
    if (!availableWidth) {
      return;
    }

    nameElement.style.whiteSpace = 'nowrap';
    nameElement.style.overflowWrap = 'normal';
    nameElement.style.fontSize = `${this.baseNameFontSizePx}px`;
    textElement.style.display = 'inline-block';

    const measuredWidth = textElement.getBoundingClientRect().width;
    if (!measuredWidth) {
      return;
    }

    let fittedFontSize = (this.baseNameFontSizePx * availableWidth) / measuredWidth;
    fittedFontSize = Math.max(this.minNameFontSizePx, Math.min(this.maxNameFontSizePx, fittedFontSize));
    nameElement.style.fontSize = `${fittedFontSize}px`;

    let iterations = 0;
    while (textElement.getBoundingClientRect().width > availableWidth && fittedFontSize > this.minNameFontSizePx && iterations < 40) {
      fittedFontSize -= 0.5;
      nameElement.style.fontSize = `${fittedFontSize}px`;
      iterations += 1;
    }

    if (textElement.getBoundingClientRect().width > availableWidth) {
      nameElement.style.whiteSpace = 'normal';
      nameElement.style.overflowWrap = 'anywhere';
      nameElement.style.fontSize = `${this.minNameFontSizePx}px`;
      nameElement.style.lineHeight = '1.1';
      textElement.style.display = 'inline';
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }
}
