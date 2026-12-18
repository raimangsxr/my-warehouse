import { IntakeBatch, IntakeDraft, IntakeDraftStatus } from '../services/intake.service';

/** What the review shows for each draft status. */
export type DraftUiStatus = 'processing' | 'ready' | 'review' | 'unidentified' | 'saved';
/** The status filter chips: every UI status plus «Todos». */
export type DraftFilter = 'all' | DraftUiStatus;
/** Whether saving now commits everything pending, part of it, or nothing. */
export type SaveMode = 'none' | 'partial' | 'complete';

const UI_STATUS: Record<IntakeDraftStatus, DraftUiStatus> = {
  uploaded: 'processing',
  processing: 'processing',
  ready: 'ready',
  review: 'review',
  error: 'unidentified',
  rejected: 'unidentified',
  committed: 'saved',
};

export const UI_STATUS_LABEL: Record<DraftUiStatus, string> = {
  processing: 'Procesando',
  ready: 'Listo',
  review: 'Revisar',
  unidentified: 'Sin identificar',
  saved: 'Guardado',
};

/** Chips in display order, with their (plural) labels. */
export const FILTERS: ReadonlyArray<{ id: DraftFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'processing', label: 'Procesando' },
  { id: 'ready', label: 'Listos' },
  { id: 'review', label: 'Revisar' },
  { id: 'unidentified', label: 'Sin identificar' },
  { id: 'saved', label: 'Guardados' },
];

export function uiStatusOf(
  draft: Pick<IntakeDraft, 'status'> & Partial<Pick<IntakeDraft, 'can_save'>>
): DraftUiStatus {
  if (draft.status === 'ready' && draft.can_save === false) return 'review';
  return UI_STATUS[draft.status] ?? 'unidentified';
}

export type StatusCounts = Record<DraftFilter, number>;

export function countByStatus(
  drafts: ReadonlyArray<Pick<IntakeDraft, 'status'> & Partial<Pick<IntakeDraft, 'can_save'>>>
): StatusCounts {
  const counts: StatusCounts = { all: drafts.length, processing: 0, ready: 0, review: 0, unidentified: 0, saved: 0 };
  for (const draft of drafts) counts[uiStatusOf(draft)] += 1;
  return counts;
}

/** The same per-status counts from a batch summary (`status_counts`), for the batch list. */
export function countBatchSummary(batch: Pick<IntakeBatch, 'status_counts'>): StatusCounts {
  const raw = batch.status_counts || {};
  const drafts = (Object.keys(UI_STATUS) as IntakeDraftStatus[]).flatMap((status) => Array.from({ length: raw[status] || 0 }, () => ({ status })));
  return countByStatus(drafts);
}

export interface SaveSummary {
  /** Drafts not yet saved and not rejected. */
  pending: number;
  /** Drafts the API currently considers saveable. */
  ready: number;
  /** Pending drafts that stay in the batch: processing, to review or unidentified. */
  attention: number;
  mode: SaveMode;
}

/** What «Guardar» would do now: only drafts marked saveable by the API are committed. */
export function saveSummary(drafts: ReadonlyArray<Pick<IntakeDraft, 'status' | 'can_save'>>): SaveSummary {
  const pending = drafts.filter((draft) => draft.status !== 'committed' && draft.status !== 'rejected').length;
  const ready = drafts.filter((draft) => draft.status !== 'committed' && draft.status !== 'rejected' && draft.can_save).length;
  const mode: SaveMode = ready === 0 ? 'none' : ready === pending ? 'complete' : 'partial';
  return { pending, ready, attention: pending - ready, mode };
}

/** Why an unidentified draft failed, when it is the AI: not configured, or the analysis failed. */
export type AiIssue = 'unconfigured' | 'failed';

const AI_UNCONFIGURED = /api key de ia|ia no (est[aá] )?configurada/i;
const AI_FAILED = /an[aá]lisis|gemini|\bia\b|\bllm\b/i;

export function aiIssueOf(draft: Pick<IntakeDraft, 'status' | 'error_message'>): AiIssue | null {
  if (draft.status !== 'error' || !draft.error_message) return null;
  if (AI_UNCONFIGURED.test(draft.error_message)) return 'unconfigured';
  if (AI_FAILED.test(draft.error_message)) return 'failed';
  return null;
}

export interface AiNotice {
  /** Drafts the AI could not identify. */
  affected: number;
  /** Whether the cause is a missing AI key (otherwise the analysis failed). */
  unconfigured: boolean;
  /** Drafts «Reprocesar» retries: every draft in error. */
  retryable: number;
}

/** One notice for every draft the AI could not identify, instead of the same error on each card. */
export function aiNotice(drafts: ReadonlyArray<Pick<IntakeDraft, 'status' | 'error_message'>>): AiNotice | null {
  const issues = drafts.map(aiIssueOf).filter((issue): issue is AiIssue => issue !== null);
  if (issues.length === 0) return null;
  return {
    affected: issues.length,
    unconfigured: issues.includes('unconfigured'),
    retryable: drafts.filter((draft) => draft.status === 'error').length,
  };
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Name of a draft, or «Sin nombre» until it has one. */
export function draftTitle(draft: Pick<IntakeDraft, 'name'>): string {
  return (draft.name || '').trim() || 'Sin nombre';
}

/** Label of the save action, by mode. */
export function saveLabel(summary: SaveSummary, boxName: string | null): string {
  if (summary.mode === 'complete') {
    const what = summary.ready === 1 ? 'Guardar el artículo' : `Guardar los ${summary.ready} artículos`;
    return boxName ? `${what} en ${boxName}` : what;
  }
  if (summary.mode === 'partial') return `Guardar ${summary.ready} de ${summary.pending} (parcial)`;
  return 'Nada listo para guardar';
}

/** Hint beside the save action, by mode. */
export function saveHint(summary: SaveSummary): string {
  if (summary.mode === 'complete') return 'Todo revisado.';
  if (summary.mode === 'partial') {
    return summary.attention === 1
      ? '1 borrador requiere atención y se quedará en el lote.'
      : `${summary.attention} borradores requieren atención y se quedarán en el lote.`;
  }
  return summary.pending ? 'Revisa algún borrador o márcalo como listo.' : 'Añade fotos para empezar.';
}

/** Order in which the editor opens a draft by itself: what needs attention first. */
export const AUTO_OPEN_PRIORITY: readonly DraftUiStatus[] = ['unidentified', 'review', 'ready', 'processing', 'saved'];

/** Drafts that can be completed by hand with «Marcar como listo». */
export function canMarkReady(draft: Pick<IntakeDraft, 'status'>): boolean {
  return draft.status === 'review' || draft.status === 'error';
}

/** Quantity can change for drafts with a result, and on saved drafts (it edits the stock). */
export function canAdjustQuantity(draft: Pick<IntakeDraft, 'status'>): boolean {
  return draft.status === 'ready' || draft.status === 'review' || draft.status === 'committed';
}

export function splitCsv(raw: string | null | undefined): string[] {
  return (raw || '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part, index, all) => !!part && all.indexOf(part) === index);
}
