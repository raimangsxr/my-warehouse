import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwChipInputComponent } from './chip-input.component';

@Component({
  standalone: true,
  imports: [MwChipInputComponent, ReactiveFormsModule],
  template: `<mw-chip-input label="Etiquetas" prefix="#" [formControl]="control" />`,
})
class HostComponent {
  readonly control = new FormControl<string[]>(['cocina'], { nonNullable: true });
}

describe('MwChipInputComponent', () => {
  function render() {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('input') as HTMLInputElement;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const key = (name: string) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
      fixture.detectChanges();
    };
    const chips = () => Array.from(el.querySelectorAll('.mw-chips__chip span')).map((node) => node.textContent?.trim());
    return { fixture, el, input, type, key, chips };
  }

  it('labels the text field and shows the value as prefixed chips', () => {
    const { el, input, chips } = render();
    const label = el.querySelector('label') as HTMLLabelElement;
    expect(label.textContent?.trim()).toBe('Etiquetas');
    expect(label.htmlFor).toBe(input.id);
    expect(chips()).toEqual(['#cocina']);
    expect(el.querySelector('button[aria-label="Quitar cocina"]')).not.toBeNull();
  });

  it('adds entries with Enter, a comma or leaving the field, and skips duplicates ignoring case', () => {
    const { fixture, input, type, key, chips } = render();
    type('camping');
    key('Enter');
    type('Cocina, viaje,');
    expect(input.value).toBe('');
    type('playa');
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(chips()).toEqual(['#cocina', '#camping', '#viaje', '#playa']);
    expect(fixture.componentInstance.control.value).toEqual(['cocina', 'camping', 'viaje', 'playa']);
    expect(fixture.componentInstance.control.touched).toBe(true);
  });

  it('removes a chip with its button and the last one with Backspace on an empty field', () => {
    const { fixture, el, type, key, chips } = render();
    type('camping');
    key('Enter');
    (el.querySelector('button[aria-label="Quitar cocina"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(chips()).toEqual(['#camping']);
    key('Backspace');
    expect(chips()).toEqual([]);
    expect(fixture.componentInstance.control.value).toEqual([]);
  });

  it('follows the form control: writes, resets and disables', () => {
    const { fixture, el, input, chips } = render();
    fixture.componentInstance.control.setValue(['a', 'b']);
    fixture.detectChanges();
    expect(chips()).toEqual(['#a', '#b']);
    fixture.componentInstance.control.disable();
    fixture.detectChanges();
    expect(input.disabled).toBe(true);
    expect((el.querySelector('button[aria-label="Quitar a"]') as HTMLButtonElement).disabled).toBe(true);
  });
});
