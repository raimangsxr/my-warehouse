import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { MatDialog } from '@angular/material/dialog';

import { ConfirmDialogService, MwConfirmOptions } from './confirm-dialog';

const OPTIONS: MwConfirmOptions = {
  title: '¿Retirar a esta persona?',
  message: 'Perderá el acceso al almacén Casa.',
  itemName: 'Luis Pérez',
  confirmLabel: 'Retirar',
};

describe('ConfirmDialogService', () => {
  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  async function open(options: MwConfirmOptions = OPTIONS) {
    const service = TestBed.inject(ConfirmDialogService);
    const result = service.confirm(options);
    await waitFor(() => document.querySelector('mw-confirm-dialog'));
    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
    const buttons = Array.from(dialog.querySelectorAll('button')) as HTMLButtonElement[];
    return { result, dialog, cancel: buttons[0], confirm: buttons[1] };
  }

  async function waitFor<T>(probe: () => T | null): Promise<T> {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      TestBed.tick();
      const value = probe();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('timed out');
  }

  it('names the affected element, marks the destructive action and focuses cancel', async () => {
    const { dialog, cancel, confirm } = await open();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const heading = dialog.querySelector('h2')!;
    expect(heading.textContent?.trim()).toBe('¿Retirar a esta persona?');
    await waitFor(() => dialog.getAttribute('aria-labelledby') === heading.id || null);
    expect(dialog.textContent).toContain('Perderá el acceso al almacén Casa.');
    expect(dialog.textContent).toContain('Luis Pérez');
    expect(cancel.textContent?.trim()).toBe('Cancelar');
    expect(confirm.textContent?.trim()).toBe('Retirar');
    expect(confirm.classList).toContain('mw-btn--danger');
    await waitFor(() => document.activeElement === cancel || null);
  });

  it('resolves true when confirmed from the keyboard', async () => {
    const { result, confirm } = await open();
    confirm.focus();
    confirm.form!.requestSubmit(confirm);
    await expect(result).resolves.toBe(true);
  });

  it('resolves false on Escape', async () => {
    const { result, dialog } = await open();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true } as KeyboardEventInit));
    await expect(result).resolves.toBe(false);
  });

  it('resolves false when cancel is activated', async () => {
    const { result, cancel } = await open();
    cancel.click();
    await expect(result).resolves.toBe(false);
  });

  it('requires the typed name before confirming', async () => {
    const { result, dialog, confirm } = await open({ ...OPTIONS, typedConfirmation: 'Casa' });
    const input = dialog.querySelector('input') as HTMLInputElement;
    expect(confirm.disabled).toBe(true);
    confirm.form!.requestSubmit();
    input.value = 'Cas';
    input.dispatchEvent(new Event('input'));
    await waitFor(() => (confirm.disabled ? confirm : null));
    input.value = 'Casa';
    input.dispatchEvent(new Event('input'));
    await waitFor(() => (!confirm.disabled ? confirm : null));
    confirm.form!.requestSubmit(confirm);
    await expect(result).resolves.toBe(true);
  });

  it('uses the primary style for non-destructive confirmations', async () => {
    const { confirm } = await open({ ...OPTIONS, destructive: false, confirmLabel: 'Confirmar' });
    expect(confirm.classList).toContain('mw-btn--primary');
  });
});
