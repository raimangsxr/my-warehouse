import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwSectionCardComponent } from './section-card.component';

@Component({
  standalone: true,
  imports: [MwSectionCardComponent],
  template: `
    <mw-section-card title="Email SMTP" subtitle="Invitaciones">
      <button mwSectionActions type="button">Probar</button>
      <p>Contenido</p>
    </mw-section-card>
    <mw-section-card title="Otra" />
  `,
})
class HostComponent {}

describe('MwSectionCardComponent', () => {
  it('labels the region with its heading and projects actions and body', () => {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    const [first, second] = Array.from(fixture.nativeElement.querySelectorAll('section')) as HTMLElement[];
    const heading = first.querySelector('h2')!;
    expect(heading.textContent).toBe('Email SMTP');
    expect(first.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(first.querySelector('.mw-card__actions button')?.textContent).toBe('Probar');
    expect(first.querySelector('.mw-card__body')?.textContent).toContain('Contenido');
    expect(second.querySelector('h2')!.id).not.toBe(heading.id);
    expect(second.querySelector('.mw-card__subtitle')).toBeNull();
  });
});
