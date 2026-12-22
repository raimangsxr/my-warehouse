import { describe, expect, it } from 'vitest';

import { UrlSegment } from '@angular/router';

import { boxesMatcher, routes } from './routes';

describe('routes', () => {
  it('defines guest auth routes', () => {
    const guestPaths = routes.filter((route) => route.path === 'login' || route.path === 'signup');
    expect(guestPaths).toHaveLength(2);
    expect(guestPaths.every((route) => route.canActivate?.length)).toBe(true);
  });

  it('defines authenticated app shell with account and warehouse-scoped routes', () => {
    const appRoute = routes.find((route) => route.path === 'app');
    expect(appRoute?.canActivate).toHaveLength(1);
    expect(appRoute?.children?.some((child) => child.path === 'warehouses' && !child.canActivate)).toBe(true);
    expect(appRoute?.children?.some((child) => child.path === 'profile' && !child.canActivate)).toBe(true);
    expect(appRoute?.children?.some((child) => child.path === 'home')).toBe(true);
    const administrativePaths = ['conflicts', 'members', 'reports', 'settings'];
    for (const path of administrativePaths) {
      expect(appRoute?.children?.find((child) => child.path === path)?.canActivate?.length).toBe(2);
    }
  });

  it('lets a QR deep link resolve its authorized warehouse while the scan screen stays scoped', () => {
    const appRoute = routes.find((route) => route.path === 'app');
    expect(appRoute?.children?.find((child) => child.path === 'scan')?.canActivate?.length).toBe(1);
    expect(appRoute?.children?.find((child) => child.path === 'scan/:qrToken')?.canActivate).toBeUndefined();
  });

  it('guards every reorganization screen with warehouse selection and administrator role', () => {
    const appRoute = routes.find((route) => route.path === 'app');
    for (const path of ['reorganization', 'reorganization/divide/:boxId', 'reorganization/:planId']) {
      expect(appRoute?.children?.find((child) => child.path === path)?.canActivate).toHaveLength(2);
    }
  });

  it('serves the boxes overview and a box from one explorer route', () => {
    const seg = (...paths: string[]) => paths.map((path) => new UrlSegment(path, {}));
    expect(boxesMatcher(seg('boxes'))?.posParams).toBeUndefined();
    expect(boxesMatcher(seg('boxes', 'box-1'))?.posParams?.['id'].path).toBe('box-1');
    expect(boxesMatcher(seg('boxes', 'a', 'b'))).toBeNull();
    expect(boxesMatcher(seg('batches'))).toBeNull();
    const appRoute = routes.find((route) => route.path === 'app');
    expect(appRoute?.children?.find((child) => child.matcher === boxesMatcher)?.canActivate?.length).toBe(1);
  });

  it('redirects root path to login', () => {
    const rootRoute = routes.find((route) => route.path === '');
    expect(rootRoute?.redirectTo).toBe('login');
  });
});
