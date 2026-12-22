import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource } from '@angular/core';

import { Api } from '../../api/api';
import { platformRenewals } from '../../api/fn/platform/platform-renewals';
import { EmptyState } from '../../shared/ui/empty-state';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

/** Finance (EF-49): paid subscriptions ending within 30 days, or already in grace. */
@Component({
  selector: 'pq-renewals-panel',
  imports: [ResponsiveTable, DatePipe, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pq-card">
      @if ((renewals.value() ?? []).length === 0) {
        <pq-empty-state
          title="Aucun renouvellement proche"
          message="Les abonnements payants qui finissent dans les 30 jours apparaissent ici."
        />
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Entreprise</th>
              <th>Offre</th>
              <th>Échéance</th>
              <th>État</th>
            </tr>
          </thead>
          <tbody>
            @for (r of renewals.value() ?? []; track r.company_id) {
              <tr>
                <td>
                  <strong>{{ r.company }}</strong>
                </td>
                <td>{{ r.offer }}</td>
                <td>
                  {{ r.end_date | date: 'dd/MM/yyyy' }}
                  <br /><span class="muted">{{
                    r.days_left >= 0
                      ? 'dans ' + r.days_left + ' j'
                      : 'échu depuis ' + -r.days_left + ' j'
                  }}</span>
                </td>
                <td>
                  <span
                    class="pq-badge"
                    [class.pq-badge-highlight]="r.status === 'grace'"
                    [class.pq-badge-danger]="r.status === 'read_only'"
                    >{{ labels[r.status] ?? r.status }}</span
                  >
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>
  `,
  styles: `
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
  `,
})
export class RenewalsPanel {
  private readonly api = inject(Api);
  protected readonly renewals = resource({ loader: () => this.api.invoke(platformRenewals) });
  protected readonly labels: Record<string, string> = {
    active: 'actif',
    trial: 'essai',
    grace: 'grâce',
    read_only: 'lecture seule',
  };
}
