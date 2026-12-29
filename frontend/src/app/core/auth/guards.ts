import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';

import { Api } from '../../api/api';
import { companySettingsGet } from '../../api/fn/settings/company-settings-get';
import { idb } from '../storage/idb';

import { type Role, Session, homeFor } from './session';

// Every guard waits for the session to be restored: the router runs the guards of a route side by
// side, so none can count on another one having waited.

/**
 * Signed out: to the login page, except on a device paired as a kiosk, where the installed
 * application reopens the kiosk screen by itself (power cut, restart of the tablet).
 */
export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(Session);
  const router = inject(Router);
  await session.restore();
  if (session.isAuthenticated()) return true;
  if (await isPairedKiosk()) return router.parseUrl('/kiosk');
  return router.createUrlTree(['/connexion'], { queryParams: { suite: state.url } });
};

async function isPairedKiosk(): Promise<boolean> {
  try {
    return (await idb.get('config', 'kiosk')) != null;
  } catch {
    return false; // private browsing, no IndexedDB: not a kiosk
  }
}

export const guestGuard: CanActivateFn = async () => {
  const session = inject(Session);
  const router = inject(Router);
  await session.restore();
  return session.isAuthenticated() ? router.parseUrl(homeFor(session)) : true;
};

/** Route data `roles`: any of them grants access (a user can hold several roles). */
export const roleGuard: CanActivateFn = async (route) => {
  const session = inject(Session);
  const router = inject(Router);
  await session.restore();
  const roles = (route.data['roles'] ?? []) as Role[];
  if (roles.length === 0 || session.hasRole(...roles)) return true;
  return router.parseUrl(homeFor(session));
};

export const superadminGuard: CanActivateFn = async () => {
  const session = inject(Session);
  const router = inject(Router);
  await session.restore();
  return session.isSuperadmin() ? true : router.parseUrl(homeFor(session));
};

/** Route data `platformRoles`: the PointQR team roles allowed (EF-49); others go home. */
export const platformRoleGuard: CanActivateFn = async (route) => {
  const session = inject(Session);
  const router = inject(Router);
  await session.restore();
  const roles = (route.data['platformRoles'] ?? []) as string[];
  if (roles.length === 0 || roles.includes(session.platformRole())) return true;
  return router.parseUrl('/plateforme');
};

/** EF-04: the main administrator of a new company starts with the setup assistant. */
export const setupGuard: CanActivateFn = async () => {
  const session = inject(Session);
  const router = inject(Router);
  const api = inject(Api);
  await session.restore();
  if (!session.hasRole('owner')) return true;
  try {
    const settings = await api.invoke(companySettingsGet);
    return settings.setup_completed ? true : router.parseUrl('/app/demarrage');
  } catch {
    return true; // never lock the dashboard because of this check
  }
};
