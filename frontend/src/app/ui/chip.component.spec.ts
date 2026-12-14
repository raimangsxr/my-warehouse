import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwChipComponent } from './chip.component';

@Component({
  standalone: true,
  imports: [MwChipComponent],
  template: `<mw-chip [pressed]="on()" [count]="count()" (toggled)="on.set($event)">Favoritos</mw-chip>`,
})
class HostComponent {
  readonly on = signal(false);
  readonly count = signal<number | null>(3);
}

describe('MwChipComponent', () => {
  it('exposes its pressed state and toggles on click', () => {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.textContent).toContain('Favoritos');
    expect(button.textContent).toContain('3');
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.on()).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.classList).toContain('mw-chip--on');
  });

  it('hides the count when there is none', () => {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.componentInstance.count.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.mw-chip__count')).toBeNull();
  });
});
