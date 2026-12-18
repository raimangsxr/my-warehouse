import { inject, InjectionToken } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/** Origin used for same-origin application links, including QR label links. */
export const APPLICATION_ORIGIN = new InjectionToken<string>('APPLICATION_ORIGIN', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).location.origin,
});
