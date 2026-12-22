import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';

import { ForgotPasswordComponent } from './auth/forgot-password.component';
import { LoginComponent } from './auth/login.component';
import { ResetPasswordComponent } from './auth/reset-password.component';
import { SignupComponent } from './auth/signup.component';
import { ActivityComponent } from './activity/activity.component';
import { BoxesExplorerComponent } from './boxes/boxes-explorer.component';
import { ReorganizationLandingComponent } from './boxes/reorganization-landing.component';
import { ReorganizationDivideComponent } from './boxes/reorganization-divide.component';
import { ReorganizationGuideComponent } from './boxes/reorganization-guide.component';
import { ConflictsComponent } from './conflicts/conflicts.component';
import { authGuard, guestGuard } from './core/auth.guard';
import { warehouseAdministratorGuard } from './core/warehouse-admin.guard';
import { warehouseEntryGuard, warehouseSelectedGuard } from './core/warehouse.guard';
import { ItemDetailPageComponent } from './inventory/item-detail-page.component';
import { HomeComponent } from './home/home.component';
import { AcceptInviteComponent } from './invites/accept-invite.component';
import { ItemFormComponent } from './items/item-form.component';
import { BatchesListComponent } from './batches/batches-list.component';
import { BatchReviewComponent } from './batches/batch-review.component';
import { ItemPhotoCaptureComponent } from './items/item-photo-capture.component';
import { MembersComponent } from './members/members.component';
import { ScanComponent } from './scan/scan.component';
import { SettingsComponent } from './settings/settings.component';
import { ShellComponent } from './shell/shell.component';
import { TrashComponent } from './trash/trash.component';
import { WarehousesComponent } from './warehouses/warehouses.component';
import { ProfileComponent } from './profile/profile.component';
import { InventoryReportComponent } from './reports/inventory-report.component';
import { MoreComponent } from './shell/more.component';

/** Matches `boxes` and `boxes/:id`, exposing the box as the `id` parameter. */
export function boxesMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments[0]?.path !== 'boxes' || segments.length > 2) return null;
  return segments.length === 2 ? { consumed: segments, posParams: { id: segments[1] } } : { consumed: segments };
}

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  { path: 'signup', component: SignupComponent, canActivate: [guestGuard] },
  { path: 'forgot-password', component: ForgotPasswordComponent, canActivate: [guestGuard] },
  { path: 'reset-password', component: ResetPasswordComponent, canActivate: [guestGuard] },
  { path: 'invites/:token', component: AcceptInviteComponent, canActivate: [authGuard] },
  { path: 'warehouses', redirectTo: 'app/warehouses', pathMatch: 'full' },
  {
    path: 'app',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: 'warehouses', component: WarehousesComponent },
      { path: 'profile', component: ProfileComponent },
      { path: 'more', component: MoreComponent },
      { path: 'home', component: HomeComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'reorganization', component: ReorganizationLandingComponent, canActivate: [warehouseSelectedGuard, warehouseAdministratorGuard], pathMatch: 'full' },
      { path: 'reorganization/divide/:boxId', component: ReorganizationDivideComponent, canActivate: [warehouseSelectedGuard, warehouseAdministratorGuard] },
      { path: 'reorganization/:planId', component: ReorganizationGuideComponent, canActivate: [warehouseSelectedGuard, warehouseAdministratorGuard] },
      // One route for the overview and a box, so the explorer (tree, filter, folds) survives selecting a box.
      { matcher: boxesMatcher, component: BoxesExplorerComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'batches', component: BatchesListComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'batches/:batchId', component: BatchReviewComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'items/new', component: ItemFormComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'items/intake-batch', redirectTo: 'batches', pathMatch: 'full' },
      { path: 'items/from-photo', component: ItemPhotoCaptureComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'items/:id/view', component: ItemDetailPageComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'items/:id', component: ItemFormComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'scan', component: ScanComponent, canActivate: [warehouseSelectedGuard] },
      // The token lookup authorizes and selects its warehouse, so this deep link must also work
      // before a warehouse has been selected and after authGuard returns from login.
      { path: 'scan/:qrToken', component: ScanComponent },
      { path: 'trash', component: TrashComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'activity', component: ActivityComponent, canActivate: [warehouseSelectedGuard] },
      { path: 'conflicts', component: ConflictsComponent, canActivate: [warehouseSelectedGuard, warehouseAdministratorGuard] },
      { path: 'members', component: MembersComponent, canActivate: [warehouseSelectedGuard, warehouseAdministratorGuard] },
      { path: 'reports', component: InventoryReportComponent, canActivate: [warehouseSelectedGuard, warehouseAdministratorGuard] },
      { path: 'settings', component: SettingsComponent, canActivate: [warehouseSelectedGuard, warehouseAdministratorGuard] },
      { path: '', pathMatch: 'full', canActivate: [warehouseEntryGuard], component: WarehousesComponent }
    ]
  },
  { path: '', pathMatch: 'full', redirectTo: 'login' }
];
