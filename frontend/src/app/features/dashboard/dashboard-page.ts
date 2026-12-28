import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideChevronRight,
  LucideCircleCheck,
  LucideInbox,
  LucideLogOut,
  LucideMonitorOff,
  LucideShieldAlert,
  LucideUserX,
} from '@lucide/angular';
import type { EChartsCoreOption } from 'echarts/core';

import { Api } from '../../api/api';
import { dashboardToday } from '../../api/fn/dashboard/dashboard-today';
import { orgUnitsList } from '../../api/fn/org-units/org-units-list';
import { sitesList } from '../../api/fn/sites/sites-list';
import { subscriptionCurrent } from '../../api/fn/subscription/subscription-current';
import type { Dashboard } from '../../api/models/dashboard';
import type { Person } from '../../api/models/person';
import type { Recent } from '../../api/models/recent';
import { Session } from '../../core/auth/session';
import { DashboardSocket, type LiveEvent } from '../../core/realtime/dashboard-socket';
import { ChartTheme, faded } from '../../shared/charts/chart-theme';
import { EChart } from '../../shared/charts/echart';
import { Gauge, type GaugePart } from '../../shared/charts/gauge';
import { CountUp, MotionService } from '../../shared/motion';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { PresenceMatrix } from './presence-matrix';
import { type MapSite, SiteMap } from '../sites/site-map';
import { TREND_RANGES, type TrendRange, lastFullDay, trendBuckets } from '../statistics/statistics';
import { TrendChart } from '../statistics/trend-chart';

interface FeedItem extends Recent {
  readonly fresh?: boolean;
}

interface Task {
  readonly count: number;
  readonly label: string;
  readonly icon: 'request' | 'absent' | 'refused' | 'exit' | 'kiosk';
  readonly tone: string;
  readonly link?: string;
  readonly params?: Record<string, string>;
}

const REFUSAL_LABELS: Record<string, string> = {
  TOKEN_EXPIRED: 'QR expiré',
  TOKEN_REPLAYED: 'QR rejoué',
  TOKEN_INVALID: 'QR invalide',
  OUT_OF_ZONE: 'Hors zone',
  LOCATION_ACCURACY_LOW: 'Précision GPS insuffisante',
  DEVICE_MISMATCH: 'Appareil non autorisé',
  DEVICE_NOT_BOUND: 'Téléphone non activé',
  MOCK_LOCATION: 'Position simulée',
  WIFI_NOT_ALLOWED: 'Wi-Fi non autorisé',
  BADGE_REVOKED: 'Badge remplacé',
  KIOSK_REVOKED: 'Borne révoquée',
  DUPLICATE: 'Doublon',
};

