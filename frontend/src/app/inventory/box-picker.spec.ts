import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { provideCommonTestProviders } from '../../testing/test-helpers';
import { BoxOption, BoxPickerOptions, BoxPickerService, MwBoxPickerDialogComponent } from './box-picker';

const BOXES: BoxOption[] = [
  { id: 'a', kind: 'normal', level: 0, path_label: 'Garaje', path_ids: ['a'] },
  { id: 'b', kind: 'normal', level: 1, path_label: 'Garaje > Herramientas', path_ids: ['a', 'b'] },
  { id: 'c', kind: 'normal', level: 0, path_label: 'Cocina', path_ids: ['c'] },
];
const MEDICATION_BOX: BoxOption = {
  id: 'med',
  kind: 'medication',
  level: 0,
  path_label: 'Botiquín',
  path_ids: ['med']
};

describe('BoxPickerService', () => {
  it('builds every box path and its ids in tree order', async () => {
    TestBed.configureTestingModule({ providers: provideCommonTestProviders() });
    const result = firstValueFrom(TestBed.inject(BoxPickerService).options('wh-1'));
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url.includes('/warehouses/wh-1/boxes/tree'))
      .flush([
        { box: { id: 'a', name: 'Garaje', kind: 'normal' }, level: 0 },
        { box: { id: 'b', name: 'Herramientas', kind: 'normal' }, level: 1 },
        { box: { id: 'c', name: 'Cocina', kind: 'normal' }, level: 0 },
      ]);
    expect(await result).toEqual(BOXES);
  });
});

describe('MwBoxPickerDialogComponent', () => {
  function render(overrides: Partial<BoxPickerOptions> = {}) {
    const close = vi.fn();
    const data: BoxPickerOptions = {
      boxes: BOXES,
      title: 'Mover Taladro',
      currentBoxId: 'b',
      ...overrides
    };
    TestBed.configureTestingModule({
      imports: [MwBoxPickerDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(MwBoxPickerDialogComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const radios = () => Array.from(el.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
    const confirm = () => Array.from(el.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Mover aquí') as HTMLButtonElement;
    return { fixture, el, close, radios, confirm };
  }

  it('lists the destinations, disables the current box and needs a choice to confirm', () => {
    const { fixture, el, close, radios, confirm } = render();
    expect(el.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe('Caja de destino');
    expect(radios().map((radio) => radio.disabled)).toEqual([false, true, false]);
    expect(el.textContent).toContain('Caja actual');
    expect(confirm().disabled).toBe(true);
    radios()[2].click();
    fixture.detectChanges();
    expect(confirm().disabled).toBe(false);
    confirm().click();
    expect(close).toHaveBeenCalledWith('c');
  });

  it('filters ignoring accents and case, and cancels without a value', () => {
    const { fixture, el, close, radios } = render();
    const search = el.querySelector('input[aria-label="Buscar caja"]') as HTMLInputElement;
    search.value = 'HERRAMIÉNTAS';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(radios()).toHaveLength(1);
    expect(radios()).toHaveLength(1);
    search.value = 'cocina';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    radios()[0].click();
    fixture.detectChanges();
    search.value = 'garaje';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    // The chosen box is hidden by the search: it can no longer be confirmed.
    const confirm = Array.from(el.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Mover aquí') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.textContent).toContain('No hay cajas que coincidan.');
    (Array.from(el.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Cancelar') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith(undefined);
  });

  it('only offers boxes matching the item kind', () => {
    const { el, radios } = render({ boxes: [...BOXES, MEDICATION_BOX], boxKind: 'medication' });
    expect(radios().map((radio) => radio.value)).toEqual(['med']);
    expect(el.textContent).toContain('Botiquín');
    expect(el.textContent).not.toContain('Garaje');
  });
});
