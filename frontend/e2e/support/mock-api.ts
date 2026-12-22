/**
 * Deterministic, stateful in-memory API used by the e2e journeys.
 *
 * Every response is typed with the frontend's own interfaces, so `npm run e2e:typecheck`
 * fails when the client contract drifts. Unknown endpoints answer 501 and are recorded,
 * and the test fixture fails the test if any was hit.
 */
import type { Page, Route } from '@playwright/test';

import type { TokenResponse, UserResponse } from '../../src/app/services/auth.service';
import type { Box, BoxByQrLookup, BoxItem, BoxTreeNode } from '../../src/app/services/box.service';
import type {
  IntakeBatch,
  IntakeBatchCommitResponse,
  IntakeBatchDetail,
  IntakeBatchStartResponse,
  IntakeBatchUploadResponse,
  IntakeDraft,
} from '../../src/app/services/intake.service';
import type { Item, ItemPhotoDraft, TagCloudEntry, UploadedPhoto } from '../../src/app/services/item.service';
import type { MedicationBox } from '../../src/app/services/medication-box.service';
import type { InventoryReport, InventoryReportBox } from '../../src/app/services/report.service';
import type { BoxTransferProgress, BoxTransferReview } from '../../src/app/services/box-transfer.service';
import type {
  ReorganizationConfirmationResult,
  ReorganizationConfirmationStatus,
  ReorganizationPlan,
  ReorganizationSuggestion,
  ReorganizationSuggestionPlanRequest,
  ReorganizationSuggestionsResponse,
  ReorganizationStep,
  ReorganizationUndoResult,
} from '../../src/app/services/reorganization.service';
import type {
  LLMReprocessResponse,
  LLMSettings,
  MedicationExpirySettings,
  SMTPSettings,
} from '../../src/app/services/settings.service';
import type { SyncConflict } from '../../src/app/services/sync.service';
import type { WarehouseExportPayload, WarehouseImportResponse } from '../../src/app/services/transfer.service';
import type {
  ActivityEvent,
  Warehouse,
  WarehouseInviteResponse,
  WarehouseMember,
  WarehouseOverview,
  WarehouseRole,
} from '../../src/app/services/warehouse.service';

export const PASSWORD = 'password123';
export const CASA = 'c0000000-0000-4000-8000-000000000001';
export const TRASTERO = 'c0000000-0000-4000-8000-000000000002';

interface UserRecord extends UserResponse {
  password: string;
}

interface WarehouseRecord {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
}

interface MembershipRecord {
  warehouse_id: string;
  user_id: string;
  role: WarehouseRole;
  created_at: string;
}

interface ItemRecord extends Omit<Item, 'box_path' | 'box_is_inbound'> {}

interface PushedCommand {
  command_id: string;
  type: string;
  entity_id?: string | null;
  payload: Record<string, unknown>;
}

interface Override {
  method: string;
  pattern: RegExp;
  status: number;
  body: unknown;
  times: number;
}

export interface RecordedCall {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

const T0 = '2026-11-02T09:00:00.000Z';
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
function normalizeSearchText(value: string): string {
  const decomposed = value.toLocaleLowerCase().normalize('NFD');
  let normalized = '';
  for (const character of decomposed) {
    if (/\p{Mark}/u.test(character)) {
      if (character === '\u0303' && normalized.endsWith('n')) normalized += character;
      continue;
    }
    normalized += character;
  }
  return normalized;
}

// 1x1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(detail);
  }
}

export class MockApi {
  readonly users: UserRecord[] = [
    { id: 'u-ana', email: 'ana@example.com', display_name: 'Ana García', default_warehouse_id: CASA, password: PASSWORD },
    { id: 'u-luis', email: 'luis@example.com', display_name: 'Luis Pérez', default_warehouse_id: CASA, password: PASSWORD },
    { id: 'u-nuevo', email: 'nuevo@example.com', display_name: null, default_warehouse_id: null, password: PASSWORD },
  ];

  readonly warehouses: WarehouseRecord[] = [
    { id: CASA, name: 'Casa', created_by: 'u-ana', created_at: T0 },
    { id: TRASTERO, name: 'Trastero', created_by: 'u-luis', created_at: T0 },
  ];

  readonly memberships: MembershipRecord[] = [
    { warehouse_id: CASA, user_id: 'u-ana', role: 'administrator', created_at: T0 },
    { warehouse_id: CASA, user_id: 'u-luis', role: 'contributor', created_at: '2026-11-03T09:00:00.000Z' },
    { warehouse_id: TRASTERO, user_id: 'u-luis', role: 'administrator', created_at: T0 },
    { warehouse_id: TRASTERO, user_id: 'u-ana', role: 'contributor', created_at: '2026-11-04T09:00:00.000Z' },
  ];

  readonly boxes: Box[] = [
    box('box-entrada', CASA, null, 'Entrada', 'ENT', { is_inbound: true }),
    box('box-garaje', CASA, null, 'Garaje', 'GAR1'),
    box('box-herramientas', CASA, 'box-garaje', 'Herramientas', 'HER2'),
    box('box-cocina', CASA, null, 'Cocina', 'COC3'),
    box('box-vieja', CASA, null, 'Caja vieja', 'VIE4', { deleted_at: daysAgo(2) }),
    box('box-estanteria', TRASTERO, null, 'Estantería', 'EST1'),
  ];

  readonly items: ItemRecord[] = [
    item('item-taladro', CASA, 'box-herramientas', 'Taladro percutor', {
      description: 'Taladro con maletín y brocas',
      tags: ['bricolaje', 'eléctrico'],
      aliases: ['taladradora'],
      stock: 1,
      is_favorite: true,
    }),
    item('item-destornilladores', CASA, 'box-herramientas', 'Juego de destornilladores', {
      tags: ['bricolaje'],
      stock: 4,
    }),
    item('item-alargador', CASA, 'box-garaje', 'Alargador 5 m', { tags: ['eléctrico'], stock: 0 }),
    item('item-sarten', CASA, 'box-cocina', 'Sartén 28 cm', {
      description: 'Antiadherente',
      tags: ['cocina'],
      stock: 2,
      photo_url: `/media/${CASA}/photos/sarten.png`,
    }),
    item('item-lampara', CASA, 'box-garaje', 'Lámpara antigua', { deleted_at: daysAgo(1), stock: 1 }),
    item('item-bici', TRASTERO, 'box-estanteria', 'Bicicleta', { tags: ['deporte'], stock: 1 }),
  ];

  readonly medicationBoxes: MedicationBox[] = [];
  readonly boxTransfers: BoxTransferProgress[] = [];
  readonly reorganizationPlans: ReorganizationPlan[] = [];
  readonly reorganizationConfirmationResults = new Map<string, ReorganizationConfirmationResult>();
  suggestionsAvailable = true;
  private reorganizationSequence = 0;
  private transferSequence = 0;
  private transferReviewsToBlock = 0;

  /** Adds medication fixtures for journeys without changing existing inventory counts. */
  /** Inventory report fixtures: medication, photos (one that fails), notes and an empty box. */
  seedReportFixtures(): void {
    this.seedMedicationFixtures();
    this.boxes.push(box('box-vacia', CASA, 'box-garaje', 'Caja vacía', 'VAC5'));
    const taladro = this.items.find((entry) => entry.id === 'item-taladro')!;
    taladro.photo_url = `/media/${CASA}/photos/taladro.png`;
    taladro.highlight_note = 'Prestado';
    this.items.push(item('item-foto-rota', CASA, 'box-garaje', 'Caja de fusibles', {
      description: 'Fusibles de repuesto de varios amperajes',
      photo_url: `/media/${CASA}/photos/rota.png`,
      stock: 3,
    }));
    this.fail('GET', /^\/private-media\/.*\/photos\/rota\.png$/, 404, 'Media not found', 100);
  }

  seedMedicationFixtures(): void {
    this.boxes.push(box('box-botiquin', CASA, null, 'Botiquín', 'BOT1', { kind: 'medication' }));
    this.items.push(item('item-paracetamol', CASA, 'box-botiquin', 'Paracetamol infantil de uso prolongado', { box_kind: 'medication', stock: 3 }));
    this.items.push(item('item-ibuprofeno', CASA, 'box-botiquin', 'Ibuprofeno', { box_kind: 'medication', stock: 1 }));
    for (const [id, itemId, month, year, level] of [
      ['med-fixture-1', 'item-paracetamol', 9, 2027, 'mucho'],
      ['med-fixture-2', 'item-paracetamol', 3, 2026, 'poco'],
      ['med-fixture-3', 'item-paracetamol', 1, 2028, 'mucho'],
      ['med-fixture-4', 'item-ibuprofeno', 7, 2027, 'mucho'],
    ] as const) {
      this.medicationBoxes.push({ id, warehouse_id: CASA, item_id: itemId, expiry_month: month,
        expiry_year: year, content_level: level, version: 1, created_at: T0, updated_at: T0, removed_at: null });
    }
    this.refreshMedicationItem('item-paracetamol');
    this.refreshMedicationItem('item-ibuprofeno');
    const medicationBatch = batch('batch-botiquin', CASA, 'box-botiquin', 'Botiquín', 'Medicamentos', 'review', { target_box_kind: 'medication' });
    this.batches.push(medicationBatch);
    this.drafts.push(draft('draft-med', 'batch-botiquin', 0, 'ready', { name: 'Jarabe',
      medication_boxes: [{ id: 'draft-box-1', position: 0, expiry_month: null, expiry_year: null, content_level: null }],
      is_complete: false, can_save: false }));
    this.refreshBatch(medicationBatch);
  }

  readonly batches: IntakeBatch[] = [
    batch('batch-ferreteria', CASA, 'box-herramientas', 'Herramientas', 'Compra ferretería', 'review', {
      total_count: 3,
      processed_count: 3,
      committed_count: 1,
    }),
    batch('batch-vacio', CASA, 'box-cocina', 'Cocina', null, 'drafting'),
  ];

  readonly drafts: IntakeDraft[] = [
    draft('draft-martillo', 'batch-ferreteria', 0, 'ready', { name: 'Martillo', description: 'Martillo de carpintero', tags: ['bricolaje'] }),
    draft('draft-error', 'batch-ferreteria', 1, 'error', { name: null, error_message: 'No se pudo analizar la foto' }),
    draft('draft-sierra', 'batch-ferreteria', 2, 'committed', {
      name: 'Sierra',
      quantity: 1,
      committed_quantity: 1,
      created_item_id: 'item-destornilladores',
    }),
  ];

  /** Newest first, like the server. Labels are resolved on read, as the server does. */
  readonly activity: ActivityEvent[] = [
    event('ev-2', CASA, 'u-luis', 'stock.adjusted', 'item', 'item-destornilladores', daysAgo(1), { delta: 1, stock_after: 4, name: 'Juego de destornilladores' }),
    event('ev-3', CASA, 'u-luis', 'item.moved', 'item', 'item-taladro', daysAgo(2), {
      name: 'Taladro percutor', from_box_id: 'box-garaje', from_box_name: 'Garaje', to_box_id: 'box-herramientas', to_box_name: 'Herramientas',
    }),
    event('ev-1', CASA, 'u-ana', 'item.created', 'item', 'item-taladro', daysAgo(3), { name: 'Taladro percutor' }),
    event('ev-4', CASA, 'u-ana', 'settings.smtp.updated', 'smtp_setting', CASA, daysAgo(4)),
  ];

