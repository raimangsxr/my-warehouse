import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';

import { APPLICATION_ORIGIN } from '../core/application-origin';
import { MediaSettlement, PrivateMediaDirective } from '../core/private-media.directive';
import { BoxPickerService } from '../inventory/box-picker';
import { NotificationService } from '../services/notification.service';
import { isConnectivityFailure } from '../services/offline-error';
import { labelQrUrl, qrSvg } from '../services/box-label-print.service';
import {
  InventoryReport,
  InventoryReportFailure,
  InventoryReportMedicationBox,
  ReportService,
  inventoryReportFailure,
} from '../services/report.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwEmptyStateComponent } from '../ui/empty-state.component';
import { MwSkeletonComponent } from '../ui/skeleton.component';
import { formatExpiry, medicationExpiryStatus } from '../ui/medication-expiry';

/** Photos downloaded at the same time, so a large report does not flood the network or the API. */
export const REPORT_PHOTO_CONCURRENCY = 4;

/** Class on <body> while the report is open: the print styles of the shell only apply with it. */
export const REPORT_BODY_CLASS = 'mw-report-open';
/** Class on <html> when the browser prints `@page` margin boxes (footer and page numbers). */
export const REPORT_MARGIN_BOXES_CLASS = 'mw-print-margin-boxes';

const SAFE_RETURN = /^\/app\/[A-Za-z0-9/_-]*$/;

const dateTimeFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short' });
const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium' });
const numberFormat = new Intl.NumberFormat('es-ES');

