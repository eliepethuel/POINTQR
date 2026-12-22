import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import { Api } from '../../api/api';
import { platformInvoicePdf } from '../../api/fn/platform/platform-invoice-pdf';
import { platformInvoicesList } from '../../api/fn/platform/platform-invoices-list';
import type { PlatformInvoice } from '../../api/models/platform-invoice';
import { problemMessage } from '../../core/http/problem';
import { PageHeader } from '../../shared/ui/page-header';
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
const MAX_ROWS = 500;

/** Finance: every invoice PointQR issued, by year, with its PDF and a CSV for the accountant. */
@Component({
  selector: 'pq-platform-invoices-page',
  imports: [ResponsiveTable, DatePipe, DecimalPipe, FormsModule, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Facturation" eyebrow="Console PointQR · Finance">
      <button type="button" class="pq-btn" [disabled]="rows().length === 0" (click)="exportCsv()">
        Exporter en CSV
      </button>
    </pq-page-header>

    <div class="toolbar">
      <input
        class="pq-input search"
        type="search"
        placeholder="Numéro, référence de paiement, référence du prestataire…"
        aria-label="Rechercher une facture"
        [ngModel]="search()"
        (ngModelChange)="search.set($event)"
      />
      <select
        class="pq-input year"
        aria-label="Année"
        [ngModel]="year()"
        (ngModelChange)="year.set(+$event)"
      >
        @for (y of years; track y) {
          <option [value]="y">{{ y }}</option>
        }
      </select>
    </div>

    <section class="totals">
      <div class="pq-card">
        <span class="pq-mono v">{{ rows().length }}</span><span class="muted">facture(s)</span>
      </div>
      <div class="pq-card">
        <span class="pq-mono v">{{ total().ht | number: '1.0-0' }}</span><span class="muted"
          >FCFA HT</span
        >
      </div>
      <div class="pq-card">
        <span class="pq-mono v">{{ total().vat | number: '1.0-0' }}</span><span class="muted"
          >FCFA de TVA</span
        >
      </div>
      <div class="pq-card">
        <span class="pq-mono v">{{ total().ttc | number: '1.0-0' }}</span><span class="muted"
          >FCFA TTC</span
        >
      </div>
    </section>

    <section class="pq-card wrap">
      @if (invoices.isLoading() && !invoices.hasValue()) {
        <p class="muted">Chargement…</p>
      } @else if (rows().length === 0) {
        <p class="muted">Aucune facture pour {{ year() }}.</p>
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Numéro</th>
              <th>Date</th>
              <th>Client</th>
              <th>Désignation</th>
              <th>Paiement</th>
              <th class="num">HT</th>
              <th class="num">TTC</th>
              <th class="num">Facture</th>
            </tr>
          </thead>
          <tbody>
            @for (i of rows(); track i.id) {
              <tr>
                <td class="pq-mono">{{ i.number }}</td>
                <td>{{ i.issued_at | date: 'dd/MM/yyyy' }}</td>
                <td>{{ i.customer_name || '—' }}</td>
                <td>
                  {{ i.label }}
                  <small class="muted block"
                    >{{ i.period_start | date: 'dd/MM/yy' }} →
                    {{ i.period_end | date: 'dd/MM/yy' }}</small
                  >
                </td>
                <td>
                  {{ method(i.method) }}
                  <small class="muted block pq-mono">{{ i.reference }}</small>
                </td>
                <td class="num pq-mono">{{ i.amount_ht | number: '1.0-0' }}</td>
                <td class="num pq-mono">{{ i.amount_ttc | number: '1.0-0' }}</td>
                <td class="num">
                  <button
                    type="button"
                    class="pq-btn pq-btn-sm"
                    title="Télécharger la facture en PDF"
                    [attr.aria-label]="'Télécharger la facture ' + i.number + ' en PDF'"
                    [disabled]="downloading() === i.id"
                    (click)="pdf(i)"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14" />
                    </svg>
                    Télécharger
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
        @if (((invoices.hasValue() ? invoices.value() : undefined)?.count ?? 0) > rows().length) {
          <p class="muted">
            {{ rows().length }} premières factures affichées sur
            {{ (invoices.hasValue() ? invoices.value() : undefined)?.count }} : affinez la
            recherche.
          </p>
        }
      }
    </section>
    <p class="muted note">
      Montants bruts encaissés : les frais du prestataire de paiement et les éventuels
      remboursements ne sont pas déduits. Faites valider numérotation et mentions par votre
      comptable.
    </p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .search {
      flex: 1 1 280px;
    }
    .year {
      flex: 0 0 120px;
      width: auto;
    }
    .pq-btn svg {
      flex: none;
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .totals {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 12px;
    }
    .totals .pq-card {
      display: grid;
      gap: 2px;
    }
    .v {
      font-size: 1.4rem;
      font-weight: 700;
    }
    .wrap {
      overflow-x: auto;
    }
    .num {
      text-align: right;
      white-space: nowrap;
    }
    .block {
      display: block;
    }
    .muted {
      color: var(--pq-text-muted);
    }
    .note {
      margin: 0;
      font-size: 0.8125rem;
    }
  `,
})
export class PlatformInvoicesPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly thisYear = new Date().getFullYear();
  protected readonly years = [0, 1, 2, 3].map((n) => this.thisYear - n);
  protected readonly year = signal(this.thisYear);
  protected readonly search = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '');

  /** The invoice being fetched. */
  protected readonly downloading = signal<string | null>(null);

  protected readonly invoices = resource({
    params: () => ({ year: this.year(), search: this.search().trim() || undefined }),
    loader: ({ params }) =>
      this.api.invoke(platformInvoicesList, { ...params, limit: MAX_ROWS, offset: 0 }),
  });
  protected readonly rows = computed(
    () => (this.invoices.hasValue() ? this.invoices.value() : undefined)?.results ?? [],
  );
  protected readonly total = computed(() =>
    this.rows().reduce(
      (t, i) => ({ ht: t.ht + i.amount_ht, vat: t.vat + i.vat, ttc: t.ttc + i.amount_ttc }),
      { ht: 0, vat: 0, ttc: 0 },
    ),
  );

  protected method(code: string): string {
    return METHODS[code] ?? code;
  }

  protected async pdf(invoice: PlatformInvoice): Promise<void> {
    this.downloading.set(invoice.id);
    try {
      const blob = await this.api.invoke(platformInvoicePdf, { id: invoice.id });
      save(blob, `facture-${invoice.number}.pdf`);
      this.toast.success(`Facture ${invoice.number} téléchargée.`);
    } catch (err) {
      this.toast.error(problemMessage(err, 'PDF indisponible.'));
    } finally {
      this.downloading.set(null);
    }
  }

  protected exportCsv(): void {
    const head = [
      'Numéro',
      'Date',
      'Client',
      'Désignation',
      'Début',
      'Fin',
      'Moyen',
      'Référence',
      'Référence prestataire',
      'HT',
      'Remise',
      'TVA',
      'TTC',
    ];
    const lines = this.rows().map((i) => [
      i.number,
      i.issued_at.slice(0, 10),
      i.customer_name,
      i.label,
      i.period_start,
      i.period_end,
      this.method(i.method),
      i.reference,
      i.provider_reference,
      i.amount_ht,
      i.discount,
      i.vat,
      i.amount_ttc,
    ]);
    const csv = [head, ...lines].map((cells) => cells.map(cell).join(';')).join('\r\n');
    // BOM: Excel opens the accents correctly.
    save(
      new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
      `factures-${this.year()}.csv`,
    );
  }
}

function cell(value: unknown): string {
  const text = String(value ?? '');
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
