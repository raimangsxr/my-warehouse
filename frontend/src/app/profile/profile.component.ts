import { DatePipe } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { PwaService } from '../services/pwa.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MwButtonDirective,
  ],
  template: `
    <div class="pf">
      <header class="pf__header">
        <h1 class="pf__title">Perfil</h1>
        <p class="pf__subtitle">Tu cuenta, tu contraseña y la aplicación en este dispositivo.</p>
      </header>

      <section class="pf__card" aria-labelledby="pf-data-title">
        @if (profileLoading) {
          <mat-progress-bar mode="indeterminate" />
        }
        <div>
          <h2 class="pf__card-title" id="pf-data-title">Datos personales</h2>
          <p class="pf__card-text">Tu nombre es el que ven los demás en la actividad. El email identifica tu cuenta y no se puede cambiar.</p>
        </div>
        <form [formGroup]="profileForm" (ngSubmit)="saveProfile()" class="pf__form">
          <mat-form-field class="pf__field">
            <mat-label>Nombre visible</mat-label>
            <mat-icon matPrefix>badge</mat-icon>
            <input matInput formControlName="displayName" maxlength="120" />
            <mat-hint align="end">{{ profileForm.controls.displayName.value.length }}/120</mat-hint>
          </mat-form-field>
          <mat-form-field class="pf__field">
            <mat-label>Email</mat-label>
            <mat-icon matPrefix>mail</mat-icon>
            <input matInput formControlName="email" readonly />
          </mat-form-field>
          <div class="pf__actions">
            <button type="submit" mwButton="primary" [loading]="profileLoading" [disabled]="profileLoading || profileForm.invalid">Guardar perfil</button>
          </div>
        </form>
      </section>

      <section class="pf__card" aria-labelledby="pf-security-title">
        @if (passwordLoading) {
          <mat-progress-bar mode="indeterminate" />
        }
        <div>
          <h2 class="pf__card-title" id="pf-security-title">Contraseña</h2>
          <p class="pf__card-text">Escribe la actual y la nueva, de al menos 8 caracteres.</p>
        </div>
        <form [formGroup]="passwordForm" (ngSubmit)="changePassword()" class="pf__form">
          <mat-form-field class="pf__field">
            <mat-label>Contraseña actual</mat-label>
            <mat-icon matPrefix>lock</mat-icon>
            <input matInput type="password" formControlName="currentPassword" autocomplete="current-password" />
          </mat-form-field>
          <mat-form-field class="pf__field">
            <mat-label>Nueva contraseña</mat-label>
            <mat-icon matPrefix>lock_reset</mat-icon>
            <input matInput type="password" formControlName="newPassword" autocomplete="new-password" />
          </mat-form-field>
          <div class="pf__actions">
            <button type="submit" mwButton="primary" [loading]="passwordLoading" [disabled]="passwordLoading || passwordForm.invalid">Actualizar contraseña</button>
          </div>
        </form>
      </section>

      <section class="pf__card" aria-labelledby="pf-app-title">
        <div>
          <h2 class="pf__card-title" id="pf-app-title">Aplicación</h2>
          <p class="pf__card-text">Instalación y actualizaciones en este dispositivo.</p>
        </div>
        <dl class="pf__facts">
          <div><dt>Instalada</dt><dd>{{ pwaService.isInstalled() ? 'Sí' : 'No' }}</dd></div>
          <div><dt>Versión instalada</dt><dd>{{ pwaService.currentVersionLabel() }}</dd></div>
          <div><dt>Nueva versión detectada</dt><dd>{{ pwaService.latestVersionLabel() || 'No' }}</dd></div>
          <div><dt>Última comprobación</dt><dd>{{ (pwaService.lastUpdateCheck() | date: 'short') || 'Todavía no realizada' }}</dd></div>
        </dl>
        @if (isAdministrator()) {
          <div class="pf__diag" aria-label="Diagnóstico">
            <h3 class="pf__diag-title">Diagnóstico</h3>
            <dl class="pf__facts">
              <div><dt>Service Worker</dt><dd>{{ pwaService.serviceWorkerEnabled() ? 'Activo' : 'Desactivado' }}</dd></div>
              <div><dt>Prompt de instalación</dt><dd>{{ pwaService.canInstall() ? 'Disponible' : 'No disponible' }}</dd></div>
              <div><dt>Actualización pendiente</dt><dd>{{ pwaService.updateAvailable() ? 'Sí' : 'No' }}</dd></div>
            </dl>
            @if (pwaService.lastUpdateError()) {
              <p class="pf__card-text pf__warn">{{ pwaService.lastUpdateError() }}</p>
            }
            @if (pwaService.showIosInstallHint()) {
              <p class="pf__card-text">En iPhone/iPad usa Safari y toca <strong>Compartir</strong> → <strong>Añadir a pantalla de inicio</strong>.</p>
            }
            <p class="pf__card-text">La API autenticada no se almacena en la caché de la aplicación.</p>
          </div>
        }
        <div class="pf__actions">
          @if (pwaService.canInstall()) {
            <button type="button" mwButton="primary" (click)="installApp()"><mat-icon aria-hidden="true">install_mobile</mat-icon>Instalar app</button>
          }
          <button type="button" mwButton="secondary" (click)="checkForAppUpdate()">Buscar actualización</button>
          @if (pwaService.updateAvailable()) {
            <button type="button" mwButton="primary" (click)="applyAppUpdate()">Aplicar actualización</button>
          }
        </div>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .pf {
      box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 760px; min-width: 0; margin: 0 auto;
      padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
    }
    .pf__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
    .pf__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
    .pf__card { display: grid; gap: var(--mw-space-4); min-width: 0; padding: var(--mw-space-5); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
    .pf__card-title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
    .pf__card-text { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .pf__warn { color: var(--mw-color-warning); }
    .pf__form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 var(--mw-space-3); }
    .pf__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); grid-column: 1 / -1; }
    .pf__actions .mat-icon { width: 18px; height: 18px; font-size: 18px; }
    .pf__facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--mw-space-2); margin: 0; }
    .pf__facts div { padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); min-width: 0; }
    .pf__facts dt { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); }
    .pf__facts dd { margin: 2px 0 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); overflow-wrap: anywhere; }
    .pf__diag { display: grid; gap: var(--mw-space-2); padding: var(--mw-space-3); border: 1px dashed var(--mw-color-border-strong); border-radius: var(--mw-radius-md); }
    .pf__diag-title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-sm); }
    @media (max-width: 599.98px) {
      .pf { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
      .pf__card { padding: var(--mw-space-4); }
      .pf__form { grid-template-columns: minmax(0, 1fr); }
      .pf__actions > button { flex: 1 1 100%; }
    }
  `]
})
export class ProfileComponent implements OnInit {
  profileLoading = false;
  passwordLoading = false;
  readonly isAdministrator = this.warehouseService.isSelectedWarehouseAdministrator;

