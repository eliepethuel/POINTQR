import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { offersPublic } from '../../api/fn/offers/offers-public';
import { signupCreate } from '../../api/fn/signup/signup-create';
import { signupLegal } from '../../api/fn/signup/signup-legal';
import type { CountryEnum } from '../../api/models/country-enum';
import type { Offer } from '../../api/models/offer';
import type { OfferRangeEnum } from '../../api/models/offer-range-enum';
import type { SignupRequest } from '../../api/models/signup-request';
import { platformPublicStatus } from '../../api/fn/platform-status/platform-public-status';
import { track } from '../../core/analytics/track';
import { problemMessage } from '../../core/http/problem';
import { capacityOf, priceOf } from '../../shared/offers';
import { PasswordRule, passwordAccepted } from '../../shared/ui/password-rule';
import { RevealPassword } from '../../shared/ui/reveal-password';
import { AuthLayout } from '../auth/auth-layout';

const COUNTRIES: { code: CountryEnum; name: string }[] = [
  { code: 'CI', name: "Côte d'Ivoire" },
  { code: 'BJ', name: 'Bénin' },
  { code: 'BF', name: 'Burkina Faso' },
  { code: 'CM', name: 'Cameroun' },
  { code: 'CG', name: 'Congo' },
  { code: 'CD', name: 'RD Congo' },
  { code: 'GA', name: 'Gabon' },
  { code: 'GN', name: 'Guinée' },
  { code: 'ML', name: 'Mali' },
  { code: 'NE', name: 'Niger' },
  { code: 'SN', name: 'Sénégal' },
  { code: 'TG', name: 'Togo' },
  { code: 'FR', name: 'France' },
];

/** A head-count bracket of the form, and the offer it leads to (same rule as the server). */
export interface Bracket {
  /** Sent as ``expected_agents``: the upper bound, or the first number past the last offer. */
  readonly agents: number;
  readonly label: string;
  readonly offer: Offer;
}

/**
 * Brackets built from the published catalogue, so they always match the offers and their
 * prices: the free offer, then each sized offer of the range, then « sur devis ».
 */
export function bracketsOf(offers: readonly Offer[], range: OfferRangeEnum): Bracket[] {
  const free = offers.find((o) => o.is_free && o.is_active);
  const sized = offers
    .filter((o) => o.range === range && !o.is_free && !o.on_quote)
    .flatMap((offer) => (offer.max_agents == null ? [] : [{ offer, max: offer.max_agents }]))
    .sort((a, b) => a.max - b.max);
  const quote = offers.find((o) => o.range === range && o.on_quote);
  const brackets: Bracket[] = [];
  let from = 1;
  if (free?.max_agents) {
    brackets.push({ agents: free.max_agents, label: `1 à ${free.max_agents} agents`, offer: free });
    from = free.max_agents + 1;
  }
  for (const { offer, max } of sized) {
    if (max < from) continue;
    brackets.push({ agents: max, label: `${from} à ${max} agents`, offer });
    from = max + 1;
  }
  if (quote) brackets.push({ agents: from, label: `Plus de ${from - 1} agents`, offer: quote });
  return brackets;
}

/**
 * « Créer mon entreprise » (EF-50): the organisation, then the main administrator and the
 * acceptance of the CGU and of the data processing agreement; a link confirms the e-mail.
 */
@Component({
  selector: 'pq-signup-page',
  imports: [AuthLayout, FormsModule, PasswordRule, RevealPassword, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './signup-page.html',
  styleUrls: ['../auth/login-page.css', './signup-page.css'],
})
export class SignupPage {
  private readonly api = inject(Api);
  protected readonly countries = COUNTRIES;
  protected readonly legal = resource({ loader: () => this.api.invoke(signupLegal) });
  protected readonly offers = resource({ loader: () => this.api.invoke(offersPublic) });
  /** Sign-up may be closed by the PointQR team (Control Center → Paramètres). */
  protected readonly status = resource({
    loader: () => this.api.invoke(platformPublicStatus).catch(() => null),
  });
  protected readonly priceOf = priceOf;
  protected readonly capacityOf = capacityOf;

  protected readonly range = signal<OfferRangeEnum>('general');
  protected readonly agents = signal<number | null>(null);
  protected readonly brackets = computed(() =>
    bracketsOf(this.offers.hasValue() ? this.offers.value() : [], this.range()),
  );
  protected readonly bracket = computed(
    () => this.brackets().find((b) => b.agents === this.agents()) ?? null,
  );

  protected readonly step = signal<0 | 1 | 'sent'>(0);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly passwordAccepted = passwordAccepted;
  protected confirmPassword = '';
  protected form: SignupRequest = {
    legal_name: '',
    sector: '',
    country: 'CI',
    phone: '',
    company_email: '',
    expected_agents: 0,
    full_name: '',
    email: '',
    password: '',
    accept_terms: false,
    accept_dpa: false,
    website: '',
  };

  protected setRange(range: OfferRangeEnum): void {
    this.range.set(range);
    this.agents.set(null); // the brackets differ from one range to the other
  }

  protected next(): void {
    this.error.set(null);
    this.step.set(1);
    track('sign_up_start');
  }

  protected async submit(): Promise<void> {
    if (!passwordAccepted(this.form.password)) {
      this.error.set('Mot de passe refusé : 10 caractères au moins, pas uniquement des chiffres.');
      return;
    }
    if (this.form.password !== this.confirmPassword) {
      this.error.set('Les deux mots de passe ne correspondent pas.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(signupCreate, {
        body: {
          ...this.form,
          company_email: this.form.company_email || undefined,
          offer_range: this.range(),
          expected_agents: this.agents() ?? 0,
        },
      });
      if (this.step() !== 'sent') track('sign_up_sent');
      this.step.set('sent');
    } catch (err) {
      this.error.set(problemMessage(err, 'Inscription impossible pour le moment.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async resend(): Promise<void> {
    // Same request again: the server sends a fresh link to an address waiting for confirmation.
    await this.submit();
  }
}
