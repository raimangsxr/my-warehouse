import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwBottomSheetComponent } from './bottom-sheet.component';

@Component({
  standalone: true,
  imports: [MwBottomSheetComponent],
  template: `
    <mw-bottom-sheet [open]="open()" label="Cambiar de almacén" (closed)="open.set(false)">
      <button type="button">Casa</button>
    </mw-bottom-sheet>
  `,
})
class HostComponent {
  readonly open = signal(false);
}

describe('MwBottomSheetComponent', () => {
  function render() {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('renders nothing while closed and a labelled modal dialog when open', () => {
    const fixture = render();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Cambiar de almacén');
    expect(dialog.querySelector('button[aria-label="Cerrar"]')).not.toBeNull();
  });

  it('closes with Escape, the close button and the backdrop', () => {
    const fixture = render();
    for (const close of [
      (root: HTMLElement) => root.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
      (root: HTMLElement) => (root.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click(),
      (root: HTMLElement) => (root.querySelector('.mw-sheet__backdrop') as HTMLElement).click(),
    ]) {
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      close(fixture.nativeElement);
      fixture.detectChanges();
      expect(fixture.componentInstance.open()).toBe(false);
    }
  });
});
