import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { orgUnitsList } from '../../api/fn/org-units/org-units-list';
import { workdaysList } from '../../api/fn/workdays/workdays-list';
import type { WorkDaySummary } from '../../api/models/work-day-summary';
import { duration } from '../../agent/history';
import { CountUp } from '../../shared/motion';
import {
  REPORT_PERIODS,
  type ReportPeriod,
  attendanceRate,
  periodBuckets,
  previousBounds,
  punctualityRate,
  rankAgents,
  reportBounds,
} from './statistics';
import { StatisticsStore } from './statistics-store';
import { TrendChart } from './trend-chart';

/** Services compared side by side; beyond, the chart is no longer read but scrolled. */
const MAX_UNITS = 12;

interface Figures {
  readonly now: WorkDaySummary;
  readonly before: WorkDaySummary;
}

/** The figures of a period on screen: rates, evolution, services, people (EF-34). */
@Component({
  selector: 'pq-statistics-panel',
  imports: [CountUp, RouterLink, TrendChart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './statistics-panel.html',
  styleUrl: './statistics-panel.css',
})
export class StatisticsPanel {
  private readonly api = inject(Api);
  private readonly store = inject(StatisticsStore);
  protected readonly periods = REPORT_PERIODS;
  protected readonly period = signal<ReportPeriod>('month');
  protected readonly unit = signal('');
  protected readonly ranking = signal<'late' | 'absent'>('late');
  protected readonly span = duration;

  protected readonly bounds = computed(() => reportBounds(this.period()));
  protected readonly buckets = computed(() => periodBuckets(this.bounds()));

  protected readonly units = resource({
    loader: () => this.api.invoke(orgUnitsList, { limit: 500 }),
  });
  protected readonly unitList = computed(() =>
    this.units.hasValue() ? this.units.value().results : [],
  );

  protected readonly figures = resource({
    params: () => ({ ...this.bounds(), unit: this.unit() }),
    loader: async ({ params }): Promise<Figures> => {
      const [now, before] = await Promise.all([
        this.store.summary(params),
        this.store.summary({ ...previousBounds(params), unit: params.unit }),
      ]);
      return { now, before };
    },
  });
  private readonly shown = linkedSignal<Figures | undefined, Figures | undefined>({
    source: () => (this.figures.hasValue() ? this.figures.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });

  /** Four figures, each with its move since the days just before. */
  protected readonly cards = computed(() => {
    const f = this.shown();
    if (!f) return [];
    const rate = (of: (s: WorkDaySummary) => number | null, label: string, hint: string) => ({
      label,
      hint,
      value: of(f.now),
      suffix: ' %',
      change: this.change(of(f.now), of(f.before), ' pt', true),
    });
    return [
      rate(attendanceRate, 'Présence', `${f.now.present} jours travaillés`),
      rate(punctualityRate, 'Ponctualité', `${this.span(f.now.late_minutes)} de retard cumulé`),
      {
        label: 'Absences',
        hint: `dont ${f.now.justified_absences} justifiée(s)`,
        value: f.now.absences + f.now.justified_absences,
        suffix: '',
        change: this.change(
          f.now.absences + f.now.justified_absences,
          f.before.days ? f.before.absences + f.before.justified_absences : null,
          '',
          false,
        ),
      },
      {
        label: 'Heures travaillées',
        hint: `${f.now.incomplete} sortie(s) manquante(s)`,
        value: f.now.worked_minutes / 60,
        suffix: ' h',
        change: null,
      },
    ];
  });

  /** The services of the company, the most punctual first. */
  protected readonly services = resource({
    params: () => {
      const units = this.unitList();
      return units.length ? { ...this.bounds(), units: units.slice(0, MAX_UNITS) } : undefined;
    },
    loader: async ({ params }) => {
      const rows = await Promise.all(
        params.units.map(async (u) => ({
          id: u.id,
          name: u.name,
          summary: await this.store.summary({
            start: params.start,
            end: params.end,
            unit: u.id,
          }),
        })),
      );
      return rows
        .filter((r) => r.summary.present)
        .map((r) => ({
          id: r.id,
          name: r.name,
          punctuality: punctualityRate(r.summary) ?? 0,
          attendance: attendanceRate(r.summary) ?? 0,
        }))
        .sort((a, b) => b.punctuality - a.punctuality);
    },
  });
  protected readonly serviceRows = computed(() =>
    this.services.hasValue() ? this.services.value() : [],
  );
  protected readonly moreUnits = computed(() => Math.max(0, this.unitList().length - MAX_UNITS));

  protected readonly people = resource({
    params: () => ({ ...this.bounds(), unit: this.unit(), status: this.ranking() }),
    loader: async ({ params }) => {
      const page = await this.api.invoke(workdaysList, {
        start: params.start,
        end: params.end,
        status: params.status,
        unit: params.unit || undefined,
        limit: 500,
      });
      const rows = rankAgents(page.results);
      return { rows: rows.slice(0, 8), max: rows[0]?.count ?? 1, partial: page.count > 500 };
    },
  });
  protected readonly peopleRows = computed(() =>
    this.people.hasValue() ? this.people.value() : null,
  );

  private change(
    now: number | null,
    before: number | null,
    unit: string,
    higherIsBetter: boolean,
  ): { text: string; tone: string } | null {
    if (now === null || before === null) return null;
    const delta = Math.round((now - before) * (unit ? 10 : 1)) / (unit ? 10 : 1);
    if (!delta) return { text: 'Stable', tone: 'muted' };
    const text = `${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('fr-FR')}${unit}`;
    return { text, tone: delta > 0 === higherIsBetter ? 'success' : 'danger' };
  }
}
