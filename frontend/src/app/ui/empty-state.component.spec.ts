import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwEmptyStateComponent } from './empty-state.component';

@Component({
  standalone: true,
  imports: [MwEmptyStateComponent],
  template: `
    <mw-empty-state title="Sin resultados" description="Prueba con otro término." icon="search">
      <button type="button">Quitar filtros</button>
    </mw-empty-state>
    <mw-empty-state title="Vacío" />
  `,
})
class HostComponent {}

describe('MwEmptyStateComponent', () => {
  it('renders title, description and projected actions as a labelled status', () => {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    const [full, bare] = Array.from(fixture.nativeElement.querySelectorAll('section')) as HTMLElement[];
    expect(full.getAttribute('role')).toBe('status');
    expect(full.getAttribute('aria-label')).toBe('Sin resultados');
    expect(full.textContent).toContain('Prueba con otro término.');
    expect(full.querySelector('button')?.textContent).toBe('Quitar filtros');
    expect(bare.querySelector('.mw-empty__text')).toBeNull();
    expect(bare.querySelector('.mw-empty__icon')).toBeNull();
  });
});
