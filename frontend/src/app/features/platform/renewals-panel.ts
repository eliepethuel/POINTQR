import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource } from '@angular/core';

import { Api } from '../../api/api';
import { platformRenewals } from '../../api/fn/platform/platform-renewals';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';

/** Finance (EF-49): paid subscriptions ending within 30 days, or already in grace. */
@Component({
  selector: 'pq-renewals-panel',
  imports: [DatePipe, EmptyState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pq-card">
      @if (renewals.error()) {
        <pq-empty-state title="Renouvellements indisponibles" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="renewals.reload()">Réessayer</button>
        </pq-empty-state>
      } @else if (!renewals.hasValue()) {
        <pq-skeleton [rows]="5" />
      } @else {
        <ul>
          @for (r of renewals.value(); track r.company_id) {
            <li [attr.data-tone]="tone(r.days_left)">
              <span class="days">
                <strong class="pq-num">{{ abs(r.days_left) }}</strong>
                <small>{{ r.days_left >= 0 ? 'jours restants' : 'jours de retard' }}</small>
              </span>
              <span class="about">
                <strong>{{ r.company }}</strong>
                <small>{{ r.offer }} · échéance le {{ r.end_date | date: 'dd/MM/yyyy' }}</small>
                <span class="pq-meter" aria-hidden="true"
                  ><span [style.transform]="'scaleX(' + left(r.days_left) + ')'"></span
                ></span>
              </span>
              <span class="pq-badge" [attr.data-tone]="tone(r.days_left)">{{
                labels[r.status] ?? r.status
              }}</span>
            </li>
          } @empty {
            <li class="none">
              <pq-empty-state
                title="Aucun renouvellement proche"
                message="Les abonnements payants qui finissent dans les 30 jours apparaissent ici."
              />
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    ul {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 20px;
      padding: 16px 4px;
    }
    li + li {
      border-top: 1px solid var(--pq-border);
    }
    .none {
      display: block;
    }
    .days {
      display: grid;
      width: 104px;
    }
    .days strong {
      color: var(--tone);
      font: 700 1.75rem / 1.1 var(--pq-font-display);
    }
    small {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .about {
      flex: 1 1 220px;
      display: grid;
      gap: 3px;
      min-width: 0;
    }
    .pq-meter {
      height: 5px;
      margin-top: 5px;
    }
    .pq-meter > span {
      background: var(--tone);
    }
  `,
})
export class RenewalsPanel {
  private readonly api = inject(Api);
  protected readonly renewals = resource({ loader: () => this.api.invoke(platformRenewals) });
  protected readonly abs = Math.abs;
  protected tone(days: number): string {
    return days < 0 ? 'danger' : days <= 7 ? 'warning' : 'info';
  }
  /** Part of the 30-day window still ahead. */
  protected left(days: number): number {
    return Math.max(0, Math.min(1, days / 30));
  }
  protected readonly labels: Record<string, string> = {
    active: 'actif',
    trial: 'essai',
    grace: 'grâce',
    read_only: 'lecture seule',
  };
}
