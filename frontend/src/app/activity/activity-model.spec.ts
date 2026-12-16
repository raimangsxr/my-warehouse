import { describe, expect, it } from 'vitest';

import { ActivityEvent } from '../services/warehouse.service';
import { dayLabel, describeActivity, groupByDay, joinSpanish } from './activity-model';

function ev(event_type: string, overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    id: `ev-${event_type}`,
    warehouse_id: 'wh',
    actor_user_id: 'u-ana',
    actor_display_name: 'Ana',
    event_type,
    entity_type: 'item',
    entity_id: 'item-1',
    entity_label: 'Taladro percutor',
    metadata: {},
    created_at: '2026-12-16T10:00:00Z',
    ...overrides,
  };
}

const sentence = (event: ActivityEvent, context: 'feed' | 'item' = 'feed') => describeActivity(event, context).sentence;

describe('describeActivity', () => {
  it('reads stock adjustments with the resulting stock when known', () => {
    expect(sentence(ev('stock.adjusted', { metadata: { delta: 1, stock_after: 2 } }))).toBe('Ana sumó 1 unidad a Taladro percutor (ahora 2)');
    expect(sentence(ev('stock.adjusted', { metadata: { delta: -1, stock_after: 0 } }))).toBe('Ana restó 1 unidad de Taladro percutor (ahora 0)');
    expect(sentence(ev('stock.adjusted', { metadata: { delta: 1 } }))).toBe('Ana sumó 1 unidad a Taladro percutor');
    expect(sentence(ev('stock.adjusted', { metadata: { delta: 3, source: 'intake_draft' } }), 'item')).toBe('Ana sumó 3 unidades');
    const stock = describeActivity(ev('stock.adjusted', { metadata: { delta: 1 } }));
    expect(stock.group).toBe('stock');
    expect(stock.link).toEqual(['/app/items', 'item-1', 'view']);
  });

  it('reads moves and edits without private values', () => {
    const move = ev('item.moved', { metadata: { from_box_name: 'Estantería B', to_box_name: 'Garaje' } });
    expect(sentence(move)).toBe('Ana movió Taladro percutor de Estantería B a Garaje');
    expect(sentence(move, 'item')).toBe('Ana lo movió desde Estantería B a Garaje');
    expect(sentence(ev('item.updated', { metadata: { fields: ['description', 'tags'] } }))).toBe('Ana editó la descripción y las etiquetas de Taladro percutor');
    expect(sentence(ev('item.updated', { metadata: {} }), 'item')).toBe('Ana editó los datos');
  });

  it('reads creations, trash and restores of items and boxes', () => {
    expect(sentence(ev('item.created'))).toBe('Ana dio de alta Taladro percutor');
    expect(sentence(ev('item.deleted'))).toBe('Ana envió Taladro percutor a la papelera');
    expect(describeActivity(ev('item.deleted')).link).toEqual(['/app/trash']);
    expect(sentence(ev('item.restored'), 'item')).toBe('Ana lo restauró de la papelera');
    expect(sentence(ev('item.purged'))).toBe('Ana eliminó Taladro percutor definitivamente');
    expect(describeActivity(ev('item.purged')).group).toBe('trash');
    expect(describeActivity(ev('item.purged')).link).toBeNull();
    const box = { entity_type: 'box', entity_id: 'box-1', entity_label: 'Garaje' };
    expect(sentence(ev('box.created', box))).toBe('Ana creó la caja Garaje');
    expect(describeActivity(ev('box.created', box)).link).toEqual(['/app/boxes', 'box-1']);
    expect(sentence(ev('box.deleted', { ...box, metadata: { recursive_items: 3 } }))).toBe('Ana envió la caja Garaje con 3 artículos a la papelera');
    expect(sentence(ev('box.restored', box))).toBe('Ana restauró la caja Garaje de la papelera');
    expect(sentence(ev('llm.reprocess.item'))).toBe('Ana reprocesó con IA las etiquetas de Taladro percutor');
  });

  it('reads batch actions, with the destination box when recorded', () => {
    const batch = { entity_id: null, entity_label: null };
    expect(sentence(ev('items.batch.move', { ...batch, metadata: { count: 4, target_box_name: 'Estantería A', target_box_id: 'b' } }))).toBe('Ana movió 4 artículos a Estantería A');
    expect(sentence(ev('items.batch.move', { ...batch, metadata: { count: 4 } }))).toBe('Ana movió 4 artículos');
    expect(sentence(ev('items.batch.favorite', { ...batch, metadata: { count: 1 } }))).toBe('Ana marcó 1 artículo como favoritos');
    expect(sentence(ev('items.batch.unfavorite', { ...batch, metadata: { count: 2 } }))).toBe('Ana quitó 2 artículos de favoritos');
    expect(sentence(ev('items.batch.delete', { ...batch, metadata: { count: 2 } }))).toBe('Ana envió 2 artículos a la papelera');
    const committed = ev('intake.batch.committed', { entity_type: 'intake_batch', entity_id: 'bt', entity_label: 'Lote sin nombre', metadata: { created: 3 } });
    expect(sentence(committed)).toBe('Ana guardó 3 artículos del lote Lote sin nombre');
    expect(describeActivity(committed).link).toEqual(['/app/batches', 'bt']);
  });

  it('reads administration events', () => {
    expect(sentence(ev('warehouse.created', { entity_type: 'warehouse', entity_label: 'Casa' }))).toBe('Ana creó el almacén Casa');
    expect(sentence(ev('settings.smtp.updated'))).toBe('Ana actualizó la configuración de correo');
    expect(sentence(ev('settings.llm.updated'))).toBe('Ana actualizó la configuración de IA');
    const member = { entity_type: 'membership', entity_label: 'Luis' };
    expect(sentence(ev('member.role_changed', { ...member, metadata: { role: 'administrator' } }))).toBe('Ana cambió el rol de Luis a Administrador');
    expect(sentence(ev('member.removed', member))).toBe('Ana retiró a Luis del almacén');
    expect(sentence(ev('invite.created', { metadata: { email: 'luis@example.com' } }))).toBe('Ana invitó a luis@example.com');
    expect(sentence(ev('invite.created', { metadata: {} }))).toBe('Ana creó una invitación');
    expect(sentence(ev('invite.accepted', { actor_display_name: 'Luis' }))).toBe('Luis se unió al almacén');
    expect(describeActivity(ev('invite.accepted')).group).toBe('admin');
  });

  it('never shows codes or ids: unknown types and missing names have neutral fallbacks', () => {
    const unknown = describeActivity(ev('something.new', { actor_display_name: null }));
    expect(unknown.sentence).toBe('Alguien hizo un cambio');
    expect(unknown.group).toBeNull();
    expect(sentence(ev('item.created', { entity_label: null, metadata: { name: 'Sartén' } }))).toBe('Ana dio de alta Sartén');
    expect(sentence(ev('item.created', { entity_label: null }))).toBe('Ana dio de alta un artículo');
  });
});

