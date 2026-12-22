import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import QRCode from 'qrcode';

import { type LoginStep, Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { Drawer } from '../../shared/ui/drawer';
import { OtpInput } from '../auth/otp-input';

type Setup = Extract<LoginStep, { kind: 'mfa_setup' }>;

/**
 * A new administrator signed in with « Plus tard »: reminder of the deadline of the second
 * factor, and its enrolment without leaving the page (QR, then the first code).
 */
@Component({
  selector: 'pq-mfa-banner',
  imports: [DatePipe, Drawer, OtpInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.mfaSetupDue(); as due) {
      <p class="banner" role="status">
        Activez la double authentification avant le {{ due | date: 'dd/MM/yyyy' }} : ensuite, elle
        sera demandée pour vous connecter.
        <button type="button" class="act" [disabled]="busy()" (click)="start()">
          Activer maintenant
        </button>
      </p>
    }
    <pq-drawer
      [open]="!!setup()"
      title="Activer la double authentification"
      (closed)="setup.set(null)"
    >
      @if (setup(); as s) {
        <p class="lead">
          Scannez ce code avec Google Authenticator, Microsoft Authenticator ou FreeOTP, puis
          saisissez le code à 6 chiffres affiché. Il vous sera demandé à chaque connexion, pas
          pendant que vous restez connecté.
        </p>
        @if (qr(); as src) {
          <img
            class="qr"
            [src]="src"
            width="220"
            height="220"
            alt="QR code de l'authentificateur"
          />
        }
        <p class="secret">
          Clé manuelle : <code class="pq-mono">{{ s.secret }}</code>
        </p>
        <pq-otp-input [disabled]="busy()" (completed)="verify($event)" />
        @if (error(); as e) {
          <p class="error" role="alert">{{ e }}</p>
        }
      }
    </pq-drawer>
    @if (!setup() && error(); as e) {
      <p class="banner error" role="alert">{{ e }}</p>
    }
    @if (done()) {
      <p class="banner ok" role="status">
        Double authentification activée : le code vous sera demandé à la prochaine connexion.
      </p>
    }
  `,
  styles: `
    .banner {
      margin: 0 0 16px;
      padding: 10px 14px;
      border-radius: 12px;
      font-size: 0.875rem;
      border: 1px solid currentColor;
      color: var(--pq-highlight);
    }
    .act {
      margin-left: 8px;
      padding: 2px 10px;
      border-radius: 999px;
      border: 1px solid currentColor;
      background: none;
      color: inherit;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .lead {
      color: var(--pq-text-muted);
      font-size: 0.875rem;
    }
    .qr {
      display: block;
      margin: 16px auto;
      border-radius: 12px;
    }
    .secret {
      text-align: center;
      font-size: 0.8125rem;
      word-break: break-all;
    }
    .banner.error,
    .error {
      color: var(--pq-danger);
    }
    .banner.ok {
      color: var(--pq-accent-text);
    }
  `,
})
export class MfaBanner {
  protected readonly session = inject(Session);
  private readonly otp = viewChild(OtpInput);

  protected readonly setup = signal<Setup | null>(null);
  protected readonly qr = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal(false);

  protected async start(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.done.set(false);
    try {
      const step = await this.session.startMfaSetup();
      this.qr.set(
        await QRCode.toDataURL(step.otpauthUrl, {
          margin: 1,
          width: 220,
          color: { dark: '#0E0F1A', light: '#FFFFFF' },
        }),
      );
      this.setup.set(step);
    } catch (err) {
      this.error.set(problemMessage(err, "Impossible de démarrer l'activation."));
    } finally {
      this.busy.set(false);
    }
  }

  protected async verify(code: string): Promise<void> {
    const step = this.setup();
    if (!step || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.session.verifyMfa(step.mfaToken, code);
      this.setup.set(null);
      this.done.set(true);
    } catch (err) {
      this.error.set(problemMessage(err, 'Code incorrect.'));
      this.otp()?.reset();
    } finally {
      this.busy.set(false);
    }
  }
}
