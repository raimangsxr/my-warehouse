import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MwSkeletonComponent } from './skeleton.component';

@Component({
  standalone: true,
  imports: [MwSkeletonComponent],
  template: `<mw-skeleton [lines]="3" width="200px" label="Cargando almacén" /><mw-skeleton />`,
})
class HostComponent {}

describe('MwSkeletonComponent', () => {
  it('announces a single loading status and hides the bars', () => {
    const fixture = TestBed.configureTestingModule({ imports: [HostComponent] }).createComponent(HostComponent);
    fixture.detectChanges();
    const [multi, single] = Array.from(fixture.nativeElement.querySelectorAll('[role="status"]')) as HTMLElement[];
    expect(multi.getAttribute('aria-label')).toBe('Cargando almacén');
    const bars = Array.from(multi.querySelectorAll('.mw-skeleton__bar')) as HTMLElement[];
    expect(bars).toHaveLength(3);
    expect(bars.every((bar) => bar.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(bars[0].style.width).toBe('200px');
    expect(bars[2].style.width).toBe('60%');
    expect(single.getAttribute('aria-label')).toBe('Cargando…');
    expect(single.querySelectorAll('.mw-skeleton__bar')).toHaveLength(1);
  });
});
