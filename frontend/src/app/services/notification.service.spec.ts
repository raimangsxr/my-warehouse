import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  let service: NotificationService;
  let snackBar: { open: ReturnType<typeof vi.fn> };
  let actions: Subject<void>;

  beforeEach(() => {
    actions = new Subject<void>();
    snackBar = { open: vi.fn(() => ({ onAction: () => actions.asObservable() })) };

    TestBed.configureTestingModule({
      providers: [NotificationService, { provide: MatSnackBar, useValue: snackBar }]
    });

    service = TestBed.inject(NotificationService);
  });

  it('opens success snackbar with close action', () => {
    service.success('Guardado');

    expect(snackBar.open).toHaveBeenCalledWith(
      'Guardado',
      'Cerrar',
      expect.objectContaining({
        duration: 3200,
        panelClass: ['app-snackbar', 'app-snackbar-success']
      })
    );
  });

  it('opens error snackbar with longer duration', () => {
    service.error('Falló');

    expect(snackBar.open).toHaveBeenCalledWith(
      'Falló',
      'Cerrar',
      expect.objectContaining({
        duration: 5200,
        panelClass: ['app-snackbar', 'app-snackbar-error']
      })
    );
  });

  it('opens action snackbar with custom label', () => {
    service.action('Actualización', 'Aplicar', 'info', 10000);

    expect(snackBar.open).toHaveBeenCalledWith(
      'Actualización',
      'Aplicar',
      expect.objectContaining({
        duration: 10000,
        panelClass: ['app-snackbar', 'app-snackbar-info']
      })
    );
  });

  it('opens info snackbar with info styling', () => {
    service.info('En cola');

    expect(snackBar.open).toHaveBeenCalledWith(
      'En cola',
      'Cerrar',
      expect.objectContaining({
        duration: 3800,
        panelClass: ['app-snackbar', 'app-snackbar-info']
      })
    );
  });

  it('offers undo and runs the callback only when the user picks it', () => {
    const onUndo = vi.fn();
    service.undo('Elemento enviado a la papelera', onUndo);

    expect(snackBar.open).toHaveBeenCalledWith(
      'Elemento enviado a la papelera',
      'Deshacer',
      expect.objectContaining({
        duration: 8000,
        panelClass: ['app-snackbar', 'app-snackbar-success']
      })
    );
    expect(onUndo).not.toHaveBeenCalled();
    actions.next();
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('accepts a custom undo label', () => {
    service.undo('Stock ajustado', () => undefined, 'Revertir', 5000);

    expect(snackBar.open).toHaveBeenCalledWith('Stock ajustado', 'Revertir', expect.objectContaining({ duration: 5000 }));
  });
});
