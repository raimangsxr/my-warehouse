import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { testIntakeDraft } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { IntakeDraft, IntakeDraftMedicationBoxInput } from '../services/intake.service';
import { DraftEditorComponent, editField, editorStateFor, mergeEditorState } from './draft-editor.component';

function buttonLabels(el: HTMLElement): string[] {
  return Array.from(el.querySelectorAll('button')).map((button) => {
    const copy = button.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('mat-icon').forEach((icon) => icon.remove());
    return (copy.textContent || '').trim() || button.getAttribute('aria-label') || '';
  });
}

describe('draft editor state', () => {
  it('keeps local edits across a refresh until the server has them', () => {
    const draft = testIntakeDraft({ name: 'Taladro', tags: ['taller'] });
    const edited = editField(editorStateFor(draft), draft, 'name', 'Taladro percutor');
    expect(edited.dirty.name).toBe(true);
    const refreshed = mergeEditorState(testIntakeDraft({ name: 'Taladro', description: 'Nueva' }), edited);
    expect(refreshed.name).toBe('Taladro percutor');
    expect(refreshed.description).toBe('Nueva');
    const saved = mergeEditorState(testIntakeDraft({ name: 'Taladro percutor' }), refreshed);
    expect(saved.dirty.name).toBe(false);
    expect(editField(edited, draft, 'name', 'Taladro').dirty.name).toBe(false);
  });

  it('keeps unsaved medication rows across refresh and accepts server row ids after save', () => {
    const box: IntakeDraftMedicationBoxInput = { id: 'box-1', expiry_month: null, expiry_year: null, content_level: null };
    const serverBox = { id: 'box-1', position: 0, expiry_month: null, expiry_year: null, content_level: null };
    const draft = testIntakeDraft({ medication_boxes: [serverBox], is_complete: false, can_save: false });
    const edited = { ...box, expiry_month: 9, expiry_year: 2027, content_level: 'poco' as const };
    const local = {
      ...editorStateFor(draft),
      medicationBoxes: [edited],
      dirtyMedicationBoxes: true,
    };

    const refreshed = mergeEditorState(testIntakeDraft({ medication_boxes: [serverBox], is_complete: false, can_save: false }), local);
    expect(refreshed.medicationBoxes).toEqual([edited]);
    expect(refreshed.dirtyMedicationBoxes).toBe(true);

    const saved = mergeEditorState(testIntakeDraft({
      medication_boxes: [{ ...edited, id: 'box-1', position: 0 }],
      is_complete: true,
      can_save: true,
    }), refreshed);
    expect(saved.medicationBoxes).toEqual([{ ...edited, id: 'box-1' }]);
    expect(saved.dirtyMedicationBoxes).toBe(false);
  });
});

