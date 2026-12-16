import { Component, OnInit, computed, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { NotificationService } from '../services/notification.service';
import { AuthService } from '../services/auth.service';
import { WarehouseInviteResponse, WarehouseMember, WarehouseRole, WarehouseService } from '../services/warehouse.service';
import { ROLE_LABELS } from '../shell/navigation';
import { MwButtonDirective } from '../ui/button.directive';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { MwStatusBadgeComponent, MwTone } from '../ui/status-badge.component';

const DELIVERY_TONES: Record<WarehouseInviteResponse['email_delivery_status'], MwTone> = {
  sent: 'success',
  not_requested: 'neutral',
  not_configured: 'warning',
  failed: 'danger',
};

/**
 * Miembros: who can enter the active warehouse, an invitation form for it (email optional, Contribuidor
 * by default, copyable link and delivery state), role changes with «Guardar rol», Retirar, and the fixed
 * permissions of each role.
 */
@Component({
  selector: 'app-members',
  standalone: true,
  imports: [ReactiveFormsModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MwButtonDirective, MwStatusBadgeComponent],
  template: `
    <div class="mb">
      <header class="mb__header">
        <h1 class="mb__title">Miembros</h1>
        <p class="mb__subtitle">
          Quién puede entrar en <strong>{{ warehouseName() }}</strong> y qué puede hacer. Debe haber siempre al menos un Administrador.
        </p>
      </header>

      @if (errorMessage) {
        <p class="mb__error" role="alert">{{ errorMessage }}</p>
      }

      <section class="mb__card" aria-labelledby="mb-invite-title">
        <div>
          <h2 class="mb__card-title" id="mb-invite-title">Invitar a {{ warehouseName() }}</h2>
          <p class="mb__card-text">Genera un enlace de invitación. Si escribes un email, también se envía por correo. Para invitar a otro almacén, cámbialo desde la navegación.</p>
        </div>
        <form class="mb__invite" [formGroup]="inviteForm" (ngSubmit)="createInvite()">
          <mat-form-field class="mb__grow">
            <mat-label>Email (opcional)</mat-label>
            <mat-icon matPrefix>mail</mat-icon>
            <input matInput type="email" formControlName="email" autocomplete="off" />
            @if (inviteForm.controls.email.invalid) {
              <mat-error>Escribe un email válido o déjalo vacío.</mat-error>
            }
          </mat-form-field>
          <mat-form-field class="mb__role">
            <mat-label>Rol</mat-label>
            <mat-select formControlName="role">
              <mat-option value="contributor">{{ roleLabels.contributor }}</mat-option>
              <mat-option value="administrator">{{ roleLabels.administrator }}</mat-option>
            </mat-select>
          </mat-form-field>
          <button type="submit" mwButton="primary" class="mb__submit" [loading]="inviteLoading" [disabled]="inviteForm.invalid || inviteLoading">Generar invitación</button>
        </form>
        @if (inviteError) {
          <p class="mb__error" role="alert">{{ inviteError }}</p>
        }
        @if (invite; as current) {
          <div class="mb__result" role="status">
            <div class="mb__result-head">
              <mw-status-badge [tone]="deliveryTone(current)">{{ inviteMessage }}</mw-status-badge>
              <span class="mb__result-role">Rol: {{ roleLabels[current.role] }}</span>
            </div>
            <div class="mb__link">
              <label class="mb__link-label" for="mb-invite-link">Enlace de invitación</label>
              <span class="mb__link-row">
                <input id="mb-invite-link" class="mb__link-input" type="text" readonly [value]="inviteLink" (focus)="$any($event.target).select()" />
                <button type="button" mwButton="secondary" size="sm" (click)="copyLink()"><mat-icon aria-hidden="true">content_copy</mat-icon>Copiar enlace</button>
              </span>
            </div>
            <p class="mb__token">Código: <code>{{ inviteToken }}</code></p>
          </div>
        }
      </section>

      <section class="mb__card" aria-labelledby="mb-list-title">
        <h2 class="mb__card-title" id="mb-list-title">Personas con acceso <span class="mb__count">{{ members.length }}</span></h2>
        @if (members.length) {
          <ul class="mb__list">
            @for (member of members; track member.user_id) {
              <li class="mb__member">
                <span class="mb__avatar" aria-hidden="true">{{ initial(member) }}</span>
                <div class="mb__identity">
                  <p class="mb__name">{{ memberLabel(member) }}@if (isMe(member)) {<span class="mb__me"> (tú)</span>}</p>
                  @if (member.display_name) {
                    <p class="mb__email">{{ member.email }}</p>
                  }
                </div>
                <div class="mb__controls">
                  <mat-form-field class="mb__role" subscriptSizing="dynamic">
                    <mat-label>Rol</mat-label>
                    <mat-select
                      [value]="pendingRoles[member.user_id] || member.role"
                      (selectionChange)="setPendingRole(member.user_id, $event.value)"
                      [disabled]="savingUserId === member.user_id || removingUserId === member.user_id"
                      [attr.aria-label]="'Rol de ' + memberLabel(member)"
                    >
                      <mat-option value="administrator">{{ roleLabels.administrator }}</mat-option>
                      <mat-option value="contributor">{{ roleLabels.contributor }}</mat-option>
                    </mat-select>
                  </mat-form-field>
                  @if (hasRoleChanged(member)) {
                    <button type="button" mwButton="primary" size="sm" [loading]="savingUserId === member.user_id" [disabled]="savingUserId === member.user_id || removingUserId === member.user_id" (click)="saveRole(member)">Guardar rol</button>
                  }
                  @if (canRemoveMember(member)) {
                    <button
                      type="button"
                      mwButton="ghost"
                      size="sm"
                      class="mb__remove"
                      [attr.aria-label]="'Retirar a ' + memberLabel(member)"
                      [loading]="removingUserId === member.user_id"
                      [disabled]="savingUserId === member.user_id || removingUserId === member.user_id"
                      (click)="removeMember(member)"
                    >
                      <mat-icon aria-hidden="true">person_remove</mat-icon>Retirar
                    </button>
                  }
                </div>
              </li>
            }
          </ul>
        } @else if (!errorMessage) {
          <p class="mb__card-text">No se encontraron miembros.</p>
        }
      </section>

      <section class="mb__card" aria-labelledby="mb-perms-title">
        <div>
          <h2 class="mb__card-title" id="mb-perms-title">Permisos efectivos</h2>
          <p class="mb__card-text">Los permisos son fijos por rol y no admiten excepciones individuales.</p>
        </div>
        <div class="mb__table-wrap">
          <table class="mb__table">
            <thead>
              <tr><th scope="col">Capacidad</th><th scope="col">{{ roleLabels.administrator }}</th><th scope="col">{{ roleLabels.contributor }}</th></tr>
            </thead>
            <tbody>
              @for (permission of permissions; track permission.label) {
                <tr>
                  <th scope="row">{{ permission.label }}</th>
                  <td><mat-icon class="mb__yes" aria-label="Permitido">check_circle</mat-icon></td>
                  <td>
                    <mat-icon [class.mb__yes]="permission.contributor" [class.mb__no]="!permission.contributor" [attr.aria-label]="permission.contributor ? 'Permitido' : 'Denegado'">
                      {{ permission.contributor ? 'check_circle' : 'block' }}
                    </mat-icon>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .mb {
      box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 960px; min-width: 0; margin: 0 auto;
      padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
    }
    .mb__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
    .mb__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
    .mb__error { margin: 0; color: var(--mw-color-danger); }
    .mb__card { display: grid; gap: var(--mw-space-4); min-width: 0; padding: var(--mw-space-5); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
    .mb__card-title { display: flex; align-items: center; gap: var(--mw-space-2); margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); overflow-wrap: anywhere; }
    .mb__card-text { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .mb__count { padding: 2px 8px; border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted); font-size: var(--mw-font-size-xs); }
    .mb__invite { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0 var(--mw-space-3); }
    .mb__grow { flex: 1 1 260px; min-width: 0; }
    .mb__role { flex: 0 1 200px; min-width: 0; }
    .mb__submit { margin-top: 8px; }
    .mb__result { display: grid; gap: var(--mw-space-3); padding: var(--mw-space-4); border-radius: var(--mw-radius-md); background: var(--mw-color-surface-muted); min-width: 0; }
    .mb__result-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2) var(--mw-space-3); }
    .mb__result-role { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    .mb__link { display: grid; gap: var(--mw-space-1); min-width: 0; }
    .mb__link-label { font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
    .mb__link-row { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); min-width: 0; }
    .mb__link-input {
      flex: 1 1 240px; min-width: 0; min-height: 36px; padding: 0 var(--mw-space-3); border: 1px solid var(--mw-color-border-strong);
      border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-ink); font: inherit; font-size: var(--mw-font-size-sm);
    }
    .mb__link .mat-icon { width: 18px; height: 18px; font-size: 18px; }
    .mb__token { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); overflow-wrap: anywhere; }
    .mb__list { display: grid; margin: 0; padding: 0; list-style: none; }
    .mb__member { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-3); min-width: 0; padding: var(--mw-space-3) 0; }
    .mb__member + .mb__member { border-top: 1px solid var(--mw-color-border); }
    .mb__avatar { display: inline-grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 50%; background: var(--mw-color-accent-tint); color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
    .mb__identity { flex: 1 1 200px; min-width: 0; }
    .mb__name { margin: 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-medium); overflow-wrap: anywhere; }
    .mb__me { color: var(--mw-color-muted); font-weight: var(--mw-font-weight-regular); }
    .mb__email { margin: 2px 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); overflow-wrap: anywhere; }
    .mb__controls { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); min-width: 0; }
    .mb__controls .mat-icon { width: 18px; height: 18px; font-size: 18px; }
    .mb__remove { color: var(--mw-color-danger); }
    .mb__table-wrap { overflow-x: auto; }
    .mb__table { width: 100%; min-width: 460px; border-collapse: collapse; font-size: var(--mw-font-size-sm); }
    .mb__table th, .mb__table td { padding: var(--mw-space-3); border-bottom: 1px solid var(--mw-color-border); text-align: left; }
    .mb__table thead th { color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); }
    .mb__table tbody th { font-weight: var(--mw-font-weight-regular); }
    .mb__table th:not(:first-child), .mb__table td { text-align: center; }
    .mb__yes { color: var(--mw-color-success); }
    .mb__no { color: var(--mw-color-subtle); }
    @media (max-width: 599.98px) {
      .mb { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
      .mb__card { padding: var(--mw-space-4); }
      .mb__role, .mb__submit { flex: 1 1 100%; }
      .mb__controls { flex: 1 1 100%; }
      .mb__table { min-width: 0; }
    }
  `],
})
export class MembersComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly roleLabels = ROLE_LABELS;
  members: WarehouseMember[] = [];
  pendingRoles: Record<string, WarehouseRole> = {};
  savingUserId: string | null = null;
  removingUserId: string | null = null;
  errorMessage = '';

  inviteLoading = false;
  inviteError = '';
  inviteMessage = '';
  inviteLink = '';
  inviteToken = '';
  invite: WarehouseInviteResponse | null = null;

  readonly inviteForm = this.fb.nonNullable.group({
    email: ['', [Validators.email]],
    role: this.fb.nonNullable.control<WarehouseRole>('contributor'),
  });

  readonly warehouseName = computed(() => {
    const id = this.warehouseService.selectedWarehouseId();
    return this.warehouseService.warehouses().find((warehouse) => warehouse.id === id)?.name ?? 'este almacén';
  });

  readonly permissions = [
    { label: 'Gestionar inventario, cajas y lotes', contributor: true },
    { label: 'Buscar, consultar actividad y usar QR', contributor: true },
    { label: 'Invitar personas y asignar roles', contributor: false },
    { label: 'Gestionar miembros, roles y accesos', contributor: false },
    { label: 'Acceder a Configuración, sync y copias', contributor: false },
    { label: 'Eliminar el almacén', contributor: false },
  ];

  ngOnInit(): void {
    this.loadMembers();
  }

  setPendingRole(userId: string, role: WarehouseRole): void {
    this.pendingRoles[userId] = role;
  }

  hasRoleChanged(member: WarehouseMember): boolean {
    return !!this.pendingRoles[member.user_id] && this.pendingRoles[member.user_id] !== member.role;
  }

  isMe(member: WarehouseMember): boolean {
    return member.user_id === this.authService.currentUser()?.id;
  }

  canRemoveMember(member: WarehouseMember): boolean {
    const currentUserId = this.authService.currentUser()?.id;
    return !!currentUserId && member.user_id !== currentUserId;
  }

  memberLabel(member: WarehouseMember): string {
    return member.display_name?.trim() || member.email;
  }

  initial(member: WarehouseMember): string {
    return this.memberLabel(member).charAt(0).toUpperCase() || '?';
  }

  deliveryTone(invite: WarehouseInviteResponse): MwTone {
    return DELIVERY_TONES[invite.email_delivery_status] ?? 'neutral';
  }

  /** Creates an invitation for the active warehouse with the same call Almacenes used. */
  createInvite(): void {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId || this.inviteForm.invalid || this.inviteLoading) return;
    this.inviteLoading = true;
    this.inviteError = '';
    this.inviteMessage = '';
    const raw = this.inviteForm.getRawValue();
    this.warehouseService.createInvite(warehouseId, { email: raw.email.trim() || null, role: raw.role }).subscribe({
      next: (invite) => {
        this.inviteLoading = false;
        this.invite = invite;
        this.inviteLink = invite.invite_url;
        this.inviteToken = invite.invite_token;
        this.inviteMessage = invite.email_delivery_message;
        if (invite.email_delivery_status === 'sent') this.notificationService.success(this.inviteMessage);
        else this.notificationService.info(this.inviteMessage);
        this.inviteForm.reset({ email: '', role: 'contributor' });
      },
      error: () => {
        this.inviteLoading = false;
        this.inviteError = 'No se pudo crear la invitación.';
        this.notificationService.error(this.inviteError);
      },
    });
  }

  async copyLink(): Promise<void> {
    if (!this.inviteLink) return;
    try {
      await navigator.clipboard.writeText(this.inviteLink);
      this.notificationService.success('Enlace copiado.');
    } catch {
      this.notificationService.info('No se pudo copiar: selecciona el enlace y cópialo a mano.');
    }
  }

  async removeMember(member: WarehouseMember): Promise<void> {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId || !this.canRemoveMember(member)) {
      return;
    }
    const label = this.memberLabel(member);
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Retirar a esta persona del almacén?',
      message: 'Perderá el acceso al almacén inmediatamente.',
      itemName: label,
      confirmLabel: 'Retirar'
    });
    if (!confirmed) {
      return;
    }

    this.removingUserId = member.user_id;
    this.errorMessage = '';
    this.warehouseService.removeMember(warehouseId, member.user_id).subscribe({
      next: () => {
        this.removingUserId = null;
        this.members = this.members.filter((candidate) => candidate.user_id !== member.user_id);
        delete this.pendingRoles[member.user_id];
        this.notificationService.success(`${label} ya no tiene acceso al almacén.`);
      },
      error: (error: HttpErrorResponse) => {
        this.removingUserId = null;
        if (error.status === 404) {
          this.errorMessage = 'El miembro ya no pertenece al almacén.';
        } else if (error.status === 409) {
          this.errorMessage = 'No puedes retirar tu propia membresía.';
        } else {
          this.errorMessage = 'No se pudo retirar al miembro.';
        }
        this.notificationService.error(this.errorMessage);
      },
    });
  }

  saveRole(member: WarehouseMember): void {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    const role = this.pendingRoles[member.user_id];
    if (!warehouseId || !role || role === member.role) {
      return;
    }

    this.savingUserId = member.user_id;
    this.errorMessage = '';
    this.warehouseService.updateMemberRole(warehouseId, member.user_id, role).subscribe({
      next: (updated) => {
        this.savingUserId = null;
        this.members = this.members.map((candidate) =>
          candidate.user_id === updated.user_id ? updated : candidate
        );
        delete this.pendingRoles[member.user_id];
        this.notificationService.success('Rol actualizado correctamente.');
        this.warehouseService.list().subscribe({ error: () => undefined });
      },
      error: (error: HttpErrorResponse) => {
        this.savingUserId = null;
        this.errorMessage = error.status === 409
          ? 'El almacén debe conservar al menos un Administrador.'
          : 'No se pudo actualizar el rol.';
        this.notificationService.error(this.errorMessage);
      },
    });
  }

  private loadMembers(): void {
    const warehouseId = this.warehouseService.getSelectedWarehouseId();
    if (!warehouseId) {
      this.errorMessage = 'No hay un almacén seleccionado.';
      return;
    }
    this.warehouseService.members(warehouseId).subscribe({
      next: (members) => {
        this.members = members;
      },
      error: () => {
        this.errorMessage = 'No se pudieron cargar los miembros.';
      },
    });
  }
}
