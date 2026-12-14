import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../core/environment';
import { createActivatedRouteMock } from '../../testing/component-test-helpers';
import { provideCommonTestProviders } from '../../testing/test-helpers';
import { FORGOT_PASSWORD_CONFIRMATION, ForgotPasswordComponent } from './forgot-password.component';

describe('ForgotPasswordComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ForgotPasswordComponent],
      providers: [
        provideRouter([]),
        ...provideCommonTestProviders(),
        { provide: ActivatedRoute, useValue: createActivatedRouteMock() }
      ]
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    const fixture = TestBed.createComponent(ForgotPasswordComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('shows the neutral confirmation and never renders a token', () => {
    const fixture = TestBed.createComponent(ForgotPasswordComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    component.form.setValue({ email: 'user@example.com' });
    component.submit();

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/auth/forgot-password`);
    expect(req.request.body).toEqual({ email: 'user@example.com' });
    req.flush({ message: 'If the email exists, reset instructions have been sent', reset_token: 'leaked-token-123' });
    fixture.detectChanges();

    expect(component.message).toBe(FORGOT_PASSWORD_CONFIRMATION);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Si existe una cuenta con ese email');
    expect(text).not.toContain('leaked-token-123');
    expect(text).not.toContain('Token dev');
  });
});
