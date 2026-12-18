import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { generateUuid } from '../core/uuid';
import { Box, BoxService, BoxTreeNode, type BoxKind } from '../services/box.service';
import { Item, ItemPhotoDraft, ItemService } from '../services/item.service';
import { NotificationService } from '../services/notification.service';
import { WarehouseService } from '../services/warehouse.service';
import { MwButtonDirective } from '../ui/button.directive';
import { MwChipInputComponent } from '../ui/chip-input.component';
import { ConfirmDialogService } from '../ui/confirm-dialog';
import { ITEM_PHOTO_ACCEPT, validateItemPhoto } from './photo-file';

type CreateEntityType = 'item' | 'box';

/** Photos served by the private media API: shown as an image, never as their storage path. */
const INTERNAL_PHOTO = /^\/media\//;

@Component({
  selector: 'app-item-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonToggleModule,
    MatIconModule,
    MatProgressBarModule,
    PrivateMediaDirective,
    MwButtonDirective,
    MwChipInputComponent
  ],
  template: `
    <div class="mw-form-page">
      <header class="mw-form-page__header">
        <h1 class="mw-form-page__title">{{ pageTitle }}</h1>
        <p class="mw-form-page__subtitle">{{ pageSubtitle }}</p>
      </header>

      <section class="mw-form-card">
        <mat-progress-bar *ngIf="loading" mode="indeterminate" />
        <p class="mw-form-alert mw-form-alert--error" role="alert" *ngIf="errorMessage">{{ errorMessage }}</p>
        <p class="mw-form-alert mw-form-alert--info" *ngIf="photoDraftMessage">{{ photoDraftMessage }}</p>
        <p class="mw-form-alert mw-form-alert--warning" *ngIf="photoDraftWarnings.length > 0">{{ photoDraftWarnings.join(' · ') }}</p>
        <p class="mw-form-alert mw-form-alert--info" *ngIf="isBoxSelectionLocked">Caja fijada por alta contextual desde detalle de caja.</p>
        <p class="mw-form-alert mw-form-alert--warning" role="status" *ngIf="isDeleted">
          Este artículo está en la papelera. Restáuralo para volver a editarlo.
        </p>

        <form [formGroup]="form" (ngSubmit)="save()" class="mw-form">
          <div class="mw-form__type" *ngIf="!itemId">
            <mat-button-toggle-group *ngIf="!isBoxSelectionLocked" [value]="createEntityType" (change)="setCreateEntityType($event.value)" aria-label="Tipo de elemento">
              <mat-button-toggle value="item">Artículo</mat-button-toggle>
              <mat-button-toggle value="box">Caja</mat-button-toggle>
            </mat-button-toggle-group>
            <button
              *ngIf="createEntityType === 'item'"
              type="button"
              mwButton="ghost"
              class="mw-form__fill"
              [routerLink]="['/app/items/from-photo']"
              [queryParams]="fillFromPhotoParams"
            >
              <mat-icon aria-hidden="true">auto_awesome</mat-icon>Rellenar con una foto
            </button>
          </div>

          <div class="mw-form__grid" [class.mw-form__grid--photo]="showsPhoto">
            <div class="mw-photo" *ngIf="showsPhoto">
              <span class="mw-photo__label">Foto</span>
              <div class="mw-photo__tile" [class.mw-photo__tile--empty]="!photoUrl">
                <img *ngIf="photoUrl" [privateMedia]="photoUrl" [alt]="form.controls.name.value ? 'Foto de ' + form.controls.name.value : 'Foto del artículo'" />
                <ng-container *ngIf="!photoUrl">
                  <mat-icon aria-hidden="true">add_a_photo</mat-icon>
                  <span>Sin foto</span>
                </ng-container>
                <div class="mw-photo__busy" *ngIf="uploadingPhoto" role="status">Subiendo foto…</div>
              </div>
              <div class="mw-photo__actions">
                <button type="button" mwButton="secondary" size="sm" [loading]="uploadingPhoto" [disabled]="isDeleted" (click)="openPhotoPicker()">
                  {{ photoUrl ? 'Cambiar foto' : 'Subir foto' }}
                </button>
                <button *ngIf="photoUrl" type="button" mwButton="ghost" size="sm" [disabled]="uploadingPhoto || isDeleted" (click)="removePhoto()">Quitar foto</button>
                <button type="button" mwButton="ghost" size="sm" [attr.aria-expanded]="showUrlField" [disabled]="isDeleted" (click)="showUrlField = !showUrlField">
                  Usar una URL
                </button>
              </div>
              <input #photoInput class="mw-photo__file" type="file" [accept]="photoAccept" tabindex="-1" aria-hidden="true" (change)="onPhotoSelected($event)" />
              <p class="mw-photo__error" role="alert" *ngIf="photoError">{{ photoError }}</p>
              <mat-form-field class="mw-photo__url" *ngIf="showUrlField">
                <mat-label>URL de la foto</mat-label>
                <input matInput type="url" [value]="externalPhotoUrl" (input)="setExternalPhotoUrl($any($event.target).value)" placeholder="https://…" />
                <mat-hint>Para una foto publicada en otra web.</mat-hint>
              </mat-form-field>
            </div>

            <div class="mw-form__fields">
              <mat-form-field class="full-width">
                <mat-label>Nombre</mat-label>
                <input matInput formControlName="name" maxlength="160" />
              </mat-form-field>

              <mat-form-field class="full-width">
                <mat-label>{{ createEntityType === 'box' && !itemId ? 'Caja padre' : 'Caja' }}</mat-label>
                <mat-select
                  formControlName="boxId"
                  [placeholder]="createEntityType === 'box' && !itemId ? 'Raíz' : 'Elige una caja'"
                  (selectionChange)="onBoxParentChange($event.value)"
                >
                  <mat-option *ngIf="createEntityType === 'box' && !itemId" [value]="null">Raíz</mat-option>
                  <mat-option *ngFor="let node of selectableBoxes" [value]="node.box.id">
                    <span class="tree-option-label">
                      <span class="tree-option-level">N{{ node.level }}</span>
                      {{ boxPathLabel(node) }} · {{ node.box.kind === 'medication' ? 'Medicamentos' : 'Normal' }}
                    </span>
                  </mat-option>
                </mat-select>
                <mat-hint *ngIf="needsBoxChoice">Elige en qué caja se guarda.</mat-hint>
              </mat-form-field>

              <mat-form-field class="full-width" *ngIf="createEntityType === 'box' && !itemId">
                <mat-label>Tipo de caja</mat-label>
                <mat-select [value]="boxKind" [disabled]="isMedicationBoxParent" (selectionChange)="setBoxKind($event.value)">
                  <mat-option value="normal" [disabled]="isMedicationBoxParent">Caja normal</mat-option>
                  <mat-option value="medication">Caja de medicamentos</mat-option>
                </mat-select>
                <mat-hint *ngIf="isMedicationBoxParent">Las subcajas de una caja de medicamentos también deben ser de medicamentos.</mat-hint>
              </mat-form-field>

              <mat-form-field class="full-width">
                <mat-label>{{ createEntityType === 'box' && !itemId ? 'Descripción de la caja' : 'Descripción' }}</mat-label>
                <textarea matInput rows="3" formControlName="description"></textarea>
              </mat-form-field>

              <section
                *ngIf="requiresInitialMedicationBox"
                class="mw-form__medication"
                [formGroup]="medicationBoxForm"
                aria-labelledby="initial-medication-box-title"
              >
                <h2 id="initial-medication-box-title">Primera caja física</h2>
                <p>Indica la caducidad y el contenido de la caja que se añade con este artículo.</p>
                <div class="mw-form__medication-grid">
                  <mat-form-field>
                    <mat-label>Mes de caducidad</mat-label>
                    <input matInput type="number" min="1" max="12" step="1" formControlName="expiryMonth" />
                    <mat-error *ngIf="medicationBoxForm.controls.expiryMonth.hasError('required')">Indica el mes.</mat-error>
                    <mat-error *ngIf="medicationBoxForm.controls.expiryMonth.hasError('min') || medicationBoxForm.controls.expiryMonth.hasError('max')">Usa un mes entre 1 y 12.</mat-error>
                  </mat-form-field>
                  <mat-form-field>
                    <mat-label>Año de caducidad</mat-label>
                    <input matInput type="number" min="1" max="9999" step="1" formControlName="expiryYear" />
                    <mat-error *ngIf="medicationBoxForm.controls.expiryYear.hasError('required')">Indica el año.</mat-error>
                    <mat-error *ngIf="medicationBoxForm.controls.expiryYear.hasError('min') || medicationBoxForm.controls.expiryYear.hasError('max')">Indica un año válido.</mat-error>
                  </mat-form-field>
                  <mat-form-field>
                    <mat-label>Contenido</mat-label>
                    <mat-select formControlName="contentLevel">
                      <mat-option value="mucho">Mucho</mat-option>
                      <mat-option value="poco">Poco</mat-option>
                    </mat-select>
                    <mat-error *ngIf="medicationBoxForm.controls.contentLevel.hasError('required')">Elige el contenido.</mat-error>
                  </mat-form-field>
                </div>
              </section>

              <mat-form-field class="full-width">
                <mat-label>Ubicación física</mat-label>
                <input matInput formControlName="physicalLocation" />
              </mat-form-field>

              <ng-container *ngIf="createEntityType === 'item' || itemId">
                <mw-chip-input formControlName="tags" label="Etiquetas" prefix="#" placeholder="Escribe y pulsa Intro" hint="Separa varias con comas." />
                <mw-chip-input formControlName="aliases" label="Alias" placeholder="Otros nombres para encontrarlo" />
              </ng-container>
            </div>
          </div>

          <div class="mw-form__actions">
            <button type="submit" mwButton="primary" [loading]="loading" [disabled]="!canSave || isDeleted || uploadingPhoto">
              {{ loading ? 'Guardando…' : primaryActionLabel }}
            </button>
            <a mwButton="secondary" [routerLink]="backLink">Volver</a>
            <span class="mw-form__spacer"></span>
            <button *ngIf="itemId && !isDeleted" type="button" mwButton="danger" (click)="remove()">Borrar</button>
            <button *ngIf="itemId && isDeleted" type="button" mwButton="secondary" (click)="restore()">Restaurar</button>
          </div>
        </form>
      </section>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .mw-form-page { box-sizing: border-box; display: grid; gap: var(--mw-space-4); max-width: 960px; margin: 0 auto; padding: var(--mw-space-6) var(--mw-space-6) var(--mw-space-10); font-family: var(--mw-font-family); }
      .mw-form-page__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-2xl); line-height: var(--mw-line-height-tight); }
      .mw-form-page__subtitle { margin: var(--mw-space-1) 0 0; color: var(--mw-color-muted); }
      .mw-form-card { display: grid; gap: var(--mw-space-3); padding: var(--mw-space-5); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-xl); background: var(--mw-color-surface); box-shadow: var(--mw-shadow-sm); }
      .mw-form-alert { margin: 0; padding: var(--mw-space-2) var(--mw-space-3); border-radius: var(--mw-radius-md); overflow-wrap: anywhere; }
      .mw-form-alert--error { background: var(--mw-color-danger-tint); color: var(--mw-color-danger-strong); }
      .mw-form-alert--info { background: var(--mw-color-info-tint); color: var(--mw-color-ink-2); }
      .mw-form-alert--warning { background: var(--mw-color-warning-tint); color: var(--mw-color-ink-2); }
      .mw-form { display: grid; gap: var(--mw-space-4); }
      .mw-form__type { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-3); }
      .mw-form__fill .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .mw-form__grid { display: grid; gap: var(--mw-space-5); }
      .mw-form__grid--photo { grid-template-columns: 260px minmax(0, 1fr); align-items: start; }
      .mw-form__fields { display: grid; gap: var(--mw-space-2); min-width: 0; }
      .mw-form__medication { display: grid; gap: var(--mw-space-1); padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface-muted); }
      .mw-form__medication h2 { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-md); }
      .mw-form__medication p { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
      .mw-form__medication-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--mw-space-2); }
      .mw-photo { display: grid; gap: var(--mw-space-2); min-width: 0; }
      .mw-photo__label { color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-medium); }
      .mw-photo__tile {
        position: relative; display: grid; place-items: center; aspect-ratio: 1; overflow: hidden;
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface-muted);
      }
      .mw-photo__tile img { width: 100%; height: 100%; object-fit: cover; }
      .mw-photo__tile--empty { align-content: center; gap: var(--mw-space-1); border-style: dashed; color: var(--mw-color-subtle); font-size: var(--mw-font-size-sm); }
      .mw-photo__tile--empty .mat-icon { width: 36px; height: 36px; font-size: 36px; }
      .mw-photo__busy { position: absolute; inset: auto 0 0; padding: var(--mw-space-2); background: var(--mw-color-scrim); color: var(--mw-color-on-accent); text-align: center; font-size: var(--mw-font-size-sm); }
      .mw-photo__actions { display: flex; flex-wrap: wrap; gap: var(--mw-space-1); }
      .mw-photo__file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
      .mw-photo__error { margin: 0; color: var(--mw-color-danger-strong); font-size: var(--mw-font-size-sm); }
      .mw-photo__url { width: 100%; }
      .mw-form__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); padding-top: var(--mw-space-2); border-top: 1px solid var(--mw-color-divider); }
      .mw-form__spacer { flex: 1; }
      @media (max-width: 767.98px) { .mw-form__grid--photo { grid-template-columns: minmax(0, 1fr); } .mw-photo__tile { max-width: 260px; } }
      @media (max-width: 599.98px) {
        .mw-form-page { gap: var(--mw-space-3); padding: var(--mw-space-3) var(--mw-space-4) var(--mw-space-8); }
        .mw-form-page__title { font-size: var(--mw-font-size-xl); }
        .mw-form-card { padding: var(--mw-space-4); }
        .mw-form__medication-grid { grid-template-columns: minmax(0, 1fr); gap: 0; }
      }
    `
  ]
})
export class ItemFormComponent implements OnInit {
  readonly selectedWarehouseId = this.warehouseService.getSelectedWarehouseId();
  readonly photoAccept = ITEM_PHOTO_ACCEPT;
  itemId: string | null = null;
  createEntityType: CreateEntityType = 'item';
  boxKind: BoxKind = 'normal';
  itemBoxKind: BoxKind | null = null;
  loading = false;
  errorMessage = '';
  boxes: BoxTreeNode[] = [];
  photoDraftMessage = '';
  photoDraftWarnings: string[] = [];
  lockedBoxId: string | null = null;
  /** Box the creation started from (`?boxId`), kept when filling the form from a photo. */
  contextBoxId: string | null = null;
  /** Set when the edited item is in the trash. */
  deletedAt: string | null = null;
  uploadingPhoto = false;
  photoError = '';
  showUrlField = false;
  private readonly boxPathById = new Map<string, string>();

