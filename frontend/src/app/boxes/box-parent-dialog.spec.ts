import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';

import { testBox } from '../../testing/fixtures';
import { BoxTreeNode } from '../services/box.service';
import { BoxParentDialogComponent, BoxParentDialogData } from './box-parent-dialog';
import { buildForest } from './box-tree';

function treeNode(id: string, name: string, parent: string | null, level: number): BoxTreeNode {
  return { box: testBox({ id, name, parent_box_id: parent }), level, total_items_recursive: 0, total_boxes_recursive: 0 };
}

const FOREST = buildForest([treeNode('garaje', 'Garaje', null, 0), treeNode('herr', 'Herramientas', 'garaje', 1), treeNode('cocina', 'Cocina', null, 0)]);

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
    expect((el.querySelector('select') as HTMLSelectElement).value).toBe('herr');
    const name = el.querySelector('.bp__name') as HTMLInputElement;
    name.value = '  Adornos ';
    name.dispatchEvent(new Event('input'));
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(close).toHaveBeenCalledWith({ name: 'Adornos', parentId: 'herr' });
    void fixture;
  });

  it('creates at the root without a name', async () => {
    const { close, el } = await setup({ mode: 'create', parentId: null });
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(close).toHaveBeenCalledWith({ name: null, parentId: null });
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