/** Real-time dashboard (EF-25): who is here, what to handle, live feed, sites. */
@Component({
  selector: 'pq-dashboard-page',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    PageHeader,
    Drawer,
    CountUp,
    EmptyState,
    PresenceMatrix,
    LucideChevronRight,
    LucideCircleCheck,
    LucideInbox,
    LucideLogOut,
    LucideMonitorOff,
    LucideShieldAlert,
    LucideUserX,
    NgTemplateOutlet,
    Gauge,
    TrendChart,
    EChart,
    SiteMap,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class DashboardPage {
  private readonly api = inject(Api);
  private readonly motion = inject(MotionService);
  protected readonly session = inject(Session);
  protected readonly socket = inject(DashboardSocket);
  protected readonly refusalLabels = REFUSAL_LABELS;

  /** Filters: one site, one service (and the services under it). Empty: the whole company. */
  protected readonly site = signal('');
  protected readonly unit = signal('');
  protected readonly data = resource({
    params: () => ({ site: this.site(), unit: this.unit() }),
    loader: ({ params }) =>
      this.api.invoke(dashboardToday, {
        site: params.site || undefined,
        unit: params.unit || undefined,
      }),
  });
  /** The last figures received: they stay on screen while a filter loads the next ones. */
  protected readonly current = linkedSignal<Dashboard | undefined, Dashboard | undefined>({
    source: () => (this.data.hasValue() ? this.data.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  private readonly chart = inject(ChartTheme);
  protected readonly sites = resource({ loader: () => this.api.invoke(sitesList, { limit: 500 }) });
  protected readonly units = resource({
    loader: () => this.api.invoke(orgUnitsList, { limit: 500 }),
  });
  protected readonly subscription = resource({
    loader: () => this.api.invoke(subscriptionCurrent),
  });
  /** The list behind a KPI card (« who is absent ? »), shown in a side panel. */
  protected readonly list = signal<'absent' | 'late' | null>(null);
  protected readonly listPeople = computed<readonly Person[]>(() => {
    const which = this.list();
    return which ? (this.current()?.people[which] ?? []) : [];
  });
  protected readonly filtered = computed(() => Boolean(this.site() || this.unit()));
  protected readonly feed = signal<readonly FeedItem[]>([]);
  private readonly feedList = viewChild<ElementRef<HTMLElement>>('feedList');
  private reloadTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly kpis = computed(() => this.current()?.kpis);
  protected readonly punctuality = computed(() => {
    const k = this.kpis();
    // Nobody arrived yet (or a day off): there is nothing to measure, not « 100 % ».
    return k && k.present ? `${Math.round(((k.present - k.late) / k.present) * 100)} %` : '—';
  });

  /** « +3 vs lundi dernier » at the same hour; null when there is nothing to compare. */
  protected readonly trend = computed(() => {
    const d = this.current();
    if (!d) return null;
    const delta = (now: number, then: number) => ({ value: now - then, then });
    return {
      day: d.trend.date,
      present: delta(d.kpis.present, d.trend.present),
      late: delta(d.kpis.late, d.trend.late),
    };
  });

  protected readonly offlineKiosks = computed(
    () => (this.current()?.kiosks ?? []).filter((k) => !k.online).length,
  );

  /** What waits for the HR today, most urgent first; empty items are hidden. */
  protected readonly todo = computed(() => {
    const d = this.current();
    if (!d) return [];
    const items: Task[] = [
      {
        count: d.todo.pending_requests,
        label: 'demande(s) à valider',
        icon: 'request',
        tone: 'pending',
        link: '/app/demandes',
      },
      {
        count: d.kpis.absent,
        label: 'absence(s) non justifiée(s)',
        icon: 'absent',
        tone: 'danger',
      },
      {
        count: d.kpis.anomalies,
        label: 'pointage(s) refusé(s)',
        icon: 'refused',
        tone: 'danger',
        link: '/app/pointages',
        params: { resultat: 'refused' },
      },
      {
        count: d.todo.missing_exits,
        label: 'sortie(s) non pointée(s) hier',
        icon: 'exit',
        tone: 'warning',
        link: '/app/pointages',
      },
      {
        count: this.offlineKiosks(),
        label: 'borne(s) hors ligne',
        icon: 'kiosk',
        tone: 'muted',
        link: '/app/bornes',
      },
    ];
    return items.filter((i) => i.count > 0);
  });
  protected readonly todoCount = computed(() => this.todo().reduce((n, i) => n + i.count, 0));

  protected readonly gauge = computed<readonly GaugePart[]>(() => {
    const k = this.kpis();
    if (!k) return [];
    return [
      { value: k.present - k.late, tone: 'success' },
      { value: k.late, tone: 'warning' },
      { value: k.absent, tone: 'danger' },
    ];
  });

  /** The day in one sentence, before any figure. */
  protected readonly headline = computed(() => {
    const k = this.kpis();
    if (!k) return '';
    if (k.present >= k.expected) return 'Tout le monde est arrivé.';
    if (!k.absent) return `${k.expected - k.present} personne(s) encore attendue(s).`;
    const absent = `${k.absent} absence${k.absent > 1 ? 's' : ''}`;
    return k.late
      ? `${absent} et ${k.late} retard${k.late > 1 ? 's' : ''} à suivre.`
      : `${absent} à suivre.`;
  });

  /** The figures of past days are reserved for administrators (workdays API). */
  protected readonly canReport = computed(() => this.session.hasRole('owner', 'admin'));
  protected readonly ranges = TREND_RANGES;
  protected readonly range = signal<TrendRange>('days');
  protected readonly buckets = computed(() => trendBuckets(this.range(), lastFullDay()));

  protected readonly peak = computed(() => {
    const hours = this.current()?.arrivals_by_hour ?? [];
    const top = hours.reduce((a, b) => (b.count > a.count ? b : a), { hour: 0, count: 0 });
    return top.count > 1 ? top : null;
  });

  /** A new space: no site, no agent or no kiosk yet; the dashboard shows the next steps. */
  protected readonly gettingStarted = computed(() => {
    const d = this.current();
    if (!d || this.filtered()) return null;
    const steps = [
      { done: d.sites.length > 0, label: 'Créer un site', link: '/app/sites' },
      { done: d.kpis.agents > 0, label: 'Ajouter vos agents', link: '/app/agents' },
      { done: d.kiosks.length > 0, label: 'Appairer une borne', link: '/app/bornes' },
    ];
    return steps.every((step) => step.done) ? null : steps;
  });

  /** Offer, trial days left and agents used, for the subscription card. */
  protected readonly plan = computed(() => {
    const s = this.subscription.hasValue() ? this.subscription.value() : undefined;
    if (!s?.offer) return null;
    const agents = s.usage.find((u) => u.resource === 'agents');
    const days = s.trial_ends_on
      ? Math.max(0, Math.ceil((Date.parse(s.trial_ends_on) - Date.now()) / 86_400_000))
      : null;
    const ratio = agents?.limit ? Math.min(1, agents.used / agents.limit) : null;
    return { offer: s.offer.name, status: s.status, days, agents, ratio };
  });

  protected readonly mapSites = computed<readonly MapSite[]>(() =>
    (this.current()?.sites ?? []).map((s) => ({
      id: s.id,
      name: `${s.name} · ${s.present} présents`,
      latitude: s.latitude,
      longitude: s.longitude,
      radius_m: s.radius_m,
    })),
  );

  protected readonly arrivalsChart = computed<EChartsCoreOption>(() => {
    const hours = this.current()?.arrivals_by_hour ?? [];
    const base = this.chart.base();
    const c = this.chart.colors();
    const peak = this.peak()?.count;
    return {
      grid: { left: 4, right: 4, top: 12, bottom: 0, containLabel: true },
      tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'none' } },
      xAxis: { ...base.category, data: hours.map((h) => `${h.hour} h`) },
      yAxis: { ...base.value, minInterval: 1 }, // a number of people: no 0.2 / 0.4 ticks
      series: [
        {
          name: 'Entrées',
          type: 'bar',
          data: hours.map((h) => ({
            value: h.count,
            itemStyle: { color: h.count === peak ? c.accent : faded(c.accent, 0.42) },
          })),
          barMaxWidth: 44,
          animationDelay: (i: number) => i * 25,
          emphasis: { itemStyle: { color: c.accent } },
          itemStyle: { borderRadius: [7, 7, 3, 3] },
        },
      ],
    };
  });

  protected readonly ranking = computed(() => (this.current()?.units ?? []).slice(0, 8));

  constructor() {
    const off = this.socket.subscribe((event) => this.onEvent(event));
    inject(DestroyRef).onDestroy(() => {
      off();
      clearTimeout(this.reloadTimer);
    });
  }

  protected signed(n: number): string {
    return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : 'Stable';
  }

  protected whereOf(person: Person): string {
    return [person.site, person.unit].filter(Boolean).join(' · ');
  }

  protected feedItems(): readonly FeedItem[] {
    return this.feed().length ? this.feed() : (this.current()?.recent ?? []);
  }

  private onEvent(event: LiveEvent): void {
    if (event.event !== 'checkin.accepted' && event.event !== 'checkin.refused') return;
    const p = event.payload;
    const item: FeedItem = {
      id: String(p['id']),
      agent_name: String(p['agent_name'] ?? 'Inconnu'),
      site: (p['site'] as string | null) ?? null,
      direction: String(p['direction'] ?? ''),
      mode: String(p['mode'] ?? ''),
      at: String(p['at']),
      result: String(p['result']),
      refusal_code: String(p['refusal_code'] ?? ''),
      fresh: true,
    };
    this.animateFeed(() =>
      this.feed.set([item, ...this.feedItems().map((i) => ({ ...i, fresh: false }))].slice(0, 25)),
    );
    // KPIs are recomputed server side; batch reloads when check-ins pour in at 07:30.
    clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => this.data.reload(), 2500);
  }

  /** New check-ins arrive at the top while the others slide down to their new place. */
  private animateFeed(update: () => void): void {
    const list = this.feedList()?.nativeElement;
    if (!list || this.motion.reduced()) {
      update();
      return;
    }
    const before = new Map([...list.children].map((el) => [el, el.getBoundingClientRect().top]));
    update();
    requestAnimationFrame(() => {
      for (const [el, top] of before) {
        const shift = top - el.getBoundingClientRect().top;
        if (!shift || !el.isConnected) continue;
        el.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], {
          duration: 320,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
      }
    });
  }
}
