import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { subscriptionCurrent } from '../../api/fn/subscription/subscription-current';
import { Session } from '../../core/auth/session';
import { RESOURCE_LABELS } from '../../shared/offers';

/** Grace period, read only, trial end or a limit reached, shown to the administrators (RG-24/25). */
@Component({
  selector: 'pq-subscription-banner',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.supportEndsAt(); as until) {
      <p class="pq-alert" role="status">
        <span>
          Accès d'assistance chez {{ session.company()?.legal_name }} : lecture seule, jusqu'à
          {{ until | date: 'HH:mm' }}. Il figure dans le journal d'audit du client.</span
        ><button type="button" class="pq-btn pq-btn-sm" (click)="session.endSupport()">
          Terminer
        </button>
      </p>
    } @else if (state.hasValue() && state.value(); as s) {
      @if (s.status === 'archived') {
        <p class="pq-alert pq-alert-danger" role="alert">
          <span>
            Espace archivé faute d'activité : vos données restent consultables et exportables.
            Contactez l'équipe PointQR pour le rouvrir.</span
          ><a routerLink="/app/abonnement">Exporter mes données</a>
        </p>
      } @else if (s.status === 'read_only' || s.status === 'none') {
        <p class="pq-alert pq-alert-danger" role="alert">
          <span>
            Abonnement expiré : l'espace est en lecture seule et les pointages sont refusés.</span
          ><a routerLink="/app/abonnement">Voir l'abonnement</a>
        </p>
      } @else if (s.status === 'grace') {
        <p class="pq-alert pq-alert-warn" role="status">
          <span>
            Abonnement échu : période de grâce jusqu'au
            {{ s.grace_ends_on | date: 'dd/MM/yyyy' }}.</span
          ><a routerLink="/app/abonnement">Renouveler</a>
        </p>
      } @else if (s.status === 'trial') {
        <p class="pq-alert" role="status">
          <span>
            Essai {{ s.offer?.name }} jusqu'au {{ s.trial_ends_on | date: 'dd/MM/yyyy' }}.</span
          ><a routerLink="/app/abonnement">Voir les offres</a>
        </p>
      } @else if (full(); as limit) {
        <p class="pq-alert pq-alert-warn" role="status">
          <span>
            Limite de l'offre atteinte : {{ limit.used }}/{{ limit.limit }}
            {{ labels[limit.resource] }}.</span
          ><a routerLink="/app/abonnement">Changer d'offre</a>
        </p>
      }
    }
  `,
  styles: `
    a {
      margin-left: 6px;
      font-weight: 600;
      color: inherit;
      white-space: nowrap;
    }
  `,
})
export class SubscriptionBanner {
  private readonly api = inject(Api);
  protected readonly session = inject(Session);
  protected readonly labels = RESOURCE_LABELS;

  protected readonly state = resource({
    params: () =>
      this.session.hasRole('owner', 'admin') && !this.session.supportEndsAt() ? true : undefined,
    loader: () => this.api.invoke(subscriptionCurrent),
  });

  protected readonly full = computed(() =>
    (this.state.hasValue() ? this.state.value() : undefined)?.warnings.find((w) => w.blocked),
  );
}
