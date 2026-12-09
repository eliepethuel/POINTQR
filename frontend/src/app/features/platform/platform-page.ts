import { DatePipe, UpperCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { platformCompaniesChangeOffer } from '../../api/fn/platform/platform-companies-change-offer';
import { platformCompaniesList } from '../../api/fn/platform/platform-companies-list';
import { platformCompaniesOnboard } from '../../api/fn/platform/platform-companies-onboard';
import { platformCompaniesReactivate } from '../../api/fn/platform/platform-companies-reactivate';
import { platformCompaniesSubscriptionHistory } from '../../api/fn/platform/platform-companies-subscription-history';
import { platformCompaniesSuspend } from '../../api/fn/platform/platform-companies-suspend';
import { platformOffersCreate } from '../../api/fn/platform/platform-offers-create';
import { platformOffersList } from '../../api/fn/platform/platform-offers-list';
import { platformOffersPartialUpdate } from '../../api/fn/platform/platform-offers-partial-update';
import { platformStats } from '../../api/fn/platform/platform-stats';
import type { AssignOfferRequest } from '../../api/models/assign-offer-request';
import type { Company } from '../../api/models/company';
import type { FeaturesEnum } from '../../api/models/features-enum';
import type { Offer } from '../../api/models/offer';
import type { OfferRequest } from '../../api/models/offer-request';
import type { OnboardingRequest } from '../../api/models/onboarding-request';
import type { SubscriptionEvent } from '../../api/models/subscription-event';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { Drawer } from '../../shared/ui/drawer';
import { PageHeader } from '../../shared/ui/page-header';
import { FEATURE_LABELS, limitOf, priceOf } from '../../shared/offers';
import { ToastService } from '../../shared/ui/toast';
import { CompanyFile } from './company-file';
import { PaymentsPanel } from './payments-panel';
import { RenewalsPanel } from './renewals-panel';
import { PLATFORM_ROLES, TeamPanel } from './team-panel';

const STEPS = ['Entreprise', 'Abonnement', 'Administrateur', 'Récapitulatif'] as const;

type Tab = 'companies' | 'offers' | 'team' | 'renewals' | 'payments';

const COMPANY_STATUS: Record<string, string> = {
  pending: 'en attente',
  active: 'active',
  suspended: 'suspendue',
  archived: 'archivée',
};

const EVENT_LABELS: Record<string, string> = {
  offer_assigned: 'Offre attribuée',
  offer_changed: "Changement d'offre",
  status_changed: "Changement d'état",
};

/**
 * Editor console: companies, their subscription, the offer catalogue and the 4-step onboarding
 * wizard (EF-01 to EF-04, EF-44, EF-60).
 */
@Component({
  selector: 'pq-platform-page',
  imports: [
    DatePipe,
    UpperCasePipe,
    FormsModule,
    PageHeader,
    Drawer,
    CountUp,
    RevealOnScroll,
    CompanyFile,
    TeamPanel,
    RenewalsPanel,
    PaymentsPanel,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './platform-page.html',
  styleUrl: './platform-page.css',
})
export class PlatformPage {
  protected readonly statusLabels = COMPANY_STATUS;
  protected readonly featureLabels = FEATURE_LABELS;
  protected readonly features = Object.keys(FEATURE_LABELS) as FeaturesEnum[];
  protected readonly eventLabels = EVENT_LABELS;
  protected readonly priceOf = priceOf;
  protected readonly limitOf = limitOf;
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly steps = STEPS;
  protected readonly stats = resource({ loader: () => this.api.invoke(platformStats) });
  protected readonly companies = resource({
    loader: () => this.api.invoke(platformCompaniesList, { limit: 200 }),
  });

  protected readonly offers = resource({ loader: () => this.api.invoke(platformOffersList) });

  // EF-49: each editor role sees the tabs and buttons of its job.
  private readonly session = inject(Session);
  protected readonly role = this.session.platformRole;
  protected readonly isAdmin = computed(() => this.role() === 'superadmin');
  protected readonly canSupport = computed(() => ['superadmin', 'support'].includes(this.role()));
  protected readonly roleLabel = computed(
    () => PLATFORM_ROLES[this.role() as keyof typeof PLATFORM_ROLES] ?? '',
  );
  protected readonly tabs = computed(() => {
    const all: { key: Tab; label: string; roles: string[] }[] = [
      { key: 'companies', label: 'Entreprises', roles: ['superadmin', 'support', 'finance'] },
      { key: 'payments', label: 'Paiements', roles: ['superadmin', 'finance'] },
      { key: 'renewals', label: 'Renouvellements', roles: ['superadmin', 'finance'] },
      { key: 'offers', label: 'Catalogue des offres', roles: ['superadmin'] },
      { key: 'team', label: 'Équipe PointQR', roles: ['superadmin'] },
    ];
    return all.filter((t) => t.roles.includes(this.role()));
  });
  protected readonly tab = signal<Tab>('companies');
  protected readonly fileOf = signal<Company | null>(null);

  protected readonly wizardOpen = signal(false);
  protected readonly step = signal(0);
  protected readonly busy = signal(false);
  protected form: OnboardingRequest = this.empty();

  protected openWizard(): void {
    this.form = this.empty();
    this.step.set(0);
    this.wizardOpen.set(true);
  }

  protected next(): void {
    this.step.update((s) => Math.min(STEPS.length - 1, s + 1));
  }

  protected previous(): void {
    this.step.update((s) => Math.max(0, s - 1));
  }

  protected slugify(): void {
    if (!this.form.slug) {
      this.form.slug = this.form.legal_name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
    }
  }

  protected async submit(): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.invoke(platformCompaniesOnboard, {
        body: {
          ...this.form,
          code: this.form.code.toUpperCase(),
          end_date: this.form.end_date || null,
        },
      });
      this.toast.success(`${this.form.legal_name} est prête : l'administrateur peut se connecter.`);
      this.wizardOpen.set(false);
      this.companies.reload();
      this.stats.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async toggle(company: Company): Promise<void> {
    const suspend = company.status === 'active' || company.status === 'pending';
    if (
      suspend &&
      !confirm(
        `Suspendre ${company.legal_name} ? Les pointages seront bloqués, les données conservées.`,
      )
    )
      return;
    try {
      await this.api.invoke(suspend ? platformCompaniesSuspend : platformCompaniesReactivate, {
        id: company.id,
      });
      this.toast.success(suspend ? 'Entreprise suspendue.' : 'Entreprise réactivée.');
      this.companies.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected offerOf(code: string | undefined): Offer | undefined {
    return (this.offers.value() ?? []).find((o) => o.code === code);
  }

  protected assignable(): Offer[] {
    return (this.offers.value() ?? []).filter((o) => o.is_active !== false);
  }

  // --- change of offer (EF-60) and history -------------------------------------------------

  protected readonly changing = signal<Company | null>(null);
  protected readonly history = signal<SubscriptionEvent[]>([]);
  protected change: AssignOfferRequest = { offer: 'gratuit' };

  protected async openChange(company: Company): Promise<void> {
    const sub = company.current_subscription;
    this.change = {
      offer: sub?.offer.code ?? 'gratuit',
      billing: sub?.billing ?? 'monthly',
      end_date: sub?.end_date ?? null,
      trial_days: 0,
      pioneer_discount: sub?.pioneer_discount ?? false,
    };
    this.history.set([]);
    this.changing.set(company);
    try {
      this.history.set(
        await this.api.invoke(platformCompaniesSubscriptionHistory, { id: company.id }),
      );
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async submitChange(): Promise<void> {
    const company = this.changing();
    if (!company) return;
    this.busy.set(true);
    try {
      const body = { ...this.change, end_date: this.change.end_date || null };
      await this.api.invoke(platformCompaniesChangeOffer, { id: company.id, body });
      this.toast.success(`Offre de ${company.legal_name} mise à jour.`);
      this.changing.set(null);
      this.companies.reload();
      this.stats.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected describe(event: SubscriptionEvent): string {
    const after = event.after as Record<string, unknown> | null;
    if (!after) return '';
    if (event.kind === 'status_changed') return String(after['status'] ?? '');
    const offer = this.offerOf(String(after['offer'] ?? ''));
    const end = after['end_date'] ? ` · jusqu'au ${String(after['end_date'])}` : '';
    return `${offer?.name ?? String(after['offer'] ?? '')}${end}`;
  }

  // --- offer catalogue (EF-44) -------------------------------------------------------------

  protected readonly editing = signal<Offer | null>(null);
  protected readonly creating = signal(false);
  protected offerForm: OfferRequest = this.emptyOffer();

  protected newOffer(): void {
    this.offerForm = this.emptyOffer();
    this.editing.set(null);
    this.creating.set(true);
  }

  protected editOffer(offer: Offer): void {
    this.offerForm = { ...offer, features: [...(offer.features ?? [])] };
    this.editing.set(offer);
    this.creating.set(true);
  }

  protected toggleFeature(feature: FeaturesEnum, on: boolean): void {
    const current = new Set(this.offerForm.features ?? []);
    if (on) current.add(feature);
    else current.delete(feature);
    this.offerForm.features = this.features.filter((f) => current.has(f));
  }

  protected async saveOffer(): Promise<void> {
    this.busy.set(true);
    const editing = this.editing();
    try {
      if (editing) {
        await this.api.invoke(platformOffersPartialUpdate, {
          id: editing.id,
          body: this.offerForm,
        });
      } else {
        await this.api.invoke(platformOffersCreate, { body: this.offerForm });
      }
      this.toast.success(`Offre « ${this.offerForm.name} » enregistrée.`);
      this.creating.set(false);
      this.offers.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  private emptyOffer(): OfferRequest {
    return {
      code: '',
      name: '',
      range: 'general',
      max_agents: 10,
      max_sites: 1,
      max_admins: 0,
      monthly_price: null,
      annual_price: null,
      features: [],
      published: true,
      is_active: true,
      highlighted: false,
    };
  }

  private empty(): OnboardingRequest {
    return {
      legal_name: '',
      slug: '',
      code: '',
      sector: '',
      offer: 'gratuit',
      billing: 'monthly',
      end_date: null,
      trial_days: 0,
      pioneer_discount: false,
      admin_username: 'admin',
      admin_password: '',
      admin_email: '',
    };
  }
}
