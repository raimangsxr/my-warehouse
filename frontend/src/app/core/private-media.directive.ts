import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Directive, ElementRef, HostListener, Input, OnDestroy, inject } from '@angular/core';
import { Subscription } from 'rxjs';

import { environment } from './environment';

@Directive({ selector: 'img[privateMedia]', standalone: true })
export class PrivateMediaDirective implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly element = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;
  private request?: Subscription;
  private observer?: IntersectionObserver;
  private objectUrl?: string;
  private activePrivateUrl?: string;

  @Input() set privateMedia(value: string | null) {
    this.cancelCurrentLoad();
    this.element.removeAttribute('src');
    this.element.removeAttribute('data-media-error');
    this.element.removeAttribute('aria-busy');
    if (!value) return;

    let photoUrl: URL;
    try {
      photoUrl = new URL(value, window.location.origin);
    } catch {
      this.element.setAttribute('data-media-error', 'invalid');
      return;
    }
    const apiOrigin = new URL(environment.apiBaseUrl, window.location.origin).origin;
    if (
      !photoUrl.pathname.startsWith('/media/') ||
      (photoUrl.origin !== window.location.origin && photoUrl.origin !== apiOrigin)
    ) {
      this.element.src = value;
      return;
    }

    const url = `${environment.apiBaseUrl}/private-media/${photoUrl.pathname.slice('/media/'.length)}`;
    this.activePrivateUrl = url;
    this.schedulePrivateMediaLoad(url);
  }

  ngOnDestroy(): void {
    this.cancelCurrentLoad();
  }

  @HostListener('window:offline')
  private onOffline(): void {
    if (!this.activePrivateUrl) return;
    this.disconnectObserver();
    this.request?.unsubscribe();
    this.request = undefined;
    this.clearObjectUrl();
    this.element.removeAttribute('src');
    this.element.removeAttribute('aria-busy');
    this.element.setAttribute('data-media-error', 'unavailable');
  }

  @HostListener('window:online')
  private onOnline(): void {
    if (this.activePrivateUrl) this.schedulePrivateMediaLoad(this.activePrivateUrl);
  }

  private schedulePrivateMediaLoad(url: string): void {
    if (!navigator.onLine) {
      this.element.setAttribute('data-media-error', 'unavailable');
      return;
    }
    if (this.element.getAttribute('loading')?.toLowerCase() === 'lazy' && typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting) && this.activePrivateUrl === url) {
          this.disconnectObserver();
          this.loadPrivateMedia(url);
        }
      });
      this.observer.observe(this.element);
      return;
    }

    this.loadPrivateMedia(url);
  }

  private loadPrivateMedia(url: string): void {
    if (this.activePrivateUrl !== url) return;
    if (!navigator.onLine) {
      this.element.setAttribute('data-media-error', 'unavailable');
      return;
    }
    this.element.removeAttribute('data-media-error');
    this.element.setAttribute('aria-busy', 'true');
    this.request = this.http.get(url, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        this.objectUrl = URL.createObjectURL(blob);
        this.element.src = this.objectUrl;
        this.element.removeAttribute('aria-busy');
        this.request = undefined;
      },
      error: (error: unknown) => {
        this.element.removeAttribute('aria-busy');
        this.element.setAttribute(
          'data-media-error',
          error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)
            ? 'forbidden'
            : 'unavailable'
        );
        this.request = undefined;
      }
    });
  }

  private cancelCurrentLoad(): void {
    this.disconnectObserver();
    this.request?.unsubscribe();
    this.request = undefined;
    this.activePrivateUrl = undefined;
    this.clearObjectUrl();
  }

  private disconnectObserver(): void {
    this.observer?.disconnect();
    this.observer = undefined;
  }

  private clearObjectUrl(): void {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = undefined;
    }
  }
}