  conflicts: SyncConflict[] = [
    {
      id: 'conflict-1',
      warehouse_id: CASA,
      command_id: 'cmd-old-1',
      entity_type: 'item',
      entity_id: 'item-sarten',
      base_version: 1,
      server_version: 3,
      client_payload: { name: 'Sartén grande' },
      status: 'open',
      created_at: daysAgo(1),
      resolved_at: null,
    },
  ];

  constructor() {
    for (const entry of this.batches) this.refreshBatch(entry);
  }

  /** Like a warehouse without an AI key: starting a batch turns its uploaded photos into errors. */
  aiUnconfigured = false;
  smtp: Record<string, SMTPSettings> = {};
  llm: Record<string, LLMSettings> = {};
  medicationExpiry: Record<string, MedicationExpirySettings> = {};
  readonly pushed: PushedCommand[] = [];
  readonly calls: RecordedCall[] = [];
  readonly unhandled: string[] = [];
  private readonly overrides: Override[] = [];
  private seq = 10;
  private idCounter = 0;

  seedActiveReorganizationPlan(): void {
    const source = this.findBox(CASA, 'box-herramientas');
    const destination = this.findBox(CASA, 'box-cocina');
    const toSummary = (target: Box) => {
      const path = this.pathOf(target.id);
      return {
        id: target.id,
        name: target.name,
        short_code: target.short_code,
        kind: target.kind,
        is_inbound: target.is_inbound,
        deleted_at: target.deleted_at,
        path: path.map((entry) => entry.name),
        path_ids: path.map((entry) => entry.id),
      };
    };
    const sourceSummary = toSummary(source);
    const destinationSummary = toSummary(destination);
    this.reorganizationPlans.push({
      id: 'active-plan-fixture',
      warehouse_id: CASA,
      request_id: 'active-plan-request-123',
      status: 'active',
      source_box: sourceSummary,
      destination_box: destinationSummary,
      version: 1,
      created_by: 'u-ana',
      closed_by: null,
      created_at: T0,
      updated_at: T0,
      groups: [],
      steps: [],
      progress: { total_steps: 0, completed_steps: 0, remaining_steps: 0, percent: 100 },
      summary: { total_steps: 0, moved_items: 0, omitted_items: 0, excluded_items: 0, pending_items: 0, conflict_items: 0 },
      can_undo: false,
    });
  }

  /** Make the next `times` matching requests answer with an error. */
  fail(method: string, pattern: RegExp, status: number, detail = 'Simulated failure', times = 1): void {
    this.overrides.push({ method, pattern, status, body: { detail }, times });
  }

  seedFailedBoxTransfer(
    rootBoxId = 'box-herramientas',
    originWarehouseId = CASA,
    destinationWarehouseId = TRASTERO,
  ): BoxTransferProgress {
    const root = this.findBox(originWarehouseId, rootBoxId);
    const transfer: BoxTransferProgress = {
      id: `transfer-${++this.transferSequence}`,
      origin_warehouse_id: originWarehouseId,
      destination_warehouse_id: destinationWarehouseId,
      root_box_id: root.id,
      root_box_name: root.name,
      status: 'failed',
      total_boxes: 1,
      prepared_boxes: 1,
      total_items: this.items.filter((entry) => entry.warehouse_id === originWarehouseId && entry.box_id === rootBoxId).length,
      prepared_items: 0,
      total_photos: 0,
      prepared_photos: 0,
      error_message: 'No se pudo copiar una foto. La caja sigue en el almacén de origen.',
      created_at: new Date(Date.now() + this.transferSequence).toISOString(),
      started_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
    };
    this.boxTransfers.push(transfer);
    return transfer;
  }

  blockNextTransferReview(): void {
    this.transferReviewsToBlock = 1;
  }

  completeBoxTransfer(transferId: string): void {
    const transfer = this.boxTransfers.find((entry) => entry.id === transferId);
    if (!transfer || !transfer.destination_warehouse_id) throw new Error(`Unknown transfer: ${transferId}`);
    const root = this.findBox(transfer.origin_warehouse_id, transfer.root_box_id);
    const subtree = [root, ...this.descendants(root.id)];
    const boxIds = new Set(subtree.map((entry) => entry.id));
    for (const entry of subtree) {
      entry.warehouse_id = transfer.destination_warehouse_id;
      if (entry.id === root.id) entry.parent_box_id = null;
    }
    for (const entry of this.items) {
      if (entry.warehouse_id === transfer.origin_warehouse_id && boxIds.has(entry.box_id)) {
        entry.warehouse_id = transfer.destination_warehouse_id;
      }
    }
    transfer.status = 'completed';
    transfer.prepared_boxes = transfer.total_boxes;
    transfer.prepared_items = transfer.total_items;
    transfer.prepared_photos = transfer.total_photos;
    transfer.error_message = null;
    transfer.finished_at = new Date().toISOString();
  }

  conflictNextStockSet(itemId: string, currentStock: number): void {
    const target = this.items.find((entry) => entry.id === itemId);
    if (!target) throw new Error(`Unknown item: ${itemId}`);
    target.stock = currentStock;
    this.overrides.push({
      method: 'POST',
      pattern: new RegExp(`/items/${itemId}/stock/set$`),
      status: 409,
      body: { detail: { message: 'Stock changed since editing began', current_stock: currentStock } },
      times: 1,
    });
  }

  completeDraftReprocessing(draftId: string, status: 'ready' | 'error', errorMessage?: string): void {
    const target = this.drafts.find((entry) => entry.id === draftId);
    if (!target) throw new Error(`Unknown draft: ${draftId}`);
    target.status = status;
    target.error_message = status === 'error' ? errorMessage ?? 'No se pudo reprocesar el borrador.' : null;
    target.can_save = status === 'ready' && target.is_complete;
    const parent = this.batches.find((entry) => entry.id === target.batch_id);
    if (parent) this.refreshBatch(parent);
  }

  callsTo(method: string, pattern: RegExp): RecordedCall[] {
    return this.calls.filter((call) => call.method === method && pattern.test(call.path));
  }

  async attach(page: Page): Promise<void> {
    await page.route(/\/api\//, (route) => this.handle(route));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, body: '' }));
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*?\/api/, '');
    const method = request.method();
    let body: unknown = null;
    const contentType = request.headers()['content-type'] ?? '';
    if (contentType.includes('application/json')) {
      try {
        body = request.postDataJSON();
      } catch {
        body = null;
      }
    }
    this.calls.push({ method, path, query: url.searchParams, body });

    const override = this.overrides.find((entry) => entry.method === method && entry.pattern.test(path) && entry.times > 0);
    if (override) {
      override.times -= 1;
      await route.fulfill({ status: override.status, json: override.body });
      return;
    }

    if (path.startsWith('/private-media/')) {
      await route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      return;
    }

    try {
      const auth = request.headers()['authorization'] ?? '';
      const userId = auth.startsWith('Bearer access-') ? auth.slice('Bearer access-'.length) : null;
      const result = this.dispatch(method, path, url.searchParams, body, userId);
      if (result === undefined) {
        this.unhandled.push(`${method} ${path}`);
        await route.fulfill({ status: 501, json: { detail: `Not mocked: ${method} ${path}` } });
        return;
      }
      await route.fulfill({ status: result.status ?? 200, json: result.body });
    } catch (error) {
      if (error instanceof HttpError) {
        await route.fulfill({ status: error.status, json: { detail: error.detail } });
        return;
      }
      throw error;
    }
  }

  // ---------------------------------------------------------------- routing

  private dispatch(
    method: string,
    path: string,
    query: URLSearchParams,
    body: any,
    userId: string | null,
  ): { status?: number; body: unknown } | undefined {
    const m = (pattern: RegExp) => path.match(pattern);
    let match: RegExpMatchArray | null;

    // Public auth endpoints
    if (method === 'POST' && path === '/auth/login') return { body: this.login(body) };
    if (method === 'POST' && path === '/auth/signup') return { status: 201, body: this.signup(body) };
    if (method === 'POST' && path === '/auth/refresh') throw new HttpError(401, 'Invalid refresh token');
    if (method === 'POST' && path === '/auth/logout') return { body: { message: 'Logged out' } };
    if (method === 'POST' && path === '/auth/forgot-password') {
      return { body: { message: 'If the email exists, reset instructions have been sent' } };
    }
    if (method === 'POST' && path === '/auth/reset-password') {
      if (String(body?.token ?? '').length < 10 || body.token === 'expired-token-000') throw new HttpError(400, 'Invalid or expired token');
      return { body: { message: 'Password updated' } };
    }

    const user = this.users.find((candidate) => candidate.id === userId);
    if (!user) throw new HttpError(401, 'Not authenticated');

    if (method === 'GET' && path === '/auth/me') return { body: publicUser(user) };
    if (method === 'PATCH' && path === '/auth/me') {
      user.display_name = body?.display_name ?? null;
      return { body: publicUser(user) };
    }
    if (method === 'PUT' && path === '/auth/me/default-warehouse') {
      this.requireMember(user.id, body?.warehouse_id);
      user.default_warehouse_id = body.warehouse_id;
      return { body: publicUser(user) };
    }
    if (method === 'POST' && path === '/auth/change-password') {
      if (body?.current_password !== user.password) throw new HttpError(400, 'Current password is incorrect');
      user.password = body.new_password;
      return { body: { message: 'Password changed' } };
    }

    if (method === 'GET' && path === '/warehouses') return { body: this.warehousesFor(user.id) };
    if (method === 'GET' && path === '/warehouses/overview') return { body: this.overviewFor(user.id) };
    if (method === 'POST' && path === '/warehouses') return { status: 201, body: this.createWarehouse(user.id, body) };

    if ((match = m(/^\/invites\/([^/]+)\/accept$/)) && method === 'POST') return { body: this.acceptInvite(user.id, match[1]) };

    if ((match = m(/^\/boxes\/(resolve|by-qr)\/([^/]+)$/)) && method === 'GET') {
      return { body: this.resolveBox(user.id, decodeURIComponent(match[2]), match[1] === 'by-qr') };
    }

    if (path === '/sync/pull' && method === 'GET') {
      const warehouseId = query.get('warehouse_id') ?? '';
      this.requireAdmin(user.id, warehouseId);
      return {
        body: { changes: [], conflicts: this.openConflicts(warehouseId), last_seq: this.seq, has_more: false },
      };
    }
    if (path === '/sync/push' && method === 'POST') return { body: this.push(user.id, body) };
    if (path === '/sync/resolve' && method === 'POST') {
      this.requireAdmin(user.id, body?.warehouse_id);
      const conflict = this.conflicts.find((entry) => entry.id === body?.conflict_id);
      if (!conflict) throw new HttpError(404, 'Conflict not found');
      if (body?.resolution === 'keep_client' && conflict.reason === 'transferred') {
        throw new HttpError(409, 'Transferred item changes can only be discarded');
      }
      if (body?.resolution === 'keep_client' && conflict.entity_type === 'stock') {
        const target = this.findItem(body.warehouse_id, conflict.entity_id);
        target.stock = Number(conflict.client_payload['target_stock'] ?? target.stock);
      }
      conflict.status = 'resolved';
      conflict.resolved_at = new Date().toISOString();
      return { body: { message: 'Resolved' } };
    }

    if (path.startsWith('/settings/')) return this.settingsRoute(method, path, query, body, user.id);
    if (path === '/photos/upload' && method === 'POST') {
      const uploaded: UploadedPhoto = {
        photo_url: `/media/${query.get('warehouse_id')}/photos/upload-${this.nextId()}.png`,
        content_type: 'image/png',
        size_bytes: 68,
      };
      return { status: 201, body: uploaded };
    }

    if ((match = m(/^\/warehouses\/([^/]+)(\/.*)?$/))) {
      return this.warehouseRoute(method, match[1], match[2] ?? '', query, body, user.id);
    }
    return undefined;
  }

