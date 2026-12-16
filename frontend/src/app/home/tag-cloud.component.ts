import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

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

function fitsInTwoRows(widths: readonly number[], availableWidth: number, gap: number): boolean {
  let rows = 1;
  let rowWidth = 0;
  for (const rawWidth of widths) {
    const width = Math.min(Math.max(0, rawWidth), availableWidth);
    const nextWidth = rowWidth === 0 ? width : rowWidth + gap + width;
    if (rowWidth > 0 && nextWidth > availableWidth) {
      rows += 1;
      rowWidth = width;
    } else {
      rowWidth = nextWidth;
    }
    if (rows > 2) return false;
  }
  return true;
}

/** Return the largest ordered set of tags that leaves room for an exact overflow count. */
export function visibleTagNamesForTwoRows(
  tagNames: readonly string[],
  tagWidths: ReadonlyMap<string, number>,
  availableWidth: number,
  gap: number,
  activeTag: string | null,
  overflowWidth: (hiddenCount: number) => number,
): string[] {
  if (tagNames.length === 0 || availableWidth <= 0) return [...tagNames];

  const pinned = activeTag && tagNames.includes(activeTag) ? [activeTag] : [];
  const pinnedSet = new Set(pinned);
  const candidates = tagNames.filter((tag) => !pinnedSet.has(tag));
  const ordered = [...pinned, ...candidates];
  const widthOf = (tag: string) => tagWidths.get(tag) ?? 0;

  if (fitsInTwoRows(ordered.map(widthOf), availableWidth, gap)) return ordered;

  for (let candidateCount = candidates.length; candidateCount >= 0; candidateCount -= 1) {
    const visible = [...pinned, ...candidates.slice(0, candidateCount)];
    const hiddenCount = tagNames.length - visible.length;
    if (hiddenCount === 0) continue;
    const widths = [...visible.map(widthOf), overflowWidth(hiddenCount)];
    if (fitsInTwoRows(widths, availableWidth, gap)) return visible;
  }

  return pinned;
}

