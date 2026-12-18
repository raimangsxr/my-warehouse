import { AfterViewInit, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Subscription } from 'rxjs';

import { NotificationService } from '../services/notification.service';
import {
  GeminiModelId,
  MedicationExpiryFailureCategory,
  SettingsService
} from '../services/settings.service';
import { SyncService } from '../services/sync.service';
import { TransferService, WarehouseExportPayload } from '../services/transfer.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { MwTone } from '../ui/status-badge.component';

export type SettingsSection = 'correo' | 'ia' | 'medicamentos' | 'sync' | 'copias';

const SECTIONS: ReadonlyArray<{ id: SettingsSection; label: string }> = [
  { id: 'correo', label: 'Correo' },
  { id: 'ia', label: 'IA' },
  { id: 'medicamentos', label: 'Avisos de medicamentos' },
  { id: 'sync', label: 'Sincronización' },
  { id: 'copias', label: 'Copias' },
];

function sectionFromHash(hash: string): SettingsSection {
  const id = hash.replace(/^#/, '');
  return SECTIONS.some((entry) => entry.id === id) ? (id as SettingsSection) : 'correo';
}

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    MwButtonDirective,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatSelectModule,
    MatCheckboxModule,
    MatIconModule,
    MatProgressBarModule
  ],
  template: `
    <div class="cfg">
      <header class="cfg__header">
        <h1 class="cfg__title">Configuración</h1>
        <p class="cfg__subtitle">Correo, IA, avisos de medicamentos, sincronización y copias del almacén activo.</p>
      </header>

      <nav class="cfg__tabs" role="tablist" aria-label="Secciones de configuración">
        @for (entry of sections; track entry.id) {
          <a
            role="tab"
            class="cfg__tab"
            [id]="'cfg-tab-' + entry.id"
            [href]="'#' + entry.id"
            [attr.aria-selected]="section === entry.id"
            [attr.aria-controls]="panelId(entry.id)"
            [attr.tabindex]="section === entry.id ? 0 : -1"
            (click)="selectSection(entry.id, $event)"
            (keydown)="onTabKeydown($event)"
          >
            <span class="cfg__tab-label">{{ entry.label }}<span class="mw-sr-only">: </span></span>
            <span class="cfg__status" [attr.data-tone]="status(entry.id).tone">
              <span class="cfg__dot" aria-hidden="true"></span>{{ status(entry.id).label }}
            </span>
          </a>
        }
      </nav>

      @if (section === 'correo') {
        <section class="cfg__panel" id="cfg-panel-correo" role="tabpanel" aria-labelledby="cfg-tab-correo">
          @if (smtpLoading) {
            <mat-progress-bar mode="indeterminate" />
          }
          <div class="cfg__intro">
            <h2 class="cfg__panel-title">Correo SMTP</h2>
            <p class="cfg__panel-text">Servidor con el que el almacén envía las invitaciones.</p>
          </div>

          <form [formGroup]="smtpForm" (ngSubmit)="saveSmtp()" class="cfg__form">
            <div class="cfg__grid">
              <mat-form-field>
                <mat-label>Servidor (host)</mat-label>
                <input matInput formControlName="host" autocomplete="off" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Puerto</mat-label>
                <input matInput type="number" formControlName="port" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Usuario</mat-label>
                <input matInput formControlName="username" autocomplete="off" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ smtpPasswordMasked ? 'Nueva contraseña (vacío para mantener la actual)' : 'Contraseña' }}</mat-label>
                <input matInput type="password" formControlName="password" autocomplete="new-password" />
                @if (smtpPasswordMasked) {
                  <mat-hint>Contraseña guardada: {{ smtpPasswordMasked }}</mat-hint>
                }
              </mat-form-field>
              <mat-form-field>
                <mat-label>Cifrado</mat-label>
                <mat-select formControlName="encryptionMode">
                  <mat-option value="starttls">STARTTLS</mat-option>
                  <mat-option value="ssl">SSL</mat-option>
                  <mat-option value="none">Ninguno</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field>
                <mat-label>Dirección del remitente</mat-label>
                <input matInput type="email" formControlName="fromAddress" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Nombre del remitente</mat-label>
                <input matInput formControlName="fromName" />
              </mat-form-field>
            </div>
            <div class="cfg__actions">
              <button type="submit" mwButton="primary" [loading]="smtpLoading" [disabled]="smtpForm.invalid || smtpLoading">Guardar correo</button>
            </div>
          </form>

          <div class="cfg__subsection">
            <h3 class="cfg__sub-title">Probar el envío</h3>
            <div class="cfg__inline">
              <mat-form-field class="cfg__grow">
                <mat-label>Enviar un correo de prueba a</mat-label>
                <input matInput type="email" [(ngModel)]="smtpTestEmail" [ngModelOptions]="{ standalone: true }" />
              </mat-form-field>
              <button type="button" mwButton="secondary" (click)="testSmtp()" [disabled]="smtpLoading || !smtpTestEmail.trim()">Enviar prueba</button>
            </div>
          </div>

          @if (smtpError) {
            <p class="cfg__error" role="alert">{{ smtpError }}</p>
          }
          @if (smtpMessage) {
            <p class="cfg__message" role="status">{{ smtpMessage }}</p>
          }
        </section>
      }

      @if (section === 'ia') {
        <section class="cfg__panel" id="ia" role="tabpanel" aria-labelledby="cfg-tab-ia">
          @if (llmLoading) {
            <mat-progress-bar mode="indeterminate" />
          }
          <div class="cfg__intro">
            <h2 class="cfg__panel-title">IA (Gemini)</h2>
            <p class="cfg__panel-text">Sugiere etiquetas y alias de los artículos y procesa las fotos de los lotes.</p>
          </div>

          <form [formGroup]="llmForm" (ngSubmit)="saveLlm()" class="cfg__form">
            <div class="cfg__grid">
              <mat-form-field>
                <mat-label>Proveedor</mat-label>
                <mat-select formControlName="provider">
                  <mat-option value="gemini">Gemini</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field>
                <mat-label>Idioma de las sugerencias</mat-label>
                <mat-select formControlName="language">
                  <mat-option value="es">Español</mat-option>
                  <mat-option value="en">Inglés</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field class="cfg__wide">
                <mat-label>{{ llmHasApiKey ? 'Nueva clave de API (vacío para mantener la actual)' : 'Clave de API' }}</mat-label>
                <input matInput [type]="llmApiKeyVisible ? 'text' : 'password'" formControlName="apiKey" autocomplete="off" />
                <button
                  mat-icon-button
                  matSuffix
                  type="button"
                  (click)="toggleLlmApiKeyVisibility()"
                  [attr.aria-label]="llmApiKeyVisible ? 'Ocultar clave de API' : 'Mostrar clave de API'"
                >
                  <mat-icon>{{ llmApiKeyVisible ? 'visibility_off' : 'visibility' }}</mat-icon>
                </button>
                <mat-hint>{{ llmHasApiKey ? 'Hay una clave guardada. No se muestra; escribe otra para reemplazarla.' : 'Falta la clave: sin ella no hay sugerencias automáticas.' }}</mat-hint>
              </mat-form-field>
            </div>

            <div class="cfg__checks">
              <mat-checkbox formControlName="autoTagsEnabled">Sugerir etiquetas automáticamente</mat-checkbox>
              <mat-checkbox formControlName="autoAliasEnabled">Sugerir alias automáticamente</mat-checkbox>
            </div>

            <mat-form-field class="cfg__narrow">
              <mat-label>Fotos procesadas a la vez en un lote</mat-label>
              <input matInput type="number" min="1" max="8" formControlName="intakeParallelism" />
              <mat-hint>Entre 1 y 8.</mat-hint>
            </mat-form-field>

            <div class="cfg__subsection">
              <div class="cfg__sub-head">
                <h3 class="cfg__sub-title">Orden de los modelos</h3>
                <button type="button" mwButton="ghost" size="sm" (click)="resetModelPriority()" [disabled]="llmLoading">Restablecer orden</button>
              </div>
              <p class="cfg__panel-text">Si un modelo falla o llega a su límite, se prueba el siguiente.</p>
              <ol class="cfg__models">
                @for (modelId of llmModelPriority; track modelId; let index = $index; let last = $last) {
                  <li class="cfg__model">
                    <span class="cfg__rank">{{ index + 1 }}</span>
                    <span class="cfg__model-name">{{ getGeminiModelLabel(modelId) }}</span>
                    <button mat-icon-button type="button" (click)="moveModelPriority(index, -1)" [disabled]="llmLoading || index === 0" [attr.aria-label]="'Subir ' + getGeminiModelLabel(modelId)">
                      <mat-icon>arrow_upward</mat-icon>
                    </button>
                    <button mat-icon-button type="button" (click)="moveModelPriority(index, 1)" [disabled]="llmLoading || last" [attr.aria-label]="'Bajar ' + getGeminiModelLabel(modelId)">
                      <mat-icon>arrow_downward</mat-icon>
                    </button>
                  </li>
                }
              </ol>
            </div>

            <div class="cfg__actions">
              <button type="submit" mwButton="primary" [loading]="llmLoading" [disabled]="llmLoading || llmForm.invalid">Guardar IA</button>
            </div>
          </form>

          @if (llmError) {
            <p class="cfg__error" role="alert">{{ llmError }}</p>
          }
          @if (llmMessage) {
            <p class="cfg__message" role="status">{{ llmMessage }}</p>
          }
        </section>
      }

      @if (section === 'sync') {
        <section class="cfg__panel" id="cfg-panel-sync" role="tabpanel" aria-labelledby="cfg-tab-sync">
          @if (syncLoading) {
            <mat-progress-bar mode="indeterminate" />
          }
          <div class="cfg__intro">
            <h2 class="cfg__panel-title">Sincronización</h2>
            <p class="cfg__panel-text">Los cambios hechos sin conexión esperan en este dispositivo hasta que se envían.</p>
          </div>
          <dl class="cfg__facts">
            <div><dt>Conexión</dt><dd>{{ syncOnline ? 'Con conexión' : 'Sin conexión' }}</dd></div>
            <div><dt>Cambios en cola</dt><dd>{{ syncQueueCount }}</dd></div>
            <div><dt>Conflictos abiertos</dt><dd>{{ syncConflictsCount }}</dd></div>
            <div><dt>Último cambio recibido</dt><dd>n.º {{ syncLastSeq }}</dd></div>
          </dl>
          <div class="cfg__actions">
            <button type="button" mwButton="primary" [loading]="syncLoading" (click)="forceSync()" [disabled]="syncLoading">Forzar sync</button>
            <button type="button" mwButton="secondary" (click)="refreshSyncStatus()" [disabled]="syncLoading">Refrescar estado</button>
            <a mwButton="ghost" routerLink="/app/conflicts">Ir a conflictos</a>
          </div>
          @if (syncError) {
            <p class="cfg__error" role="alert">{{ syncError }}</p>
          }
          @if (syncMessage) {
            <p class="cfg__message" role="status">{{ syncMessage }}</p>
          }
        </section>
      }

      @if (section === 'medicamentos') {
        <section class="cfg__panel" id="cfg-panel-medicamentos" role="tabpanel" aria-labelledby="cfg-tab-medicamentos">
          @if (medicationExpiryLoading) {
            <mat-progress-bar mode="indeterminate" />
          }
          <div class="cfg__intro">
            <h2 class="cfg__panel-title">Avisos de medicamentos</h2>
            <p class="cfg__panel-text">Resumen mensual de cajas disponibles que caducan este mes, el siguiente o ya han caducado.</p>
          </div>

          @if (!medicationExpirySmtpConfigured) {
            <p class="cfg__warning" role="status">
              Los avisos requieren configurar SMTP para este almacén.
              <button type="button" mwButton="ghost" size="sm" (click)="selectSection('correo')">Configurar correo</button>
            </p>
          }

          <form [formGroup]="medicationExpiryForm" (ngSubmit)="saveMedicationExpiry()" class="cfg__form">
            <div class="cfg__grid">
              <mat-form-field>
                <mat-label>Día del mes</mat-label>
                <input matInput type="number" min="1" max="28" formControlName="dayOfMonth" />
                <mat-hint>Entre 1 y 28.</mat-hint>
                @if (medicationExpiryForm.controls.dayOfMonth.invalid && medicationExpiryForm.controls.dayOfMonth.touched) {
                  <mat-error>El día debe estar entre 1 y 28.</mat-error>
                }
              </mat-form-field>
              <mat-form-field>
                <mat-label>Hora local</mat-label>
                <input matInput type="number" min="0" max="23" formControlName="hourOfDay" />
                <mat-hint>Hora completa, entre 0 y 23.</mat-hint>
                @if (medicationExpiryForm.controls.hourOfDay.invalid && medicationExpiryForm.controls.hourOfDay.touched) {
                  <mat-error>La hora debe estar entre 0 y 23.</mat-error>
                }
              </mat-form-field>
              <mat-form-field>
                <mat-label>Límite de intentos por mes</mat-label>
                <input matInput type="number" min="1" max="10" step="1" formControlName="maxAttempts" />
                <mat-hint>Entre 1 y 10; cuenta también el primer envío.</mat-hint>
                @if (medicationExpiryForm.controls.maxAttempts.invalid && medicationExpiryForm.controls.maxAttempts.touched) {
                  <mat-error>El límite debe ser un entero entre 1 y 10.</mat-error>
                }
              </mat-form-field>
            </div>
            <p class="cfg__panel-text">Zona horaria: Europe/Madrid.</p>
            <div class="cfg__actions">
              <button type="submit" mwButton="primary" [loading]="medicationExpiryLoading" [disabled]="medicationExpiryLoading || medicationExpiryForm.invalid">Guardar avisos</button>
            </div>
          </form>

          @if (medicationExpiryExhaustedDeliveries > 0) {
            <p class="cfg__warning" role="status">
              Este mes, {{ medicationExpiryExhaustedDeliveries }}
              {{ medicationExpiryExhaustedDeliveries === 1 ? 'entrega agotó' : 'entregas agotaron' }}
              el límite. Fallos: {{ medicationExpiryFailureCategoryLabels }}.
            </p>
          }

          @if (medicationExpiryError) {
            <p class="cfg__error" role="alert">{{ medicationExpiryError }}</p>
          }
          @if (medicationExpiryMessage) {
            <p class="cfg__message" role="status">{{ medicationExpiryMessage }}</p>
          }
        </section>
      }

      @if (section === 'copias') {
        <section class="cfg__panel" id="cfg-panel-copias" role="tabpanel" aria-labelledby="cfg-tab-copias">
          <div class="cfg__intro">
            <h2 class="cfg__panel-title">Copias</h2>
            <p class="cfg__panel-text">Descarga una copia en JSON del almacén o importa una para actualizar sus datos.</p>
          </div>
          <div class="cfg__copies">
            <div class="cfg__copy">
              <h3 class="cfg__sub-title">Exportar</h3>
              <p class="cfg__panel-text">Cajas, artículos y movimientos de stock en un archivo.</p>
              <button type="button" mwButton="secondary" (click)="exportWarehouse()"><mat-icon aria-hidden="true">download</mat-icon>Exportar JSON</button>
            </div>
            <div class="cfg__copy">
              <h3 class="cfg__sub-title">Importar</h3>
              <p class="cfg__panel-text">Actualiza o añade los elementos del archivo. Se pedirá confirmación antes de aplicarlo.</p>
              <label class="cfg__file">
                <span class="cfg__file-label">Elegir archivo JSON</span>
                <input #importInput class="cfg__file-input" type="file" accept="application/json" (change)="importWarehouse($event)" />
              </label>
            </div>
          </div>
          @if (transferError) {
            <p class="cfg__error" role="alert">{{ transferError }}</p>
          }
          @if (transferMessage) {
            <p class="cfg__message" role="status">{{ transferMessage }}</p>
          }
        </section>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .cfg {
        box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 960px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .cfg__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .cfg__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
      .cfg__tabs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--mw-space-2); }
      .cfg__tab {
        display: grid; gap: 2px; min-width: 0; padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg);
        background: var(--mw-color-surface); color: var(--mw-color-ink); text-decoration: none;
      }
      .cfg__tab:hover { border-color: var(--mw-color-border-strong); }
      .cfg__tab[aria-selected='true'] { border-color: var(--mw-color-accent); box-shadow: inset 0 0 0 1px var(--mw-color-accent); }
      .cfg__tab:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .cfg__tab-label { font-weight: var(--mw-font-weight-semibold); }
      .cfg__status { display: inline-flex; align-items: center; gap: 6px; min-width: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); overflow-wrap: anywhere; }
      .cfg__dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--mw-color-subtle); }
      .cfg__status[data-tone='success'] .cfg__dot { background: var(--mw-color-success); }
      .cfg__status[data-tone='warning'] .cfg__dot { background: var(--mw-color-warning); }
      .cfg__status[data-tone='danger'] .cfg__dot { background: var(--mw-color-danger); }
      .cfg__panel {
        display: grid; gap: var(--mw-space-4); min-width: 0; padding: var(--mw-space-5); border: 1px solid var(--mw-color-border);
        border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); scroll-margin-top: var(--mw-space-6);
      }
      .cfg__panel-title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
      .cfg__panel-text { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .cfg__form { display: grid; gap: var(--mw-space-3); min-width: 0; }
      .cfg__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 var(--mw-space-3); }
      .cfg__wide { grid-column: 1 / -1; }
      .cfg__narrow { max-width: 320px; }
      .cfg__checks { display: flex; flex-wrap: wrap; gap: var(--mw-space-2) var(--mw-space-5); }
      .cfg__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .cfg__actions .mat-icon, .cfg__copy .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .cfg__subsection { display: grid; gap: var(--mw-space-2); padding-top: var(--mw-space-3); border-top: 1px solid var(--mw-color-border); }
      .cfg__sub-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--mw-space-2); }
      .cfg__sub-title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
      .cfg__inline { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--mw-space-3); }
      .cfg__inline > button { margin-top: 8px; }
      .cfg__grow { flex: 1 1 240px; min-width: 0; }
      .cfg__models { display: grid; gap: var(--mw-space-2); margin: 0; padding: 0; list-style: none; }
      .cfg__model { display: flex; align-items: center; gap: var(--mw-space-2); padding: var(--mw-space-1) var(--mw-space-1) var(--mw-space-1) var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); }
      .cfg__rank { display: inline-grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: 50%; background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); }
      .cfg__model-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .cfg__facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--mw-space-3); margin: 0; }
      .cfg__facts div { padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); }
      .cfg__facts dt { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
      .cfg__facts dd { margin: 2px 0 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
      .cfg__copies { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--mw-space-3); }
      .cfg__copy { display: grid; align-content: start; justify-items: start; gap: var(--mw-space-2); padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-md); }
      .cfg__file { display: grid; gap: var(--mw-space-1); max-width: 100%; }
      .cfg__file-label { font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .cfg__file-input { max-width: 100%; font: inherit; font-size: var(--mw-font-size-sm); }
      .cfg__error { margin: 0; color: var(--mw-color-danger); }
      .cfg__message { margin: 0; color: var(--mw-color-success); }
      .cfg__warning { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-warning-tint); color: var(--mw-color-ink); }
      @media (max-width: 719.98px) {
        .cfg { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
        .cfg__tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .cfg__panel { padding: var(--mw-space-4); }
        .cfg__grid, .cfg__copies { grid-template-columns: minmax(0, 1fr); }
      }
    `
  ]
})
export class SettingsComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly sections = SECTIONS;
  /** The open section; `#correo`, `#ia`, `#sync` and `#copias` link straight to one. */
  section: SettingsSection = typeof window === 'undefined' ? 'correo' : sectionFromHash(window.location.hash);
  /** Saved SMTP host and sender, as last loaded or saved: what makes Correo «Configurado». */
  smtpConfigured = false;
  /** Whether a Gemini key is stored. The key itself is never shown again. */
  llmHasApiKey = false;
  readonly selectedWarehouseId = this.warehouseService.getSelectedWarehouseId();
  readonly geminiModelCatalog: ReadonlyArray<{ id: GeminiModelId; label: string }> = [
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
    { id: 'gemini-3-flash', label: 'Gemini 3 Flash' },
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite' }
  ];
  readonly defaultLlmModelPriority: GeminiModelId[] = this.geminiModelCatalog.map((model) => model.id);

  smtpLoading = false;
  smtpError = '';
  smtpMessage = '';
  smtpPasswordMasked: string | null = null;
  smtpTestEmail = '';

  llmLoading = false;
  llmError = '';
  llmMessage = '';
  llmApiKeyVisible = false;
  llmModelPriority: GeminiModelId[] = [...this.defaultLlmModelPriority];

  syncLoading = false;
  syncMessage = '';
  syncError = '';
  syncOnline = true;
  syncQueueCount = 0;
  syncConflictsCount = 0;
  syncLastSeq = 0;

  medicationExpiryLoading = false;
  medicationExpiryError = '';
  medicationExpiryMessage = '';
  medicationExpirySmtpConfigured = false;
  medicationExpiryDay = 1;
  medicationExpiryHour = 2;
  medicationExpiryExhaustedDeliveries = 0;
  medicationExpiryFailureCategories: MedicationExpiryFailureCategory[] = [];

  transferMessage = '';
  transferError = '';

  private onlineSub?: Subscription;

  readonly smtpForm = this.fb.nonNullable.group({
    host: ['', [Validators.required]],
    port: [587, [Validators.required]],
    username: [''],
    password: [''],
    encryptionMode: ['starttls', [Validators.required]],
    fromAddress: ['', [Validators.required]],
    fromName: ['']
  });

  readonly llmForm = this.fb.nonNullable.group({
    provider: ['gemini', [Validators.required]],
    language: ['es' as 'es' | 'en', [Validators.required]],
    apiKey: [''],
    intakeParallelism: [4, [Validators.required, Validators.min(1), Validators.max(8)]],
    autoTagsEnabled: true,
    autoAliasEnabled: true
  });

  readonly medicationExpiryForm = this.fb.nonNullable.group({
    dayOfMonth: [1, [Validators.required, Validators.min(1), Validators.max(28)]],
    hourOfDay: [2, [Validators.required, Validators.min(0), Validators.max(23)]],
    maxAttempts: [3, [Validators.required, Validators.min(1), Validators.max(10), Validators.pattern(/^\d+$/)]]
  });

  constructor(
    private readonly fb: FormBuilder,
    private readonly settingsService: SettingsService,
    private readonly syncService: SyncService,
    private readonly transferService: TransferService,
    private readonly warehouseService: WarehouseService,
    private readonly notificationService: NotificationService
  ) {}

  /** «Configurar IA» (from a batch) links here with #ia: open that section and bring it into view. */
  ngAfterViewInit(): void {
    if (typeof window !== 'undefined' && window.location.hash === '#ia') {
      setTimeout(() => document.getElementById('ia')?.scrollIntoView?.({ block: 'start' }));
    }
  }

  /** The IA panel keeps its historical `#ia` id (deep links); the others use `cfg-panel-<id>`. */
  panelId(section: SettingsSection): string {
    return section === 'ia' ? 'ia' : `cfg-panel-${section}`;
  }

  /** Arrow keys, Home and End move between the tabs and select the focused one. */
  onTabKeydown(event: KeyboardEvent): void {
    const index = SECTIONS.findIndex((entry) => entry.id === this.section);
    const last = SECTIONS.length - 1;
    const next =
      event.key === 'ArrowRight' ? (index + 1) % SECTIONS.length
      : event.key === 'ArrowLeft' ? (index - 1 + SECTIONS.length) % SECTIONS.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : -1;
    if (next < 0) return;
    event.preventDefault();
    const target = SECTIONS[next].id;
    this.selectSection(target);
    if (typeof document !== 'undefined') document.getElementById(`cfg-tab-${target}`)?.focus();
  }

  selectSection(section: SettingsSection, event?: Event): void {
    event?.preventDefault();
    this.section = section;
    if (typeof window !== 'undefined') {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${section}`);
    }
  }

  /** The state dot of each section, from what is loaded: no secret is needed to compute it. */
  status(section: SettingsSection): { tone: MwTone; label: string } {
    switch (section) {
      case 'correo':
        return this.smtpConfigured ? { tone: 'success', label: 'Configurado' } : { tone: 'warning', label: 'Sin configurar' };
      case 'ia':
        return this.llmHasApiKey ? { tone: 'success', label: 'Configurada' } : { tone: 'warning', label: 'Falta la clave' };
      case 'medicamentos':
        return this.medicationExpirySmtpConfigured
          ? { tone: 'success', label: `Día ${this.medicationExpiryDay} · ${String(this.medicationExpiryHour).padStart(2, '0')}:00` }
          : { tone: 'warning', label: 'SMTP pendiente' };
      case 'sync':
        if (!this.syncOnline) return { tone: 'warning', label: 'Sin conexión' };
        if (this.syncConflictsCount) return { tone: 'danger', label: this.syncConflictsCount === 1 ? '1 conflicto' : `${this.syncConflictsCount} conflictos` };
        if (this.syncQueueCount) return { tone: 'warning', label: this.syncQueueCount === 1 ? '1 cambio en cola' : `${this.syncQueueCount} cambios en cola` };
        return { tone: 'success', label: 'Al día' };
      case 'copias':
        return { tone: 'neutral', label: 'Exportar o importar' };
    }
  }

  get medicationExpiryFailureCategoryLabels(): string {
    const labels: Record<MedicationExpiryFailureCategory, string> = {
      authentication: 'autenticación',
      configuration: 'configuración',
      connection: 'conexión',
      delivery: 'rechazo de entrega',
      timeout: 'tiempo de espera',
      uncertain: 'resultado incierto',
      unexpected: 'fallo inesperado'
    };
    return this.medicationExpiryFailureCategories.map((category) => labels[category]).join(', ');
  }

  ngOnInit(): void {
    this.syncOnline = this.syncService.isOnline();
    this.onlineSub = this.syncService.online$.subscribe((online) => {
      this.syncOnline = online;
    });
    this.loadSettings();
    this.refreshSyncStatus();
  }

  ngOnDestroy(): void {
    this.onlineSub?.unsubscribe();
  }

  saveSmtp(): void {
    if (!this.selectedWarehouseId || this.smtpForm.invalid || this.smtpLoading) {
      return;
    }
    this.smtpLoading = true;
    this.smtpError = '';
    this.smtpMessage = '';
    const raw = this.smtpForm.getRawValue();
    this.settingsService
      .updateSmtpSettings(this.selectedWarehouseId, {
        host: raw.host.trim(),
        port: Number(raw.port),
        username: raw.username || null,
        password: raw.password || null,
        encryption_mode: raw.encryptionMode,
        from_address: raw.fromAddress.trim(),
        from_name: raw.fromName || null
      })
      .subscribe({
        next: (res) => {
          this.smtpLoading = false;
          this.smtpMessage = 'Correo guardado.';
          this.notificationService.success(this.smtpMessage);
          this.smtpPasswordMasked = res.password_masked;
          this.smtpConfigured = !!(res.host && res.from_address);
          this.medicationExpirySmtpConfigured = !!(
            res.host?.trim() &&
            res.from_address?.trim() &&
            (!res.username || res.has_password)
          );
          this.smtpForm.patchValue({ password: '' });
        },
        error: () => {
          this.smtpLoading = false;
          this.smtpError = 'No se pudo guardar el correo.';
          this.notificationService.error(this.smtpError);
        }
      });
  }

  testSmtp(): void {
    if (!this.selectedWarehouseId || !this.smtpTestEmail.trim() || this.smtpLoading) {
      return;
    }
    this.smtpLoading = true;
    this.smtpError = '';
    this.smtpMessage = '';
    this.settingsService.testSmtpSettings(this.selectedWarehouseId, this.smtpTestEmail.trim()).subscribe({
      next: (res) => {
        this.smtpLoading = false;
        this.smtpMessage = res.message;
        this.notificationService.success(res.message || 'Correo de prueba enviado.');
      },
      error: (err) => {
        this.smtpLoading = false;
        this.smtpError = err?.error?.detail || 'No se pudo enviar el correo de prueba.';
        this.notificationService.error(this.smtpError);
      }
    });
  }

  saveLlm(): void {
    if (!this.selectedWarehouseId || this.llmLoading || this.llmForm.invalid) {
      return;
    }
    this.llmLoading = true;
    this.llmError = '';
    this.llmMessage = '';
    const raw = this.llmForm.getRawValue();
    this.settingsService
      .updateLlmSettings(this.selectedWarehouseId, {
        provider: raw.provider.trim(),
        language: raw.language,
        model_priority: [...this.llmModelPriority],
        intake_parallelism: Number(raw.intakeParallelism),
        api_key: raw.apiKey || null,
        auto_tags_enabled: raw.autoTagsEnabled,
        auto_alias_enabled: raw.autoAliasEnabled
      })
      .subscribe({
        next: (res) => {
          this.llmLoading = false;
          this.llmMessage = 'IA guardada.';
          this.notificationService.success(this.llmMessage);
          // The stored key is never put back in the form: an empty field keeps it.
          this.llmForm.patchValue({ apiKey: '' });
          this.llmHasApiKey = res.has_api_key;
          this.llmModelPriority = this.normalizeModelPriority(res.model_priority);
          this.llmApiKeyVisible = false;
        },
        error: () => {
          this.llmLoading = false;
          this.llmError = 'No se pudo guardar la IA.';
          this.notificationService.error(this.llmError);
        }
      });
  }

  saveMedicationExpiry(): void {
    if (!this.selectedWarehouseId || this.medicationExpiryLoading || this.medicationExpiryForm.invalid) {
      return;
    }
    this.medicationExpiryLoading = true;
    this.medicationExpiryError = '';
    this.medicationExpiryMessage = '';
    const raw = this.medicationExpiryForm.getRawValue();
    this.settingsService
      .updateMedicationExpirySettings(this.selectedWarehouseId, {
        day_of_month: Number(raw.dayOfMonth),
        hour_of_day: Number(raw.hourOfDay),
        max_attempts: Number(raw.maxAttempts)
      })
      .subscribe({
        next: (res) => {
          this.medicationExpiryLoading = false;
          this.medicationExpiryMessage = 'Configuración de avisos guardada.';
          this.notificationService.success(this.medicationExpiryMessage);
          this.medicationExpiryDay = res.day_of_month;
          this.medicationExpiryHour = res.hour_of_day;
          this.medicationExpiryForm.patchValue({ maxAttempts: res.max_attempts });
          this.medicationExpiryExhaustedDeliveries = res.exhausted_deliveries;
          this.medicationExpiryFailureCategories = res.exhausted_failure_categories;
          this.medicationExpirySmtpConfigured = res.smtp_configured;
        },
        error: () => {
          this.medicationExpiryLoading = false;
          this.medicationExpiryError = 'No se pudo guardar la configuración de avisos.';
          this.notificationService.error(this.medicationExpiryError);
        }
      });
  }

  getGeminiModelLabel(modelId: GeminiModelId): string {
    return this.geminiModelCatalog.find((entry) => entry.id === modelId)?.label || modelId;
  }

  moveModelPriority(index: number, offset: -1 | 1): void {
    const target = index + offset;
    if (target < 0 || target >= this.llmModelPriority.length) {
      return;
    }
    const next = [...this.llmModelPriority];
    const [selected] = next.splice(index, 1);
    next.splice(target, 0, selected);
    this.llmModelPriority = next;
  }

  resetModelPriority(): void {
    this.llmModelPriority = [...this.defaultLlmModelPriority];
  }

  toggleLlmApiKeyVisibility(): void {
    this.llmApiKeyVisible = !this.llmApiKeyVisible;
  }

  async refreshSyncStatus(): Promise<void> {
    if (!this.selectedWarehouseId) {
      return;
    }

    this.syncError = '';
    try {
      this.syncQueueCount = await this.syncService.getQueueCount(this.selectedWarehouseId);
      const pull = await this.syncService.pull(this.selectedWarehouseId);
      this.syncConflictsCount = pull.conflicts.length;
      this.syncLastSeq = pull.last_seq;
      this.syncMessage = pull.has_more ? 'Quedan cambios pendientes. Pulsa «Refrescar estado» para continuar.' : '';
    } catch {
      this.syncError = 'No se pudo refrescar el estado de sync.';
    }
  }

  async forceSync(): Promise<void> {
    if (!this.selectedWarehouseId) {
      return;
    }

    this.syncLoading = true;
    this.syncError = '';
    this.syncMessage = '';
    try {
      const summary = await this.syncService.forceSync(this.selectedWarehouseId);
      this.syncQueueCount = summary.queueCountAfter;
      this.syncConflictsCount = summary.conflicts;
      this.syncLastSeq = summary.lastSeq;
      const rejected = summary.rejected > 0 ? ` Descartados por purga: ${summary.rejected}.` : '';
      this.syncMessage = summary.hasMore
        ? `Sync parcial. Aplicados: ${summary.applied}, cola restante: ${summary.queueCountAfter}.${rejected} Quedan cambios pendientes; pulsa «Forzar sync» para continuar.`
        : `Sync completado. Aplicados: ${summary.applied}, cola restante: ${summary.queueCountAfter}.${rejected}`;
      this.notificationService.success(this.syncMessage);
    } catch {
      this.syncError = 'No se pudo ejecutar la sincronización.';
      this.notificationService.error(this.syncError);
    } finally {
      this.syncLoading = false;
    }
  }

  exportWarehouse(): void {
    if (!this.selectedWarehouseId) {
      return;
    }

    this.transferError = '';
    this.transferMessage = '';
    this.transferService.exportWarehouse(this.selectedWarehouseId).subscribe({
      next: (snapshot) => {
        this.downloadSnapshot(snapshot);
        this.transferMessage = 'Copia exportada.';
        this.notificationService.success(this.transferMessage);
      },
      error: () => {
        this.transferError = 'No se pudo exportar el almacén.';
        this.notificationService.error(this.transferError);
      }
    });
  }

  async importWarehouse(event: Event): Promise<void> {
    if (!this.selectedWarehouseId) {
      return;
    }

    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    if (!file) {
      return;
    }

    this.transferError = '';
    this.transferMessage = '';

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as WarehouseExportPayload;
      const confirmed = await this.confirmDialog.confirm({
        title: '¿Importar este archivo?',
        message: 'Se añadirán o actualizarán las cajas, artículos y movimientos del archivo en el almacén activo. Esta acción modifica sus datos.',
        itemName: file.name,
        confirmLabel: 'Importar',
      });
      if (!confirmed) {
        return;
      }
      this.transferService.importWarehouse(this.selectedWarehouseId, parsed).subscribe({
        next: (res) => {
          this.transferMessage = `Importado: ${res.boxes_upserted} cajas, ${res.items_upserted} artículos, ${res.medication_boxes_upserted} cajas físicas y ${res.stock_movements_upserted} movimientos.`;
          this.notificationService.success('Importación completada correctamente.');
        },
        error: () => {
          this.transferError = 'No se pudo importar el JSON.';
          this.notificationService.error(this.transferError);
        }
      });
    } catch {
      this.transferError = 'Archivo JSON inválido.';
      this.notificationService.error(this.transferError);
    } finally {
      input.value = '';
    }
  }

  private downloadSnapshot(snapshot: WarehouseExportPayload): void {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    a.download = `my-warehouse-export-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  private loadSettings(): void {
    if (!this.selectedWarehouseId) {
      return;
    }
    this.medicationExpiryExhaustedDeliveries = 0;
    this.medicationExpiryFailureCategories = [];
    this.medicationExpiryForm.patchValue({ maxAttempts: 3 });
    this.settingsService.getSmtpSettings(this.selectedWarehouseId).subscribe({
      next: (smtp) => {
        this.smtpForm.patchValue({
          host: smtp.host || '',
          port: smtp.port || 587,
          username: smtp.username || '',
          encryptionMode: smtp.encryption_mode || 'starttls',
          fromAddress: smtp.from_address || '',
          fromName: smtp.from_name || ''
        });
        this.smtpPasswordMasked = smtp.password_masked;
        this.smtpConfigured = !!(smtp.host && smtp.from_address);
      }
    });
    this.settingsService.getLlmSettings(this.selectedWarehouseId).subscribe({
      next: (llm) => {
        this.llmForm.patchValue({
          provider: llm.provider,
          language: llm.language,
          apiKey: '',
          intakeParallelism: llm.intake_parallelism,
          autoTagsEnabled: llm.auto_tags_enabled,
          autoAliasEnabled: llm.auto_alias_enabled
        });
        this.llmModelPriority = this.normalizeModelPriority(llm.model_priority);
        this.llmHasApiKey = llm.has_api_key;
      }
    });
    this.settingsService.getMedicationExpirySettings(this.selectedWarehouseId).subscribe({
      next: (settings) => {
        this.medicationExpiryForm.patchValue({
          dayOfMonth: settings.day_of_month,
          hourOfDay: settings.hour_of_day,
          maxAttempts: settings.max_attempts
        });
        this.medicationExpiryDay = settings.day_of_month;
        this.medicationExpiryHour = settings.hour_of_day;
        this.medicationExpiryExhaustedDeliveries = settings.exhausted_deliveries;
        this.medicationExpiryFailureCategories = settings.exhausted_failure_categories;
        this.medicationExpirySmtpConfigured = settings.smtp_configured;
      },
      error: () => {
        this.medicationExpiryError = 'No se pudo cargar la configuración de avisos.';
      }
    });
  }

  private normalizeModelPriority(input: GeminiModelId[] | null | undefined): GeminiModelId[] {
    if (!input || input.length !== this.defaultLlmModelPriority.length) {
      return [...this.defaultLlmModelPriority];
    }
    const unique = Array.from(new Set(input));
    if (unique.length !== this.defaultLlmModelPriority.length) {
      return [...this.defaultLlmModelPriority];
    }
    const allowed = new Set(this.defaultLlmModelPriority);
    if (unique.some((model) => !allowed.has(model))) {
      return [...this.defaultLlmModelPriority];
    }
    return [...input];
  }
}