  private warehouseRoute(
    method: string,
    warehouseId: string,
    rest: string,
    query: URLSearchParams,
    body: any,
    userId: string,
  ): { status?: number; body: unknown } | undefined {
    let match: RegExpMatchArray | null;
    const m = (pattern: RegExp) => rest.match(pattern);
    const role = this.requireMember(userId, warehouseId);

    if (rest.startsWith('/reorganization')) return this.reorganizationRoute(method, rest, warehouseId, body, userId);

    if (rest === '' && method === 'DELETE') {
      this.requireAdmin(userId, warehouseId);
      const warehouse = this.warehouses.find((entry) => entry.id === warehouseId)!;
      if (body?.confirm_name !== warehouse.name) throw new HttpError(400, 'Warehouse name confirmation does not match');
      this.warehouses.splice(this.warehouses.indexOf(warehouse), 1);
      for (let index = this.memberships.length - 1; index >= 0; index -= 1) {
        if (this.memberships[index].warehouse_id === warehouseId) this.memberships.splice(index, 1);
      }
      return { body: { message: 'Warehouse deleted' } };
    }
    if (rest === '/activity' && method === 'GET') return { body: this.activityPage(warehouseId, query, userId) };
    if (rest === '/report' && method === 'GET') {
      this.requireAdmin(userId, warehouseId);
      return { body: this.inventoryReport(warehouseId, query, userId) };
    }
    if (rest === '/transfers' && method === 'GET') {
      return {
        body: this.boxTransfers
          .filter((transfer) => transfer.origin_warehouse_id === warehouseId || transfer.destination_warehouse_id === warehouseId)
          .sort((left, right) => right.created_at.localeCompare(left.created_at)),
      };
    }
    if ((match = m(/^\/transfers\/([^/]+)$/))) {
      const transfer = this.boxTransfers.find((entry) => entry.id === match![1]);
      if (!transfer || (transfer.origin_warehouse_id !== warehouseId && transfer.destination_warehouse_id !== warehouseId)) {
        throw new HttpError(404, 'Transfer not found');
      }
      if (method === 'GET') return { body: transfer };
      if (method === 'DELETE') {
        this.requireAdmin(userId, warehouseId);
        if (transfer.origin_warehouse_id !== warehouseId) throw new HttpError(404, 'Transfer not found');
        if (transfer.status !== 'failed') throw new HttpError(409, 'Only failed transfers can be discarded');
        this.boxTransfers.splice(this.boxTransfers.indexOf(transfer), 1);
        return { body: { message: 'Transfer discarded' } };
      }
    }

    if ((match = m(/^\/boxes\/([^/]+)\/transfer-review$/)) && method === 'POST') {
      const review = this.reviewBoxTransfer(userId, warehouseId, match[1], body);
      if (this.transferReviewsToBlock > 0) {
        this.transferReviewsToBlock -= 1;
        review.pending_offline_command_count = 1;
        review.blockers = [{ code: 'pending_offline_commands', message: 'Sincroniza los comandos pendientes antes de trasladar.' }];
        review.blocked = true;
      }
      return { body: review };
    }
    if ((match = m(/^\/boxes\/([^/]+)\/transfer$/)) && method === 'POST') {
      this.requireAdmin(userId, warehouseId);
      const review = this.reviewBoxTransfer(userId, warehouseId, match[1], body);
      if (review.blocked || review.fingerprint !== body?.fingerprint) throw new HttpError(409, 'The transfer review is stale');
      const transfer: BoxTransferProgress = {
        id: `transfer-${++this.transferSequence}`,
        origin_warehouse_id: warehouseId,
        destination_warehouse_id: review.destination_warehouse_id,
        root_box_id: match[1],
        root_box_name: review.root_box_name,
        status: 'queued',
        total_boxes: review.box_count,
        prepared_boxes: 0,
        total_items: review.item_count,
        prepared_items: 0,
        total_photos: review.photo_count,
        prepared_photos: 0,
        error_message: null,
        created_at: new Date(Date.now() + this.transferSequence).toISOString(),
        started_at: null,
        finished_at: null,
      };
      this.boxTransfers.push(transfer);
      return { status: 202, body: transfer };
    }
    if (rest === '/invites' && method === 'POST') {
      this.requireAdmin(userId, warehouseId);
      const token = `invite-${this.nextId()}`;
      const response: WarehouseInviteResponse = {
        warehouse_id: warehouseId,
        invite_token: token,
        invite_url: `http://127.0.0.1:4300/invites/${token}`,
        expires_at: new Date(Date.now() + 72 * 3_600_000).toISOString(),
        role: body?.role ?? 'contributor',
        email_delivery_status: body?.email ? 'not_configured' : 'not_requested',
        email_delivery_message: body?.email ? 'SMTP no configurado: comparte el enlace manualmente.' : 'Comparte el enlace manualmente.',
      };
      return { status: 201, body: response };
    }
    if (rest === '/members' && method === 'GET') {
      this.requireAdmin(userId, warehouseId);
      return { body: this.membersOf(warehouseId) };
    }
    if ((match = m(/^\/members\/([^/]+)$/))) {
      this.requireAdmin(userId, warehouseId);
      const membership = this.memberships.find((entry) => entry.warehouse_id === warehouseId && entry.user_id === match![1]);
      if (!membership) throw new HttpError(404, 'Member not found');
      const admins = this.memberships.filter((entry) => entry.warehouse_id === warehouseId && entry.role === 'administrator');
      if (method === 'PATCH') {
        if (membership.role === 'administrator' && body?.role !== 'administrator' && admins.length === 1) {
          throw new HttpError(409, 'Warehouse must keep at least one administrator');
        }
        membership.role = body.role;
        return { body: this.membersOf(warehouseId).find((entry) => entry.user_id === membership.user_id) };
      }
      if (method === 'DELETE') {
        if (membership.role === 'administrator' && admins.length === 1) throw new HttpError(409, 'Warehouse must keep at least one administrator');
        this.memberships.splice(this.memberships.indexOf(membership), 1);
        return { body: { message: 'Member removed' } };
      }
    }

    // Boxes
    if (rest === '/boxes/tree' && method === 'GET') return { body: this.tree(warehouseId, query.get('include_deleted') === 'true') };
    if (rest === '/boxes' && method === 'POST') {
      const created = box(
        `box-${this.nextId()}`,
        warehouseId,
        body?.parent_box_id ?? null,
        body?.name || 'Caja sin nombre',
        `NEW${this.idCounter}`,
        { kind: body?.kind ?? 'normal' }
      );
      this.boxes.push(created);
      return { status: 201, body: created };
    }
    if ((match = m(/^\/boxes\/([^/]+)\/items$/)) && method === 'GET') {
      return { body: this.boxItems(warehouseId, match[1], query.get('q') ?? '') };
    }
    if ((match = m(/^\/boxes\/([^/]+)\/move$/)) && method === 'POST') {
      const target = this.findBox(warehouseId, match[1]);
      target.parent_box_id = body?.new_parent_box_id ?? null;
      target.version += 1;
      return { body: target };
    }
    if ((match = m(/^\/boxes\/([^/]+)\/restore$/)) && method === 'POST') {
      const target = this.findBox(warehouseId, match[1], true);
      const parent = target.parent_box_id ? this.boxes.find((entry) => entry.id === target.parent_box_id) : null;
      if (parent?.deleted_at) throw new HttpError(409, 'Parent box is deleted');
      target.deleted_at = null;
      return { body: target };
    }
    if ((match = m(/^\/boxes\/([^/]+)$/))) {
      const target = this.findBox(warehouseId, match[1], method === 'GET');
      if (method === 'GET') {
        if (target.deleted_at) throw new HttpError(404, 'Box not found');
        return { body: target };
      }
      if (method === 'PATCH') {
        Object.assign(target, pick(body, ['name', 'description', 'physical_location']));
        target.version += 1;
        return { body: target };
      }
      if (method === 'DELETE') {
        if (target.is_inbound) throw new HttpError(400, 'Inbound box cannot be deleted');
        const descendants = this.descendants(target.id);
        const hasContent = descendants.length > 0 || this.items.some((entry) => entry.box_id === target.id && !entry.deleted_at);
        if (hasContent && !body?.force) throw new HttpError(409, 'Box is not empty');
        const now = new Date().toISOString();
        for (const entry of [target, ...descendants]) entry.deleted_at = now;
        for (const entry of this.items) if ([target.id, ...descendants.map((d) => d.id)].includes(entry.box_id) && !entry.deleted_at) entry.deleted_at = now;
        return { body: { message: 'Box deleted' } };
      }
    }

    // Items
    if (rest === '/items' && method === 'GET') return { body: this.listItems(warehouseId, query) };
    if (rest === '/items' && method === 'POST') {
      const targetBox = this.findBox(warehouseId, body?.box_id);
      const created = item(`item-${this.nextId()}`, warehouseId, body.box_id, body.name, {
        description: body.description ?? null,
        highlight_note: body.highlight_note ?? null,
        photo_url: body.photo_url ?? null,
        tags: body.tags ?? [],
        aliases: body.aliases ?? [],
        box_kind: targetBox.kind,
        stock: targetBox.kind === 'medication' ? 1 : 0,
        next_expiry: body.medication_box
          ? `${String(body.medication_box.expiry_month).padStart(2, '0')}/${body.medication_box.expiry_year}`
          : null,
      });
      this.items.push(created);
      if (body.medication_box) {
        const now = new Date().toISOString();
        this.medicationBoxes.push({ id: `med-${this.nextId()}`, warehouse_id: warehouseId, item_id: created.id,
          expiry_month: body.medication_box.expiry_month, expiry_year: body.medication_box.expiry_year,
          content_level: body.medication_box.content_level, version: 1, created_at: now, updated_at: now, removed_at: null });
      }
      return { status: 201, body: this.itemView(created) };
    }
    if (rest === '/items/batch' && method === 'POST') {
      for (const id of body?.item_ids ?? []) {
        const target = this.findItem(warehouseId, id);
        if (body.action === 'move') target.box_id = body.target_box_id;
        if (body.action === 'favorite') target.is_favorite = true;
        if (body.action === 'unfavorite') target.is_favorite = false;
        if (body.action === 'delete') target.deleted_at = new Date().toISOString();
      }
      return { body: { message: 'Batch applied' } };
    }
    if (rest === '/items/draft-from-photo' && method === 'POST') {
      const photoDraft: ItemPhotoDraft = {
        name: 'Linterna LED',
        description: 'Linterna recargable',
        tags: ['iluminación'],
        aliases: [],
        confidence: 0.82,
        warnings: [],
        llm_used: true,
      };
      return { body: photoDraft };
    }
    if (rest === '/tags/cloud' && method === 'GET') return { body: this.tagCloud(warehouseId) };
    if ((match = m(/^\/items\/([^/]+)\/medication-boxes(?:\/([^/]+)(\/remove)?)?$/))) {
      const target = this.findItem(warehouseId, match[1]);
      if (target.box_kind !== 'medication') throw new HttpError(400, 'Not a medication item');
      const boxId = match[2];
      if (!boxId) {
        if (method === 'GET') return { body: this.medicationBoxes.filter((entry) => entry.item_id === target.id && entry.removed_at === null) };
        if (method === 'POST') {
          const now = new Date().toISOString();
          const created: MedicationBox = { id: `med-${this.nextId()}`, warehouse_id: warehouseId, item_id: target.id,
            expiry_month: body.expiry_month, expiry_year: body.expiry_year, content_level: body.content_level,
            version: 1, created_at: now, updated_at: now, removed_at: null };
          this.medicationBoxes.push(created);
          this.refreshMedicationItem(target.id);
          return { status: 201, body: { medication_box: created, stock: target.stock } };
        }
      } else {
        const physical = this.medicationBoxes.find((entry) => entry.id === boxId && entry.item_id === target.id && entry.warehouse_id === warehouseId && entry.removed_at === null);
        if (!physical) throw new HttpError(404, 'Medication box not found');
        if (method === 'PATCH' && !match[3]) {
          physical.content_level = body.content_level;
          physical.updated_at = new Date().toISOString();
          physical.version += 1;
          return { body: { medication_box: physical, stock: target.stock } };
        }
        if (method === 'POST' && match[3] === '/remove') {
          physical.removed_at = new Date().toISOString();
          physical.updated_at = physical.removed_at;
          physical.version += 1;
          this.refreshMedicationItem(target.id);
          return { body: { medication_box: physical, stock: target.stock } };
        }
      }
    }
    if ((match = m(/^\/items\/([^/]+)\/(favorite|restore|stock\/adjust|stock\/set)$/)) && method === 'POST') {
      const target = this.findItem(warehouseId, match[1], match[2] === 'restore');
      if (match[2] === 'favorite') target.is_favorite = !!body?.is_favorite;
      if (match[2] === 'restore') target.deleted_at = null;
      if (match[2] === 'stock/adjust') target.stock = Math.max(0, target.stock + Number(body?.delta ?? 0));
      if (match[2] === 'stock/set') {
        if (target.stock !== Number(body?.expected_stock)) {
          throw new HttpError(409, 'Stock changed since editing began');
        }
        target.stock = Number(body?.target_stock ?? target.stock);
      }
      target.version += 1;
      return { body: this.itemView(target) };
    }
    if ((match = m(/^\/items\/([^/]+)$/))) {
      const target = this.findItem(warehouseId, match[1]);
      if (method === 'GET') return { body: this.itemView(target) };
      if (method === 'PATCH') {
        Object.assign(target, pick(body, ['box_id', 'name', 'description', 'highlight_note', 'photo_url', 'tags', 'aliases']));
        target.version += 1;
        return { body: this.itemView(target) };
      }
      if (method === 'DELETE') {
        target.deleted_at = new Date().toISOString();
        return { body: { message: 'Item deleted' } };
      }
    }

    // Intake
    if (rest === '/intake/batches' && method === 'GET') {
      const includeCommitted = query.get('include_committed') === 'true';
      return {
        body: this.batches
          .filter((entry) => entry.warehouse_id === warehouseId && (includeCommitted || entry.status !== 'committed'))
          .slice(0, Number(query.get('limit') ?? 20)),
      };
    }
    if (rest === '/intake/batches' && method === 'POST') {
      const target = this.findBox(warehouseId, body?.target_box_id);
      const created = batch(`batch-${this.nextId()}`, warehouseId, target.id, target.name, body?.name ?? null, 'drafting', {
        created_at: new Date().toISOString(),
      });
      this.batches.unshift(created);
      return { status: 201, body: this.batchDetail(created) };
    }
    if ((match = m(/^\/intake\/batches\/([^/]+)(\/(photos|start|commit))?$/))) {
      const target = this.batches.find((entry) => entry.id === match![1] && entry.warehouse_id === warehouseId);
      if (!target) throw new HttpError(404, 'Batch not found');
      const action = match[3];
      if (!action && method === 'GET') return { body: this.batchDetail(target) };
      if (!action && method === 'DELETE') {
        if (target.status === 'processing') throw new HttpError(409, 'Batch is processing');
        this.batches.splice(this.batches.indexOf(target), 1);
        return { body: { message: 'Batch deleted' } };
      }
      if (action === 'photos' && method === 'POST') {
        const created = draft(`draft-${this.nextId()}`, target.id, this.draftsOf(target.id).length, 'uploaded', { name: null });
        this.drafts.push(created);
        this.refreshBatch(target);
        const response: IntakeBatchUploadResponse = { ...this.batchDetail(target), uploaded_count: 1 };
        return { status: 201, body: response };
      }
      if (action === 'start' && method === 'POST') {
        for (const entry of this.draftsOf(target.id)) {
          if (body?.retry_errors && entry.status === 'error') {
            entry.status = 'processing';
            entry.error_message = null;
            entry.can_save = false;
          } else if (this.aiUnconfigured && entry.status === 'uploaded') {
            entry.status = 'error';
            entry.error_message = 'No hay API key de IA configurada para procesar el lote.';
            entry.can_save = false;
          } else if (entry.status === 'uploaded') {
            entry.status = 'ready';
            entry.name = entry.name ?? 'Objeto detectado';
            entry.error_message = null;
            entry.can_save = entry.is_complete;
          }
        }
        this.refreshBatch(target);
        if (body?.retry_errors && this.draftsOf(target.id).some((entry) => entry.status === 'processing')) {
          target.status = 'processing';
        }
        const response: IntakeBatchStartResponse = { message: 'Processing started', batch: target };
        return { body: response };
      }
      if (action === 'commit' && method === 'POST') {
        let created = 0;
        for (const entry of this.draftsOf(target.id)) {
          if (entry.status === 'ready' || (body?.include_review && entry.status === 'review')) {
            const newItem = item(`item-${this.nextId()}`, warehouseId, target.target_box_id, entry.name ?? 'Artículo', {
              tags: entry.tags,
              highlight_note: entry.highlight_note,
              stock: entry.quantity,
            });
            this.items.push(newItem);
            entry.status = 'committed';
            entry.can_save = false;
            entry.committed_quantity = entry.quantity;
            entry.created_item_id = newItem.id;
            created += 1;
          }
        }
        this.refreshBatch(target);
        const response: IntakeBatchCommitResponse = { batch: target, created, skipped: 0, errors: 0 };
        return { body: response };
      }
    }
    if ((match = m(/^\/intake\/drafts\/([^/]+)(\/reprocess)?$/))) {
      const target = this.drafts.find((entry) => entry.id === match![1]);
      if (!target) throw new HttpError(404, 'Draft not found');
      const parent = this.batches.find((entry) => entry.id === target.batch_id)!;
      if (match[2] && method === 'POST') {
        target.status = 'processing';
        target.error_message = null;
        target.can_save = false;
        this.refreshBatch(parent);
        return { body: { message: 'Reprocessing', batch: parent } satisfies IntakeBatchStartResponse };
      }
      if (method === 'PATCH') {
        Object.assign(target, pick(body, ['name', 'description', 'highlight_note', 'tags', 'aliases', 'quantity', 'medication_boxes', 'status']));
        if (Array.isArray(body?.medication_boxes)) {
          target.quantity = body.medication_boxes.length;
          target.is_complete = body.medication_boxes.length > 0 && body.medication_boxes.every(
            (box: any) => box.expiry_month >= 1 && box.expiry_month <= 12 && box.expiry_year >= 1 && !!box.content_level,
          );
        }
        target.can_save = target.status === 'ready' && target.is_complete;
        this.refreshBatch(parent);
        return { body: target };
      }
      if (method === 'DELETE') {
        this.drafts.splice(this.drafts.indexOf(target), 1);
        this.refreshBatch(parent);
        return { body: { message: 'Draft deleted' } };
      }
    }

    // Transfer
    if (rest === '/export' && method === 'GET') {
      this.requireAdmin(userId, warehouseId);
      const warehouse = this.warehouses.find((entry) => entry.id === warehouseId)!;
      const payload: WarehouseExportPayload = {
        schema_version: 2,
        exported_at: new Date().toISOString(),
        warehouse: { id: warehouse.id, name: warehouse.name },
        boxes: this.boxes.filter((entry) => entry.warehouse_id === warehouseId) as unknown as Array<Record<string, unknown>>,
        items: this.items.filter((entry) => entry.warehouse_id === warehouseId) as unknown as Array<Record<string, unknown>>,
        stock_movements: [],
        medication_boxes: [],
      };
      return { body: payload };
    }
    if (rest === '/import' && method === 'POST') {
      this.requireAdmin(userId, warehouseId);
      const response: WarehouseImportResponse = {
        message: 'Imported',
        boxes_upserted: body?.boxes?.length ?? 0,
        items_upserted: body?.items?.length ?? 0,
        stock_movements_upserted: 0,
        medication_boxes_upserted: body?.medication_boxes?.length ?? 0,
      };
      return { body: response };
    }
    void role;
    return undefined;
  }

