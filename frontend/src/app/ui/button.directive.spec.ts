import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwButtonDirective, MwButtonVariant } from './button.directive';

@Component({
  standalone: true,
  imports: [MwButtonDirective],
  template: `<button type="button" [mwButton]="variant()" [loading]="loading()" [disabled]="disabled()">Guardar</button>`,
})
class HostComponent {
  readonly variant = signal<MwButtonVariant>('primary');
  readonly loading = signal(false);
  readonly disabled = signal(false);
}

describe('MwButtonDirective', () => {
  function render() {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, button: fixture.nativeElement.querySelector('button') as HTMLButtonElement };
  }

  it('applies the variant class and keeps the visible text as accessible name', () => {
    const { fixture, button } = render();
    expect(button.classList).toContain('mw-btn');
    expect(button.classList).toContain('mw-btn--primary');
    expect(button.textContent?.trim()).toBe('Guardar');
    fixture.componentInstance.variant.set('danger');
    fixture.detectChanges();
    expect(button.classList).toContain('mw-btn--danger');
    expect(button.classList).not.toContain('mw-btn--primary');
  });

  it('is busy and disabled while loading', () => {
    const { fixture, button } = render();
    expect(button.disabled).toBe(false);
    fixture.componentInstance.loading.set(true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('can be disabled without being busy', () => {
    const { fixture, button } = render();
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute('aria-busy')).toBe(false);
  });
});
