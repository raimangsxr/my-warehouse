import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { TagCloudEntry } from '../services/item.service';

interface WeightedTag extends TagCloudEntry {
  /** 0 for the least used tag, 1 for the most used one. */
  weight: number;
  fontSize: string;
}

/** Font size range of the cloud, in px: the weight decides the size and the emphasis. */
const MIN_FONT_PX = 13;
const MAX_FONT_PX = 17;

export function weighTags(tags: readonly TagCloudEntry[]): WeightedTag[] {
  if (tags.length === 0) return [];
  const counts = tags.map((tag) => tag.count);
  const min = Math.min(...counts);
  const range = Math.max(1, Math.max(...counts) - min);
  return tags.map((tag) => {
    const weight = (tag.count - min) / range;
    return { ...tag, weight, fontSize: `${(MIN_FONT_PX + weight * (MAX_FONT_PX - MIN_FONT_PX)).toFixed(1)}px` };
  });
}

/** Weighted tag cloud: `#tag` with its count, one active tag at a time, and «Quitar etiqueta». */
@Component({
  selector: 'app-tag-cloud',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-cloud">
      <ul class="mw-cloud__list" aria-label="Nube de etiquetas">
        @for (tag of weighted(); track tag.tag) {
          <li>
            <button
              type="button"
              class="mw-cloud__tag"
              [class.mw-cloud__tag--on]="active() === tag.tag"
              [class.mw-cloud__tag--strong]="tag.weight >= 0.5"
              [style.font-size]="tag.fontSize"
              [attr.aria-pressed]="active() === tag.tag"
              [attr.aria-label]="'Filtrar por etiqueta ' + tag.tag + ' (' + tag.count + (tag.count === 1 ? ' artículo)' : ' artículos)')"
              (click)="selected.emit(active() === tag.tag ? null : tag.tag)"
            >
              <span>#{{ tag.tag }}</span>
              <span class="mw-cloud__count" aria-hidden="true">{{ tag.count }}</span>
            </button>
          </li>
        }
      </ul>
      @if (active()) {
        <button type="button" class="mw-cloud__clear" (click)="selected.emit(null)">Quitar etiqueta</button>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-cloud { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); min-width: 0; }
      .mw-cloud__list { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); min-width: 0; margin: 0; padding: 0; list-style: none; }
      .mw-cloud__list li { display: flex; max-width: 100%; }
      .mw-cloud__tag {
        display: inline-flex; align-items: baseline; gap: var(--mw-space-1); max-width: 100%; min-height: 32px; padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface);
        color: var(--mw-color-ink-2); font-family: var(--mw-font-family); font-weight: var(--mw-font-weight-regular); line-height: 30px;
        cursor: pointer; overflow-wrap: anywhere;
      }
      .mw-cloud__tag--strong { font-weight: var(--mw-font-weight-semibold); color: var(--mw-color-ink); }
      .mw-cloud__tag:hover { background: var(--mw-color-surface-hover); }
      .mw-cloud__tag--on { border-color: var(--mw-color-accent); background: var(--mw-color-accent); color: var(--mw-color-on-accent); }
      .mw-cloud__tag--on:hover { background: var(--mw-color-accent-strong); }
      .mw-cloud__count { font-size: var(--mw-font-size-xs); opacity: 0.75; }
      .mw-cloud__clear {
        min-height: 32px; padding: 0 var(--mw-space-3); border: 0; border-radius: var(--mw-radius-pill); background: transparent;
        color: var(--mw-color-accent-strong); font: var(--mw-font-weight-semibold) var(--mw-font-size-sm) / 1 var(--mw-font-family); cursor: pointer;
      }
      .mw-cloud__clear:hover { background: var(--mw-color-accent-tint); }
      .mw-cloud button:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      @media (pointer: coarse) { .mw-cloud__tag, .mw-cloud__clear { min-height: var(--mw-touch-target); line-height: calc(var(--mw-touch-target) - 2px); } }
    `,
  ],
})
export class TagCloudComponent {
  readonly tags = input<readonly TagCloudEntry[]>([]);
  readonly active = input<string | null>(null);
  readonly selected = output<string | null>();
  readonly weighted = computed(() => weighTags(this.tags()));
}
