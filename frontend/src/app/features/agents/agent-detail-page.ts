import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideBriefcase,
  LucideChevronLeft,
  LucideChevronRight,
  LucideMail,
  LucideMapPin,
  LucideNetwork,
  LucidePhone,
} from '@lucide/angular';

import { Api } from '../../api/api';
import { agentsRetrieve } from '../../api/fn/agents/agents-retrieve';
import { workdaysList } from '../../api/fn/workdays/workdays-list';
import { workdaysSummary } from '../../api/fn/workdays/workdays-summary';
import { duration } from '../../agent/history';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { Avatar } from '../../shared/profile/avatar';
import { Gauge, type GaugePart } from '../../shared/charts/gauge';
import { EmptyState } from '../../shared/ui/empty-state';
import { type CalendarDay, DAY_TONES, MonthCalendar } from '../../shared/ui/month-calendar';
import { Skeleton } from '../../shared/ui/skeleton';
import { attendanceRate } from '../statistics/statistics';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

export const STATUS_LABELS: Record<string, string> = {
  pending: 'En cours',
  present: 'Présent',
  late: 'En retard',
  late_justified: 'Retard justifié',
  absent: 'Absent',
  absent_justified: 'Absence justifiée',
  incomplete: 'Incomplète',
  holiday: 'Férié',
  off: 'Non travaillé',
};

function monthBounds(offset: number): { start: string; end: string; label: Date } {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start: iso(first), end: iso(last), label: first };
}

/** Agent file (EF-26): month history, cumulative lateness, absences. The avatar flies in from the list. */
@Component({
  selector: 'pq-agent-detail-page',
  imports: [
    Avatar,
    CountUp,
    DatePipe,
    EmptyState,
    Gauge,
    LucideBriefcase,
    LucideChevronLeft,
    LucideChevronRight,
    LucideMail,
    LucideMapPin,
    LucideNetwork,
    LucidePhone,
    MonthCalendar,
    ResponsiveTable,
    RevealOnScroll,
    RouterLink,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agent-detail-page.html',
  styleUrl: './agent-detail-page.css',
})
export class AgentDetailPage {
  private readonly api = inject(Api);
  readonly id = input.required<string>();
  protected readonly labels = STATUS_LABELS;
  protected readonly span = duration;
  protected readonly offset = signal(0);
  protected readonly period = computed(() => monthBounds(this.offset()));

  protected readonly agent = resource({
    params: () => this.id(),
    loader: ({ params }) => this.api.invoke(agentsRetrieve, { id: params }),
  });
  protected readonly days = resource({
    params: () => ({ agent: this.id(), ...this.period() }),
    loader: ({ params }) =>
      this.api.invoke(workdaysList, {
        agent: params.agent,
        start: params.start,
        end: params.end,
        limit: 62,
      }),
  });
  protected readonly summary = resource({
    params: () => ({ agent: this.id(), ...this.period() }),
    loader: ({ params }) =>
      this.api.invoke(workdaysSummary, {
        agent: params.agent,
        start: params.start,
        end: params.end,
      }),
  });
  protected readonly tones = DAY_TONES;
  protected readonly rows = computed(() => (this.days.hasValue() ? this.days.value().results : []));
  protected readonly calendar = computed<CalendarDay[]>(() =>
    this.rows().map((d) => ({
      date: d.date,
      status: d.status,
      label: [
        STATUS_LABELS[d.status] ?? d.status,
        d.late_minutes ? `${duration(d.late_minutes)} de retard` : '',
        d.worked_minutes ? `${duration(d.worked_minutes)} travaillées` : '',
      ]
        .filter(Boolean)
        .join(', '),
    })),
  );
  protected readonly gauge = computed<readonly GaugePart[]>(() => {
    if (!this.summary.hasValue()) return [];
    const s = this.summary.value();
    return [
      { value: s.present - s.late_count, tone: 'success' },
      { value: s.late_count, tone: 'warning' },
      { value: s.justified_absences, tone: 'pending' },
      { value: s.absences, tone: 'danger' },
    ];
  });
  protected readonly rate = computed(() =>
    this.summary.hasValue() ? attendanceRate(this.summary.value()) : null,
  );
  protected readonly hours = computed(() =>
    this.summary.hasValue() ? Math.round(this.summary.value().worked_minutes / 60) : 0,
  );

  /** A square of the calendar brings its line of the table into view. */
  protected show(date: string): void {
    const line = document.getElementById(`day-${date}`);
    line?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    line?.animate(
      [{ backgroundColor: 'var(--pq-accent-soft)' }, { backgroundColor: 'transparent' }],
      { duration: 1400, easing: 'ease-out' },
    );
  }
}
