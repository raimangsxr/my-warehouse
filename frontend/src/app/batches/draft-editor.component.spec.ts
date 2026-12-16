import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { testIntakeDraft } from '../../testing/fixtures';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { IntakeDraft } from '../services/intake.service';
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
});

describe('DraftEditorComponent', () => {
  async function setup(draft: IntakeDraft, committing = false) {
    await TestBed.configureTestingModule({ imports: [DraftEditorComponent], providers: provideCommonTestProviders() }).compileComponents();
    const fixture = TestBed.createComponent(DraftEditorComponent);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('state', editorStateFor(draft));
    fixture.componentRef.setInput('committing', committing);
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
});
