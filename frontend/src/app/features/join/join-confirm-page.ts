import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { authJoinConfirm } from '../../api/fn/auth/auth-join-confirm';
import { problemMessage } from '../../core/http/problem';
import { linkCode } from '../../core/routing/link-code';
import { unitLabel } from '../../shared/org-unit';
import { AuthLayout } from '../auth/auth-layout';

/** The address of the trusted domain is confirmed: the access is validated (RG-19). */
@Component({
  selector: 'pq-join-confirm-page',
  imports: [AuthLayout, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../auth/login-page.css',
  template: `
    <pq-auth-layout
      labelledby="jc-title"
      scene="people"
      [outcome]="result.isLoading() ? null : result.hasValue() ? 'success' : 'danger'"
    >
      @if (result.isLoading()) {
        <p class="lead">Confirmation…</p>
      } @else if (result.hasValue() && result.value(); as r) {
        @if (r.status === 'active') {
          <h1 id="jc-title">Accès activé</h1>
          <p class="lead">Connectez-vous avec votre e-mail pour pointer.</p>
        } @else {
          <h1 id="jc-title">Adresse confirmée</h1>
          <p class="lead">Un administrateur va valider votre adhésion.</p>
        }
        @if (r.org_unit) {
          <p class="lead">
            Votre {{ unitLabel(r.org_unit_kind) }} : <strong>{{ r.org_unit }}</strong>
          </p>
        }
        <a
          class="pq-btn pq-btn-primary submit"
          routerLink="/connexion"
          [queryParams]="{ entreprise: r.company_code }"
          >Se connecter</a
        >
      } @else {
        <h1 id="jc-title">Lien inutilisable</h1>
        <p class="pq-error-text" role="alert">{{ error() }}</p>
      }
    </pq-auth-layout>
  `,
})
export class JoinConfirmPage {
  private readonly api = inject(Api);
  protected readonly unitLabel = unitLabel;
  private readonly token = linkCode(inject(ActivatedRoute).snapshot);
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