describe('DraftEditorComponent', () => {
  async function setup(draft: IntakeDraft, committing = false, medicationTarget = false, reprocessing = false) {
    await TestBed.configureTestingModule({ imports: [DraftEditorComponent], providers: [provideRouter([]), ...provideCommonTestProviders()] }).compileComponents();
    const fixture = TestBed.createComponent(DraftEditorComponent);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('state', editorStateFor(draft));
    fixture.componentRef.setInput('committing', committing);
    fixture.componentRef.setInput('reprocessing', reprocessing);
    fixture.componentRef.setInput('medicationTarget', medicationTarget);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('offers «Marcar como listo» only to drafts to review or unidentified', async () => {
    const review = await setup(testIntakeDraft({ status: 'review' }));
    expect(buttonLabels(review.nativeElement)).toContain('Marcar como listo');
    TestBed.resetTestingModule();
    const ready = await setup(testIntakeDraft({ status: 'ready' }));
    expect(buttonLabels(ready.nativeElement)).not.toContain('Marcar como listo');
  });

  it('shows the error of an unidentified draft and emits its actions', async () => {
    const fixture = await setup(testIntakeDraft({ status: 'error', name: null, error_message: 'No se pudo completar el analisis de la imagen.', confidence: 0 }));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('No se pudo completar el analisis de la imagen.');
    expect(el.textContent).toContain('Sin identificar');
    expect(el.textContent).toContain('La IA no pudo identificarlo.');
    const markReady = vi.fn();
    const reprocess = vi.fn();
    fixture.componentInstance.markReady.subscribe(markReady);
    fixture.componentInstance.reprocess.subscribe(reprocess);
    const buttons = Array.from(el.querySelectorAll('button'));
    const byLabel = (label: string) => buttons[buttonLabels(el).indexOf(label)] as HTMLButtonElement;
    byLabel('Marcar como listo').click();
    byLabel('Reprocesar IA por foto').click();
    expect(markReady).toHaveBeenCalledTimes(1);
    expect(reprocess).toHaveBeenCalledWith('photo');
  });

  it('is read-only once saved and while the batch is saving', async () => {
    const saved = await setup(testIntakeDraft({ status: 'committed' }));
    expect((saved.nativeElement.querySelector('input:not([type=file])') as HTMLInputElement).disabled).toBe(true);
    TestBed.resetTestingModule();
    const saving = await setup(testIntakeDraft({ status: 'ready' }), true);
    const save = Array.from(saving.nativeElement.querySelectorAll('button')).find((button) => (button as HTMLElement).textContent?.includes('Guardar cambios')) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it('locks every draft edit while reprocessing and announces the running work', async () => {
    const fixture = await setup(testIntakeDraft({ status: 'ready' }), false, false, true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Reprocesando');
    expect(Array.from(el.querySelectorAll('input, textarea, button')).filter((control) => !(control as HTMLButtonElement).getAttribute('aria-label')?.includes('Cerrar'))
      .every((control) => (control as HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement).disabled)).toBe(true);
  });

  it('uses the direct quantity editor for normal drafts', async () => {
    const fixture = await setup(testIntakeDraft({ status: 'ready' }));
    expect(fixture.nativeElement.querySelector('mw-direct-quantity')).not.toBeNull();
    const quantity = fixture.nativeElement.querySelector('mw-direct-quantity') as HTMLElement;
    expect(quantity.querySelector('.mq__trigger')?.getAttribute('aria-label')).toBe('Unidades: 1, editar');
  });

  it('edits variable medication box rows without showing a numeric quantity control', async () => {
    const draft = testIntakeDraft({
      medication_boxes: [{ id: 'box-1', position: 0, expiry_month: null, expiry_year: null, content_level: null }],
      is_complete: false,
      can_save: false,
    });
    const fixture = await setup(draft, false, true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mw-direct-quantity')).toBeNull();
    expect(el.querySelectorAll('fieldset.de__box-row')).toHaveLength(1);
    expect(el.querySelector('mw-expiry-input input[inputmode="numeric"]')).not.toBeNull();
    expect(el.querySelectorAll('mw-content-level-toggle [role="radio"]')).toHaveLength(2);

    const changed = vi.fn();
    fixture.componentInstance.medicationBoxesChanged.subscribe(changed);
    fixture.componentInstance.setMedicationBoxExpiry(0, { month: 3, year: 2027 });
    expect(changed).toHaveBeenCalledWith([{ id: 'box-1', expiry_month: 3, expiry_year: 2027, content_level: null }]);
    fixture.componentInstance.addMedicationBox();
    expect(changed).toHaveBeenLastCalledWith([
      { id: 'box-1', expiry_month: null, expiry_year: null, content_level: null },
      { expiry_month: null, expiry_year: null, content_level: null },
    ]);
  });

  it('links a saved medication draft to its item and has no stock stepper', async () => {
    const fixture = await setup(testIntakeDraft({
      status: 'committed',
      created_item_id: 'med-item-1',
      medication_boxes: [{ id: 'box-1', position: 0, expiry_month: 9, expiry_year: 2027, content_level: 'mucho' }],
    }), false, true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mw-direct-quantity')).toBeNull();
    expect(el.querySelector('.de__item-link')?.getAttribute('href')).toBe('/app/items/med-item-1/view');
  });
});
