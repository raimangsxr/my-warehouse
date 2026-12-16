import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * Access screens (login, signup, recovery, invitations): a brand panel next to the form on desktop and
 * a single column on phones, with the same headline everywhere.
 */
@Component({
  selector: 'mw-auth-layout',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth">
      <aside class="auth__brand" aria-label="My Warehouse">
        <p class="auth__logo"><mat-icon aria-hidden="true">inventory_2</mat-icon>My Warehouse</p>
        <p class="auth__headline">Sabe qué hay en cada caja sin abrirla</p>
        <ul class="auth__points">
          <li><mat-icon aria-hidden="true">search</mat-icon>Busca por nombre, etiqueta o caja.</li>
          <li><mat-icon aria-hidden="true">qr_code_2</mat-icon>Escanea el QR de una caja para ver su contenido.</li>
          <li><mat-icon aria-hidden="true">group</mat-icon>Comparte el almacén y mira quién cambió qué.</li>
        </ul>
      </aside>
      <main class="auth__main">
        <section class="auth__card" [attr.aria-labelledby]="headingId">
          <header class="auth__header">
            <h1 class="auth__title" [id]="headingId">{{ heading() }}</h1>
            @if (subtitle()) {
              <p class="auth__subtitle">{{ subtitle() }}</p>
            }
          </header>
          <ng-content />
        </section>
        <nav class="auth__links" aria-label="Otras opciones de acceso">
          <ng-content select="[authLinks]" />
        </nav>
      </main>
    </div>
  `,
  styles: [
    `
      :host { display: block; min-height: 100dvh; background: var(--mw-color-bg); }
      .auth { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); min-height: 100dvh; font-family: var(--mw-font-family); }
      .auth__brand {
        display: flex; flex-direction: column; justify-content: center; gap: var(--mw-space-5); padding: var(--mw-space-10) var(--mw-space-8);
        background: var(--mw-color-accent-strong); color: var(--mw-color-on-accent);
      }
      .auth__logo { display: inline-flex; align-items: center; gap: var(--mw-space-2); margin: 0; font-weight: var(--mw-font-weight-semibold); }
      .auth__headline { max-width: 18ch; margin: 0; font-size: clamp(1.75rem, 3vw, 2.5rem); font-weight: var(--mw-font-weight-semibold); line-height: 1.15; }
      .auth__points { display: grid; gap: var(--mw-space-3); margin: 0; padding: 0; list-style: none; opacity: 0.92; }
      .auth__points li { display: flex; align-items: center; gap: var(--mw-space-2); }
      .auth__points .mat-icon { flex: none; width: 20px; height: 20px; font-size: 20px; }
      .auth__main { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--mw-space-4); min-width: 0; padding: var(--mw-space-8) var(--mw-space-6); }
      .auth__card {
        box-sizing: border-box; display: grid; gap: var(--mw-space-4); width: 100%; max-width: 420px; min-width: 0; padding: var(--mw-space-6);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); color: var(--mw-color-ink-2);
      }
      .auth__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-xl); line-height: var(--mw-line-height-tight); }
      .auth__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .auth__links { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--mw-space-2) var(--mw-space-4); max-width: 420px; font-size: var(--mw-font-size-sm); }
      .auth__links:empty { display: none; }
      :host ::ng-deep .auth__links a { color: var(--mw-color-accent-strong); }
      :host ::ng-deep .auth__links a:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      @media (max-width: 839.98px) {
        .auth { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
        .auth__brand { gap: var(--mw-space-2); padding: var(--mw-space-5) var(--mw-space-4); }
        .auth__headline { max-width: none; font-size: var(--mw-font-size-xl); }
        .auth__points { display: none; }
        .auth__main { justify-content: flex-start; padding: var(--mw-space-4); }
        .auth__card { padding: var(--mw-space-4); }
      }
    `,
  ],
})
export class MwAuthLayoutComponent {
  private static nextId = 0;
  readonly heading = input.required<string>();
  readonly subtitle = input('');
  readonly headingId = `mw-auth-title-${MwAuthLayoutComponent.nextId++}`;
}

/** Password strength shown while signing up. Only the 8-character minimum is enforced. */
export type PasswordStrength = 'empty' | 'short' | 'acceptable' | 'secure';

export function passwordStrength(value: string): PasswordStrength {
  if (!value) return 'empty';
  if (value.length < 8) return 'short';
  return value.length < 12 ? 'acceptable' : 'secure';
}

export const PASSWORD_STRENGTH_LABELS: Record<Exclude<PasswordStrength, 'empty'>, string> = {
  short: 'Demasiado corta: usa al menos 8 caracteres',
  acceptable: 'Aceptable: con 12 caracteres o más será segura',
  secure: 'Segura',
};
