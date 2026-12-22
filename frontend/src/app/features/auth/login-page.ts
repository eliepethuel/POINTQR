import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import QRCode from 'qrcode';

import { type LoginStep, Session, homeFor } from '../../core/auth/session';
import { asProblem, problemMessage } from '../../core/http/problem';
import { OtpInput } from './otp-input';
import { RevealPassword } from '../../shared/ui/reveal-password';
import { AuthLayout } from './auth-layout';

@Component({
  selector: 'pq-login-page',
  imports: [AuthLayout, DatePipe, FormsModule, OtpInput, RouterLink, RevealPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login-page.html',
  styleUrl: './login-page.css',
})
export class LoginPage {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly otp = viewChild(OtpInput);

  private readonly query = this.route.snapshot.queryParamMap;
  protected companyCode = this.query.get('entreprise') ?? this.session.rememberedCompanyCode();
  protected username = this.query.get('identifiant') ?? '';
  protected password = '';

  protected readonly step = signal<LoginStep | null>(null);
  protected readonly qrDataUrl = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly shake = signal(false);

  /** Locked account: seconds left before the next try, counted down on screen. */
  private readonly secondsLeft = signal<number | null>(null);
  private countdown?: ReturnType<typeof setInterval>;
  protected readonly lock = computed(() => {
    const left = this.secondsLeft();
    if (left === null) return null;
    const minutes = Math.floor(left / 60);
    const seconds = left % 60;
    const time = minutes ? `${minutes} min ${String(seconds).padStart(2, '0')} s` : `${seconds} s`;
    return { over: left === 0, time };
  });

  /** Opened without a network: a signed-in person lands here too, and deserves to know why. */
  protected readonly offline = this.session.unreachable;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.countdown));
  }

  /** Starts the page again: the session comes back by itself when it is still open. */
  protected retry(): void {
    window.location.reload();
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.unlock();
    try {
      const step = await this.session.login(this.companyCode, this.username, this.password);
      if (step.kind === 'authenticated') {
        await this.goHome();
        return;
      }
      if (step.kind === 'mfa_setup') {
        this.qrDataUrl.set(
          await QRCode.toDataURL(step.otpauthUrl, {
            margin: 1,
            width: 220,
            color: { dark: '#0E0F1A', light: '#FFFFFF' },
          }),
        );
      }
      this.step.set(step);
    } catch (err) {
      const problem = asProblem(err);
      if (problem?.code === 'account_locked' && problem.retry_after) {
        this.startCountdown(problem.retry_after);
        this.fail(null);
      } else {
        this.fail(problemMessage(err, 'Connexion impossible.'));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async verify(code: string): Promise<void> {
    const step = this.step();
    if (!step || step.kind === 'authenticated' || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.session.verifyMfa(step.mfaToken, code);
      await this.goHome();
    } catch (err) {
      this.fail(problemMessage(err, 'Code incorrect.'));
      this.otp()?.reset();
    } finally {
      this.busy.set(false);
    }
  }

  /** New administrator: signed in now, the second factor before the end of the delay. */
  protected async later(): Promise<void> {
    const step = this.step();
    if (!step || step.kind !== 'mfa_setup' || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.session.skipMfa(step.mfaToken);
      await this.goHome();
    } catch (err) {
      this.fail(problemMessage(err, 'La double authentification est obligatoire.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected back(): void {
    this.step.set(null);
    this.qrDataUrl.set(null);
    this.error.set(null);
  }

  /** Counts from the clock, not from the ticks: a phone put to sleep shows the right time. */
  private startCountdown(seconds: number): void {
    const end = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      this.secondsLeft.set(left);
      if (left === 0) clearInterval(this.countdown);
    };
    clearInterval(this.countdown);
    this.countdown = setInterval(tick, 1000);
    tick();
  }

  private unlock(): void {
    clearInterval(this.countdown);
    this.secondsLeft.set(null);
  }

  private fail(message: string | null): void {
    this.error.set(message);
    this.shake.set(false);
    requestAnimationFrame(() => this.shake.set(true));
    setTimeout(() => this.shake.set(false), 500);
  }

  private async goHome(): Promise<void> {
    const next = this.route.snapshot.queryParamMap.get('suite');
    await this.router.navigateByUrl(next && next.startsWith('/') ? next : homeFor(this.session));
  }
}
