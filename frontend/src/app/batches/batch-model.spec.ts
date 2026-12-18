import { describe, expect, it } from 'vitest';

import { testIntakeDraft } from '../../testing/fixtures';
import { IntakeDraftStatus } from '../services/intake.service';
import {
  aiNotice,
  canMarkReady,
  countBatchSummary,
  countByStatus,
  draftTitle,
  saveHint,
  saveLabel,
  saveSummary,
  splitCsv,
  uiStatusOf,
} from './batch-model';

const drafts = (...statuses: IntakeDraftStatus[]) => statuses.map((status, index) => testIntakeDraft({ id: `d${index}`, status }));

describe('batch model', () => {
  it('maps every API status to the five review statuses', () => {
    const map = (['uploaded', 'processing', 'ready', 'review', 'error', 'rejected', 'committed'] as IntakeDraftStatus[]).map((status) => uiStatusOf({ status }));
    expect(map).toEqual(['processing', 'processing', 'ready', 'review', 'unidentified', 'unidentified', 'saved']);
    expect(countByStatus(drafts('ready', 'ready', 'error', 'committed'))).toEqual({ all: 4, processing: 0, ready: 2, review: 0, unidentified: 1, saved: 1 });
  });

  it('counts a batch summary the same way', () => {
    const counts = countBatchSummary({ status_counts: { uploaded: 1, processing: 1, ready: 2, review: 1, error: 1, rejected: 1, committed: 3 } });
    expect(counts).toEqual({ all: 10, processing: 2, ready: 2, review: 1, unidentified: 2, saved: 3 });
  });

  it('saves everything when every pending draft is ready, ignoring saved and rejected ones', () => {
    const summary = saveSummary(drafts('ready', 'ready', 'committed', 'rejected'));
    expect(summary).toEqual({ pending: 2, ready: 2, attention: 0, mode: 'complete' });
    expect(saveLabel(summary, 'Garaje')).toBe('Guardar los 2 artículos en Garaje');
    expect(saveLabel(saveSummary(drafts('ready')), null)).toBe('Guardar el artículo');
    expect(saveHint(summary)).toBe('Todo revisado.');
  });

  it('saves part of the batch when some drafts still need attention', () => {
    const summary = saveSummary(drafts('ready', 'review', 'error', 'processing'));
    expect(summary).toEqual({ pending: 4, ready: 1, attention: 3, mode: 'partial' });
    expect(saveLabel(summary, 'Garaje')).toBe('Guardar 1 de 4 (parcial)');
    expect(saveHint(summary)).toBe('3 borradores requieren atención y se quedarán en el lote.');
  });

  it('has nothing to save without ready drafts', () => {
    expect(saveSummary(drafts('review')).mode).toBe('none');
    expect(saveLabel(saveSummary(drafts('review')), 'Garaje')).toBe('Nada listo para guardar');
    expect(saveHint(saveSummary(drafts('review')))).toBe('Revisa algún borrador o márcalo como listo.');
    expect(saveHint(saveSummary([]))).toBe('Añade fotos para empezar.');
    expect(saveHint(saveSummary(drafts('committed')))).toBe('Añade fotos para empezar.');
    expect(saveSummary([testIntakeDraft({ status: 'committed', can_save: true })]).mode).toBe('none');
  });

  it('treats a ready medication draft without complete box metadata as needing review', () => {
    const incomplete = testIntakeDraft({ status: 'ready', is_complete: false, can_save: false });
    expect(uiStatusOf(incomplete)).toBe('review');
    expect(countByStatus([incomplete])).toMatchObject({ ready: 0, review: 1 });
    expect(saveSummary([testIntakeDraft({ id: 'complete' }), incomplete])).toEqual({
      pending: 2,
      ready: 1,
      attention: 1,
      mode: 'partial',
    });
  });

  it('gathers AI failures into one notice and tells a missing key apart', () => {
    expect(aiNotice(drafts('ready', 'review'))).toBeNull();
    const unconfigured = [
      testIntakeDraft({ id: 'a', status: 'error', error_message: 'No hay API key de IA configurada para procesar el lote.' }),
      testIntakeDraft({ id: 'b', status: 'error', error_message: 'No hay API key de IA configurada para procesar el lote.' }),
      testIntakeDraft({ id: 'c', status: 'error', error_message: 'Archivo dañado' }),
    ];
    expect(aiNotice(unconfigured)).toEqual({ affected: 2, unconfigured: true, retryable: 3 });
    const failed = [testIntakeDraft({ status: 'error', error_message: 'No se pudo completar el analisis de la imagen.' })];
    expect(aiNotice(failed)).toEqual({ affected: 1, unconfigured: false, retryable: 1 });
  });

  it('lets review and unidentified drafts be completed by hand', () => {
    expect((['review', 'error', 'ready', 'processing', 'committed', 'rejected'] as IntakeDraftStatus[]).filter((status) => canMarkReady({ status }))).toEqual(['review', 'error']);
  });

  it('names drafts and normalizes comma lists', () => {
    expect(draftTitle({ name: '  ' })).toBe('Sin nombre');
    expect(draftTitle({ name: 'Taladro' })).toBe('Taladro');
    expect(splitCsv(' Taller, taller ,, Bricolaje')).toEqual(['taller', 'bricolaje']);
  });
});
