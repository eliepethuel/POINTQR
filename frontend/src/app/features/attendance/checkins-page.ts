import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideChevronLeft, LucideChevronRight } from '@lucide/angular';

import { duration } from '../../agent/history';
import { Api } from '../../api/api';
import { checkinsList } from '../../api/fn/checkins/checkins-list';
import { workdaysList } from '../../api/fn/workdays/workdays-list';
import type { CheckIn } from '../../api/models/check-in';
import type { ResultEnum } from '../../api/models/result-enum';
import { Session } from '../../core/auth/session';
import { reloadOnLive } from '../../core/realtime/live-reload';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { EmptyState } from '../../shared/ui/empty-state';
import { DAY_TONES } from '../../shared/ui/month-calendar';
import { PageHeader } from '../../shared/ui/page-header';
import { ResponsiveTable } from '../../shared/ui/responsive-table';
import { Skeleton } from '../../shared/ui/skeleton';
import { STATUS_LABELS } from '../agents/agent-detail-page';
import { iso } from '../statistics/statistics';
import { type DayFigures, dayFigures } from './day-figures';

const MODE_LABELS: Record<string, string> = {
  A: 'Borne',
  B: 'QR perso',
  C: 'Badge',
  D: 'QR imprimé',
};
const DIRECTIONS: Record<string, string> = {
  in: 'Entrée',
  out: 'Sortie',
  break_out: 'Début de pause',
  break_in: 'Fin de pause',
};
/** A day is read whole, page after page, up to this many check-ins. */
const MAX_ROWS = 2000;

interface Day {
  readonly date: string;
  readonly rows: readonly CheckIn[];
  readonly partial: boolean;
}

/** Check-ins and fraud anomalies (EF-21): the day at a glance, then every refusal and its reason. */
@Component({
  selector: 'pq-checkins-page',
  imports: [
    CountUp,
    DatePipe,
    EmptyState,
    FormsModule,
    LucideChevronLeft,
    LucideChevronRight,
    PageHeader,
    ResponsiveTable,
    RevealOnScroll,
    RouterLink,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checkins-page.html',
  styleUrl: './checkins-page.css',
})
export class CheckinsPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  protected readonly modeLabels = MODE_LABELS;
  protected readonly directions = DIRECTIONS;
  protected readonly dayLabels = STATUS_LABELS;
  protected readonly dayTones = DAY_TONES;
  protected readonly span = duration;
  protected readonly filters: { value: ResultEnum | ''; label: string }[] = [
    { value: '', label: 'Tous' },
    { value: 'accepted', label: 'Acceptés' },
    { value: 'refused', label: 'Anomalies' },
  ];
  protected readonly result = signal<ResultEnum | ''>(
    inject(ActivatedRoute).snapshot.queryParamMap.get('resultat') === 'refused' ? 'refused' : '',
  );
  protected readonly today = iso(new Date());
  protected readonly day = signal(this.today);
  protected readonly search = signal('');
  /** « Par personne » reads the working days, reserved for administrators. */
  protected readonly canSeePeople = computed(() => this.session.hasRole('owner', 'admin'));
  protected readonly view = signal<'checkins' | 'people'>('checkins');

  protected readonly rows = resource({
    params: () => this.day() || undefined,
    loader: ({ params }) => this.load(params),
  });
  /** The last day read stays on screen, dimmed, while the next one loads. */
  protected readonly shown = linkedSignal<Day | undefined, Day | undefined>({
    source: () => (this.rows.hasValue() ? this.rows.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  protected readonly figures = computed<DayFigures>(() => dayFigures(this.shown()?.rows ?? []));

  protected readonly list = computed(() => {
    const result = this.result();
    const search = this.search().trim().toLowerCase();
    return (this.shown()?.rows ?? []).filter(
      (c) =>
        (!result || c.result === result) &&
        (!search || `${c.agent_name} ${c.employee_number}`.toLowerCase().includes(search)),
    );
  });

  protected readonly people = resource({
    params: () => (this.view() === 'people' && this.day() ? this.day() : undefined),
    loader: ({ params }) =>
      this.api.invoke(workdaysList, { start: params, end: params, limit: 500 }),
  });
  protected readonly peopleList = computed(() => {
    const search = this.search().trim().toLowerCase();
    const rows = this.people.hasValue() ? this.people.value().results : [];
    return rows.filter(
      (d) => !search || `${d.agent_name} ${d.employee_number}`.toLowerCase().includes(search),
    );
  });

  private readonly live = reloadOnLive(['checkin.accepted', 'checkin.refused'], () => {
    this.rows.reload();
    this.people.reload();
  });

  protected move(days: number): void {
    const [y = 0, m = 1, d = 1] = (this.day() || this.today).split('-').map(Number);
    this.day.set(iso(new Date(y, m - 1, d + days)));
  }

  private async load(date: string): Promise<Day> {
    const rows: CheckIn[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.api.invoke(checkinsList, { date, cursor, page_size: 500 });
      rows.push(...page.results);
      cursor = page.next
        ? (new URL(page.next, location.origin).searchParams.get('cursor') ?? undefined)
        : undefined;
    } while (cursor && rows.length < MAX_ROWS);
    return { date, rows, partial: Boolean(cursor) };
  }
}
