import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../core/environment';
import { GeminiModelId, SettingsService } from './settings.service';
import { configureServiceTest, flushHttp } from '../../testing/test-helpers';

describe('SettingsService', () => {
  let service: SettingsService;
  let httpMock: ReturnType<typeof configureServiceTest<SettingsService>>['httpMock'];

  beforeEach(() => {
    ({ service, httpMock } = configureServiceTest(SettingsService));
  });

  afterEach(() => {
    flushHttp(httpMock);
  });

  it('loads smtp settings for warehouse', () => {
    service.getSmtpSettings('wh-1').subscribe();

    const req = httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/settings/smtp`);
    expect(req.request.params.get('warehouse_id')).toBe('wh-1');
    req.flush({ warehouse_id: 'wh-1', host: null, port: null, username: null, encryption_mode: null, from_address: null, from_name: null, has_password: false, password_masked: null });
  });

  it('updates llm settings', () => {
    const payload = {
      provider: 'gemini',
      language: 'es' as const,
      model_priority: ['gemini-2.5-flash'] as GeminiModelId[],
      intake_parallelism: 2,
      auto_tags_enabled: true,
      auto_alias_enabled: false
    };

    service.updateLlmSettings('wh-1', payload).subscribe();

    const req = httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/settings/llm`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(payload);
    req.flush({ warehouse_id: 'wh-1', provider: 'gemini', language: 'es', model_priority: ['gemini-2.5-flash'], intake_parallelism: 2, auto_tags_enabled: true, auto_alias_enabled: false, has_api_key: false, api_key_value: null });
  });

  it('triggers smtp test email', () => {
    service.testSmtpSettings('wh-1', 'ops@example.com').subscribe();

    const req = httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/settings/smtp/test`);
    expect(req.request.body).toEqual({ to_email: 'ops@example.com' });
    req.flush({ message: 'sent' });
  });

  it('loads medication expiry settings for one warehouse', () => {
    service.getMedicationExpirySettings('wh-1').subscribe((settings) => {
      expect(settings.day_of_month).toBe(1);
      expect(settings.max_attempts).toBe(3);
      expect(settings.smtp_configured).toBe(false);
    });

    const req = httpMock.expectOne(
      (request) => request.url === `${environment.apiBaseUrl}/settings/medication-expiry`
    );
    expect(req.request.params.get('warehouse_id')).toBe('wh-1');
    req.flush({
      warehouse_id: 'wh-1',
      day_of_month: 1,
      hour_of_day: 2,
      max_attempts: 3,
      exhausted_deliveries: 0,
      exhausted_failure_categories: [],
      smtp_configured: false,
      updated_by: null
    });
  });

  it('updates a medication expiry schedule', () => {
    const payload = { day_of_month: 12, hour_of_day: 19, max_attempts: 8 };
    service.updateMedicationExpirySettings('wh-1', payload).subscribe((settings) => {
      expect(settings.hour_of_day).toBe(19);
    });

    const req = httpMock.expectOne(
      (request) => request.url === `${environment.apiBaseUrl}/settings/medication-expiry`
    );
    expect(req.request.method).toBe('PUT');
    expect(req.request.params.get('warehouse_id')).toBe('wh-1');
    expect(req.request.body).toEqual(payload);
    req.flush({
      warehouse_id: 'wh-1',
      ...payload,
      exhausted_deliveries: 1,
      exhausted_failure_categories: ['timeout'],
      smtp_configured: true,
      updated_by: 'user-1'
    });
  });

  it('loads llm settings for warehouse', () => {
    service.getLlmSettings('wh-1').subscribe((settings) => {
      expect(settings.provider).toBe('gemini');
    });

    const req = httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/settings/llm`);
    expect(req.request.params.get('warehouse_id')).toBe('wh-1');
    req.flush({
      warehouse_id: 'wh-1',
      provider: 'gemini',
      language: 'es',
      model_priority: ['gemini-2.5-flash'],
      intake_parallelism: 2,
      auto_tags_enabled: true,
      auto_alias_enabled: false,
      has_api_key: false,
      api_key_value: null
    });
  });

  it('updates smtp settings', () => {
    const payload = {
      host: 'smtp.example.com',
      port: 587,
      username: 'ops',
      password: 'secret',
      encryption_mode: 'starttls',
      from_address: 'ops@example.com',
      from_name: 'Ops'
    };

    service.updateSmtpSettings('wh-1', payload).subscribe((settings) => {
      expect(settings.host).toBe('smtp.example.com');
    });

    const req = httpMock.expectOne((request) => request.url === `${environment.apiBaseUrl}/settings/smtp`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.params.get('warehouse_id')).toBe('wh-1');
    expect(req.request.body).toEqual(payload);
    req.flush({
      warehouse_id: 'wh-1',
      host: 'smtp.example.com',
      port: 587,
      username: 'ops',
      encryption_mode: 'starttls',
      from_address: 'ops@example.com',
      from_name: 'Ops',
      has_password: true,
      password_masked: '****'
    });
  });

  it('reprocesses item with llm fields', () => {
    service.reprocessItem('wh-1', 'item-1', ['tags']).subscribe((response) => {
      expect(response.item_id).toBe('item-1');
      expect(response.processed_fields).toEqual(['tags']);
    });

    const req = httpMock.expectOne(
      (request) => request.url === `${environment.apiBaseUrl}/settings/llm/reprocess-item/item-1`
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.params.get('warehouse_id')).toBe('wh-1');
    expect(req.request.body).toEqual({ fields: ['tags'] });
    req.flush({
      message: 'ok',
      item_id: 'item-1',
      processed_fields: ['tags'],
      tags: ['tools'],
      aliases: []
    });
  });
});
