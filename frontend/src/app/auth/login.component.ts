import { Component } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { MwAuthLayoutComponent } from './auth-layout.component';
import { MwButtonDirective } from '../ui/button.directive';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MwAuthLayoutComponent,
    MwButtonDirective,
  ],
  template: `
    <mw-auth-layout heading="Inicia sesión" subtitle="Entra en los almacenes que compartes.">
      <form [formGroup]="form" (ngSubmit)="submit()" class="mw-auth-form">
        <mat-form-field>
          <mat-label>Email</mat-label>
          <mat-icon matPrefix>mail</mat-icon>
          <input matInput type="email" formControlName="email" autocomplete="email" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Contraseña</mat-label>
          <mat-icon matPrefix>lock</mat-icon>
          <input matInput type="password" formControlName="password" autocomplete="current-password" />
        </mat-form-field>
        <mat-checkbox formControlName="rememberMe">Mantener sesión en este dispositivo</mat-checkbox>
        @if (errorMessage) {
          <p class="mw-auth-form__error" role="alert">{{ errorMessage }}</p>
        }
        <button type="submit" mwButton="primary" [loading]="loading" [disabled]="loading || form.invalid">Entrar</button>
      </form>
      <ng-container authLinks>
        <a routerLink="/signup" [queryParams]="authRedirectQueryParams">Crear cuenta</a>
        <a routerLink="/forgot-password">¿Olvidaste la contraseña?</a>
      </ng-container>
    </mw-auth-layout>
  `
})
export class LoginComponent {
  loading = false;
  errorMessage = '';

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    rememberMe: false
  });

  constructor(
    private readonly fb: FormBuilder,
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly route: ActivatedRoute
  ) {}

  get authRedirectQueryParams(): Record<string, string> {
    const redirect = this.redirectTarget();
    return redirect ? { redirect } : {};
  }

  submit(): void {
    if (this.form.invalid || this.loading) {
      return;
    }

    this.loading = true;
    this.errorMessage = '';

    this.authService.login(this.form.getRawValue()).subscribe({
      next: () => {
        this.loading = false;
        this.router.navigateByUrl(this.redirectTarget() || '/app');
      },
      error: () => {
        this.loading = false;
        this.errorMessage = 'No se pudo iniciar sesión. Revisa tus credenciales.';
      }
    });
  }

  private redirectTarget(): string | null {
    const redirect = this.route.snapshot.queryParamMap.get('redirect');
    return redirect?.startsWith('/') && !redirect.startsWith('//') ? redirect : null;
  }
}
