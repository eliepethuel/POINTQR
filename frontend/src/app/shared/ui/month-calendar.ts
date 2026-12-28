import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** What a day of work looks like, from its status; the same on every calendar and badge. */
export const DAY_TONES: Record<string, string> = {
  present: 'success',
  late: 'warning',
  late_justified: 'info',
  absent: 'danger',
  absent_justified: 'pending',
  incomplete: 'warning',
  pending: 'info',
  holiday: 'muted',
  off: 'muted',
};

export interface CalendarDay {
  readonly date: string;
  readonly status: string;
  /** The day in words: « En retard, arrivée 08:12 ». */
  readonly label: string;
}

interface Cell {
  readonly date: string;
  readonly number: number;
  readonly day: CalendarDay | undefined;
}

/** The cells of a month, Monday first; null before the first day. Pure, for the tests. */
export function monthCells(first: string, days: readonly CalendarDay[]): (Cell | null)[] {
  const [y = 0, m = 1] = first.split('-').map(Number);
  const known = new Map(days.map((d) => [d.date, d]));
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const length = new Date(y, m, 0).getDate();
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length }, (_, i) => {
      const date = `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
      return { date, number: i + 1, day: known.get(date) };
    }),
  ];
}

/** A month in modules, like the code on the badge: one square per day, coloured by its status. */
@Component({
  selector: 'pq-month-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="week" aria-hidden="true">
      @for (d of weekdays; track $index) {
        <span>{{ d }}</span>
      }
    </div>
    <div class="cells">
      @for (cell of cells(); track cell?.date ?? $index) {
        @if (cell) {
          @if (cell.day; as day) {
            <button
              type="button"
              [attr.data-tone]="tones[day.status]"
              [attr.data-status]="day.status"
              [style.animation-delay.ms]="cell.number * 9"
              [title]="day.label"
              [attr.aria-label]="cell.number + ' : ' + day.label"
              (click)="picked.emit(cell.date)"
            >
              {{ cell.number }}
            </button>
          } @else {
            <span class="empty">{{ cell.number }}</span>
          }
        } @else {
          <span></span>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: 8px;
    }
    .week,
    .cells {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 6px;
    }
    .week {
      color: var(--pq-text-muted);
      font-size: 0.75rem;
      text-align: center;
    }
    .cells > * {
      display: grid;
      place-items: center;
      aspect-ratio: 1.12;
      max-height: 58px;
      width: 100%;
      border: 0;
      border-radius: 24%;
      font: 600 0.8125rem var(--pq-font-display);
    }
    .empty {
      box-shadow: inset 0 0 0 1px var(--pq-border);
      color: var(--pq-text-muted);
    }
    button {
      background: color-mix(in srgb, var(--tone) 20%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone) 34%, transparent);
      color: var(--tone);
      cursor: pointer;
      animation: cell-in 260ms var(--pq-ease-out-expo) backwards;
      transition: transform var(--pq-dur-fast) var(--pq-ease-out-expo);
    }
    [data-status='absent'],
    [data-status='incomplete'] {
      background: none;
      box-shadow: inset 0 0 0 1.5px var(--tone);
    }
    button:hover {
      transform: scale(1.07);
    }
    @keyframes cell-in {
      from {
        opacity: 0;
        transform: scale(0.6);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      button {
        animation: none;
      }
    }
    :host-context([data-motion='reduced']) button {
      animation: none;
    }
  `,
})
export class MonthCalendar {
  /** Any day of the month to show, yyyy-mm-dd. */
  readonly month = input.required<string>();
  readonly days = input.required<readonly CalendarDay[]>();
  readonly picked = output<string>();
  protected readonly tones = DAY_TONES;
  protected readonly weekdays = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  protected readonly cells = computed(() => monthCells(this.month(), this.days()));
}
