import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import { Api } from '../../api/api';
import { billingCancel } from '../../api/fn/billing/billing-cancel';
import { billingInvoicePdf } from '../../api/fn/billing/billing-invoice-pdf';
import { billingInvoicesList } from '../../api/fn/billing/billing-invoices-list';
import { billingOrder } from '../../api/fn/billing/billing-order';
import { billingPaymentsList } from '../../api/fn/billing/billing-payments-list';
import { billingQuote } from '../../api/fn/billing/billing-quote';
import { billingSandboxComplete } from '../../api/fn/billing/billing-sandbox-complete';
import { reportsCreate } from '../../api/fn/reports/reports-create';
import { reportsRetrieve } from '../../api/fn/reports/reports-retrieve';
import type { Invoice } from '../../api/models/invoice';
import type { Offer } from '../../api/models/offer';
import type { OrderRequest } from '../../api/models/order-request';
import type { Payment } from '../../api/models/payment';
import type { PlacedOrder } from '../../api/models/placed-order';
import type { Quote } from '../../api/models/quote';
import { problemMessage } from '../../core/http/problem';
import { fcfa } from '../../shared/offers';
import { ToastService } from '../../shared/ui/toast';

const METHODS: Record<string, string> = {
  transfer: 'Virement',
  wave: 'Wave',
  orange_money: 'Orange Money',
  mtn_momo: 'MTN MoMo',
};
const STATUSES: Record<string, string> = {
  pending: 'en attente',
  paid: 'payé',
  failed: 'échoué',
  cancelled: 'annulé',
};

/**
 * Paying the subscription or extra sites (EF-61, EF-63), payments and invoices (EF-62), and the
 * full export of the data (EF-64). Main administrator only.
 */
@Component({
  selector: 'pq-billing-panel',
  imports: [DatePipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './billing-panel.html',
  styleUrl: './billing-panel.css',
})
export class BillingPanel {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  readonly offers = input.required<Offer[]>();
  readonly currentOffer = input<string | null>(null);
  readonly mobileMoney = input(false);
  readonly extraSitePrice = input(5000);
  readonly paid = output();

  protected readonly fcfa = fcfa;
  protected readonly methods = METHODS;
  protected readonly statuses = STATUSES;
  protected readonly payable = computed(() =>
    this.offers().filter((o) => !o.is_free && !o.on_quote && o.is_active !== false),
  );

  protected order: OrderRequest = {
    kind: 'subscription',
    offer: '',
    billing: 'monthly',
    months: 1,
    quantity: 1,
    method: 'transfer',
  };
  protected readonly quote = signal<Quote | null>(null);
  protected readonly placed = signal<PlacedOrder | null>(null);
  protected readonly busy = signal(false);

  protected readonly payments = resource({
    loader: () => this.api.invoke(billingPaymentsList, { limit: 50 }),
  });
  protected readonly invoices = resource({
    loader: () => this.api.invoke(billingInvoicesList, { limit: 50 }),
  });

  /** Local Mobile Money simulation: back from the « provider » with ?paiement=…&simulation=1. */
  protected readonly simulated = computed(() => {
    const ref = this.query.get('paiement');
    if (!ref || this.query.get('simulation') !== '1') return null;
    return (this.payments.value()?.results ?? []).find(
      (p) => p.reference === ref && p.status === 'pending',
    );
  });

  protected readonly exporting = signal(false);
  protected readonly exportUrl = signal<string | null>(null);

  /** « 18.00 » → « 18 », « 18.50 » → « 18,5 ». */
  protected rate(value: string): string {
    return Number(value).toLocaleString('fr-FR');
  }

  protected isEducation(): boolean {
    return this.payable().find((o) => o.code === this.order.offer)?.range === 'education';
  }

  protected changed(): void {
    this.quote.set(null);
    this.placed.set(null);
  }

  protected async compute(): Promise<void> {
    await this.run(async () => {
      this.quote.set(await this.api.invoke(billingQuote, { body: this.body() }));
    });
  }

  protected async place(): Promise<void> {
    await this.run(async () => {
      const placed = await this.api.invoke(billingOrder, { body: this.body() });
      this.payments.reload();
      if (placed.checkout_url) {
        window.location.href = placed.checkout_url; // the Mobile Money provider's page
        return;
      }
      this.quote.set(null); // a new order needs a new quote: no double order by mistake
      this.placed.set(placed);
    });
  }

  protected async cancel(payment: Payment): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(billingCancel, { id: payment.id });
      this.payments.reload();
    });
  }

  protected async simulate(payment: Payment): Promise<void> {
    await this.run(async () => {
      const invoice = await this.api.invoke(billingSandboxComplete, { id: payment.id });
      this.toast.success(`Paiement simulé : facture ${invoice.number}.`);
      this.payments.reload();
      this.invoices.reload();
      this.paid.emit();
    });
  }

  protected async download(invoice: Invoice): Promise<void> {
    await this.run(async () => {
      const blob = await this.api.invoke(billingInvoicePdf, { id: invoice.id });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `facture-${invoice.number}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    });
  }

  /** EF-64: a ZIP with all the data of the company, built in the background. */
  protected async exportAll(): Promise<void> {
    this.exporting.set(true);
    this.exportUrl.set(null);
    try {
      let job = await this.api.invoke(reportsCreate, { body: { kind: 'full_export' } });
      for (let i = 0; i < 90 && job.status !== 'done' && job.status !== 'failed'; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        job = await this.api.invoke(reportsRetrieve, { id: job.id });
      }
      if (job.status === 'done' && job.download_url) this.exportUrl.set(job.download_url);
      else this.toast.error(job.error || "L'export prend du temps : retrouvez-le dans Rapports.");
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.exporting.set(false);
    }
  }

  private body(): OrderRequest {
    const body: OrderRequest = { ...this.order };
    if (body.kind === 'extra_site') body.offer = null;
    return body;
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
