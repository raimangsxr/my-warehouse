import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwStatusBadgeComponent, MwTone } from './status-badge.component';

@Component({
  standalone: true,
  imports: [MwStatusBadgeComponent],
  template: `<mw-status-badge [tone]="tone()" [srTone]="sr()">Procesado</mw-status-badge>`,
})
class HostComponent {
  readonly tone = signal<MwTone>('success');
  readonly sr = signal('');
}

describe('MwStatusBadgeComponent', () => {
  it('renders the label with the tone styling', () => {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    const badge = fixture.nativeElement.querySelector('.mw-badge') as HTMLElement;
    expect(badge.textContent?.trim()).toBe('Procesado');
    expect(badge.classList).toContain('mw-badge--success');
    fixture.componentInstance.tone.set('danger');
    fixture.detectChanges();
    expect(badge.classList).toContain('mw-badge--danger');
  });

  it('announces an optional tone qualifier to screen readers', () => {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.componentInstance.sr.set('error');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.mw-sr-only')?.textContent).toBe('(error)');
  });
});
