import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { Api } from '../../api/api';
import { authActivate } from '../../api/fn/auth/auth-activate';
import { authLogin } from '../../api/fn/auth/auth-login';
import { authLogout } from '../../api/fn/auth/auth-logout';
import { authMe } from '../../api/fn/auth/auth-me';
import { authMfaSetup } from '../../api/fn/auth/auth-mfa-setup';
import { authMfaSkip } from '../../api/fn/auth/auth-mfa-skip';
import { authMfaVerify } from '../../api/fn/auth/auth-mfa-verify';
import { authRefresh } from '../../api/fn/auth/auth-refresh';
import { authSupportEnd } from '../../api/fn/auth/auth-support-end';
import type { AuthResponse } from '../../api/models/auth-response';
import type { Me } from '../../api/models/me';
import type { RoleEnum } from '../../api/models/role-enum';

const COMPANY_CODE_KEY = 'pq.companyCode';
/** At start-up, how long a protected page waits for the server before going on without a session. */
export const RESTORE_WAIT_MS = 8_000;

export type Role = RoleEnum;
export type LoginStep =
  | { kind: 'authenticated' }
  | { kind: 'mfa_required'; mfaToken: string }
  | {
      kind: 'mfa_setup';
      mfaToken: string;
      otpauthUrl: string;
      secret: string;
      /** A new administrator may choose « Plus tard » until then (null: required now). */
      skipUntil: string | null;
    };

