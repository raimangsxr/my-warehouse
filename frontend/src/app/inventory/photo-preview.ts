import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { NgStyle } from '@angular/common';

import { Item } from '../services/item.service';
import { ItemDetailPreviewComponent } from './item-detail-preview.component';

function mediaQueryMatches(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/** Touch screens and anything up to 1024 px show the preview as a modal instead of a hover panel. */
function prefersModalPreview(): boolean {
  return mediaQueryMatches('(hover: none), (pointer: coarse)') || mediaQueryMatches('(max-width: 1024px)');
}

/**
 * State of the photo quick view: a hover panel next to the photo on desktop (pinned by a click,
 * Enter or Space), a modal on touch screens and tablets. The backdrop closes it; the host screen closes it on Escape.
 */
export class PhotoPreviewController {
  readonly item = signal<Item | null>(null);
  readonly pinned = signal(false);
  readonly modal = signal(false);
  readonly style = signal<Record<string, string>>({});
  private hoveringPanel = false;
  private leaveTimer: ReturnType<typeof setTimeout> | null = null;

  onPhotoEnter(item: Item, event: MouseEvent): void {
    if (!item.photo_url || this.pinned() || prefersModalPreview()) return;
    this.openAt(item, event.currentTarget as HTMLElement | null, false);
  }

  onPhotoLeave(): void {
    if (this.pinned()) return;
    if (this.leaveTimer) clearTimeout(this.leaveTimer);
    this.leaveTimer = setTimeout(() => {
      this.leaveTimer = null;
      if (!this.hoveringPanel && !this.pinned()) this.close(false);
    }, 70);
  }

  /** Click, Enter or Space on the photo: pins the preview, or closes it when it is already pinned. */
  onPhotoActivate(item: Item, event: MouseEvent): void {
    if (!item.photo_url) return;
    event.preventDefault();
    event.stopPropagation();
    if (this.pinned() && this.item()?.id === item.id) {
      this.close(true);
      return;
    }
    this.openAt(item, event.currentTarget as HTMLElement | null, true);
  }

  onPanelEnter(): void {
    this.hoveringPanel = true;
  }

  onPanelLeave(): void {
    this.hoveringPanel = false;
    if (!this.pinned()) this.close(false);
  }

  /** Keeps the shown item in step with list updates (stock, favourite). */
  refresh(items: readonly Item[]): void {
    const current = this.item();
    if (!current) return;
    const next = items.find((item) => item.id === current.id);
    if (next) this.item.set(next);
    else this.close(true);
  }

  close(force: boolean): void {
    if (!force && this.pinned()) return;
    this.item.set(null);
    this.pinned.set(false);
    this.modal.set(false);
    this.style.set({});
    this.hoveringPanel = false;
  }

  private openAt(item: Item, target: HTMLElement | null, pinned: boolean): void {
    if (!target) return;
    if (prefersModalPreview()) {
      this.item.set(item);
      this.pinned.set(true);
      this.modal.set(true);
      this.style.set({});
      return;
    }
    const rect = target.getBoundingClientRect();
    const margin = 10;
    const previewSize = 380;
    const width = Math.min(previewSize, window.innerWidth - margin * 2);
    const height = Math.min(previewSize + 120, window.innerHeight - margin * 2);
    const placeRight = rect.right + margin + width <= window.innerWidth - margin;
    let left = placeRight ? rect.right + margin : rect.left - width - margin;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    let top = rect.top + rect.height / 2 - height / 2;
    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
    this.item.set(item);
    this.pinned.set(pinned);
    this.modal.set(false);
    this.style.set({ width: `${width}px`, height: `${height}px`, left: `${left}px`, top: `${top}px` });
  }
}

/** Renders a `PhotoPreviewController`: the floating panel or modal plus its backdrop. */
@Component({
  selector: 'app-photo-preview',
  standalone: true,
  imports: [NgStyle, ItemDetailPreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (controller().item(); as item) {
      @if (controller().pinned()) {
        <div class="mw-preview__backdrop" (click)="controller().close(true)"></div>
      }
      <aside
        class="mw-preview"
        [class.mw-preview--modal]="controller().modal()"
        [ngStyle]="controller().style()"
        (mouseenter)="controller().onPanelEnter()"
        (mouseleave)="controller().onPanelLeave()"
        (click)="$event.stopPropagation()"
      >
        <app-item-detail-preview [item]="item" [isModal]="controller().modal()" (close)="controller().close(true)" />
      </aside>
    }
  `,
  styles: [
    `
      .mw-preview__backdrop { position: fixed; inset: 0; z-index: 30; background: var(--mw-color-scrim); }
      .mw-preview {
        position: fixed; z-index: 31; box-sizing: border-box; display: flex; padding: var(--mw-space-3); overflow: hidden;
        border: 1px solid var(--mw-color-border); border-radius: var(--mw-radius-lg); background: var(--mw-color-surface); box-shadow: var(--mw-shadow-lg);
      }
      .mw-preview--modal {
        left: 50%; top: 50%; transform: translate(-50%, -50%);
        width: min(420px, calc(100vw - 32px)); max-height: calc(100dvh - 48px);
      }
    `,
  ],
})
export class PhotoPreviewComponent {
  readonly controller = input.required<PhotoPreviewController>();
}
