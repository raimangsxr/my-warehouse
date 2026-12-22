import type { InventoryReport, InventoryReportItem } from '../app/services/report.service';

export function reportItem(overrides: Partial<InventoryReportItem> = {}): InventoryReportItem {
  return {
    id: 'item-1',
    name: 'Alicates',
    description: 'De corte',
    highlight_note: null,
    photo_url: null,
    tags: [],
    stock: 1,
    created_at: '2026-03-04T09:00:00+00:00',
    updated_at: '2026-05-06T10:30:00+00:00',
    medication_boxes: [],
    ...overrides,
  };
}

/** A warehouse report with every kind of card the report can show. */
export function exampleInventoryReport(overrides: Partial<InventoryReport> = {}): InventoryReport {
  return {
    generated_at: '2026-12-22T09:15:00+00:00',
    generated_by: 'Ana Admin',
    warehouse: { id: 'warehouse-1', name: 'Almacén central' },
    scope: { kind: 'warehouse', box: null, include_subboxes: true },
    summary: { box_count: 3, item_count: 3, total_units: 5 },
    boxes: [
      {
        id: 'box-taller',
        name: 'Taller',
        path: ['Taller'],
        depth: 0,
        kind: 'normal',
        is_inbound: false,
        items: [
          reportItem({
            id: 'item-alicates',
            photo_url: '/media/11111111-1111-4111-8111-111111111111/items/alicates.jpg',
            highlight_note: 'Préstamo',
            tags: ['herramienta', 'metal'],
            stock: 2,
          }),
          reportItem({ id: 'item-llave', name: 'Llave', description: null, stock: 1 }),
        ],
      },
      {
        id: 'box-botiquin',
        name: 'Botiquín',
        path: ['Taller', 'Botiquín'],
        depth: 1,
        kind: 'medication',
        is_inbound: false,
        items: [
          reportItem({
            id: 'item-ibuprofeno',
            name: 'Ibuprofeno',
            description: '600 mg',
            stock: 2,
            medication_boxes: [
              { id: 'mb-1', expiry_month: 1, expiry_year: 2020, content_level: 'poco' },
              { id: 'mb-2', expiry_month: 5, expiry_year: 2031, content_level: 'mucho' },
            ],
          }),
        ],
      },
      { id: 'box-vacia', name: 'Vacía', path: ['Taller', 'Vacía'], depth: 1, kind: 'normal', is_inbound: false, items: [] },
    ],
    ...overrides,
  };
}
