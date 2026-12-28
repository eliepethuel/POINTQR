import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';

import type { WorkDaySummary } from '../../api/models/work-day-summary';
import { ChartTheme, faded } from '../../shared/charts/chart-theme';
import { EChart } from '../../shared/charts/echart';
import { Bucket, attendanceRate, punctualityRate } from './statistics';
import { StatisticsStore } from './statistics-store';

type Measure = 'attendance' | 'punctuality' | 'hours';

const MEASURES: { value: Measure; label: string }[] = [
  { value: 'attendance', label: 'Présence' },
  { value: 'punctuality', label: 'Ponctualité' },
  { value: 'hours', label: 'Heures' },
];

/** One measure of the company over the points it is given, drawn as a line that traces itself. */
@Component({
  selector: 'pq-trend-chart',
  imports: [EChart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pq-segmented measures" role="group" aria-label="Mesure">
      @for (m of measures; track m.value) {
        <button
          type="button"
          [class.on]="measure() === m.value"
          [attr.aria-pressed]="measure() === m.value"
          (click)="measure.set(m.value)"
        >
          {{ m.label }}
        </button>
      }
    </div>
    @if (rows.error() && !shown().length) {
      <p class="message">Les chiffres n'ont pas pu être chargés.</p>
      <button type="button" class="pq-btn pq-btn-sm" (click)="rows.reload()">Réessayer</button>
    } @else if (!shown().length) {
      <div class="plot pq-shimmer" aria-hidden="true"></div>
    } @else if (empty()) {
      <p class="message plot">Aucune journée enregistrée sur cette période.</p>
    } @else {
      <pq-echart
        class="plot"
        [class.stale]="rows.isLoading()"
        [options]="options()"
        [label]="description()"
      />
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 12px;
      justify-items: start;
    }
    .plot {
      display: block;
      width: 100%;
      height: var(--trend-height, 230px);
      border-radius: var(--pq-radius);
      transition: opacity var(--pq-dur-base) ease;
    }
    .stale {
      opacity: 0.55;
    }
    .message {
      display: grid;
      align-content: center;
      margin: 0;
      color: var(--pq-text-muted);
      font-size: var(--pq-text-base);
    }
  `,
})
export class TrendChart {
  readonly buckets = input.required<readonly Bucket[]>();
  readonly unit = input('');
  private readonly store = inject(StatisticsStore);
  private readonly theme = inject(ChartTheme);
  protected readonly measures = MEASURES;
  protected readonly measure = signal<Measure>('attendance');

  protected readonly rows = resource({
    params: () => ({ buckets: this.buckets(), unit: this.unit() }),
    loader: ({ params }) =>
      Promise.all(
        params.buckets.map(async (b) => ({
          bucket: b,
          summary: await this.store.summary({ start: b.start, end: b.end, unit: params.unit }),
        })),
      ),
  });
  /** The last drawing stays while the next one loads. */
  protected readonly shown = linkedSignal<
    { bucket: Bucket; summary: WorkDaySummary }[] | undefined,
    { bucket: Bucket; summary: WorkDaySummary }[]
  >({
    source: () => (this.rows.hasValue() ? this.rows.value() : undefined),
    computation: (next, previous) => next ?? previous?.value ?? [],
  });

  private readonly values = computed(() =>
    this.shown().map(({ summary }) => {
      switch (this.measure()) {
        case 'attendance':
          return attendanceRate(summary);
        case 'punctuality':
          return punctualityRate(summary);
        case 'hours':
          return summary.days ? summary.worked_minutes / 60 : null;
      }
    }),
  );
  protected readonly empty = computed(() => this.shown().every((r) => !r.summary.days));

  /** The curve in words: a chart is a picture for a screen reader. */
  protected readonly description = computed(() => {
    const name = MEASURES.find((m) => m.value === this.measure())?.label;
    const points = this.shown().map((r, i) => {
      const value = this.values()[i];
      return `${r.bucket.label} : ${value == null ? 'aucune donnée' : this.write(value)}`;
    });
    return `${name}. ${points.join(', ')}`;
  });

  protected readonly options = computed<EChartsCoreOption>(() => {
    const base = this.theme.base();
    const c = this.theme.colors();
    const percent = this.measure() !== 'hours';
    const values = this.values();
    const color =
      this.measure() === 'attendance'
        ? c.success
        : this.measure() === 'punctuality'
          ? c.accent
          : c.info;
    const known = values.filter((v): v is number => v !== null);
    // A rate of 80 to 95 % drawn from 0 is a flat line: start a little under the lowest point.
    const floor =
      percent && known.length ? Math.max(0, Math.floor((Math.min(...known) - 8) / 10) * 10) : 0;
    const last = values.reduce((n, v, i) => (v === null ? n : i), -1);
    return {
      grid: { left: 4, right: 14, top: 14, bottom: 0, containLabel: true },
      tooltip: {
        ...base.tooltip,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: c.line, type: 'solid' } },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? this.write(v) : 'aucune donnée'),
      },
      xAxis: {
        ...base.category,
        boundaryGap: false,
        data: this.shown().map((r) => r.bucket.label),
      },
      yAxis: {
        ...base.value,
        min: floor,
        ...(percent ? { max: 100 } : {}),
        axisLabel: { ...base.value.axisLabel, formatter: percent ? '{value} %' : '{value} h' },
      },
      series: [
        {
          name: MEASURES.find((m) => m.value === this.measure())?.label,
          type: 'line',
          smooth: 0.35,
          smoothMonotone: 'x',
          connectNulls: true,
          symbol: 'roundRect',
          data: values.map((value, i) => ({ value, symbolSize: i === last ? 11 : 6 })),
          lineStyle: { color, width: 3 },
          itemStyle: { color, borderColor: c.raised, borderWidth: 2 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: faded(color, 0.3) },
                { offset: 1, color: faded(color, 0) },
              ],
            },
          },
        },
      ],
    };
  });

  private write(value: number): string {
    return this.measure() === 'hours'
      ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)} h`
      : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)} %`;
  }
}
