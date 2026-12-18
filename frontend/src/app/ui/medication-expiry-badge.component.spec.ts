import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { MwMedicationExpiryBadgeComponent } from './medication-expiry-badge.component';

function monthOffset(offset: number): string {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

describe('MwMedicationExpiryBadgeComponent', () => {
  it('communicates all four states with text and tone', () => {
    const fixture = TestBed.createComponent(MwMedicationExpiryBadgeComponent);
    const check = (offset: number, label: string, tone: string) => {
      fixture.componentRef.setInput('nextExpiry', monthOffset(offset));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(label);
      expect(fixture.nativeElement.querySelector('mw-status-badge')?.getAttribute('data-tone')).toBe(tone);
    };
    check(-1, 'Caducado', 'danger');
    check(0, 'Caduca este mes', 'warning');
    check(1, 'Caduca el mes que viene', 'warning');
    check(2, 'Caduca ', 'neutral');
    fixture.componentRef.setInput('nextExpiry', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mw-status-badge')).toBeNull();
  });
});