  private reviewBoxTransfer(userId: string, originWarehouseId: string, rootBoxId: string, body: any): BoxTransferReview {
    this.requireAdmin(userId, originWarehouseId);
    const destinationWarehouseId = String(body?.destination_warehouse_id ?? '');
    if (!destinationWarehouseId || destinationWarehouseId === originWarehouseId) throw new HttpError(400, 'Invalid destination warehouse');
    this.requireAdmin(userId, destinationWarehouseId);
    const root = this.findBox(originWarehouseId, rootBoxId);
    const subtree = [root, ...this.descendants(root.id)];
    const boxIds = new Set(subtree.map((entry) => entry.id));
    const items = this.items.filter((entry) => entry.warehouse_id === originWarehouseId && boxIds.has(entry.box_id));
    const batches = this.batches.filter((entry) => entry.warehouse_id === originWarehouseId && boxIds.has(entry.target_box_id));
    const batchIds = new Set(batches.map((entry) => entry.id));
    const pendingCommands = Array.isArray(body?.pending_commands) ? body.pending_commands : [];
    const pendingCount = pendingCommands.length;
    const duplicateNames = this.boxes
      .filter((entry) => entry.warehouse_id === destinationWarehouseId && !entry.deleted_at && !entry.parent_box_id && entry.name === root.name)
      .map((entry) => entry.name);
    const blockers = pendingCount
      ? [{ code: 'pending_offline_commands', message: 'Sincroniza los comandos pendientes antes de trasladar.' }]
      : [];
    const photos = items.filter((entry) => entry.photo_url?.startsWith('/media/')).length;
    const unsavedDraftCount = this.drafts.filter((entry) => batchIds.has(entry.batch_id) && entry.status !== 'committed').length;
    return {
      origin_warehouse_id: originWarehouseId,
      destination_warehouse_id: destinationWarehouseId,
      destination_warehouse_name: this.warehouses.find((entry) => entry.id === destinationWarehouseId)?.name ?? 'Almacén',
      root_box_id: root.id,
      root_box_name: root.name,
      box_count: subtree.length,
      item_count: items.length,
      deleted_item_count: items.filter((entry) => !!entry.deleted_at).length,
      photo_count: photos,
      duplicate_top_level_names: duplicateNames,
      intake_batch_count: batches.length,
      unsaved_draft_count: unsavedDraftCount,
      pending_offline_command_count: pendingCount,
      arrival_parent_box_id: null,
      fingerprint: 'a'.repeat(64),
      blockers,
      blocked: blockers.length > 0,
    };
  }

