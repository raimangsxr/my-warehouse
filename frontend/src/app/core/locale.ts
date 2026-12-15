import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { EnvironmentProviders, LOCALE_ID, makeEnvironmentProviders } from '@angular/core';

export const APP_LOCALE = 'es-ES';

registerLocaleData(localeEs, APP_LOCALE);

/** Formats dates, times and numbers in Spanish (Spain) across the app. */
export function provideAppLocale(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: LOCALE_ID, useValue: APP_LOCALE }]);
}
