import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin } from 'rxjs';

import { WarehouseService } from '../services/warehouse.service';
import { NotificationService } from '../services/notification.service';
import { AuthService } from '../services/auth.service';
import { MwAuthLayoutComponent } from '../auth/auth-layout.component';
import { MwButtonDirective } from '../ui/button.directive';

@Component({
  selector: 'app-accept-invite',
  standalone: true,
  imports: [
    MatIconModule,
    MwAuthLayoutComponent,
    MwButtonDirective,
  ],
  template: `
    <mw-auth-layout heading="Invitación a un almacén" subtitle="Te unimos al almacén compartido con tu cuenta.">
      @if (loading) {
        <p class="mw-auth-state" role="status"><mat-icon aria-hidden="true">hourglass_top</mat-icon>Aceptando la invitación…</p>
      }
      @if (successMessage) {
        <p class="mw-auth-state mw-auth-state--ok" role="status"><mat-icon aria-hidden="true">check_circle</mat-icon>{{ successMessage }} Te llevamos al almacén…</p>
      }
      @if (errorMessage) {
        <p class="mw-auth-state mw-auth-state--error" role="alert"><mat-icon aria-hidden="true">error</mat-icon>{{ errorMessage }}</p>
        <p class="mw-auth-state__hint">Pide a un Administrador del almacén que te envíe una invitación nueva.</p>
      }
      @if (!loading) {
        <button type="button" mwButton="secondary" (click)="goWarehouses()">Ir a mis almacenes</button>
      }
    </mw-auth-layout>
  `
})
export class AcceptInviteComponent implements OnInit {
  loading = false;
  errorMessage = '';
  successMessage = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly warehouseService: WarehouseService,
    private readonly authService: AuthService,
    private readonly notificationService: NotificationService
  ) {}

  ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token');
    if (!token) {
      this.errorMessage = 'Token inválido.';
      return;
    }

    this.loading = true;
    this.warehouseService.acceptInvite(token).subscribe({
      next: (res) => {
        this.loading = false;
        this.warehouseService.setSelectedWarehouseId(res.warehouse_id);
        this.successMessage = 'Invitación aceptada correctamente.';
        this.notificationService.success(this.successMessage);
        forkJoin({ user: this.authService.me(), warehouses: this.warehouseService.list() }).subscribe({
          next: ({ user, warehouses }) => {
            const hasValidDefault = warehouses.some(
              (warehouse) => warehouse.id === user.default_warehouse_id
            );
            if (hasValidDefault) {
              this.router.navigateByUrl('/app/home');
              return;
            }
            this.authService.setDefaultWarehouse(res.warehouse_id).subscribe({
              next: () => this.router.navigateByUrl('/app/home'),
              error: () => this.router.navigateByUrl('/app/home'),
            });
          },
          error: () => this.router.navigateByUrl('/app/home'),
        });
      },
      error: (err) => {
        this.loading = false;
        if (err?.status === 400) {
          this.errorMessage = 'La invitación está expirada o ya fue usada.';
          this.notificationService.error(this.errorMessage);
          return;
        }
        if (err?.status === 403) {
          this.errorMessage = 'La invitación no corresponde a tu email.';
          this.notificationService.error(this.errorMessage);
          return;
        }
        if (err?.status === 404) {
          this.errorMessage = 'La invitación no existe o el enlace no es válido.';
          this.notificationService.error(this.errorMessage);
          return;
        }
        this.errorMessage = 'No se pudo aceptar la invitación.';
        this.notificationService.error(this.errorMessage);
      }
    });
  }

  goWarehouses(): void {
    this.router.navigateByUrl('/app/warehouses');
  }
}
