import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { platformPaymentRecheck } from '../../api/fn/platform/platform-payment-recheck';
import { platformPaymentsConfirm } from '../../api/fn/platform/platform-payments-confirm';
import { platformPaymentsList } from '../../api/fn/platform/platform-payments-list';
import { platformPaymentsReject } from '../../api/fn/platform/platform-payments-reject';
import type { Payment } from '../../api/models/payment';
import { problemMessage } from '../../core/http/problem';
import { fcfa } from '../../shared/offers';
import { EmptyState } from '../../shared/ui/empty-state';
import { ToastService } from '../../shared/ui/toast';
import { ConfirmService } from '../../shared/ui/confirm';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

/** Finance (EF-49, EF-61): transfers to check, then activated with their invoice. */
@Component({
  selector: 'pq-payments-panel',
  imports: [ResponsiveTable, DatePipe, FormsModule, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pq-card">
      <div class="filters" role="tablist" aria-label="État">
        @for (f of filters; track f.key) {
          <button
            type="button"
            role="tab"
            class="pq-btn pq-btn-sm"
            [class.pq-btn-primary]="status() === f.key"
            (click)="status.set(f.key)"
          >
            {{ f.label }}
          </button>
        }
      </div>
      @if ((payments.value()?.results ?? []).length === 0) {
        <pq-empty-state
          title="Aucun paiement"
          message="Les commandes des clients apparaissent ici."
        />
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Référence</th>
              <th>Entreprise</th>
              <th>Commande</th>
              <th>TTC</th>
              <th>Moyen</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (p of payments.value()?.results ?? []; track p.id) {
              <tr>
                <td class="pq-mono">
                  {{ p.reference }}<br /><span class="muted">{{
                    p.created_at | date: 'dd/MM/yyyy HH:mm'
                  }}</span>
                </td>
                <td>{{ p.company_name }}</td>
                <td>
                  {{
                    p.kind === 'subscription'
                      ? p.offer_name
                      : p.quantity + (p.kind === 'extra_agent' ? ' agent(s)' : ' site(s)')
                  }}
                  · {{ p.months }} mois
                </td>
                <td>
                  <strong>{{ fcfa(p.amount_ttc) }}</strong>
                </td>
                <td>{{ p.method }}</td>
                <td class="actions">
                  @if (p.status === 'pending') {
                    <input
                      class="pq-input ref"
                      [(ngModel)]="refs[p.id]"
                      placeholder="Réf. bancaire"
                      aria-label="Référence bancaire"
                    />
                    <button
                      type="button"
                      class="pq-btn pq-btn-sm pq-btn-primary"
                      (click)="confirm(p)"
                    >
                      Reçu
                    </button>
                    @if (p.method !== 'transfer') {
                      <button
                        type="button"
                        class="pq-btn pq-btn-sm"
                        title="Demander le statut au prestataire de paiement"
                        (click)="recheck(p)"
                      >
                        Revérifier
                      </button>
                    }
                    <button type="button" class="pq-btn pq-btn-sm pq-btn-ghost" (click)="reject(p)">
                      Rejeter
                    </button>
                  } @else if (p.invoice_number) {
                    <span class="pq-mono muted">{{ p.invoice_number }}</span>
                  } @else {
                    <span class="muted">{{ p.status }}</span>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>
  `,
  styles: `
    .filters {
      display: flex;
      gap: 6px;
      margin-bottom: 14px;
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .actions {
      display: flex;
      gap: 6px;
      justify-content: flex-end;
      align-items: center;
    }
    .ref {
      width: 130px;
      min-height: 32px;
    }
  `,
})
export class PaymentsPanel {
  private readonly dialogs = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly fcfa = fcfa;
  protected readonly filters = [
    { key: 'pending', label: 'À vérifier' },
    { key: 'paid', label: 'Payés' },
    { key: '', label: 'Tous' },
  ];
  protected readonly status = signal('pending');
  protected refs: Record<string, string> = {};
  protected readonly payments = resource({
    params: () => this.status(),
    loader: ({ params }) =>
      this.api.invoke(platformPaymentsList, { status: params || undefined, limit: 100 }),
  });

  protected async confirm(payment: Payment): Promise<void> {
    try {
      const invoice = await this.api.invoke(platformPaymentsConfirm, {
        id: payment.id,
        body: { provider_reference: this.refs[payment.id] ?? '' },
      });
      this.toast.success(`Activé : facture ${invoice.number}.`);
      this.payments.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  /** Never concludes « failed » by itself: asks the aggregator what became of the payment. */
  protected async recheck(payment: Payment): Promise<void> {
    try {
      const r = await this.api.invoke(platformPaymentRecheck, { id: payment.id });
      if (r.ok) this.toast.success(r.message);
      else this.toast.error(r.message);
      this.payments.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async reject(payment: Payment): Promise<void> {
    if (
      !(await this.dialogs.ask({
        title: `Rejeter le paiement ${payment.reference} ?`,
        action: 'Rejeter',
        danger: true,
      }))
    )
      return;
    try {
      await this.api.invoke(platformPaymentsReject, { id: payment.id });
      this.payments.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }
}
