import { formatDate } from '@angular/common';

import { APP_LOCALE } from '../core/locale';
import { ActivityEvent, ActivityEventGroup } from '../services/warehouse.service';
import { ROLE_LABELS } from '../shell/navigation';

/** How an event reads: in the warehouse feed, or inside the detail of its own item («lo movió»). */
export type ActivityContext = 'feed' | 'item';

export interface ActivityDescription {
  sentence: string;
  icon: string;
  group: ActivityEventGroup | null;
  /** Router link to the affected element, when it has a screen. */
  link: string[] | null;
}

/** Filter chips in display order; the ids are the server's `event_group` values. */
export const ACTIVITY_GROUPS: ReadonlyArray<{ id: ActivityEventGroup; label: string }> = [
  { id: 'stock', label: 'Stock' },
  { id: 'create', label: 'Altas' },
  { id: 'move', label: 'Movimientos' },
  { id: 'edit', label: 'Ediciones' },
  { id: 'trash', label: 'Papelera' },
  { id: 'batch', label: 'Lotes' },
  { id: 'admin', label: 'Administración' },
];

const GROUP_OF: Record<string, ActivityEventGroup> = {
  'stock.adjusted': 'stock',
  'item.created': 'create',
  'box.created': 'create',
  'item.moved': 'move',
  'items.batch.move': 'move',
  'item.updated': 'edit',
  'items.batch.favorite': 'edit',
  'items.batch.unfavorite': 'edit',
  'llm.reprocess.item': 'edit',
  'item.deleted': 'trash',
  'item.restored': 'trash',
  'item.purged': 'trash',
  'box.deleted': 'trash',
  'box.restored': 'trash',
  'items.batch.delete': 'trash',
  'intake.batch.committed': 'batch',
  'warehouse.created': 'admin',
  'settings.smtp.updated': 'admin',
  'settings.llm.updated': 'admin',
  'member.role_changed': 'admin',
  'member.removed': 'admin',
  'invite.created': 'admin',
  'invite.accepted': 'admin',
};

const FIELD_LABELS: Record<string, string> = {
  name: 'el nombre',
  description: 'la descripción',
  photo_url: 'la foto',
  physical_location: 'la ubicación',
  tags: 'las etiquetas',
  aliases: 'los alias',
};

