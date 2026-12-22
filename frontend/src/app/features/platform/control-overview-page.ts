import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { EChartsCoreOption } from 'echarts/core';

import { Api } from '../../api/api';
import { platformAlertStatus } from '../../api/fn/platform/platform-alert-status';
import { platformOverview } from '../../api/fn/platform/platform-overview';
import type { ControlAlert } from '../../api/models/control-alert';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../shared/ui/toast';
import type { ControlMonthRevenue } from '../../api/models/control-month-revenue';
import type { ControlMonthSignups } from '../../api/models/control-month-signups';
import { Session } from '../../core/auth/session';
import { EChart } from '../../shared/charts/echart';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { PageHeader } from '../../shared/ui/page-header';
import { ConfirmService } from '../../shared/ui/confirm';

type Range = 6 | 12;
const REFRESH_MS = 60_000;
const ALERT_STATUS: Record<string, string> = {
  new: 'Nouvelle',
  in_progress: 'En cours de traitement',
  resolved: 'Résolue',
  ignored: 'Ignorée',
};
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'short' });

/**
 * PointQR Control Center, home of the PointQR team: the whole platform in under a minute —
 * companies, accounts, subscriptions, revenue (Finance only), alerts, recent activity, health.
 */
@Component({
  selector: 'pq-control-overview-page',
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    PageHeader,
    EChart,
    CountUp,
    RevealOnScroll,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header [title]="'Bonjour ' + firstName()" eyebrow="PointQR Control Center">
      <span class="live" [class.down]="!allHealthy()">
        <span class="dot" aria-hidden="true"></span>
        {{ allHealthy() ? 'Production · opérationnelle' : 'Production · à surveiller' }}
      </span>
    </pq-page-header>

    @if (data.isLoading() && !data.hasValue()) {
      <div class="kpis">
        @for (i of [1, 2, 3, 4, 5, 6]; track i) {
          <div class="pq-card kpi skeleton" aria-hidden="true"></div>
        }
      </div>
    } @else if (data.error() && !data.hasValue()) {
      <p class="pq-error-text" role="alert">
        Vue d'ensemble indisponible.
        <button type="button" class="pq-btn pq-btn-sm" (click)="data.reload()">Réessayer</button>
      </p>
    } @else if (data.value(); as d) {
      <section class="kpis" aria-label="Indicateurs principaux">
        <a class="pq-card kpi" routerLink="/plateforme/entreprises">
          <span class="v pq-mono" [pqCountUp]="d.kpis.companies"></span>
          <span class="l">Entreprises inscrites</span>
          <span class="s">
            {{ d.kpis.active_companies }} actives · {{ d.kpis.pending_companies }} en attente ·
            {{ d.kpis.suspended_companies }} suspendues
          </span>
        </a>
        <a class="pq-card kpi" [routerLink]="canSupport() ? '/plateforme/utilisateurs' : null">
          <span class="v pq-mono" [pqCountUp]="d.kpis.users"></span>
          <span class="l">Utilisateurs</span>
          <span class="s">{{ d.kpis.agents }} agents actifs</span>
        </a>
        <div class="pq-card kpi">
          <span class="v pq-mono ok" [pqCountUp]="d.kpis.paying_subscriptions"></span>
          <span class="l">Abonnements payants</span>
          <span class="s"
            >{{ d.kpis.trials }} en essai · {{ d.kpis.expired_subscriptions }} expirés</span
          >
        </div>
        @if (d.finance; as f) {
          <a class="pq-card kpi" routerLink="/plateforme/factures">
            <span class="v pq-mono">{{ f.revenue_month_ht | number: '1.0-0' }}</span>
            <span class="l">Revenus du mois (FCFA HT)</span>
            <span class="s">
              @if (f.revenue_growth_pct !== null) {
                <b [class.ok]="f.revenue_growth_pct >= 0" [class.bad]="f.revenue_growth_pct < 0">
                  {{ f.revenue_growth_pct >= 0 ? '+' : '' }}{{ f.revenue_growth_pct }} %
                </b>
                vs mois dernier
              } @else {
                {{ f.revenue_month_ttc | number: '1.0-0' }} TTC encaissés
              }
            </span>
          </a>
          <a class="pq-card kpi" routerLink="/plateforme/paiements">
            <span class="v pq-mono" [class.warn]="f.pending_payments > 0">{{
              f.pending_payments
            }}</span>
            <span class="l">Paiements en attente</span>
            <span class="s">{{ f.pending_amount_ttc | number: '1.0-0' }} FCFA TTC</span>
          </a>
          <a class="pq-card kpi" routerLink="/plateforme/paiements">
            <span class="v pq-mono" [class.bad]="f.failed_last_30_days > 0">
              {{ f.success_rate_pct === null ? '—' : f.success_rate_pct + ' %' }}
            </span>
            <span class="l">Taux de réussite (30 j)</span>
            <span class="s"
              >{{ f.paid_last_30_days }} réussis · {{ f.failed_last_30_days }} échoués</span
            >
          </a>
        } @else {
          <div class="pq-card kpi">
            <span class="v pq-mono" [pqCountUp]="d.kpis.checkins_today"></span>
            <span class="l">Pointages aujourd'hui</span>
            <span class="s">toutes entreprises confondues</span>
          </div>
        }
      </section>

      <div class="grid">
        <section class="pq-card panel wide" pqRevealOnScroll>
          <header class="panel-head">
            <h2>{{ d.finance ? 'Évolution des revenus' : 'Nouvelles entreprises' }}</h2>
            <div class="segmented" role="radiogroup" aria-label="Période">
              @for (r of ranges; track r) {
                <button
                  type="button"
                  role="radio"
                  [attr.aria-checked]="range() === r"
                  [class.on]="range() === r"
                  (click)="range.set(r)"
                >
                  {{ r }} mois
                </button>
              }
            </div>
          </header>
          <div class="chart">
            <pq-echart [options]="chart()" [label]="chartLabel()" />
          </div>
          @if (d.finance; as f) {
            <p class="foot muted">
              Sur 12 mois : {{ f.revenue_year_ht | number: '1.0-0' }} FCFA HT encaissés. Montants
              bruts : les frais du prestataire de paiement ne sont pas encore déduits.
            </p>
          }
        </section>

        <section class="pq-card panel" pqRevealOnScroll>
          <header class="panel-head">
            <h2>Alertes</h2>
            <span class="pq-badge" [class.pq-badge-danger]="dangerCount() > 0">{{
              d.alerts.length
            }}</span>
          </header>
          @if (d.alerts.length === 0) {
            <p class="muted empty">Rien à signaler : tout est sous contrôle.</p>
          } @else {
            <ul class="alerts">
              @for (a of d.alerts; track a.key) {
                <li
                  [class]="'alert ' + a.level"
                  [class.done]="a.status === 'resolved' || a.status === 'ignored'"
                >
                  <span class="bar" aria-hidden="true"></span>
                  <div>
                    <strong>{{ a.title }}</strong>
                    <span class="muted">{{ a.detail }}</span>
                    @if (a.status !== 'new') {
                      <span class="muted follow"
                        >{{ statusLabel(a.status) }}{{ a.handled_by ? ' · ' + a.handled_by : ''
                        }}{{ a.note ? ' — ' + a.note : '' }}</span
                      >
                    }
                  </div>
                  <div class="alert-actions">
                    <select
                      #picker
                      class="pq-input mini"
                      [attr.aria-label]="'Suivi : ' + a.title"
                      [ngModel]="a.status"
                      (ngModelChange)="follow(a, $event, picker)"
                    >
                      @for (s of alertStatuses; track s[0]) {
                        <option [value]="s[0]">{{ s[1] }}</option>
                      }
                    </select>
                    @if (a.link) {
                      <a
                        class="pq-btn pq-btn-ghost pq-btn-sm"
                        [routerLink]="'/plateforme/' + a.link"
                        >Voir</a
                      >
                    }
                  </div>
                </li>
              }
            </ul>
          }
        </section>

        <section class="pq-card panel" pqRevealOnScroll>
          <header class="panel-head"><h2>Activité récente</h2></header>
          @if (d.activity.length === 0) {
            <p class="muted empty">Aucune activité pour le moment.</p>
          } @else {
            <ol class="timeline">
              @for (e of d.activity; track $index) {
                <li [class.danger]="e.level === 'danger'">
                  <time class="pq-mono muted">{{ e.at | date: 'dd/MM HH:mm' }}</time>
                  <div>
                    <span>{{ e.label }}</span>
                    <small class="muted">{{ e.company }}</small>
                  </div>
                </li>
              }
            </ol>
          }
        </section>

        <section class="pq-card panel" pqRevealOnScroll>
          <header class="panel-head"><h2>Abonnements</h2></header>
          <ul class="bars">
            @for (s of d.subscriptions_by_status; track s.key) {
              <li>
                <span>{{ s.name }}</span>
                <span class="track">
                  <span [class]="'fill ' + s.key" [style.width.%]="share(s.companies)"></span>
                </span>
                <b class="pq-mono">{{ s.companies }}</b>
              </li>
            }
          </ul>
        </section>

        <section class="pq-card panel" pqRevealOnScroll>
          <header class="panel-head">
            <h2>État de la plateforme</h2>
            <small class="muted">à {{ d.generated_at | date: 'HH:mm' }}</small>
          </header>
          <ul class="health">
            @for (h of d.health; track h.key) {
              <li>
                <span class="dot" [class.down]="!h.ok" aria-hidden="true"></span>
                {{ h.name }}
                <b [class.ok]="h.ok" [class.bad]="!h.ok">{{
                  h.ok ? 'Opérationnel' : 'Anomalie'
                }}</b>
              </li>
            }
          </ul>
          <p class="foot muted">
            {{ d.kpis.checkins_today }} pointage(s) aujourd'hui sur toute la plateforme.
          </p>
        </section>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 20px;
    }
    .live {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--pq-border);
      font-size: 0.8125rem;
      color: var(--pq-text-muted);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--pq-success);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--pq-success) 20%, transparent);
    }
    .live.down .dot,
    .dot.down {
      background: var(--pq-danger);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--pq-danger) 20%, transparent);
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 12px;
    }
    .kpi {
      display: grid;
      gap: 4px;
      align-content: start;
      color: inherit;
      text-decoration: none;
      transition:
        border-color var(--pq-dur-fast) var(--pq-ease-out-expo),
        transform var(--pq-dur-fast) var(--pq-ease-out-expo);
    }
    a.kpi:hover {
      border-color: var(--pq-accent);
      transform: translateY(-2px);
    }
    .kpi.skeleton {
      min-height: 112px;
      opacity: 0.5;
    }
    .v {
      font-size: 1.9rem;
      font-weight: 700;
      line-height: 1.1;
    }
    .l {
      font-weight: 600;
    }
    .s,
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .ok {
      color: var(--pq-success);
    }
    .bad {
      color: var(--pq-danger);
    }
    .warn {
      color: var(--pq-highlight);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
      gap: 12px;
    }
    .panel {
      display: grid;
      gap: 12px;
      align-content: start;
      min-width: 0;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font: 600 1.05rem var(--pq-font-display);
    }
    .chart {
      height: 280px;
    }
    .foot,
    .empty {
      margin: 0;
    }
    .segmented {
      display: inline-flex;
      gap: 2px;
      padding: 3px;
      border-radius: 999px;
      border: 1px solid var(--pq-border);
    }
    .segmented button {
      border: 0;
      border-radius: 999px;
      padding: 4px 12px;
      background: transparent;
      color: var(--pq-text-muted);
      font: 600 0.8125rem var(--pq-font-body);
      cursor: pointer;
    }
    .segmented button.on {
      background: var(--pq-accent-fill);
      color: var(--pq-accent-contrast);
    }
    ul,
    ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .alerts {
      display: grid;
      gap: 8px;
    }
    .alert {
      display: grid;
      grid-template-columns: 4px 1fr auto;
      gap: 12px;
      align-items: center;
      padding: 10px 12px 10px 0;
      border-radius: var(--pq-radius-sm);
      background: color-mix(in srgb, var(--pq-text) 3%, transparent);
    }
    .alert div {
      display: grid;
      gap: 2px;
    }
    .alert.done {
      opacity: 0.55;
    }
    .alert .follow {
      font-style: italic;
    }
    .alert-actions {
      display: flex !important;
      gap: 6px;
      align-items: center;
    }
    .mini {
      width: auto;
      padding: 4px 8px;
      font-size: 0.75rem;
      min-height: 0;
    }
    .alert .bar {
      align-self: stretch;
      border-radius: 0 4px 4px 0;
      background: var(--pq-accent-fill);
    }
    .alert.warning .bar {
      background: var(--pq-highlight-solid);
    }
    .alert.danger .bar {
      background: var(--pq-danger);
    }
    .timeline {
      display: grid;
      gap: 10px;
      max-height: 360px;
      overflow-y: auto;
    }
    .timeline li {
      display: grid;
      grid-template-columns: 82px 1fr;
      gap: 10px;
      font-size: 0.875rem;
    }
    .timeline li div {
      display: grid;
    }
    .timeline li.danger span {
      color: var(--pq-danger);
    }
    .timeline time {
      font-size: 0.75rem;
      padding-top: 2px;
    }
    .bars {
      display: grid;
      gap: 10px;
    }
    .bars li {
      display: grid;
      grid-template-columns: 130px 1fr 36px;
      align-items: center;
      gap: 10px;
      font-size: 0.875rem;
    }
    .bars b {
      text-align: right;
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
      border-radius: inherit;
      background: var(--pq-accent-fill);
    }
    .fill.active {
      background: var(--pq-success);
    }
    .fill.grace,
    .fill.trial {
      background: var(--pq-highlight-solid);
    }
    .fill.read_only,
    .fill.none {
      background: var(--pq-danger);
    }
    .health {
      display: grid;
      gap: 10px;
    }
    .health li {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .health b {
      margin-left: auto;
      font-size: 0.8125rem;
    }
  `,
})
export class ControlOverviewPage {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly toast = inject(ToastService);
  protected readonly alertStatuses = Object.entries(ALERT_STATUS);
  protected readonly ranges: readonly Range[] = [6, 12];
  protected readonly range = signal<Range>(12);
  protected readonly data = resource({ loader: () => this.api.invoke(platformOverview) });
  protected readonly canSupport = computed(() =>
    ['superadmin', 'support'].includes(this.session.platformRole()),
  );
  protected readonly firstName = computed(() => {
    const name = this.session.user()?.display_name || this.session.user()?.username || '';
    return name.split(/\s+/)[0] || 'Administrateur';
  });
  protected readonly allHealthy = computed(
    () => this.data.value()?.health.every((h) => h.ok) ?? true,
  );
  protected readonly dangerCount = computed(
    () => this.data.value()?.alerts.filter((a) => a.level === 'danger').length ?? 0,
  );
  private readonly totalSubscriptions = computed(() =>
    (this.data.value()?.subscriptions_by_status ?? []).reduce((n, s) => n + s.companies, 0),
  );
  protected readonly chartLabel = computed(() =>
    this.data.value()?.finance
      ? `Revenus encaissés par mois sur ${this.range()} mois`
      : `Entreprises créées par mois sur ${this.range()} mois`,
  );
  protected readonly chart = computed<EChartsCoreOption>(() => {
    const d = this.data.value();
    if (!d) return {};
    const n = this.range();
    const axis = {
      axisLine: { lineStyle: { color: '#9A9CB0' } },
      axisLabel: { color: '#9A9CB0' },
    };
    const grid = { left: 8, right: 8, top: 16, bottom: 8, containLabel: true };
    if (d.finance) {
      const rows: ControlMonthRevenue[] = d.finance.revenue_by_month.slice(-n);
      return {
        grid,
        tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${fcfa(v)} FCFA` },
        xAxis: { type: 'category', data: rows.map((r) => label(r.month)), ...axis },
        yAxis: {
          type: 'value',
          ...axis,
          axisLabel: { color: '#9A9CB0', formatter: (v: number) => compact(v) },
          splitLine: { lineStyle: { color: 'rgba(154,156,176,0.15)' } },
        },
        series: [
          {
            name: 'HT',
            type: 'bar',
            data: rows.map((r) => r.amount_ht),
            itemStyle: { color: '#7C5CFF', borderRadius: [6, 6, 0, 0] },
          },
          {
            name: 'TTC encaissé',
            type: 'line',
            smooth: true,
            data: rows.map((r) => r.amount_ttc),
            itemStyle: { color: '#3DDC97' },
          },
        ],
      };
    }
    const rows: ControlMonthSignups[] = d.signups_by_month.slice(-n);
    return {
      grid,
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: rows.map((r) => label(r.month)), ...axis },
      yAxis: {
        type: 'value',
        minInterval: 1,
        ...axis,
        splitLine: { lineStyle: { color: 'rgba(154,156,176,0.15)' } },
      },
      series: [
        {
          name: 'Entreprises',
          type: 'bar',
          data: rows.map((r) => r.companies),
          itemStyle: { color: '#7C5CFF', borderRadius: [6, 6, 0, 0] },
        },
      ],
    };
  });

  constructor() {
    // Live enough for a control room, light on the server: one read a minute.
    const timer = setInterval(() => this.data.reload(), REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected statusLabel(key: string): string {
    return ALERT_STATUS[key] ?? key;
  }

  /** New, being handled, resolved or ignored: kept with a note in the alert history. */
  protected async follow(
    alert: ControlAlert,
    status: string,
    picker: HTMLSelectElement,
  ): Promise<void> {
    const note =
      status === 'new'
        ? ''
        : await this.confirm.askText({
            title: `${this.statusLabel(status)} : ${alert.title}`,
            field: 'Note (facultatif)',
            value: alert.note ?? '',
            action: 'Enregistrer',
          });
    if (note === null) {
      picker.value = alert.status; // cancelled: the list shows the current state again
      return;
    }
    try {
      await this.api.invoke(platformAlertStatus, {
        body: { key: alert.key, title: alert.title, status: status as never, note },
      });
      this.data.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected share(n: number): number {
    const total = this.totalSubscriptions();
    return total ? Math.max(4, (n * 100) / total) : 0;
  }
}

function label(month: string): string {
  return MONTH.format(new Date(`${month}T12:00:00`));
}

function fcfa(v: number): string {
  return new Intl.NumberFormat('fr-FR').format(v);
}

function compact(v: number): string {
  return v >= 1_000_000 ? `${v / 1_000_000} M` : v >= 1000 ? `${v / 1000} k` : String(v);
}