/** Weighted tag cloud with optional two-row desktop layout and «Quitar etiqueta». */
@Component({
  selector: 'app-tag-cloud',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'onDocumentClick($event)' },
  template: `
    <div class="mw-cloud">
      <ul class="mw-cloud__list" [class.mw-cloud__list--compact]="compact()" aria-label="Nube de etiquetas">
        @for (tag of displayedTags(); track tag.tag) {
          <li>
            <button
              type="button"
              class="mw-cloud__tag"
              [class.mw-cloud__tag--on]="active() === tag.tag"
              [class.mw-cloud__tag--strong]="tag.weight >= 0.5"
              [style.font-size]="tag.fontSize"
              [attr.title]="tag.tag"
              [attr.aria-pressed]="active() === tag.tag"
              [attr.aria-label]="'Filtrar por etiqueta ' + tag.tag + ' (' + tag.count + (tag.count === 1 ? ' artículo)' : ' artículos)')"
              (click)="selected.emit(active() === tag.tag ? null : tag.tag)"
            >
              <span>#{{ tag.tag }}</span>
              <span class="mw-cloud__count" aria-hidden="true">{{ tag.count }}</span>
            </button>
          </li>
        }
        @if (compact() && hiddenTags().length) {
          <li>
            <button
              #moreTrigger
              type="button"
              class="mw-cloud__more"
              [attr.aria-label]="'Mostrar ' + hiddenTags().length + ' etiquetas restantes'"
              [attr.aria-expanded]="popupOpen()"
              aria-haspopup="dialog"
              (click)="openPopup()"
            >+{{ hiddenTags().length }}</button>
          </li>
        }
      </ul>
      @if (popupOpen()) {
        <section
          #popup
          class="mw-cloud__popup"
          role="dialog"
          aria-label="Etiquetas restantes"
          (keydown.escape)="closePopup($event)"
          (focusout)="onPopupFocusOut($event)"
        >
          <header class="mw-cloud__popup-header">
            <span>Etiquetas restantes</span>
            <button type="button" class="mw-cloud__popup-close" aria-label="Cerrar etiquetas restantes" (click)="closePopup()">Cerrar</button>
          </header>
          <ul class="mw-cloud__popup-list">
            @for (tag of hiddenTags(); track tag.tag) {
              <li>
                <button
                  type="button"
                  class="mw-cloud__tag mw-cloud__popup-tag"
                  [class.mw-cloud__tag--on]="active() === tag.tag"
                  [class.mw-cloud__tag--strong]="tag.weight >= 0.5"
                  [style.font-size]="tag.fontSize"
                  [attr.title]="tag.tag"
                  [attr.aria-pressed]="active() === tag.tag"
                  [attr.aria-label]="'Filtrar por etiqueta ' + tag.tag + ' (' + tag.count + (tag.count === 1 ? ' artículo)' : ' artículos)')"
                  (click)="selectTag(tag.tag)"
                >
                  <span>#{{ tag.tag }}</span>
                  <span class="mw-cloud__count" aria-hidden="true">{{ tag.count }}</span>
                </button>
              </li>
            }
          </ul>
        </section>
      }
      @if (active()) {
        <button type="button" class="mw-cloud__clear" (click)="selected.emit(null)">Quitar etiqueta</button>
      }
      <div #measurement class="mw-cloud__measure" aria-hidden="true">
        @for (tag of weighted(); track tag.tag) {
          <button
            type="button"
            class="mw-cloud__tag"
            [class.mw-cloud__tag--on]="active() === tag.tag"
            [class.mw-cloud__tag--strong]="tag.weight >= 0.5"
            [style.font-size]="tag.fontSize"
            [attr.data-tag]="tag.tag"
          >
            <span>#{{ tag.tag }}</span>
            <span class="mw-cloud__count">{{ tag.count }}</span>
          </button>
        }
        <button #measureMore type="button" class="mw-cloud__more">+{{ weighted().length }}</button>
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .mw-cloud { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); min-width: 0; }
      .mw-cloud__list { display: flex; flex: 1 1 100%; flex-wrap: wrap; align-items: center; gap: var(--mw-space-2); width: 100%; min-width: 0; margin: 0; padding: 0; list-style: none; }
      .mw-cloud__list li { display: flex; min-width: 0; max-width: 100%; }
      .mw-cloud__tag {
        box-sizing: border-box; display: inline-flex; align-items: baseline; gap: var(--mw-space-1); min-width: 0; max-width: 100%; min-height: 32px; padding: 0 var(--mw-space-3);
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface);
        color: var(--mw-color-ink-2); font-family: var(--mw-font-family); font-weight: var(--mw-font-weight-regular); line-height: 30px;
        cursor: pointer; white-space: nowrap;
      }
      .mw-cloud__tag > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mw-cloud__tag--strong { font-weight: var(--mw-font-weight-semibold); color: var(--mw-color-ink); }
      .mw-cloud__tag:hover { background: var(--mw-color-surface-hover); }
      .mw-cloud__tag--on { border-color: var(--mw-color-accent); background: var(--mw-color-accent); color: var(--mw-color-on-accent); }
      .mw-cloud__tag--on:hover { background: var(--mw-color-accent-strong); }
      .mw-cloud__count { flex: none; font-size: var(--mw-font-size-xs); opacity: 0.75; }
      .mw-cloud__more {
        box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; min-width: 40px; max-width: 100%; min-height: 32px; padding: 0 var(--mw-space-3);
        border: 1px dashed var(--mw-color-border-strong); border-radius: var(--mw-radius-pill); background: var(--mw-color-surface);
        color: var(--mw-color-accent-strong); font: var(--mw-font-weight-semibold) var(--mw-font-size-sm) / 1 var(--mw-font-family); white-space: nowrap;
      }
      .mw-cloud__clear {
        min-height: 32px; padding: 0 var(--mw-space-3); border: 0; border-radius: var(--mw-radius-pill); background: transparent;
        color: var(--mw-color-accent-strong); font: var(--mw-font-weight-semibold) var(--mw-font-size-sm) / 1 var(--mw-font-family); cursor: pointer;
      }
      .mw-cloud__clear:hover { background: var(--mw-color-accent-tint); }
      .mw-cloud button:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .mw-cloud__popup {
        position: absolute; z-index: 20; top: calc(100% + var(--mw-space-2)); right: 0; box-sizing: border-box;
        display: flex; flex-direction: column; gap: var(--mw-space-2); width: min(360px, calc(100vw - 32px)); max-height: 280px; overflow: auto;
        padding: var(--mw-space-3); border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface);
        box-shadow: var(--mw-shadow-lg);
      }
      .mw-cloud__popup-header { position: sticky; top: calc(-1 * var(--mw-space-3)); z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: var(--mw-space-2); padding: var(--mw-space-2) 0; background: var(--mw-color-surface); color: var(--mw-color-ink); font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-semibold); }
      .mw-cloud__popup-close { min-height: 32px; padding: 0 var(--mw-space-2); border: 0; border-radius: var(--mw-radius-sm); background: transparent; color: var(--mw-color-accent-strong); font: inherit; cursor: pointer; }
      .mw-cloud__popup-list { display: flex; flex-direction: column; gap: var(--mw-space-2); min-width: 0; margin: 0; padding: 0; list-style: none; }
      .mw-cloud__popup-list li { display: flex; min-width: 0; }
      .mw-cloud__popup-tag { width: 100%; justify-content: space-between; text-align: left; }
      .mw-cloud__popup button:focus-visible { outline: 2px solid var(--mw-color-focus); outline-offset: 2px; }
      .mw-cloud__measure { position: fixed; z-index: -1; top: 0; left: -100000px; display: flex; width: max-content; visibility: hidden; pointer-events: none; }
      .mw-cloud__measure .mw-cloud__tag, .mw-cloud__measure .mw-cloud__more { flex: none; }
      @media (pointer: coarse) { .mw-cloud__tag, .mw-cloud__clear { min-height: var(--mw-touch-target); line-height: calc(var(--mw-touch-target) - 2px); } }
    `,
  ],
})
export class TagCloudComponent {
  readonly tags = input<readonly TagCloudEntry[]>([]);
  readonly active = input<string | null>(null);
  readonly compact = input(false);
  readonly selected = output<string | null>();
  readonly weighted = computed(() => weighTags(this.tags()));
  readonly popupOpen = signal(false);
  readonly orderedTags = computed(() => {
    const tags = this.weighted();
    const activeTag = this.active();
    if (!activeTag || !tags.some((tag) => tag.tag === activeTag)) return tags;
    return [tags.find((tag) => tag.tag === activeTag)!, ...tags.filter((tag) => tag.tag !== activeTag)];
  });
  readonly displayedTags = computed(() => {
    if (!this.compact()) return this.weighted();
    const visibleNames = this.visibleTagNames();
    if (visibleNames === null) return this.orderedTags();
    const visible = new Set(visibleNames);
    return this.orderedTags().filter((tag) => visible.has(tag.tag));
  });
  readonly hiddenTags = computed(() => {
    const visible = new Set(this.displayedTags().map((tag) => tag.tag));
    return this.weighted().filter((tag) => !visible.has(tag.tag));
  });