interface PhotoState {
  outcome: MediaSettlement;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/** Chromium prints `@page` margin boxes; other engines get a fixed footer instead. */
function supportsPageMarginBoxes(): boolean {
  return typeof navigator !== 'undefined' && 'userAgentData' in navigator;
}

/**
 * Formal inventory report of the active warehouse or of one box: an on-screen preview that is also
 * the printed document (A4, two columns, shell and controls hidden). Administrators only.
 */
@Component({
  selector: 'app-inventory-report',
  standalone: true,
  imports: [MatIconModule, RouterLink, PrivateMediaDirective, MwButtonDirective, MwEmptyStateComponent, MwSkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rep">
      <div class="rep__toolbar" role="toolbar" aria-label="Opciones del informe">
        <div class="rep__toolbar-row">
          @if (returnTo(); as back) {
            <a mwButton="ghost" class="rep__back" [routerLink]="back">
              <mat-icon aria-hidden="true">arrow_back</mat-icon>Volver
            </a>
          }
          <div class="rep__scope" role="radiogroup" aria-label="Alcance del informe">
            <button
              type="button"
              role="radio"
              class="rep__scope-option"
              [class.rep__scope-option--on]="!boxId()"
              [attr.aria-checked]="!boxId()"
              aria-label="Almacén completo"
              (click)="chooseWarehouse()"
            >Almacén<span class="rep__scope-extra"> completo</span></button>
            <button
              type="button"
              role="radio"
              class="rep__scope-option"
              [class.rep__scope-option--on]="!!boxId()"
              [attr.aria-checked]="!!boxId()"
              (click)="chooseBox()"
            >Una caja</button>
          </div>
          @if (boxId()) {
            <button type="button" mwButton="ghost" class="rep__change-box" aria-label="Cambiar caja" (click)="chooseBox()">
              <mat-icon aria-hidden="true">swap_horiz</mat-icon><span class="rep__change-box-label">Cambiar caja</span>
            </button>
          }
        </div>
        <div class="rep__toolbar-row">
          @if (boxId()) {
            <label class="rep__switch">
              <input type="checkbox" role="switch" [checked]="includeSubboxes()" (change)="setIncludeSubboxes($any($event.target).checked)" />
              <span>Incluir subcajas</span>
            </label>
          }
          <span class="rep__grow"></span>
          <button
            type="button"
            mwButton="primary"
            class="rep__print"
            [disabled]="!canPrint()"
            [attr.aria-describedby]="report() && pendingPhotos() > 0 ? 'rep-print-hint' : null"
            (click)="print()"
          >
            <mat-icon aria-hidden="true">print</mat-icon>Imprimir
          </button>
        </div>
        @if (report() && pendingPhotos() > 0) {
          <p class="rep__progress" role="status" aria-live="polite">
            Cargando fotos {{ settledPhotos() }} de {{ photoItems().length }}
            <span id="rep-print-hint" class="mw-sr-only">. Imprimir estará disponible cuando terminen.</span>
          </p>
        }
      </div>

      @if (loading()) {
        <div class="rep__doc" aria-busy="true" aria-label="Generando el informe">
          <mw-skeleton lines="3" />
          <mw-skeleton lines="6" />
        </div>
      } @else if (failure(); as kind) {
        <div class="rep__state">
          @switch (kind) {
            @case ('offline') {
              <mw-empty-state icon="wifi_off" title="El informe requiere conexión" description="Conéctate a internet y vuelve a intentarlo.">
                <button type="button" mwButton="primary" (click)="reload()">Reintentar</button>
              </mw-empty-state>
            }
            @case ('not-found') {
              <mw-empty-state icon="inventory_2" title="La caja no está disponible" description="Puede que esté en la papelera o pertenezca a otro almacén.">
                @if (returnTo(); as back) { <a mwButton="secondary" [routerLink]="back">Volver</a> }
                <button type="button" mwButton="primary" (click)="chooseWarehouse()">Ver el informe del almacén</button>
              </mw-empty-state>
            }
            @case ('forbidden') {
              <mw-empty-state icon="lock" title="Necesitas el rol Administrador" description="Solo los Administradores del almacén pueden generar informes." />
            }
            @default {
              <mw-empty-state icon="error" title="No se pudo generar el informe" description="El servidor no ha podido preparar el informe.">
                <button type="button" mwButton="primary" (click)="reload()">Reintentar</button>
              </mw-empty-state>
            }
          }
        </div>
      } @else if (report(); as data) {
        <article class="rep__doc" aria-labelledby="rep-title">
          <header class="rep__header">
            <div class="rep__brand">
              <img class="rep__brand-logo" src="/icons/icon-192x192.png" width="40" height="40" alt="" />
              <span class="rep__brand-name">my-warehouse</span>
            </div>
            <div class="rep__meta">
              <h1 id="rep-title" class="rep__title">Informe de inventario</h1>
              <dl class="rep__meta-list">
                <div><dt>Almacén</dt><dd>{{ data.warehouse.name }}</dd></div>
                <div><dt>Alcance</dt><dd>{{ scopeLabel() }}</dd></div>
                <div><dt>Generado</dt><dd><time [attr.datetime]="data.generated_at">{{ generatedAt() }}</time></dd></div>
                <div><dt>Por</dt><dd>{{ data.generated_by }}</dd></div>
              </dl>
            </div>
          </header>

          @if (data.scope.box; as box) {
            <section class="rep__box-id" aria-label="Identificación de la caja">
              <div class="rep__box-id-copy">
                <p class="rep__box-id-label">Caja</p>
                <p class="rep__box-id-path">{{ box.path.join(' › ') }}</p>
                <p class="rep__box-id-code">Código: <strong>{{ box.short_code }}</strong></p>
                @if (!qr()) {
                  <p class="rep__box-id-hint">El QR de la caja requiere abrir la aplicación mediante HTTPS.</p>
                }
              </div>
              @if (qr(); as code) {
                <div class="rep__qr" [innerHTML]="code"></div>
              }
            </section>
          }

          <section class="rep__summary" aria-label="Resumen">
            <div class="rep__stat"><span class="rep__stat-value">{{ formatNumber(data.summary.box_count) }}</span> <span class="rep__stat-label">{{ data.summary.box_count === 1 ? 'caja' : 'cajas' }}</span></div>
            <div class="rep__stat"><span class="rep__stat-value">{{ formatNumber(data.summary.item_count) }}</span> <span class="rep__stat-label">{{ data.summary.item_count === 1 ? 'artículo' : 'artículos' }}</span></div>
            <div class="rep__stat"><span class="rep__stat-value">{{ formatNumber(data.summary.total_units) }}</span> <span class="rep__stat-label">{{ data.summary.total_units === 1 ? 'unidad' : 'unidades' }}</span></div>
          </section>

          @if (data.summary.item_count === 0) {
            <mw-empty-state icon="inventory_2" title="No hay artículos en este alcance" description="El informe se puede imprimir igualmente con su cabecera y resumen." />
          } @else {
            @for (group of data.boxes; track group.id) {
              <section class="rep__group" [attr.aria-label]="group.path.join(' › ')">
                <h2 class="rep__group-title">
                  <mat-icon aria-hidden="true">{{ group.kind === 'medication' ? 'medication' : 'inventory_2' }}</mat-icon>
                  <span>{{ group.path.join(' › ') }}</span>
                </h2>
                @if (group.items.length) {
                  <ul class="rep__cards" role="list">
                    @for (item of group.items; track item.id) {
                      <li class="rep__card">
                        <div class="rep__photo">
                          @if (item.photo_url) {
                            @if (photoState(item.id)?.outcome === 'error') {
                              <span class="rep__photo-missing"><mat-icon aria-hidden="true">broken_image</mat-icon>Foto no disponible</span>
                            }
                            <img
                              [class.rep__photo-img--ready]="photoState(item.id)?.outcome === 'loaded'"
                              class="rep__photo-img"
                              [privateMedia]="photoAllowed(item.id) ? item.photo_url : null"
                              [alt]="'Foto de ' + item.name"
                              (mediaSettled)="photoSettled(item.id, $event)"
                            />
                          } @else {
                            <span class="rep__photo-missing"><mat-icon aria-hidden="true">image_not_supported</mat-icon>Sin foto</span>
                          }
                        </div>
                        <div class="rep__card-body">
                          <h3 class="rep__card-title">{{ item.name }}</h3>
                          @if (item.highlight_note) {
                            <p class="rep__note">{{ item.highlight_note }}</p>
                          }
                          <p class="rep__description" [class.rep__description--empty]="!item.description">{{ item.description || 'Sin descripción' }}</p>
                          <dl class="rep__facts">
                            <div><dt>Stock</dt><dd>{{ formatNumber(item.stock) }} {{ item.stock === 1 ? 'unidad' : 'unidades' }}</dd></div>
                            <div><dt>Alta</dt><dd>{{ formatDate(item.created_at) }}</dd></div>
                            <div><dt>Modificado</dt><dd>{{ formatDate(item.updated_at) }}</dd></div>
                          </dl>
                          @if (item.tags.length) {
                            <ul class="rep__tags" role="list" aria-label="Etiquetas">
                              @for (tag of item.tags; track tag) { <li class="rep__tag">{{ tag }}</li> }
                            </ul>
                          }
                          @if (group.kind === 'medication' || item.medication_boxes.length) {
                            <table class="rep__med">
                              <caption>Cajas físicas</caption>
                              <thead><tr><th scope="col">Caducidad</th><th scope="col">Contenido</th><th scope="col">Estado</th></tr></thead>
                              <tbody>
                                @for (box of item.medication_boxes; track box.id) {
                                  <tr [attr.data-status]="expiryStatus(box)">
                                    <td>{{ expiry(box) }}</td>
                                    <td>{{ box.content_level === 'mucho' ? 'Mucho' : 'Poco' }}</td>
                                    <td>{{ expiryLabel(box) }}</td>
                                  </tr>
                                } @empty {
                                  <tr><td colspan="3">Sin cajas físicas disponibles</td></tr>
                                }
                              </tbody>
                            </table>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="rep__group-empty">Sin artículos</p>
                }
              </section>
            }
          }

          <p class="rep__print-footer" aria-hidden="true">{{ footerText() }}</p>
        </article>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .rep {
        box-sizing: border-box; display: grid; gap: var(--mw-space-4); min-width: 0; max-width: 1080px; margin: 0 auto;
        padding: var(--mw-space-4) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .rep__toolbar {
        position: sticky; top: var(--mw-topbar-height); z-index: 5; display: grid; gap: var(--mw-space-2);
        padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg);
        background: var(--mw-color-surface); box-shadow: var(--mw-shadow-sm);
      }
      .rep__toolbar-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); min-width: 0; }
      .rep__toolbar-row:empty { display: none; }
      .rep__grow { flex: 1; }
      .rep__scope { display: inline-flex; padding: 2px; border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); }
      .rep__scope-option {
        min-height: 40px; padding: 0 var(--mw-space-3); border: 0; border-radius: var(--mw-radius-sm); background: transparent;
        color: var(--mw-color-ink-2); font: var(--mw-font-weight-medium) var(--mw-font-size-md) / 1 var(--mw-font-family); cursor: pointer;
      }
      .rep__scope-option--on { background: var(--mw-color-surface); color: var(--mw-color-accent-strong); box-shadow: var(--mw-shadow-sm); }
      .rep__scope-option:focus-visible { outline: 2px solid var(--mw-color-accent); outline-offset: 2px; }
      .rep__switch { display: inline-flex; align-items: center; gap: var(--mw-space-2); min-height: var(--mw-touch-target, 44px); font-size: var(--mw-font-size-md); color: var(--mw-color-ink); cursor: pointer; }
      .rep__switch input { width: 20px; height: 20px; margin: 0; accent-color: var(--mw-color-accent); }
      .rep__progress { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); text-align: right; }

      .rep__state { min-width: 0; }
      .rep__doc {
        box-sizing: border-box; display: grid; gap: var(--mw-space-5); width: 100%; max-width: 210mm; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-8); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md);
        background: #fff; color: #111827; box-shadow: var(--mw-shadow-md);
      }
      .rep__header {
        display: flex; align-items: flex-start; justify-content: space-between; gap: var(--mw-space-4);
        padding-bottom: var(--mw-space-4); border-bottom: 2px solid #111827;
      }
      .rep__brand { display: inline-flex; align-items: center; gap: var(--mw-space-2); flex: none; }
      .rep__brand-logo { width: 40px; height: 40px; border-radius: var(--mw-radius-md); }
      .rep__brand-name { font: var(--mw-font-weight-bold) var(--mw-font-size-xl) / 1 var(--mw-font-family); color: #111827; }
      .rep__meta { min-width: 0; text-align: right; }
      .rep__title { margin: 0 0 var(--mw-space-2); font-size: var(--mw-font-size-xl); line-height: var(--mw-line-height-tight); color: #111827; }
      .rep__meta-list { display: grid; gap: 2px; margin: 0; font-size: var(--mw-font-size-sm); }
      .rep__meta-list div { display: flex; justify-content: flex-end; gap: var(--mw-space-2); min-width: 0; }
      .rep__meta-list dt { color: #4b5563; }
      .rep__meta-list dd { margin: 0; color: #111827; font-weight: var(--mw-font-weight-medium); overflow-wrap: anywhere; }

      .rep__box-id {
        display: flex; align-items: center; justify-content: space-between; gap: var(--mw-space-4);
        padding: var(--mw-space-4); border: 1px solid #d1d5db; border-radius: var(--mw-radius-md);
      }
      .rep__box-id-copy { min-width: 0; }
      .rep__box-id-copy p { margin: 0; }
      .rep__box-id-label { color: #4b5563; font-size: var(--mw-font-size-xs); text-transform: uppercase; letter-spacing: 0.06em; }
      .rep__box-id-path { font: var(--mw-font-weight-semibold) var(--mw-font-size-lg) / 1.3 var(--mw-font-family); color: #111827; overflow-wrap: anywhere; }
      .rep__box-id-code { margin-top: var(--mw-space-1) !important; font-size: var(--mw-font-size-md); }
      .rep__box-id-hint { margin-top: var(--mw-space-1) !important; color: #92400e; font-size: var(--mw-font-size-sm); }
      .rep__qr { flex: none; width: 104px; height: 104px; }
      .rep__qr ::ng-deep svg { display: block; width: 100%; height: 100%; }

      .rep__summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--mw-space-3); }
      .rep__stat { display: grid; gap: 2px; padding: var(--mw-space-3); border: 1px solid #e5e7eb; border-radius: var(--mw-radius-md); background: #f9fafb; text-align: center; }
      .rep__stat-value { font: var(--mw-font-weight-bold) var(--mw-font-size-2xl) / 1.1 var(--mw-font-family); color: #111827; }
      .rep__stat-label { color: #4b5563; font-size: var(--mw-font-size-sm); }

      .rep__group { display: grid; gap: var(--mw-space-3); min-width: 0; }
      .rep__group-title {
        display: flex; align-items: center; gap: var(--mw-space-2); margin: 0; padding-bottom: var(--mw-space-2);
        border-bottom: 1px solid #d1d5db; font-size: var(--mw-font-size-lg); line-height: 1.3; color: #111827; overflow-wrap: anywhere;
      }
      .rep__group-title mat-icon { flex: none; color: #4b5563; }
      .rep__group-title span { min-width: 0; }
      .rep__group-empty { margin: 0; color: #6b7280; font-style: italic; font-size: var(--mw-font-size-md); }
      .rep__cards { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--mw-space-3); margin: 0; padding: 0; list-style: none; }
      @media (min-width: 720px) { .rep__cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .rep__card {
        display: grid; grid-template-rows: auto 1fr; min-width: 0; overflow: hidden; border: 1px solid #d1d5db;
        border-radius: var(--mw-radius-md); background: #fff; break-inside: avoid; page-break-inside: avoid;
      }
      .rep__photo { position: relative; display: grid; place-items: center; aspect-ratio: 4 / 3; background: #f3f4f6; }
      .rep__photo-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; opacity: 0; }
      .rep__photo-img--ready { opacity: 1; }
      .rep__photo-missing { display: inline-flex; flex-direction: column; align-items: center; gap: var(--mw-space-1); color: #6b7280; font-size: var(--mw-font-size-sm); }
      .rep__card-body { display: grid; align-content: start; gap: var(--mw-space-2); min-width: 0; padding: var(--mw-space-3); }
      .rep__card-title { margin: 0; font-size: var(--mw-font-size-lg); line-height: 1.3; color: #111827; overflow-wrap: anywhere; }
      .rep__note {
        justify-self: start; max-width: 100%; margin: 0; padding: 1px var(--mw-space-2); border-radius: var(--mw-radius-pill);
        background: #fef3c7; color: #92400e; font: var(--mw-font-weight-semibold) var(--mw-font-size-xs) / 1.5 var(--mw-font-family); overflow-wrap: anywhere;
      }
      .rep__description { margin: 0; font-size: var(--mw-font-size-md); color: #374151; overflow-wrap: anywhere; white-space: pre-line; }
      .rep__description--empty { color: #6b7280; font-style: italic; }
      .rep__facts { display: flex; flex-wrap: wrap; gap: var(--mw-space-1) var(--mw-space-4); margin: 0; font-size: var(--mw-font-size-sm); }
      .rep__facts div { min-width: 0; }
      .rep__facts dt { color: #6b7280; font-size: var(--mw-font-size-xs); }
      .rep__facts dd { margin: 0; color: #111827; font-weight: var(--mw-font-weight-medium); white-space: nowrap; }
      .rep__tags { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); margin: 0; padding: 0; list-style: none; }
      .rep__tag { max-width: 100%; padding: 1px var(--mw-space-2); border: 1px solid #d1d5db; border-radius: var(--mw-radius-pill); font-size: var(--mw-font-size-xs); color: #374151; overflow-wrap: anywhere; }
      .rep__med { width: 100%; border-collapse: collapse; font-size: var(--mw-font-size-sm); }
      .rep__med caption { padding-bottom: var(--mw-space-1); text-align: left; color: #4b5563; font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); }
      .rep__med th, .rep__med td { padding: 3px var(--mw-space-2) 3px 0; border-bottom: 1px solid #e5e7eb; text-align: left; }
      .rep__med th { color: #4b5563; font-weight: var(--mw-font-weight-medium); font-size: var(--mw-font-size-xs); }
      .rep__med tr[data-status='expired'] td { color: #b42318; font-weight: var(--mw-font-weight-semibold); }
      .rep__med tr[data-status='this-month'] td, .rep__med tr[data-status='next-month'] td { color: #92400e; }
      .rep__print-footer { display: none; }

      @media (max-width: 599px) {
        .rep { gap: var(--mw-space-3); padding: var(--mw-space-3) var(--mw-space-3) var(--mw-space-8); }
        .rep__toolbar { gap: var(--mw-space-1); padding: var(--mw-space-2); }
        .rep__toolbar-row { flex-wrap: nowrap; gap: var(--mw-space-1); }
        .rep__back { flex: none; padding-inline: var(--mw-space-2); }
        .rep__scope { flex: 1 1 auto; min-width: 0; }
        .rep__scope-option { flex: 1; min-width: 0; min-height: var(--mw-touch-target, 44px); padding: 0 var(--mw-space-2); font-size: var(--mw-font-size-sm); white-space: nowrap; }
        .rep__change-box { flex: none; min-width: var(--mw-touch-target, 44px); padding-inline: var(--mw-space-2); }
        .rep__change-box-label { display: none; }
        .rep__scope-extra { display: none; }
        .rep__switch { flex: 1 1 auto; min-width: 0; font-size: var(--mw-font-size-sm); }
        .rep__print { flex: none; }
        .rep__doc { gap: var(--mw-space-4); padding: var(--mw-space-4); }
        .rep__summary { gap: var(--mw-space-2); }
        .rep__stat { padding: var(--mw-space-2); }
        .rep__stat-value { font-size: var(--mw-font-size-xl); }
        .rep__box-id { align-items: flex-start; }
        .rep__qr { width: 84px; height: 84px; }
      }
      @media (max-width: 479px) {
        .rep__header { flex-direction: column; }
        .rep__meta { text-align: left; }
        .rep__meta-list div { justify-content: flex-start; }
      }

      @media print {
        .rep { display: block; max-width: none; margin: 0; padding: 0; }
        .rep__toolbar, .rep__state { display: none !important; }
        .rep__doc { display: block; max-width: none; padding: 0; border: 0; border-radius: 0; box-shadow: none; }
        .rep__doc > * + * { margin-top: 5mm; }
        .rep__header { flex-direction: row; break-after: avoid; }
        .rep__meta { text-align: right; }
        .rep__meta-list div { justify-content: flex-end; }
        .rep__box-id, .rep__summary { break-inside: avoid; }
        .rep__qr { width: 30mm; height: 30mm; }
        .rep__group { display: block; }
        .rep__group-title { break-after: avoid; page-break-after: avoid; margin-bottom: 3mm; }
        .rep__cards { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4mm; }
        .rep__card { box-shadow: none; }
        .rep__photo { aspect-ratio: auto; height: 45mm; }
        .rep__photo-img { opacity: 1; }
        .rep__print-footer {
          display: block; position: fixed; right: 0; bottom: 0; left: 0; margin: 0; padding-top: 2mm;
          border-top: 1px solid #d1d5db; background: #fff; color: #4b5563; font-size: 9pt;
        }
        :host-context(.mw-print-margin-boxes) .rep__print-footer { display: none; }
      }
    `,
  ],
})
export class InventoryReportComponent {
  private readonly reportService = inject(ReportService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly boxPicker = inject(BoxPickerService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly document = inject(DOCUMENT);
  private readonly applicationOrigin = inject(APPLICATION_ORIGIN);

  private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });

  readonly boxId = computed(() => this.queryParams().get('boxId') || null);
  readonly includeSubboxes = computed(() => this.queryParams().get('includeSubboxes') !== '0');
  readonly returnTo = computed(() => {
    const value = this.queryParams().get('returnTo');
    return value && SAFE_RETURN.test(value) && !value.includes('//') ? value : null;
  });

  readonly report = signal<InventoryReport | null>(null);
  readonly loading = signal(true);
  readonly failure = signal<InventoryReportFailure | null>(null);
  private readonly reloadToken = signal(0);
  private readonly photos = signal<ReadonlyMap<string, PhotoState>>(new Map());
  private request?: Subscription;

  readonly photoItems = computed(() =>
    (this.report()?.boxes ?? []).flatMap((box) => box.items).filter((item) => !!item.photo_url).map((item) => item.id),
  );
  private readonly photoOrder = computed(() => new Map(this.photoItems().map((id, index) => [id, index])));
  readonly settledPhotos = computed(() => this.photos().size);
  readonly pendingPhotos = computed(() => this.photoItems().length - this.settledPhotos());
  readonly canPrint = computed(() => !!this.report() && !this.loading() && this.pendingPhotos() === 0);

  readonly scopeLabel = computed(() => {
    const scope = this.report()?.scope;
    if (!scope?.box) return 'Almacén completo';
    const path = scope.box.path.join(' › ');
    return scope.include_subboxes ? `Caja ${path} con sus subcajas` : `Caja ${path}, solo contenido directo`;
  });
  readonly generatedAt = computed(() => {
    const value = this.report()?.generated_at;
    return value ? dateTimeFormat.format(new Date(value)) : '';
  });
  readonly footerText = computed(() => {
    const data = this.report();
    return data ? `my-warehouse · Informe de inventario · ${data.warehouse.name} · Generado el ${this.generatedAt()}` : '';
  });
  readonly qr = computed<SafeHtml | null>(() => {
    const box = this.report()?.scope.box;
    if (!box) return null;
    const url = labelQrUrl(box.qr_token, this.applicationOrigin);
    if (!url) return null;
    // Generated locally from the box link: path data only, with the label escaped.
    return this.sanitizer.bypassSecurityTrustHtml(qrSvg(url, escapeHtml(`QR de la caja ${box.name}`)));
  });

  constructor() {
    const body = this.document.body;
    const root = this.document.documentElement;
    body.classList.add(REPORT_BODY_CLASS);
    if (supportsPageMarginBoxes()) root.classList.add(REPORT_MARGIN_BOXES_CLASS);

    effect(() => {
      const footer = this.footerText();
      // Read by the @page margin boxes, which only inherit from the root element.
      root.style.setProperty('--mw-report-footer', JSON.stringify(footer));
    });

    effect(() => {
      const warehouseId = this.warehouseService.selectedWarehouseId();
      const boxId = this.boxId();
      const includeSubboxes = this.includeSubboxes();
      this.reloadToken();
      untracked(() => this.load(warehouseId, boxId, includeSubboxes));
    });

    inject(DestroyRef).onDestroy(() => {
      this.request?.unsubscribe();
      body.classList.remove(REPORT_BODY_CLASS);
      root.classList.remove(REPORT_MARGIN_BOXES_CLASS);
      root.style.removeProperty('--mw-report-footer');
    });
  }

  reload(): void {
    this.reloadToken.update((value) => value + 1);
  }

  chooseWarehouse(): void {
    if (!this.boxId() && !this.failure()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { boxId: null, includeSubboxes: null },
      queryParamsHandling: 'merge',
    });
  }

  async chooseBox(): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) return;
    let boxes;
    try {
      boxes = await firstValueFrom(this.boxPicker.options(warehouseId));
    } catch (error) {
      // Keep the report on screen: only the box list could not be loaded.
      this.notifications.error(
        isConnectivityFailure(error)
          ? 'Sin conexión: no se pudieron cargar las cajas.'
          : 'No se pudieron cargar las cajas del almacén.',
      );
      return;
    }
    const chosen = await this.boxPicker.pick({
      boxes,
      title: 'Informe de una caja',
      currentBoxId: null,
      confirmLabel: 'Generar informe',
    });
    if (!chosen) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { boxId: chosen, includeSubboxes: null },
      queryParamsHandling: 'merge',
    });
  }

  setIncludeSubboxes(include: boolean): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { includeSubboxes: include ? null : '0' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  print(): void {
    if (this.canPrint()) this.document.defaultView?.print();
  }

  photoAllowed(itemId: string): boolean {
    const index = this.photoOrder().get(itemId);
    return index !== undefined && index < this.settledPhotos() + REPORT_PHOTO_CONCURRENCY;
  }

  photoState(itemId: string): PhotoState | undefined {
    return this.photos().get(itemId);
  }

  photoSettled(itemId: string, outcome: MediaSettlement): void {
    if (this.photos().has(itemId)) return;
    this.photos.update((current) => new Map(current).set(itemId, { outcome }));
  }

  formatNumber(value: number): string {
    return numberFormat.format(value);
  }

  formatDate(value: string): string {
    return dateFormat.format(new Date(value));
  }

  expiry(box: InventoryReportMedicationBox): string {
    return formatExpiry(box.expiry_month, box.expiry_year);
  }

  expiryStatus(box: InventoryReportMedicationBox): string {
    return medicationExpiryStatus(box.expiry_month, box.expiry_year);
  }

  expiryLabel(box: InventoryReportMedicationBox): string {
    switch (medicationExpiryStatus(box.expiry_month, box.expiry_year)) {
      case 'expired': return 'Caducada';
      case 'this-month': return 'Caduca este mes';
      case 'next-month': return 'Caduca el mes que viene';
      default: return 'Vigente';
    }
  }

  private load(warehouseId: string | null, boxId: string | null, includeSubboxes: boolean): void {
    this.request?.unsubscribe();
    this.report.set(null);
    this.photos.set(new Map());
    this.failure.set(null);
    if (!warehouseId) {
      this.loading.set(false);
      this.failure.set('error');
      return;
    }
    this.loading.set(true);
    this.request = this.reportService.inventoryReport(warehouseId, { boxId, includeSubboxes }).subscribe({
      next: (report) => {
        this.report.set(report);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.failure.set(inventoryReportFailure(error));
        this.loading.set(false);
      },
    });
  }
}
