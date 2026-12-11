import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Directive, ElementRef, Input, OnDestroy, inject } from '@angular/core';
import { Subscription } from 'rxjs';

import { environment } from './environment';

@Directive({ selector: 'img[privateMedia]', standalone: true })
export class PrivateMediaDirective implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly element = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;
  private request?: Subscription;
  private objectUrl?: string;

  @Input() set privateMedia(value: string | null) {
    this.request?.unsubscribe();
    this.clearObjectUrl();
    this.element.removeAttribute('src');
    this.element.removeAttribute('data-media-error');
    if (!value) return;

    let photoUrl: URL;
    try {
      photoUrl = new URL(value, window.location.origin);
    } catch {
      this.element.setAttribute('data-media-error', 'invalid');
      return;
    }
    const apiOrigin = new URL(environment.apiBaseUrl, window.location.origin).origin;
    if (!photoUrl.pathname.startsWith('/media/') ||
        (photoUrl.origin !== window.location.origin && photoUrl.origin !== apiOrigin)) {
      this.element.src = value;
      return;
    }

    this.element.setAttribute('aria-busy', 'true');
    const url = `${environment.apiBaseUrl}/private-media/${photoUrl.pathname.slice('/media/'.length)}`;
    this.request = this.http.get(url, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        this.objectUrl = URL.createObjectURL(blob);
        this.element.src = this.objectUrl;
        this.element.removeAttribute('aria-busy');
      },
      error: (error: unknown) => {
        this.element.removeAttribute('aria-busy');
        this.element.setAttribute('data-media-error',
          error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)
            ? 'forbidden' : 'unavailable');
      }
    });
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.clearObjectUrl();
  }

  private clearObjectUrl(): void {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = undefined;
    }
  }
}