  @ViewChild('photoInput') private photoInput?: ElementRef<HTMLInputElement>;

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(160)]],
    boxId: [null as string | null, [Validators.required]],
    description: [''],
    physicalLocation: [''],
    photoUrl: [''],
    tags: [[] as string[]],
    aliases: [[] as string[]]
  });

  readonly medicationBoxForm = this.fb.group({
    expiryMonth: [null as number | null, [Validators.required, Validators.min(1), Validators.max(12), Validators.pattern(/^\d+$/)]],
    expiryYear: [null as number | null, [Validators.required, Validators.min(1), Validators.max(9999), Validators.pattern(/^\d+$/)]],
    contentLevel: [null as 'mucho' | 'poco' | null, [Validators.required]]
  });

  private readonly confirmDialog = inject(ConfirmDialogService);

  get selectableBoxes(): BoxTreeNode[] {
    return this.itemId && this.itemBoxKind
      ? this.boxes.filter((node) => node.box.kind === this.itemBoxKind)
      : this.boxes;
  }

  constructor(
    private readonly fb: FormBuilder,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly boxService: BoxService,
    private readonly itemService: ItemService,
    private readonly warehouseService: WarehouseService,
    private readonly notificationService: NotificationService
  ) {}

  ngOnInit(): void {
    if (!this.selectedWarehouseId) {
      this.router.navigateByUrl('/app');
      return;
    }

    this.itemId = this.route.snapshot.paramMap.get('id');
    const queryBoxId = this.route.snapshot.queryParamMap.get('boxId');
    const lockBox = this.route.snapshot.queryParamMap.get('lockBox');
    this.contextBoxId = this.itemId ? null : queryBoxId;
    if (!this.itemId && queryBoxId && (lockBox === '1' || lockBox === 'true')) {
      this.lockedBoxId = queryBoxId;
      this.createEntityType = 'item';
    }

    if (!this.itemId) {
      const requestedType = this.route.snapshot.queryParamMap.get('type');
      if (!this.lockedBoxId && (requestedType === 'box' || requestedType === 'item')) {
        this.createEntityType = requestedType;
      }
      this.tryApplyPhotoDraftState();
    }

    this.updateValidatorsByType();
    this.applyBoxLockControlState();
    this.loadBoxes();

    if (queryBoxId) {
      this.form.controls.boxId.setValue(queryBoxId);
    }

    if (this.itemId) {
      this.loadItem(this.itemId);
    }
  }

  get photoUrl(): string {
    return this.form.controls.photoUrl.value || '';
  }

  /** The URL field only shows external addresses, never the private storage path. */
  get externalPhotoUrl(): string {
    return INTERNAL_PHOTO.test(this.photoUrl) ? '' : this.photoUrl;
  }

  get showsPhoto(): boolean {
    return this.createEntityType === 'item' || !!this.itemId;
  }

  get isDeleted(): boolean {
    return !!this.deletedAt;
  }

  get needsBoxChoice(): boolean {
    return (this.createEntityType === 'item' || !!this.itemId) && !this.form.controls.boxId.value;
  }

  get requiresInitialMedicationBox(): boolean {
    const boxId = this.form.controls.boxId.value;
    return !this.itemId && this.createEntityType === 'item' &&
      this.boxes.some((node) => node.box.id === boxId && node.box.kind === 'medication');
  }

  get canSave(): boolean {
    return !this.form.invalid && (!this.requiresInitialMedicationBox || this.medicationBoxForm.valid);
  }

  readonly backLink = '/app/home';

  get fillFromPhotoParams(): Record<string, string | number> | null {
    const params: Record<string, string | number> = {};
    const boxId = this.lockedBoxId || this.contextBoxId;
    if (boxId) params['boxId'] = boxId;
    if (this.lockedBoxId) params['lockBox'] = 1;
    return Object.keys(params).length ? params : null;
  }

  openPhotoPicker(): void {
    this.photoError = '';
    this.photoInput?.nativeElement.click();
  }

  onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.selectedWarehouseId) {
      return;
    }
    const validationError = validateItemPhoto(file);
    if (validationError) {
      this.photoError = validationError;
      return;
    }
    this.photoError = '';
    this.uploadingPhoto = true;
    this.itemService.uploadPhoto(this.selectedWarehouseId, file).subscribe({
      next: (uploaded) => {
        this.uploadingPhoto = false;
        this.form.controls.photoUrl.setValue(uploaded.photo_url);
        this.form.markAsDirty();
      },
      error: () => {
        this.uploadingPhoto = false;
        this.photoError = 'No se pudo subir la imagen. Intenta de nuevo.';
      }
    });
  }

  removePhoto(): void {
    this.form.controls.photoUrl.setValue('');
    this.form.markAsDirty();
  }

  setExternalPhotoUrl(value: string): void {
    this.form.controls.photoUrl.setValue(value.trim());
    this.form.markAsDirty();
  }

  save(): void {
    if (!this.selectedWarehouseId || !this.canSave || this.loading || this.isDeleted) {
      if (this.requiresInitialMedicationBox) this.medicationBoxForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    const raw = this.form.getRawValue();
    const enforcedBoxId = this.lockedBoxId || raw.boxId || '';
    const itemPayload = {
      box_id: enforcedBoxId,
      name: raw.name?.trim() || '',
      description: raw.description || null,
      physical_location: raw.physicalLocation || null,
      photo_url: raw.photoUrl || null,
      tags: cleanList(raw.tags),
      aliases: cleanList(raw.aliases)
    };

    let request$: Observable<Item | Box>;
    if (this.itemId) {
      request$ = this.itemService.update(this.selectedWarehouseId, this.itemId, itemPayload);
    } else if (this.createEntityType === 'box') {
      request$ = this.boxService.create(this.selectedWarehouseId, {
        parent_box_id: raw.boxId || null,
        name: raw.name?.trim() || null,
        description: raw.description || null,
        physical_location: raw.physicalLocation || null,
        kind: this.boxKind
      });
    } else {
      const medicationValues = this.medicationBoxForm.getRawValue();
      const medicationBox = this.requiresInitialMedicationBox
        ? {
            expiry_month: Number(medicationValues.expiryMonth),
            expiry_year: Number(medicationValues.expiryYear),
            content_level: medicationValues.contentLevel!,
            command_id: generateUuid()
          }
        : undefined;
      request$ = this.itemService.create(this.selectedWarehouseId, {
        ...itemPayload,
        ...(medicationBox ? { medication_box: medicationBox } : {})
      });
    }

    request$.subscribe({
      next: (result: Item | Box) => {
        this.loading = false;
        if (this.createEntityType === 'box' && !this.itemId && result && 'id' in result) {
          this.notificationService.success('Caja creada correctamente.');
          this.router.navigateByUrl(`/app/boxes/${result.id}`);
          return;
        }
        this.notificationService.success(this.itemId ? 'Artículo actualizado correctamente.' : 'Artículo creado correctamente.');
        this.router.navigateByUrl('/app/home');
      },
      error: () => {
        this.loading = false;
        this.setActionError(this.createEntityType === 'box' && !this.itemId ? 'No se pudo crear la caja.' : 'No se pudo guardar el artículo.');
      }
    });
  }

  async remove(): Promise<void> {
    const warehouseId = this.selectedWarehouseId;
    const itemId = this.itemId;
    if (!warehouseId || !itemId) {
      return;
    }
    if (
      !(await this.confirmDialog.confirm({
        title: '¿Enviar el artículo a la papelera?',
        message: 'Podrás restaurarlo desde la papelera.',
        itemName: this.form.controls.name.value || undefined,
        confirmLabel: 'Enviar a la papelera'
      }))
    ) {
      return;
    }

    this.itemService.delete(warehouseId, itemId).subscribe({
      next: () => {
        this.notificationService.success('Artículo enviado a papelera.');
        this.router.navigateByUrl('/app/home');
      },
      error: () => {
        this.setActionError('No se pudo borrar el artículo.');
      }
    });
  }

  restore(): void {
    if (!this.selectedWarehouseId || !this.itemId) {
      return;
    }

    this.itemService.restore(this.selectedWarehouseId, this.itemId).subscribe({
      next: (item) => {
        this.errorMessage = '';
        this.deletedAt = item?.deleted_at ?? null;
        this.notificationService.success('Artículo restaurado correctamente.');
      },
      error: () => {
        this.setActionError('No se pudo restaurar el artículo.');
      }
    });
  }

  setCreateEntityType(type: CreateEntityType): void {
    if (this.itemId || this.createEntityType === type || this.isBoxSelectionLocked) {
      return;
    }

    this.createEntityType = type;
    this.errorMessage = '';
    this.updateValidatorsByType();

    if (type === 'box') {
      this.showUrlField = false;
      this.form.patchValue({ photoUrl: '', tags: [], aliases: [] });
      if (!this.route.snapshot.queryParamMap.get('boxId')) {
        this.form.controls.boxId.setValue(null);
      }
      this.onBoxParentChange(this.form.controls.boxId.value);
    }
  }

  setBoxKind(kind: BoxKind): void {
    this.boxKind = this.isMedicationBoxParent ? 'medication' : kind;
  }

  get isMedicationBoxParent(): boolean {
    const parentId = this.form.controls.boxId.value;
    return !!parentId && this.boxes.some(
      (node) => node.box.id === parentId && node.box.kind === 'medication'
    );
  }

  onBoxParentChange(parentId: string | null): void {
    if (this.createEntityType !== 'box' || !parentId) return;
    if (this.boxes.some((node) => node.box.id === parentId && node.box.kind === 'medication')) {
      this.boxKind = 'medication';
    }
  }

  boxPathLabel(node: BoxTreeNode): string {
    return this.boxPathById.get(node.box.id) || node.box.name;
  }

  get pageTitle(): string {
    if (this.itemId) {
      return 'Editar artículo';
    }
    return this.createEntityType === 'box' ? 'Nueva caja' : 'Nuevo artículo';
  }

  get pageSubtitle(): string {
    if (this.itemId) {
      return 'Actualiza la foto, la caja y lo que ayuda a encontrarlo';
    }
    if (this.isBoxSelectionLocked) {
      return 'Alta guiada con caja fija de destino';
    }
    return this.createEntityType === 'box'
      ? 'Crea una caja raíz o subcaja y ubícala en la jerarquía'
      : 'Elige su caja y añade lo que ayude a encontrarlo';
  }

  get primaryActionLabel(): string {
    if (this.itemId) {
      return 'Guardar';
    }
    return this.createEntityType === 'box' ? 'Crear caja' : 'Crear artículo';
  }

  get isBoxSelectionLocked(): boolean {
    return !!this.lockedBoxId && !this.itemId;
  }

  private loadItem(itemId: string): void {
    const warehouseId = this.selectedWarehouseId!;
    this.itemService.get(warehouseId, itemId).subscribe({
      next: (item) => this.applyItem(item),
      error: () => {
        // The item endpoint hides trashed items: look for it among them so it can be restored.
        this.itemService.list(warehouseId, { includeDeleted: true }).subscribe({
          next: (items) => {
            const trashed = items.find((entry) => entry.id === itemId && entry.deleted_at);
            if (trashed) this.applyItem(trashed);
            else this.setActionError('No se pudo cargar el artículo.');
          },
          error: () => this.setActionError('No se pudo cargar el artículo.')
        });
      }
    });
  }

  private applyItem(item: Item): void {
    this.itemBoxKind = item.box_kind;
    this.form.patchValue({
      name: item.name,
      boxId: item.box_id,
      description: item.description || '',
      physicalLocation: item.physical_location || '',
      photoUrl: item.photo_url || '',
      tags: [...item.tags],
      aliases: [...item.aliases]
    });
    this.deletedAt = item.deleted_at;
    this.createEntityType = 'item';
    this.updateValidatorsByType();
  }

  private loadBoxes(): void {
    if (!this.selectedWarehouseId) {
      return;
    }

    this.boxService.tree(this.selectedWarehouseId).subscribe({
      next: (nodes) => {
        this.boxes = nodes;
        this.boxPathById.clear();
        const pathByLevel: string[] = [];
        nodes.forEach((node) => {
          pathByLevel[node.level] = node.box.name;
          pathByLevel.length = node.level + 1;
          this.boxPathById.set(node.box.id, pathByLevel.join(' > '));
        });
        if (this.lockedBoxId) {
          const lockedExists = nodes.some((node) => node.box.id === this.lockedBoxId);
          if (!lockedExists) {
            this.setActionError('La caja fijada ya no existe o no está disponible.');
            this.lockedBoxId = null;
            this.applyBoxLockControlState();
          }
        }
        if (this.lockedBoxId) {
          this.form.controls.boxId.setValue(this.lockedBoxId);
          this.applyBoxLockControlState();
        }
        this.onBoxParentChange(this.form.controls.boxId.value);
      },
      error: () => {
        this.setActionError('No se pudieron cargar las cajas.');
      }
    });
  }

  private updateValidatorsByType(): void {
    if (this.itemId || this.createEntityType === 'item') {
      this.form.controls.boxId.setValidators([Validators.required]);
    } else {
      this.form.controls.boxId.clearValidators();
    }
    this.form.controls.boxId.updateValueAndValidity({ emitEvent: false });
  }

  private tryApplyPhotoDraftState(): void {
    const state = history.state as { photoDraft?: ItemPhotoDraft; uploadedPhotoUrl?: string } | undefined;
    const draft = state?.photoDraft;
    const uploadedPhotoUrl = state?.uploadedPhotoUrl || '';
    if (!draft && !uploadedPhotoUrl) {
      return;
    }

    this.createEntityType = 'item';
    if (draft) {
      this.photoDraftWarnings = draft.warnings || [];
      this.photoDraftMessage = draft.llm_used
        ? this.isBoxSelectionLocked
          ? `Datos sugeridos por IA (confianza ${Math.round(draft.confidence * 100)}%). Revisa y confirma el alta.`
          : `Datos sugeridos por IA (confianza ${Math.round(draft.confidence * 100)}%). Revisa y elige caja.`
        : this.isBoxSelectionLocked
          ? 'No hubo inferencia LLM; se aplicó un borrador base para acelerar el alta en la caja actual.'
          : 'No hubo inferencia LLM; se aplicó un borrador base para acelerar el alta.';
      this.form.patchValue({
        name: draft.name || '',
        description: draft.description || '',
        tags: [...(draft.tags || [])],
        aliases: [...(draft.aliases || [])]
      });
    } else {
      this.photoDraftMessage = this.isBoxSelectionLocked
        ? 'Imagen subida correctamente. Completa datos y guarda en la caja actual.'
        : 'Imagen subida correctamente. Completa datos y elige caja para guardar.';
    }

    if (uploadedPhotoUrl) {
      this.form.controls.photoUrl.setValue(uploadedPhotoUrl);
    }
  }

  private applyBoxLockControlState(): void {
    if (this.isBoxSelectionLocked) {
      this.form.controls.boxId.disable({ emitEvent: false });
      return;
    }
    this.form.controls.boxId.enable({ emitEvent: false });
  }

  private setActionError(message: string): void {
    this.errorMessage = message;
    this.notificationService.error(message);
  }
}

function cleanList(values: string[] | null | undefined): string[] {
  return (values || []).map((value) => value.trim()).filter((value) => !!value);
}