  private reorganizationRoute(
    method: string,
    rest: string,
    warehouseId: string,
    body: any,
    userId: string,
  ): { status?: number; body: unknown } | undefined {
    this.requireAdmin(userId, warehouseId);
    const activePlan = () => this.reorganizationPlans.find((plan) => plan.warehouse_id === warehouseId && plan.status === 'active') ?? null;
    const serialize = (plan: ReorganizationPlan): ReorganizationPlan => {
      const byId = new Map(this.items.map((entry) => [entry.id, entry]));
      const toBox = (boxId: string) => {
        const target = this.boxes.find((entry) => entry.id === boxId);
        if (!target) throw new HttpError(404, 'Box not found');
        const path = this.pathOf(target.id);
        return { id: target.id, name: target.name, short_code: target.short_code, kind: target.kind, is_inbound: target.is_inbound, deleted_at: target.deleted_at, path: path.map((entry) => entry.name), path_ids: path.map((entry) => entry.id) };
      };
      const steps: ReorganizationStep[] = plan.steps.map((step) => {
        const item = byId.get(step.item_id);
        return {
          ...step,
          item: item ? { id: item.id, name: item.name, photo_url: item.photo_url, version: item.version, box_id: item.box_id, deleted_at: item.deleted_at } : null,
          source_box: toBox(step.source_box_id),
          destination_box: toBox(step.destination_box_id),
          current_box: item ? toBox(item.box_id) : null,
          current_version: item?.version ?? null,
        };
      });
      const pending = steps.filter((step) => step.status === 'pending');
      const active = steps.filter((step) => step.status === 'pending' || step.status === 'conflict');
      const groups = [...new Map(active.map((step) => [`${step.source_box_id}:${step.destination_box_id}`, step])).entries()].map(([id, first], index) => ({
        id,
        sequence: index + 1,
        source_box: first.source_box!,
        destination_box: first.destination_box!,
        steps: active.filter((step) => `${step.source_box_id}:${step.destination_box_id}` === id),
        requires_staging: false,
      }));
      const moved = steps.filter((step) => step.status === 'done').length;
      const omitted = steps.filter((step) => step.status === 'skipped' || step.status === 'resolved').length;
      const excluded = steps.filter((step) => step.status === 'excluded').length;
      const conflicts = steps.filter((step) => step.status === 'conflict').length;
      const remaining = pending.length + conflicts;
      const doneSequences = steps.filter((step) => step.status === 'done' && step.group_seq !== null).map((step) => step.group_seq!);
      return {
        ...plan,
        source_box: toBox(plan.source_box.id),
        destination_box: toBox(plan.destination_box.id),
        steps,
        groups,
        progress: { total_steps: steps.length, completed_steps: moved + omitted + excluded, remaining_steps: remaining, percent: steps.length ? Math.round(((steps.length - remaining) / steps.length) * 100) : 100 },
        summary: { total_steps: steps.length, moved_items: moved, omitted_items: omitted, excluded_items: excluded, pending_items: remaining, conflict_items: conflicts },
        can_undo: plan.status === 'active' && doneSequences.length > 0,
      };
    };

    if (rest === '/reorganization/suggestions' && method === 'GET') {
      return { body: this.reorganizationSuggestions(warehouseId) };
    }
    if (rest === '/reorganization/active' && method === 'GET') {
      const plan = activePlan();
      return { body: plan ? serialize(plan) : null };
    }
    if (rest === '/reorganization/plans' && method === 'POST') {
      const request = body as ReorganizationSuggestionPlanRequest;
      const existing = this.reorganizationPlans.find((candidate) =>
        candidate.warehouse_id === warehouseId && candidate.request_id === request.request_id,
      );
      if (existing) return { status: 201, body: serialize(existing) };
      if (activePlan()) throw new HttpError(409, 'Active reorganization exists');

      const suggestion = this.reorganizationSuggestions(warehouseId).suggestions.find(
        (candidate) => candidate.id === request.suggestion_id,
      );
      if (!suggestion) throw new HttpError(409, 'Suggestion changed');
      const itemById = new Map(this.items.map((entry) => [entry.id, entry]));
      const selectedItems = request.items.map((selection) => itemById.get(selection.item_id));
      if (
        selectedItems.some((selected) => !selected)
        || request.items.some((selection, index) => {
          const current = selectedItems[index];
          return !current
            || current.warehouse_id !== warehouseId
            || current.deleted_at !== null
            || current.version !== selection.version
            || current.box_id !== selection.box_id
            || !suggestion.items.some((candidate) => candidate.id === selection.item_id);
        })
      ) {
        throw new HttpError(409, 'Suggestion changed');
      }
      const destination = this.findBox(warehouseId, request.destination_box_id);
      if (destination.kind !== 'normal' || destination.is_inbound || destination.deleted_at !== null) {
        throw new HttpError(422, 'Invalid suggestion destination');
      }
      const movedItems = selectedItems.filter((selected) => selected!.box_id !== destination.id);
      if (!movedItems.length) throw new HttpError(422, 'No transfers selected');
      this.reorganizationSequence += 1;
      const sequence = this.reorganizationSequence;
      const source = this.findBox(warehouseId, movedItems[0]!.box_id);
      const sourceSummary = {
        id: source.id,
        name: source.name,
        short_code: source.short_code,
        kind: source.kind,
        is_inbound: source.is_inbound,
        deleted_at: source.deleted_at,
        path: this.pathOf(source.id).map((entry) => entry.name),
        path_ids: this.pathOf(source.id).map((entry) => entry.id),
      };
      const destinationPath = this.pathOf(destination.id);
      const destinationSummary = {
        id: destination.id,
        name: destination.name,
        short_code: destination.short_code,
        kind: destination.kind,
        is_inbound: destination.is_inbound,
        deleted_at: destination.deleted_at,
        path: destinationPath.map((entry) => entry.name),
        path_ids: destinationPath.map((entry) => entry.id),
      };
      const steps: ReorganizationStep[] = movedItems.map((selected, index) => {
        const current = selected!;
        const sourceBox = this.findBox(warehouseId, current.box_id);
        const sourcePath = this.pathOf(sourceBox.id);
        const stepSource = {
          id: sourceBox.id,
          name: sourceBox.name,
          short_code: sourceBox.short_code,
          kind: sourceBox.kind,
          is_inbound: sourceBox.is_inbound,
          deleted_at: sourceBox.deleted_at,
          path: sourcePath.map((entry) => entry.name),
          path_ids: sourcePath.map((entry) => entry.id),
        };
        return {
          id: `suggestion-step-${sequence}-${index + 1}`,
          item_id: current.id,
          source_box_id: current.box_id,
          destination_box_id: destination.id,
          item_version: current.version,
          status: 'pending',
          confirmation_id: null,
          group_seq: null,
          undo_id: null,
          conflict_reason: null,
          item: null,
          source_box: stepSource,
          destination_box: destinationSummary,
          current_box: stepSource,
          current_version: current.version,
        };
      });
      const plan: ReorganizationPlan = {
        id: `suggestion-plan-${sequence}`,
        warehouse_id: warehouseId,
        request_id: request.request_id,
        status: 'active',
        source_box: sourceSummary,
        destination_box: destinationSummary,
        version: 1,
        created_by: userId,
        closed_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        groups: [],
        steps,
        progress: { total_steps: steps.length, completed_steps: 0, remaining_steps: steps.length, percent: 0 },
        summary: { total_steps: steps.length, moved_items: 0, omitted_items: 0, excluded_items: 0, pending_items: steps.length, conflict_items: 0 },
        can_undo: false,
      };
      this.reorganizationPlans.push(plan);
      return { status: 201, body: serialize(plan) };
    }
    if (rest === '/reorganization/divisions' && method === 'POST') {
      if (activePlan()) throw new HttpError(409, 'Active reorganization exists');
      const source = this.findBox(warehouseId, body?.source_box_id);
      if (source.kind !== 'normal') throw new HttpError(422, 'Only normal boxes can be divided');
      const selected = Array.isArray(body?.item_ids) ? body.item_ids as string[] : [];
      if (selected.length > 200) throw new HttpError(422, 'Too many items');
      if (selected.some((id) => this.findItem(warehouseId, id).box_id !== source.id)) throw new HttpError(422, 'Items must be directly in source box');
      this.reorganizationSequence += 1;
      const sequence = this.reorganizationSequence;
      const created = box(`box-reorganization-${sequence}`, warehouseId, source.parent_box_id, body.name, `ORG${sequence}`, { physical_location: body.physical_location ?? null });
      this.boxes.push(created);
      const sourceSummary = { id: source.id, name: source.name, short_code: source.short_code, kind: source.kind, is_inbound: source.is_inbound, deleted_at: source.deleted_at, path: this.pathOf(source.id).map((entry) => entry.name), path_ids: this.pathOf(source.id).map((entry) => entry.id) };
      const destinationPath = this.pathOf(created.id);
      const destinationSummary = { id: created.id, name: created.name, short_code: created.short_code, kind: created.kind, is_inbound: created.is_inbound, deleted_at: created.deleted_at, path: destinationPath.map((entry) => entry.name), path_ids: destinationPath.map((entry) => entry.id) };
      const plan: ReorganizationPlan = {
        id: `reorganization-${sequence}`,
        warehouse_id: warehouseId,
        request_id: body.request_id,
        status: 'active',
        source_box: sourceSummary,
        destination_box: destinationSummary,
        version: 1,
        created_by: userId,
        closed_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        groups: [],
        steps: selected.map((itemId, index) => ({
          id: `reorganization-step-${sequence}-${index + 1}`,
          item_id: itemId,
          source_box_id: source.id,
          destination_box_id: created.id,
          item_version: this.findItem(warehouseId, itemId).version,
          status: 'pending',
          confirmation_id: null,
          group_seq: null,
          undo_id: null,
          conflict_reason: null,
          item: null,
          source_box: sourceSummary,
          destination_box: destinationSummary,
          current_box: sourceSummary,
          current_version: this.findItem(warehouseId, itemId).version,
        })),
        progress: { total_steps: selected.length, completed_steps: 0, remaining_steps: selected.length, percent: 0 },
        summary: { total_steps: selected.length, moved_items: 0, omitted_items: 0, excluded_items: 0, pending_items: selected.length, conflict_items: 0 },
        can_undo: false,
      };
      this.reorganizationPlans.push(plan);
      return { status: 201, body: serialize(plan) };
    }
    let match = rest.match(/^\/reorganization\/plans\/([^/]+)(.*)$/);
    if (!match) return undefined;
    const plan = this.reorganizationPlans.find((candidate) => candidate.id === match![1] && candidate.warehouse_id === warehouseId);
    if (!plan) throw new HttpError(404, 'Plan not found');
    const action = match[2];
    if (!action && method === 'GET') return { body: serialize(plan) };
    if (action === '/cancel' && method === 'POST') { plan.status = 'cancelled'; plan.updated_at = new Date().toISOString(); return { body: serialize(plan) }; }
    if (action === '/close' && method === 'POST') {
      const view = serialize(plan);
      if (view.progress.remaining_steps > 0) throw new HttpError(409, 'Plan still has unresolved steps');
      plan.status = 'completed'; plan.closed_by = userId; plan.updated_at = new Date().toISOString();
      return { body: serialize(plan) };
    }
    if (action === '/confirmations' && method === 'POST') {
      const key = `${plan.id}:${body.confirmation_id}`;
      const previous = this.reorganizationConfirmationResults.get(key);
      if (previous) return { body: { ...previous, idempotent_replay: true, plan: serialize(plan) } };
      const applied: string[] = [];
      const conflicts: string[] = [];
      const pendingIds: string[] = [];
      const selectedIds = new Set(body.selected_step_ids ?? []);
      const selectedSteps = plan.steps.filter((step) => selectedIds.has(step.id) && step.status === 'pending');
      const forceConflict = selectedSteps.length > 0 && !plan.steps.some((step) => Boolean(step.conflict_reason));
      this.reorganizationSequence += 1;
      const groupSeq = this.reorganizationSequence;
      for (const step of selectedSteps) {
        const item = this.findItem(warehouseId, step.item_id, true);
        if (forceConflict || item.deleted_at || item.box_id !== step.source_box_id || item.version !== step.item_version) {
          step.status = 'conflict';
          step.conflict_reason = 'El artículo cambió desde que se creó el plan.';
          conflicts.push(step.id);
          continue;
        }
        item.box_id = step.destination_box_id;
        item.version += 1;
        step.status = 'done';
        step.item_version = item.version;
        step.confirmation_id = body.confirmation_id;
        step.group_seq = groupSeq;
        applied.push(step.id);
      }
      for (const step of plan.steps) if (step.status === 'pending' && !selectedIds.has(step.id)) pendingIds.push(step.id);
      const result: ReorganizationConfirmationResult = { confirmation_id: body.confirmation_id, applied_step_ids: applied, conflict_step_ids: conflicts, pending_step_ids: pendingIds, idempotent_replay: false, plan: serialize(plan) };
      this.reorganizationConfirmationResults.set(key, result);
      return { body: result };
    }
    match = action.match(/^\/confirmations\/([^/]+)$/);
    if (match && method === 'GET') {
      const result = this.reorganizationConfirmationResults.get(`${plan.id}:${decodeURIComponent(match[1])}`);
      if (!result) throw new HttpError(404, 'Confirmation not found');
      return { body: { confirmation_id: result.confirmation_id, status: 'applied', result: { ...result, plan: serialize(plan) } } satisfies ReorganizationConfirmationStatus };
    }
    if (action === '/undo' && method === 'POST') {
      const latestSeq = Math.max(0, ...plan.steps.filter((step) => step.status === 'done').map((step) => step.group_seq ?? 0));
      const restored: string[] = [];
      const conflictIds: string[] = [];
      for (const step of plan.steps.filter((entry) => entry.status === 'done' && entry.group_seq === latestSeq)) {
        const item = this.findItem(warehouseId, step.item_id, true);
        if (item.box_id === step.destination_box_id && item.version === step.item_version) {
          item.box_id = step.source_box_id;
          item.version += 1;
          step.status = 'pending';
          step.item_version = item.version;
          step.group_seq = null;
          step.confirmation_id = null;
          restored.push(step.id);
        } else { step.status = 'conflict'; step.conflict_reason = 'El artículo cambió después del traslado.'; conflictIds.push(step.id); }
      }
      const result: ReorganizationUndoResult = { undo_id: body.undo_id, restored_step_ids: restored, conflict_step_ids: conflictIds, idempotent_replay: false, plan: serialize(plan) };
      return { body: result };
    }
    match = action.match(/^\/steps\/([^/]+)$/);
    if (match && method === 'PATCH') {
      const step = plan.steps.find((entry) => entry.id === match![1]);
      if (!step) throw new HttpError(404, 'Step not found');
      if (body.action === 'skip') step.status = 'skipped';
      else if (body.action === 'exclude') step.status = 'excluded';
      else if (body.action === 'accept_location') step.status = 'resolved';
      else if (body.action === 'retarget') {
        const destination = this.findBox(warehouseId, body.destination_box_id);
        if (destination.kind !== 'normal' || destination.is_inbound) throw new HttpError(422, 'Invalid destination');
        step.destination_box_id = destination.id;
        step.status = 'pending';
        step.conflict_reason = null;
        const item = this.findItem(warehouseId, step.item_id, true);
        step.source_box_id = item.box_id;
        step.item_version = item.version;
      }
      return { body: serialize(plan) };
    }
    return undefined;
  }