const FALLBACK_ENTITY: Record<string, string> = {
  item: 'un artículo',
  box: 'una caja',
  intake_batch: 'un lote',
  membership: 'un miembro',
  invite: 'una invitación',
  warehouse: 'el almacén',
};

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** «el nombre», «el nombre y la descripción», «el nombre, la foto y las etiquetas». */
export function joinSpanish(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

function units(amount: number): string {
  return `${amount} ${amount === 1 ? 'unidad' : 'unidades'}`;
}

function articles(amount: number | null): string {
  if (amount === null) return 'varios artículos';
  return `${amount} ${amount === 1 ? 'artículo' : 'artículos'}`;
}

/** Turns an activity event into a Spanish sentence, with an icon, its filter group and a link. */
export function describeActivity(event: ActivityEvent, context: ActivityContext = 'feed'): ActivityDescription {
  const who = text(event.actor_display_name) ?? 'Alguien';
  const meta = event.metadata ?? {};
  const name = text(event.entity_label) ?? text(meta['name']) ?? FALLBACK_ENTITY[event.entity_type ?? ''] ?? 'un elemento';
  const inItem = context === 'item';
  const group = GROUP_OF[event.event_type] ?? null;
  const itemLink = event.entity_id ? ['/app/items', event.entity_id, 'view'] : null;
  const boxLink = event.entity_id ? ['/app/boxes', event.entity_id] : null;
  const describe = (sentence: string, icon: string, link: string[] | null = null): ActivityDescription => ({ sentence, icon, group, link });

  switch (event.event_type) {
    case 'stock.adjusted': {
      const delta = count(meta['delta']) ?? 0;
      const after = count(meta['stock_after']);
      const verb = delta >= 0 ? 'sumó' : 'restó';
      const target = inItem ? '' : ` ${delta >= 0 ? 'a' : 'de'} ${name}`;
      const suffix = after === null ? '' : ` (ahora ${after})`;
      return describe(`${who} ${verb} ${units(Math.abs(delta))}${target}${suffix}`, delta >= 0 ? 'add_circle' : 'remove_circle', itemLink);
    }
    case 'item.created':
      return describe(inItem ? `${who} lo dio de alta` : `${who} dio de alta ${name}`, 'add_box', itemLink);
    case 'item.moved': {
      const from = text(meta['from_box_name']);
      const to = text(meta['to_box_name']);
      if (inItem) return describe(`${who} lo movió${from ? ` desde ${from}` : ''}${to ? ` a ${to}` : ''}`, 'drive_file_move', itemLink);
      return describe(`${who} movió ${name}${from ? ` de ${from}` : ''}${to ? ` a ${to}` : ''}`, 'drive_file_move', itemLink);
    }
    case 'item.updated': {
      const fields = Array.isArray(meta['fields']) ? (meta['fields'] as unknown[]).map((field) => FIELD_LABELS[String(field)]).filter(Boolean) : [];
      const what = fields.length ? joinSpanish(fields) : 'los datos';
      return describe(inItem ? `${who} editó ${what}` : `${who} editó ${what} de ${name}`, 'edit', itemLink);
    }
    case 'item.deleted':
      return describe(inItem ? `${who} lo envió a la papelera` : `${who} envió ${name} a la papelera`, 'delete', ['/app/trash']);
    case 'item.restored':
      return describe(inItem ? `${who} lo restauró de la papelera` : `${who} restauró ${name} de la papelera`, 'restore_from_trash', itemLink);
    case 'item.purged':
      return describe(inItem ? `${who} lo eliminó definitivamente` : `${who} eliminó ${name} definitivamente`, 'delete_forever', null);
    case 'llm.reprocess.item':
      return describe(inItem ? `${who} reprocesó sus etiquetas con IA` : `${who} reprocesó con IA las etiquetas de ${name}`, 'auto_awesome', itemLink);
    case 'items.batch.move': {
      const target = text(meta['target_box_name']);
      const link = text(meta['target_box_id']) ? ['/app/boxes', String(meta['target_box_id'])] : null;
      return describe(`${who} movió ${articles(count(meta['count']))}${target ? ` a ${target}` : ''}`, 'drive_file_move', link);
    }
    case 'items.batch.favorite':
      return describe(`${who} marcó ${articles(count(meta['count']))} como favoritos`, 'star');
    case 'items.batch.unfavorite':
      return describe(`${who} quitó ${articles(count(meta['count']))} de favoritos`, 'star_border');
    case 'items.batch.delete':
      return describe(`${who} envió ${articles(count(meta['count']))} a la papelera`, 'delete', ['/app/trash']);
    case 'box.created':
      return describe(`${who} creó la caja ${name}`, 'inventory_2', boxLink);
    case 'box.deleted': {
      const items = count(meta['recursive_items']);
      const extra = items ? ` con ${articles(items)}` : '';
      return describe(`${who} envió la caja ${name}${extra} a la papelera`, 'delete', ['/app/trash']);
    }
    case 'box.restored':
      return describe(`${who} restauró la caja ${name} de la papelera`, 'restore_from_trash', boxLink);
    case 'intake.batch.committed':
      return describe(
        `${who} guardó ${articles(count(meta['created']))} del lote ${name}`,
        'collections',
        event.entity_id ? ['/app/batches', event.entity_id] : null,
      );
    case 'warehouse.created':
      return describe(`${who} creó el almacén ${name}`, 'warehouse');
    case 'settings.smtp.updated':
      return describe(`${who} actualizó la configuración de correo`, 'mail', ['/app/settings']);
    case 'settings.llm.updated':
      return describe(`${who} actualizó la configuración de IA`, 'smart_toy', ['/app/settings']);
    case 'member.role_changed': {
      const role = ROLE_LABELS[String(meta['role']) as keyof typeof ROLE_LABELS];
      return describe(`${who} cambió el rol de ${name}${role ? ` a ${role}` : ''}`, 'manage_accounts', ['/app/members']);
    }
    case 'member.removed':
      return describe(`${who} retiró a ${name} del almacén`, 'person_remove', ['/app/members']);
    case 'invite.created': {
      const email = text(meta['email']);
      return describe(email ? `${who} invitó a ${email}` : `${who} creó una invitación`, 'person_add', ['/app/members']);
    }
    case 'invite.accepted':
      return describe(`${who} se unió al almacén`, 'how_to_reg', ['/app/members']);
    default:
      return describe(`${who} hizo un cambio`, 'history');
  }
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** «Hoy», «Ayer», or the date in Spanish («3 de diciembre», with the year when it is not this one). */
export function dayLabel(value: string, now: Date = new Date()): string {
  const date = new Date(value);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  const format = date.getFullYear() === now.getFullYear() ? "d 'de' MMMM" : "d 'de' MMMM 'de' y";
  return formatDate(date, format, APP_LOCALE);
}

export interface ActivityDay<T> {
  label: string;
  events: T[];
}

/** Groups events (already newest first) under one header per local day. */
export function groupByDay<T extends { created_at: string }>(events: readonly T[], now: Date = new Date()): ActivityDay<T>[] {
  const days: ActivityDay<T>[] = [];
  for (const event of events) {
    const label = dayLabel(event.created_at, now);
    const last = days[days.length - 1];
    if (last && last.label === label) last.events.push(event);
    else days.push({ label, events: [event] });
  }
  return days;
}

/** Time of day, «14:05». */
export function timeOf(value: string): string {
  return formatDate(value, 'HH:mm', APP_LOCALE);
}
