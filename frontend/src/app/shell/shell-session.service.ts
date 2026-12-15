import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { NavCountsService } from './nav-counts.service';

/** Account and warehouse actions shared by the sidebar, the top bar and «Más». */
@Injectable({ providedIn: 'root' })
export class ShellSessionService {
  private readonly authService = inject(AuthService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly notificationService = inject(NotificationService);
  private readonly navCounts = inject(NavCountsService);
  private readonly router = inject(Router);

  /** Same selection as «Abrir» in Almacenes: select the warehouse and go to its Home. */
  switchWarehouse(warehouseId: string): void {
    this.warehouseService.setSelectedWarehouseId(warehouseId);
    this.navCounts.requestRefresh();
    void this.router.navigateByUrl('/app/home');
  }

  logout(): void {
    this.authService.logout().subscribe({
      next: () => this.finishLogout('Sesión cerrada.'),
      error: () => {
        this.authService.clearTokens();
        this.finishLogout('La sesión se cerró localmente por un error de red.', true);
      },
    });
  }

  private finishLogout(message: string, isError = false): void {
    this.warehouseService.clearSelectedWarehouseId();
    this.navCounts.reset();
    if (isError) this.notificationService.error(message);
    else this.notificationService.info(message);
    void this.router.navigateByUrl('/login');
  }
}
