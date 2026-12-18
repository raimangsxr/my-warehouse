import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { testBox } from '../../testing/fixtures';
import { BoxTreeNode } from '../services/box.service';
import { BoxTreeComponent, buildForest, initiallyExpanded, isSelfOrDescendant } from './box-tree';

function treeNode(id: string, name: string, parent: string | null, level: number, items = 0, extra: Partial<BoxTreeNode['box']> = {}): BoxTreeNode {
  return { box: testBox({ id, name, parent_box_id: parent, short_code: id.toUpperCase(), ...extra }), level, total_items_recursive: items, total_boxes_recursive: 0 };
}

const FLAT = [
  treeNode('ent', 'Entrada', null, 0, 0, { is_inbound: true }),
  treeNode('garaje', 'Garaje', null, 0, 3),
  treeNode('herr', 'Herramientas', 'garaje', 1, 2),
  treeNode('roja', 'Caja roja', 'herr', 2, 1),
  treeNode('cocina', 'Cocina', null, 0, 1),
];
const MIXED_FLAT = [
  treeNode('normal', 'Normal', null, 0, 0),
  treeNode('botiquin', 'Botiquín', null, 0, 1, { kind: 'medication' }),
  treeNode('estante', 'Estante', 'botiquin', 1, 1, { kind: 'medication' }),
];

describe('buildForest', () => {
  it('builds paths, children and lookups from the depth-first list', () => {
    const forest = buildForest(FLAT);
    expect(forest.roots.map((root) => root.box.id)).toEqual(['ent', 'garaje', 'cocina']);
    const roja = forest.byId.get('roja')!;
    expect(roja.path_label).toBe('Garaje > Herramientas > Caja roja');
    expect(roja.path_ids).toEqual(['garaje', 'herr', 'roja']);
    expect(forest.byId.get('garaje')!.children.map((child) => child.box.id)).toEqual(['herr']);
  });

  it('knows a box and its descendants, which a move must exclude', () => {
    const forest = buildForest(FLAT);
    expect(isSelfOrDescendant(forest, 'garaje', 'garaje')).toBe(true);
    expect(isSelfOrDescendant(forest, 'roja', 'garaje')).toBe(true);
    expect(isSelfOrDescendant(forest, 'cocina', 'garaje')).toBe(false);
  });

  it('opens levels 0 and 1 the first time', () => {
    expect([...initiallyExpanded(buildForest(FLAT))].sort()).toEqual(['garaje', 'herr']);
  });
});

describe('BoxTreeComponent', () => {
  async function setup(expanded: string[], selected: string | null = null, flat = FLAT): Promise<ComponentFixture<BoxTreeComponent>> {
    await TestBed.configureTestingModule({ imports: [BoxTreeComponent], providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(BoxTreeComponent);
    fixture.componentRef.setInput('forest', buildForest(flat));
    fixture.componentRef.setInput('expandedIds', new Set(expanded));
    fixture.componentRef.setInput('selectedId', selected);
    fixture.detectChanges();
    return fixture;
  }

  const rows = (fixture: ComponentFixture<BoxTreeComponent>) =>
    (Array.from(fixture.nativeElement.querySelectorAll('.tree__row')) as HTMLElement[]).map((row) => row.querySelector('.tree__name-text')!.textContent!.trim());

  it('shows the expanded tree with counts, codes, the inbound badge and the selection', async () => {
    const fixture = await setup(['garaje'], 'herr');
    expect(rows(fixture)).toEqual(['Entrada', 'Garaje', 'Herramientas', 'Cocina']);
    expect(fixture.nativeElement.textContent).toContain('5 cajas · 4 artículos');
    const selected = fixture.nativeElement.querySelector('[aria-current="page"]') as HTMLElement;
    expect(selected.textContent).toContain('Herramientas');
    expect(selected.tagName).toBe('A');
    expect(selected.getAttribute('href')).toBe('/app/boxes/herr');
    expect(fixture.nativeElement.querySelector('.tree__inbound').textContent).toContain('Entrada');
    expect(fixture.nativeElement.textContent).toContain('HER');
  });

  it('asks to fold or unfold a box', async () => {
    const fixture = await setup(['garaje']);
    const toggled: string[] = [];
    fixture.componentInstance.toggled.subscribe((id) => toggled.push(id));
    (fixture.nativeElement.querySelector('button[aria-label="Plegar Garaje"]') as HTMLButtonElement).click();
    (fixture.nativeElement.querySelector('button[aria-label="Desplegar Herramientas"]') as HTMLButtonElement).click();
    expect(toggled).toEqual(['garaje', 'herr']);
  });

  it('filters by name or code and shows the path of each match', async () => {
    const fixture = await setup([]);
    fixture.componentInstance.filter.set('roja');
    fixture.detectChanges();
    expect(rows(fixture)).toEqual(['Caja roja']);
    expect(fixture.nativeElement.querySelector('.tree__path').textContent).toContain('Garaje › Herramientas');
    fixture.componentInstance.filter.set('zzz');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ninguna caja coincide');
  });

  it('shows medication boxes in the tree and keeps their shelf route navigable', async () => {
    const fixture = await setup(['botiquin'], 'estante', MIXED_FLAT);
    const shelf = fixture.nativeElement.querySelector('.tree__link[href="/app/boxes/estante"]') as HTMLAnchorElement;
    expect(shelf.getAttribute('href')).toBe('/app/boxes/estante');
    expect(shelf.textContent).toContain('Medicamentos');
    expect(shelf.textContent).toContain('Estante');
  });
});
