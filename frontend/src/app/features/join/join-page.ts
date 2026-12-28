import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { authJoin } from '../../api/fn/auth/auth-join';
import { authJoinCheck } from '../../api/fn/auth/auth-join-check';
import type { JoinResult } from '../../api/models/join-result';
import { problemMessage } from '../../core/http/problem';
import { unitLabel } from '../../shared/org-unit';
import { RevealPassword } from '../../shared/ui/reveal-password';
import { AuthLayout } from '../auth/auth-layout';

/**
 * An employee joins their company with the collective QR or code shown by an administrator
 * (EF-52). The code alone gives no right: the account stays « en attente » until validated.
 */
@Component({
  selector: 'pq-join-page',
  imports: [AuthLayout, FormsModule, RouterLink, RevealPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../auth/login-page.css', '../signup/signup-page.css'],
  template: `
    <pq-auth-layout labelledby="join-title" scene="people" [outcome]="outcome()">
      @if (done(); as d) {
        @if (d.state === 'confirm_email') {
          <h1 id="join-title">Confirmez votre adresse</h1>
          <p class="lead">
            Un lien vient d'être envoyé à <strong>{{ d.username }}</strong>. Ouvrez-le dans les 48
            heures : votre accès sera activé aussitôt.
          </p>
        } @else {
          <h1 id="join-title">Bienvenue {{ firstNames }} !</h1>
          <p class="lead">
            Votre demande est envoyée. Un administrateur de {{ company() }} va valider votre
            adhésion. Vous recevrez un e-mail ; vous pourrez alors pointer.
          </p>
        }
        @if (d.org_unit) {
          <p class="unit">
            Votre {{ unitLabel(d.org_unit_kind) }} : <strong>{{ d.org_unit }}</strong>
          </p>
        }
        <p class="lead">
          Votre identifiant : <strong class="pq-mono">{{ d.username }}</strong> · code entreprise
          <strong class="pq-mono">{{ companyCode }}</strong>
        </p>
        <a
          class="pq-btn pq-btn-primary submit"
          routerLink="/connexion"
          [queryParams]="{ entreprise: companyCode, identifiant: d.username }"
          >Se connecter</a
        >
      } @else if (manual()) {
        <h1 id="join-title">Rejoindre mon entreprise</h1>
        <p class="lead">Saisissez les codes affichés par votre administrateur.</p>
        <form class="form" (ngSubmit)="useCodes()" #codes="ngForm">
          <label class="pq-field">
            <span class="pq-label">Code entreprise</span>
            <input
              class="pq-input pq-mono"
              name="company"
              [(ngModel)]="companyCode"
              maxlength="12"
              required
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">Code d'adhésion</span>
            <input
              class="pq-input pq-mono"
              name="code"
              [(ngModel)]="code"
              maxlength="12"
              required
            />
          </label>
          <button class="pq-btn pq-btn-primary submit" type="submit" [disabled]="!codes.valid">
            Continuer
          </button>
        </form>
      } @else if (info.isLoading()) {
        <p class="lead">Vérification du code…</p>
      } @else if (info.error()) {
        <h1 id="join-title">Code inutilisable</h1>
        <p class="pq-error-text" role="alert">{{ infoError() }}</p>
        <button type="button" class="pq-btn" (click)="manual.set(true)">
          Saisir un autre code
        </button>
      } @else if (info.hasValue() && info.value(); as i) {
        <h1 id="join-title">Rejoindre {{ i.company }}</h1>
        @if (i.org_unit) {
          <p class="unit">
            Votre {{ unitLabel(i.org_unit_kind) }} : <strong>{{ i.org_unit }}</strong>
          </p>
        }
        <p class="lead">
          Créez votre accès PointQR. Un administrateur validera votre adhésion avant votre premier
          pointage.
        </p>
        <form class="form" (ngSubmit)="submit()" #form="ngForm">
          <div class="pair">
            <label class="pq-field">
              <span class="pq-label">Nom</span>
              <input
                class="pq-input"
                name="last_name"
                [(ngModel)]="lastName"
                autocomplete="family-name"
                required
              />
            </label>
            <label class="pq-field">
              <span class="pq-label">Prénoms</span>
              <input
                class="pq-input"
                name="first_names"
                [(ngModel)]="firstNames"
                autocomplete="given-name"
                required
              />
            </label>
          </div>
          <label class="pq-field">
            <span class="pq-label">E-mail (ce sera votre identifiant)</span>
            <input
              class="pq-input"
              type="email"
              name="email"
              [(ngModel)]="email"
              autocomplete="email"
              required
              email
            />
            @if (i.email_domain) {
              <span class="hint"
                >Avec une adresse en &#64;{{ i.email_domain }}, votre accès est validé dès la
                confirmation de l'e-mail.</span
              >
            }
          </label>
          <label class="pq-field">
            <span class="pq-label">Téléphone (facultatif)</span>
            <input
              class="pq-input"
              type="tel"
              name="phone"
              [(ngModel)]="phone"
              autocomplete="tel"
            />
          </label>
          <div class="pair">
            <label class="pq-field">
              <span class="pq-label">Mot de passe</span>
              <input
                class="pq-input"
                type="password"
                name="password"
                [(ngModel)]="password"
                autocomplete="new-password"
                minlength="10"
                required
              />
            </label>
            <label class="pq-field">
              <span class="pq-label">Confirmation</span>
              <input
                class="pq-input"
                type="password"
                name="confirm"
                [(ngModel)]="confirm"
                autocomplete="new-password"
                required
              />
            </label>
          </div>
          @if (error(); as message) {
            <p class="pq-error-text" role="alert">{{ message }}</p>
          }
          <button
            class="pq-btn pq-btn-primary submit"
            type="submit"
            [disabled]="busy() || !form.valid"
          >
            {{ busy() ? 'Envoi…' : 'Rejoindre' }}
          </button>
        </form>
      }
    </pq-auth-layout>
  `,
  styles: `
    .unit {
      margin: 0;
      padding: 12px 16px;
      border-radius: var(--pq-radius);
      background: var(--pq-accent-soft);
      color: var(--pq-text);
    }
  `,
})
export class JoinPage {
  private readonly api = inject(Api);
  private readonly route = inject(ActivatedRoute).snapshot;
  protected readonly unitLabel = unitLabel;

  /** « /rejoindre/ENTREPRISE/CODE », or « ?entreprise=…&code=… » in the older links. */
  protected companyCode =
    this.route.paramMap.get('company') ?? this.route.queryParamMap.get('entreprise') ?? '';
  protected code = this.route.paramMap.get('code') ?? this.route.queryParamMap.get('code') ?? '';
  protected readonly manual = signal(!(this.companyCode && this.code));
  private readonly codes = signal({ company: this.companyCode, code: this.code });

  protected lastName = '';
  protected firstNames = '';
  protected email = '';
  protected phone = '';
  protected password = '';
  protected confirm = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<JoinResult | null>(null);

  protected readonly info = resource({
    params: () => (this.manual() ? undefined : this.codes()),
    loader: ({ params }) =>
      this.api.invoke(authJoinCheck, { entreprise: params.company, code: params.code }),
  });
  protected readonly infoError = computed(() =>
    problemMessage(this.info.error(), 'Ce code est invalide ou expiré.'),
  );

  protected readonly company = computed(() =>
    this.info.hasValue() ? this.info.value()?.company : undefined,
  );
  protected readonly outcome = computed(() => {
    const done = this.done();
    if (done) return done.state === 'confirm_email' ? 'info' : 'success';
    return !this.manual() && !this.info.isLoading() && this.info.error() ? 'danger' : null;
  });

  protected useCodes(): void {
    this.companyCode = this.companyCode.trim().toUpperCase();
    this.code = this.code.trim().toUpperCase();
    this.codes.set({ company: this.companyCode, code: this.code });
    this.manual.set(false);
  }

  protected async submit(): Promise<void> {
    if (this.password !== this.confirm) {
      this.error.set('Les deux mots de passe ne correspondent pas.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      this.done.set(
        await this.api.invoke(authJoin, {
          body: {
            company_code: this.companyCode,
            code: this.code,
            last_name: this.lastName,
            first_names: this.firstNames,
            email: this.email,
            phone: this.phone,
            password: this.password,
          },
        }),
      );
    } catch (err) {
      this.error.set(problemMessage(err, 'Adhésion impossible.'));
    } finally {
      this.busy.set(false);
    }
  }
}
