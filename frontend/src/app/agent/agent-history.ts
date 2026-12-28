import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { LucideChevronDown } from '@lucide/angular';

import { Api } from '../api/api';
import { meExport } from '../api/fn/me/me-export';
import { meHistory } from '../api/fn/me/me-history';
import { DashboardSocket } from '../core/realtime/dashboard-socket';
import { CountUp } from '../shared/motion';
import { EmptyState } from '../shared/ui/empty-state';
import { Skeleton } from '../shared/ui/skeleton';
import {
  DAY_STATUS,
  DIRECTION,
  MODE,
  PERIODS,
  type Period,
  dayOf,
  duration,
  groupDays,
  periodBounds,
  summarize,
} from './history';

/**
 * « Historique » tab of the agent app (ENF-05): totals of the period, then every day with its
 * status, times, lateness and worked time; a day opens on its check-ins, refusals included.
 */
@Component({
  selector: 'pq-agent-history',
  imports: [CountUp, EmptyState, DatePipe, LucideChevronDown, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="history">
      <div class="pq-segmented" role="group" aria-label="Période">
        @for (p of periods; track p.value) {
          <button
            type="button"
            [class.on]="period() === p.value"
            [attr.aria-pressed]="period() === p.value"
            (click)="choose(p.value)"
          >
            {{ p.label }}
          </button>
        }
      </div>

      @if (history.isLoading() && !history.hasValue()) {
        <pq-skeleton [rows]="6" />
      } @else if (history.error()) {
        <pq-empty-state title="Historique indisponible" message="Vérifiez votre réseau.">
          <button type="button" class="pq-btn" (click)="history.reload()">Réessayer</button>
        </pq-empty-state>
      } @else {
        @let s = summary();
        <dl class="totals">
          <div>
            <dt>Jours travaillés</dt>
            <dd class="pq-mono" [pqCountUp]="s.worked"></dd>
          </div>
          <div>
            <dt>Heures</dt>
            <dd class="pq-mono">{{ hours(s.workedMinutes) }}</dd>
          </div>
          <div>
            <dt>Retards</dt>
            <dd class="pq-mono" [class.warn]="s.late">
              {{ s.late }}
              @if (s.lateMinutes) {
                <small>{{ hours(s.lateMinutes) }}</small>
              }
            </dd>
          </div>
          <div>
            <dt>Absences</dt>
            <dd class="pq-mono" [class.bad]="s.absences">{{ s.absences }}</dd>
          </div>
        </dl>

        <ol class="days">
          @for (d of days(); track d.date) {
            @let w = d.workday;
            <li class="day pq-card" [attr.data-status]="w?.status ?? 'none'">
              <button
                type="button"
                class="day-head"
                [attr.aria-expanded]="isOpen(d.date)"
                (click)="toggle(d.date)"
              >
                <span class="date">
                  <strong>{{ d.date | date: 'EEEE d' }}</strong>
                  <span class="muted">{{ d.date | date: 'MMMM' }}</span>
                </span>
                <span class="badge">{{ w ? statusLabel[w.status] : 'Pointages' }}</span>
                <span class="times pq-mono">
                  {{ (w?.first_in | date: 'HH:mm') ?? '—' }}
                  <span aria-hidden="true">→</span>
                  {{ (w?.last_out | date: 'HH:mm') ?? '—' }}
                </span>
                <svg
                  lucideChevronDown
                  class="chevron"
                  [class.open]="isOpen(d.date)"
                  [size]="18"
                  aria-hidden="true"
                ></svg>
              </button>

              @if (isOpen(d.date)) {
                <div class="day-body">
                  @if (w) {
                    <dl class="facts">
                      @if (w.planned_start) {
                        <div>
                          <dt>Horaire prévu</dt>
                          <dd class="pq-mono">
                            {{ w.planned_start | date: 'HH:mm' }} –
                            {{ (w.planned_end | date: 'HH:mm') ?? '…' }}
                          </dd>
                        </div>
                      }
                      <div>
                        <dt>Temps travaillé</dt>
                        <dd class="pq-mono">{{ hours(w.worked_minutes) }}</dd>
                      </div>
                      @if (w.late_minutes) {
                        <div>
                          <dt>Retard</dt>
                          <dd class="pq-mono warn">{{ hours(w.late_minutes) }}</dd>
                        </div>
                      }
                      @if (w.early_leave_minutes) {
                        <div>
                          <dt>Départ anticipé</dt>
                          <dd class="pq-mono warn">{{ hours(w.early_leave_minutes) }}</dd>
                        </div>
                      }
                      @if (w.overtime_minutes) {
                        <div>
                          <dt>Heures supp.</dt>
                          <dd class="pq-mono">
                            {{ hours(w.overtime_minutes) }}
                            <small>{{ w.overtime_validated ? 'validées' : 'à valider' }}</small>
                          </dd>
                        </div>
                      }
                    </dl>
                    @if (w.incomplete) {
                      <p class="note warn">
                        Sortie non pointée : demandez une correction au service RH.
                      </p>
                    }
                  }

                  <ul class="checkins">
                    @for (c of d.checkins; track c.id) {
                      <li [attr.data-result]="c.result">
                        <span class="pq-mono time">{{ c.effective_ts | date: 'HH:mm' }}</span>
                        <span class="what">
                          <strong>{{ direction[c.direction] ?? c.direction }}</strong>
                          <span class="muted">
                            {{ c.site_name || 'Site inconnu' }} · {{ mode[c.mode] ?? c.mode }}
                            @if (c.offline) {
                              · hors ligne
                            }
                          </span>
                          @if (c.result === 'refused') {
                            <span class="bad"
                              >Refusé : {{ c.refusal_label || 'motif inconnu' }}</span
                            >
                          } @else if (c.result === 'ignored') {
                            <span class="muted">Doublon ignoré</span>
                          }
                          @if (c.is_correction) {
                            <span class="muted"
                              >Corrigé par le service RH{{ c.reason ? ' : ' + c.reason : '' }}</span
                            >
                          }
                        </span>
                      </li>
                    } @empty {
                      <li class="muted">Aucun pointage ce jour-là.</li>
                    }
                  </ul>
                </div>
              }
            </li>
          } @empty {
            <li>
              <pq-empty-state
                title="Aucun pointage"
                message="Rien n'a été enregistré sur cette période."
              />
            </li>
          }
        </ol>

        <div class="actions">
          <a class="pq-btn pq-btn-ghost" href="/app/demandes">Signaler une erreur</a>
          <button type="button" class="pq-btn pq-btn-ghost" (click)="download()">
            Exporter (CSV)
          </button>
        </div>
      }
    </section>
  `,
  styles: `
    .history {
      display: grid;
      gap: 12px;
    }
    .pq-segmented {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      justify-self: stretch;
    }
    .totals {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 1px;
      margin: 0;
      overflow: hidden;
      border: 1px solid var(--pq-border);
      border-radius: var(--pq-radius-lg);
      background: var(--pq-border);
    }
    @media (min-width: 520px) {
      .totals {
        grid-template-columns: repeat(4, 1fr);
      }
    }
    .totals > div {
      padding: 12px 14px;
      background: var(--pq-surface);
    }
    .totals dt {
      font-size: var(--pq-text-sm);
      color: var(--pq-text-muted);
    }
    .totals dd {
      display: flex;
      align-items: baseline;
      gap: 6px;
      margin: 2px 0 0;
      font: 700 1.375rem var(--pq-font-display);
      white-space: nowrap;
    }
    .totals small,
    .facts small {
      font: 500 0.75rem var(--pq-font-body);
      color: var(--pq-text-muted);
    }
    .days {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .day {
      padding: 0;
      overflow: hidden;
      border-left: 4px solid var(--pq-border);
    }
    /* The same tones as everywhere: on time green, late amber, absent coral. */
    .day[data-status='present'] {
      border-left-color: var(--pq-success);
    }
    .day[data-status='absent'] {
      border-left-color: var(--pq-danger);
    }
    .day[data-status='late'],
    .day[data-status='incomplete'] {
      border-left-color: var(--pq-warning);
    }
    .day[data-status='late_justified'],
    .day[data-status='absent_justified'] {
      border-left-color: var(--pq-accent);
    }
    .day[data-status='present'] .badge {
      background: color-mix(in srgb, var(--pq-success) 16%, transparent);
      color: var(--pq-success);
    }
    .day[data-status='late'] .badge {
      background: color-mix(in srgb, var(--pq-warning) 16%, transparent);
      color: var(--pq-warning);
    }
    .day[data-status='absent'] .badge {
      background: color-mix(in srgb, var(--pq-danger) 16%, transparent);
      color: var(--pq-danger);
    }
    .day-head {
      display: grid;
      grid-template-columns: 1fr auto;
      grid-template-areas: 'date badge' 'times chevron';
      gap: 4px 8px;
      width: 100%;
      padding: 12px 14px;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .date {
      grid-area: date;
      display: flex;
      gap: 6px;
      align-items: baseline;
    }
    .date strong::first-letter {
      text-transform: uppercase;
    }
    .badge {
      grid-area: badge;
      justify-self: end;
      padding: 2px 10px;
      border-radius: 7px;
      background: var(--pq-surface-2);
      font-size: 0.75rem;
      font-weight: 600;
    }
    .times {
      grid-area: times;
      color: var(--pq-text-muted);
      font-size: 0.875rem;
    }
    .chevron {
      grid-area: chevron;
      justify-self: end;
      color: var(--pq-text-muted);
      transition: transform var(--pq-dur-base) var(--pq-ease-out-expo);
    }
    .chevron.open {
      transform: rotate(180deg);
    }
    .day-body {
      display: grid;
      gap: 10px;
      padding: 0 14px 14px;
      border-top: 1px solid var(--pq-border);
      animation: day-open var(--pq-dur-base) var(--pq-ease-out-expo);
    }
    @keyframes day-open {
      from {
        opacity: 0;
        transform: translateY(-6px);
      }
    }
    .facts {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin: 12px 0 0;
    }
    .facts dt {
      font-size: 0.75rem;
      color: var(--pq-text-muted);
    }
    .facts dd {
      margin: 2px 0 0;
      font-weight: 600;
    }
    .checkins {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .checkins li {
      display: grid;
      grid-template-columns: 52px 1fr;
      gap: 8px;
      font-size: 0.875rem;
    }
    .checkins .what {
      display: grid;
      gap: 2px;
    }
    .checkins li[data-result='refused'] .time {
      text-decoration: line-through;
      color: var(--pq-text-muted);
    }
    .note {
      margin: 0;
      font-size: 0.8125rem;
    }
    .warn {
      color: var(--pq-warning);
    }
    .bad {
      color: var(--pq-danger);
    }
    .muted {
      color: var(--pq-text-muted);
    }
    .actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
  `,
})
export class AgentHistory {
  private readonly api = inject(Api);
  protected readonly periods = PERIODS;
  protected readonly statusLabel = DAY_STATUS;
  protected readonly direction = DIRECTION;
  protected readonly mode = MODE;
  protected readonly hours = duration;

  protected readonly period = signal<Period>('month');
  protected readonly history = resource({
    params: () => periodBounds(this.period()),
    loader: ({ params }) => this.api.invoke(meHistory, params),
  });
  protected readonly days = computed(() => {
    const h = this.history.value();
    return h ? groupDays(h.workdays, h.checkins) : [];
  });
  protected readonly summary = computed(() => summarize(this.days()));

  constructor() {
    // Real time: a check-in (here or at a kiosk) or an answer from HR shows up without reloading.
    const off = inject(DashboardSocket).on(['checkin.mine', 'notification.created'], () =>
      this.history.reload(),
    );
    inject(DestroyRef).onDestroy(off);
  }

  /** Today opens by itself: the agent first checks the check-in just made. */
  private readonly open = signal<ReadonlySet<string>>(new Set([dayOf(new Date().toISOString())]));

  protected isOpen(date: string): boolean {
    return this.open().has(date);
  }

  protected toggle(date: string): void {
    const next = new Set(this.open());
    if (!next.delete(date)) next.add(date);
    this.open.set(next);
  }

  protected choose(period: Period): void {
    this.period.set(period);
  }

  protected async download(): Promise<void> {
    const res = await this.api.invoke$Response(meExport);
    const blob =
      res.body instanceof Blob ? res.body : new Blob([res.body as BlobPart], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mes-pointages.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
