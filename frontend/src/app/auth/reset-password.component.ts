import { Component } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { MwAuthLayoutComponent } from './auth-layout.component';
import { MwButtonDirective } from '../ui/button.directive';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MwAuthLayoutComponent,
    MwButtonDirective,
  ],
  template: `
    <mw-auth-layout heading="Elige una contraseña nueva" subtitle="El enlace del correo rellena el código. Después volverás a iniciar sesión.">
      <form [formGroup]="form" (ngSubmit)="submit()" class="mw-auth-form">
        <mat-form-field>
          <mat-label>Token</mat-label>
          <mat-icon matPrefix>key</mat-icon>
          <input matInput formControlName="token" autocomplete="off" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Nueva contraseña</mat-label>
          <mat-icon matPrefix>lock</mat-icon>
          <input matInput type="password" formControlName="newPassword" autocomplete="new-password" />
          <mat-hint>Al menos 8 caracteres.</mat-hint>
        </mat-form-field>
        @if (errorMessage) {
          <p class="mw-auth-form__error" role="alert">{{ errorMessage }}</p>
        }
        @if (message) {
          <p class="mw-auth-form__message" role="status">{{ message }}</p>
        }
        <button type="submit" mwButton="primary" [loading]="loading" [disabled]="loading || form.invalid">Cambiar contraseña</button>
      </form>
      <ng-container authLinks>
        <a routerLink="/login">Volver a iniciar sesión</a>
      </ng-container>
    </mw-auth-layout>
  `
})
export class ResetPasswordComponent {
  loading = false;
  message = '';
  errorMessage = '';

  readonly form = this.fb.nonNullable.group({
    token: ['', [Validators.required, Validators.minLength(10)]],
    newPassword: ['', [Validators.required, Validators.minLength(8)]]
  });

  constructor(
    private readonly fb: FormBuilder,
    private readonly authService: AuthService,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    const token = this.route.snapshot.queryParamMap.get('token');
    if (token) {
      this.form.controls.token.setValue(token);
    }
  }

  submit(): void {
    if (this.form.invalid || this.loading) {
      return;
    }

    this.loading = true;
    this.message = '';
    this.errorMessage = '';

    const raw = this.form.getRawValue();
    this.authService.resetPassword(raw.token, raw.newPassword).subscribe({
      next: (res) => {
        this.loading = false;
        this.message = res.message;
        setTimeout(() => this.router.navigateByUrl('/login'), 900);
      },
      error: () => {
        this.loading = false;
        this.errorMessage = 'Token inválido o expirado.';
      }
    });
  }
}
