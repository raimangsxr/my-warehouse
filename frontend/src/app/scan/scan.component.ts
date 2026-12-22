import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { APPLICATION_ORIGIN } from '../core/application-origin';
import { BoxByQrLookup, BoxService, BoxTreeNode } from '../services/box.service';
import { NotificationService } from '../services/notification.service';
import { readRecentScans, recordRecentScan } from '../services/recent-scans';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { RelativeTimePipe } from '../ui/relative-time.pipe';

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};
type BarcodeDetectorCtor = new (config: { formats: string[] }) => BarcodeDetectorLike;
type FacingMode = 'environment' | 'user';
type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };

/** How often the camera frame is checked for a QR code, as before the redesign. */
export const SCAN_INTERVAL_MS = 700;

/**
 * Turns a legacy token or a URL copied from a new label into the identifier sent to the API.
 * URLs must point back to this HTTPS app and to the exact QR route; relative paths and other URL
 * shapes are rejected instead of being treated as identifiers or followed.
 */
export function normalizeQrIdentifier(identifier: string, applicationOrigin: string): string | null {
  const value = identifier.trim();
  if (!value) return null;

  // Generated QR tokens and short codes do not contain URL separators. Treat anything that does
  // as a URL attempt so malformed or foreign destinations never reach the resolver.
  if (!/[/:?#]/.test(value)) return value;

  try {
    const url = new URL(value);
    const appOrigin = new URL(applicationOrigin);
    if (
      url.protocol !== 'https:' ||
      appOrigin.protocol !== 'https:' ||
      url.origin !== appOrigin.origin ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    const match = /^\/app\/scan\/([^/]+)$/.exec(url.pathname);
    if (!match) return null;
    const token = decodeURIComponent(match[1]);
    return token || null;
  } catch {
    return null;
  }
}

/** The box a scan identified, with what the result card shows about it. */
export interface ScanResult {
  box_id: string;
  warehouse_id: string;
  name: string;
  short_code: string;
  /** «Garaje › Herramientas» for the boxes above it; null until the tree loads (or if it fails). */
  path: string | null;
  /** Items in the box and its sub-boxes; null until the tree loads. */
  items: number | null;
  /** Name of the warehouse the app switched to, when the box was in another one. */
  switchedTo: string | null;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Escanear: reads a box QR with the camera (BarcodeDetector) or a typed code, then shows the box
 * found with «Abrir caja» and «Nuevo lote aquí». QR links (`/app/scan/:qrToken`, `?token=`) still
 * open the box directly. The last five boxes found are kept on this device per warehouse.
 */
@Component({
  selector: 'app-scan',
  standalone: true,
  imports: [RouterLink, MatIconModule, MwButtonDirective, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scan">
      <header class="scan__header">
        <h1 class="scan__title">{{ verificationTargetId ? 'Verificar destino' : 'Escanear' }}</h1>
        <p class="scan__subtitle">
          @if (verificationTargetId) { Comprueba que sea «{{ expectedName }}» · código {{ expectedCode }}. También puedes escribir un código. }
          @else { Apunta al código QR de una caja para abrirla, o escribe su código. }
        </p>
      </header>

      <div class="scan__layout">
        <section class="scan__main" aria-label="Lectura del código">
          <div class="scan__viewport" [class.scan__viewport--on]="scanning()">
            <video #videoEl autoplay playsinline muted class="scan__video" aria-label="Imagen de la cámara"></video>
            <div class="scan__frame" [class.scan__frame--hit]="!!result()" aria-hidden="true"></div>
            <p class="scan__hint" role="status">{{ hint() }}</p>
            @if (scanning()) {
              <div class="scan__camera-tools">
                @if (torchSupported()) {
                  <button type="button" class="scan__tool" [attr.aria-pressed]="torchOn()" (click)="toggleTorch()">
                    <mat-icon aria-hidden="true">{{ torchOn() ? 'flashlight_off' : 'flashlight_on' }}</mat-icon>Linterna
                  </button>
                }
                @if (canSwitchCamera()) {
                  <button type="button" class="scan__tool" (click)="switchCamera()">
                    <mat-icon aria-hidden="true">cameraswitch</mat-icon>Cambiar cámara
                  </button>
                }
              </div>
            }
          </div>

          <div class="scan__camera-actions">
            @if (scanning()) {
              <button type="button" mwButton="secondary" (click)="stopCameraScan()">
                <mat-icon aria-hidden="true">videocam_off</mat-icon>Detener
              </button>
            } @else {
              <button type="button" mwButton="primary" [loading]="starting()" (click)="startCameraScan()">
                <mat-icon aria-hidden="true">videocam</mat-icon>Iniciar cámara
              </button>
            }
          </div>

          <form class="scan__manual" (submit)="$event.preventDefault(); resolveManualIdentifier()">
            <label class="scan__field">
              <span class="scan__label">Código de caja o token QR</span>
              <input
                class="scan__input"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                placeholder="p. ej. GAR1"
                [value]="manualIdentifier()"
                (input)="onManualInput($any($event.target).value)"
              />
            </label>
            <button type="submit" mwButton="primary" [loading]="resolving()" [disabled]="!manualIdentifier().trim()">Buscar caja</button>
          </form>

          @if (errorMessage()) {
            <p class="scan__error" role="alert">{{ errorMessage() }}</p>
          }
        </section>

        <aside class="scan__side">
          @if (result(); as found) {
            <section class="scan__result" aria-label="Caja encontrada" tabindex="-1" #resultCard>
              <p class="scan__result-kicker"><mat-icon aria-hidden="true">check_circle</mat-icon>{{ verificationTargetId ? 'Caja leída · ' : 'Caja encontrada · ' }}{{ found.short_code }}</p>
              <h2 class="scan__result-name">{{ found.name }}</h2>
              <p class="scan__result-meta">
                @if (found.path !== null) {
                  <span>{{ found.path }}</span>
                }
                @if (found.items !== null) {
                  <span aria-hidden="true"> · </span><span>{{ itemsLabel(found.items) }}</span>
                }
              </p>
              @if (found.switchedTo) {
                <p class="scan__result-switch"><mat-icon aria-hidden="true">swap_horiz</mat-icon>Has cambiado al almacén «{{ found.switchedTo }}».</p>
              }
              @if (verificationTargetId) {
                @if (found.box_id === verificationTargetId) {
                  <p class="scan__verify-ok" role="status"><mat-icon aria-hidden="true">verified</mat-icon>Destino verificado. Puedes volver a la guía y confirmar el traslado.</p>
                } @else {
                  <p class="scan__verify-wrong" role="alert">Esta no es la caja destino. Esperada: {{ expectedName }} · código {{ expectedCode }}.</p>
                }
              }
              <div class="scan__result-actions">
                @if (verificationTargetId && verificationPlanId) {
                  <a mwButton="primary" [routerLink]="['/app/reorganization', verificationPlanId]" [queryParams]="{ verifiedDestination: found.box_id }">Volver a la guía</a>
                } @else {
                  <a mwButton="primary" [routerLink]="['/app/boxes', found.box_id]">Abrir caja</a>
                  <a mwButton="secondary" [routerLink]="['/app/batches']" [queryParams]="{ boxId: found.box_id, lockBox: 1 }">Nuevo lote aquí</a>
                }
              </div>
            </section>
          }

          @if (!verificationTargetId) {
          <section class="scan__recent" aria-labelledby="scan-recent-title">
            <h2 id="scan-recent-title" class="scan__recent-title">Escaneadas recientemente</h2>
            @if (recent().length) {
              <ul class="scan__recent-list">
                @for (entry of recent(); track entry.box_id) {
                  <li>
                    <a class="scan__recent-link" [routerLink]="['/app/boxes', entry.box_id]">
                      <mat-icon aria-hidden="true">inventory_2</mat-icon>
                      <span class="scan__recent-copy">
                        <span class="scan__recent-name">{{ entry.name }}</span>
                        <span class="scan__recent-meta">{{ entry.short_code }} · {{ entry.scanned_at | relativeTime }}</span>
                      </span>
                      <mat-icon class="scan__recent-chevron" aria-hidden="true">chevron_right</mat-icon>
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <p class="scan__recent-empty">Las cajas que identifiques aparecerán aquí para volver a ellas.</p>
            }
          </section>
          }
        </aside>
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .scan {
        box-sizing: border-box; display: grid; gap: var(--mw-space-5); max-width: 1120px; min-width: 0; margin: 0 auto;
        padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); color: var(--mw-color-ink-2);
      }
      .scan__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .scan__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-md); }
      .scan__layout { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--mw-space-6); align-items: start; }
      .scan__main, .scan__side { display: grid; gap: var(--mw-space-4); min-width: 0; }

      .scan__viewport {
        position: relative; overflow: hidden; aspect-ratio: 4 / 3; border-radius: var(--mw-radius-xl);
        background: var(--mw-color-ink); display: grid; place-items: center;
      }
      .scan__video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; }
      .scan__viewport--on .scan__video { opacity: 1; }
      .scan__frame {
        position: relative; width: min(56%, 260px); aspect-ratio: 1; border: 3px solid var(--mw-color-surface);
        border-radius: var(--mw-radius-lg); box-shadow: 0 0 0 999px var(--mw-color-scrim);
      }
      .scan__frame--hit { border-color: var(--mw-color-success-fill); }
      .scan__hint {
        position: absolute; left: var(--mw-space-3); right: var(--mw-space-3); bottom: var(--mw-space-3); margin: 0;
        color: var(--mw-color-on-accent); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); text-align: center;
      }
      .scan__camera-tools { position: absolute; top: var(--mw-space-3); right: var(--mw-space-3); display: flex; flex-wrap: wrap; gap: var(--mw-space-2); justify-content: flex-end; }
      .scan__tool {
        display: inline-flex; align-items: center; gap: var(--mw-space-1); min-height: 36px; padding: 0 var(--mw-space-3);
        border: 0; border-radius: var(--mw-radius-pill); background: var(--mw-color-surface); color: var(--mw-color-ink);
        font: var(--mw-font-weight-medium) var(--mw-font-size-sm) / 1 var(--mw-font-family); cursor: pointer;
      }
      .scan__tool[aria-pressed='true'] { background: var(--mw-color-warning-fill); color: var(--mw-color-on-warning-fill); }
      .scan__tool .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .scan__camera-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }

      .scan__manual {
        display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--mw-space-3); padding: var(--mw-space-4);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
      }
      .scan__field { display: grid; gap: var(--mw-space-1); flex: 1 1 200px; min-width: 0; }
      .scan__label { color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .scan__input {
        box-sizing: border-box; width: 100%; min-height: var(--mw-touch-target); padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-md); background: var(--mw-color-surface);
        color: var(--mw-color-ink); font: var(--mw-font-weight-regular) var(--mw-font-size-lg) / 1.2 var(--mw-font-family);
      }
      .scan__input:focus { outline: none; border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .scan__error {
        margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint);
        color: var(--mw-color-danger); font-size: var(--mw-font-size-sm);
      }

      .scan__result {
        display: grid; gap: var(--mw-space-2); padding: var(--mw-space-4); border: 1px solid var(--mw-color-success);
        border-radius: var(--mw-radius-lg); background: var(--mw-color-success-tint); outline: none;
      }
      .scan__result-kicker {
        display: flex; align-items: center; gap: var(--mw-space-1); margin: 0; color: var(--mw-color-success);
        font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-semibold);
      }
      .scan__result-kicker .mat-icon, .scan__result-switch .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .scan__result-name { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-xl); overflow-wrap: anywhere; }
      .scan__result-meta { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); overflow-wrap: anywhere; }
      .scan__result-switch { display: flex; align-items: center; gap: var(--mw-space-1); margin: 0; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); }
      .scan__verify-ok, .scan__verify-wrong { display: flex; align-items: center; gap: var(--mw-space-2); margin: 0; padding: var(--mw-space-3); border-radius: var(--mw-radius-md); font-weight: var(--mw-font-weight-semibold); overflow-wrap: anywhere; }
      .scan__verify-ok { background: var(--mw-color-success-tint); color: var(--mw-color-success); }
      .scan__verify-wrong { background: var(--mw-color-warning-tint); color: var(--mw-color-warning); }
      .scan__result-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); margin-top: var(--mw-space-1); }

      .scan__recent { padding: var(--mw-space-4); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); }
      .scan__recent-title { margin: 0 0 var(--mw-space-2); color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
      .scan__recent-list { display: grid; margin: 0; padding: 0; list-style: none; }
      .scan__recent-list li + li { border-top: 1px solid var(--mw-color-divider); }
      .scan__recent-link {
        display: flex; align-items: center; gap: var(--mw-space-3); min-height: var(--mw-touch-target); padding: var(--mw-space-2) 0;
        color: inherit; text-decoration: none;
      }
      .scan__recent-link:hover .scan__recent-name { color: var(--mw-color-accent-strong); }
      .scan__recent-link:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; border-radius: var(--mw-radius-sm); }
      .scan__recent-copy { display: grid; flex: 1; min-width: 0; }
      .scan__recent-name { color: var(--mw-color-ink); font-weight: var(--mw-font-weight-medium); overflow-wrap: anywhere; }
      .scan__recent-meta { color: var(--mw-color-subtle); font-size: var(--mw-font-size-sm); }
      .scan__recent-chevron { color: var(--mw-color-subtle); }
      .scan__recent-empty { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }

      @media (max-width: 899.98px) {
        .scan__layout { grid-template-columns: minmax(0, 1fr); }
      }
      @media (max-width: 599.98px) {
        .scan { gap: var(--mw-space-4); padding: var(--mw-space-4) var(--mw-space-4) var(--mw-space-8); }
        .scan__viewport { aspect-ratio: 1; }
        .scan__camera-actions > * { flex: 1; }
        .scan__manual { padding: var(--mw-space-3); }
        .scan__manual > button { flex: 1 1 100%; }
      }
    `,
  ],
})
export class ScanComponent implements OnInit, OnDestroy {
  private readonly boxService = inject(BoxService);
  private readonly warehouseService = inject(WarehouseService);
  private readonly applicationOrigin = inject(APPLICATION_ORIGIN);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly notificationService = inject(NotificationService);

  private readonly videoEl = viewChild<ElementRef<HTMLVideoElement>>('videoEl');
  private readonly resultCard = viewChild<ElementRef<HTMLElement>>('resultCard');

  readonly manualIdentifier = signal('');
  readonly scanning = signal(false);
  readonly starting = signal(false);
  readonly resolving = signal(false);
  readonly errorMessage = signal('');
  readonly result = signal<ScanResult | null>(null);
  readonly torchSupported = signal(false);
  readonly torchOn = signal(false);
  readonly canSwitchCamera = signal(false);
  private readonly facing = signal<FacingMode>('environment');
  private readonly recentVersion = signal(0);

  readonly recent = computed(() => {
    this.recentVersion();
    return readRecentScans(this.warehouseService.selectedWarehouseId());
  });
  readonly verificationTargetId = this.route.snapshot.queryParamMap.get('verifyDestination');
  readonly expectedName = this.route.snapshot.queryParamMap.get('expectedName') ?? 'destino del traslado';
  readonly expectedCode = this.route.snapshot.queryParamMap.get('expectedCode') ?? '';
  readonly verificationPlanId = this.route.snapshot.queryParamMap.get('planId');

  readonly hint = computed(() => {
    const found = this.result();
    if (found) return `Código leído: ${found.short_code}`;
    if (this.scanning()) return 'Buscando un código QR…';
    return 'Inicia la cámara o escribe el código de la caja.';
  });

  private mediaStream: MediaStream | null = null;
  private scanTimer: ReturnType<typeof setInterval> | null = null;
  /** Bumped on every resolution so a late answer never replaces a newer one. */
  private resolutionId = 0;

  ngOnInit(): void {
    const routeIdentifier = this.route.snapshot.paramMap.get('qrToken') || this.route.snapshot.queryParamMap.get('token');
    if (routeIdentifier) {
      this.manualIdentifier.set(routeIdentifier);
      this.resolveIdentifier(routeIdentifier, true);
    }
  }

  ngOnDestroy(): void {
    this.stopCameraScan();
  }

  itemsLabel(count: number): string {
    return plural(count, 'artículo', 'artículos');
  }

  onManualInput(value: string): void {
    this.manualIdentifier.set(value);
    this.errorMessage.set('');
  }

  async startCameraScan(): Promise<void> {
    if (this.scanning() || this.starting()) return;
    this.errorMessage.set('');
    const video = this.videoEl()?.nativeElement;
    if (!video) {
      this.setActionError('No se pudo inicializar el video.');
      return;
    }
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Detector) {
      this.setActionError('Este navegador no soporta BarcodeDetector. Usa el código manual.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setActionError('No se pudo acceder a la cámara. Revisa permisos del navegador.');
      return;
    }

    this.starting.set(true);
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: this.facing() } }, audio: false });
    } catch {
      this.starting.set(false);
      this.setActionError('No se pudo acceder a la cámara. Revisa permisos del navegador.');
      return;
    }
    this.starting.set(false);
    video.srcObject = this.mediaStream;
    void video.play?.()?.catch?.(() => undefined);
    this.result.set(null);
    this.scanning.set(true);
    this.readCameraCapabilities();

    const detector = new Detector({ formats: ['qr_code'] });
    this.scanTimer = setInterval(async () => {
      if (!this.scanning()) return;
      try {
        const results = await detector.detect(video);
        const token = results.find((entry) => !!entry.rawValue)?.rawValue?.trim();
        if (token && this.scanning()) {
          this.manualIdentifier.set(token);
          this.stopCameraScan();
          this.resolveIdentifier(token, false);
        }
      } catch {
        // A frame that cannot be read is skipped; scanning goes on.
      }
    }, SCAN_INTERVAL_MS);
  }

  stopCameraScan(): void {
    this.scanning.set(false);
    this.torchOn.set(false);
    this.torchSupported.set(false);
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
    this.mediaStream?.getTracks().forEach((track) => track.stop());
    this.mediaStream = null;
    const video = this.videoEl()?.nativeElement;
    if (video) video.srcObject = null;
  }

  async toggleTorch(): Promise<void> {
    const track = this.mediaStream?.getVideoTracks()[0];
    if (!track) return;
    const next = !this.torchOn();
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      this.torchOn.set(next);
    } catch {
      this.notificationService.error('No se pudo cambiar la linterna.');
    }
  }

  async switchCamera(): Promise<void> {
    this.facing.update((facing) => (facing === 'environment' ? 'user' : 'environment'));
    this.stopCameraScan();
    await this.startCameraScan();
  }

  resolveManualIdentifier(): void {
    this.resolveIdentifier(this.manualIdentifier(), false);
  }

  /** Looks a code up; QR links (`navigate`) open the box at once, the rest show the result card. */
  private resolveIdentifier(identifier: string, navigate: boolean): void {
    const rawIdentifier = identifier.trim();
    if (!rawIdentifier) return;
    const resolution = ++this.resolutionId;
    this.errorMessage.set('');
    const normalized = normalizeQrIdentifier(rawIdentifier, this.applicationOrigin);
    if (!normalized) {
      this.resolving.set(false);
      this.result.set(null);
      this.setActionError('El QR no es válido. Usa un token o un enlace de caja de esta aplicación.');
      return;
    }
    this.resolving.set(true);
    this.boxService.resolveByIdentifier(normalized).subscribe({
      next: (lookup) => {
        if (resolution !== this.resolutionId) return;
        this.resolving.set(false);
        const switchedTo = this.verificationTargetId ? null : this.selectWarehouseOf(lookup);
        recordRecentScan(lookup.warehouse_id, { box_id: lookup.box_id, name: lookup.name, short_code: lookup.short_code });
        this.recentVersion.update((version) => version + 1);
        if (navigate) {
          this.notificationService.success(`Caja ${lookup.short_code} resuelta. Abriendo caja.`);
          void this.router.navigateByUrl(`/app/boxes/${lookup.box_id}`);
          return;
        }
        this.notificationService.success(
          switchedTo ? `Caja ${lookup.short_code} encontrada en «${switchedTo}». Has cambiado de almacén.` : `Caja ${lookup.short_code} encontrada.`,
        );
        this.result.set({ ...lookup, path: null, items: null, switchedTo });
        setTimeout(() => this.resultCard()?.nativeElement.focus({ preventScroll: false }));
        this.loadResultDetails(lookup, resolution);
      },
      error: (err: { status?: number }) => {
        if (resolution !== this.resolutionId) return;
        this.resolving.set(false);
        this.result.set(null);
        if (err?.status === 403) {
          this.setActionError('No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes.');
        } else if (err?.status === 404) {
          this.setActionError('Código o QR no válido, o caja no encontrada.');
        } else if (err?.status === 409) {
          this.setActionError('Ese código coincide con varias cajas accesibles. Usa el QR para abrir la correcta.');
        } else {
          this.setActionError('No se pudo resolver la caja.');
        }
      },
    });
  }

  /** Switches to the box's warehouse when needed; returns its name when it switched. */
  private selectWarehouseOf(lookup: BoxByQrLookup): string | null {
    if (this.warehouseService.getSelectedWarehouseId() === lookup.warehouse_id) return null;
    this.warehouseService.setSelectedWarehouseId(lookup.warehouse_id);
    return this.warehouseService.warehouses().find((warehouse) => warehouse.id === lookup.warehouse_id)?.name ?? 'otro almacén';
  }

  /** Fills in the path and item count of the result from the box tree. */
  private loadResultDetails(lookup: BoxByQrLookup, resolution: number): void {
    this.boxService.tree(lookup.warehouse_id).subscribe({
      next: (nodes) => {
        if (resolution !== this.resolutionId) return;
        const details = describeBox(nodes, lookup.box_id);
        if (details) this.result.update((current) => (current ? { ...current, ...details } : current));
      },
      error: () => undefined,
    });
  }

  private readCameraCapabilities(): void {
    const track = this.mediaStream?.getVideoTracks()[0];
    const capabilities = track?.getCapabilities?.() as TorchCapabilities | undefined;
    this.torchSupported.set(!!capabilities?.torch);
    void navigator.mediaDevices
      .enumerateDevices?.()
      ?.then((devices) => this.canSwitchCamera.set(devices.filter((device) => device.kind === 'videoinput').length > 1))
      .catch(() => this.canSwitchCamera.set(false));
  }

  private setActionError(message: string): void {
    this.errorMessage.set(message);
    this.notificationService.error(message);
  }
}

/** Path above a box (or «Sin caja superior») and its recursive item count, from the tree. */
export function describeBox(nodes: BoxTreeNode[], boxId: string): { path: string; items: number } | null {
  const byId = new Map(nodes.map((node) => [node.box.id, node] as const));
  const node = byId.get(boxId);
  if (!node) return null;
  const ancestors: string[] = [];
  let parentId = node.box.parent_box_id;
  while (parentId) {
    const parent = byId.get(parentId);
    if (!parent) break;
    ancestors.unshift(parent.box.name);
    parentId = parent.box.parent_box_id;
  }
  return { path: ancestors.length ? ancestors.join(' › ') : 'Sin caja superior', items: node.total_items_recursive };
}
