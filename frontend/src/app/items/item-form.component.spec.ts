import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../core/environment';
import { testItem } from '../../testing/fixtures';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxTreeNode } from '../services/box.service';
import { NotificationService } from '../services/notification.service';
import { ItemFormComponent } from './item-form.component';

describe('ItemFormComponent', () => {
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    localStorage.setItem('mw_selected_warehouse_id', 'wh-test');
  });

  afterEach(() => {
    httpMock?.verify();
  });

  async function createForm(routeParams: Record<string, string> = {}, queryParams: Record<string, string> = {}) {
    await TestBed.configureTestingModule({
      imports: [ItemFormComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock(routeParams, queryParams) }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ItemFormComponent);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
    httpMock.expectOne((request) => request.url.includes('/boxes/tree')).flush([]);
    return fixture;
  }

  it('should create for new item', async () => {
    const fixture = await createForm();
    expect(fixture.componentInstance.pageTitle).toBe('Nuevo artículo');
  });

  it('switches create mode between item and box', async () => {
    const fixture = await createForm();
    const component = fixture.componentInstance;

    component.setCreateEntityType('box');
    expect(component.pageTitle).toBe('Nueva caja');
    expect(component.primaryActionLabel).toBe('Crear caja');
  });

  it('builds box path label from cached map', async () => {
    const fixture = await createForm();
    const component = fixture.componentInstance;
    const node: BoxTreeNode = {
      box: {
        id: 'box-1',
        warehouse_id: 'wh-test',
        parent_box_id: null,
        name: 'Root',
        description: null,
        physical_location: null,
        short_code: 'R1',
        qr_token: 'qr',
        is_inbound: false,
        version: 1,
        created_at: '',
        updated_at: '',
        deleted_at: null
      },
      level: 0,
      total_items_recursive: 0,
      total_boxes_recursive: 0
    };

    component['boxPathById'].set('box-1', 'Warehouse > Root');
    expect(component.boxPathLabel(node)).toBe('Warehouse > Root');
  });

  it('saves a new item via API', async () => {
    const fixture = await createForm();
    const component = fixture.componentInstance;
    const notificationService = TestBed.inject(NotificationService);
    vi.spyOn(notificationService, 'success');

    component.form.setValue({
      name: 'New hammer',
      boxId: 'box-test',
      description: '',
      physicalLocation: '',
      photoUrl: '',
      tags: ['tools'],
      aliases: []
    });
    component.save();

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({
      box_id: 'box-test',
      name: 'New hammer',
      tags: ['tools']
    });
    req.flush(testItem({ id: 'item-new', name: 'New hammer' }));

    expect(notificationService.success).toHaveBeenCalledWith('Artículo creado correctamente.');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/home');
  });

  it('loads item in edit mode from route id', async () => {
    const fixture = await createForm({ id: 'item-edit' });
    const component = fixture.componentInstance;
    const item = testItem({
      id: 'item-edit',
      name: 'Existing item',
      box_id: 'box-1',
      description: 'Details',
      tags: ['tools', 'metal'],
      aliases: ['alias-a']
    });

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-edit`);
    req.flush(item);

    expect(component.pageTitle).toBe('Editar artículo');
    expect(component.form.value.name).toBe('Existing item');
    expect(component.form.value.boxId).toBe('box-1');
    expect(component.form.value.tags).toEqual(['tools', 'metal']);
    expect(component.form.value.aliases).toEqual(['alias-a']);
    expect(component.isDeleted).toBe(false);
    fixture.detectChanges();
    const labels = [...fixture.nativeElement.querySelectorAll('button')].map((button) => (button as HTMLButtonElement).textContent?.trim());
    expect(labels).toContain('Borrar');
    expect(labels).not.toContain('Restaurar');
  });

  it('leaves the box empty by default and blocks saving until one is chosen', async () => {
    await TestBed.configureTestingModule({
      imports: [ItemFormComponent],
      providers: [provideRouter([]), ...provideCommonTestProviders(), { provide: ActivatedRoute, useValue: createActivatedRouteMock() }]
    }).compileComponents();
    const fixture = TestBed.createComponent(ItemFormComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    httpMock.expectOne((request) => request.url.includes('/boxes/tree')).flush([boxNode('box-1', 'Garaje'), boxNode('box-2', 'Cocina')]);
    const component = fixture.componentInstance;

    component.form.controls.name.setValue('Linterna');
    expect(component.form.controls.boxId.value).toBeNull();
    expect(component.form.invalid).toBe(true);
    component.form.controls.boxId.setValue('box-2');
    expect(component.form.valid).toBe(true);
  });

  it('uses the box it was opened from as the destination', async () => {
    const fixture = await createForm({}, { boxId: 'box-ctx' });
    expect(fixture.componentInstance.form.controls.boxId.value).toBe('box-ctx');
  });

  it('offers «Restaurar» only for a trashed item', async () => {
    const fixture = await createForm({ id: 'item-trashed' });
    const component = fixture.componentInstance;
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-trashed`).flush({ detail: 'Item not found' }, { status: 404, statusText: 'Not Found' });
    const list = httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/warehouses/wh-test/items` && request.params.get('include_deleted') === 'true');
    list.flush([testItem({ id: 'item-trashed', name: 'Viejo', deleted_at: '2026-01-01T00:00:00Z' })]);
    fixture.detectChanges();

    expect(component.isDeleted).toBe(true);
    const buttons = () => [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    const restore = buttons().find((button) => button.textContent?.trim() === 'Restaurar')!;
    expect(buttons().some((button) => button.textContent?.trim() === 'Borrar')).toBe(false);
    restore.click();
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-trashed/restore`).flush(testItem({ id: 'item-trashed', deleted_at: null }));
    fixture.detectChanges();
    expect(component.isDeleted).toBe(false);
    expect(buttons().some((button) => button.textContent?.trim() === 'Restaurar')).toBe(false);
  });

  it('shows the photo, not its storage path, with Cambiar and Quitar', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:form-photo');
    URL.revokeObjectURL = vi.fn();
    const fixture = await createForm({ id: 'item-photo' });
    const component = fixture.componentInstance;
    httpMock.expectOne(`${environment.apiBaseUrl}/warehouses/wh-test/items/item-photo`).flush(
      testItem({ id: 'item-photo', photo_url: '/media/11111111-1111-4111-8111-111111111111/photos/a.png' })
    );
    fixture.detectChanges();
    httpMock.match(() => true).forEach((request) => request.flush(new Blob()));

    const texts = () => [...fixture.nativeElement.querySelectorAll('button')].map((button) => (button as HTMLButtonElement).textContent?.trim());
    expect(fixture.nativeElement.querySelector('.mw-photo__tile img')).toBeTruthy();
    expect(texts()).toEqual(expect.arrayContaining(['Cambiar foto', 'Quitar foto', 'Usar una URL']));
    expect(fixture.nativeElement.textContent).not.toContain('/media/');
    component.showUrlField = true;
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('input[type="url"]') as HTMLInputElement).value).toBe('');

    component.removePhoto();
    fixture.detectChanges();
    expect(component.form.controls.photoUrl.value).toBe('');
    expect(texts()).toContain('Subir foto');
  });

  it('validates and uploads a picked photo', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:form-photo');
    URL.revokeObjectURL = vi.fn();
    const fixture = await createForm();
    const component = fixture.componentInstance;
    const pick = (file: File) => {
      const input = fixture.nativeElement.querySelector('.mw-photo__file') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };

    pick(new File(['hola'], 'notas.txt', { type: 'text/plain' }));
    expect(component.photoError).toBe('Formato no soportado. Usa PNG, JPG, WEBP, HEIC o HEIF.');
    httpMock.expectNone((request) => request.url.includes('/photos/upload'));

    pick(new File(['png'], 'foto.png', { type: 'image/png' }));
    const upload = httpMock.expectOne((request) => request.url.includes('/photos/upload'));
    upload.flush({ photo_url: '/media/11111111-1111-4111-8111-111111111111/photos/new.png', content_type: 'image/png', size_bytes: 3 });
    expect(component.form.controls.photoUrl.value).toBe('/media/11111111-1111-4111-8111-111111111111/photos/new.png');
    expect(component.photoError).toBe('');
    httpMock.match(() => true).forEach((request) => request.flush(new Blob()));
  });

  it('keeps the box and its lock when filling the form from a photo', async () => {
    await TestBed.configureTestingModule({
      imports: [ItemFormComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock({}, { boxId: 'box-ctx', lockBox: '1' }) }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(ItemFormComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    httpMock.expectOne((request) => request.url.includes('/boxes/tree')).flush([boxNode('box-ctx', 'Cocina')]);
    expect(fixture.componentInstance.isBoxSelectionLocked).toBe(true);
    expect(fixture.componentInstance.fillFromPhotoParams).toEqual({ boxId: 'box-ctx', lockBox: 1 });
  });
});

function boxNode(id: string, name: string): BoxTreeNode {
  return {
    box: {
      id,
      warehouse_id: 'wh-test',
      parent_box_id: null,
      name,
      description: null,
      physical_location: null,
      short_code: id.toUpperCase(),
      qr_token: `qr-${id}`,
      is_inbound: false,
      version: 1,
      created_at: '',
      updated_at: '',
      deleted_at: null
    },
    level: 0,
    total_items_recursive: 0,
    total_boxes_recursive: 0
  };
}
