import { Component, computed } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { MwAuthLayoutComponent, PASSWORD_STRENGTH_LABELS, passwordStrength } from './auth-layout.component';
import { MwButtonDirective } from '../ui/button.directive';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-signup',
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
    <mw-auth-layout heading="Crea tu cuenta" subtitle="Empieza en menos de un minuto.">
      <form [formGroup]="form" (ngSubmit)="submit()" class="mw-auth-form">
        <mat-form-field>
          <mat-label>Email</mat-label>
          <mat-icon matPrefix>mail</mat-icon>
          <input matInput type="email" formControlName="email" autocomplete="email" />
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>Contraseña</mat-label>
          <mat-icon matPrefix>lock</mat-icon>
          <input matInput type="password" formControlName="password" autocomplete="new-password" aria-describedby="signup-strength" />
        </mat-form-field>
        <div class="mw-auth-strength" id="signup-strength" [attr.data-strength]="strength()" aria-live="polite">
          <span class="mw-auth-strength__bar" aria-hidden="true"><span></span><span></span><span></span></span>
          <span class="mw-auth-strength__label">{{ strengthLabel() }}</span>
        </div>
        @if (errorMessage) {
          <p class="mw-auth-form__error" role="alert">{{ errorMessage }}</p>
        }
        <button type="submit" mwButton="primary" [loading]="loading" [disabled]="loading || form.invalid">Registrarme</button>
      </form>
      <ng-container authLinks>
        <a routerLink="/login" [queryParams]="authRedirectQueryParams">Ya tengo cuenta</a>
      </ng-container>
    </mw-auth-layout>
  `
})
export class SignupComponent {
  loading = false;
  errorMessage = '';

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required]],
    password: ['', [Validators.required, Validators.minLength(8)]]
  });

  constructor(
    private readonly fb: FormBuilder,
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly route: ActivatedRoute
  ) {}

  private readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  /** Hint only: the 8-character minimum is the single rule the form enforces. */
  readonly strength = computed(() => passwordStrength(this.password()));
  readonly strengthLabel = computed(() => {
    const strength = this.strength();
    return strength === 'empty' ? 'Usa al menos 8 caracteres; con 12 o más será segura.' : PASSWORD_STRENGTH_LABELS[strength];
  });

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

    const raw = this.form.getRawValue();
    this.authService.signup(raw).subscribe({
      next: () => {
        this.authService.login(raw).subscribe({
          next: () => {
            this.loading = false;
            this.router.navigateByUrl(this.redirectTarget() || '/app');
          },
          error: () => {
            this.loading = false;
            const redirect = this.redirectTarget();
            this.router.navigateByUrl(
              redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : '/login'
            );
          }
        });
      },
      error: () => {
        this.loading = false;
        this.errorMessage = 'No se pudo crear la cuenta.';
      }
    });
  }

  private redirectTarget(): string | null {
    const redirect = this.route.snapshot.queryParamMap.get('redirect');
    return redirect?.startsWith('/') && !redirect.startsWith('//') ? redirect : null;
  }
}
