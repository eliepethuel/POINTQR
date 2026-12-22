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
      <p class="banner info" role="status">
        Accès d'assistance chez {{ session.company()?.legal_name }} : lecture seule, jusqu'à
        {{ until | date: 'HH:mm' }}. Il figure dans le journal d'audit du client.
        <button type="button" class="end" (click)="session.endSupport()">Terminer</button>
      </p>
    } @else if (state.value(); as s) {
      @if (s.status === 'archived') {
        <p class="banner danger" role="alert">
          Espace archivé faute d'activité : vos données restent consultables et exportables.
          Contactez l'équipe PointQR pour le rouvrir.
          <a routerLink="/app/abonnement">Exporter mes données</a>
        </p>
      } @else if (s.status === 'read_only' || s.status === 'none') {
        <p class="banner danger" role="alert">
          Abonnement expiré : l'espace est en lecture seule et les pointages sont refusés.
          <a routerLink="/app/abonnement">Voir l'abonnement</a>
        </p>
      } @else if (s.status === 'grace') {
        <p class="banner warn" role="status">
          Abonnement échu : période de grâce jusqu'au {{ s.grace_ends_on | date: 'dd/MM/yyyy' }}.
          <a routerLink="/app/abonnement">Renouveler</a>
        </p>
      } @else if (s.status === 'trial') {
        <p class="banner info" role="status">
          Essai {{ s.offer?.name }} jusqu'au {{ s.trial_ends_on | date: 'dd/MM/yyyy' }}.
          <a routerLink="/app/abonnement">Voir les offres</a>
        </p>
      } @else if (full(); as limit) {
        <p class="banner warn" role="status">
          Limite de l'offre atteinte : {{ limit.used }}/{{ limit.limit }}
          {{ labels[limit.resource] }}.
          <a routerLink="/app/abonnement">Changer d'offre</a>
        </p>
      }
    }
  `,
  styles: `
    .banner {
      margin: 0 0 16px;
      padding: 10px 14px;
      border-radius: 12px;
      font-size: 0.875rem;
      border: 1px solid currentColor;
    }
    .end {
      margin-left: 8px;
      padding: 2px 10px;
      border-radius: 999px;
      border: 1px solid currentColor;
      background: none;
      color: inherit;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .banner a {
      margin-left: 6px;
      font-weight: 600;
      color: inherit;
    }
    .danger {
      color: var(--pq-danger);
    }
    .warn {
      color: var(--pq-highlight);
    }
    .info {
      color: var(--pq-accent-text);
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

  protected readonly full = computed(() => this.state.value()?.warnings.find((w) => w.blocked));
}
