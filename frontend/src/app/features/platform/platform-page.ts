import { DatePipe, UpperCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import { Api } from '../../api/api';
import { platformCompaniesChangeOffer } from '../../api/fn/platform/platform-companies-change-offer';
import { platformCompaniesDelete } from '../../api/fn/platform/platform-companies-delete';
import { platformCompaniesDeletionPreview } from '../../api/fn/platform/platform-companies-deletion-preview';
import { platformCompaniesList } from '../../api/fn/platform/platform-companies-list';
import { platformCompaniesOnboard } from '../../api/fn/platform/platform-companies-onboard';
import { platformCompaniesPartialUpdate } from '../../api/fn/platform/platform-companies-partial-update';
import { platformCompaniesReactivate } from '../../api/fn/platform/platform-companies-reactivate';
import { platformCompaniesSubscriptionHistory } from '../../api/fn/platform/platform-companies-subscription-history';
import { platformCompaniesSuspend } from '../../api/fn/platform/platform-companies-suspend';
import { platformOffersCreate } from '../../api/fn/platform/platform-offers-create';
import { platformOffersList } from '../../api/fn/platform/platform-offers-list';
import { platformOffersPartialUpdate } from '../../api/fn/platform/platform-offers-partial-update';
import type { AssignOfferRequest } from '../../api/models/assign-offer-request';
import type { Company } from '../../api/models/company';
import type { CompanyDeletionPreview } from '../../api/models/company-deletion-preview';
import type { FeaturesEnum } from '../../api/models/features-enum';
import type { Offer } from '../../api/models/offer';
import type { OfferRequest } from '../../api/models/offer-request';
import type { OnboardingRequest } from '../../api/models/onboarding-request';
import type { PatchedCompanyRequest } from '../../api/models/patched-company-request';
import type { SubscriptionEvent } from '../../api/models/subscription-event';
import { Session } from '../../core/auth/session';
import { onLinkAction } from '../../core/routing/link-action';
import { problemMessage } from '../../core/http/problem';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { Avatar } from '../../shared/profile/avatar';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { FEATURE_LABELS, limitOf, priceOf } from '../../shared/offers';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';
import { CompanyFile } from './company-file';
import { PaymentsPanel } from './payments-panel';
import { RenewalsPanel } from './renewals-panel';
import { PLATFORM_ROLES, TeamPanel } from './team-panel';
import { RevealPassword } from '../../shared/ui/reveal-password';
import { ConfirmService } from '../../shared/ui/confirm';
import { ResponsiveTable } from '../../shared/ui/responsive-table';
import { RowMenu } from '../../shared/ui/row-menu';

const STEPS = ['Entreprise', 'Abonnement', 'Administrateur', 'Récapitulatif'] as const;

type Tab = 'companies' | 'offers' | 'team' | 'renewals' | 'payments';
const TITLES: Record<Tab, string> = {
  companies: 'Entreprises clientes',
  offers: 'Catalogue des offres',
  team: 'Équipe PointQR',
  renewals: 'Renouvellements',
  payments: 'Paiements & transactions',
};

const COMPANY_STATUS: Record<string, string> = {
  pending: 'en attente',
  active: 'active',
  suspended: 'suspendue',
  archived: 'archivée',
};

/** Lower case, without accents: « Ministère » matches « ministere ». */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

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
    Avatar,
    CountUp,
    EmptyState,
    Skeleton,
    RowMenu,
    ResponsiveTable,
    DatePipe,
    UpperCasePipe,
    FormsModule,
    PageHeader,
    Drawer,
    RevealOnScroll,
    CompanyFile,
    TeamPanel,
    RenewalsPanel,
    PaymentsPanel,
    RevealPassword,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './platform-page.html',
  styleUrl: './platform-page.css',
})
export class PlatformPage {
  private readonly confirm = inject(ConfirmService);
  protected readonly statusLabels = COMPANY_STATUS;
  protected readonly featureLabels = FEATURE_LABELS;
  protected readonly features = Object.keys(FEATURE_LABELS) as FeaturesEnum[];
  protected readonly eventLabels = EVENT_LABELS;
  protected readonly priceOf = priceOf;
  protected readonly limitOf = limitOf;
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly steps = STEPS;
  protected readonly companies = resource({
    loader: () => this.api.invoke(platformCompaniesList, { limit: 200 }),
  });

  protected readonly offers = resource({ loader: () => this.api.invoke(platformOffersList) });

  // --- search ------------------------------------------------------------------------------

