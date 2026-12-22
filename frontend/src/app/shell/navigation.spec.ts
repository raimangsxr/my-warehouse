import { describe, expect, it } from 'vitest';

import { NAV_ENTRIES, TAB_ENTRIES, initialsOf, moreSectionsFor, navSectionsFor } from './navigation';

describe('navigation config', () => {
  it('filters administrative entries by role', () => {
    expect(navSectionsFor(true).map((section) => section.label)).toEqual(['Inventario', 'Historial', 'Administración']);
    expect(navSectionsFor(false).map((section) => section.label)).toEqual(['Inventario', 'Historial']);
  });

  it('puts every non-tab entry in Más', () => {
    const more = moreSectionsFor(true).flatMap((section) => section.entries.map((entry) => entry.id));
    expect(more).toEqual(['activity', 'trash', 'members', 'conflicts', 'reports', 'settings']);
    expect(moreSectionsFor(false).flatMap((section) => section.entries.map((entry) => entry.id))).toEqual(['activity', 'trash']);
    expect([...TAB_ENTRIES, ...NAV_ENTRIES.filter((entry) => !entry.tab)]).toHaveLength(NAV_ENTRIES.length);
  });

  it('derives initials', () => {
    expect(initialsOf('Casa familiar')).toBe('CF');
    expect(initialsOf('ana@example.com')).toBe('A');
    expect(initialsOf('')).toBe('?');
  });
});
