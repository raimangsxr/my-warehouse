import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { BoxTreeNode } from '../services/box.service';
import { BoxTransferProgress } from '../services/box-transfer.service';

/** A tree node with its full path and children, as the explorer shows it. */
export interface BoxNode extends BoxTreeNode {
  /** «Garaje > Herramientas», as the parent selects list it. */
  path_label: string;
  /** Ids from the root box down to this one. */
  path_ids: string[];
  /** Names from the root box down to this one. */
  path_names: string[];
  children: BoxNode[];
}

/** The box tree of a warehouse: nodes in tree order, roots and lookups. */
export interface BoxForest {
  nodes: BoxNode[];
  roots: BoxNode[];
  byId: ReadonlyMap<string, BoxNode>;
}

export const EMPTY_FOREST: BoxForest = { nodes: [], roots: [], byId: new Map() };

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Builds the hierarchy from the tree endpoint's flat, depth-first list. */
export function buildForest(flat: BoxTreeNode[]): BoxForest {
  const names: string[] = [];
  const ids: string[] = [];
  const nodes: BoxNode[] = flat.map((node) => {
    names[node.level] = node.box.name;
    names.length = node.level + 1;
    ids[node.level] = node.box.id;
    ids.length = node.level + 1;
    return { ...node, path_label: names.join(' > '), path_ids: [...ids], path_names: [...names], children: [] };
  });
  const byId = new Map(nodes.map((node) => [node.box.id, node] as const));
  const roots: BoxNode[] = [];
  for (const node of nodes) {
    const parent = node.box.parent_box_id ? byId.get(node.box.parent_box_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return { nodes, roots, byId };
}

/** Whether `candidateId` is `ancestorId` itself or sits anywhere below it. */
export function isSelfOrDescendant(forest: BoxForest, candidateId: string, ancestorId: string): boolean {
  return forest.byId.get(candidateId)?.path_ids.includes(ancestorId) ?? false;
}

/** Boxes with children on levels 0 and 1, which the tree opens the first time. */
export function initiallyExpanded(forest: BoxForest): Set<string> {
  return new Set(forest.nodes.filter((node) => node.children.length > 0 && node.level <= 1).map((node) => node.box.id));
}

interface TreeRow {
  node: BoxNode;
  depth: number;
  expandable: boolean;
  expanded: boolean;
}

/**
 * Compact box tree: expand and collapse, the recursive item count, the inbound badge and the
 * short code per box. A filter narrows it to the boxes whose name or code matches, with their path.
 */
@Component({
  selector: 'app-box-tree',
  standalone: true,
  imports: [RouterLink, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tree" aria-label="Árbol de cajas">
      <div class="tree__head">
        <h2 class="tree__title">Cajas</h2>
        <p class="tree__summary">{{ summary() }}</p>
      </div>
      <label class="tree__filter">
        <mat-icon aria-hidden="true">filter_list</mat-icon>
        <input type="search" aria-label="Filtrar cajas" placeholder="Filtrar cajas" [value]="filter()" (input)="filter.set($any($event.target).value)" />
      </label>
      @if (rows().length) {
        <ul class="tree__list" aria-label="Cajas">
          @for (row of rows(); track row.node.box.id) {
            <li
              class="tree__row"
              [attr.data-level]="row.depth + 1"
              [class.tree__row--on]="row.node.box.id === selectedId()"
              [class.tree__row--medication]="row.node.box.kind === 'medication'"
              [style.--tree-depth]="row.depth"
            >
              @if (row.expandable) {
                <button
                  type="button"
                  class="tree__toggle"
                  [attr.aria-expanded]="row.expanded"
                  [attr.aria-label]="(row.expanded ? 'Plegar ' : 'Desplegar ') + row.node.box.name"
                  (click)="toggled.emit(row.node.box.id)"
                >
                  <mat-icon aria-hidden="true">{{ row.expanded ? 'expand_more' : 'chevron_right' }}</mat-icon>
                </button>
              } @else {
                <span class="tree__toggle tree__toggle--leaf" aria-hidden="true"></span>
              }
              <a
                class="tree__link"
                [routerLink]="['/app/boxes', row.node.box.id]"
                [attr.aria-current]="row.node.box.id === selectedId() ? 'page' : null"
                [attr.title]="row.node.path_label"
              >
                <mat-icon class="tree__icon" aria-hidden="true">{{ row.node.box.kind === 'medication' ? 'medication' : 'inventory_2' }}</mat-icon>
                <span class="tree__name">
                  <span class="tree__name-text">{{ row.node.box.name }}</span>
                  @if (query()) {
                    <span class="tree__path">{{ row.node.path_names.slice(0, -1).join(' › ') || 'Sin caja superior' }}</span>
                  }
                  @if (transferForNode(row.node); as transfer) {
                    <span class="tree__transfer">{{ transfer.status === 'committing' ? 'Finalizando traslado' : 'Trasladándose · ' + progressPercent(transfer) + '%' }}</span>
                  }
                </span>
                @if (row.node.box.is_inbound) {
                  <span class="tree__inbound">Entrada</span>
                }
                <span class="tree__kind" [class.tree__kind--medication]="row.node.box.kind === 'medication'">
                  {{ row.node.box.kind === 'medication' ? 'Medicamentos' : 'Normal' }}
                </span>
                <span class="tree__code">{{ row.node.box.short_code }}</span>
                <span class="tree__count" [attr.aria-label]="row.node.total_items_recursive + ' artículos'">{{ row.node.total_items_recursive }}</span>
              </a>
            </li>
          }
        </ul>
      } @else if (query()) {
        <p class="tree__empty">Ninguna caja coincide con «{{ filter().trim() }}».</p>
      } @else {
        <p class="tree__empty">Todavía no hay cajas.</p>
      }
    </section>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .tree { display: grid; gap: var(--mw-space-3); }
      .tree__head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--mw-space-2); flex-wrap: wrap; }
      .tree__title { margin: 0; color: var(--mw-color-ink); font-size: var(--mw-font-size-lg); }
      .tree__summary { margin: 0; color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); }
      .tree__filter {
        display: flex; align-items: center; gap: var(--mw-space-2); padding: 0 var(--mw-space-2); border: 1px solid var(--mw-color-border-strong);
        border-radius: var(--mw-radius-md); background: var(--mw-color-surface); color: var(--mw-color-subtle);
      }
      .tree__filter:focus-within { border-color: var(--mw-color-accent); box-shadow: 0 0 0 3px var(--mw-color-accent-soft); }
      .tree__filter .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .tree__filter input {
        flex: 1; min-width: 0; min-height: 36px; border: 0; outline: none; background: transparent; color: var(--mw-color-ink);
        font: var(--mw-font-weight-regular) var(--mw-font-size-sm) / 1.2 var(--mw-font-family);
      }
      .tree__list { display: grid; gap: 1px; margin: 0; padding: 0; list-style: none; }
      .tree__row {
        display: flex; align-items: center; min-width: 0; padding-left: calc(var(--tree-depth, 0) * 16px);
        border-radius: var(--mw-radius-sm);
      }
      .tree__row:hover { background: var(--mw-color-surface-hover); }
      .tree__row--on, .tree__row--on:hover { background: var(--mw-color-accent-tint); }
      .tree__toggle {
        display: grid; flex: none; place-items: center; width: 28px; height: 32px; padding: 0; border: 0; border-radius: var(--mw-radius-sm);
        background: transparent; color: var(--mw-color-subtle); cursor: pointer;
      }
      .tree__toggle .mat-icon { width: 18px; height: 18px; font-size: 18px; }
      .tree__toggle--leaf { cursor: default; }
      .tree__link {
        display: flex; flex: 1; align-items: center; gap: var(--mw-space-2); min-width: 0; min-height: 36px; padding: 0 var(--mw-space-2) 0 0;
        color: var(--mw-color-ink-2); font-size: var(--mw-font-size-sm); text-decoration: none; border-radius: var(--mw-radius-sm);
      }
      .tree__row--on .tree__link { color: var(--mw-color-accent-strong); font-weight: var(--mw-font-weight-semibold); }
      .tree__link:focus-visible, .tree__toggle:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: -2px; }
      .tree__icon { flex: none; width: 16px; height: 16px; font-size: 16px; color: var(--mw-color-subtle); }
      .tree__name { display: grid; flex: 1; min-width: 0; }
      .tree__name-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .tree__path { overflow: hidden; color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-regular); text-overflow: ellipsis; white-space: nowrap; }
      .tree__transfer { color: var(--mw-color-accent-strong); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); }
      .tree__inbound {
        flex: none; padding: 1px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-warning-tint);
        color: var(--mw-color-warning); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold);
      }
      .tree__kind {
        flex: none; padding: 1px var(--mw-space-2); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted);
        color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-medium);
      }
      .tree__kind--medication { background: var(--mw-color-info-tint); color: var(--mw-color-info); }
      .tree__code { flex: none; color: var(--mw-color-subtle); font-size: var(--mw-font-size-xs); font-variant-numeric: tabular-nums; }
      .tree__count {
        flex: none; min-width: 22px; padding: 1px var(--mw-space-1); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface-muted);
        color: var(--mw-color-muted); font-size: var(--mw-font-size-xs); font-weight: var(--mw-font-weight-semibold); text-align: center;
      }
      .tree__empty { margin: 0; color: var(--mw-color-muted); font-size: var(--mw-font-size-sm); }
    `,
  ],
})
export class BoxTreeComponent {
  readonly forest = input<BoxForest>(EMPTY_FOREST);
  readonly expandedIds = input<ReadonlySet<string>>(new Set<string>());
  readonly selectedId = input<string | null>(null);
  readonly transferStatuses = input<BoxTransferProgress[]>([]);
  readonly toggled = output<string>();

  readonly filter = signal('');
  readonly query = computed(() => normalize(this.filter().trim()));

  readonly summary = computed(() => {
    const forest = this.forest();
    const boxes = forest.nodes.length;
    const items = forest.roots.reduce((sum, root) => sum + root.total_items_recursive, 0);
    return `${boxes} ${boxes === 1 ? 'caja' : 'cajas'} · ${items} ${items === 1 ? 'artículo' : 'artículos'}`;
  });

  transferForNode(node: BoxNode): BoxTransferProgress | null {
    return this.transferStatuses().find((transfer) =>
      transfer.origin_warehouse_id === node.box.warehouse_id &&
      node.path_ids.includes(transfer.root_box_id) &&
      ['queued', 'preparing', 'committing'].includes(transfer.status),
    ) ?? null;
  }

  progressPercent(transfer: BoxTransferProgress): number {
    const total = transfer.total_boxes + transfer.total_items + transfer.total_photos;
    const prepared = transfer.prepared_boxes + transfer.prepared_items + transfer.prepared_photos;
    return total ? Math.min(100, Math.round((prepared / total) * 100)) : 0;
  }

  /** Visible rows: the expanded tree, or the flat list of matches while filtering. */
  readonly rows = computed<TreeRow[]>(() => {
    const forest = this.forest();
    const query = this.query();
    if (query) {
      return forest.nodes
        .filter((node) => normalize(node.box.name).includes(query) || normalize(node.box.short_code).includes(query))
        .map((node) => ({ node, depth: 0, expandable: false, expanded: false }));
    }
    const expanded = this.expandedIds();
    const rows: TreeRow[] = [];
    const walk = (nodes: BoxNode[], depth: number) => {
      for (const node of nodes) {
        const expandable = node.children.length > 0;
        const open = expandable && expanded.has(node.box.id);
        rows.push({ node, depth, expandable, expanded: open });
        if (open) walk(node.children, depth + 1);
      }
    };
    walk(forest.roots, 0);
    return rows;
  });
}
