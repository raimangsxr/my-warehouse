import { MedicationBox } from '../services/medication-box.service';

export type MedicationExpiryStatus = 'expired' | 'this-month' | 'next-month' | 'ok';
export interface ExpiryMonthYear { month: number; year: number }

export function medicationExpiryStatus(month: number, year: number, today = new Date()): MedicationExpiryStatus {
  const difference = (year - today.getFullYear()) * 12 + month - (today.getMonth() + 1);
  if (difference < 0) return 'expired';
  if (difference === 0) return 'this-month';
  if (difference === 1) return 'next-month';
  return 'ok';
}

export function parseNextExpiry(value: string | null | undefined): ExpiryMonthYear | null {
  if (!value) return null;
  const match = /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(value);
  return match ? { month: Number(match[1]), year: Number(match[2]) } : null;
}

export function formatExpiry(month: number, year: number): string {
  return `${String(month).padStart(2, '0')}/${year}`;
}

export function medicationExpiryText(month: number, year: number, today = new Date()): string {
  const expiry = formatExpiry(month, year);
  switch (medicationExpiryStatus(month, year, today)) {
    case 'expired': return `Caducado · ${expiry}`;
    case 'this-month': return `Caduca este mes · ${expiry}`;
    case 'next-month': return `Caduca el mes que viene · ${expiry}`;
    case 'ok': return `Caduca ${expiry}`;
  }
}

export function compareMedicationBoxes(a: MedicationBox, b: MedicationBox): number {
  return a.expiry_year - b.expiry_year || a.expiry_month - b.expiry_month ||
    a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
}
