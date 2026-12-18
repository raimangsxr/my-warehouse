import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';

import { testBox } from '../../testing/fixtures';
import { BoxTreeNode } from '../services/box.service';
import { BoxParentDialogComponent, BoxParentDialogData } from './box-parent-dialog';
import { buildForest } from './box-tree';

function treeNode(id: string, name: string, parent: string | null, level: number, kind: 'normal' | 'medication' = 'normal'): BoxTreeNode {
  return { box: testBox({ id, name, parent_box_id: parent, kind }), level, total_items_recursive: 0, total_boxes_recursive: 0 };
}

const FOREST = buildForest([treeNode('garaje', 'Garaje', null, 0), treeNode('herr', 'Herramientas', 'garaje', 1), treeNode('cocina', 'Cocina', null, 0)]);
const MEDICATION_FOREST = buildForest([
  treeNode('plain', 'Normal', null, 0),
  treeNode('botiquin', 'Botiquín', null, 0, 'medication'),
  treeNode('estante', 'Estante', 'botiquin', 1, 'medication'),
]);

async function setup(data: Partial<BoxParentDialogData>) {
  const close = vi.fn();
  await TestBed.configureTestingModule({
    imports: [BoxParentDialogComponent],
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: { forest: FOREST, mode: 'create', parentId: null, ...data } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(BoxParentDialogComponent);
  fixture.detectChanges();
  return { fixture, close, el: fixture.nativeElement as HTMLElement };
}

describe('BoxParentDialogComponent', () => {
  it('creates a box with an optional name inside the preselected parent', async () => {
    const { fixture, close, el } = await setup({ mode: 'create', parentId: 'herr' });
    expect((el.querySelector('.bp__select') as HTMLSelectElement).value).toBe('herr');
    const name = el.querySelector('.bp__name') as HTMLInputElement;
    name.value = '  Adornos ';
    name.dispatchEvent(new Event('input'));
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(close).toHaveBeenCalledWith({ name: 'Adornos', parentId: 'herr', kind: 'normal' });
    void fixture;
  });

  it('creates at the root without a name', async () => {
    const { close, el } = await setup({ mode: 'create', parentId: null });
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(close).toHaveBeenCalledWith({ name: null, parentId: null, kind: 'normal' });
  });

  it('allows a medication box at the root', async () => {
    const { fixture, close, el } = await setup({ mode: 'create', parentId: null });
    const kind = el.querySelector('.bp__kind') as HTMLSelectElement;
    kind.value = 'medication';
    kind.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(close).toHaveBeenCalledWith({ name: null, parentId: null, kind: 'medication' });
  });

  it('forces medication shelves under a medication parent', async () => {
    const { fixture, close, el } = await setup({ forest: MEDICATION_FOREST, mode: 'create', parentId: 'botiquin' });
    const kind = el.querySelector('.bp__kind') as HTMLSelectElement;
    expect(kind.value).toBe('medication');
    expect(Array.from(kind.options).find((option) => option.value === 'normal')?.disabled).toBe(true);
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(close).toHaveBeenCalledWith({ name: null, parentId: 'botiquin', kind: 'medication' });
    void fixture;
  });

  it('changes the creation type when a medication parent is selected', async () => {
    const { fixture, el } = await setup({ forest: MEDICATION_FOREST, mode: 'create', parentId: null });
    const parent = el.querySelector('.bp__select') as HTMLSelectElement;
    parent.value = 'botiquin';
    parent.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect((el.querySelector('.bp__kind') as HTMLSelectElement).value).toBe('medication');
  });

  it('excludes the box being moved and its descendants', async () => {
    const { el } = await setup({ mode: 'move', boxId: 'garaje', parentId: null, boxName: 'Garaje' });
    const options = Array.from(el.querySelectorAll('option')) as HTMLOptionElement[];
    expect(options.map((option) => [option.textContent?.trim(), option.disabled])).toEqual([
      ['Raíz (sin caja superior)', false],
      ['Garaje', true],
      ['· Garaje > Herramientas', true],
      ['Cocina', false],
    ]);
    expect(el.querySelector('h2')?.textContent).toContain('Mover Garaje');
  });

  it('does not offer a medication parent when moving a normal box', async () => {
    const { el } = await setup({ forest: MEDICATION_FOREST, mode: 'move', boxId: 'plain', parentId: null });
    const medicationOption = (Array.from(el.querySelectorAll('.bp__select option')) as HTMLOptionElement[])
      .find((option) => option.value === 'botiquin');
    expect(medicationOption?.disabled).toBe(true);
    expect(el.querySelector('.bp__kind')).toBeNull();
  });

  it('moves to the chosen parent and does nothing for the current one', async () => {
    const { fixture, close, el } = await setup({ mode: 'move', boxId: 'herr', parentId: 'garaje', boxName: 'Herramientas' });
    const submit = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'cocina';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(submit.disabled).toBe(false);
    submit.click();
    expect(close).toHaveBeenCalledWith({ name: null, parentId: 'cocina' });
  });
});
