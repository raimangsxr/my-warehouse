import { describe, expect, it } from 'vitest';
import { MedicationBox } from '../services/medication-box.service';
import { compareMedicationBoxes, formatExpiry, medicationExpiryStatus, medicationExpiryText, parseNextExpiry } from './medication-expiry';

describe('medication expiry', () => {
  const today = new Date(2027, 11, 15);
  it('classifies by calendar month including the year boundary', () => {
    expect(medicationExpiryStatus(11, 2027, today)).toBe('expired');
    expect(medicationExpiryStatus(12, 2027, today)).toBe('this-month');
    expect(medicationExpiryStatus(1, 2028, today)).toBe('next-month');
    expect(medicationExpiryStatus(2, 2028, today)).toBe('ok');
    expect(medicationExpiryText(1, 2028, today)).toBe('Caduca el mes que viene · 01/2028');
  });
  it('parses nullable next expiry and formats months', () => {
    expect(parseNextExpiry(null)).toBeNull();
    expect(parseNextExpiry('13/2028')).toBeNull();
    expect(parseNextExpiry('03/2028')).toEqual({ month: 3, year: 2028 });
    expect(formatExpiry(3, 2028)).toBe('03/2028');
  });
  it('sorts equal dates stably by creation and id', () => {
    const box = (id: string, created_at: string, expiry_month = 3) => ({ id, created_at, expiry_month, expiry_year: 2028 }) as MedicationBox;
    expect([box('b', '2'), box('c', '1'), box('a', '1'), box('d', '0', 2)]
      .sort(compareMedicationBoxes).map((value) => value.id)).toEqual(['d', 'a', 'c', 'b']);
  });
});
