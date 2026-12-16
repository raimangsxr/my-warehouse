/** A box identified on this device, kept for the «Escaneadas recientemente» list. */
export interface RecentScan {
  box_id: string;
  name: string;
  short_code: string;
  scanned_at: string;
}

const PREFIX = 'mw_recent_scans:';
export const MAX_RECENT_SCANS = 5;

function keyOf(warehouseId: string): string {
  return `${PREFIX}${warehouseId}`;
}

function isRecentScan(value: unknown): value is RecentScan {
  const entry = value as RecentScan | null;
  return !!entry && typeof entry.box_id === 'string' && typeof entry.name === 'string' && typeof entry.short_code === 'string' && typeof entry.scanned_at === 'string';
}

/** The recent scans of a warehouse on this device, newest first. Unreadable data counts as none. */
export function readRecentScans(warehouseId: string | null): RecentScan[] {
  if (!warehouseId) return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyOf(warehouseId)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isRecentScan).slice(0, MAX_RECENT_SCANS) : [];
  } catch {
    return [];
  }
}

/** Puts a box first in the warehouse's recent scans (once), keeping the last five. */
export function recordRecentScan(warehouseId: string, scan: Omit<RecentScan, 'scanned_at'>, now: Date = new Date()): RecentScan[] {
  const next = [
    { ...scan, scanned_at: now.toISOString() },
    ...readRecentScans(warehouseId).filter((entry) => entry.box_id !== scan.box_id),
  ].slice(0, MAX_RECENT_SCANS);
  try {
    localStorage.setItem(keyOf(warehouseId), JSON.stringify(next));
  } catch {
    // Storage full or blocked: the list is a convenience and can be lost.
  }
  return next;
}

/** Forgets the recent scans of every warehouse on this device (on logout). */
export function clearRecentScans(): void {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  keys.forEach((key) => localStorage.removeItem(key));
}
