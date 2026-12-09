import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { authJoinConfirm } from '../../api/fn/auth/auth-join-confirm';
import { problemMessage } from '../../core/http/problem';

/** The address of the trusted domain is confirmed: the access is validated (RG-19). */
@Component({
  selector: 'pq-join-confirm-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../auth/login-page.css',
  template: `
    <main class="login pq-grain">
      <div class="pq-aurora" aria-hidden="true"></div>
      <section class="card pq-glass pq-pop-in" aria-labelledby="jc-title">
        <a class="brand" href="/">Point<span>QR</span></a>
        @if (result.isLoading()) {
          <p class="lead">Confirmation…</p>
        } @else if (result.value(); as r) {
          @if (r.status === 'active') {
            <h1 id="jc-title">Accès activé</h1>
            <p class="lead">Connectez-vous avec votre e-mail pour pointer.</p>
          } @else {
            <h1 id="jc-title">Adresse confirmée</h1>
            <p class="lead">Un administrateur va valider votre adhésion.</p>
          }
          <a
            class="pq-btn pq-btn-highlight submit"
            routerLink="/connexion"
            [queryParams]="{ entreprise: r.company_code }"
            >Se connecter</a
          >
        } @else {
          <h1 id="jc-title">Lien inutilisable</h1>
          <p class="pq-error-text" role="alert">{{ error() }}</p>
        }
      </section>
    </main>
  `,
})
export class JoinConfirmPage {
  private readonly api = inject(Api);
  private readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('jeton') ?? '';
  protected readonly result = resource({
    loader: () =>
      this.token
        ? this.api.invoke(authJoinConfirm, { body: { token: this.token } })
        : Promise.reject(new Error('missing')),
  });
  protected readonly error = computed(() =>
    problemMessage(this.result.error(), 'Ce lien est invalide ou expiré.'),
  );
}
