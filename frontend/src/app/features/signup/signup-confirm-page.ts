import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { signupConfirm } from '../../api/fn/signup/signup-confirm';
import { track } from '../../core/analytics/track';
import { problemMessage } from '../../core/http/problem';
import { linkCode } from '../../core/routing/link-code';
import { AuthLayout } from '../auth/auth-layout';

/** EF-51: the link of the e-mail activates the company and starts the 14-day trial. */
@Component({
  selector: 'pq-signup-confirm-page',
  imports: [AuthLayout, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../auth/login-page.css',
  template: `
    <pq-auth-layout
      labelledby="confirm-title"
      scene="building"
      [outcome]="result.isLoading() ? null : result.hasValue() ? 'success' : 'danger'"
    >
      @if (result.isLoading()) {
        <p class="lead">Création de votre espace…</p>
      } @else if (result.hasValue() && result.value(); as r) {
        <h1 id="confirm-title">{{ r.company_name }} est prête</h1>
        <p class="lead">Notez ces informations : elles servent à chaque connexion.</p>
        <dl class="facts">
          <dt>Code entreprise</dt>
          <dd class="pq-mono">{{ r.company_code }}</dd>
          <dt>Identifiant</dt>
          <dd class="pq-mono">{{ r.username }}</dd>
        </dl>
        <p class="lead">
          À la première connexion, vous activerez la double authentification avec une application
          comme Google Authenticator. Un assistant vous guidera ensuite.
        </p>
        <a
          class="pq-btn pq-btn-primary submit"
          routerLink="/connexion"
          [queryParams]="{ entreprise: r.company_code, identifiant: r.username }"
          >Se connecter</a
        >
      } @else {
        <h1 id="confirm-title">Lien inutilisable</h1>
        <p class="pq-error-text" role="alert">{{ error() }}</p>
        <a class="pq-btn" routerLink="/inscription">Recommencer l'inscription</a>
      }
    </pq-auth-layout>
  `,
  styles: `
    .facts {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 8px 16px;
      margin: 0;
      padding: 14px 16px;
      border-radius: var(--pq-radius);
      border: 1px solid var(--pq-accent-line);
      background: var(--pq-accent-soft);
    }
    .facts dt {
      color: var(--pq-text-muted);
    }
    .facts dd {
      margin: 0;
      font-weight: 700;
      word-break: break-all;
    }
  `,
})
export class SignupConfirmPage {
  private readonly api = inject(Api);
  private readonly token = linkCode(inject(ActivatedRoute).snapshot);

  protected readonly result = resource({
    loader: () =>
      this.token
        ? this.api.invoke(signupConfirm, { body: { token: this.token } }).then((created) => {
            track('sign_up');
            return created;
          })
        : Promise.reject(new Error('missing')),
  });
  protected readonly error = computed(() =>
    this.token
      ? problemMessage(this.result.error(), 'Ce lien est invalide ou expiré.')
      : 'Ce lien est incomplet : ouvrez celui reçu par e-mail.',
  );
}
