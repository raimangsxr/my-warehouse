import { Component, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwDirectQuantityComponent } from './direct-quantity.component';

@Component({
  standalone: true,
  imports: [MwDirectQuantityComponent],
  template: `<mw-direct-quantity [value]="value()" itemName="Taladro" label="Unidades" [min]="1" [max]="9999" (confirmed)="value.set($event)" />`,
})
class HostComponent {
  readonly value = signal(1);
}

describe('MwDirectQuantityComponent', () => {
  function render() {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance };
  }

  function inputOf(fixture: ReturnType<typeof render>['fixture']): HTMLInputElement {
    return fixture.nativeElement.querySelector('.mq__input') as HTMLInputElement;
  }

  function componentOf(fixture: ReturnType<typeof render>['fixture']): MwDirectQuantityComponent {
    return fixture.debugElement.query(By.directive(MwDirectQuantityComponent)).componentInstance as MwDirectQuantityComponent;
  }

  it('names the direct edit button and confirms an integer quantity', () => {
    const { fixture, host } = render();
    const trigger = fixture.nativeElement.querySelector('.mq__trigger') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-label')).toBe('Unidades: 1, editar');
    trigger.click();
    fixture.detectChanges();
    const input = inputOf(fixture);
    expect(input.type).toBe('number');
    expect(input.inputMode).toBe('numeric');
    input.value = '300';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(componentOf(fixture).draftValue()).toBe('300');
    componentOf(fixture).confirm();
    fixture.detectChanges();
    expect(host.value()).toBe(300);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });

  it('emits the value captured when editing began so callers can compare stock', () => {
    const { fixture } = render();
    const direct = componentOf(fixture);
    const confirmed = vi.fn();
    direct.confirmedWithExpected.subscribe(confirmed);
    (fixture.nativeElement.querySelector('.mq__trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    const input = inputOf(fixture);
    input.value = '300';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    direct.confirm();
    expect(confirmed).toHaveBeenCalledWith({ target: 300, expected: 1 });
  });

  it('keeps invalid values open and explains the accepted range', () => {
    const { fixture, host } = render();
    (fixture.nativeElement.querySelector('.mq__trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    const input = inputOf(fixture);
    input.value = '1.5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(componentOf(fixture).draftValue()).toBe('1.5');
    componentOf(fixture).confirm();
    fixture.detectChanges();
    expect(host.value()).toBe(1);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('entero entre 1 y 9999');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('cancels without emitting the edited value', () => {
    const { fixture, host } = render();
    (fixture.nativeElement.querySelector('.mq__trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    const input = inputOf(fixture);
    input.value = '300';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('button[type="button"]:not(.mq__trigger)') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.value()).toBe(1);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });
});