  private readonly visibleTagNames = signal<readonly string[] | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly measurement = viewChild<ElementRef<HTMLElement>>('measurement');
  private readonly measureMore = viewChild<ElementRef<HTMLButtonElement>>('measureMore');
  private readonly moreTrigger = viewChild<ElementRef<HTMLButtonElement>>('moreTrigger');
  private readonly popup = viewChild<ElementRef<HTMLElement>>('popup');
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    effect(() => {
      this.weighted();
      this.active();
      this.compact();
      this.visibleTagNames.set(null);
      afterNextRender(() => this.recalculateLayout(), { injector: this.injector });
    });

    afterNextRender(() => {
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.recalculateLayout());
        this.resizeObserver.observe(this.host.nativeElement);
      }
      this.recalculateLayout();
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        void document.fonts.ready.then(() => this.recalculateLayout());
      }
    }, { injector: this.injector });

    this.destroyRef.onDestroy(() => this.resizeObserver?.disconnect());
  }

  /** Re-measure after a resize or font load; public so layout behavior can be unit tested. */
  recalculateLayout(): void {
    if (!this.compact()) return;
    const list = this.host.nativeElement.querySelector('.mw-cloud__list') as HTMLElement | null;
    const measurement = this.measurement()?.nativeElement;
    const measureMore = this.measureMore()?.nativeElement;
    const availableWidth = list?.getBoundingClientRect().width ?? 0;
    if (!list || !measurement || !measureMore || availableWidth <= 0) return;

    const widths = new Map<string, number>();
    for (const button of Array.from(measurement.querySelectorAll<HTMLButtonElement>('.mw-cloud__tag[data-tag]'))) {
      const tag = button.dataset['tag'];
      if (tag !== undefined) widths.set(tag, button.getBoundingClientRect().width);
    }
    const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
    const allTags = this.weighted();
    const total = allTags.length;
    const visibleNames = visibleTagNamesForTwoRows(
      allTags.map((tag) => tag.tag),
      widths,
      availableWidth,
      gap,
      this.active(),
      (hiddenCount) => {
        measureMore.textContent = `+${hiddenCount}`;
        return measureMore.getBoundingClientRect().width;
      },
    );
    measureMore.textContent = `+${total}`;
    this.visibleTagNames.set(visibleNames);
    if (visibleNames.length >= total) this.popupOpen.set(false);
  }

  openPopup(): void {
    if (!this.hiddenTags().length) return;
    this.popupOpen.set(true);
    afterNextRender(() => this.popup()?.nativeElement.querySelector<HTMLButtonElement>('.mw-cloud__popup-tag')?.focus(), { injector: this.injector });
  }

  closePopup(event?: Event): void {
    event?.stopPropagation();
    if (!this.popupOpen()) return;
    this.popupOpen.set(false);
    afterNextRender(() => this.moreTrigger()?.nativeElement.focus(), { injector: this.injector });
  }

  selectTag(tag: string): void {
    this.selected.emit(this.active() === tag ? null : tag);
    this.closePopup();
  }

  onPopupFocusOut(event: FocusEvent): void {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && this.popup()?.nativeElement.contains(nextTarget)) return;
    queueMicrotask(() => {
      const popup = this.popup()?.nativeElement;
      if (this.popupOpen() && popup && !popup.contains(document.activeElement)) this.closePopup();
    });
  }

  onDocumentClick(event: MouseEvent): void {
    if (!this.popupOpen()) return;
    const target = event.target;
    if (
      target instanceof Node &&
      (this.popup()?.nativeElement.contains(target) || this.moreTrigger()?.nativeElement.contains(target))
    ) return;
    this.closePopup();
  }
}