describe('day grouping', () => {
  const now = new Date(2026, 11, 16, 12, 0);

  it('labels today, yesterday and older dates in Spanish', () => {
    expect(dayLabel(new Date(2026, 11, 16, 8).toISOString(), now)).toBe('Hoy');
    expect(dayLabel(new Date(2026, 11, 15, 23).toISOString(), now)).toBe('Ayer');
    expect(dayLabel(new Date(2026, 11, 3, 9).toISOString(), now)).toBe('3 de diciembre');
    expect(dayLabel(new Date(2025, 6, 1, 9).toISOString(), now)).toBe('1 de julio de 2025');
  });

  it('keeps the order and starts a group per day', () => {
    const days = groupByDay(
      [new Date(2026, 11, 16, 9), new Date(2026, 11, 16, 8), new Date(2026, 11, 15, 9), new Date(2026, 10, 30, 9)].map((date) => ({ created_at: date.toISOString() })),
      now,
    );
    expect(days.map((day) => [day.label, day.events.length])).toEqual([['Hoy', 2], ['Ayer', 1], ['30 de noviembre', 1]]);
  });

  it('joins lists the Spanish way', () => {
    expect(joinSpanish(['a'])).toBe('a');
    expect(joinSpanish(['a', 'b', 'c'])).toBe('a, b y c');
  });
});
