import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MwExpiryInputComponent } from './expiry-input.component';

describe('MwExpiryInputComponent', () => {
  it('masks typing, paste and deletion and validates the year range', () => {
    const fixture = TestBed.createComponent(MwExpiryInputComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const change = vi.fn();
    component.registerOnChange(change);
    const type = (value: string, inputType = 'insertText') => {
      input.value = value;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
      fixture.detectChanges();
    };
    type('0'); expect(input.value).toBe('0');
    type('03'); expect(input.value).toBe('03/');
    type('032'); expect(input.value).toBe('03/2');
    type('0320'); expect(input.value).toBe('03/20');
    type('03202'); expect(input.value).toBe('03/202');
    type('032027'); expect(input.value).toBe('03/2027');
    expect(change).toHaveBeenLastCalledWith({ month: 3, year: 2027 });
    type('03'); type('03', 'deleteContentBackward'); expect(input.value).toBe('0');
    type('3/2027', 'insertFromPaste'); expect(input.value).toBe('03/2027');
    type('132027'); expect(component.error()).toContain('mes');
    type('032040'); expect(component.error()).toContain('rango');
  });  it('warns for a past month without blocking and rejects an out-of-range year', () => {
    const fixture = TestBed.createComponent(MwExpiryInputComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const year = new Date().getFullYear();
    input.value = `01${year}`;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    fixture.detectChanges();
    expect(component.error()).toBe('');
    expect(component.expired()).toBe(new Date().getMonth() > 0);
    input.value = `03${year + 11}`;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect(component.error()).toContain('rango');
  });

});
