import { DatePipe, DecimalPipe } from '@angular/common';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { APP_LOCALE, provideAppLocale } from '../core/locale';
import { RelativeTimePipe, relativeTime } from './relative-time.pipe';

const NOW = new Date('2026-12-14T12:00:00Z');

describe('relativeTime', () => {
  it('renders past and future instants in Spanish', () => {
    expect(relativeTime('2026-12-11T12:00:00Z', NOW)).toBe('hace 3 días');
    expect(relativeTime('2026-12-13T12:00:00Z', NOW)).toBe('ayer');
    expect(relativeTime('2026-12-14T09:00:00Z', NOW)).toBe('hace 3 horas');
    expect(relativeTime('2026-12-14T11:55:00Z', NOW)).toBe('hace 5 minutos');
    expect(relativeTime('2026-12-14T11:59:40Z', NOW)).toBe('ahora mismo');
    expect(relativeTime('2026-12-14T14:00:00Z', NOW)).toBe('dentro de 2 horas');
    expect(relativeTime('2026-10-14T12:00:00Z', NOW)).toBe('hace 2 meses');
  });

  it('returns an empty string for missing or invalid values', () => {
    expect(relativeTime(null, NOW)).toBe('');
    expect(relativeTime('no es una fecha', NOW)).toBe('');
  });

  it('is available as a pipe', () => {
    expect(new RelativeTimePipe().transform(new Date('2026-12-11T12:00:00Z'), NOW)).toBe('hace 3 días');
  });
});

describe('app locale', () => {
  it('formats dates and numbers as es-ES', () => {
    TestBed.configureTestingModule({ providers: [provideAppLocale()] });
    const locale = TestBed.inject(LOCALE_ID);
    expect(locale).toBe(APP_LOCALE);
    const date = new DatePipe(locale);
    expect(date.transform('2026-12-14T09:05:00Z', 'short', '+0100')).toBe('14/12/26, 10:05');
    expect(date.transform('2026-12-14T09:05:00Z', 'longDate', '+0100')).toBe('14 de diciembre de 2026');
    expect(new DecimalPipe(locale).transform(12345.5)).toBe('12.345,5');
  });
});