  readonly profileForm = this.fb.nonNullable.group({
    displayName: ['', [Validators.maxLength(120)]],
    email: [''],
  });
  readonly passwordForm = this.fb.nonNullable.group({
    currentPassword: ['', [Validators.required, Validators.minLength(8)]],
    newPassword: ['', [Validators.required, Validators.minLength(8)]],
  });

  constructor(
    private readonly fb: FormBuilder,
    private readonly authService: AuthService,
    private readonly warehouseService: WarehouseService,
    private readonly notificationService: NotificationService,
    public readonly pwaService: PwaService,
  ) {}

  ngOnInit(): void {
    this.profileLoading = true;
    this.authService.me().subscribe({
      next: (user) => {
        this.profileLoading = false;
        this.profileForm.setValue({ displayName: user.display_name ?? '', email: user.email });
      },
      error: () => {
        this.profileLoading = false;
        this.notificationService.error('No se pudo cargar el perfil.');
      },
    });
  }

  saveProfile(): void {
    if (this.profileForm.invalid || this.profileLoading) return;
    this.profileLoading = true;
    this.authService.updateProfile(this.profileForm.controls.displayName.value.trim() || null).subscribe({
      next: (user) => {
        this.profileLoading = false;
        this.profileForm.patchValue({ displayName: user.display_name ?? '', email: user.email });
        this.notificationService.success('Perfil actualizado correctamente.');
      },
      error: () => {
        this.profileLoading = false;
        this.notificationService.error('No se pudo actualizar el perfil.');
      },
    });
  }

  changePassword(): void {
    if (this.passwordForm.invalid || this.passwordLoading) return;
    this.passwordLoading = true;
    const value = this.passwordForm.getRawValue();
    this.authService.changePassword(value.currentPassword, value.newPassword).subscribe({
      next: () => {
        this.passwordLoading = false;
        this.passwordForm.reset();
        this.notificationService.success('Contraseña actualizada correctamente.');
      },
      error: () => {
        this.passwordLoading = false;
        this.notificationService.error('No se pudo actualizar la contraseña. Revisa la contraseña actual.');
      },
    });
  }

  async installApp(): Promise<void> {
    const result = await this.pwaService.promptInstall();
    if (result === 'accepted') this.notificationService.success('La instalación de la app se ha iniciado.');
    else if (result === 'dismissed') this.notificationService.info('La instalación se ha pospuesto.');
    else this.notificationService.info('La instalación no está disponible en este momento.');
  }

  async checkForAppUpdate(): Promise<void> {
    const available = await this.pwaService.checkForUpdate();
    if (available || this.pwaService.updateAvailable()) {
      this.notificationService.info(`Nueva versión detectada: ${this.pwaService.latestVersionLabel() || 'disponible'}.`);
    } else if (this.pwaService.lastUpdateError()) {
      this.notificationService.error(this.pwaService.lastUpdateError()!);
    } else {
      this.notificationService.info(`La app ya está actualizada en la versión ${this.pwaService.currentVersionLabel()}.`);
    }
  }

  async applyAppUpdate(): Promise<void> {
    const result = await this.pwaService.activateUpdate();
    if (result.status === 'none') this.notificationService.info('No hay actualizaciones pendientes.');
    if (result.status === 'error') this.notificationService.error(result.message);
  }
}
