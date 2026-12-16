import { Component } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { MwAuthLayoutComponent } from './auth-layout.component';
import { MwButtonDirective } from '../ui/button.directive';
import { AuthService } from '../services/auth.service';

export const FORGOT_PASSWORD_CONFIRMATION =
  'Si existe una cuenta con ese email, recibirás un enlace en unos minutos. Revisa también la carpeta de spam.';

@Component({
  selector: 'app-forgot-password',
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
    <mw-auth-layout heading="Recupera tu contraseña" subtitle="Escribe el email de tu cuenta y te enviaremos un enlace para elegir otra.">
      <form [formGroup]="form" (ngSubmit)="submit()" class="mw-auth-form">
        <mat-form-field>
          <mat-label>Email</mat-label>
          <mat-icon matPrefix>mail</mat-icon>
          <input matInput type="email" formControlName="email" autocomplete="email" />
        </mat-form-field>
        @if (errorMessage) {
          <p class="mw-auth-form__error" role="alert">{{ errorMessage }}</p>
        }
        @if (message) {
          <p class="mw-auth-form__message" role="status">{{ message }}</p>
        }
        <button type="submit" mwButton="primary" [loading]="loading" [disabled]="loading || form.invalid">Enviar enlace</button>
      </form>
      <ng-container authLinks>
        <a routerLink="/login">Volver a iniciar sesión</a>
      </ng-container>
    </mw-auth-layout>
  `
})
export class ForgotPasswordComponent {
  loading = false;
  message = '';
  errorMessage = '';

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required]]
  });

  constructor(private readonly fb: FormBuilder, private readonly authService: AuthService) {}

  submit(): void {
    if (this.form.invalid || this.loading) {
      return;
    }

    this.loading = true;
    this.message = '';
    this.errorMessage = '';

    this.authService.forgotPassword(this.form.controls.email.value).subscribe({
      next: () => {
        this.loading = false;
        this.message = FORGOT_PASSWORD_CONFIRMATION;
      },
      error: () => {
        this.loading = false;
        this.errorMessage = 'No se pudo procesar la solicitud.';
      }
    });
  }
}