  protected readonly search = signal('');
  protected readonly statusFilter = signal('');
  protected readonly statusEntries = Object.entries(COMPANY_STATUS);
  private readonly allCompanies = computed(() =>
    this.companies.hasValue() ? this.companies.value().results : [],
  );
  /** How many companies in each state: the figures are also the filter. */
  protected readonly totals = computed(() =>
    this.statusEntries.map(([key, label]) => ({
      key,
      label: key === 'pending' ? label : `${label}s`,
      count: this.allCompanies().filter((c) => c.status === key).length,
    })),
  );
  protected readonly catalogue = computed(() => {
    const all = this.offers.hasValue() ? this.offers.value() : [];
    return [
      { label: 'Générale', offers: all.filter((o) => o.range !== 'education') },
      { label: 'Éducation', offers: all.filter((o) => o.range === 'education') },
    ].filter((g) => g.offers.length);
  });
  protected readonly visibleCompanies = computed(() => {
    const words = fold(this.search()).split(/\s+/).filter(Boolean);
    const status = this.statusFilter();
    return this.allCompanies().filter((c) => {
      if (status && c.status !== status) return false;
      const text = fold(`${c.legal_name} ${c.code} ${c.slug} ${c.sector ?? ''}`);
      return words.every((w) => text.includes(w));
    });
  });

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
  /** Each section of the Control Center menu opens this page on its own tab. */
  protected readonly tab = signal<Tab>(
    (inject(ActivatedRoute).snapshot.data['tab'] as Tab | undefined) ?? 'companies',
  );
  protected readonly title = computed(() => TITLES[this.tab()]);
  protected readonly fileOf = signal<Company | null>(null);
  /** « ?fiche=<id> » (global search): open that company's record once the list is loaded. */
  private readonly wanted = inject(ActivatedRoute).snapshot.queryParamMap.get('fiche');
  private readonly openWanted = effect(() => {
    const id = this.wanted;
    const found = id ? this.allCompanies().find((c) => c.id === id) : undefined;
    if (found && !this.fileOf()) this.fileOf.set(found);
  });

  protected readonly wizardOpen = signal(false);
  protected readonly step = signal(0);
  protected readonly busy = signal(false);
  protected form: OnboardingRequest = this.empty();

  constructor() {
    onLinkAction({
      nouveau: () => {
        if (this.isAdmin() && this.tab() === 'companies') this.openWizard();
      },
    });
  }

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
      !(await this.confirm.ask({
        title: `Suspendre ${company.legal_name} ?`,
        message: 'Les pointages seront bloqués, les données conservées.',
        action: 'Suspendre',
        danger: true,
      }))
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

  // --- edit a company -----------------------------------------------------------------------

  protected readonly editingCompany = signal<Company | null>(null);
  protected companyForm: PatchedCompanyRequest = {};

  protected openEdit(company: Company): void {
    this.companyForm = {
      legal_name: company.legal_name,
      code: company.code,
      slug: company.slug,
      sector: company.sector ?? '',
      country: company.country ?? 'CI',
      timezone: company.timezone ?? 'Africa/Abidjan',
      contact_name: company.contact_name ?? '',
      contact_email: company.contact_email ?? '',
      contact_phone: company.contact_phone ?? '',
    };
    this.editingCompany.set(company);
  }

  protected codeChanged(): boolean {
    const company = this.editingCompany();
    return !!company && (this.companyForm.code ?? '').trim().toUpperCase() !== company.code;
  }

  protected async saveCompany(): Promise<void> {
    const company = this.editingCompany();
    if (!company) return;
    this.busy.set(true);
    try {
      const body = {
        ...this.companyForm,
        code: (this.companyForm.code ?? '').trim().toUpperCase(),
      };
      await this.api.invoke(platformCompaniesPartialUpdate, { id: company.id, body });
      this.toast.success(`${body.legal_name} mise à jour.`);
      this.editingCompany.set(null);
      this.companies.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  // --- delete a company ----------------------------------------------------------------------

  protected readonly deleting = signal<Company | null>(null);
  protected readonly deletion = signal<CompanyDeletionPreview | null>(null);
  protected deleteReason = '';
  protected deleteCode = '';

  protected async openDelete(company: Company): Promise<void> {
    this.deleteReason = '';
    this.deleteCode = '';
    this.deletion.set(null);
    this.deleting.set(company);
    try {
      this.deletion.set(
        await this.api.invoke(platformCompaniesDeletionPreview, { id: company.id }),
      );
    } catch (err) {
      this.toast.error(problemMessage(err));
      this.deleting.set(null);
    }
  }

  protected canConfirmDelete(company: Company): boolean {
    return (
      this.deleteCode.trim().toUpperCase() === company.code && this.deleteReason.trim().length >= 5
    );
  }

  protected async suspendThenDelete(company: Company): Promise<void> {
    try {
      await this.api.invoke(platformCompaniesSuspend, { id: company.id });
      this.companies.reload();
      await this.openDelete({ ...company, status: 'suspended' });
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async confirmDelete(company: Company): Promise<void> {
    if (!this.canConfirmDelete(company)) return;
    this.busy.set(true);
    try {
      await this.api.invoke(platformCompaniesDelete, {
        id: company.id,
        body: { confirm_code: this.deleteCode.trim(), reason: this.deleteReason.trim() },
      });
      this.toast.success(`${company.legal_name} a été supprimée.`);
      this.deleting.set(null);
      this.companies.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected offerOf(code: string | undefined): Offer | undefined {
    return (this.offers.hasValue() ? this.offers.value() : []).find((o) => o.code === code);
  }

  protected assignable(): Offer[] {
    return (this.offers.hasValue() ? this.offers.value() : []).filter((o) => o.is_active !== false);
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
