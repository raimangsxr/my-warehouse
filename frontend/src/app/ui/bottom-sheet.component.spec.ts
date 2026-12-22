import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwBottomSheetComponent } from './bottom-sheet.component';

@Component({
  standalone: true,
  imports: [MwBottomSheetComponent],
  template: `
    <div (keydown.escape)="onOuterEscape()">
      <mw-bottom-sheet [open]="open()" label="Cambiar de almacén" (closed)="open.set(false)">
        <button type="button">Casa</button>
      </mw-bottom-sheet>
    </div>
  `,
})
class HostComponent {
  readonly open = signal(false);
  outerEscapeCount = 0;
  onOuterEscape(): void { this.outerEscapeCount += 1; }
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

  it('prevents Escape from bubbling to an enclosing sheet', () => {
    const fixture = render();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    dialog.dispatchEvent(event);
    fixture.detectChanges();
    expect(fixture.componentInstance.outerEscapeCount).toBe(0);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('closes when the grip is dragged down past the threshold, and not before', () => {
    const fixture = render();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const drag = (to: number) => {
      const handle = fixture.nativeElement.querySelector('.mw-sheet__grip-hit-area') as HTMLElement;
      for (const [type, y] of [['pointerdown', 0], ['pointermove', to], ['pointerup', to]] as const) {
        const event = new MouseEvent(type, { bubbles: true, clientX: 0, clientY: y });
        Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'touch' } });
        handle.dispatchEvent(event);
      }
      fixture.detectChanges();
    };
    drag(60);
    expect(fixture.componentInstance.open()).toBe(true);
    drag(120);
    expect(fixture.componentInstance.open()).toBe(false);
  });
});