  private reorganizationSuggestions(warehouseId: string): ReorganizationSuggestionsResponse {
    const empty: ReorganizationSuggestionsResponse = { suggestions: [], vocabulary_version: '1' };
    if (!this.suggestionsAvailable || warehouseId !== CASA) return empty;
    const candidateIds = ['item-taladro', 'item-destornilladores', 'item-alargador'];
    const selected = candidateIds
      .map((id) => this.items.find((entry) => entry.id === id))
      .filter((entry): entry is ItemRecord => Boolean(
        entry
        && entry.warehouse_id === warehouseId
        && entry.deleted_at === null
        && this.boxes.some((target) => target.id === entry.box_id && target.kind === 'normal' && target.deleted_at === null),
      ));
    if (selected.length < 2) return empty;

    const toSummary = (boxId: string) => {
      const target = this.findBox(warehouseId, boxId);
      const path = this.pathOf(target.id);
      return {
        id: target.id,
        name: target.name,
        short_code: target.short_code,
        kind: target.kind,
        is_inbound: target.is_inbound,
        deleted_at: target.deleted_at,
        path: path.map((entry) => entry.name),
        path_ids: path.map((entry) => entry.id),
      };
    };
    const destination = selected.find((entry) => entry.box_id === 'box-herramientas') ?? selected[0]!;
    const items = selected.map((entry) => ({
      id: entry.id,
      name: entry.name,
      version: entry.version,
      box: toSummary(entry.box_id),
      evidence_terms: entry.id === 'item-alargador'
        ? ['eléctrico', 'etiqueta compartida']
        : ['bricolaje', 'etiqueta compartida'],
    }));
    const transfers = selected.filter((entry) => entry.box_id !== destination.box_id).length;
    const boxesToOpen = new Set(
      selected.filter((entry) => entry.box_id !== destination.box_id).map((entry) => entry.box_id),
    ).size;
    const suggestion: ReorganizationSuggestion = {
      id: 'suggestion-tools',
      items,
      destination_box: toSummary(destination.box_id),
      reasons: ['Etiquetas compartidas: bricolaje y eléctrico', 'Tarea relacionada: reparaciones domésticas'],
      confidence: 'Alta',
      transfers,
      boxes_to_open: boxesToOpen,
    };
    return { suggestions: [suggestion], vocabulary_version: '1' };
  }

  private settingsRoute(
    method: string,
    path: string,
    query: URLSearchParams,
    body: any,
    userId: string,
  ): { status?: number; body: unknown } | undefined {
    const warehouseId = query.get('warehouse_id') ?? '';
    if (path.startsWith('/settings/llm/reprocess-item/') && method === 'POST') {
      const itemId = path.split('/').pop()!;
      this.requireMember(userId, warehouseId);
      const target = this.findItem(warehouseId, itemId);
      target.tags = Array.from(new Set([...target.tags, 'revisado']));
      const response: LLMReprocessResponse = {
        message: 'Reprocessed',
        item_id: itemId,
        processed_fields: ['tags'],
        tags: target.tags,
        aliases: target.aliases,
      };
      return { body: response };
    }
    this.requireAdmin(userId, warehouseId);
    if (path === '/settings/smtp') {
      const current = this.smtp[warehouseId] ?? {
        warehouse_id: warehouseId,
        host: null,
        port: 587,
        username: null,
        encryption_mode: 'starttls',
        from_address: null,
        from_name: null,
        has_password: false,
        password_masked: null,
      };
      if (method === 'GET') return { body: current };
      if (method === 'PUT') {
        const next: SMTPSettings = {
          ...current,
          ...pick(body, ['host', 'port', 'username', 'encryption_mode', 'from_address', 'from_name']),
          has_password: current.has_password || !!body?.password,
          password_masked: current.has_password || body?.password ? '********' : null,
        };
        this.smtp[warehouseId] = next;
        return { body: next };
      }
    }
    if (path === '/settings/smtp/test' && method === 'POST') return { body: { message: `Email de prueba enviado a ${body?.to_email}` } };
    if (path === '/settings/medication-expiry') {
      const currentSmtp = this.smtp[warehouseId];
      const current: MedicationExpirySettings = this.medicationExpiry[warehouseId] ?? {
        warehouse_id: warehouseId,
        day_of_month: 1,
        hour_of_day: 2,
        max_attempts: 3,
        exhausted_deliveries: 0,
        exhausted_failure_categories: [],
        smtp_configured: !!(
          currentSmtp?.host &&
          currentSmtp.from_address &&
          (!currentSmtp.username || currentSmtp.has_password)
        ),
        updated_by: null,
      };
      if (method === 'GET') return { body: current };
      if (method === 'PUT') {
        const next: MedicationExpirySettings = {
          ...current,
          day_of_month: body?.day_of_month ?? current.day_of_month,
          hour_of_day: body?.hour_of_day ?? current.hour_of_day,
          max_attempts: body?.max_attempts ?? current.max_attempts,
        };
        this.medicationExpiry[warehouseId] = next;
        return { body: next };
      }
    }
    if (path === '/settings/llm') {
      const current: LLMSettings = this.llm[warehouseId] ?? {
        warehouse_id: warehouseId,
        provider: 'gemini',
        language: 'es',
        model_priority: ['gemini-3.1-flash-lite', 'gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'],
        intake_parallelism: 4,
        auto_tags_enabled: true,
        auto_alias_enabled: true,
        has_api_key: false,
        api_key_value: null,
      };
      if (method === 'GET') return { body: current };
      if (method === 'PUT') {
        const next: LLMSettings = {
          ...current,
          ...pick(body, ['provider', 'language', 'model_priority', 'intake_parallelism', 'auto_tags_enabled', 'auto_alias_enabled']),
          has_api_key: current.has_api_key || !!body?.api_key,
          api_key_value: body?.api_key ?? current.api_key_value,
        };
        this.llm[warehouseId] = next;
        return { body: next };
      }
    }
    return undefined;
  }