/**
 * Session state. The access token lives in memory only (never in storage, ADR on auth);
 * the refresh token is an HttpOnly cookie the browser sends to /api/v1/auth/ only.
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  private readonly accessToken = signal<string | null>(null);
  readonly user = signal<Me | null>(null);

  readonly isAuthenticated = computed(() => this.user() !== null);
  readonly roles = computed<readonly Role[]>(() => this.user()?.roles ?? []);
  readonly isSuperadmin = computed(() => this.user()?.is_superadmin ?? false);
  readonly company = computed(() => this.user()?.company ?? null);
  readonly platformRole = computed(() => this.user()?.platform_role ?? '');
  /** A new administrator signed in without the second factor: enable it before this date. */
  readonly mfaSetupDue = computed(() => this.user()?.mfa_setup_due ?? null);
  /** EF-48: end of the read-only support access this tab is in, if any. */
  readonly supportEndsAt = computed(() => this.user()?.support_ends_at ?? null);

  private refreshing: Promise<boolean> | null = null;
  private restoring: Promise<void> | null = null;
  /** Counts the sign-ins: a refresh sent before one of them must not undo it when it answers. */
  private signIns = 0;

  /** The last silent refresh got no answer from the server: no network, not a closed session. */
  readonly unreachable = signal(false);
  private supportMode = false;

  token(): string | null {
    return this.accessToken();
  }

  hasRole(...roles: Role[]): boolean {
    const held = this.roles();
    return roles.some((r) => held.includes(r));
  }

  rememberedCompanyCode(): string {
    try {
      return localStorage.getItem(COMPANY_CODE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  async login(companyCode: string, username: string, password: string): Promise<LoginStep> {
    const res = await this.api.invoke(authLogin, {
      body: { company_code: companyCode.trim().toUpperCase(), username, password },
    });
    try {
      localStorage.setItem(COMPANY_CODE_KEY, companyCode.trim().toUpperCase());
    } catch {
      /* storage unavailable: the code is simply not remembered */
    }
    return this.handle(res);
  }

  /**
   * First password of an invited agent (EF-09). Returns false when the account needs the
   * usual sign-in (privileged roles, second factor).
   */
  async activate(companyCode: string, token: string, password: string): Promise<boolean> {
    const code = companyCode.trim().toUpperCase();
    const res = await this.api.invoke(authActivate, {
      body: { company_code: code, token, password },
    });
    try {
      localStorage.setItem(COMPANY_CODE_KEY, code);
    } catch {
      /* storage unavailable: the code is simply not remembered */
    }
    if (res.step !== 'authenticated') return false;
    this.handle(res);
    return true;
  }

  async verifyMfa(mfaToken: string, code: string): Promise<void> {
    const res = await this.api.invoke(authMfaVerify, { body: { mfa_token: mfaToken, code } });
    this.handle(res);
  }

  /** « Plus tard »: signed in without the second factor, until the end of the delay. */
  async skipMfa(mfaToken: string): Promise<void> {
    const res = await this.api.invoke(authMfaSkip, { body: { mfa_token: mfaToken } });
    this.handle(res);
  }

  /** Starts the enrolment from the banner; confirmed with verifyMfa. */
  async startMfaSetup(): Promise<Extract<LoginStep, { kind: 'mfa_setup' }>> {
    const step = this.handle(await this.api.invoke(authMfaSetup));
    if (step.kind !== 'mfa_setup') throw new Error('mfa_setup expected');
    return step;
  }

  /**
   * EF-48: this tab reads a client's space with a support token (never refreshed, never stored).
   * The team member's own session stays in their other tabs.
   */
  async startSupport(token: string): Promise<void> {
    this.supportMode = true;
    this.signIns++;
    this.accessToken.set(token);
    try {
      this.user.set(await this.api.invoke(authMe));
    } catch (err) {
      this.supportMode = false;
      this.clear();
      throw err;
    }
  }

  async endSupport(): Promise<void> {
    try {
      await this.api.invoke(authSupportEnd);
    } catch {
      /* already over */
    }
    this.supportMode = false;
    this.clear();
    if (await this.refresh()) await this.router.navigateByUrl('/plateforme');
    else await this.router.navigateByUrl('/connexion');
  }

  /** Silent refresh, shared by concurrent callers (single flight). */
  refresh(): Promise<boolean> {
    if (this.supportMode) {
      // The support access ended or expired: never fall back to the team member's session here.
      this.clear();
      return Promise.resolve(false);
    }
    const signIns = this.signIns;
    this.refreshing ??= this.api
      .invoke(authRefresh)
      .then((res) => {
        this.unreachable.set(false);
        if (signIns !== this.signIns) return this.isAuthenticated();
        this.handle(res);
        return true;
      })
      .catch((error: unknown) => {
        if (signIns !== this.signIns) return this.isAuthenticated();
        this.unreachable.set(noAnswer(error));
        this.clear();
        return false;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  /**
   * Restores the session from the refresh cookie, once. Started with the application, awaited by
   * the guards only: public pages show at once. A silent server is not waited for forever; the
   * request is left running (cutting it could lose the rotated cookie) and still counts if it
   * answers later.
   */
  restore(): Promise<void> {
    this.restoring ??= new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.unreachable.set(true);
        resolve();
      }, RESTORE_WAIT_MS);
      void this.refresh().then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
    return this.restoring;
  }

  private readonly beforeLogout = new Set<() => Promise<unknown>>();

  /** Work to do while still signed in (e.g. stop this device's push notifications). */
  onBeforeLogout(task: () => Promise<unknown>): void {
    this.beforeLogout.add(task);
  }

  async logout(): Promise<void> {
    await Promise.allSettled([...this.beforeLogout].map((task) => task()));
    try {
      await this.api.invoke(authLogout);
    } catch {
      /* already logged out server side */
    }
    this.clear();
    await this.router.navigateByUrl('/connexion');
  }

  clear(): void {
    this.accessToken.set(null);
    this.user.set(null);
  }

  private handle(res: AuthResponse): LoginStep {
    if (res.step === 'authenticated' && res.access && res.user) {
      this.signIns++;
      this.unreachable.set(false);
      this.accessToken.set(res.access);
      this.user.set(res.user);
      return { kind: 'authenticated' };
    }
    if (res.step === 'mfa_setup') {
      return {
        kind: 'mfa_setup',
        mfaToken: res.mfa_token ?? '',
        otpauthUrl: res.otpauth_url ?? '',
        secret: res.secret ?? '',
        skipUntil: res.skip_until ?? null,
      };
    }
    return { kind: 'mfa_required', mfaToken: res.mfa_token ?? '' };
  }
}

/** Where a freshly logged-in user lands, according to their roles. */
export function homeFor(session: Session): string {
  if (session.isSuperadmin()) return '/plateforme';
  if (session.hasRole('owner', 'admin')) return '/app/tableau-de-bord';
  return '/agent';
}

/** No network (status 0), or the service worker / proxy answering in place of the server. */
function noAnswer(error: unknown): boolean {
  return error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);
}
