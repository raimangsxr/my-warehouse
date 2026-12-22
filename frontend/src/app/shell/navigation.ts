/** Single source of the authenticated navigation: the sidebar, the bottom tabs and «Más» render from it. */

export type NavSectionId = 'inventory' | 'history' | 'admin';
export type NavBadgeSource = 'batches' | 'trash';

export interface NavEntry {
  id: string;
  label: string;
  icon: string;
  route: string;
  section: NavSectionId;
  adminOnly?: boolean;
  badge?: NavBadgeSource;
  /** Shown as a tab in the mobile bottom bar. Other entries live in «Más». */
  tab?: boolean;
}

export interface NavSection {
  id: NavSectionId;
  label: string;
  entries: NavEntry[];
}

export const NAV_SECTION_LABELS: Record<NavSectionId, string> = {
  inventory: 'Inventario',
  history: 'Historial',
  admin: 'Administración',
};

export const NAV_ENTRIES: readonly NavEntry[] = [
  { id: 'home', label: 'Inicio', icon: 'home', route: '/app/home', section: 'inventory', tab: true },
  { id: 'boxes', label: 'Cajas', icon: 'inventory_2', route: '/app/boxes', section: 'inventory', tab: true },
  { id: 'batches', label: 'Lotes', icon: 'collections', route: '/app/batches', section: 'inventory', badge: 'batches', tab: true },
  { id: 'scan', label: 'Escanear', icon: 'qr_code_scanner', route: '/app/scan', section: 'inventory', tab: true },
  { id: 'activity', label: 'Actividad', icon: 'history', route: '/app/activity', section: 'history' },
  { id: 'trash', label: 'Papelera', icon: 'delete', route: '/app/trash', section: 'history', badge: 'trash' },
  { id: 'members', label: 'Miembros', icon: 'group', route: '/app/members', section: 'admin', adminOnly: true },
  { id: 'conflicts', label: 'Conflictos', icon: 'sync_problem', route: '/app/conflicts', section: 'admin', adminOnly: true },
  { id: 'reports', label: 'Informes', icon: 'summarize', route: '/app/reports', section: 'admin', adminOnly: true },
  { id: 'settings', label: 'Configuración', icon: 'settings', route: '/app/settings', section: 'admin', adminOnly: true },
];

/** Sections visible to a role, in display order, without empty sections. */
export function navSectionsFor(isAdministrator: boolean, entries: readonly NavEntry[] = NAV_ENTRIES): NavSection[] {
  return (Object.keys(NAV_SECTION_LABELS) as NavSectionId[])
    .map((id) => ({
      id,
      label: NAV_SECTION_LABELS[id],
      entries: entries.filter((entry) => entry.section === id && (!entry.adminOnly || isAdministrator)),
    }))
    .filter((section) => section.entries.length > 0);
}

/** Sections shown in «Más»: everything that is not a bottom tab. */
export function moreSectionsFor(isAdministrator: boolean): NavSection[] {
  return navSectionsFor(isAdministrator, NAV_ENTRIES.filter((entry) => !entry.tab));
}

export const TAB_ENTRIES: readonly NavEntry[] = NAV_ENTRIES.filter((entry) => entry.tab);

export const ROLE_LABELS = { administrator: 'Administrador', contributor: 'Contribuidor' } as const;

/** Up to two initials for an avatar: «Casa familiar» → «CF», «ana@example.com» → «A». */
export function initialsOf(text: string | null | undefined): string {
  const words = (text ?? '').split('@')[0].split(/[\s._-]+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]!.toUpperCase()).join('') || '?';
}

/** What «Añadir» offers: the shell toolbar menu on desktop and tablet, the Home sheet on phones. */
export interface AddAction {
  label: string;
  description: string;
  icon: string;
  route: string;
  queryParams?: Record<string, string>;
}

export const ADD_ACTIONS: readonly AddAction[] = [
  { label: 'Lote de fotos', description: 'Fotografía varios artículos y revísalos después', icon: 'collections', route: '/app/batches' },
  { label: 'Artículo a mano', description: 'Escribe los datos o rellénalos con una foto', icon: 'add_box', route: '/app/items/new' },
  { label: 'Caja nueva', description: 'Crea una caja o una subcaja', icon: 'inventory_2', route: '/app/items/new', queryParams: { type: 'box' } },
];
