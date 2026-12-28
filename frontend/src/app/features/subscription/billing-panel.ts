import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  resource,
  signal,
  viewChild,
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
import { billingRefresh } from '../../api/fn/billing/billing-refresh';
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
import { ResponsiveTable } from '../../shared/ui/responsive-table';

const METHODS: Record<string, string> = {
  transfer: 'Virement',
  wave: 'Wave',
  orange_money: 'Orange Money',
  mtn_momo: 'MTN MoMo',
  moov_money: 'Moov Money',
  djamo: 'Djamo',
};
const STATUSES: Record<string, string> = {
  pending: 'en attente',
  paid: 'payé',
  failed: 'échoué',
  cancelled: 'annulé',
};
/** How long the page follows a Mobile Money payment being confirmed (45 × 4 s = 3 min). */
const FOLLOW_TRIES = 45;
const FOLLOW_DELAY_MS = 4000;

/**
 * Paying the subscription or extra sites (EF-61, EF-63), payments and invoices (EF-62), and the
 * full export of the data (EF-64). Main administrator only.
 */
@Component({
  selector: 'pq-billing-panel',
  imports: [ResponsiveTable, DatePipe, FormsModule],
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
  readonly extraSitePrice = input(10000);
  readonly extraAgentPrice = input(1000);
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
    phone: '',
    promo_code: '',
  };
  protected readonly quote = signal<Quote | null>(null);
  protected readonly placed = signal<PlacedOrder | null>(null);
  protected readonly busy = signal(false);
  /** A Mobile Money payment waiting for the payer's confirmation (MTN, Moov — ADR-0025). */
  protected readonly waiting = signal<Payment | null>(null);

  protected readonly payments = resource({
    loader: () => this.api.invoke(billingPaymentsList, { limit: 50 }),
  });
  protected readonly invoices = resource({
    loader: () => this.api.invoke(billingInvoicesList, { limit: 50 }),
  });

  protected readonly paymentRows = computed(() =>
    this.payments.hasValue() ? this.payments.value().results : [],
  );
  protected readonly invoiceRows = computed(() =>
    this.invoices.hasValue() ? this.invoices.value().results : [],
  );

  /** Local Mobile Money simulation: back from the « provider » with ?paiement=…&simulation=1. */
  protected readonly simulated = computed(() => {
    const ref = this.query.get('paiement');
    if (!ref || this.query.get('simulation') !== '1') return null;
    return this.paymentRows().find((p) => p.reference === ref && p.status === 'pending');
  });

  protected readonly exporting = signal(false);
  protected readonly exportUrl = signal<string | null>(null);

  constructor() {
    // Back from the Wave or Orange page (?paiement=…): ask where the payment stands, once.
    const ref = this.query.get('paiement');
    let followed = false;
    effect(() => {
      if (followed || !ref || this.query.get('simulation') === '1') return;
      const payment = this.paymentRows().find(
        (p) => p.reference === ref && p.status === 'pending' && p.method !== 'transfer',
      );
      if (!payment) return;
      followed = true;
      void this.follow(payment);
    });
  }

  /** « 18.00 » → « 18 », « 18.50 » → « 18,5 ». */
  protected rate(value: string): string {
    return Number(value).toLocaleString('fr-FR');
  }

  protected isEducation(): boolean {
    return this.payable().find((o) => o.code === this.order.offer)?.range === 'education';
  }

  private readonly orderCard = viewChild<ElementRef<HTMLElement>>('orderCard');
  private readonly cdr = inject(ChangeDetectorRef);

  /** « Choisir cette offre » on an offer card: the order form, ready with that offer. */
  choose(offerCode: string): void {
    this.order = { ...this.order, kind: 'subscription', offer: offerCode };
    this.changed();
    this.cdr.markForCheck(); // the form is a plain object: redraw it with the chosen offer
    const card = this.orderCard()?.nativeElement;
    card?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    card?.querySelector<HTMLElement>('select[name="offer"]')?.focus({ preventScroll: true });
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
      // Reloaded on an error too: an order the operator did not answer stays pending.
      const placed = await this.api
        .invoke(billingOrder, { body: this.body() })
        .finally(() => this.payments.reload());
      if (placed.checkout_url) {
        window.location.href = placed.checkout_url; // the Mobile Money provider's page
        return;
      }
      this.quote.set(null); // a new order needs a new quote: no double order by mistake
      this.placed.set(placed);
      if (placed.payment.status === 'paid') this.settled(placed.payment);
      else if (placed.confirm_on_phone) void this.follow(placed.payment);
    });
  }

  /** Follow a payment the payer confirms on the phone, until it is paid, refused or too long. */
  protected async follow(payment: Payment): Promise<void> {
    this.waiting.set(payment);
    try {
      let current = payment;
      for (let i = 0; i < FOLLOW_TRIES && current.status === 'pending'; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, FOLLOW_DELAY_MS));
        current = await this.api.invoke(billingRefresh, { id: payment.id });
      }
      if (current.status === 'pending') {
        this.toast.show(
          'Paiement toujours en attente : il sera activé dès la confirmation de l’opérateur.',
        );
      } else {
        this.settled(current);
      }
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.waiting.set(null);
      this.payments.reload();
    }
  }

  private settled(payment: Payment): void {
    if (payment.status === 'paid') {
      this.toast.success(
        `Paiement ${payment.reference} reçu : votre commande est active, votre facture est prête à télécharger.`,
      );
      this.placed.set(null);
      this.invoices.reload();
      this.paid.emit();
    } else if (payment.status === 'failed') {
      this.toast.error(`Paiement ${payment.reference} refusé par l’opérateur.`);
    }
  }

  protected async cancel(payment: Payment): Promise<void> {
    await this.run(async () => {
      const current = await this.api.invoke(billingCancel, { id: payment.id });
      this.payments.reload();
      this.settled(current); // already confirmed on the phone: paid, not cancelled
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
      this.toast.success(`Facture ${invoice.number} téléchargée.`);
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
    if (body.kind !== 'subscription') body.offer = null;
    if (body.method === 'transfer') delete body.phone;
    body.promo_code = body.kind === 'subscription' ? (body.promo_code ?? '').trim() : '';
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
