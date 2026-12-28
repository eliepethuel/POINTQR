import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideCheck, LucideMinus } from '@lucide/angular';

import { Api } from '../../api/api';
import { offersPublic } from '../../api/fn/offers/offers-public';
import { subscriptionCurrent } from '../../api/fn/subscription/subscription-current';
import { subscriptionHistory } from '../../api/fn/subscription/subscription-history';
import type { Limit } from '../../api/models/limit';
import type { Offer } from '../../api/models/offer';
import { Session } from '../../core/auth/session';
import { CountUp } from '../../shared/motion';
import { FEATURE_LABELS, RESOURCE_LABELS, capacityOf, limitOf, priceOf } from '../../shared/offers';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { BillingPanel } from './billing-panel';

const EVENT_LABELS: Record<string, string> = {
  offer_assigned: 'Offre attribuée',
  offer_changed: "Changement d'offre",
  status_changed: "Changement d'état",
};

/**
 * The company's offer, usage against its limits, functions and the catalogue (EF-58 to EF-60).
 * Changes of offer go through the PointQR team (no online payment in v1.2).
 */
@Component({
  selector: 'pq-subscription-page',
  imports: [
    BillingPanel,
    CountUp,
    DatePipe,
    EmptyState,
    LucideCheck,
    LucideMinus,
    PageHeader,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './subscription-page.html',
  styleUrl: './subscription-page.css',
})
export class SubscriptionPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  protected readonly isOwner = computed(() => this.session.hasRole('owner'));

  protected readonly state = resource({ loader: () => this.api.invoke(subscriptionCurrent) });
  protected readonly catalogue = resource({ loader: () => this.api.invoke(offersPublic) });
  protected readonly history = resource({
    params: () => (this.isOwner() ? true : undefined),
    loader: () => this.api.invoke(subscriptionHistory),
  });

  protected readonly featureLabels = FEATURE_LABELS;
  protected readonly allFeatures = Object.keys(FEATURE_LABELS);
  protected readonly resourceLabels = RESOURCE_LABELS;
  protected readonly eventLabels = EVENT_LABELS;
  protected readonly priceOf = priceOf;
  protected readonly limitOf = limitOf;
  protected readonly capacityOf = capacityOf;

  /** ``value()`` throws while a resource is in error. */
  protected readonly settings = computed(() =>
    this.state.hasValue() ? this.state.value() : undefined,
  );
  protected readonly currentCode = computed(() => this.settings()?.offer?.code);
  private readonly allOffers = computed(() =>
    this.catalogue.hasValue() ? this.catalogue.value() : [],
  );
  protected readonly stateTone = computed(() => {
    const status = this.settings()?.status;
    if (status === 'active') return 'success';
    return status === 'trial' || status === 'grace' ? 'pending' : 'danger';
  });

  /** « 24 900 FCFA » and « / mois », shown on two lines. */
  protected priceParts(offer: Offer): [string, string] {
    const [amount, ...period] = priceOf(offer).split(' / ');
    return [amount, period.length ? `par ${period.join(' / ')}` : ''];
  }

  /** The cheaper offers stay possible, without being pushed forward. */
  protected isUpgrade(offer: Offer): boolean {
    const current = this.settings()?.offer;
    const price = (o: Offer) => o.monthly_price ?? o.annual_price ?? 0;
    return !current || price(offer) > price(current);
  }

  private readonly billing = viewChild(BillingPanel);

  /** Opens the order form with this offer (upgrade, downgrade or renewal). */
  protected choose(offer: Offer): void {
    this.billing()?.choose(offer.code);
  }

  protected offerName(code: unknown): string {
    return this.allOffers().find((o) => o.code === code)?.name ?? String(code);
  }

  /** Offers of the same range as the current one, so a school sees the Éducation grid. */
  protected readonly offers = computed<Offer[]>(() => {
    const range = this.settings()?.offer?.range ?? 'general';
    return this.allOffers().filter((o) => (o.range ?? 'general') === range);
  });

  protected percent(limit: Limit): number {
    if (!limit.limit) return 0;
    return Math.min(100, Math.round((limit.used / limit.limit) * 100));
  }

  protected tone(limit: Limit): 'ok' | 'warn' | 'full' {
    const pct = this.percent(limit);
    if (limit.blocked) return 'full';
    return pct >= 80 ? 'warn' : 'ok';
  }

  protected has(feature: string): boolean {
    return this.settings()?.features.includes(feature) ?? false;
  }
}
