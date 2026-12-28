import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { authActivationCheck } from '../../api/fn/auth/auth-activation-check';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { linkCode } from '../../core/routing/link-code';
import { PasswordRule, passwordAccepted } from '../../shared/ui/password-rule';
import { RevealPassword } from '../../shared/ui/reveal-password';
import { AuthLayout } from './auth-layout';

/**
 * EF-09: the agent opens the link of their invitation (e-mail or QR shown by HR), chooses a
 * password and lands in the agent app, where the phone is bound at the first check-in.
 * The same page sets a new password from a reset link (forgotten password, administrator).
 */
@Component({
  selector: 'pq-activation-page',
  imports: [AuthLayout, FormsModule, PasswordRule, RouterLink, RevealPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './login-page.css',
  template: `
    <pq-auth-layout
      labelledby="activation-title"
      scene="lock"
      [outcome]="!info.isLoading() && (info.error() || !hasLink) ? 'danger' : null"
    >
      @if (info.isLoading()) {
        <p class="lead">Vérification du lien…</p>
      } @else if (info.error() || !hasLink) {
        <h1 id="activation-title">Lien inutilisable</h1>
        <p class="pq-error-text" role="alert">{{ linkError() }}</p>
        <a class="pq-btn" routerLink="/connexion">Aller à la connexion</a>
      } @else if (info.hasValue() && info.value(); as i) {
        <h1 id="activation-title">Bonjour {{ i.first_name }}</h1>
        <p class="lead">Choisissez votre mot de passe PointQR chez {{ i.company }}.</p>
        <p class="lead">
          Votre identifiant : <strong class="pq-mono">{{ i.username }}</strong>
        </p>
        <form class="form" (ngSubmit)="submit()" #form="ngForm">
          <label class="pq-field">
            <span class="pq-label">Mot de passe</span>
            <input
              class="pq-input"
              type="password"
              name="password"
              [(ngModel)]="password"
              [attr.aria-invalid]="password && !passwordAccepted(password) ? true : null"
              autocomplete="new-password"
              minlength="10"
              required
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">Confirmez le mot de passe</span>
            <input
              class="pq-input"
              type="password"
              name="confirm"
              [(ngModel)]="confirm"
              [attr.aria-invalid]="confirm && confirm !== password ? true : null"
              autocomplete="new-password"
              required
            />
          </label>
          <pq-password-rule [password]="password" [confirm]="confirm" />
          @if (error(); as message) {
            <p class="pq-error-text" role="alert">{{ message }}</p>
          }
          <button
            class="pq-btn pq-btn-primary submit"
            type="submit"
            [disabled]="busy() || !form.valid"
          >
            {{ busy() ? 'Enregistrement…' : 'Enregistrer mon mot de passe' }}
          </button>
        </form>
      }
    </pq-auth-layout>
  `,
})
export class ActivationPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute).snapshot;

  // /activation/ENTREPRISE/code; the query parameters are those of the links sent before.
  private readonly company =
    this.route.paramMap.get('company') ?? this.route.queryParamMap.get('entreprise') ?? '';
  private readonly token = linkCode(this.route);
  protected readonly hasLink = Boolean(this.company && this.token);
  protected readonly passwordAccepted = passwordAccepted;
  protected password = '';
  protected confirm = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly info = resource({
    loader: () =>
      this.hasLink
        ? this.api.invoke(authActivationCheck, { entreprise: this.company, jeton: this.token })
        : Promise.reject(new Error('missing')),
  });
  protected readonly linkError = computed(() =>
    this.hasLink
      ? problemMessage(this.info.error(), 'Ce lien est invalide ou expiré.')
      : 'Ce lien est incomplet : ouvrez celui reçu par e-mail ou scannez le QR du service RH.',
  );

  protected async submit(): Promise<void> {
    if (!passwordAccepted(this.password)) {
      this.error.set('Mot de passe refusé : 10 caractères au moins, pas uniquement des chiffres.');
      return;
    }
    if (this.password !== this.confirm) {
      this.error.set('Les deux mots de passe ne correspondent pas.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const signedIn = await this.session.activate(this.company, this.token, this.password);
      await this.router.navigateByUrl(signedIn ? '/agent' : '/connexion');
    } catch (err) {
      this.error.set(problemMessage(err, 'Activation impossible.'));
    } finally {
      this.busy.set(false);
    }
  }
}
