import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MAX_RECENT_SCANS, clearRecentScans, readRecentScans, recordRecentScan } from './recent-scans';

describe('recent scans', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('keeps the last five boxes per warehouse, newest first and without repeats', () => {
    for (let index = 1; index <= 6; index += 1) {
      recordRecentScan('wh-1', { box_id: `b${index}`, name: `Caja ${index}`, short_code: `C${index}` }, new Date(2026, 0, index));
    }
    recordRecentScan('wh-1', { box_id: 'b4', name: 'Caja 4', short_code: 'C4' }, new Date(2026, 0, 9));

    const recent = readRecentScans('wh-1');
    expect(recent).toHaveLength(MAX_RECENT_SCANS);
    expect(recent.map((entry) => entry.box_id)).toEqual(['b4', 'b6', 'b5', 'b3', 'b2']);
    expect(recent[0].scanned_at).toBe(new Date(2026, 0, 9).toISOString());
    expect(JSON.parse(localStorage.getItem('mw_recent_scans:wh-1')!)).toHaveLength(5);
    expect(readRecentScans('wh-2')).toEqual([]);
  });

  it('treats unreadable data as no recent scans', () => {
    localStorage.setItem('mw_recent_scans:wh-1', '{not json');
    expect(readRecentScans('wh-1')).toEqual([]);
    localStorage.setItem('mw_recent_scans:wh-1', JSON.stringify([{ box_id: 1 }, { box_id: 'b', name: 'B', short_code: 'B', scanned_at: 'x' }]));
    expect(readRecentScans('wh-1').map((entry) => entry.box_id)).toEqual(['b']);
    expect(readRecentScans(null)).toEqual([]);
  });

  it('forgets every warehouse on clear and keeps other keys', () => {
    recordRecentScan('wh-1', { box_id: 'a', name: 'A', short_code: 'A' });
    recordRecentScan('wh-2', { box_id: 'b', name: 'B', short_code: 'B' });
    localStorage.setItem('mw_selected_warehouse_id', 'wh-1');
    clearRecentScans();
    expect(readRecentScans('wh-1')).toEqual([]);
    expect(readRecentScans('wh-2')).toEqual([]);
    expect(localStorage.getItem('mw_selected_warehouse_id')).toBe('wh-1');
  });
});
