import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { signupCreate } from '../../api/fn/signup/signup-create';
import { signupLegal } from '../../api/fn/signup/signup-legal';
import type { CountryEnum } from '../../api/models/country-enum';
import type { SignupRequest } from '../../api/models/signup-request';
import type { SizeEnum } from '../../api/models/size-enum';
import { problemMessage } from '../../core/http/problem';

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

const SIZES: { value: SizeEnum; label: string }[] = [
  { value: '1-10', label: '1 à 10 personnes' },
  { value: '11-50', label: '11 à 50 personnes' },
  { value: '51-200', label: '51 à 200 personnes' },
  { value: '201-500', label: '201 à 500 personnes' },
  { value: '500+', label: 'Plus de 500 personnes' },
];

/**
 * « Créer mon entreprise » (EF-50): the organisation, then the main administrator and the
 * acceptance of the CGU and of the data processing agreement; a link confirms the e-mail.
 */
@Component({
  selector: 'pq-signup-page',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './signup-page.html',
  styleUrls: ['../auth/login-page.css', './signup-page.css'],
})
export class SignupPage {
  private readonly api = inject(Api);
  protected readonly countries = COUNTRIES;
  protected readonly sizes = SIZES;
  protected readonly legal = resource({ loader: () => this.api.invoke(signupLegal) });

  protected readonly step = signal<0 | 1 | 'sent'>(0);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected confirmPassword = '';
  protected form: SignupRequest = {
    legal_name: '',
    sector: '',
    country: 'CI',
    phone: '',
    company_email: '',
    size: '11-50',
    full_name: '',
    email: '',
    password: '',
    accept_terms: false,
    accept_dpa: false,
    website: '',
  };

  protected next(): void {
    this.error.set(null);
    this.step.set(1);
  }

  protected async submit(): Promise<void> {
    if (this.form.password !== this.confirmPassword) {
      this.error.set('Les deux mots de passe ne correspondent pas.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(signupCreate, {
        body: { ...this.form, company_email: this.form.company_email || undefined },
      });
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
