import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { PrivateMediaDirective } from '../core/private-media.directive';
import { Item } from '../services/item.service';
import { ItemHighlightNoteComponent } from './item-highlight-note.component';

@Component({
  selector: 'app-item-detail-preview',
  standalone: true,
  imports: [CommonModule, PrivateMediaDirective, MatButtonModule, MatIconModule, ItemHighlightNoteComponent],
  template: `
    <section
      class="item-detail-preview"
      [attr.role]="isModal ? 'dialog' : null"
      [attr.aria-modal]="isModal ? 'true' : null"
      [attr.aria-label]="'Detalle de ' + item.name"
    >
      <div *ngIf="item.photo_url" class="item-detail-photo-wrap">
        <img
          class="item-detail-photo"
          [privateMedia]="item.photo_url"
          [alt]="'Foto de ' + item.name"
        />
        <mw-item-highlight-note *ngIf="item.highlight_note" [note]="item.highlight_note" variant="overlay" />
      </div>

      <div class="item-detail-content">
        <h2 class="item-detail-name">{{ item.name }}</h2>
        <mw-item-highlight-note *ngIf="item.highlight_note && !item.photo_url" [note]="item.highlight_note" />
        <p class="item-detail-description" *ngIf="item.description">{{ item.description }}</p>

        <p class="item-detail-field item-detail-stock">
          <mat-icon aria-hidden="true">inventory_2</mat-icon>
          <span><strong>Stock:</strong> {{ item.stock }}</span>
        </p>
        <p class="item-detail-field item-detail-path" *ngIf="item.box_path.length">
          <mat-icon aria-hidden="true">folder</mat-icon>
          <span><strong>Caja:</strong> {{ item.box_path.join(' > ') }}</span>
        </p>

        <section class="item-detail-section item-detail-tags" *ngIf="item.tags.length">
          <h3>Etiquetas</h3>
          <ul>
            <li *ngFor="let tag of item.tags">{{ tag }}</li>
          </ul>
        </section>
        <section class="item-detail-section item-detail-aliases" *ngIf="item.aliases.length">
          <h3>Alias</h3>
          <ul>
            <li *ngFor="let alias of item.aliases">{{ alias }}</li>
          </ul>
        </section>

        <p class="item-detail-field item-detail-favorite">
          <mat-icon aria-hidden="true">{{ item.is_favorite ? 'star' : 'star_border' }}</mat-icon>
          <span>{{ item.is_favorite ? 'Favorito' : 'No favorito' }}</span>
        </p>
      </div>

      <button
        *ngIf="isModal"
        mat-flat-button
        color="primary"
        type="button"
        class="item-detail-close"
        [attr.aria-label]="'Cerrar detalle de ' + item.name"
        (click)="close.emit()"
      >
        Cerrar
      </button>
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        flex: 1 1 0;
        min-height: 0;
      }

      .item-detail-preview {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 10px;
        height: 100%;
        max-height: 100%;
        min-height: 0;
      }

      .item-detail-photo-wrap {
        position: relative;
        min-width: 0;
        flex: 0 0 auto;
      }

      .item-detail-photo {
        display: block;
        width: 100%;
        max-height: min(220px, 35vh);
        border-radius: 10px;
        background: var(--mw-color-surface-muted);
        object-fit: contain;
        object-position: center center;
      }

      .item-detail-content {
        display: grid;
        flex: 1 1 0;
        align-content: start;
        gap: 9px;
        min-height: 0;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        color: var(--mw-color-ink);
      }

      .item-detail-name,
      .item-detail-description,
      .item-detail-field,
      .item-detail-section h3 {
        margin: 0;
      }

      .item-detail-name {
        font-size: 1.05rem;
        line-height: 1.25;
        overflow-wrap: anywhere;
      }

      .item-detail-description,
      .item-detail-field {
        font-size: 0.84rem;
        line-height: 1.4;
        overflow-wrap: anywhere;
      }

      .item-detail-field {
        display: flex;
        align-items: flex-start;
        gap: 7px;
      }

      .item-detail-field .mat-icon {
        width: 18px;
        height: 18px;
        flex: 0 0 18px;
        font-size: 18px;
        color: var(--mw-color-muted);
      }

      .item-detail-section h3 {
        margin-bottom: 5px;
        font-size: 0.72rem;
        font-weight: 700;
        color: var(--mw-color-muted);
        text-transform: uppercase;
      }

      .item-detail-section ul {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .item-detail-section li {
        max-width: 100%;
        padding: 3px 7px;
        border: 1px solid var(--mw-color-border);
        border-radius: 999px;
        background: var(--mw-color-surface-muted);
        font-size: 0.75rem;
        overflow-wrap: anywhere;
      }

      .item-detail-close {
        width: 100%;
        min-height: 46px;
        flex: 0 0 auto;
        border-radius: 10px;
      }
    `
  ]
})
export class ItemDetailPreviewComponent {
  @Input({ required: true }) item!: Item;
  @Input() isModal = false;
  @Output() close = new EventEmitter<void>();
}
