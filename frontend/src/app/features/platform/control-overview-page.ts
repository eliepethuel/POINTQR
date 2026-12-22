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
import { ChartTheme } from '../../shared/charts/chart-theme';
import { EChart } from '../../shared/charts/echart';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { PageHeader } from '../../shared/ui/page-header';
import { ConfirmService } from '../../shared/ui/confirm';
import { Skeleton } from '../../shared/ui/skeleton';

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
    Skeleton,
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
      <section class="pq-card"><pq-skeleton [rows]="8" /></section>
    } @else if (data.error() && !data.hasValue()) {
      <p class="pq-error-text" role="alert">
        Vue d'ensemble indisponible.
        <button type="button" class="pq-btn pq-btn-sm" (click)="data.reload()">Réessayer</button>
      </p>
    } @else if (data.value(); as d) {
      <section class="pq-stats" aria-label="Indicateurs principaux">
        <a class="pq-stat" routerLink="/plateforme/entreprises">
          <strong [pqCountUp]="d.kpis.companies"></strong>
          <span>Entreprises inscrites</span>
          <small>
            {{ d.kpis.active_companies }} actives · {{ d.kpis.pending_companies }} en attente ·
            {{ d.kpis.suspended_companies }} suspendues
          </small>
        </a>
        <a class="pq-stat" [routerLink]="canSupport() ? '/plateforme/utilisateurs' : null">
          <strong [pqCountUp]="d.kpis.users"></strong>
          <span>Utilisateurs</span>
          <small>{{ d.kpis.agents }} agents actifs</small>
        </a>
        <div class="pq-stat">
          <strong class="is-ok" [pqCountUp]="d.kpis.paying_subscriptions"></strong>
          <span>Abonnements payants</span>
          <small>{{ d.kpis.trials }} en essai · {{ d.kpis.expired_subscriptions }} expirés</small>
        </div>
        @if (d.finance; as f) {
          <a class="pq-stat" routerLink="/plateforme/factures">
            <strong>{{ f.revenue_month_ht | number: '1.0-0' }}</strong>
            <span>Revenus du mois (FCFA HT)</span>
            <small>
              @if (f.revenue_growth_pct !== null) {
                <b
                  [class.is-ok]="f.revenue_growth_pct >= 0"
                  [class.is-bad]="f.revenue_growth_pct < 0"
                >
                  {{ f.revenue_growth_pct >= 0 ? '+' : '' }}{{ f.revenue_growth_pct }} %
                </b>
                vs mois dernier
              } @else {
                {{ f.revenue_month_ttc | number: '1.0-0' }} TTC encaissés
              }
            </small>
          </a>
          <a class="pq-stat" routerLink="/plateforme/paiements">
            <strong [class.is-warn]="f.pending_payments > 0">{{ f.pending_payments }}</strong>
            <span>Paiements en attente</span>
            <small>{{ f.pending_amount_ttc | number: '1.0-0' }} FCFA TTC</small>
          </a>
          <a class="pq-stat" routerLink="/plateforme/paiements">
            <strong [class.is-bad]="f.failed_last_30_days > 0">
              {{ f.success_rate_pct === null ? '—' : f.success_rate_pct + ' %' }}
            </strong>
            <span>Taux de réussite (30 j)</span>
            <small>{{ f.paid_last_30_days }} réussis · {{ f.failed_last_30_days }} échoués</small>
          </a>
        } @else {
          <div class="pq-stat">
            <strong [pqCountUp]="d.kpis.checkins_today"></strong>
            <span>Pointages aujourd'hui</span>
            <small>toutes entreprises confondues</small>
          </div>
        }
      </section>

      <div class="grid">
        <section class="pq-card panel wide" pqRevealOnScroll>
          <header class="panel-head">
            <h2>{{ d.finance ? 'Évolution des revenus' : 'Nouvelles entreprises' }}</h2>
            <div class="pq-segmented" role="radiogroup" aria-label="Période">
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
                      class="pq-select mini"
                      [attr.aria-label]="'Suivi : ' + a.title"
                      [ngModel]="a.status"
                      (ngModelChange)="follow(a, $event, picker)"
                    >
                      @for (s of alertStatuses; track s[0]) {
                        <option [value]="s[0]">{{ s[1] }}</option>
                      }
                    </select>
                    @if (a.link) {
                      <a class="pq-btn pq-btn-sm" [routerLink]="'/plateforme/' + a.link">Voir</a>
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
      --pq-head-gap: 4px;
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
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
      gap: 14px;
      align-items: start;
    }
    @media (min-width: 1200px) {
      .grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .grid .wide {
        grid-column: span 2;
      }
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
      grid-template-columns: 4px minmax(0, 1fr);
      row-gap: 8px;
      gap: 12px;
      align-items: center;
      padding: 10px 12px 10px 0;
      border-radius: var(--pq-radius-sm);
      background: color-mix(in srgb, var(--pq-text) 3%, transparent);
    }
    .alert > div {
      min-width: 0;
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
    .alert .alert-actions {
      grid-column: 2;
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .mini {
      width: auto;
      min-height: 36px;
      padding-block: 0;
      font-size: var(--pq-text-sm);
    }
    .alert .bar {
      grid-row: 1 / span 2;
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
      grid-template-columns: minmax(90px, 130px) 1fr 36px;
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
  private readonly theme = inject(ChartTheme);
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
    const { tooltip, category, value } = this.theme.base();
    const c = this.theme.colors();
    const grid = { left: 8, right: 8, top: 16, bottom: 8, containLabel: true };
    if (d.finance) {
      const rows: ControlMonthRevenue[] = d.finance.revenue_by_month.slice(-n);
      return {
        grid,
        tooltip: { ...tooltip, trigger: 'axis', valueFormatter: (v: number) => `${fcfa(v)} FCFA` },
        xAxis: { ...category, data: rows.map((r) => label(r.month)) },
        yAxis: {
          ...value,
          axisLabel: { ...value.axisLabel, formatter: (v: number) => compact(v) },
        },
        series: [
          {
            name: 'HT',
            type: 'bar',
            data: rows.map((r) => r.amount_ht),
            itemStyle: { color: c.accent, borderRadius: [6, 6, 0, 0] },
          },
          {
            name: 'TTC encaissé',
            type: 'line',
            data: rows.map((r) => r.amount_ttc),
            itemStyle: { color: c.success },
          },
        ],
      };
    }
    const rows: ControlMonthSignups[] = d.signups_by_month.slice(-n);
    return {
      grid,
      tooltip: { ...tooltip, trigger: 'axis' },
      xAxis: { ...category, data: rows.map((r) => label(r.month)) },
      yAxis: { ...value, minInterval: 1 },
      series: [
        {
          name: 'Entreprises',
          type: 'bar',
          data: rows.map((r) => r.companies),
          itemStyle: { color: c.accent, borderRadius: [6, 6, 0, 0] },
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
