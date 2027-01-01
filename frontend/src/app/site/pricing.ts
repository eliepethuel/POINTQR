import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../api/api';
import { offersPublic } from '../api/fn/offers/offers-public';
import type { Offer } from '../api/models/offer';
import { RevealOnScroll } from '../shared/motion';
import { FEATURE_LABELS, fcfa } from '../shared/offers';
import { OFFERS_SNAPSHOT } from './offers-snapshot';

/**
 * The offers and their prices. Read live from the catalogue (EF-44); until the answer, or without
 * one, the last published copy: the prices are in the page the search engines receive.
 */
@Component({
  selector: 'pq-pricing',
  imports: [RouterLink, RevealOnScroll],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pricing.html',
  styleUrl: './pricing.css',
})
export class Pricing {
  private readonly api = inject(Api);
  private readonly live = resource({ loader: () => this.api.invoke(offersPublic) });
  private readonly offers = computed<readonly Offer[]>(() =>
    this.live.hasValue() ? this.live.value() : OFFERS_SNAPSHOT,
  );
  protected readonly range = signal<'general' | 'education'>('general');
  protected readonly yearly = signal(false);
  protected readonly showAll = signal(false);
  private readonly inRange = computed(() =>
    this.offers().filter((o) => (o.range ?? 'general') === this.range()),
  );
  protected readonly visibleOffers = computed<Offer[]>(() =>
    this.showAll() ? this.inRange() : this.inRange().filter((o) => o.highlighted),
  );
  protected readonly hiddenCount = computed(
    () => this.inRange().filter((o) => !o.highlighted).length,
  );

  protected price(offer: Offer): { amount: string; period: string } {
    if (offer.is_free) return { amount: '0 FCFA', period: 'pour toujours' };
    if (offer.on_quote) return { amount: 'Sur devis', period: 'selon vos besoins' };
    if (offer.range === 'education') {
      return { amount: fcfa(offer.annual_price), period: 'HT / année scolaire' };
    }
    return this.yearly()
      ? { amount: fcfa(offer.annual_price), period: 'HT / an' }
      : { amount: fcfa(offer.monthly_price), period: 'HT / mois' };
  }

  protected capacity(offer: Offer): string[] {
    if (offer.max_agents == null) return ['Employés, sites et administrateurs selon contrat'];
    const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
    const lines = [
      `Jusqu’à ${plural(offer.max_agents, 'employé')}`,
      plural(offer.max_sites ?? 1, 'site'),
    ];
    lines.push(
      offer.max_admins
        ? `${offer.max_admins} administrateur${offer.max_admins > 1 ? 's' : ''} en plus du principal`
        : 'Un administrateur',
    );
    return lines;
  }

  protected included(offer: Offer): string[] {
    const own = (offer.features ?? []).map((f) => FEATURE_LABELS[f] ?? f);
    return offer.is_free ? ['Historique de 3 mois', 'Export simple des pointages'] : own;
  }

  protected recommended(offer: Offer): boolean {
    return offer.code === 'business' || offer.code === 'business-education';
  }
}
