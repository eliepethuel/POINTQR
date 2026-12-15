import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EChartsCoreOption } from 'echarts/core';

import { Api } from '../../api/api';
import { dashboardToday } from '../../api/fn/dashboard/dashboard-today';
import { orgUnitsList } from '../../api/fn/org-units/org-units-list';
import { sitesList } from '../../api/fn/sites/sites-list';
import { subscriptionCurrent } from '../../api/fn/subscription/subscription-current';
import type { Person } from '../../api/models/person';
import type { Recent } from '../../api/models/recent';
import { Session } from '../../core/auth/session';
import { DashboardSocket, type LiveEvent } from '../../core/realtime/dashboard-socket';
import { EChart } from '../../shared/charts/echart';
import { CountUp, loadFlip, MotionService, RevealOnScroll, Spotlight } from '../../shared/motion';
import { Drawer } from '../../shared/ui/drawer';
import { PageHeader } from '../../shared/ui/page-header';
import { type MapSite, SiteMap } from '../sites/site-map';

interface FeedItem extends Recent {
  readonly fresh?: boolean;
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

/** Real-time dashboard (EF-25): bento grid, live feed, arrivals, services ranking, sites map. */
@Component({
  selector: 'pq-dashboard-page',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    PageHeader,
    Drawer,
    CountUp,
    RevealOnScroll,
    Spotlight,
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
    return which ? (this.data.value()?.people[which] ?? []) : [];
  });
  protected readonly filtered = computed(() => Boolean(this.site() || this.unit()));
  protected readonly feed = signal<readonly FeedItem[]>([]);
  private readonly feedList = viewChild<ElementRef<HTMLElement>>('feedList');
  private reloadTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly kpis = computed(() => this.data.value()?.kpis);
  protected readonly punctuality = computed(() => {
    const k = this.kpis();
    // Nobody arrived yet (or a day off): there is nothing to measure, not « 100 % ».
    return k && k.present ? `${Math.round(((k.present - k.late) / k.present) * 100)} %` : '—';
  });

  /** « +3 vs lundi dernier » at the same hour; null when there is nothing to compare. */
  protected readonly trend = computed(() => {
    const d = this.data.value();
    if (!d) return null;
    const delta = (now: number, then: number) => ({ value: now - then, then });
    return {
      day: d.trend.date,
      present: delta(d.kpis.present, d.trend.present),
      late: delta(d.kpis.late, d.trend.late),
    };
  });

  protected readonly offlineKiosks = computed(
    () => (this.data.value()?.kiosks ?? []).filter((k) => !k.online).length,
  );

  /** What waits for the HR today, most urgent first; empty items are hidden. */
  protected readonly todo = computed(() => {
    const d = this.data.value();
    if (!d) return [];
    const items: { count: number; label: string; link?: string; list?: 'absent' }[] = [
      { count: d.todo.pending_requests, label: 'demande(s) à valider', link: '/app/demandes' },
      { count: d.kpis.absent, label: 'absent(s) non justifié(s)', list: 'absent' },
      { count: d.kpis.anomalies, label: 'pointage(s) refusé(s)', link: '/app/pointages' },
      {
        count: d.todo.missing_exits,
        label: 'sortie(s) non pointée(s) hier',
        link: '/app/pointages',
      },
      { count: this.offlineKiosks(), label: 'borne(s) hors ligne', link: '/app/bornes' },
    ];
    return items.filter((i) => i.count > 0);
  });

  /** A new space: no site, no agent or no kiosk yet; the dashboard shows the next steps. */
  protected readonly gettingStarted = computed(() => {
    const d = this.data.value();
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
    const s = this.subscription.value();
    if (!s?.offer) return null;
    const agents = s.usage.find((u) => u.resource === 'agents');
    const days = s.trial_ends_on
      ? Math.max(0, Math.ceil((Date.parse(s.trial_ends_on) - Date.now()) / 86_400_000))
      : null;
    const ratio = agents?.limit ? Math.min(1, agents.used / agents.limit) : null;
    return { offer: s.offer.name, status: s.status, days, agents, ratio };
  });

  protected readonly mapSites = computed<readonly MapSite[]>(() =>
    (this.data.value()?.sites ?? []).map((s) => ({
      id: s.id,
      name: `${s.name} · ${s.present} présents`,
      latitude: s.latitude,
      longitude: s.longitude,
      radius_m: s.radius_m,
    })),
  );

  protected readonly arrivalsChart = computed<EChartsCoreOption>(() => {
    const hours = this.data.value()?.arrivals_by_hour ?? [];
    return {
      grid: { left: 32, right: 8, top: 16, bottom: 24 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: hours.map((h) => `${h.hour} h`),
        axisLine: { lineStyle: { color: '#9A9CB0' } },
      },
      yAxis: {
        type: 'value',
        minInterval: 1, // a number of people: no 0.2 / 0.4 ticks
        splitLine: { lineStyle: { color: 'rgba(154,156,176,0.15)' } },
        axisLabel: { color: '#9A9CB0' },
      },
      series: [
        {
          type: 'bar',
          data: hours.map((h) => h.count),
          itemStyle: { color: '#7C5CFF', borderRadius: [6, 6, 0, 0] },
        },
      ],
    };
  });

  protected readonly unitsChart = computed<EChartsCoreOption>(() => {
    const units = [...(this.data.value()?.units ?? [])].slice(0, 8).reverse();
    return {
      grid: { left: 140, right: 40, top: 8, bottom: 16 },
      tooltip: { trigger: 'item', formatter: '{b} : {c} %' },
      xAxis: { type: 'value', max: 100, show: false },
      yAxis: {
        type: 'category',
        data: units.map((u) => u.name),
        axisLabel: { color: '#9A9CB0', width: 130, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: units.map((u) => u.punctuality),
          label: { show: true, position: 'right', formatter: '{c} %', color: '#F4F4F6' },
          itemStyle: { color: '#3DDC97', borderRadius: 6 },
          barWidth: 14,
        },
      ],
    };
  });

  constructor() {
    const off = this.socket.subscribe((event) => this.onEvent(event));
    inject(DestroyRef).onDestroy(() => {
      off();
      clearTimeout(this.reloadTimer);
    });
  }

  protected whereOf(person: Person): string {
    return [person.site, person.unit].filter(Boolean).join(' · ');
  }

  protected feedItems(): readonly FeedItem[] {
    return this.feed().length ? this.feed() : (this.data.value()?.recent ?? []);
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
    void this.animateFeed(() =>
      this.feed.set([item, ...this.feedItems().map((i) => ({ ...i, fresh: false }))].slice(0, 25)),
    );
    // KPIs are recomputed server side; batch reloads when check-ins pour in at 07:30.
    clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => this.data.reload(), 2500);
  }

  /** New check-ins slide in at the top while the others move down (GSAP Flip). */
  private async animateFeed(update: () => void): Promise<void> {
    const list = this.feedList()?.nativeElement;
    if (!list || this.motion.reduced()) {
      update();
      return;
    }
    const { Flip } = await loadFlip();
    const state = Flip.getState(list.children);
    update();
    requestAnimationFrame(() => Flip.from(state, { duration: 0.5, ease: 'expo.out' }));
  }
}
