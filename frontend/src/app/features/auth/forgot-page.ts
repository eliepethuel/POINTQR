import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { authForgotPassword } from '../../api/fn/auth/auth-forgot-password';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';

/**
 * Forgotten password: a single-use link is e-mailed if an account with an address matches.
 * The answer is the same in every case, so the page never reveals whether an account exists.
 */
@Component({
  selector: 'pq-forgot-page',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './login-page.css',
  template: `
    <main class="login pq-grain">
      <div class="pq-aurora" aria-hidden="true"></div>
      <section class="card pq-glass pq-pop-in" aria-labelledby="forgot-title">
        <a class="brand" href="/">Point<span>QR</span></a>
        <h1 id="forgot-title">Mot de passe oublié</h1>
        @if (sent()) {
          <p class="lead" role="status">
            Si un compte correspond et possède une adresse e-mail, un lien vient d'y être envoyé. Il
            est valable une heure et ne sert qu'une fois.
          </p>
          <p class="lead">
            Pas d'adresse e-mail sur votre compte ? Demandez à votre administrateur de réinitialiser
            votre mot de passe : il vous montrera un QR code à scanner.
          </p>
          <a class="pq-btn" routerLink="/connexion">Retour à la connexion</a>
        } @else {
          <p class="lead">
            Indiquez votre code entreprise et votre identifiant (ou votre adresse e-mail).
          </p>
          <form class="form" (ngSubmit)="submit()" #form="ngForm">
            <label class="pq-field">
              <span class="pq-label">Code entreprise</span>
              <input
                class="pq-input glow pq-mono"
                name="company"
                [(ngModel)]="companyCode"
                autocomplete="organization"
                maxlength="12"
                required
              />
            </label>
            <label class="pq-field">
              <span class="pq-label">Identifiant ou e-mail</span>
              <input
                class="pq-input glow"
                name="identifier"
                [(ngModel)]="identifier"
                autocomplete="username"
                required
              />
            </label>
            @if (error(); as message) {
              <p class="pq-error-text" role="alert">{{ message }}</p>
            }
            <button
              class="pq-btn pq-btn-highlight submit"
              type="submit"
              [disabled]="busy() || !form.valid"
            >
              {{ busy() ? 'Envoi…' : 'Recevoir un lien' }}
            </button>
          </form>
          <p class="lead signup"><a routerLink="/connexion">Retour à la connexion</a></p>
        }
      </section>
    </main>
  `,
})
export class ForgotPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  protected companyCode = this.query.get('entreprise') ?? this.session.rememberedCompanyCode();
  protected identifier = '';
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(authForgotPassword, {
        body: {
          company_code: this.companyCode.trim().toUpperCase(),
          identifier: this.identifier.trim(),
        },
      });
      this.sent.set(true);
    } catch (err) {
      this.error.set(problemMessage(err, 'Réessayez dans quelques minutes.'));
    } finally {
      this.busy.set(false);
    }
  }
}
