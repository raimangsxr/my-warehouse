import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MwStatusBadgeComponent, MwTone } from './status-badge.component';
import { medicationExpiryStatus, medicationExpiryText, parseNextExpiry } from './medication-expiry';

@Component({
  selector: 'mw-medication-expiry-badge',
  standalone: true,
  imports: [MwStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (expiry(); as value) {
      <mw-status-badge [tone]="tone()">{{ label() }}</mw-status-badge>
    }
  `,
  styles: [':host { display: inline-flex; min-width: 0; max-width: 100%; } :host mw-status-badge { max-width: 100%; }'],
})
export class MwMedicationExpiryBadgeComponent {
  readonly nextExpiry = input<string | null>(null);
  readonly expiry = computed(() => parseNextExpiry(this.nextExpiry()));
  readonly label = computed(() => {
    const value = this.expiry();
    return value ? medicationExpiryText(value.month, value.year) : '';
  });
  readonly tone = computed<MwTone>(() => {
    const value = this.expiry();
    if (!value) return 'neutral';
    const status = medicationExpiryStatus(value.month, value.year);
    return status === 'expired' ? 'danger' : status === 'ok' ? 'neutral' : 'warning';
  });
}
