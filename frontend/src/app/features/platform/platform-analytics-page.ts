import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { EChartsCoreOption } from 'echarts/core';

import { Api } from '../../api/api';
import { platformFinancialReport } from '../../api/fn/platform/platform-financial-report';
import { platformPartnersReport } from '../../api/fn/platform/platform-partners-report';
import { platformPaymentStats } from '../../api/fn/platform/platform-payment-stats';
import { platformRetention } from '../../api/fn/platform/platform-retention';
import type { PartnerReport } from '../../api/models/partner-report';
import { problemMessage } from '../../core/http/problem';
import { EChart } from '../../shared/charts/echart';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit' });

/** Commercial and financial analysis: payments by method, retention, partners, accounting export. */
@Component({
  selector: 'pq-platform-analytics-page',
  imports: [ResponsiveTable, DecimalPipe, FormsModule, PageHeader, EChart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Statistiques & analyses" eyebrow="Console PointQR · Finance">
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
      <button type="button" class="pq-btn" [disabled]="exporting()" (click)="exportYear()">
        {{ exporting() ? 'Export…' : 'Rapport financier (Excel)' }}
      </button>
    </pq-page-header>

    @if (retention.hasValue() ? retention.value() : undefined; as r) {
      <section class="kpis">
        <div class="pq-card kpi">
          <span class="v pq-mono">{{ r.paying_now }}</span><span class="l"
            >clients payants aujourd'hui</span
          >
        </div>
        <div class="pq-card kpi">
          <span class="v pq-mono">{{
            r.renewal_rate_pct === null ? '—' : r.renewal_rate_pct + ' %'
          }}</span><span class="l">ont renouvelé au moins une fois</span>
        </div>
        <div class="pq-card kpi">
          <span class="v pq-mono">{{ r.mean_paid_months ?? '—' }}</span><span class="l"
            >mois payés en moyenne par client</span
          >
        </div>
        <div class="pq-card kpi">
          <span class="v pq-mono">{{ r.free_to_paid }}</span><span class="l"
            >passages du gratuit au payant</span
          >
        </div>
        <div class="pq-card kpi">
          <span class="v pq-mono" [class.bad]="r.lost_now > 0">{{ r.lost_now }}</span><span
            class="l"
            >abonnements expirés non renouvelés</span
          >
        </div>
      </section>
      <section class="pq-card">
        <h2>Fidélisation sur 12 mois</h2>
        <div class="chart">
          <pq-echart
            [options]="retentionChart()"
            label="Nouvelles entreprises, nouveaux payants et pertes par mois"
          />
        </div>
      </section>
      <section class="pq-card">
        <h2>Secteurs d'activité</h2>
        <ul class="bars">
          @for (s of r.sectors; track s.sector) {
            <li>
              <span>{{ s.sector }}</span><span class="track"
                ><span class="fill" [style.width.%]="share(s.companies, r.sectors)"></span></span
              ><b class="pq-mono">{{ s.companies }}</b>
            </li>
          }
        </ul>
      </section>
    }

    @if (payments.hasValue() ? payments.value() : undefined; as p) {
      <section class="pq-card wrap">
        <h2>Paiements des {{ p.days }} derniers jours</h2>
        <p class="muted">
          {{ p.attempts }} tentative(s) · {{ p.paid }} réussie(s) · {{ p.failed }} échouée(s) ·
          {{ p.pending }} en attente · {{ p.amount_ttc | number: '1.0-0' }} FCFA TTC encaissés ({{
            p.amount_ht | number: '1.0-0'
          }}
          HT, {{ p.vat | number: '1.0-0' }} de TVA) · confirmation en
          {{ p.mean_confirmation_minutes ?? '—' }} min en moyenne
        </p>
        <table class="pq-table">
          <thead>
            <tr>
              <th>Moyen</th>
              <th>Tentatives</th>
              <th>Réussis</th>
              <th>Échoués</th>
              <th>En attente</th>
              <th>Taux de réussite</th>
              <th>Encaissé TTC</th>
            </tr>
          </thead>
          <tbody>
            @for (m of p.by_method; track m.method) {
              <tr>
                <td>{{ m.label }}</td>
                <td>{{ m.attempts }}</td>
                <td>{{ m.paid }}</td>
                <td>{{ m.failed }}</td>
                <td>{{ m.pending }}</td>
                <td>{{ m.success_rate_pct === null ? '—' : m.success_rate_pct + ' %' }}</td>
                <td class="pq-mono">{{ m.amount_ttc | number: '1.0-0' }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="7" class="muted">Aucun paiement sur la période.</td>
              </tr>
            }
          </tbody>
        </table>
        <p class="muted">
          Les frais du prestataire ne sont pas encore fournis par Jèko : les montants sont bruts.
        </p>
      </section>
    }

    <section class="pq-card wrap">
      <h2>Partenaires {{ year() }}</h2>
      @if (((partners.hasValue() ? partners.value() : undefined) ?? []).length === 0) {
        <p class="muted">Aucun partenaire.</p>
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Partenaire</th>
              <th>Commission</th>
              <th>Paiements</th>
              <th>Chiffre HT apporté</th>
              <th>Commission due</th>
            </tr>
          </thead>
          <tbody>
            @for (
              r of (partners.hasValue() ? partners.value() : undefined) ?? [];
              track r.partner_id
            ) {
              <tr>
                <td>{{ r.partner }}</td>
                <td>{{ r.commission_percent }} %</td>
                <td>{{ r.payments }}</td>
                <td class="pq-mono">{{ r.amount_ht | number: '1.0-0' }}</td>
                <td class="pq-mono">{{ r.commission | number: '1.0-0' }}</td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .year {
      width: auto;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
    }
    .kpi {
      display: grid;
      gap: 4px;
    }
    .v {
      font-size: 1.6rem;
      font-weight: 700;
    }
    .l,
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    p.muted {
      margin: 0 0 10px;
    }
    h2 {
      margin: 0 0 10px;
      font: 600 1.05rem var(--pq-font-display);
    }
    .chart {
      height: 260px;
    }
    .wrap {
      overflow-x: auto;
    }
    .wrap table {
      font-size: 0.875rem;
    }
    .bad {
      color: var(--pq-danger);
    }
    .bars {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
    }
    .bars li {
      display: grid;
      grid-template-columns: 160px 1fr 36px;
      gap: 10px;
      align-items: center;
      font-size: 0.875rem;
    }
    .track {
      height: 8px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--pq-text) 8%, transparent);
      overflow: hidden;
    }
    .fill {
      display: block;
      height: 100%;
      background: var(--pq-accent-fill);
      border-radius: inherit;
    }
    .bars b {
      text-align: right;
    }
  `,
})
export class PlatformAnalyticsPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly thisYear = new Date().getFullYear();
  protected readonly years = [0, 1, 2, 3].map((n) => this.thisYear - n);
  protected readonly year = signal(this.thisYear);
  protected readonly exporting = signal(false);
  protected readonly retention = resource({ loader: () => this.api.invoke(platformRetention) });
  protected readonly payments = resource({
    loader: () => this.api.invoke(platformPaymentStats, { days: 90 }),
  });
  protected readonly partners = resource({
    params: () => ({ year: this.year() }),
    loader: async ({ params }) => {
      const res = (await this.api.invoke(platformPartnersReport, params)) as unknown;
      return (
        Array.isArray(res) ? res : ((res as { results?: unknown[] }).results ?? [])
      ) as PartnerReport[];
    },
  });
  protected readonly retentionChart = computed<EChartsCoreOption>(() => {
    const rows = (this.retention.hasValue() ? this.retention.value() : undefined)?.by_month ?? [];
    const axis = { axisLine: { lineStyle: { color: '#9A9CB0' } }, axisLabel: { color: '#9A9CB0' } };
    return {
      grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis' },
      legend: { show: false },
      xAxis: {
        type: 'category',
        data: rows.map((r) => MONTH.format(new Date(`${r.month}T12:00:00`))),
        ...axis,
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        ...axis,
        splitLine: { lineStyle: { color: 'rgba(154,156,176,0.15)' } },
      },
      series: [
        {
          name: 'Nouvelles entreprises',
          type: 'bar',
          data: rows.map((r) => r.new_companies),
          itemStyle: { color: '#7C5CFF', borderRadius: [4, 4, 0, 0] },
        },
        {
          name: 'Nouveaux payants',
          type: 'bar',
          data: rows.map((r) => r.new_paying),
          itemStyle: { color: '#3DDC97', borderRadius: [4, 4, 0, 0] },
        },
        {
          name: 'Abonnements perdus',
          type: 'line',
          data: rows.map((r) => r.lost),
          itemStyle: { color: '#FF6B4A' },
        },
      ],
    };
  });

  protected share(n: number, all: { companies: number }[]): number {
    const max = Math.max(...all.map((s) => s.companies), 1);
    return (n * 100) / max;
  }

  protected async exportYear(): Promise<void> {
    this.exporting.set(true);
    try {
      const blob = await this.api.invoke(platformFinancialReport, { year: this.year() });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `pointqr-finances-${this.year()}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      this.toast.error(problemMessage(err, 'Export impossible.'));
    } finally {
      this.exporting.set(false);
    }
  }
}