  // ---------------------------------------------------------------- domain

  private login(body: any): TokenResponse {
    const user = this.users.find((candidate) => candidate.email === String(body?.email ?? '').toLowerCase());
    if (!user || user.password !== body?.password) throw new HttpError(401, 'Invalid credentials');
    return { access_token: `access-${user.id}`, refresh_token: `refresh-${user.id}`, token_type: 'bearer' };
  }

  private signup(body: any): UserResponse {
    const email = String(body?.email ?? '').toLowerCase();
    if (this.users.some((candidate) => candidate.email === email)) throw new HttpError(400, 'Email already registered');
    const created: UserRecord = {
      id: `u-${this.nextId()}`,
      email,
      display_name: body?.display_name ?? null,
      default_warehouse_id: null,
      password: body?.password,
    };
    this.users.push(created);
    return publicUser(created);
  }

  private requireMember(userId: string, warehouseId: string): WarehouseRole {
    const membership = this.memberships.find((entry) => entry.user_id === userId && entry.warehouse_id === warehouseId);
    if (!membership) {
      if (!this.warehouses.some((entry) => entry.id === warehouseId)) throw new HttpError(404, 'Warehouse not found');
      throw new HttpError(403, 'Not a member of this warehouse');
    }
    return membership.role;
  }

  private requireAdmin(userId: string, warehouseId: string): void {
    if (this.requireMember(userId, warehouseId) !== 'administrator') throw new HttpError(403, 'Administrator role required');
  }

  /** Same order and content rules as backend/app/services/inventory_report.py. */
  inventoryReport(warehouseId: string, query: URLSearchParams, userId: string): InventoryReport {
    const boxes = this.boxes.filter((entry) => entry.warehouse_id === warehouseId && !entry.deleted_at);
    const byId = new Map(boxes.map((entry) => [entry.id, entry]));
    const boxId = query.get('box_id');
    const includeSubboxes = query.get('include_subboxes') !== 'false';
    const scopeBox = boxId ? byId.get(boxId) : undefined;
    if (boxId && !scopeBox) throw new HttpError(404, 'Box not found');
    const key = (entry: { name: string; is_inbound?: boolean }) => `${entry.is_inbound ? 0 : 1}${normalizeSearchText(entry.name)}`;
    const byKey = <T extends { name: string; is_inbound?: boolean }>(a: T, b: T) => key(a).localeCompare(key(b), 'es');
    const path = (id: string): string[] => {
      const node = byId.get(id);
      return node ? [...(node.parent_box_id ? path(node.parent_box_id) : []), node.name] : [];
    };
    const ordered: Array<{ box: Box; depth: number }> = [];
    const visit = (node: Box, depth: number, recurse: boolean) => {
      ordered.push({ box: node, depth });
      if (!recurse) return;
      boxes.filter((child) => child.parent_box_id === node.id).sort(byKey).forEach((child) => visit(child, depth + 1, true));
    };
    if (scopeBox) visit(scopeBox, 0, includeSubboxes);
    else boxes.filter((entry) => !entry.parent_box_id || !byId.has(entry.parent_box_id)).sort(byKey).forEach((root) => visit(root, 0, true));

    let itemCount = 0;
    let totalUnits = 0;
    const reportBoxes: InventoryReportBox[] = ordered.map(({ box: node, depth }) => {
      const items = this.items
        .filter((entry) => entry.box_id === node.id && !entry.deleted_at)
        .sort(byKey)
        .map((entry) => {
          itemCount += 1;
          totalUnits += entry.stock;
          return {
            id: entry.id,
            name: entry.name,
            description: entry.description,
            highlight_note: entry.highlight_note,
            photo_url: entry.photo_url,
            tags: entry.tags,
            stock: entry.stock,
            created_at: entry.created_at,
            updated_at: entry.updated_at,
            medication_boxes: this.medicationBoxes
              .filter((physical) => physical.item_id === entry.id && physical.removed_at === null)
              .sort((a, b) => a.expiry_year - b.expiry_year || a.expiry_month - b.expiry_month)
              .map(({ id, expiry_month, expiry_year, content_level }) => ({ id, expiry_month, expiry_year, content_level })),
          };
        });
      return { id: node.id, name: node.name, path: path(node.id), depth, kind: node.kind, is_inbound: node.is_inbound, items };
    });
    const user = this.users.find((entry) => entry.id === userId)!;
    return {
      generated_at: '2026-12-22T09:15:00.000Z',
      generated_by: user.display_name || user.email,
      warehouse: { id: warehouseId, name: this.warehouses.find((entry) => entry.id === warehouseId)!.name },
      scope: scopeBox
        ? {
            kind: 'box',
            include_subboxes: includeSubboxes,
            box: { id: scopeBox.id, name: scopeBox.name, path: path(scopeBox.id), short_code: scopeBox.short_code, qr_token: scopeBox.qr_token, kind: scopeBox.kind },
          }
        : { kind: 'warehouse', box: null, include_subboxes: true },
      summary: { box_count: reportBoxes.length, item_count: itemCount, total_units: totalUnits },
      boxes: reportBoxes,
    };
  }

  roleOf(userId: string, warehouseId: string): WarehouseRole | null {
    return this.memberships.find((entry) => entry.user_id === userId && entry.warehouse_id === warehouseId)?.role ?? null;
  }

  private warehousesFor(userId: string): Warehouse[] {
    return this.memberships
      .filter((entry) => entry.user_id === userId)
      .map((membership) => {
        const warehouse = this.warehouses.find((entry) => entry.id === membership.warehouse_id)!;
        return { ...warehouse, role: membership.role, membership_created_at: membership.created_at };
      });
  }

  private overviewFor(userId: string): WarehouseOverview[] {
    return this.warehousesFor(userId).map((warehouse) => {
      const items = this.items.filter((entry) => entry.warehouse_id === warehouse.id && !entry.deleted_at);
      const members = this.membersOf(warehouse.id);
      return {
        ...warehouse,
        active_item_count: items.length,
        stock_unit_count: items.reduce((total, entry) => total + entry.stock, 0),
        active_box_count: this.boxes.filter((entry) => entry.warehouse_id === warehouse.id && !entry.deleted_at).length,
        open_batch_count: this.batches.filter((entry) => entry.warehouse_id === warehouse.id && entry.status !== 'committed').length,
        member_count: members.length,
        members: members.map(({ user_id, display_name, email, role }) => ({ user_id, display_name, email, role })),
      };
    });
  }

  /** `GET /warehouses/{id}/activity`: group, person and element filters, `before` cursor and labels. */
  private activityPage(warehouseId: string, query: URLSearchParams, userId: string): ActivityEvent[] {
    // As the backend: members' emails only label events for administrators.
    const isAdmin = this.memberships.some((entry) => entry.warehouse_id === warehouseId && entry.user_id === userId && entry.role === 'administrator');
    const limit = Math.min(Math.max(Number(query.get('limit') ?? 50), 1), 200);
    const group = query.get('event_group');
    if (group && !ACTIVITY_GROUP_TYPES[group]) throw new HttpError(422, 'Invalid event_group');
    let events = this.activity.filter((entry) => entry.warehouse_id === warehouseId);
    const before = query.get('before');
    if (before) {
      const index = events.findIndex((entry) => entry.id === before);
      if (index < 0) throw new HttpError(400, 'Invalid activity cursor');
      events = events.slice(index + 1);
    }
    if (group) events = events.filter((entry) => ACTIVITY_GROUP_TYPES[group].includes(entry.event_type));
    const actor = query.get('actor_user_id');
    if (actor) events = events.filter((entry) => entry.actor_user_id === actor);
    const entity = query.get('entity_id');
    if (entity) events = events.filter((entry) => entry.entity_id === entity);
    return events.slice(0, limit).map((entry) => {
      const user = this.users.find((candidate) => candidate.id === entry.actor_user_id);
      const named = this.items.find((candidate) => candidate.id === entry.entity_id) ?? this.boxes.find((candidate) => candidate.id === entry.entity_id);
      const metaName = typeof entry.metadata['name'] === 'string' ? (entry.metadata['name'] as string) : null;
      return { ...entry, actor_display_name: user ? user.display_name || (isAdmin ? user.email : null) : null, entity_label: named?.name ?? metaName };
    });
  }

  private membersOf(warehouseId: string): WarehouseMember[] {
    return this.memberships
      .filter((entry) => entry.warehouse_id === warehouseId)
      .map((membership) => {
        const user = this.users.find((entry) => entry.id === membership.user_id)!;
        return {
          user_id: user.id,
          warehouse_id: warehouseId,
          email: user.email,
          display_name: user.display_name,
          role: membership.role,
          created_at: membership.created_at,
        };
      });
  }

  private createWarehouse(userId: string, body: any): Warehouse {
    const created: WarehouseRecord = { id: `wh-${this.nextId()}`, name: body?.name, created_by: userId, created_at: new Date().toISOString() };
    this.warehouses.push(created);
    this.memberships.push({ warehouse_id: created.id, user_id: userId, role: 'administrator', created_at: created.created_at });
    this.boxes.push(box(`box-${this.nextId()}`, created.id, null, 'Entrada', `ENT${this.idCounter}`, { is_inbound: true }));
    return { ...created, role: 'administrator' };
  }

  private acceptInvite(userId: string, token: string): { message: string; warehouse_id: string } {
    if (token === 'expired-invite') throw new HttpError(400, 'Invite expired or already used');
    if (token === 'other-email-invite') throw new HttpError(403, 'Invite belongs to another email');
    if (token !== 'valid-invite') throw new HttpError(404, 'Invite not found');
    if (!this.memberships.some((entry) => entry.user_id === userId && entry.warehouse_id === TRASTERO)) {
      this.memberships.push({ warehouse_id: TRASTERO, user_id: userId, role: 'contributor', created_at: new Date().toISOString() });
    }
    return { message: 'Invite accepted', warehouse_id: TRASTERO };
  }

  private resolveBox(userId: string, identifier: string, byQr: boolean): BoxByQrLookup {
    const target = this.boxes.find(
      (entry) => !entry.deleted_at && (entry.qr_token === identifier || (!byQr && entry.short_code.toLowerCase() === identifier.toLowerCase())),
    );
    if (!target) throw new HttpError(404, 'Box not found');
    this.requireMember(userId, target.warehouse_id);
    return {
      box_id: target.id,
      warehouse_id: target.warehouse_id,
      short_code: target.short_code,
      name: target.name,
      kind: target.kind,
    };
  }

  private findBox(warehouseId: string, boxId: string, includeDeleted = false): Box {
    const target = this.boxes.find((entry) => entry.id === boxId && entry.warehouse_id === warehouseId);
    if (!target || (!includeDeleted && target.deleted_at)) throw new HttpError(404, 'Box not found');
    return target;
  }

  private findItem(warehouseId: string, itemId: string, includeDeleted = false): ItemRecord {
    const target = this.items.find((entry) => entry.id === itemId && entry.warehouse_id === warehouseId);
    if (!target || (!includeDeleted && target.deleted_at)) throw new HttpError(404, 'Item not found');
    return target;
  }

