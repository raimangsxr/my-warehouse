import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, booleanAttribute, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';

import { generateUuid } from '../core/uuid';
import { IntakeBatchUploadResponse, IntakeService } from '../services/intake.service';
import { NotificationService } from '../services/notification.service';
import { MwButtonDirective } from '../ui/button.directive';

type UploadStatus = 'queued' | 'uploading' | 'error';

export interface UploadEntry {
  id: string;
  file: File;
  label: string;
  status: UploadStatus;
  errorMessage: string;
}

const UPLOAD_STATUS_LABEL: Record<UploadStatus, string> = {
  queued: 'Pendiente de subida',
  uploading: 'Subiendo…',
  error: 'Error de subida',
};

export const PHOTO_ACCEPT = 'image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif';

/**
 * Photo capture for a batch: a continuous camera overlay (Capturar, Repetir, Aceptar y siguiente,
 * Subir desde galería), the multi-file picker as fallback, and an in-memory upload queue that
 * sends one photo at a time, with «Reintentar fallos» and per-entry removal.
 */
@Component({
  selector: 'app-batch-capture',
  standalone: true,
  imports: [A11yModule, MatIconModule, MwButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (queue().length) {
      <section class="bc__queue" aria-label="Cola de subida">
        <div class="bc__queue-head">
          <p class="bc__queue-title">Subiendo fotos</p>
          <p class="bc__queue-meta" aria-live="polite">En cola {{ queuedCount() }} · Subiendo {{ uploadingCount() }} · Error {{ failedCount() }}</p>
          <button type="button" mwButton="secondary" size="sm" [disabled]="failedCount() === 0" (click)="retryFailed()">Reintentar fallos</button>
        </div>
        <ul class="bc__queue-list">
          @for (entry of queue(); track entry.id) {
            <li class="bc__queue-item" [class.bc__queue-item--error]="entry.status === 'error'">
              <span class="bc__queue-copy">
                <span class="bc__queue-name">{{ entry.label }}</span>
                <span class="bc__queue-status">{{ statusLabel(entry.status) }}{{ entry.errorMessage ? ' · ' + entry.errorMessage : '' }}</span>
              </span>
              <button type="button" class="bc__icon" aria-label="Eliminar de la cola" [disabled]="entry.status === 'uploading'" (click)="remove(entry.id)">
                <mat-icon aria-hidden="true">close</mat-icon>
              </button>
            </li>
          }
        </ul>
      </section>
    }

    <input #cameraInput data-testid="batch-camera-input" type="file" class="bc__file" [accept]="accept" capture="environment" (change)="onFilesSelected($event)" />
    <input #galleryInput data-testid="batch-gallery-input" type="file" class="bc__file" [accept]="accept" multiple (change)="onFilesSelected($event)" />

    <div class="bc__source-actions" role="group" aria-label="Añadir fotos al lote">
      <button type="button" mwButton="primary" [disabled]="disabled()" (click)="openCamera()">Hacer foto</button>
      <button type="button" mwButton="secondary" [disabled]="disabled()" (click)="openPicker()">Elegir de galería</button>
    </div>

    @if (overlayOpen()) {
      <div class="bc__backdrop" (click)="closeCamera()" aria-hidden="true"></div>
      <div class="bc__overlay" role="dialog" aria-modal="true" aria-label="Captura continua de artículos" cdkTrapFocus [cdkTrapFocusAutoCapture]="true" (keydown.escape)="closeCamera()">
        <div class="bc__overlay-head">
          <div>
            <p class="bc__overlay-title">Captura continua</p>
            <p class="bc__overlay-hint">Acepta una foto y la cámara queda lista para la siguiente.</p>
          </div>
          <button type="button" class="bc__icon" aria-label="Cerrar cámara" (click)="closeCamera()"><mat-icon aria-hidden="true">close</mat-icon></button>
        </div>
        <div class="bc__stage">
          <video #cameraVideo autoplay playsinline muted class="bc__video"></video>
          @if (previewUrl()) {
            <img class="bc__preview" [src]="previewUrl()" alt="Previsualización de captura" />
          }
          @if (cameraLoading() && !previewUrl()) {
            <p class="bc__stage-note" role="status">Abriendo cámara…</p>
          }
          @if (cameraError() && !previewUrl()) {
            <p class="bc__stage-note bc__stage-note--error" role="alert">{{ cameraError() }}</p>
          }
        </div>
        <div class="bc__overlay-actions">
          @if (previewUrl()) {
            <button type="button" mwButton="secondary" (click)="discardPreview()">Repetir</button>
            <button type="button" mwButton="primary" (click)="acceptPreview()">Aceptar y siguiente</button>
          } @else {
            <button type="button" mwButton="secondary" (click)="openPicker()">Subir desde galería</button>
            <button type="button" mwButton="primary" [disabled]="cameraLoading() || !streamActive()" (click)="capture()">Capturar</button>
          }
        </div>
        <canvas #cameraCanvas class="bc__canvas"></canvas>
      </div>
    }
  `,
  styles: [
    `
      :host { display: contents; }
      .bc__file, .bc__canvas { display: none; }
      .bc__source-actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-2); }
      .bc__queue {
        display: grid; gap: var(--mw-space-2); padding: var(--mw-space-3) var(--mw-space-4); border: 1px solid var(--mw-color-border);
        border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); font-family: var(--mw-font-family);
      }
      .bc__queue-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2) var(--mw-space-3); }
      .bc__queue-title { margin: 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
      .bc__queue-meta { flex: 1; margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bc__queue-list { display: grid; gap: var(--mw-space-1); margin: 0; padding: 0; list-style: none; }
      .bc__queue-item { display: flex; align-items: center; gap: var(--mw-space-2); min-width: 0; }
      .bc__queue-copy { display: grid; flex: 1; min-width: 0; }
      .bc__queue-name { overflow: hidden; color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); text-overflow: ellipsis; white-space: nowrap; }
      .bc__queue-status { color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); }
      .bc__queue-item--error .bc__queue-status { color: var(--mw-color-danger); }
      .bc__icon {
        display: grid; flex: none; place-items: center; width: var(--mw-touch-target); height: var(--mw-touch-target); border: 0;
        border-radius: var(--mw-radius-pill); background: transparent; color: var(--mw-color-muted); cursor: pointer;
      }
      .bc__icon:disabled { opacity: 0.4; cursor: default; }
      .bc__icon:focus-visible { outline: 2px solid var(--mw-color-focus); }
      .bc__backdrop { position: fixed; inset: 0; z-index: 1300; background: var(--mw-color-scrim); }
      .bc__overlay {
        position: fixed; z-index: 1301; left: 50%; top: 50%; transform: translate(-50%, -50%); box-sizing: border-box;
        display: grid; gap: var(--mw-space-3); width: min(640px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow-y: auto;
        padding: var(--mw-space-4); border-radius: var(--mw-radius-xl); background: var(--mw-color-surface); box-shadow: var(--mw-shadow-lg);
        font-family: var(--mw-font-family);
      }
      .bc__overlay-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--mw-space-2); }
      .bc__overlay-title { margin: 0; color: var(--mw-color-ink); font-weight: var(--mw-font-weight-semibold); }
      .bc__overlay-hint { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .bc__stage { position: relative; overflow: hidden; aspect-ratio: 4 / 3; border-radius: var(--mw-radius-lg); background: var(--mw-color-ink); }
      .bc__video, .bc__preview { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      .bc__stage-note {
        position: absolute; left: var(--mw-space-3); right: var(--mw-space-3); bottom: var(--mw-space-3); margin: 0;
        color: var(--mw-color-on-accent); font-size: var(--mw-font-size-sm); text-align: center;
      }
      .bc__stage-note--error { padding: var(--mw-space-2); border-radius: var(--mw-radius-md); background: var(--mw-color-danger-tint); color: var(--mw-color-danger); }
      .bc__overlay-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--mw-space-2); }
      @media (max-width: 599.98px) {
        .bc__overlay { left: 0; top: auto; bottom: 0; transform: none; width: 100vw; border-radius: var(--mw-radius-xl) var(--mw-radius-xl) 0 0; }
        .bc__stage { aspect-ratio: 3 / 4; max-height: 60dvh; }
        .bc__overlay-actions > * { flex: 1; }
      }
    `,
  ],
})
export class BatchCaptureComponent implements OnDestroy {
  private readonly intakeService = inject(IntakeService);
  private readonly notificationService = inject(NotificationService);

  readonly warehouseId = input.required<string>();
  readonly batchId = input.required<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** A photo reached the batch: the review merges the drafts and keeps refreshing. */
  readonly uploaded = output<IntakeBatchUploadResponse>();

  readonly accept = PHOTO_ACCEPT;
  readonly queue = signal<UploadEntry[]>([]);
  readonly overlayOpen = signal(false);
  readonly cameraLoading = signal(false);
  readonly cameraError = signal('');
  readonly previewUrl = signal<string | null>(null);
  readonly streamActive = signal(false);
  readonly queuedCount = computed(() => this.queue().filter((entry) => entry.status === 'queued').length);
  readonly uploadingCount = computed(() => this.queue().filter((entry) => entry.status === 'uploading').length);
  readonly failedCount = computed(() => this.queue().filter((entry) => entry.status === 'error').length);
  /** Photos still to be sent (queued or uploading). */
  readonly busy = computed(() => this.queuedCount() + this.uploadingCount() > 0);

  private readonly cameraInput = viewChild<ElementRef<HTMLInputElement>>('cameraInput');
  private readonly galleryInput = viewChild<ElementRef<HTMLInputElement>>('galleryInput');
  private readonly cameraVideo = viewChild<ElementRef<HTMLVideoElement>>('cameraVideo');
  private readonly cameraCanvas = viewChild<ElementRef<HTMLCanvasElement>>('cameraCanvas');
  private stream: MediaStream | null = null;
  private pendingFile: File | null = null;
  private uploading = false;
  private destroyed = false;
  private activeUpload?: Subscription;

  ngOnDestroy(): void {
    this.destroyed = true;
    this.activeUpload?.unsubscribe();
    this.queue.set([]);
    this.stopStream();
    this.clearPreview();
  }

  statusLabel(status: UploadStatus): string {
    return UPLOAD_STATUS_LABEL[status];
  }

  /** Opens the continuous camera when available, with a native capture input as fallback. */
  openCamera(): void {
    if (this.disabled()) return;
    if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      this.openCameraPicker();
      return;
    }
    void this.openCameraStream();
  }

  openPicker(): void {
    if (this.disabled()) return;
    const input = this.galleryInput()?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length) this.enqueue(files);
  }

  retryFailed(): void {
    if (this.failedCount() === 0) return;
    this.queue.update((entries) => entries.map((entry) => (entry.status === 'error' ? { ...entry, status: 'queued', errorMessage: '' } : entry)));
    this.flush();
  }

  remove(entryId: string): void {
    this.queue.update((entries) => entries.filter((entry) => entry.id !== entryId || entry.status === 'uploading'));
  }

  async capture(): Promise<void> {
    const video = this.cameraVideo()?.nativeElement;
    const canvas = this.cameraCanvas()?.nativeElement;
    if (!video || !canvas || !this.streamActive()) return;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const context = canvas.getContext('2d');
    if (!context) {
      this.notificationService.error('No se pudo preparar la captura de la cámara.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) {
      this.notificationService.error('No se pudo generar la foto capturada.');
      return;
    }
    this.pendingFile = new File([blob], `captura-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg', lastModified: Date.now() });
    this.clearPreview();
    this.previewUrl.set(URL.createObjectURL(blob));
  }

  acceptPreview(): void {
    if (!this.pendingFile) return;
    this.enqueue([this.pendingFile]);
    this.pendingFile = null;
    this.clearPreview();
  }

  discardPreview(): void {
    this.pendingFile = null;
    this.clearPreview();
  }

  closeCamera(): void {
    this.overlayOpen.set(false);
    this.cameraLoading.set(false);
    this.pendingFile = null;
    this.clearPreview();
    this.stopStream();
  }

  private async openCameraStream(): Promise<void> {
    this.overlayOpen.set(true);
    this.cameraError.set('');
    this.cameraLoading.set(true);
    try {
      if (!this.stream) this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      setTimeout(() => this.attachStream(), 0);
    } catch {
      this.overlayOpen.set(false);
      this.cameraLoading.set(false);
      this.notificationService.info('No se pudo abrir la cámara del dispositivo. Se abrirá el selector de archivos.');
      this.openCameraPicker();
    }
  }

  private openCameraPicker(): void {
    const input = this.cameraInput()?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  private attachStream(): void {
    const video = this.cameraVideo()?.nativeElement;
    if (!video || !this.stream) {
      this.cameraLoading.set(false);
      return;
    }
    video.srcObject = this.stream;
    video
      .play()
      .then(() => {
        this.streamActive.set(true);
        this.cameraLoading.set(false);
      })
      .catch(() => {
        this.cameraLoading.set(false);
        this.streamActive.set(false);
        this.cameraError.set('La cámara se abrió, pero no se pudo iniciar la vista previa.');
      });
  }

  private stopStream(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.streamActive.set(false);
    const video = this.cameraVideo()?.nativeElement;
    if (video) video.srcObject = null;
  }

  private clearPreview(): void {
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
    this.previewUrl.set(null);
  }

  private enqueue(files: File[]): void {
    const entries: UploadEntry[] = files.map((file, index) => ({
      id: generateUuid(),
      file,
      label: file.name || `captura-${Date.now()}-${index + 1}`,
      status: 'queued',
      errorMessage: '',
    }));
    this.queue.update((current) => [...current, ...entries]);
    this.flush();
  }

  /** Sends the next queued photo; one at a time, in order. */
  private flush(): void {
    if (this.uploading || this.destroyed) return;
    const next = this.queue().find((entry) => entry.status === 'queued');
    if (!next) return;
    this.uploading = true;
    this.setStatus(next.id, 'uploading', '');
    this.activeUpload = this.intakeService.uploadPhotos(this.warehouseId(), this.batchId(), [next.file]).subscribe({
      next: (response) => {
        this.uploading = false;
        this.queue.update((entries) => entries.filter((entry) => entry.id !== next.id));
        this.uploaded.emit(response);
        this.flush();
      },
      error: () => {
        this.uploading = false;
        this.setStatus(next.id, 'error', 'Fallo al subir la captura. Puedes reintentarlo.');
        this.notificationService.error('No se pudo subir una captura al lote.');
        this.flush();
      },
    });
  }

  private setStatus(entryId: string, status: UploadStatus, errorMessage: string): void {
    this.queue.update((entries) => entries.map((entry) => (entry.id === entryId ? { ...entry, status, errorMessage } : entry)));
  }
}
