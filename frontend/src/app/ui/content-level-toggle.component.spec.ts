import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MwContentLevelToggleComponent } from './content-level-toggle.component';

describe('MwContentLevelToggleComponent', () => {
  it('selects by click and arrows and announces the selected radio', () => {
    const fixture = TestBed.createComponent(MwContentLevelToggleComponent);
    fixture.detectChanges();
    const change = vi.fn();
    fixture.componentInstance.registerOnChange(change);
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    buttons[0].click(); fixture.detectChanges();
    expect(buttons[0].getAttribute('aria-checked')).toBe('true');
    buttons[0].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' })); fixture.detectChanges();
    expect(change).toHaveBeenLastCalledWith('poco');
    expect(buttons[1].getAttribute('aria-checked')).toBe('true');
    fixture.componentInstance.setDisabledState(true); fixture.detectChanges();
    buttons[0].click();
    expect(change).toHaveBeenCalledTimes(2);
  });  it('disables its options while busy', () => {
    const fixture = TestBed.createComponent(MwContentLevelToggleComponent);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[1].disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[role="radiogroup"]').getAttribute('aria-busy')).toBe('true');
  });

});