  private descendants(boxId: string): Box[] {
    const children = this.boxes.filter((entry) => entry.parent_box_id === boxId && !entry.deleted_at);
    return children.flatMap((child) => [child, ...this.descendants(child.id)]);
  }

  private pathOf(boxId: string): Box[] {
    const path: Box[] = [];
    let current = this.boxes.find((entry) => entry.id === boxId);
    while (current) {
      path.unshift(current);
      current = current.parent_box_id ? this.boxes.find((entry) => entry.id === current!.parent_box_id) : undefined;
    }
    return path;
  }

  private itemView(record: ItemRecord): Item {
    const path = this.pathOf(record.box_id);
    return { ...record, box_path: path.map((entry) => entry.name), box_is_inbound: !!path.at(-1)?.is_inbound };
  }

  private refreshMedicationItem(itemId: string): void {
    const target = this.items.find((entry) => entry.id === itemId)!;
    const available = this.medicationBoxes.filter((entry) => entry.item_id === itemId && entry.removed_at === null)
      .sort((a, b) => a.expiry_year - b.expiry_year || a.expiry_month - b.expiry_month || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    target.stock = available.length;
    target.next_expiry = available.length ? `${String(available[0].expiry_month).padStart(2, '0')}/${available[0].expiry_year}` : null;
    target.version += 1;
  }

  private listItems(warehouseId: string, query: URLSearchParams): Item[] {
    const q = normalizeSearchText(query.get('q') ?? '');
    const tag = query.get('tag');
    return this.items
      .filter((entry) => entry.warehouse_id === warehouseId)
      .filter((entry) => (query.get('include_deleted') === 'true' ? true : !entry.deleted_at))
      .filter((entry) => !tag || entry.tags.includes(tag))
      .filter((entry) => query.get('favorites_only') !== 'true' || entry.is_favorite)
      .filter((entry) => query.get('stock_zero') !== 'true' || entry.stock === 0)
      .filter((entry) => !query.has('with_photo') || (query.get('with_photo') === 'true') === !!entry.photo_url)
      .filter((entry) => !q || normalizeSearchText([entry.name, entry.description ?? '', entry.highlight_note ?? '', ...entry.tags, ...entry.aliases].join(' ')).includes(q))
      .map((entry) => this.itemView(entry));
  }

  private boxItems(warehouseId: string, boxId: string, q: string): BoxItem[] {
    this.findBox(warehouseId, boxId);
    const ids = new Set([boxId, ...this.descendants(boxId).map((entry) => entry.id)]);
    return this.items
      .filter((entry) => entry.warehouse_id === warehouseId && !entry.deleted_at && ids.has(entry.box_id))
      .filter((entry) => {
        const needle = normalizeSearchText(q.trim());
        const path = this.pathOf(entry.box_id).map((part) => part.name).join(' ');
        return !needle || normalizeSearchText([entry.name, entry.description ?? '', entry.highlight_note ?? '', ...entry.tags, ...entry.aliases, path].join(' ')).includes(needle);
      })
      .map((entry) => this.itemView(entry))
      .map((entry) => ({ ...entry, box_path_ids: this.pathOf(entry.box_id).map((part) => part.id) }));
  }

  private tree(warehouseId: string, includeDeleted: boolean): BoxTreeNode[] {
    const visible = (entry: Box) => entry.warehouse_id === warehouseId && (includeDeleted || !entry.deleted_at);
    const nodes: BoxTreeNode[] = [];
    const walk = (parentId: string | null, level: number) => {
      for (const entry of this.boxes.filter((candidate) => visible(candidate) && candidate.parent_box_id === parentId)) {
        const descendants = this.descendants(entry.id);
        const ids = new Set([entry.id, ...descendants.map((d) => d.id)]);
        nodes.push({
          box: entry,
          level,
          total_items_recursive: this.items.filter((candidate) => ids.has(candidate.box_id) && !candidate.deleted_at).length,
          total_boxes_recursive: descendants.length,
        });
        walk(entry.id, level + 1);
      }
    };
    walk(null, 0);
    return nodes;
  }

  private tagCloud(warehouseId: string): TagCloudEntry[] {
    const counts = new Map<string, number>();
    for (const entry of this.items.filter((candidate) => candidate.warehouse_id === warehouseId && !candidate.deleted_at)) {
      for (const tag of entry.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
  }

  private draftsOf(batchId: string): IntakeDraft[] {
    return this.drafts.filter((entry) => entry.batch_id === batchId).sort((a, b) => a.position - b.position);
  }

  private batchDetail(target: IntakeBatch): IntakeBatchDetail {
    return { batch: target, drafts: this.draftsOf(target.id) };
  }

  private refreshBatch(target: IntakeBatch): void {
    const drafts = this.draftsOf(target.id);
    const counts: Record<string, number> = { uploaded: 0, processing: 0, ready: 0, review: 0, error: 0, rejected: 0, committed: 0 };
    for (const entry of drafts) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
    target.status_counts = counts;
    target.total_count = drafts.length;
    target.processed_count = drafts.filter((entry) => entry.status !== 'uploaded' && entry.status !== 'processing').length;
    target.committed_count = counts['committed'] ?? 0;
    target.status = drafts.length > 0 && counts['committed'] === drafts.length ? 'committed' : drafts.length ? 'review' : 'drafting';
    target.updated_at = new Date().toISOString();
  }

  private openConflicts(warehouseId: string): SyncConflict[] {
    return this.conflicts.filter((entry) => entry.warehouse_id === warehouseId && entry.status === 'open');
  }

  private push(userId: string, body: any) {
    const warehouseId = body?.warehouse_id;
    this.requireMember(userId, warehouseId);
    const applied: string[] = [];
    const conflicts: SyncConflict[] = [];
    for (const command of body?.commands ?? []) {
      this.pushed.push(command);
      const target = this.items.find((entry) => entry.id === command.entity_id);
      if (target && command.type === 'stock.adjust') target.stock = Math.max(0, target.stock + Number(command.payload?.delta ?? 0));
      if (target && command.type === 'stock.set') {
        if (target.stock !== Number(command.payload?.expected_stock)) {
          const conflict: SyncConflict = {
            id: `conflict-${this.nextId()}`,
            warehouse_id: warehouseId,
            command_id: command.command_id,
            entity_type: 'stock',
            entity_id: target.id,
            base_version: null,
            server_version: null,
            client_payload: command.payload,
            status: 'open',
            created_at: new Date().toISOString(),
            resolved_at: null,
          };
          this.conflicts.push(conflict);
          conflicts.push(conflict);
          continue;
        }
        target.stock = Number(command.payload?.target_stock ?? target.stock);
      }
      if (target && command.type === 'item.favorite') target.is_favorite = true;
      if (target && command.type === 'item.unfavorite') target.is_favorite = false;
      applied.push(command.command_id);
      this.seq += 1;
    }
    return { applied_command_ids: applied, skipped_command_ids: [], conflicts, last_seq: this.seq };
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }
}

// ---------------------------------------------------------------- builders

function publicUser({ password: _password, ...user }: UserRecord): UserResponse {
  return user;
}

function pick<T extends object>(source: T | null | undefined, keys: string[]): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    if (source && key in source) result[key] = (source as Record<string, unknown>)[key];
  }
  return result as Partial<T>;
}

function box(id: string, warehouseId: string, parentId: string | null, name: string, shortCode: string, overrides: Partial<Box> = {}): Box {
  return {
    id,
    warehouse_id: warehouseId,
    parent_box_id: parentId,
    name,
    description: null,
    physical_location: null,
    short_code: shortCode,
    qr_token: `qr-${id}`,
    is_inbound: false,
    kind: 'normal',
    version: 1,
    created_at: T0,
    updated_at: T0,
    deleted_at: null,
    ...overrides,
  };
}

function item(id: string, warehouseId: string, boxId: string, name: string, overrides: Partial<ItemRecord> = {}): ItemRecord {
  return {
    id,
    warehouse_id: warehouseId,
    box_id: boxId,
    name,
    description: null,
    highlight_note: null,
    photo_url: null,
    tags: [],
    aliases: [],
    version: 1,
    created_at: T0,
    updated_at: T0,
    deleted_at: null,
    stock: 1,
    box_kind: 'normal',
    next_expiry: null,
    is_favorite: false,
    ...overrides,
  };
}

function batch(
  id: string,
  warehouseId: string,
  boxId: string,
  boxName: string,
  name: string | null,
  status: IntakeBatch['status'],
  overrides: Partial<IntakeBatch> = {},
): IntakeBatch {
  return {
    id,
    warehouse_id: warehouseId,
    target_box_id: boxId,
    target_box_name: boxName,
    target_box_kind: 'normal',
    created_by: 'u-ana',
    name,
    status,
    total_count: 0,
    processed_count: 0,
    committed_count: 0,
    started_at: null,
    finished_at: null,
    created_at: daysAgo(2),
    updated_at: daysAgo(1),
    status_counts: { uploaded: 0, processing: 0, ready: 1, review: 0, error: 1, rejected: 0, committed: 1 },
    ...overrides,
  };
}

function draft(id: string, batchId: string, position: number, status: IntakeDraft['status'], overrides: Partial<IntakeDraft> = {}): IntakeDraft {
  return {
    id,
    warehouse_id: CASA,
    batch_id: batchId,
    photo_url: `/media/${CASA}/intake/${id}.png`,
    status,
    position,
    name: null,
    description: null,
    highlight_note: null,
    tags: [],
    aliases: [],
    confidence: 0.9,
    warnings: [],
    llm_used: true,
    error_message: null,
    processing_attempts: 1,
    quantity: 1,
    medication_boxes: [],
    is_complete: true,
    can_save: status === 'ready',
    committed_quantity: 0,
    created_item_id: null,
    created_at: daysAgo(2),
    updated_at: daysAgo(1),
    ...overrides,
  };
}

function event(
  id: string,
  warehouseId: string,
  actor: string,
  type: string,
  entityType: string,
  entityId: string,
  createdAt: string,
  metadata: Record<string, unknown> = {},
): ActivityEvent {
  return {
    id,
    warehouse_id: warehouseId,
    actor_user_id: actor,
    event_type: type,
    entity_type: entityType,
    entity_id: entityId,
    metadata,
    created_at: createdAt,
  };
}

/** Mirrors `ACTIVITY_EVENT_GROUPS` in `backend/app/services/activity.py`. */
const ACTIVITY_GROUP_TYPES: Record<string, string[]> = {
  stock: ['stock.adjusted'],
  create: ['item.created', 'box.created'],
  move: ['item.moved', 'items.batch.move'],
  edit: ['item.updated', 'items.batch.favorite', 'items.batch.unfavorite', 'llm.reprocess.item'],
  trash: ['item.deleted', 'item.restored', 'box.deleted', 'box.restored', 'items.batch.delete'],
  batch: ['intake.batch.committed'],
  admin: ['warehouse.created', 'settings.smtp.updated', 'settings.llm.updated', 'member.role_changed', 'member.removed', 'invite.created', 'invite.accepted'],
};
