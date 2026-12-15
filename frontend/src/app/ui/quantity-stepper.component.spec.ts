import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwQuantityStepperComponent } from './quantity-stepper.component';

@Component({
  standalone: true,
  imports: [MwQuantityStepperComponent],
  template: `<mw-quantity-stepper [value]="value()" itemName="Taladro" [min]="0" [max]="3" (changed)="value.set(value() + $event)" />`,
})
class HostComponent {
  readonly value = signal(1);
}

describe('MwQuantityStepperComponent', () => {
  function render() {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    const [minus, plus] = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    return { fixture, minus, plus, value: () => (fixture.nativeElement.querySelector('output') as HTMLElement).textContent?.trim() };
  }

  it('names both buttons after the item', () => {
    const { minus, plus } = render();
    expect(minus.getAttribute('aria-label')).toBe('Restar una unidad de Taladro');
    expect(plus.getAttribute('aria-label')).toBe('Sumar una unidad a Taladro');
  });

  it('emits deltas and disables each button at its bound', () => {
    const { fixture, minus, plus, value } = render();
    minus.click();
    fixture.detectChanges();
    expect(value()).toBe('0');
    expect(minus.disabled).toBe(true);
    plus.click();
    plus.click();
    plus.click();
    fixture.detectChanges();
    expect(value()).toBe('3');
    expect(plus.disabled).toBe(true);
    expect(minus.disabled).toBe(false);
  });
});
